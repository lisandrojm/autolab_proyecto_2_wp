import { Router } from "express";
import { Types } from "mongoose";
import { authenticateToken } from "../middleware/auth.js";
import { User } from "../models/User.js";
import { requireTenant } from "../middleware/tenant.js";
import { requirePermission } from "../middleware/permissions.js";
import { Tenant } from "../models/Tenant.js";
import { Company } from "../models/Company.js";
import { AntiguedadArca } from "../models/AntiguedadArca.js";
import { RelacionLaboralArca } from "../models/RelacionLaboralArca.js";
import { CandadoArcaOcupado, NOMBRE_CORRIDA, quienTiene } from "../services/arca/candadoArca.js";
import { credencialesDe } from "../services/arca/navegador.js";
import { sincronizarRelacionesTenant, syncEnCurso } from "../services/arca/sincronizarRelaciones.js";
import { configSyncDe, horaDe } from "../services/arca/sincronizacionRelacionesCronService.js";
import { yaPasoLaHora } from "../services/arca/horarioAltasAutomaticas.js";
import { hoyArgentina } from "../utils/contratoVigencia.js";
import { excluirRelacionDeAntiguedad, isoDe, RelacionArcaNoEncontrada } from "../services/arca/relacionesArcaStore.js";
import { aplicarBajasArca, planDeBajasArca } from "../services/arca/bajasArcaContratos.js";
import { auditoriaArca, guardarTotalesAuditoria, recalcularAuditoriaArca, totalesGuardados } from "../services/arca/auditoriaArca.js";
import { tipoDeModalidadArca } from "../compartido/arca/modalidadArca.js";
import { contratosQueRigenDeLasPersonas } from "../utils/contratosQueRigen.js";
import UserProject from "../models/UserProject.js";
import { DecisionContinuidad } from "../models/DecisionContinuidad.js";
import { Project } from "../models/Project.js";
import { etiquetaCentroCostoDe, resolverCentroCostoDeProyectos } from "../services/centroCostoDeProyectos.js";
import { sugerenciasEscalera } from "../services/escaleraContratacion.js";
import { esContratoVigente } from "../utils/contratoVigencia.js";
/**
 * RELACIONES LABORALES DE ARCA Y ANTIGÜEDAD: lo que se lee en la pestaña «Antigüedad ARCA» de
 * Documentos y lo que la hace sincronizar. Nada de acá escribe en ARCA; la sincronización sólo lee.
 * Mismo permiso que las altas automáticas (`/contratos/altas-arca/*`).
 */
const router = Router();
const permiso = requirePermission(["admin_contracts:view", "config_afip:view"]);
const BASE = "integrations.arcaSimplificacion.sincronizacionRelaciones";
const soloDigitos = (s) => String(s ?? "").replace(/\D/g, "");
const escaparRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const errorDe = (res, e) => {
    if (e instanceof CandadoArcaOcupado)
        return res.status(409).json({ error: e.message, ocupadaPor: e.tipo });
    return res.status(e?.status || 500).json({ error: String(e?.message || e) });
};
/** Las empresas con CUIT, como las ve la pantalla (filtro y rótulos). */
async function empresasConCuit() {
    const docs = await Company.find({ cuit: { $exists: true, $ne: "" } }).select("cuit razonSocial").sort({ razonSocial: 1 }).lean();
    return docs.map((e) => ({ _id: String(e._id), cuit: soloDigitos(e.cuit), razonSocial: String(e.razonSocial || "") })).filter((e) => e.cuit.length === 11);
}
/**
 * EL CONTRATO QUE RIGE EN WEPRODU, POR CUIL (06/12/2026). Es el de la persona en CUALQUIER proyecto, elegido en Mongo
 * con la regla de `getContratoActivo` (`contratosQueRigenDeLasPersonas`): una fila chica por persona. La persona se
 * encuentra por su CUIL (`metadata.cuit`, con o sin guiones), como en el resto de las pantallas de ARCA; con dos
 * usuarios para el mismo CUIL gana el que tiene uno vigente, y si no, el de alta más nueva.
 * `cuils` null = todas las personas del tenant (para filtrar por vigencia). `conUsuario`: los CUIL que tienen usuario,
 * para decir «sin usuario en WeProdu» o «sin contratos» en vez de un guion.
 */
async function contratosWeproduPorCuil(tenantObjectId, cuils, hoy) {
    const usuarios = await User.find({ tenantId: tenantObjectId, "metadata.cuit": { $exists: true, $ne: "" } }).select("metadata.cuit").lean();
    const usuariosPorCuil = new Map();
    for (const u of usuarios) {
        const c = soloDigitos(u.metadata?.cuit);
        if (c.length === 11 && (!cuils || cuils.has(c)))
            usuariosPorCuil.set(c, [...(usuariosPorCuil.get(c) || []), String(u._id)]);
    }
    const rigen = await contratosQueRigenDeLasPersonas([...usuariosPorCuil.values()].flat(), hoy, ["nombre_contrato", "contrato_id", "tipo_contrato_id", "empresaContratoId"]);
    const contrato = new Map();
    for (const [cuil, ids] of usuariosPorCuil) {
        const candidatos = ids
            .map((id) => [id, rigen.get(id)])
            .filter(([, c]) => !!c)
            .map(([id, c]) => ({
            vigente: esContratoVigente(c, hoy),
            alta: String(c.fecha_alta_contrato || ""),
            baja: String(c.fecha_baja_contrato || ""),
            tipo: String(c.nombre_contrato || ""),
            userId: id,
            projectId: c.projectId ? String(c.projectId) : null,
            empresaId: c.empresaContratoId ? String(c.empresaContratoId) : "",
            estadoContrato: c.estadoContrato ?? null,
            contrato_id: c.contrato_id,
            tipo_contrato_id: c.tipo_contrato_id,
        }));
        candidatos.sort((a, b) => Number(b.vigente) - Number(a.vigente) || b.alta.localeCompare(a.alta));
        if (candidatos[0])
            contrato.set(cuil, candidatos[0]);
    }
    return { contrato, conUsuario: new Set(usuariosPorCuil.keys()) };
}
/** `?tipos=a,b` → ["a", "b"]. */
const lista = (v) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
/**
 * GET /arca/relaciones/antiguedad?empresaId=&empresaCuit=&cuil=&q=&pagina=&porPagina=&orden=&direccion=&relacion=&contrato=&tipos=&liquidaciones=
 * Sin empresa: las filas GLOBALES (todas las empleadoras juntas). Con empresa: las de esa empleadora.
 * `cuil` trae a una persona (todas sus filas: la global y una por empleadora). `q` busca por nombre o CUIL.
 */
router.get("/antiguedad", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const empresas = await empresasConCuit();
        const filtro = { tenantId: req.tenantObjectId };
        const cuil = soloDigitos(req.query.cuil);
        if (cuil) {
            filtro.cuil = cuil;
        }
        else {
            const empresaId = String(req.query.empresaId || "");
            const empresaCuit = soloDigitos(req.query.empresaCuit) || (empresaId ? empresas.find((e) => e._id === empresaId)?.cuit : "");
            filtro.empleadoraCuit = empresaCuit && empresaCuit.length === 11 ? empresaCuit : null;
            const q = String(req.query.q || "").trim();
            if (q) {
                const d = soloDigitos(q);
                filtro.$or = [{ apellidoNombre: { $regex: escaparRegex(q), $options: "i" } }];
                if (d.length >= 3)
                    filtro.$or.push({ cuil: { $regex: `^${d}` } });
            }
        }
        /*
          LOS FILTROS DEL BOTÓN «FILTRAR» (06/12/2026, pedido del usuario), en el server porque la lista está paginada:
            · `relacion` activa | cerrada: si tiene una relación abierta en ARCA (campo guardado).
            · `tipos` y `liquidaciones`: la modalidad (tipo corto) y la liquidación de su relación MÁS RECIENTE (la misma
              que muestran las columnas). Se resuelve en Atlas: viajan sólo los CUIL que cumplen.
            · `contrato` vigente | no_vigente | sin_contrato: su contrato que rige en WeProdu.
          Cada uno restringe el conjunto de CUIL; la consulta paginada va con ese conjunto.
        */
        const hoy = hoyArgentina();
        const porEmpleadora = filtro.empleadoraCuit ? { empleadoraCuit: filtro.empleadoraCuit } : {};
        const restr = { permitidos: null, excluidos: null };
        const restringir = (set) => { restr.permitidos = restr.permitidos ? new Set([...restr.permitidos].filter((c) => set.has(c))) : set; };
        let todosLosContratos = null;
        if (!cuil) {
            const relacion = String(req.query.relacion || "");
            if (relacion === "activa")
                filtro.tieneRelacionAbierta = true;
            else if (relacion === "cerrada")
                filtro.tieneRelacionAbierta = { $ne: true };
            const tipos = lista(req.query.tipos);
            const liquidaciones = lista(req.query.liquidaciones);
            if (tipos.length || liquidaciones.length) {
                const cumple = {};
                if (tipos.length) {
                    const textos = await RelacionLaboralArca.distinct("modalidadContrato", { tenantId: req.tenantObjectId });
                    cumple.modalidad = { $in: textos.filter((t) => tipos.includes(tipoDeModalidadArca(t))) };
                }
                if (liquidaciones.length)
                    cumple.liquidacion = { $in: liquidaciones };
                const docs = await RelacionLaboralArca.aggregate([
                    { $match: { tenantId: req.tenantObjectId, ...porEmpleadora } },
                    { $project: { cuil: 1, fechaInicio: 1, modalidadContrato: 1, modLiquidacion: 1, abierta: { $cond: [{ $eq: ["$fechaFin", null] }, 1, 0] } } },
                    { $sort: { cuil: 1, abierta: -1, fechaInicio: -1 } },
                    { $group: { _id: "$cuil", modalidad: { $first: "$modalidadContrato" }, liquidacion: { $first: "$modLiquidacion" } } },
                    { $match: cumple },
                    { $project: { _id: 1 } },
                ]);
                restringir(new Set(docs.map((d) => String(d._id))));
            }
            const contrato = String(req.query.contrato || "");
            if (contrato === "vigente" || contrato === "no_vigente" || contrato === "sin_contrato") {
                todosLosContratos = await contratosWeproduPorCuil(req.tenantObjectId, null, hoy);
                const pares = [...todosLosContratos.contrato];
                if (contrato === "vigente")
                    restringir(new Set(pares.filter(([, c]) => c.vigente).map(([k]) => k)));
                else if (contrato === "no_vigente")
                    restringir(new Set(pares.filter(([, c]) => !c.vigente).map(([k]) => k)));
                else
                    restr.excluidos = new Set(todosLosContratos.contrato.keys());
            }
            if (restr.permitidos || restr.excluidos)
                filtro.cuil = { ...(restr.permitidos ? { $in: [...restr.permitidos] } : {}), ...(restr.excluidos ? { $nin: [...restr.excluidos] } : {}) };
        }
        /*
          PAGINADA EN EL SERVER (06/12/2026, pedido del usuario). Antes venían hasta 1000 filas de una (con 1645 personas,
          las últimas 645 no aparecían) y se ordenaban en el navegador. El orden va acá, por los campos guardados; las
          columnas que se arman por fila (modalidad, liquidación, último contrato) se calculan sólo para la página.
        */
        const CAMPO_ORDEN = { colaborador: "apellidoNombre", primeraAlta: "primeraAlta", antiguedad: "antiguedadDesdePrimeraAlta.dias", trabajados: "diasTrabajados", contratos: "cantidadContratos", ultima: "ultimaFecha" };
        const campoOrden = CAMPO_ORDEN[String(req.query.orden || "")] || "apellidoNombre";
        const sentido = req.query.direccion === "desc" ? -1 : 1;
        const porPagina = Math.min(500, Math.max(1, Number(req.query.porPagina) || Number(req.query.limit) || 50));
        const pagina = Math.max(1, Number(req.query.pagina) || 1);
        const [filas, total] = await Promise.all([
            AntiguedadArca.find(filtro).sort({ [campoOrden]: sentido, cuil: 1, empleadoraCuit: 1 }).skip((pagina - 1) * porPagina).limit(porPagina).lean(),
            AntiguedadArca.countDocuments(filtro),
        ]);
        /*
          EL TIPO DE CONTRATO DE CADA PERSONA (06/12/2026, pedido del usuario): la modalidad y la modalidad de liquidación
          de su relación MÁS RECIENTE en ARCA (la abierta si hay; si no, la de inicio más nuevo). En la fila de una
          empleadora, la de esa empleadora; en la global, la de cualquiera. Se resuelve en Atlas (una por persona):
          traer todas las relaciones de la página serían miles de filas.
        */
        const ultimas = new Map();
        if (filas.length) {
            const docs = await RelacionLaboralArca.aggregate([
                { $match: { tenantId: req.tenantObjectId, cuil: { $in: [...new Set(filas.map((f) => f.cuil))] }, ...porEmpleadora } },
                { $project: { cuil: 1, empleadoraCuit: 1, fechaInicio: 1, modalidadContrato: 1, modLiquidacion: 1, abierta: { $cond: [{ $eq: ["$fechaFin", null] }, 1, 0] } } },
                { $sort: { cuil: 1, abierta: -1, fechaInicio: -1 } },
                { $group: { _id: "$cuil", modalidad: { $first: "$modalidadContrato" }, liquidacion: { $first: "$modLiquidacion" }, abierta: { $first: "$abierta" }, empleadoraCuit: { $first: "$empleadoraCuit" }, inicio: { $first: "$fechaInicio" } } },
            ]);
            for (const d of docs)
                ultimas.set(String(d._id), { modalidad: String(d.modalidad || ""), liquidacion: String(d.liquidacion || ""), abierta: d.abierta === 1, empleadoraCuit: String(d.empleadoraCuit || ""), inicio: d.inicio ? isoDe(d.inicio) : null });
        }
        /*
          EL ÚLTIMO CONTRATO EN WEPRODU (06/12/2026, pedido del usuario): si tiene contrato vigente y su desde/hasta, como la
          columna «Último contrato» de Contratos (ver `contratosWeproduPorCuil`). Si ya se calculó para todos (el filtro por
          vigencia), se reusa; si no, sólo para la página.
        */
        /*
          LA ANTIGÜEDAD DISCRIMINADA POR EMPRESA (06/12/2026, pedido del usuario: «por empresa, no por años»). La de
          vacaciones es de una sola empleadora, así que un total sumado entre FZERO y 2030 confunde. Cada fila trae las
          filas por empleadora de la persona (días trabajados en cada una, desde cuándo y si sigue abierta). Con una
          empresa elegida, sólo esa.
        */
        const porEmpresa = new Map();
        if (filas.length) {
            const filasEmpresa = await AntiguedadArca.find({ tenantId: req.tenantObjectId, cuil: { $in: [...new Set(filas.map((f) => f.cuil))] }, empleadoraCuit: filtro.empleadoraCuit ? filtro.empleadoraCuit : { $ne: null } })
                .select("cuil empleadoraCuit diasTrabajados aniosTrabajados primeraAlta ultimaFecha tieneRelacionAbierta corte")
                .sort({ ultimaFecha: -1 })
                .lean();
            for (const e of filasEmpresa)
                porEmpresa.set(e.cuil, [...(porEmpresa.get(e.cuil) || []), { cuit: String(e.empleadoraCuit), dias: e.diasTrabajados, anios: e.aniosTrabajados, primeraAlta: isoDe(e.primeraAlta), ultimaFecha: isoDe(e.ultimaFecha), abierta: !!e.tieneRelacionAbierta, corte: e.corte?.fecha ? { ...e.corte, fecha: isoDe(e.corte.fecha) } : null }]);
        }
        const deLaPagina = todosLosContratos ?? (filas.length ? await contratosWeproduPorCuil(req.tenantObjectId, new Set(filas.map((f) => f.cuil)), hoy) : { contrato: new Map(), conUsuario: new Set() });
        /*
          LA DECISIÓN «SIGUE / NO SIGUE» (06/12/2026) es por razón social: la de la fila si se eligió una empresa; si no, la del
          contrato que rige en WeProdu; si no hay, la de la última relación en ARCA.
        */
        const cuitDeEmpresa = new Map(empresas.map((e) => [e._id, e.cuit]));
        const empresaDeDecision = (f) => filtro.empleadoraCuit || cuitDeEmpresa.get(deLaPagina.contrato.get(f.cuil)?.empresaId || "") || ultimas.get(f.cuil)?.empleadoraCuit || "";
        const decisiones = filas.length ? await DecisionContinuidad.find({ tenantId: req.tenantObjectId, cuil: { $in: [...new Set(filas.map((f) => f.cuil))] } }).lean() : [];
        const decisionDe = (cuil, cuit) => decisiones.find((d) => d.cuil === cuil && d.empresaCuit === cuit) || null;
        /*
          EL PRÓXIMO CONTRATO SUGERIDO (06/12/2026, pedido del usuario): la escalera de contratación (Configuración › Contratos ›
          Escalera) aplicada al contrato que rige en WeProdu, como si se lo renovara: desde el día siguiente a su baja (u hoy,
          si ya pasó), con ese contrato como el anterior. Un tiempo indeterminado vigente no tiene próximo. Con la escalera
          apagada, o un tipo que no entra, no hay sugerencia.
        */
        const sumarDia = (iso) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
        const pedidos = [];
        for (const f of filas) {
            const c = deLaPagina.contrato.get(f.cuil);
            if (!c || !c.empresaId || !/^\d{4}-\d{2}-\d{2}$/.test(c.baja))
                continue;
            const siguiente = sumarDia(c.baja);
            pedidos.push({ clave: f.cuil, userId: c.userId, empresaId: c.empresaId, contrato: { contrato_id: c.contrato_id, nombre_contrato: c.tipo, tipo_contrato_id: c.tipo_contrato_id }, inicio: siguiente > hoy ? siguiente : hoy, projectId: c.projectId, anterior: { alta: c.alta, baja: c.baja, estadoContrato: c.estadoContrato } });
        }
        const sugerencias = pedidos.length ? await sugerenciasEscalera(req.tenantObjectId, pedidos, hoy) : new Map();
        // EL PROYECTO DEL ÚLTIMO CONTRATO (06/12/2026, pedido del usuario), con su centro de costo como en Contratos.
        const idsProyecto = [...new Set([...deLaPagina.contrato.values()].map((c) => c.projectId).filter((id) => !!id && Types.ObjectId.isValid(id)))];
        const proyectosPagina = idsProyecto.length ? await Project.find({ _id: { $in: idsProyecto }, tenantId: req.tenantObjectId }).select("name metadata.centroCostoId metadata.centroCostoEmpresaTangoId").lean() : [];
        await resolverCentroCostoDeProyectos(proyectosPagina);
        const proyectoPorId = new Map(proyectosPagina.map((p) => [String(p._id), { nombre: String(p.name || ""), centroCosto: etiquetaCentroCostoDe(p) }]));
        const sugerenciaDe = (cuil) => {
            const s = sugerencias.get(cuil);
            if (!s || s.resultado === "sin_datos")
                return null;
            return { resultado: s.resultado, tipoNombre: s.tipoNombre, plazoMeses: s.plazoMeses, fin: s.fin, inicio: pedidos.find((p) => p.clave === cuil)?.inicio || null, motivo: s.motivo, alertas: s.alertas };
        };
        // Las opciones de los filtros de modalidad y liquidación: los valores distintos que hay (pocos).
        const [textosModalidad, textosLiquidacion] = await Promise.all([
            RelacionLaboralArca.distinct("modalidadContrato", { tenantId: req.tenantObjectId }),
            RelacionLaboralArca.distinct("modLiquidacion", { tenantId: req.tenantObjectId }),
        ]);
        const opciones = {
            tipos: [...new Set(textosModalidad.map(tipoDeModalidadArca))].sort((a, b) => a.localeCompare(b, "es")),
            liquidaciones: textosLiquidacion.map((t) => String(t || "").trim()).filter(Boolean).sort((a, b) => a.localeCompare(b, "es")),
        };
        res.json({
            total,
            pagina,
            porPagina,
            empresas,
            opciones,
            filas: filas.map((f) => ({
                cuil: f.cuil,
                empleadoraCuit: f.empleadoraCuit,
                apellidoNombre: f.apellidoNombre,
                primeraAlta: isoDe(f.primeraAlta),
                ultimaFecha: isoDe(f.ultimaFecha),
                antiguedadDesdePrimeraAlta: f.antiguedadDesdePrimeraAlta,
                diasTrabajados: f.diasTrabajados,
                aniosTrabajados: f.aniosTrabajados,
                cantidadContratos: f.cantidadContratos,
                tieneRelacionAbierta: !!f.tieneRelacionAbierta,
                empresas: f.empresas || [],
                calculadoEl: f.calculadoEl,
                ultimaRelacion: (() => {
                    const u = ultimas.get(f.cuil);
                    return u ? { ...u, tipo: tipoDeModalidadArca(u.modalidad) } : null;
                })(),
                ultimoContrato: (() => {
                    const c = deLaPagina.contrato.get(f.cuil);
                    return c ? { vigente: c.vigente, alta: c.alta, baja: c.baja, tipo: c.tipo, proyecto: (c.projectId && proyectoPorId.get(c.projectId)) || null } : null;
                })(),
                proximoSugerido: sugerenciaDe(f.cuil),
                continuidad: (() => {
                    const cuit = empresaDeDecision(f);
                    const d = cuit ? decisionDe(f.cuil, cuit) : null;
                    return { empresaCuit: cuit, decision: d?.decision ?? null, motivo: d?.motivo || "", decididoPorNombre: d?.decididoPorNombre || "", decididoEl: d?.decididoEl || null };
                })(),
                porEmpresa: porEmpresa.get(f.cuil) || [],
                // Por qué no hay último contrato: no hay usuario con ese CUIL, o lo hay pero sin contratos cargados.
                enWeprodu: deLaPagina.contrato.has(f.cuil) ? "con_contrato" : deLaPagina.conUsuario.has(f.cuil) ? "sin_contratos" : "sin_usuario",
            })),
        });
    }
    catch (e) {
        errorDe(res, e);
    }
});
/** GET /arca/relaciones/:cuil/relaciones — las relaciones de una persona, para el detalle. */
router.get("/persona/:cuil", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const cuil = soloDigitos(req.params.cuil);
        if (cuil.length !== 11) {
            res.status(400).json({ error: "CUIL inválido." });
            return;
        }
        // Sólo lo que dice ARCA. Las bajas se dan desde Gestión › Bajas ARCA, el único lugar (22/11/2026).
        const docs = await RelacionLaboralArca.find({ tenantId: req.tenantObjectId, cuil }).sort({ fechaInicio: -1 }).select("-rawLinea").lean();
        /*
          CUÁNDO SE REGISTRÓ EL ALTA (06/12/2026, pedido del usuario: «tengo inicio y fin y no el día que se hizo esa
          presentación»). El TXT de ARCA no la trae. La sabemos de las altas que pasaron por WeProdu: el contrato guarda
          `altaArcaPresentada` (fecha y vía). Se cruza por empleadora + fecha de inicio. `carga_masiva` / `altas_masivas`:
          la presentó WeProdu ese día. `externa` / `verificacion`: alguien la hizo en ARCA y WeProdu la encontró ese día
          (no es el día del registro). Las demás (lo anterior a WeProdu) no tienen fecha.
        */
        const registro = new Map();
        if (docs.length) {
            const patron = new RegExp(`^\\D*${cuil.split("").join("\\D*")}\\D*$`);
            const usuarios = await User.find({ tenantId: req.tenantObjectId, "metadata.cuit": patron }).select("_id").lean();
            if (usuarios.length) {
                const [empresas, altas] = await Promise.all([
                    Company.find({}).select("cuit").lean(),
                    UserProject.aggregate([
                        { $match: { userId: { $in: usuarios.map((u) => u._id) } } },
                        { $unwind: "$contracts" },
                        { $match: { "contracts.altaArcaPresentada.resultado": "presentada" } },
                        { $project: { _id: 0, empresa: "$contracts.empresaContratoId", alta: "$contracts.fecha_alta_contrato", fecha: "$contracts.altaArcaPresentada.fecha", via: "$contracts.altaArcaPresentada.via" } },
                    ]),
                ]);
                const cuitDe = new Map(empresas.map((e) => [String(e._id), soloDigitos(e.cuit)]));
                for (const a of altas) {
                    const alta = String(a.alta || "").slice(0, 10);
                    const cuit = cuitDe.get(String(a.empresa || ""));
                    if (cuit && /^\d{4}-\d{2}-\d{2}$/.test(alta) && a.fecha)
                        registro.set(`${cuit}|${alta}`, { fecha: new Date(a.fecha).toISOString(), via: String(a.via || "") });
                }
            }
        }
        res.json(docs.map((d) => ({ ...d, fechaInicio: isoDe(d.fechaInicio), fechaFin: isoDe(d.fechaFin), registro: registro.get(`${d.empleadoraCuit}|${isoDe(d.fechaInicio)}`) ?? null })));
    }
    catch (e) {
        errorDe(res, e);
    }
});
/**
 * PUT /arca/relaciones/relacion/:id/exclusion { excluir: boolean, motivo?: string } — marca (o desmarca) una
 * relación de ARCA para que NO cuente en la antigüedad, y recalcula a la persona en el acto (03/12/2026). Es
 * para relaciones mal cargadas en ARCA (una fecha de inicio tipeada con otro año); lo que ARCA dice no se
 * toca, sólo deja de sumar. Queda quién, cuándo y por qué. Con `excluir: false` vuelve a contar.
 */
/**
 * PUT /arca/relaciones/continuidad { cuil, empresaCuit, decision: "sigue" | "no_sigue" | null, motivo? } — si la persona sigue o
 * no en esa razón social en su próximo contrato (06/12/2026). «No sigue» pide motivo. `null` borra la decisión. No toca
 * contratos ni ARCA: la escalera la muestra como alerta al armar el próximo contrato con esa empleadora.
 */
router.put("/continuidad", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const cuil = soloDigitos(req.body?.cuil);
        const empresaCuit = soloDigitos(req.body?.empresaCuit);
        const decision = req.body?.decision ?? null;
        const motivo = String(req.body?.motivo || "").trim();
        if (cuil.length !== 11 || empresaCuit.length !== 11) {
            res.status(400).json({ error: "Falta el CUIL de la persona o el CUIT de la empresa." });
            return;
        }
        if (decision !== null && decision !== "sigue" && decision !== "no_sigue") {
            res.status(400).json({ error: "Decisión inválida." });
            return;
        }
        if (decision === "no_sigue" && !motivo) {
            res.status(400).json({ error: "Escribí el motivo de «No sigue»." });
            return;
        }
        // La persona tiene que ser de este tenant (en ARCA o en WeProdu).
        const existe = await AntiguedadArca.exists({ tenantId: req.tenantObjectId, cuil });
        if (!existe) {
            res.status(404).json({ error: "No hay relaciones de ARCA para ese CUIL." });
            return;
        }
        if (decision === null) {
            await DecisionContinuidad.deleteOne({ tenantId: req.tenantObjectId, cuil, empresaCuit });
            res.json({ ok: true, decision: null });
            return;
        }
        const por = req.user?.userId && Types.ObjectId.isValid(req.user.userId) ? new Types.ObjectId(req.user.userId) : null;
        const u = por ? await User.findById(por).select("firstName lastName email metadata.fullName").lean().catch(() => null) : null;
        const porNombre = u ? u.metadata?.fullName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || "" : req.user?.email || "";
        const d = await DecisionContinuidad.findOneAndUpdate({ tenantId: req.tenantObjectId, cuil, empresaCuit }, { $set: { decision, motivo, decididoPor: por, decididoPorNombre: porNombre, decididoEl: new Date() } }, { upsert: true, new: true }).lean();
        res.json({ ok: true, decision: d?.decision ?? decision });
    }
    catch (e) {
        errorDe(res, e);
    }
});
router.put("/relacion/:id/exclusion", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        if (!Types.ObjectId.isValid(String(req.params.id))) {
            res.status(400).json({ error: "Id de relación inválido." });
            return;
        }
        const excluir = req.body?.excluir === true;
        const motivo = String(req.body?.motivo || "").trim();
        if (excluir && !motivo) {
            res.status(400).json({ error: "Escribí el motivo de la exclusión." });
            return;
        }
        const por = req.user?.userId && Types.ObjectId.isValid(req.user.userId) ? new Types.ObjectId(req.user.userId) : null;
        const u = por ? await User.findById(por).select("firstName lastName email metadata.fullName").lean().catch(() => null) : null;
        const porNombre = u ? u.metadata?.fullName || `${u.firstName || ""} ${u.lastName || ""}`.trim() || u.email || "" : req.user?.email || "";
        const r = await excluirRelacionDeAntiguedad({ tenantId: req.tenantObjectId, relacionId: new Types.ObjectId(String(req.params.id)), excluir, motivo, por, porNombre, hoy: hoyArgentina() });
        res.json(r);
    }
    catch (e) {
        if (e instanceof RelacionArcaNoEncontrada) {
            res.status(404).json({ error: e.message });
            return;
        }
        errorDe(res, e);
    }
});
/**
 * POST /arca/relaciones/personas { cuils } — las relaciones de VARIAS personas, resumidas, de la más
 * nueva a la más vieja. Es la columna «Contratos en ARCA» de Contratación → Contratos, para cruzar lo
 * que dice WeProdu con lo que dice ARCA sin abrir persona por persona.
 *
 * Una sola consulta para toda la página y sólo los campos que la celda muestra: con Atlas lejos lo que
 * pesa son los bytes (ver memoria «Atlas dev lento por volumen»). El detalle completo de una persona
 * sigue saliendo de `/persona/:cuil`, cuando se abre.
 */
router.post("/personas", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const cuils = [...new Set((Array.isArray(req.body?.cuils) ? req.body.cuils : []).map(soloDigitos).filter((c) => c.length === 11))].slice(0, 1000);
        const relaciones = {};
        if (cuils.length) {
            const docs = await RelacionLaboralArca.find({ tenantId: req.tenantObjectId, cuil: { $in: cuils } })
                .sort({ fechaInicio: -1 })
                .select("cuil empleadoraCuit fechaInicio fechaFin modalidadContrato puestoDesempenado -_id")
                .lean();
            for (const d of docs) {
                (relaciones[d.cuil] ||= []).push({ empleadoraCuit: d.empleadoraCuit, fechaInicio: isoDe(d.fechaInicio), fechaFin: isoDe(d.fechaFin), modalidadContrato: d.modalidadContrato || "", puestoDesempenado: d.puestoDesempenado || "" });
            }
        }
        res.json({ empresas: await empresasConCuit(), relaciones });
    }
    catch (e) {
        errorDe(res, e);
    }
});
/** Tenants cuya auditoría se está recalculando por detrás (para no dispararla dos veces). */
const recalculando = new Set();
/** GET /arca/relaciones/estado — la sincronización: config, en curso, última corrida y totales. */
router.get("/estado", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const tenantId = String(req.tenantObjectId);
        const [t, relaciones, personas, cred] = await Promise.all([
            Tenant.findById(req.tenantObjectId).select(BASE).lean(),
            RelacionLaboralArca.countDocuments({ tenantId: req.tenantObjectId }),
            AntiguedadArca.countDocuments({ tenantId: req.tenantObjectId, empleadoraCuit: null }),
            credencialesDe(tenantId),
        ]);
        const sr = t?.integrations?.arcaSimplificacion?.sincronizacionRelaciones || {};
        const ocupada = quienTiene(tenantId);
        /*
          Los totales de la auditoría son lo que dice la barra («N para que mire una persona» y, aparte, las altas
          históricas). Los guardados antes del 22/11/2026 no traen las históricas: se recalculan una vez, por detrás.
        */
        if (sr.auditoria?.totales && sr.auditoria.totales.historicasArcaPosterior === undefined && !recalculando.has(tenantId)) {
            recalculando.add(tenantId);
            void recalcularAuditoriaArca(tenantId).finally(() => recalculando.delete(tenantId));
        }
        res.json({
            auditoria: sr.auditoria ? { el: sr.auditoria.el || null, totales: sr.auditoria.totales || null } : null,
            config: configSyncDe(sr),
            ultimoDia: sr.ultimoDia || null,
            ultimaSync: sr.ultimaSync || null,
            enCurso: syncEnCurso(tenantId),
            arcaOcupadaPor: ocupada && ocupada.tipo !== "relaciones" ? NOMBRE_CORRIDA[ocupada.tipo] : null,
            hayCredenciales: !!cred,
            totales: { relaciones, personas },
            hoy: hoyArgentina(),
        });
    }
    catch (e) {
        errorDe(res, e);
    }
});
/** POST /arca/relaciones/sincronizar { meses? } — arranca la sincronización ya mismo y vuelve enseguida. */
router.post("/sincronizar", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const tenantId = String(req.tenantObjectId);
        if (syncEnCurso(tenantId)) {
            res.status(409).json({ enCurso: true, error: "Ya hay una sincronización en curso. Esperá a que termine." });
            return;
        }
        const ocupada = quienTiene(tenantId);
        if (ocupada)
            throw new CandadoArcaOcupado(ocupada.tipo);
        const t = await Tenant.findById(req.tenantObjectId).select(BASE).lean();
        const cfg = configSyncDe(t?.integrations?.arcaSimplificacion?.sincronizacionRelaciones);
        const meses = Number.isInteger(Number(req.body?.meses)) && Number(req.body.meses) >= 1 ? Math.min(24, Number(req.body.meses)) : cfg.meses;
        // Sin `await`: la corrida sigue por su cuenta y la pantalla la sigue por GET /estado.
        void sincronizarRelacionesTenant(tenantId, { meses, automatica: false }).catch((e) => console.error("[sync-relaciones-arca] manual:", e?.message || e));
        res.status(202).json({ arrancada: true, meses });
    }
    catch (e) {
        errorDe(res, e);
    }
});
/*
  SINCRONIZAR BAJAS A LOS CONTRATOS (etapa 3, paso 2, 19/11/2026): lleva al contrato las bajas que ARCA
  ya tiene en el espejo, sólo con evidencia fuerte (`services/arca/bajasArcaContratos.ts`). Primero se
  mira (GET), después se aplica (POST); el POST vuelve a calcular el plan acá y escribe sólo lo que sigue
  igual. Cada escritura queda en la auditoría de contratos a nombre de quien apretó el botón.
*/
const itemParaPantalla = ({ bajaCruda, altaCruda, ...x }) => x;
/** GET /arca/relaciones/bajas-contratos — qué se escribiría y qué no, con por qué. No escribe. */
router.get("/bajas-contratos", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const plan = await planDeBajasArca(req.tenantObjectId);
        res.json({ ...plan, items: plan.items.map(itemParaPantalla), enCurso: syncEnCurso(String(req.tenantObjectId)) });
    }
    catch (e) {
        errorDe(res, e);
    }
});
/*
  AUDITORÍA ARCA (etapa 5, 20/11/2026): lo que no encaja entre WeProdu y ARCA, para que lo mire una persona
  (`services/arca/auditoriaArca.ts`). Sólo lectura. Abrir la pestaña deja los totales guardados, que es lo
  que el contador lee sin recalcular.
*/
/** GET /arca/relaciones/auditoria — las secciones completas. */
router.get("/auditoria", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const a = await auditoriaArca(req.tenantObjectId);
        await guardarTotalesAuditoria(req.tenantObjectId, a.totales).catch(() => { });
        res.json(a);
    }
    catch (e) {
        errorDe(res, e);
    }
});
/** GET /arca/relaciones/auditoria/resumen — los totales guardados (barato: el contador del menú y la pestaña). */
router.get("/auditoria/resumen", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        res.json(await totalesGuardados(req.tenantObjectId));
    }
    catch (e) {
        errorDe(res, e);
    }
});
/** POST /arca/relaciones/bajas-contratos/aplicar { claves?: string[] } — escribe las bajas (todas las aplicables, o esas). */
router.post("/bajas-contratos/aplicar", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        if (syncEnCurso(String(req.tenantObjectId))) {
            res.status(409).json({ error: "Hay una sincronización de Relaciones Laborales en curso: esperá a que termine, así las bajas salen del espejo actualizado." });
            return;
        }
        const claves = Array.isArray(req.body?.claves) ? req.body.claves.map(String) : undefined;
        const r = await aplicarBajasArca(req.tenantObjectId, { claves });
        res.json({ escritos: r.escritos.map(itemParaPantalla), cambiaron: r.cambiaron.map(itemParaPantalla) });
    }
    catch (e) {
        errorDe(res, e);
    }
});
/** GET /arca/relaciones/sync-config */
router.get("/sync-config", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const t = await Tenant.findById(req.tenantObjectId).select(BASE).lean();
        res.json(configSyncDe(t?.integrations?.arcaSimplificacion?.sincronizacionRelaciones));
    }
    catch (e) {
        errorDe(res, e);
    }
});
/** PUT /arca/relaciones/sync-config { activa?, hora?: "HH:MM", meses?: 1..24 } */
router.put("/sync-config", requireTenant, authenticateToken, permiso, async (req, res) => {
    try {
        const set = {};
        if (req.body?.hora !== undefined) {
            if (!/^\d{1,2}:\d{2}$/.test(String(req.body.hora)) || horaDe(req.body.hora).hora !== Number(String(req.body.hora).split(":")[0])) {
                res.status(400).json({ error: "La hora tiene que ser HH:MM (00:00 a 23:59)." });
                return;
            }
            const { hora, minuto } = horaDe(req.body.hora);
            set[`${BASE}.hora`] = `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`;
        }
        if (req.body?.meses !== undefined) {
            const n = Number(req.body.meses);
            if (!Number.isInteger(n) || n < 1 || n > 24) {
                res.status(400).json({ error: "Los meses tienen que ser un entero entre 1 y 24." });
                return;
            }
            set[`${BASE}.meses`] = n;
        }
        if (req.body?.activa !== undefined)
            set[`${BASE}.activa`] = req.body.activa === true;
        const t = await Tenant.findById(req.tenantObjectId).select(BASE).lean();
        const sr = t?.integrations?.arcaSimplificacion?.sincronizacionRelaciones || {};
        const cfg = configSyncDe({ ...sr, ...(set[`${BASE}.hora`] ? { hora: set[`${BASE}.hora`] } : {}), ...(set[`${BASE}.meses`] ? { meses: set[`${BASE}.meses`] } : {}), activa: req.body?.activa !== undefined ? req.body.activa === true : sr.activa });
        // Al prender después de la hora de hoy, hoy ya no corre: si se quiere ahora, está «Sincronizar ahora».
        if (req.body?.activa === true && !sr.activa && yaPasoLaHora(horaDe(cfg.hora)))
            set[`${BASE}.ultimoDia`] = hoyArgentina();
        if (Object.keys(set).length > 0)
            await Tenant.updateOne({ _id: req.tenantObjectId }, { $set: set });
        res.json(cfg);
    }
    catch (e) {
        errorDe(res, e);
    }
});
export const arcaRelacionesRoutes = router;
export default router;
