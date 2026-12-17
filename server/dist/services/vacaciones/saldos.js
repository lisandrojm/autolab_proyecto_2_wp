import { Types } from "mongoose";
import { rolDelMiembroHoy } from "../../compartido/configDelEquipo.js";
import { Vacation } from "../../models/Vacation.js";
import { VacationConfig } from "../../models/VacationConfig.js";
import { User } from "../../models/User.js";
import UserProject from "../../models/UserProject.js";
import { lectorDeDiasPorCampania } from "./diasPorCampania.js";
import { AntiguedadArca } from "../../models/AntiguedadArca.js";
import { Company } from "../../models/Company.js";
import { textoAntiguedad } from "../../compartido/antiguedadTexto.js";
import { fechaISO, hoyArgentina } from "../../utils/contratoVigencia.js";
import { contratosQueRigenDeLasPersonas } from "../../utils/contratosQueRigen.js";
import { contratoVigenteDeComputo } from "../../utils/contratoDeComputo.js";
import { lectorDeTiposDeContrato } from "./tiposDeContrato.js";
import { baseDeAntiguedad, empresaDeComputo, isoDia } from "../../utils/antiguedadArca.js";
/*
  LOS CONTRATOS DE LAS PERSONAS, EN CUATRO CAMPOS POR CONTRATO.

  Las cuentas se siguen haciendo en JavaScript y con las mismas funciones que antes —la antigüedad
  decide días de licencia por ley, y eso no se reescribe en una agregación—. En vez del contrato entero
  viajan las dos fechas que miden el período, la de carga (que desempata cuál rige) y los nombres que
  la pantalla muestra.

  En TANDAS PARALELAS (02/12/2026): son casi 3 MB y contra Atlas una sola consulta va a ~100 KB/s por
  conexión; partida en varias, cada una usa su conexión (medido: 7 s contra 1,3 s en otra consulta).
*/
const TANDAS_DE_VINCULOS = 8;
async function vinculosDeLasPersonas(idsUsuarios) {
    if (idsUsuarios.length === 0)
        return [];
    const porTanda = Math.ceil(idsUsuarios.length / TANDAS_DE_VINCULOS);
    const tandas = [];
    for (let i = 0; i < idsUsuarios.length; i += porTanda)
        tandas.push(idsUsuarios.slice(i, i + porTanda));
    const partes = await Promise.all(tandas.map((ids) => UserProject.aggregate([
        { $match: { userId: { $in: ids } } },
        {
            $project: {
                _id: 0,
                userId: 1,
                nombre_rol_frame: 1,
                rol_frame_id: 1,
                nombre_proyecto: 1,
                contracts: {
                    $map: {
                        input: { $ifNull: ["$contracts", []] },
                        as: "c",
                        in: {
                            estadoContrato: "$$c.estadoContrato", fecha_alta_contrato: "$$c.fecha_alta_contrato",
                            fecha_baja_contrato: "$$c.fecha_baja_contrato",
                            nombre_rol_frame: "$$c.nombre_rol_frame",
                            // La empleadora del contrato: con ella se discriminan las vacaciones y la antigüedad por empresa.
                            empresaContratoId: "$$c.empresaContratoId",
                            nombre_empresa_contrato: "$$c.nombre_empresa_contrato",
                            nombre_contrato: "$$c.nombre_contrato",
                            // El tipo y la carga: para el contrato vigente en la empresa de cómputo (campaña de goce por tipo de contrato).
                            tipo_contrato_id: "$$c.tipo_contrato_id",
                            // El tipo del catálogo (lo creado en WeProdu tiene `tipo_contrato_id` 0): ver `tiposDeContrato.ts`.
                            contrato_id: "$$c.contrato_id",
                            fecha_carga: "$$c.fecha_carga",
                        },
                    },
                },
            },
        },
    ])));
    return partes.flat();
}
export async function saldosDeVacaciones(tenantId, tenantObjectId, selectedYear, opciones = {}) {
    /*
      LOS USUARIOS, SIN SUS VÍNCULOS POBLADOS.
  
      Acá se traían los 1576 usuarios del tenant con `metadata.projects` POBLADO ENTERO —o sea con
      los 7462 contratos— y el `metadata` completo de cada uno: 10,8 MB. La consulta no terminaba
      dentro del request, así que la pantalla se quedaba con una lista vacía y decía «no se
      encontraron usuarios».
  
      De todo eso se usan tres cosas —cuántos días trabajó, con qué rol empresa y qué contrato rige—
      que se calculan más abajo con una sola consulta liviana, y `metadata.activo`, que es el único
      campo del `metadata` que la pantalla mira.
    */
    // Con `userIds` se calcula sólo para esas personas (el plan de vacaciones por proyecto pide su equipo).
    const filtroUsuarios = { tenantId, isSystem: { $ne: true } };
    if (opciones.userIds)
        filtroUsuarios._id = { $in: opciones.userIds.map((id) => new Types.ObjectId(String(id))) };
    const users = await User.find(filtroUsuarios)
        .select("firstName lastName email hireDate extraVacationDays usarDiasEmpresa carryOverVacationDays metadata.activo metadata.cuit metadata.roles_frame projectIds")
        .lean();
    /*
      LOS ROLES EMPRESA PROPIOS DE LA FICHA (`metadata.roles_frame`), POR NOMBRE.
  
      Son los que la tarjeta de Usuarios muestra como «Rol/es Empresa» y los que `externalInfo.rolFrames`
      suma en `routes/users.ts`. Quien no tiene proyecto ni contrato (un fotógrafo cargado sólo en la
      ficha) no tiene otro rol que éste, y la grilla decía «Sin rol empresa» aunque su tarjeta dijera
      FOTOGRAFO. Una sola consulta por los ids de todos, sólo el nombre.
    */
    /*
      TODO LO QUE SIGUE DEPENDE SÓLO DE `users`, Y SE PIDE JUNTO (02/12/2026).
  
      Eran once consultas en serie: con la base en Atlas cada una espera la anterior, y la pantalla
      tardaba más que el corte de 60 s del front («No se pudieron cargar los balances de vacaciones»).
      Se lanzan todas acá y cada bloque de abajo espera la suya donde la usa; las cuentas no cambian.
    */
    const idsUsuarios = users.map((u) => u._id);
    const cuilsDeUsuarios = users.map((u) => String(u.metadata?.cuit || "").replace(/\D/g, "")).filter((c) => c.length === 11);
    const filtroDePersonasPedido = opciones.userIds ? { userId: { $in: idsUsuarios } } : {};
    const vinculosPedido = vinculosDeLasPersonas(idsUsuarios);
    const contratoQueRigePedido = contratosQueRigenDeLasPersonas(idsUsuarios, hoyArgentina(), ["nombre_contrato", "tipo_contrato"]);
    const overridesPedido = import("../../models/UserVacationBalance.js").then(({ UserVacationBalance }) => UserVacationBalance.find({ tenantId, year: selectedYear, ...filtroDePersonasPedido }).lean().exec());
    const vacacionesPedido = Vacation.find({
        tenantId,
        ...filtroDePersonasPedido,
        status: { $nin: ["rejected", "cancelled"] },
        $or: [{ periodoSaldo: selectedYear }, { periodoSaldo: null, startDate: { $gte: new Date(selectedYear, 0, 1), $lte: new Date(selectedYear, 11, 31, 23, 59, 59, 999) } }],
    }).lean().exec();
    const configPedido = VacationConfig.findOne({ tenantId }).exec();
    // Los Días Extra y el «Días Empresa» de la campaña de este año (11/12/2026: ya no son de la persona).
    const diasCampaniaPedido = lectorDeDiasPorCampania(tenantObjectId || tenantId, selectedYear, opciones.userIds ? idsUsuarios : undefined);
    const arcaGlobalPedido = cuilsDeUsuarios.length
        ? AntiguedadArca.find({ tenantId: tenantObjectId || tenantId, empleadoraCuit: null, cuil: { $in: cuilsDeUsuarios } })
            .select("cuil primeraAlta ultimaFecha diasTrabajados antiguedadDesdePrimeraAlta cantidadContratos empresas tieneRelacionAbierta calculadoEl")
            .lean()
            .exec()
        : Promise.resolve([]);
    const arcaPorEmpresaPedido = cuilsDeUsuarios.length
        ? AntiguedadArca.find({ tenantId: tenantObjectId || tenantId, empleadoraCuit: { $ne: null }, cuil: { $in: cuilsDeUsuarios } })
            .select("cuil empleadoraCuit diasTrabajados primeraAlta ultimaFecha tieneRelacionAbierta cantidadContratos")
            .lean()
            .exec()
        : Promise.resolve([]);
    const empresasPedido = Company.find({}).select("cuit razonSocial").lean().exec();
    const tiposPedido = lectorDeTiposDeContrato();
    // Con `.exec()` cada consulta es una promesa que corre UNA vez (una Query de Mongoose se ejecuta de
    // nuevo en cada `.then`). Si una falla, las otras ya no tienen quién las espere: se marcan atendidas
    // para no dejar un rechazo suelto; el error sigue saliendo por el `await` de la que falló.
    for (const pedido of [vinculosPedido, contratoQueRigePedido, overridesPedido, vacacionesPedido, configPedido, arcaGlobalPedido, arcaPorEmpresaPedido, empresasPedido, tiposPedido])
        pedido.catch(() => { });
    const idsRolesPropios = new Set();
    for (const u of users)
        for (const id of u.metadata?.roles_frame || [])
            if (id)
                idsRolesPropios.add(String(id));
    const nombreDeRolPropio = new Map();
    if (idsRolesPropios.size) {
        const { RoleFrame } = await import("../../models/RoleFrame.js");
        const filas = await RoleFrame.find({ _id: { $in: Array.from(idsRolesPropios) } }).select("name").lean();
        for (const rf of filas)
            if (rf.name)
                nombreDeRolPropio.set(String(rf._id), rf.name);
    }
    const rolesPropiosDe = (u) => (u.metadata?.roles_frame || [])
        .map((id) => ({ id: String(id), nombre: nombreDeRolPropio.get(String(id)) || "" }))
        .filter((r) => r.nombre);
    // Los contratos en cuatro campos por contrato (ver `vinculosDeLasPersonas`).
    const vinculos = await vinculosPedido;
    // El contrato que rige de cada persona, elegido adentro de Mongo: una fila chica por usuario.
    const contratoQueRigeDe = await contratoQueRigePedido;
    const vinculosPorUsuario = new Map();
    for (const v of vinculos) {
        const clave = String(v.userId);
        if (!vinculosPorUsuario.has(clave))
            vinculosPorUsuario.set(clave, []);
        vinculosPorUsuario.get(clave).push(v);
    }
    /**
     * EL ROL EMPRESA CON EL QUE FIGURA HOY.
     *
     * Misma regla que tenía la pantalla: el último contrato no vencido que declare uno y, si ninguno
     * lo declara, el del vínculo con el proyecto. Si tampoco hay vínculo que lo diga, los roles propios
     * de la ficha (todos, como los muestra la tarjeta de Usuarios). Van ÚLTIMOS y no sumados: la
     * columna dice con qué rol figura HOY, y eso lo fija el contrato cuando lo hay; la ficha es lo
     * declarado de la persona, que sólo alcanza cuando no hay nada contratado que lo diga.
     */
    // Desde el 30/10/2026 manda el rol del EQUIPO del proyecto donde rige su contrato (`rolDelMiembroHoy`):
    // con el del último contrato, terminar una jornada cambiaba el rol que se veía.
    const hoyRol = hoyArgentina();
    /**
     * Lo mismo, como LISTA (10/11/2026): la pantalla dibuja un badge por rol, y partir el texto por la
     * coma rompería un rol que la lleve en el nombre. Vacía = sin rol empresa.
     */
    const rolesEmpresaDe = (misVinculos, rolesPropios) => {
        const rol = rolDelMiembroHoy(misVinculos, hoyRol);
        if (rol)
            return [rol];
        return rolesPropios.map((r) => r.nombre).filter(Boolean);
    };
    const rolEmpresaDe = (misVinculos, rolesPropios) => rolesEmpresaDe(misVinculos, rolesPropios).join(", ") || "Sin rol empresa";
    // 2. Fetch all overrides for the selected year
    // Con `userIds` (el perfil de la app, una solicitud, el plan) sólo los de esas personas, no los de todo el tenant.
    const overrides = await overridesPedido;
    const overridesMap = new Map(overrides.map((o) => [o.userId.toString(), o]));
    /*
      LAS VACACIONES QUE DESCUENTAN DE ESTE PERÍODO. Una vacación cuenta en el año de su `periodoSaldo`
      si lo tiene (las del plan de vacaciones por proyecto lo fijan: la temporada 2026/27 descuenta de
      2026 aunque el bloque caiga en enero) y, si no lo tiene, en el año en que empieza, como siempre.
    */
    const allVacations = await vacacionesPedido;
    // Map vacations by user
    const userVacationsMap = new Map();
    for (const v of allVacations) {
        const uIdStr = v.userId.toString();
        if (!userVacationsMap.has(uIdStr)) {
            userVacationsMap.set(uIdStr, []);
        }
        userVacationsMap.get(uIdStr).push(v);
    }
    // Get global vacation config for benefit days & carry over settings
    const globalConfig = await configPedido;
    const globalBenefitDays = globalConfig?.diasBeneficio || 0;
    const diasCampania = await diasCampaniaPedido;
    const isArrastreEnabled = globalConfig?.permiteArrastre || false;
    /*
      LA ANTIGÜEDAD SEGÚN ARCA, CUANDO LA HAY.
  
      `AntiguedadArca` es la cuenta hecha sobre las relaciones laborales que ARCA tiene registradas
      de la persona con las empleadoras del tenant (Documentos → Antigüedad ARCA): los días de cada
      relación sumados, sin contar dos veces los que se solapan. Es el registro oficial, así que si la
      persona está ahí, esa cuenta reemplaza a la suma de contratos de WeProdu (que cuenta dos veces
      un día con dos contratos y no sabe nada de lo anterior a WeProdu). Se usa la fila GLOBAL (todas
      las empleadoras juntas). Quien no está en ARCA sigue como antes: contratos, o la fecha de ingreso.
      La respuesta dice de dónde salió cada antigüedad (`antiguedad.fuente`) para poder explicarlo.
    */
    const cuilDe = (u) => String(u.metadata?.cuit || "").replace(/\D/g, "");
    const isoDe = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
    const arcaPorCuil = new Map();
    {
        for (const f of await arcaGlobalPedido)
            arcaPorCuil.set(f.cuil, f);
    }
    /*
      POR EMPRESA (pedido del 17/10/2026). Cada persona puede haber trabajado para varias empleadoras,
      y la pantalla tiene que poder compararlas: una fila por (persona, empresa) con su antigüedad en
      ESA empresa, sus días por ley y las vacaciones que tomó estando contratada por ella.
       - La antigüedad por empresa sale de las filas por empleadora de `AntiguedadArca`; sin ARCA, de
         los contratos de WeProdu agrupados por su empleadora.
       - Una vacación es de la empresa del contrato que regía el día en que empezó (el contrato tiene
         `empresaContratoId`); si ningún contrato la cubre, queda «Sin empresa».
       - Los días extra, el beneficio y el arrastre son de la PERSONA, no de una empresa: van en la fila
         acumulada y no se reparten.
    */
    const empresasDoc = await empresasPedido;
    const soloDigitos = (v) => String(v ?? "").replace(/\D/g, "");
    const empresaPorCuit = new Map();
    const tipoDelContrato = await tiposPedido;
    const empresaPorId = new Map();
    for (const e of empresasDoc) {
        const item = { id: String(e._id), cuit: soloDigitos(e.cuit), nombre: String(e.razonSocial || "") };
        if (item.cuit.length === 11)
            empresaPorCuit.set(item.cuit, item);
        empresaPorId.set(item.id, item);
    }
    const arcaPorEmpresa = new Map();
    {
        for (const f of await arcaPorEmpresaPedido) {
            if (!arcaPorEmpresa.has(f.cuil))
                arcaPorEmpresa.set(f.cuil, []);
            arcaPorEmpresa.get(f.cuil).push(f);
        }
    }
    /*
      LA ANTIGÜEDAD ES DE UNA SOLA EMPRESA (15/11/2026, pedido del usuario). Ya no se suman los días de
      todas las empleadoras: cuenta la de la «empresa de cómputo» (`empresaDeComputo`): la vigente, o la
      primera de la precedencia manual que la persona tenga. Quien pasó de FZERO a 2030 tiene la
      antigüedad de 2030, sin arrastrar FZERO. La fila global de ARCA queda para auditar.
  
      Se sigue sumando (lo de antes) si la configuración lo pide (`sumarEntreEmpresas`) o si el período ya
      cerró: un año pasado conserva el número con que se liquidó.
    */
    const computo = globalConfig?.computoAntiguedad || {};
    const hoyISO = hoyArgentina();
    const periodoCerrado = selectedYear < Number(hoyISO.slice(0, 4));
    const motivoSuma = computo.sumarEntreEmpresas === true ? "config" : periodoCerrado ? "periodoCerrado" : null;
    const modoComputo = computo.modo === "precedenciaManual" ? "precedenciaManual" : "empresaVigente";
    // La precedencia se guarda por id de empresa; se compara por CUIT (ARCA) o por id (contratos sin CUIT cargado).
    const precedenciaClaves = (computo.precedencia || []).map((id) => empresaPorId.get(String(id))?.cuit || String(id));
    const nombreDeEmpresa = (clave) => empresaPorCuit.get(clave)?.nombre || empresaPorId.get(clave)?.nombre || clave;
    /** Los días por ley (LCT) para `dias` trabajados, proyectados hasta `hasta` si la relación sigue. Misma regla que la fila acumulada. */
    const diasPorLeyDe = (dias, hasta) => {
        const now = new Date();
        let proyectados = dias;
        if (hasta && hasta > now)
            proyectados += Math.max(0, Math.ceil((hasta.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
        const anios = proyectados / 365;
        if (anios < 0.5)
            return Math.floor(proyectados / 20) || 0;
        if (anios < 5)
            return 14;
        if (anios < 10)
            return 21;
        if (anios < 20)
            return 28;
        return 35;
    };
    const yearEndDeProyeccion = new Date(selectedYear, 11, 31, 23, 59, 59, 999);
    /** La empresa del contrato que cubría ese día, entre todos los contratos de la persona. */
    const empresaDelDia = (misVinculos, dia) => {
        const t = dia.getTime();
        let mejor = null;
        for (const v of misVinculos) {
            for (const ct of v.contracts || []) {
                if (!ct.fecha_alta_contrato || !ct.empresaContratoId)
                    continue;
                const alta = new Date(ct.fecha_alta_contrato).getTime();
                const baja = ct.fecha_baja_contrato ? new Date(ct.fecha_baja_contrato).setHours(23, 59, 59, 999) : Infinity;
                if (t < alta || t > baja)
                    continue;
                if (!mejor || alta > new Date(mejor.fecha_alta_contrato).getTime())
                    mejor = ct;
            }
        }
        if (!mejor)
            return null;
        return empresaPorId.get(String(mejor.empresaContratoId)) || { id: String(mejor.empresaContratoId), cuit: "", nombre: String(mejor.nombre_empresa_contrato || "Empresa") };
    };
    // Helper: calculate seniority text
    const { differenceInYears, differenceInMonths, differenceInDays } = await import("date-fns");
    const calculateSeniorityText = (hireDate, contractsDays = 0) => {
        if (contractsDays > 0) {
            const years = Math.floor(contractsDays / 365);
            const remainingAfterYears = contractsDays % 365;
            const months = Math.floor(remainingAfterYears / 30);
            const days = remainingAfterYears % 30;
            const parts = [];
            if (years > 0)
                parts.push(`${years} ${years === 1 ? "año" : "años"}`);
            if (months > 0)
                parts.push(`${months} ${months === 1 ? "mes" : "meses"}`);
            if (days > 0)
                parts.push(`${days} ${days === 1 ? "día" : "días"}`);
            return parts.length > 0 ? parts.join(", ") : "0 días";
        }
        if (!hireDate)
            return "—";
        const now = new Date();
        const years = differenceInYears(now, hireDate);
        const months = differenceInMonths(now, hireDate) % 12;
        const tempDate = new Date(hireDate);
        tempDate.setFullYear(tempDate.getFullYear() + years);
        tempDate.setMonth(tempDate.getMonth() + months);
        const days = differenceInDays(now, tempDate);
        const parts = [];
        if (years > 0)
            parts.push(`${years} ${years === 1 ? "año" : "años"}`);
        if (months > 0)
            parts.push(`${months} ${months === 1 ? "mes" : "meses"}`);
        if (days > 0)
            parts.push(`${days} ${days === 1 ? "día" : "días"}`);
        return parts.length > 0 ? parts.join(", ") : "0 días";
    };
    const responseData = [];
    for (const user of users) {
        const uIdStr = user._id.toString();
        // A. Calculate seniority days from contracts (if any)
        const misVinculos = vinculosPorUsuario.get(uIdStr) || [];
        let contractsDays = 0;
        {
            contractsDays = misVinculos.reduce((acc, p) => {
                if (!p || !p.contracts || !Array.isArray(p.contracts))
                    return acc;
                return (acc +
                    p.contracts.reduce((cAcc, c) => {
                        if (!c.fecha_alta_contrato)
                            return cAcc;
                        const start = new Date(c.fecha_alta_contrato);
                        const end = c.fecha_baja_contrato ? new Date(c.fecha_baja_contrato) : new Date();
                        end.setHours(23, 59, 59, 999);
                        const diffTime = end.getTime() - start.getTime();
                        const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                        return cAcc + Math.max(0, days);
                    }, 0));
            }, 0);
        }
        // Si ARCA tiene a la persona, manda su cuenta (ver arriba). Lo de WeProdu viaja aparte, para compararlo.
        const arca = arcaPorCuil.get(cuilDe(user)) || null;
        const diasDeContratosWeProdu = contractsDays;
        if (arca)
            contractsDays = arca.diasTrabajados;
        /*
          LA EMPRESA DE CÓMPUTO (ver arriba): sus días reemplazan a la suma, y su relación decide hasta cuándo
          se proyecta. Con ARCA, de las filas por empleadora; sin ARCA, de los contratos de WeProdu agrupados
          por su empleadora —sólo si TODOS los contratos la tienen: los días de uno sin empresa no se sabe de
          quién son, y descartarlos achicaría la antigüedad—.
        */
        let arcaBase = arca;
        /*
          EL CONTRATO VIGENTE EN LA EMPRESA DE CÓMPUTO (16/11/2026): el que mira la campaña de goce para
          invitar por tipo de contrato (`utils/contratoDeComputo.ts`). La empresa es la que elige la regla de
          antigüedad aunque los días se sumen (config o período cerrado): sumar cambia la cuenta, no a qué
          empleadora pertenece hoy la persona. `null` = no tiene contrato vigente con esa empleadora.
        */
        let contratoVigenteComputo = null;
        let empresaComputo = null;
        {
            // ARCA: sus filas por empleadora. Sin ARCA: los contratos agrupados por empresa (null si alguno no tiene).
            const porArca = (arcaPorEmpresa.get(cuilDe(user)) || []).map((f) => ({ empleadoraCuit: String(f.empleadoraCuit), dias: Number(f.diasTrabajados) || 0, tieneRelacionAbierta: !!f.tieneRelacionAbierta, ultimaFecha: isoDia(f.ultimaFecha), primeraAlta: isoDia(f.primeraAlta) }));
            let porContratos = null;
            const fechados = misVinculos.flatMap((v) => (v.contracts || []).filter((ct) => ct.fecha_alta_contrato));
            if (!arca && fechados.length > 0 && fechados.every((ct) => ct.empresaContratoId)) {
                const grupos = new Map();
                for (const ct of fechados) {
                    const clave = empresaPorId.get(String(ct.empresaContratoId))?.cuit || String(ct.empresaContratoId);
                    // Los días como la suma de contratos de arriba, para que una sola empresa dé el mismo número.
                    const start = new Date(ct.fecha_alta_contrato);
                    const end = ct.fecha_baja_contrato ? new Date(ct.fecha_baja_contrato) : new Date();
                    end.setHours(23, 59, 59, 999);
                    const alta = isoDia(ct.fecha_alta_contrato);
                    const fin = ct.fecha_baja_contrato ? isoDia(ct.fecha_baja_contrato) : hoyISO;
                    const g = grupos.get(clave) || { empleadoraCuit: clave, dias: 0, tieneRelacionAbierta: false, primeraAlta: alta, ultimaFecha: fin };
                    g.dias += Math.max(0, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
                    if (!ct.fecha_baja_contrato)
                        g.tieneRelacionAbierta = true;
                    if (alta < g.primeraAlta)
                        g.primeraAlta = alta;
                    if (fin > g.ultimaFecha)
                        g.ultimaFecha = fin;
                    grupos.set(clave, g);
                }
                porContratos = [...grupos.values()];
            }
            const base = baseDeAntiguedad({ diasSumados: contractsDays, hayArca: !!arca, porArca, porContratos, motivoSuma, modo: modoComputo, precedencia: precedenciaClaves, hoy: hoyISO });
            contractsDays = base.dias;
            {
                const claveDeComputo = base.elegida?.fila.empleadoraCuit ?? empresaDeComputo(arca ? porArca : porContratos || [], hoyISO, { modo: modoComputo, precedencia: precedenciaClaves })?.fila.empleadoraCuit ?? null;
                // La misma clave con que se agrupan los contratos por empleadora más arriba: su CUIT, o el id si no tiene.
                const conEmpresa = misVinculos.flatMap((v) => (v.contracts || []).map((ct) => ({ ...ct, claveEmpresa: ct.empresaContratoId ? empresaPorId.get(String(ct.empresaContratoId))?.cuit || String(ct.empresaContratoId) : "" })));
                const ct = contratoVigenteDeComputo(conEmpresa, claveDeComputo, hoyISO);
                if (ct) {
                    // El tipo del CATÁLOGO, no el número de FRAME (23/11/2026): lo creado en WeProdu tiene un 0 ahí.
                    contratoVigenteComputo = { tipoContratoId: tipoDelContrato(ct), nombre: String(ct.nombre_contrato || ""), alta: fechaISO(ct.fecha_alta_contrato), baja: fechaISO(ct.fecha_baja_contrato), empresa: claveDeComputo ? nombreDeEmpresa(claveDeComputo) : String(ct.nombre_empresa_contrato || "") };
                }
            }
            const cuitDe = (clave) => (empresaPorCuit.has(clave) ? clave : "");
            if (base.elegida) {
                const { fila, motivo, fuente, consideradas } = base.elegida;
                // La proyección al 31/12 sigue la relación de ESA empresa.
                if (arca)
                    arcaBase = { tieneRelacionAbierta: fila.tieneRelacionAbierta, ultimaFecha: fila.ultimaFecha };
                empresaComputo = { cuit: cuitDe(fila.empleadoraCuit), nombre: nombreDeEmpresa(fila.empleadoraCuit), motivo, fuente, dias: fila.dias, primeraAlta: fila.primeraAlta, tieneRelacionAbierta: fila.tieneRelacionAbierta, empresasConsideradas: consideradas.map((c) => ({ cuit: cuitDe(c.empleadoraCuit), nombre: nombreDeEmpresa(c.empleadoraCuit), dias: c.dias })) };
            }
            else if (motivoSuma) {
                // Sumadas (la config lo pide o el período cerró): también se dice, con motivo «suma» y en qué empresas trabajó.
                const consideradas = arca ? porArca : porContratos || [];
                empresaComputo = { cuit: "", nombre: "todas las empresas", motivo: "suma", fuente: arca ? "arca" : "contratos", dias: contractsDays, primeraAlta: isoDia(arca?.primeraAlta) || consideradas.map((c) => c.primeraAlta).filter(Boolean).sort()[0] || "", tieneRelacionAbierta: arca ? !!arca.tieneRelacionAbierta : consideradas.some((c) => c.tieneRelacionAbierta), empresasConsideradas: consideradas.map((c) => ({ cuit: cuitDe(c.empleadoraCuit), nombre: nombreDeEmpresa(c.empleadoraCuit), dias: c.dias })) };
            }
        }
        const fuenteAntiguedad = arca ? "arca" : contractsDays > 0 ? "contratos" : user.hireDate ? "ingreso" : "ninguna";
        // B. Seniority Text (relative to today)
        const seniorityText = calculateSeniorityText(user.hireDate, contractsDays);
        // C. LCT days based on seniority at Dec 31 of selectedYear
        /*
          HASTA CUÁNDO SE PROYECTA. Los días por ley se fijan con la antigüedad al 31/12 del período, así
          que a lo trabajado hasta hoy se le suma lo que falta. Sin ARCA, la única pista es si la persona
          está activa: se supone que sigue hasta fin de año (y a una jornada de un día que ya terminó le
          regalaba 80 días y 4 de vacaciones). Con ARCA se sabe: si tiene una relación abierta se proyecta
          hasta el 31/12; si su última relación termina después de hoy, hasta ese fin (o el 31/12, lo que
          llegue primero); si ya terminó, no se proyecta nada.
        */
        let projectedTotalDays = contractsDays;
        let proyectadoHasta = null;
        {
            const now = new Date();
            const yearEnd = new Date(selectedYear, 11, 31, 23, 59, 59, 999);
            let hasta = null;
            // Con ARCA, la relación de la empresa de cómputo (o la global, si se suma).
            if (arcaBase) {
                if (arcaBase.tieneRelacionAbierta)
                    hasta = yearEnd;
                else if (arcaBase.ultimaFecha && new Date(arcaBase.ultimaFecha) > now)
                    hasta = new Date(Math.min(new Date(arcaBase.ultimaFecha).getTime(), yearEnd.getTime()));
            }
            else if (empresaComputo && empresaComputo.motivo !== "suma" && empresaComputo.fuente === "contratos") {
                /*
                  Por los contratos de la empresa de cómputo: LA MISMA REGLA QUE SU COLUMNA (porEmpresa), para que
                  el total y la columna de esa empresa no digan cosas distintas (15/11/2026). Un contrato con baja ya
                  cuenta sus días hasta esa fecha: no se proyecta. Sólo uno abierto, con la persona activa, se
                  proyecta al 31/12. La regla vieja («activo → hasta fin de año») le sumaba a una jornada del 12 al
                  27/11 los días hasta el 31/12: 3 días por ley donde la columna decía 0.
                */
                if (empresaComputo.tieneRelacionAbierta && user.metadata?.activo !== false)
                    hasta = yearEnd;
            }
            else if (contractsDays > 0 && user.metadata?.activo !== false) {
                hasta = yearEnd;
            }
            if (hasta && hasta > now) {
                projectedTotalDays += Math.max(0, Math.ceil((hasta.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));
                proyectadoHasta = hasta.toISOString().slice(0, 10);
            }
        }
        let seniorityYears = projectedTotalDays / 365;
        if (contractsDays === 0 && user.hireDate) {
            seniorityYears = differenceInYears(new Date(selectedYear, 11, 31), new Date(user.hireDate));
        }
        let lawDays = 0;
        if (seniorityYears < 0.5) {
            // Less than 6 months: 1 day per 20 worked (approx)
            lawDays = Math.floor(projectedTotalDays / 20) || 0;
        }
        else if (seniorityYears < 5) {
            lawDays = 14;
        }
        else if (seniorityYears < 10) {
            lawDays = 21;
        }
        else if (seniorityYears < 20) {
            lawDays = 28;
        }
        else {
            lawDays = 35;
        }
        // D. Total Dynamic allowed days
        const deLaCampania = diasCampania.de(user);
        const extraDays = deLaCampania.diasExtra;
        const carryOverDays = user.carryOverVacationDays || 0;
        let calculatedTotalAnnual = lawDays + extraDays + globalBenefitDays + (isArrastreEnabled ? carryOverDays : 0);
        // E. Taken / Pending from vacations list
        let calculatedTaken = 0;
        let calculatedPending = 0;
        const userVacations = userVacationsMap.get(uIdStr) || [];
        for (const v of userVacations) {
            const isSigned = v.signatureStatus === "signed";
            const isDelivered = v.status === "delivered";
            if (isDelivered || isSigned || (v.status === "approved" && !v.requiresSignature)) {
                calculatedTaken += v.daysRequested;
            }
            else {
                calculatedPending += v.daysRequested;
            }
        }
        let calculatedAvailable = Math.max(0, calculatedTotalAnnual - calculatedTaken - calculatedPending);
        const porEmpresa = [];
        /** Los contratos de WeProdu de la persona con esa empleadora (por id de empresa), para el detalle. */
        const contratosDeEmpresa = (empresaId) => {
            const out = [];
            for (const v of misVinculos)
                for (const ct of v.contracts || [])
                    if (String(ct.empresaContratoId || "") === empresaId)
                        out.push({ tipo: String(ct.nombre_contrato || ""), alta: ct.fecha_alta_contrato ? new Date(ct.fecha_alta_contrato).toISOString().slice(0, 10) : "", baja: ct.fecha_baja_contrato ? new Date(ct.fecha_baja_contrato).toISOString().slice(0, 10) : "", proyecto: String(v.nombre_proyecto || "") });
            return out.sort((a, b) => b.alta.localeCompare(a.alta));
        };
        {
            const vacPorClave = new Map();
            for (const v of userVacations) {
                const emp = empresaDelDia(misVinculos, new Date(v.startDate));
                const clave = emp ? emp.cuit || emp.id : "";
                const acc = vacPorClave.get(clave) || { taken: 0, pending: 0 };
                const tomada = v.status === "delivered" || v.signatureStatus === "signed" || (v.status === "approved" && !v.requiresSignature);
                if (tomada)
                    acc.taken += v.daysRequested;
                else
                    acc.pending += v.daysRequested;
                vacPorClave.set(clave, acc);
            }
            const filasArca = arcaPorEmpresa.get(cuilDe(user)) || [];
            if (filasArca.length > 0) {
                for (const f of filasArca) {
                    const emp = empresaPorCuit.get(f.empleadoraCuit);
                    const hasta = f.tieneRelacionAbierta ? yearEndDeProyeccion : f.ultimaFecha && new Date(f.ultimaFecha) > new Date() ? new Date(Math.min(new Date(f.ultimaFecha).getTime(), yearEndDeProyeccion.getTime())) : null;
                    const ley = diasPorLeyDe(f.diasTrabajados, hasta);
                    const vac = vacPorClave.get(f.empleadoraCuit) || vacPorClave.get(emp?.id || "") || { taken: 0, pending: 0 };
                    porEmpresa.push({ cuit: f.empleadoraCuit, nombre: emp?.nombre || f.empleadoraCuit, fuente: "arca", dias: f.diasTrabajados, texto: textoAntiguedad(f.diasTrabajados), tieneRelacionAbierta: !!f.tieneRelacionAbierta, totalAnnual: ley, taken: vac.taken, pending: vac.pending, available: Math.max(0, ley - vac.taken - vac.pending), contratos: emp ? contratosDeEmpresa(emp.id) : [] });
                }
            }
            else {
                // Sin ARCA: los contratos de WeProdu, agrupados por su empleadora (días sumados, como la fila acumulada).
                const porId = new Map();
                for (const v of misVinculos) {
                    for (const ct of v.contracts || []) {
                        if (!ct.fecha_alta_contrato || !ct.empresaContratoId)
                            continue;
                        const id = String(ct.empresaContratoId);
                        const start = new Date(ct.fecha_alta_contrato);
                        const end = ct.fecha_baja_contrato ? new Date(ct.fecha_baja_contrato) : new Date();
                        end.setHours(23, 59, 59, 999);
                        const dias = Math.max(0, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
                        const acc = porId.get(id) || { nombre: empresaPorId.get(id)?.nombre || String(ct.nombre_empresa_contrato || "Empresa"), dias: 0, abierta: false };
                        acc.dias += dias;
                        if (!ct.fecha_baja_contrato)
                            acc.abierta = true;
                        porId.set(id, acc);
                    }
                }
                for (const [id, e] of porId) {
                    const emp = empresaPorId.get(id);
                    const ley = diasPorLeyDe(e.dias, e.abierta && user.metadata?.activo !== false ? yearEndDeProyeccion : null);
                    const vac = vacPorClave.get(emp?.cuit || id) || vacPorClave.get(id) || { taken: 0, pending: 0 };
                    porEmpresa.push({ cuit: emp?.cuit || "", nombre: e.nombre, fuente: "contratos", dias: e.dias, texto: textoAntiguedad(e.dias), tieneRelacionAbierta: e.abierta, totalAnnual: ley, taken: vac.taken, pending: vac.pending, available: Math.max(0, ley - vac.taken - vac.pending), contratos: contratosDeEmpresa(id) });
                }
            }
            // Vacaciones que ningún contrato cubre: se ven igual, como «Sin empresa», para que la suma cierre.
            const sueltas = vacPorClave.get("");
            if (sueltas && (sueltas.taken > 0 || sueltas.pending > 0))
                porEmpresa.push({ cuit: "", nombre: "Sin empresa", fuente: "contratos", dias: 0, texto: "—", tieneRelacionAbierta: false, totalAnnual: 0, taken: sueltas.taken, pending: sueltas.pending, available: 0 });
            porEmpresa.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
        }
        const empresas = porEmpresa.filter((e) => e.nombre !== "Sin empresa").map((e) => e.nombre);
        /*
          «DÍAS EMPRESA» (10/12/2026, pedido del usuario): la antigüedad de TODAS las empresas sumada, con la escala de la
          LCT (la misma `diasPorLeyDe` de cada columna), proyectada al 31/12 si alguna relación sigue abierta. Es una
          columna para mirar: el total anual sigue saliendo de la empresa de cómputo.
        */
        const conEmpresa = porEmpresa.filter((e) => e.nombre !== "Sin empresa");
        const diasEmpresaAntiguedad = conEmpresa.reduce((acc, e) => acc + (e.dias || 0), 0);
        const diasEmpresaAbierta = conEmpresa.some((e) => e.tieneRelacionAbierta) && user.metadata?.activo !== false;
        const diasEmpresa = conEmpresa.length > 0 ? { antiguedadDias: diasEmpresaAntiguedad, texto: textoAntiguedad(diasEmpresaAntiguedad), proyectaAl31: diasEmpresaAbierta, ley: diasPorLeyDe(diasEmpresaAntiguedad, diasEmpresaAbierta ? yearEndDeProyeccion : null) } : null;
        /*
          EL SWITCH «DÍAS EMPRESA» (10/12/2026; desde el 11/12 es de la persona EN LA CAMPAÑA): con `usarDiasEmpresa`, el total anual queda como
          siempre (el de la empresa de cómputo, la configuración) y lo que cambia son los DISPONIBLES: se cuentan con los
          días por ley de «Días Empresa» (más extras, beneficio y arrastre) en vez de los de cómputo. Este saldo es el de
          todos lados (app, solicitud, campaña), así que el switch cambia lo que puede pedir. Sin empresas, sigue igual.
        */
        const usaDiasEmpresa = deLaCampania.usarDiasEmpresa && !!diasEmpresa;
        const totalAnualComputo = calculatedTotalAnnual;
        // La base de los disponibles: el total anual, o el de Días Empresa con el switch prendido.
        const baseDisponibles = usaDiasEmpresa ? diasEmpresa.ley + extraDays + globalBenefitDays + (isArrastreEnabled ? carryOverDays : 0) : calculatedTotalAnnual;
        if (usaDiasEmpresa)
            calculatedAvailable = Math.max(0, baseDisponibles - calculatedTaken - calculatedPending);
        // F. Fetch overrides
        const override = overridesMap.get(uIdStr);
        const displayTotalAnnual = override?.totalAnnual ?? calculatedTotalAnnual;
        const displayTaken = override?.taken ?? calculatedTaken;
        const displayPending = override?.pending ?? calculatedPending;
        const displayAvailable = override?.available ?? Math.max(0, (usaDiasEmpresa ? baseDisponibles : displayTotalAnnual) - displayTaken - displayPending);
        responseData.push({
            userId: uIdStr,
            firstName: user.firstName || "",
            lastName: user.lastName || "",
            email: user.email,
            hireDate: user.hireDate ? user.hireDate.toISOString().split("T")[0] : null,
            cuil: cuilDe(user),
            seniority: seniorityText,
            // Las empleadoras para las que trabajó («FZERO S.R.L | GRINI S.R.L.») y la cuenta por cada una (pestaña «Por empresa»).
            empresas,
            porEmpresa,
            diasEmpresa,
            usarDiasEmpresa: deLaCampania.usarDiasEmpresa,
            // La campaña de ese año, a la que pertenecen los Días Extra y el Días Empresa; null = no hay (no se pueden cargar).
            campania: diasCampania.campania,
            totalAnualComputo,
            // Sobre qué se cuentan los disponibles (= total anual, salvo con «Días Empresa» forzado).
            baseDisponibles,
            // De dónde salió la antigüedad y cómo se llegó a los días por ley: es lo que explica el modal de la grilla.
            antiguedad: {
                fuente: fuenteAntiguedad,
                dias: contractsDays,
                diasWeProdu: diasDeContratosWeProdu,
                diasProyectadosAl31: Math.round(projectedTotalDays),
                /** Hasta qué día se supuso que sigue trabajando (null = no se proyectó: la relación ya terminó). */
                proyectadoHasta,
                aniosAl31: Math.round(seniorityYears * 100) / 100,
                diasLey: lawDays,
                /*
                  De qué empleadora salió la antigüedad (15/11/2026): motivo vigente | unica | precedencia, o «suma»
                  cuando se sumaron todas (`sumaEntreEmpresas` dice por qué). `null` si no hay empresas para elegir.
                */
                empresaComputo,
                contratoVigenteComputo,
                sumaEntreEmpresas: motivoSuma,
                arca: arca
                    ? {
                        primeraAlta: isoDe(arca.primeraAlta),
                        ultimaFecha: isoDe(arca.ultimaFecha),
                        diasTrabajados: arca.diasTrabajados,
                        antiguedadDesdePrimeraAlta: arca.antiguedadDesdePrimeraAlta,
                        cantidadContratos: arca.cantidadContratos,
                        empresas: arca.empresas || [],
                        tieneRelacionAbierta: !!arca.tieneRelacionAbierta,
                        calculadoEl: arca.calculadoEl,
                    }
                    : null,
            },
            // Días extra: beneficio de la compañía por encima de los que fija la LCT. Ya está sumado en
            // `calculated.totalAnnual`, pero se devuelve aparte para poder verlo y editarlo en la grilla.
            extraVacationDays: extraDays,
            /*
              DE QUÉ SE COMPONE EL TOTAL ANUAL (29/11/2026, pedido del usuario: «ver cómo se componen esos días»): los de ley
              (de la empresa de cómputo), los Días Extra de la campaña, el beneficio global y el arrastre (si está habilitado).
              Suman `calculated.totalAnnual`; si hay un ajuste manual (`override`), `display` puede no coincidir.
            */
            composicion: {
                ley: lawDays,
                empresa: empresaComputo?.nombre || "",
                extra: extraDays,
                beneficio: globalBenefitDays,
                arrastre: isArrastreEnabled ? carryOverDays : 0,
            },
            calculated: {
                totalAnnual: calculatedTotalAnnual,
                taken: calculatedTaken,
                pending: calculatedPending,
                available: calculatedAvailable,
            },
            override: override
                ? {
                    totalAnnual: override.totalAnnual,
                    taken: override.taken,
                    pending: override.pending,
                    available: override.available,
                }
                : undefined,
            display: {
                totalAnnual: displayTotalAnnual,
                taken: displayTaken,
                pending: displayPending,
                available: displayAvailable,
            },
            // Meta field for filters in frontend
            projectIds: user.projectIds?.map((p) => (p._id || p).toString()) || [],
            metadata: user.metadata,
            /*
              LO QUE LA PANTALLA SACABA DE LOS VÍNCULOS, YA RESUELTO.
      
              Antes recorría `metadata.projects` con todos los contratos adentro para sacar estas tres
              cosas. Se calculan acá, con las mismas funciones, y viajan como tres campos.
            */
            rolEmpresa: rolEmpresaDe(misVinculos, rolesPropiosDe(user)),
            rolesEmpresa: rolesEmpresaDe(misVinculos, rolesPropiosDe(user)),
            contratoQueRige: contratoQueRigeDe.get(uIdStr) || null,
            // Para el filtro por rol empresa, que mira el vínculo y no el contrato. Suma los roles propios
            // de la ficha, como el filtro `rolFrame` de `routes/users.ts`: si no, filtrar por FOTOGRAFO
            // escondería a quien la columna muestra como FOTOGRAFO. Su id es el `_id` del RoleFrame (no
            // `null`), para que no empate por `==` con un rol sin `externalId`.
            rolesFrame: [
                ...misVinculos.map((v) => ({ rol_frame_id: v.rol_frame_id ?? null, nombre_rol_frame: v.nombre_rol_frame || "" })),
                ...rolesPropiosDe(user).map((r) => ({ rol_frame_id: r.id, nombre_rol_frame: r.nombre })),
            ],
        });
    }
    return responseData;
}
