import mongoose from "mongoose";
import { randomBytes } from "node:crypto";
import { Tenant } from "../models/Tenant.js";
import UserProject from "../models/UserProject.js";
import { User } from "../models/User.js";
import { Contrato } from "../models/Contrato.js";
import { Company } from "../models/Company.js";
import { Project } from "../models/Project.js";
import { RelacionLaboralArca } from "../models/RelacionLaboralArca.js";
import { lectorDeTiposDeContrato } from "../services/vacaciones/tiposDeContrato.js";
import { rolesPorDefecto } from "../services/solicitudes.js";
import { sumarAlConteo } from "../services/conteoUsuariosTenant.js";
import { estadoContratado } from "../services/contratadoDirecto.js";
import { hoyArgentina, fechaISO } from "../utils/contratoVigencia.js";
/**
 * EL PASE DE CONTRATOS DE ARCA A WEPRODU (06/12/2026, pedido del usuario: «necesito todos los contratos pasarlos a WeProdu,
 * sean los últimos o los vigentes. Y si no hay usuario crearlo igual»). Decisiones del usuario del mismo día:
 *
 *   · ALCANCE, por persona y empresa: en cada razón social, las relaciones VIVAS (sin fin o con fin de hoy en adelante);
 *     si no tiene ninguna viva ahí, la ÚLTIMA (la de inicio más nuevo). Las excluidas de la antigüedad no se pasan.
 *   · YA ESTÁ: si la persona ya tiene en WeProdu un contrato con esa empresa que se superpone con la relación, no se crea.
 *   · PROYECTO: el del último contrato de la persona con esa empresa; si no tiene, el proyecto «Histórico ARCA»
 *     (`--proyecto=` para otro nombre). El proyecto tiene que existir: se crea desde Proyectos, no desde acá.
 *   · TIPO: el del último contrato de la persona con esa empresa; si no tiene, por la modalidad de ARCA: indeterminado →
 *     Tiempo Indeterminado, liquidación JORNAL → Jornada, el resto → Plazo fijo 6x6.
 *   · SIN FICHA: se crea (como la de los directores del 23/11): email `arca-<cuil>@sin-email.invalid`, clave al azar (sin
 *     acceso), nombre de ARCA sin validar (la primera palabra como apellido).
 *   · CÓMO QUEDA EL CONTRATO: directo en el estado final (es una relación que existe o existió: no se generan documentos
 *     ni se firma), con las fechas, la empresa, el puesto y la retribución de ARCA, el alta marcada presentada
 *     (`via: "externa"`, nadie la vuelve a presentar) y `creadoDesdeArca`. Los ya terminados llevan
 *     `creadoDesdeArca.historico`: Renovaciones no los lista.
 *
 * En seco por defecto: lista qué haría. `--aplicar` escribe. `TENANT_SLUG` limita a un tenant. `--solo-vivas` pasa sólo
 * las relaciones vivas (para empezar por ahí).
 *
 * Para que las relaciones VIVAS sin contrato pasen por el circuito (documentos y firma) en vez de ir directo al final,
 * correr antes `arca:contratos-faltantes`: lo que ése cree, éste lo ve como «ya está».
 */
const APLICAR = process.argv.includes("--aplicar");
const SOLO_VIVAS = process.argv.includes("--solo-vivas");
const PROYECTO = (process.argv.find((a) => a.startsWith("--proyecto=")) || "").slice(11) || "Histórico ARCA";
const dig = (v) => String(v ?? "").replace(/\D/g, "");
const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : fechaISO(String(d ?? "")));
const seCruzan = (a1, b1, a2, b2) => a1 <= (b2 || "9999-12-31") && a2 <= (b1 || "9999-12-31");
const ddmm = (s) => s.split("-").reverse().join("/");
async function main() {
    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME });
    const hoy = hoyArgentina();
    const final = await estadoContratado();
    if (!final?.data?.id)
        throw new Error("No está configurado el estado final (Contratados / firmados).");
    const catalogo = await Contrato.find({ isActive: true }).select("name isActive").lean();
    const porNombre = (re) => catalogo.find((t) => re.test(String(t.name || ""))) || null;
    const tipoTI = porNombre(/^tiempo indeterminado$/i) || porNombre(/tiempo indeterminado/i);
    const tipoJornada = porNombre(/^jornada$/i) || porNombre(/^jornada/i);
    const tipoPF = porNombre(/plazo fijo 6\s*x\s*6/i);
    if (!tipoTI || !tipoJornada || !tipoPF)
        throw new Error(`Faltan tipos en el catálogo: ${[!tipoTI && "Tiempo Indeterminado", !tipoJornada && "Jornada", !tipoPF && "Plazo fijo 6x6"].filter(Boolean).join(", ")}.`);
    const tipoPorId = new Map(catalogo.map((t) => [String(t._id), t]));
    const tipoDe = await lectorDeTiposDeContrato();
    const empresas = await Company.find({}).select("cuit razonSocial").lean();
    const empresaPorCuit = new Map(empresas.map((e) => [dig(e.cuit), e]));
    console.log(`Pase de contratos de ARCA a WeProdu · hoy ${hoy} · ${APLICAR ? "APLICANDO" : "en seco (agregá --aplicar para escribir)"}${SOLO_VIVAS ? " · sólo relaciones vivas" : ""}`);
    console.log(`Tipos por modalidad: «${tipoTI.name}», «${tipoJornada.name}», «${tipoPF.name}». Estado final: «${final.name}».\n`);
    const tenants = await Tenant.find(process.env.TENANT_SLUG ? { slug: process.env.TENANT_SLUG } : {}).select("_id slug").lean();
    for (const t of tenants) {
        const proyecto = await Project.findOne({ tenantId: t._id, name: PROYECTO }).lean();
        if (!proyecto) {
            if (APLICAR)
                throw new Error(`No existe el proyecto «${PROYECTO}» en ${t.slug}: crealo desde Proyectos (o pasá --proyecto=<nombre>) y volvé a correr.`);
            console.log(`OJO (${t.slug}): no existe el proyecto «${PROYECTO}». En seco se lista igual; para aplicar hay que crearlo desde Proyectos.`);
        }
        // Las relaciones de ARCA, agrupadas por persona y empresa.
        const rels = await RelacionLaboralArca.find({ tenantId: t._id })
            .select("cuil empleadoraCuit empleadoraCompanyId apellidoNombre fechaInicio fechaFin modalidadContrato modLiquidacion retribucionPactada puestoDesempenado excluidaDeAntiguedad")
            .lean();
        if (!rels.length)
            continue;
        const grupos = new Map();
        const desdePorCuil = new Map();
        for (const r of rels) {
            if (r.excluidaDeAntiguedad)
                continue;
            const k = `${r.cuil}|${r.empleadoraCuit}`;
            grupos.set(k, [...(grupos.get(k) || []), r]);
            const ini = iso(r.fechaInicio);
            if (!desdePorCuil.has(r.cuil) || ini < desdePorCuil.get(r.cuil))
                desdePorCuil.set(r.cuil, ini);
        }
        const elegidas = [];
        for (const lista of grupos.values()) {
            const vivas = lista.filter((r) => !r.fechaFin || iso(r.fechaFin) >= hoy);
            if (vivas.length)
                elegidas.push(...vivas);
            else if (!SOLO_VIVAS)
                elegidas.push([...lista].sort((a, b) => (iso(a.fechaInicio) < iso(b.fechaInicio) ? 1 : -1))[0]);
        }
        // Las fichas y sus contratos (sólo lo necesario de cada contrato).
        const usuarios = await User.find({ tenantId: t._id, "metadata.cuit": { $exists: true, $ne: "" } }).select("_id metadata.cuit").lean();
        const usuarioPorCuil = new Map();
        for (const u of usuarios)
            if (dig(u.metadata?.cuit).length === 11 && !usuarioPorCuil.has(dig(u.metadata?.cuit)))
                usuarioPorCuil.set(dig(u.metadata.cuit), u);
        const idsConRel = [...new Set(elegidas.map((r) => usuarioPorCuil.get(r.cuil)?._id).filter(Boolean))];
        const ups = idsConRel.length
            ? await UserProject.aggregate([
                { $match: { userId: { $in: idsConRel } } },
                { $project: { userId: 1, projectId: 1, nombre_proyecto: 1, c: { $map: { input: { $ifNull: ["$contracts", []] }, as: "x", in: { e: "$$x.empresaContratoId", a: "$$x.fecha_alta_contrato", b: "$$x.fecha_baja_contrato", s: "$$x.estadoContrato", n: "$$x.nombre_contrato", ci: "$$x.contrato_id", ti: "$$x.tipo_contrato_id" } } } } },
            ])
            : [];
        const upsDe = new Map();
        for (const up of ups)
            upsDe.set(String(up.userId), [...(upsDe.get(String(up.userId)) || []), up]);
        const cuenta = { yaEsta: 0, sinEmpresa: 0, enProyectoAnterior: 0, enHistorico: 0, fichasNuevas: 0 };
        // Lo que se escribe: contratos a agregar a un vínculo existente, a uno nuevo en el proyecto, o con ficha nueva.
        const aVinculo = new Map();
        const aVinculoNuevo = new Map(); // userId → contratos
        const fichasNuevas = new Map(); // cuil → …
        for (const r of elegidas.sort((a, b) => String(a.apellidoNombre).localeCompare(String(b.apellidoNombre)))) {
            const inicio = iso(r.fechaInicio);
            const fin = r.fechaFin ? iso(r.fechaFin) : "";
            const empresa = empresaPorCuit.get(r.empleadoraCuit);
            const empresaId = String(r.empleadoraCompanyId || empresa?._id || "");
            const quien = `${r.apellidoNombre} (${r.cuil}) · ${empresa?.razonSocial || r.empleadoraCuit} · ${ddmm(inicio)} → ${fin ? ddmm(fin) : "sin fin"}`;
            if (!empresaId) {
                cuenta.sinEmpresa++;
                console.log(`  — ${quien}: la empleadora no está cargada en Empresas, no se crea.`);
                continue;
            }
            const u = usuarioPorCuil.get(r.cuil);
            const suyos = u ? (upsDe.get(String(u._id)) || []).flatMap((up) => (up.c || []).map((c) => ({ up, c }))).filter((x) => x.c.s !== "ANULADO" && String(x.c.e || "") === empresaId) : [];
            const cruce = suyos.find((x) => seCruzan(iso(x.c.a), iso(x.c.b), inicio, fin));
            if (cruce) {
                cuenta.yaEsta++;
                continue;
            }
            const base = [...suyos].sort((a, b) => iso(a.c.a).localeCompare(iso(b.c.a))).pop() || null;
            const tipoBase = base ? tipoPorId.get(tipoDe({ contrato_id: base.c.ci, nombre_contrato: base.c.n, tipo_contrato_id: base.c.ti }) || "") : null;
            const jornal = /jornal/i.test(String(r.modLiquidacion || ""));
            const tipo = tipoBase || (/indeterminad/i.test(String(r.modalidadContrato || "")) ? tipoTI : jornal ? tipoJornada : tipoPF);
            const terminado = !!fin && fin < hoy;
            const nombreProyecto = base ? String(base.up.nombre_proyecto || "") : PROYECTO;
            const bruto = Number(r.retribucionPactada) || 0;
            const contrato = {
                fecha_alta_contrato: inicio,
                fecha_baja_contrato: fin || null,
                contrato_id: String(tipo._id),
                tipo_contrato_id: 0,
                nombre_contrato: tipo.name,
                estado_id: final.data.id,
                nombre_estado_empleado: final.name,
                empresaContratoId: empresaId,
                nombre_empresa_contrato: String(empresa?.razonSocial || ""),
                puestoDesempenado: String(r.puestoDesempenado || ""),
                nombre_categoria_sat: "Sin categoria",
                nombre_rol_frame: "Sin rol frame",
                nombre_sede: "Sin sede",
                nombre_area: "Sin área",
                nombre_turno: "Sin turno",
                cantidad_jornadas_laborales: 30,
                // Con liquidación JORNAL, la retribución de ARCA es la de un día.
                sueldo_jornada: jornal ? bruto : Number((bruto / 30).toFixed(2)),
                sueldo_bruto: jornal ? Number((bruto * 30).toFixed(2)) : bruto,
                dias_semana: [1, 2, 3, 4, 5],
                dias_por_semana: 5,
                dias_rotativos: false,
                nombre_proyecto: nombreProyecto,
                origen: "agregar_miembro",
                creadoDesdeArca: { el: new Date(), empleadoraCuit: r.empleadoraCuit, inicio, fin: fin || null, historico: terminado },
                altaArcaPresentada: { via: "externa", fecha: new Date(), resultado: "presentada", motivo: `Relación de ARCA del ${ddmm(inicio)}${fin ? ` al ${ddmm(fin)}` : ""} (${String(r.modalidadContrato || "").slice(0, 40)}): el contrato se creó desde ARCA el 06/12/2026 (pase de contratos), no se presenta.` },
                fecha_carga: new Date().toISOString(),
            };
            const donde = base ? `en ${nombreProyecto} (donde tiene su último contrato con la empresa)` : u ? `en ${PROYECTO}` : `en ${PROYECTO}, FICHA NUEVA`;
            console.log(`  + ${quien} → «${tipo.name}»${tipoBase ? " (el de su último contrato)" : " (por modalidad)"} ${donde}${terminado ? " · terminado" : " · VIVO"}`);
            if (base) {
                cuenta.enProyectoAnterior++;
                aVinculo.set(String(base.up._id), [...(aVinculo.get(String(base.up._id)) || []), contrato]);
            }
            else if (u) {
                cuenta.enHistorico++;
                aVinculoNuevo.set(String(u._id), [...(aVinculoNuevo.get(String(u._id)) || []), contrato]);
            }
            else {
                cuenta.enHistorico++;
                const f = fichasNuevas.get(r.cuil) || { nombre: String(r.apellidoNombre || "").trim().replace(/\s+/g, " "), contratos: [] };
                f.contratos.push(contrato);
                if (!fichasNuevas.has(r.cuil))
                    cuenta.fichasNuevas++;
                fichasNuevas.set(r.cuil, f);
            }
        }
        console.log(`\n== ${t.slug}: ${elegidas.length} relaciones elegidas · ya estaban ${cuenta.yaEsta} · sin empresa ${cuenta.sinEmpresa} · a crear ${cuenta.enProyectoAnterior + cuenta.enHistorico} (${cuenta.enProyectoAnterior} en el proyecto de su último contrato, ${cuenta.enHistorico} en «${PROYECTO}») · fichas nuevas ${cuenta.fichasNuevas}\n`);
        if (!APLICAR || !proyecto)
            continue;
        // 1. A vínculos que ya existen.
        for (const [upId, contratos] of aVinculo) {
            const doc = await UserProject.findById(upId);
            if (!doc)
                continue;
            for (const c of contratos)
                doc.contracts.push(c);
            doc.markModified("contracts");
            await doc.save();
        }
        // 2. Fichas que existen pero sin vínculo con el proyecto: se usa (o crea) su vínculo ahí.
        const proyectoIdNum = proyecto.metadata?.id || proyecto.externalId;
        const sumarAlProyecto = async (userId, contratos) => {
            for (const c of contratos)
                c.proyecto_id = proyectoIdNum;
            let doc = await UserProject.findOne({ userId, projectId: proyecto._id });
            if (doc) {
                for (const c of contratos)
                    doc.contracts.push(c);
                doc.markModified("contracts");
                await doc.save();
            }
            else {
                doc = new UserProject({ projectId: proyecto._id, userId, nombre_proyecto: proyecto.name, contracts: contratos });
                await doc.save();
                await User.updateOne({ _id: userId }, { $addToSet: { "metadata.projects": doc._id, projectIds: proyecto._id } });
                await Project.updateOne({ _id: proyecto._id }, { $addToSet: { assignedUsers: userId } });
                await Project.updateOne({ _id: proyecto._id, "teamConfig.userId": { $ne: userId } }, { $push: { teamConfig: { userId, canRegister: true, useProjectSchedule: true } } });
            }
        };
        for (const [userId, contratos] of aVinculoNuevo)
            await sumarAlProyecto(userId, contratos);
        // 3. Fichas nuevas.
        for (const [cuil, f] of fichasNuevas) {
            const yaEsta = await User.findOne({ tenantId: t._id, "metadata.cuit": { $in: [cuil, `${cuil.slice(0, 2)}-${cuil.slice(2, 10)}-${cuil.slice(10)}`] } }).select("_id").lean();
            if (yaEsta) {
                await sumarAlProyecto(yaEsta._id, f.contratos);
                continue;
            }
            const [apellido, ...nombres] = f.nombre.split(" ");
            const desde = desdePorCuil.get(cuil) || f.contratos.map((c) => c.fecha_alta_contrato).sort()[0];
            const user = new User({
                email: `arca-${cuil}@sin-email.invalid`,
                password: randomBytes(24).toString("hex"),
                firstName: nombres.join(" ") || f.nombre,
                lastName: apellido,
                tenantId: t._id,
                hireDate: new Date(`${desde}T00:00:00.000Z`),
                roles: await rolesPorDefecto(t._id),
                projectIds: [],
                metadata: { cuit: cuil, nombre: nombres.join(" "), apellido, activo: f.contratos.some((c) => !c.creadoDesdeArca.historico), fechaAlta: desde, creadoDesdeArca: true },
            });
            await user.save();
            await sumarAlConteo(t._id, user._id);
            await sumarAlProyecto(user._id, f.contratos);
        }
        console.log(`   Escrito en ${t.slug}.`);
    }
    await mongoose.disconnect();
}
main().catch(async (e) => {
    console.error(e);
    await mongoose.disconnect();
    process.exit(1);
});
