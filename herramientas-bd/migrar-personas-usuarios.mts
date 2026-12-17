import { isDeepStrictEqual } from 'node:util';
import { BSON, MongoClient, ObjectId, type ClientSession, type Db, type Document } from 'mongodb';
import { correoDeRelleno, cuentaDesdeFicha, declaraSinCuit, documentoDeFicha, documentoIdentifica, personaDesdeFicha } from '../server/src/compartido/identidadDeFicha.ts';
import {
  asegurarIndicesPersonas, camposPersonalesAgregados, clasificarCuit, digitos, id, referenciasPorColeccion, valoresEn, type Uso,
} from './identidades.mts';
import { baseNoPermitida, produccionConfirmada } from './base-de-trabajo.mts';

/*
  ETAPA personas-usuarios-1 (D8, §3.11 de la propuesta).

  Parte cada ficha de `users` en una persona (quién es) y, si corresponde, una cuenta (cómo entra).
  Las dos conservan el `_id` de la ficha de origen, así que las referencias existentes siguen
  resolviendo sin reescribirse: lo que cambia es la colección donde se las busca.

  Simula por defecto. Con `--aplicar` inserta lo que falta y verifica; repetirla no cambia nada.
  Las fichas ya resueltas por las herramientas de identidad (unificaciones y cuentas de sistema) se
  respetan tal como están.
*/

const { MONGO_URI, DB } = process.env;
const args = process.argv.slice(2);
const opciones = ['--aplicar', '--detalles'];
if (!MONGO_URI || !DB || baseNoPermitida(DB) || new Set(args).size !== args.length || args.some((a) => !opciones.includes(a))) {
  console.error('Uso: MONGO_URI=… DB=weprodu_propuesta node migrar-personas-usuarios.mts [--aplicar] [--detalles]');
  process.exit(1);
}
const aplicar = args.includes('--aplicar');
const ETAPA = 'personas-usuarios-1';

type Senal = 'sistema' | 'ingreso' | 'registro' | 'rolAsignado' | 'invitaciónVigente' | 'autoría' | 'conducción' | 'accesoCliente';
type DecisionPersona = { estado: 'crear' | 'existente' } | { estado: 'pendiente'; motivo: string } | { estado: 'no_aplica' };
type DecisionCuenta = { estado: 'crear' | 'existente' | 'sin_cuenta' } | { estado: 'pendiente'; motivo: string };
type Ficha = { u: Document; tenant: string; persona: DecisionPersona; cuenta: DecisionCuenta; senales: Set<Senal> };

const lista = (valor: unknown): unknown[] => Array.isArray(valor) ? valor : [];
const sumar = (destino: Record<string, number>, clave: string, n = 1) => { destino[clave] = (destino[clave] ?? 0) + n; };

/** Estados de una invitación de campaña que todavía esperan algo de la persona en la app. */
const INVITACION_CERRADA = new Set(['pendiente_de_invitar', 'retirada', 'sin_dias_pendientes', 'vencido_sin_definir']);
/** Usos de una referencia que muestran que alguien actuó con una cuenta. */
const USOS_DE_CUENTA: Uso[] = ['autoría', 'conducción', 'accesoCliente'];

type Ref = { uso: Uso; coleccion: string; campo: string; documentoId: unknown; destino: string };

async function leerReferencias(db: Db, session?: ClientSession) {
  const refs: Ref[] = [];
  for (const [coleccion, definiciones] of Object.entries(referenciasPorColeccion)) {
    const campos = (Object.entries(definiciones) as [Uso, string[]][]).flatMap(([uso, rutas]) => rutas.map((campo) => ({ uso, campo, ruta: campo.split('.') })));
    const projection = Object.fromEntries(campos.map(({ campo }) => [campo, 1]));
    for await (const doc of db.collection(coleccion).find({}, { session, projection, promoteValues: false })) {
      for (const { uso, campo, ruta } of campos) {
        for (const destino of new Set(valoresEn(doc, ruta).map(id))) if (destino) refs.push({ uso, coleccion, campo, documentoId: doc._id, destino });
      }
    }
  }
  return refs;
}

async function planificar(db: Db, session: ClientSession) {
  const leer = (nombre: string, projection?: Document, filtro: Document = {}) =>
    db.collection(nombre).find(filtro, { session, projection, promoteValues: false }).toArray();
  const [usuarios, solicitudes, personas, cuentas, roles, proyectos, campanias, invitaciones, refs] = await Promise.all([
    leer('users'), leer('solicitudes', { personaId: 1, tenantId: 1, projectId: 1, estado: 1 }), leer('personas'), leer('usuarios'),
    leer('roles', { isDefault: 1, tenantId: 1 }), leer('projects', { tenantId: 1, 'metadata.responsableId': 1 }),
    leer('campanias_vacaciones', { estado: 1 }), leer('invitaciones_vacaciones', { userId: 1, campaniaId: 1, estado: 1 }),
    leerReferencias(db, session),
  ]);

  const soloSolicitud = new Set(solicitudes.filter((s) => id(s._id) !== id(s.personaId)).map((s) => id(s._id)));
  /*
    «Resueltas antes» son las que cargaron las herramientas de identidad: personas unificadas (más de
    un origen) y cuentas de sistema sin persona. Se respetan tal como están. Lo que creó esta etapa se
    vuelve a construir en cada corrida y se compara con lo guardado.
  */
  const personaPorId = new Map(personas.filter((p) => lista(p.origenIds).length > 1).map((p) => [id(p._id), p]));
  const cuentaPorId = new Map(cuentas.filter((c) => c.isSystem === true && c.personaId == null).map((c) => [id(c._id), c]));
  const archivadas = new Map<string, string>();
  for (const p of personas) for (const origen of lista(p.origenIds)) if (id(origen) !== id(p._id)) archivadas.set(id(origen)!, id(p._id)!);
  const rolPorId = new Map(roles.map((r) => [id(r._id), r]));
  const campaniasAbiertas = new Set(campanias.filter((c) => c.estado === 'lanzada').map((c) => id(c._id)));

  // Señales que no dependen de la ficha misma.
  const senalesExternas = new Map<string, Set<Senal>>();
  const anotar = (userId: string | null, senal: Senal) => { if (userId) (senalesExternas.get(userId) ?? senalesExternas.set(userId, new Set()).get(userId)!).add(senal); };
  for (const r of refs) if (USOS_DE_CUENTA.includes(r.uso)) anotar(r.destino, r.uso as Senal);
  for (const inv of invitaciones) if (campaniasAbiertas.has(id(inv.campaniaId)) && !INVITACION_CERRADA.has(inv.estado)) anotar(id(inv.userId), 'invitaciónVigente');

  // El responsable de los proyectos históricos es un legajo de FRAME: se resuelve por coincidencia única.
  const responsables = { resueltos: 0, sinCoincidencia: 0, ambiguos: 0, casos: [] as Document[] };
  for (const p of proyectos) {
    const legajo = Number(p.metadata?.responsableId);
    if (!(legajo > 0)) continue;
    const coincidencias = usuarios.filter((u) => id(u.tenantId) === id(p.tenantId) && Number(u.metadata?.id) === legajo && !soloSolicitud.has(id(u._id)) && !archivadas.has(id(u._id)!));
    if (coincidencias.length === 1) { responsables.resueltos++; anotar(id(coincidencias[0]._id), 'conducción'); continue; }
    if (coincidencias.length === 0) responsables.sinCoincidencia++; else responsables.ambiguos++;
    responsables.casos.push({ motivo: coincidencias.length ? 'responsable_ambiguo' : 'responsable_sin_coincidencia', projectId: p._id, legajo, coincidencias: coincidencias.map((u) => u._id) });
  }

  const excluidas = { solicitudes: 0, fichasArchivadas: 0 };
  const fichas: Ficha[] = [];
  for (const u of usuarios) {
    const userId = id(u._id)!;
    if (soloSolicitud.has(userId)) { excluidas.solicitudes++; continue; }
    if (archivadas.has(userId)) { excluidas.fichasArchivadas++; continue; }
    const m = u.metadata ?? {};
    const senales = new Set<Senal>(senalesExternas.get(userId) ?? []);
    if (u.isSystem === true) senales.add('sistema');
    if (u.lastLoginAt) senales.add('ingreso');
    if (m.registro?.registradoAt || m.registro?.linkId) senales.add('registro');
    if (u.isProjectResponsible === true) senales.add('conducción');
    if (lista(u.roles).some((r) => rolPorId.get(id(r))?.isDefault !== true)) senales.add('rolAsignado');
    if (lista(u.clientIds).length) senales.add('accesoCliente');
    fichas.push({ u, tenant: id(u.tenantId)!, senales, persona: { estado: 'no_aplica' }, cuenta: { estado: 'sin_cuenta' } });
  }

  /*
    IDENTIDAD POR TENANT entre las personas que ya existen y las fichas candidatas: el CUIT o, para
    quien declara no tenerlo, el tipo y número de documento (ver compartido/identidadDeFicha.ts).
  */
  const claveDePersona = (p: Document) => p.sinCuit === true
    ? `${id(p.tenantId)}/documento/${p.documento?.tipoId}/${p.documento?.numero}` : `${id(p.tenantId)}/cuit/${p.cuit}`;
  const identidad = (f: Ficha): { clave: string } | { motivo: string } => {
    const tipo = clasificarCuit(f.u.metadata?.cuit);
    if (declaraSinCuit(f.u)) {
      // Un CUIT válido contradice la declaración: se revisa a mano. Uno de relleno no dice nada.
      if (tipo === 'válido') return { motivo: 'sin_cuit_con_cuit_valido' };
      const d = documentoDeFicha(f.u);
      return documentoIdentifica(d) ? { clave: `${f.tenant}/documento/${d.tipoId}/${d.numero}` } : { motivo: 'sin_cuit_sin_documento' };
    }
    return tipo === 'válido' ? { clave: `${f.tenant}/cuit/${digitos(f.u.metadata.cuit)}` } : { motivo: `cuit_${tipo.replace(' ', '_')}` };
  };
  const identidadesExistentes = new Map([...personaPorId.values()].map((p) => [claveDePersona(p), id(p._id)]));
  const candidatosPorIdentidad: Record<string, number> = {};
  for (const f of fichas) {
    if (f.u.isSystem === true || personaPorId.has(id(f.u._id))) continue;
    const i = identidad(f);
    if ('clave' in i) sumar(candidatosPorIdentidad, i.clave);
  }

  for (const f of fichas) {
    const userId = id(f.u._id)!;
    if (personaPorId.has(userId)) f.persona = { estado: 'existente' };
    else if (f.u.isSystem === true) f.persona = { estado: 'no_aplica' };
    else {
      const i = identidad(f);
      const sobre = declaraSinCuit(f.u) ? 'documento' : 'cuit';
      if ('motivo' in i) f.persona = { estado: 'pendiente', motivo: i.motivo };
      else if (identidadesExistentes.has(i.clave)) f.persona = { estado: 'pendiente', motivo: `${sobre}_de_otra_persona` };
      else if ((candidatosPorIdentidad[i.clave] ?? 0) > 1) f.persona = { estado: 'pendiente', motivo: `${sobre}_duplicado` };
      else f.persona = { estado: 'crear' };
    }

    if (cuentaPorId.has(userId)) f.cuenta = { estado: 'existente' };
    else if (!f.senales.size) f.cuenta = { estado: 'sin_cuenta' };
    else if (f.persona.estado === 'crear' || f.persona.estado === 'existente' || f.u.isSystem === true) f.cuenta = { estado: 'crear' };
    else f.cuenta = { estado: 'pendiente', motivo: 'persona_pendiente' };
  }

  // Las personas ya creadas reciben los datos que las primeras herramientas no copiaban.
  const fichaPorId = new Map(fichas.map((f) => [id(f.u._id), f]));
  const completar: { _id: unknown; campo: string; valor: unknown }[] = [];
  for (const p of personaPorId.values()) {
    const m = fichaPorId.get(id(p._id))?.u.metadata ?? {};
    for (const campo of camposPersonalesAgregados) {
      if (!Object.hasOwn(p.perfil ?? {}, campo) && Object.hasOwn(m, campo)) completar.push({ _id: p._id, campo, valor: m[campo] });
    }
  }

  /*
    Algunos partes anotaron como asistente el documento de una solicitud en vez de la persona. Si la
    solicitud está aprobada, es del mismo tenant y proyecto, y su persona no figura ya en el parte,
    la asistencia pasa a la persona de la solicitud. Los demás casos quedan para revisar.
  */
  const solicitudPorId = new Map(solicitudes.map((s) => [id(s._id), s]));
  const reasignaciones: { documentoId: unknown; campo: string; desde: string; hacia: unknown }[] = [];
  const reasignacionesPendientes: Document[] = [];
  const partes = refs.filter((r) => r.coleccion === 'requests' && r.uso === 'persona' && soloSolicitud.has(r.destino));
  const partesPorId = new Map((await db.collection('requests').find({ _id: { $in: [...new Set(partes.map((r) => r.documentoId))] } },
    { session, projection: { tenantId: 1, projectId: 1, attendance: 1 }, promoteValues: false }).toArray()).map((d) => [id(d._id), d]));
  for (const r of partes) {
    const solicitud = solicitudPorId.get(r.destino);
    const parte = partesPorId.get(id(r.documentoId));
    const persona = fichas.find((f) => id(f.u._id) === id(solicitud?.personaId));
    const enElParte = lista(parte?.attendance).some((a) => [id((a as Document).employeeId), id((a as Document).replacementId)].includes(id(solicitud?.personaId)));
    const motivo = !solicitud || solicitud.estado !== 'aprobada' ? 'parte_solicitud_no_aprobada'
      : id(solicitud.tenantId) !== id(parte?.tenantId) || id(solicitud.projectId) !== id(parte?.projectId) ? 'parte_solicitud_otro_proyecto'
      : !persona || !['crear', 'existente'].includes(persona.persona.estado) ? 'parte_persona_pendiente'
      : enElParte ? 'parte_persona_ya_presente' : null;
    if (motivo) reasignacionesPendientes.push({ motivo, documentoId: r.documentoId, campo: r.campo, solicitudId: r.destino });
    else reasignaciones.push({ documentoId: r.documentoId, campo: r.campo, desde: r.destino, hacia: solicitud!.personaId });
  }

  const docsPersonas = fichas.filter((f) => f.persona.estado === 'crear').map((f) => personaDesdeFicha(f.u));
  const docsUsuarios = fichas.filter((f) => f.cuenta.estado === 'crear').map((f) => cuentaDesdeFicha(f.u,
    f.persona.estado === 'crear' || f.persona.estado === 'existente' ? f.u._id : null));
  return { usuarios, fichas, refs, excluidas, responsables, completar, docsPersonas, docsUsuarios, archivadas, reasignaciones, reasignacionesPendientes };
}

async function compararDestino(db: Db, coleccion: string, documentos: Document[], session?: ClientSession) {
  const faltantes: Document[] = [];
  const conflictos: Document[] = [];
  for (let i = 0; i < documentos.length; i += 500) {
    const lote = documentos.slice(i, i + 500);
    const existentes = new Map((await db.collection(coleccion).find({ _id: { $in: lote.map((d) => d._id) } }, { session, promoteValues: false }).toArray())
      .map((d) => [id(d._id), d]));
    for (const doc of lote) {
      const existente = existentes.get(id(doc._id));
      // Se compara como queda guardado: un número armado acá se guarda como Int32, igual que el de origen.
      const { updatedAt: _a, ...comoSeGuarda } = BSON.deserialize(BSON.serialize(doc), { promoteValues: false });
      // La fecha de modificación no se compara: la aplicación la mueve cada vez que sincroniza.
      const { updatedAt: _b, ...guardado } = existente ?? {};
      if (!existente) faltantes.push(doc);
      else if (!isDeepStrictEqual(comoSeGuarda, guardado)) conflictos.push({ motivo: `${coleccion}_distinto`, id: doc._id });
    }
  }
  return { faltantes, conflictos };
}

/** Clasifica cada referencia según dónde la encuentra la base que se le pasa. */
function verificarReferencias(refs: Ref[], personas: Set<string>, porOrigen: Map<string, string>, cuentas: Set<string>, fichas: Map<string | null, Ficha>, soloSolicitud: Set<string>) {
  const resumen: Record<string, Record<string, Record<string, number>>> = {};
  const casos: Document[] = [];
  for (const r of refs) {
    let resultado: string;
    const ficha = fichas.get(r.destino);
    if (r.uso === 'persona') {
      if (personas.has(r.destino)) resultado = 'persona';
      else if (porOrigen.has(r.destino)) resultado = 'persona_por_origen';
      else if (cuentas.has(r.destino)) resultado = 'cuenta_sin_persona';
      else if (ficha?.persona.estado === 'pendiente') resultado = 'persona_pendiente';
      else if (soloSolicitud.has(r.destino)) resultado = 'solicitud';
      else resultado = ficha ? 'sin_destino' : 'sin_origen';
    } else if (r.uso === 'avisos') {
      if (cuentas.has(r.destino)) resultado = 'cuenta';
      else if (personas.has(r.destino) || porOrigen.has(r.destino)) resultado = 'persona_sin_cuenta';
      else resultado = ficha ? 'sin_destino' : soloSolicitud.has(r.destino) ? 'solicitud' : 'sin_origen';
    } else {
      if (cuentas.has(r.destino)) resultado = 'cuenta';
      else if (porOrigen.has(r.destino)) resultado = 'ficha_archivada';
      else if (ficha?.cuenta.estado === 'pendiente') resultado = 'cuenta_pendiente';
      else if (soloSolicitud.has(r.destino)) resultado = 'solicitud';
      else resultado = ficha ? 'sin_destino' : 'sin_origen';
    }
    sumar((resumen[r.uso] ??= {})[`${r.coleccion}.${r.campo}`] ??= {}, resultado);
    if (!['persona', 'persona_por_origen', 'cuenta', 'persona_sin_cuenta'].includes(resultado)) casos.push({ motivo: `ref_${resultado}`, ...r });
  }
  return { resumen, casos };
}

async function leerDestino(db: Db) {
  const personas = await db.collection('personas').find({}, { projection: { origenIds: 1 } }).toArray();
  const porOrigen = new Map<string, string>();
  for (const p of personas) for (const o of lista(p.origenIds)) if (id(o) !== id(p._id)) porOrigen.set(id(o)!, id(p._id)!);
  const cuentas = await db.collection('usuarios').find({}, { projection: { _id: 1 } }).toArray();
  return { personas: new Set(personas.map((p) => id(p._id)!)), porOrigen, cuentas: new Set(cuentas.map((c) => id(c._id)!)) };
}

const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  const db = client.db(DB);
  const copia = await db.collection('_copia_meta').findOne({});
  const [coleccionSolicitudes] = await db.listCollections({ name: 'solicitudes' }, { nameOnly: true }).toArray();
  if ((!copia && !produccionConfirmada(DB)) || !coleccionSolicitudes) throw new Error('La base debe contener el manifiesto de copia (o confirmar producción con CONFIRMO_PRODUCCION) y la colección solicitudes.');

  const { plan, previas } = await client.withSession({ snapshot: true }, async (session) => {
    const plan = await planificar(db, session);
    const previas = {
      personas: await compararDestino(db, 'personas', plan.docsPersonas, session),
      usuarios: await compararDestino(db, 'usuarios', plan.docsUsuarios, session),
    };
    return { plan, previas };
  });

  const informe: Document = {
    base: DB, etapa: ETAPA, modo: aplicar ? 'aplicación' : 'simulación', usuariosLeidos: plan.usuarios.length, excluidas: plan.excluidas,
    porTenant: {}, responsablesPorLegajo: { resueltos: plan.responsables.resueltos, sinCoincidencia: plan.responsables.sinCoincidencia, ambiguos: plan.responsables.ambiguos },
    previstas: { personas: plan.docsPersonas.length, usuarios: plan.docsUsuarios.length, camposACompletar: plan.completar.length, asistenciasAReasignar: plan.reasignaciones.length },
    faltantesAntes: { personas: previas.personas.faltantes.length, usuarios: previas.usuarios.faltantes.length },
    insertadas: { personas: 0, usuarios: 0 }, camposCompletados: 0, asistenciasReasignadas: 0,
  };
  for (const f of plan.fichas) {
    const t = informe.porTenant[f.tenant] ??= { fichas: 0, personas: {}, cuentas: {}, senales: {}, activasSinCuenta: 0, activasSinCuentaConCorreoReal: 0, cuentasConCorreoDeRelleno: 0 };
    t.fichas++;
    sumar(t.personas, f.persona.estado === 'pendiente' ? `pendiente:${f.persona.motivo}` : f.persona.estado);
    sumar(t.cuentas, f.cuenta.estado === 'pendiente' ? `pendiente:${f.cuenta.motivo}` : f.cuenta.estado);
    for (const s of f.senales) sumar(t.senales, s);
    if (f.cuenta.estado === 'sin_cuenta' && f.u.metadata?.activo === true) {
      t.activasSinCuenta++;
      if (!correoDeRelleno(f.u.email)) t.activasSinCuentaConCorreoReal++;
    }
    if ((f.cuenta.estado === 'crear' || f.cuenta.estado === 'existente') && correoDeRelleno(f.u.email)) t.cuentasConCorreoDeRelleno++;
  }

  const fichasPorId = new Map(plan.fichas.map((f) => [id(f.u._id), f]));
  const soloSolicitud = new Set(plan.usuarios.filter((u) => !fichasPorId.has(id(u._id)) && !plan.archivadas.has(id(u._id)!)).map((u) => id(u._id)!));
  const personasPrevistas = new Set([...plan.fichas.filter((f) => f.persona.estado === 'crear' || f.persona.estado === 'existente').map((f) => id(f.u._id)!)]);
  const cuentasPrevistas = new Set([...plan.fichas.filter((f) => f.cuenta.estado === 'crear' || f.cuenta.estado === 'existente').map((f) => id(f.u._id)!)]);
  const reasignada = new Map(plan.reasignaciones.map((r) => [`${id(r.documentoId)}/${r.campo}/${r.desde}`, id(r.hacia)!]));
  const refsPrevistas = plan.refs.map((r) => ({ ...r, destino: reasignada.get(`${id(r.documentoId)}/${r.campo}/${r.destino}`) ?? r.destino }));
  const prevision = verificarReferencias(refsPrevistas, personasPrevistas, plan.archivadas, cuentasPrevistas, fichasPorId, soloSolicitud);
  informe.referencias = prevision.resumen;

  const casos: Document[] = [...previas.personas.conflictos, ...previas.usuarios.conflictos, ...plan.responsables.casos, ...plan.reasignacionesPendientes, ...prevision.casos];
  for (const f of plan.fichas) {
    if (f.persona.estado === 'pendiente') casos.push({ motivo: f.persona.motivo, id: f.u._id, tenantId: f.u.tenantId, senales: [...f.senales] });
    if (f.cuenta.estado === 'pendiente') casos.push({ motivo: `cuenta_${f.cuenta.motivo}`, id: f.u._id, tenantId: f.u.tenantId, senales: [...f.senales] });
  }

  if (previas.personas.conflictos.length || previas.usuarios.conflictos.length) {
    process.exitCode = 1;
  } else if (aplicar) {
    await asegurarIndicesPersonas(db);
    await db.collection('usuarios').createIndex({ tenantId: 1, email: 1 }, { unique: true });
    await db.collection('usuarios').createIndex({ tenantId: 1, personaId: 1 }, { unique: true, partialFilterExpression: { personaId: { $type: 'objectId' } } });
    for (const [coleccion, faltantes] of [['personas', previas.personas.faltantes], ['usuarios', previas.usuarios.faltantes]] as const) {
      for (let i = 0; i < faltantes.length; i += 500) {
        const resultado = await db.collection(coleccion).bulkWrite(faltantes.slice(i, i + 500).map(({ _id, ...campos }) => ({
          updateOne: { filter: { _id }, update: { $setOnInsert: campos }, upsert: true },
        })), { ordered: false });
        informe.insertadas[coleccion] += resultado.upsertedCount;
      }
    }
    if (plan.completar.length) {
      const resultado = await db.collection('personas').bulkWrite(plan.completar.map(({ _id, campo, valor }) => ({
        updateOne: { filter: { _id, [`perfil.${campo}`]: { $exists: false } }, update: { $set: { [`perfil.${campo}`]: valor } } },
      })), { ordered: false });
      informe.camposCompletados = resultado.modifiedCount;
    }
    // Cada reasignación sólo toca el renglón que todavía apunta a la solicitud: repetirla no cambia nada.
    for (const r of plan.reasignaciones) {
      const [arreglo, campo] = r.campo.split('.');
      const desde = [new ObjectId(r.desde), r.desde];
      const hacia = typeof r.hacia === 'string' ? r.hacia : new ObjectId(id(r.hacia)!);
      const resultado = await db.collection('requests').updateOne({ _id: r.documentoId as ObjectId },
        { $set: { [`${arreglo}.$[a].${campo}`]: hacia } }, { arrayFilters: [{ [`a.${campo}`]: { $in: desde } }] });
      informe.asistenciasReasignadas += resultado.modifiedCount;
    }
    const despues = {
      personas: await compararDestino(db, 'personas', plan.docsPersonas),
      usuarios: await compararDestino(db, 'usuarios', plan.docsUsuarios),
    };
    casos.push(...despues.personas.conflictos, ...despues.usuarios.conflictos);
    informe.verificadas = {
      personas: plan.docsPersonas.length - despues.personas.faltantes.length - despues.personas.conflictos.length,
      usuarios: plan.docsUsuarios.length - despues.usuarios.faltantes.length - despues.usuarios.conflictos.length,
    };
    const destino = await leerDestino(db);
    const real = verificarReferencias(await leerReferencias(db), destino.personas, destino.porOrigen, destino.cuentas, fichasPorId, soloSolicitud);
    informe.referenciasIgualAPrevision = isDeepStrictEqual(real.resumen, prevision.resumen);
    if (informe.verificadas.personas !== plan.docsPersonas.length || informe.verificadas.usuarios !== plan.docsUsuarios.length || !informe.referenciasIgualAPrevision) process.exitCode = 1;
  }

  informe.casosPorMotivo = {};
  for (const { motivo } of casos) sumar(informe.casosPorMotivo, motivo);
  if (args.includes('--detalles')) Object.assign(informe, { casos, reasignaciones: plan.reasignaciones });
  console.log(JSON.stringify(informe, null, 2));
} catch (error) {
  const e = error as Error & { codeName?: string; code?: string };
  console.error(`Falló la etapa ${ETAPA}.`, e.name, e.codeName ?? e.code ?? (e.message.startsWith('La base debe') ? e.message : ''));
  process.exitCode = 1;
} finally {
  await client.close();
}
