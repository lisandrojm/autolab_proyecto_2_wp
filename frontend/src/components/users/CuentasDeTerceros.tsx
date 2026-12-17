import React, { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBuildingColumns, faCircleCheck, faLandmark, faPen, faPlus, faSpinner, faTrash, faUser, faUserGroup, faUsers } from "@fortawesome/free-solid-svg-icons";
import { esPersonaJuridica, nombreSinPartir } from "@compartido/nombreEntero";
import { afipAPI } from "../../api/afip";
import { cuitEsValido } from "../../utils/cuit";
import { mensajeErrorArca } from "../../utils/errorArca";
import { sweetAlert } from "../../utils/sweetAlert";
import type { SimpleCatalogItem } from "../../api/simpleCatalog";
import type { TipoEntidadFinanciera } from "../../api/tiposEntidadFinanciera";
import { CuitInput, formatCuit } from "../ui/CuitInput";
import { CBU_DIGITOS, cambiosPorCbu, completarCvu, entidadDelCbu, soloDigitosCbu } from "../../utils/cbu";
import { EstadoCbu } from "./EstadoCbu";
import { camposDe, declaraSinBanco, labelTipo, opcionesTipoEntidad } from "../../utils/bancarios";
import { faltasDeCuentaDeTercero, normalizarCuentaDeTercero, terceroConCuitPropio, type CobraEn, type CuentaDeTercero } from "@compartido/cuentasDeTerceros";

/*
  CUENTAS DE TERCEROS EN LA FICHA (13/12/2026, ver `compartido/cuentasDeTerceros.ts`).

  La pestaña Bancarios arranca con UNA pregunta —¿a nombre de quién se cobra?— y lo que sigue depende de la
  respuesta: la cuenta propia, la de uno o más terceros, o las dos. Cada tercero pide lo mismo que la cuenta propia
  más quién es: nombre o razón social y CUIT, que es lo que trae la factura y lo que después se busca en Usuarios.
*/

const label = "block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2";

const OPCIONES: { value: CobraEn; titulo: string; texto: string; icono: typeof faUser }[] = [
  { value: "propia", titulo: "Su cuenta", texto: "La cuenta está a nombre de la persona.", icono: faUser },
  { value: "tercero", titulo: "De un tercero", texto: "Factura y cobra otra persona o empresa: su productora, un familiar…", icono: faUserGroup },
  { value: "ambas", titulo: "Ambas", texto: "Tiene cuenta propia y además factura un tercero.", icono: faUsers },
];

/** ¿A nombre de quién se cobra? Tres tarjetas, una elegida. */
export const SelectorCobraEn: React.FC<{ value: CobraEn; onChange: (v: CobraEn) => void }> = ({ value, onChange }) => (
  <div>
    <p className={label}>¿A nombre de quién se cobra?</p>
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3" role="radiogroup">
      {OPCIONES.map((o) => {
        const elegida = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={elegida}
            onClick={() => onChange(o.value)}
            className={`text-left rounded-lg border px-4 py-3 transition-colors ${elegida ? "border-blue-500 bg-blue-50 dark:bg-blue-900/30 dark:border-blue-500" : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/60"}`}
          >
            <span className="flex items-center gap-2 font-semibold text-gray-800 dark:text-gray-100">
              <FontAwesomeIcon icon={o.icono} className={elegida ? "text-blue-500" : "text-gray-400"} />
              {o.titulo}
            </span>
            <span className="block mt-1 text-[12px] text-gray-500 dark:text-gray-400">{o.texto}</span>
          </button>
        );
      })}
    </div>
  </div>
);

/**
 * UNA CUENTA COMO TARJETA (13/12/2026, pedido del usuario: «ambos con este formato, con el eliminar y editar, tipo
 * card»): la cuenta propia y cada tercero se ven igual —quién, qué cuenta— con Editar y Eliminar a la derecha.
 */
export const TarjetaCuenta: React.FC<{ titulo: React.ReactNode; detalle?: React.ReactNode; cuenta: string; onEditar?: () => void; onEliminar?: () => void }> = ({ titulo, detalle, cuenta, onEditar, onEliminar }) => (
  <div className="flex items-start justify-between gap-3 rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-3">
    <div className="min-w-0">
      <p className="font-semibold text-gray-800 dark:text-gray-100">{titulo}</p>
      {detalle && <p className="text-[12px] text-gray-500 dark:text-gray-400">{detalle}</p>}
      <p className="mt-1 text-[12px] text-gray-600 dark:text-gray-300">
        <FontAwesomeIcon icon={faBuildingColumns} className="mr-1.5 text-gray-400" />
        {cuenta || "Sin datos de cuenta"}
      </p>
    </div>
    {(onEditar || onEliminar) && (
      <div className="flex shrink-0 gap-1">
        {onEditar && (
          <button type="button" onClick={onEditar} title="Editar" className="p-2 rounded text-gray-500 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-gray-800">
            <FontAwesomeIcon icon={faPen} />
          </button>
        )}
        {onEliminar && (
          <button type="button" onClick={onEliminar} title="Eliminar" className="p-2 rounded text-gray-500 hover:text-red-600 hover:bg-gray-100 dark:hover:bg-gray-800">
            <FontAwesomeIcon icon={faTrash} />
          </button>
        )}
      </div>
    )}
  </div>
);

/** Lo que dice la tarjeta de una cuenta: entidad · tipo · CBU/CVU · alias · número. Puro. */
export function lineaDeCuenta(c: { tipoEntidadFinanciera?: string; bancoId?: number | null; tipoDeCuentaBancaria?: string; cbu?: string; aliasBancario?: string; nroDeCuentaBancaria?: string }, banks: SimpleCatalogItem[], tiposEntidad: TipoEntidadFinanciera[] | null): string {
  const entidad = banks.find((b) => Number(b.data?.id) === Number(c.bancoId))?.name || "";
  return [entidad, c.tipoDeCuentaBancaria, c.cbu && `${camposDe(c.tipoEntidadFinanciera || "", tiposEntidad).cbuLabel} ${c.cbu}`, c.aliasBancario && `Alias ${c.aliasBancario}`, c.nroDeCuentaBancaria && `Cuenta ${c.nroDeCuentaBancaria}`].filter(Boolean).join(" · ");
}

export type PestanaCuentas = "propia" | "terceros";

/** Con «Ambas», las dos cuentas van en pestañas: Su cuenta | Terceros (n). */
export const PestanasCuentas: React.FC<{ value: PestanaCuentas; onChange: (v: PestanaCuentas) => void; cantidadTerceros: number }> = ({ value, onChange, cantidadTerceros }) => (
  <div className="flex border-b border-gray-200 dark:border-gray-700" role="tablist">
    {([
      ["propia", "Su cuenta"],
      ["terceros", `Terceros${cantidadTerceros ? ` (${cantidadTerceros})` : ""}`],
    ] as const).map(([v, texto]) => (
      <button key={v} type="button" role="tab" aria-selected={value === v} onClick={() => onChange(v)} className={`px-4 py-2 -mb-px text-sm font-semibold border-b-2 transition-colors ${value === v ? "border-blue-500 text-blue-600 dark:text-blue-400" : "border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"}`}>
        {texto}
      </button>
    ))}
  </div>
);

interface Props {
  cuentas: CuentaDeTercero[];
  onChange: (cuentas: CuentaDeTercero[]) => void;
  banks: SimpleCatalogItem[];
  tiposEntidad: TipoEntidadFinanciera[] | null;
  /** Avisa si hay un tercero a medio cargar: el modal no guarda con uno abierto. */
  onEditando?: (editando: boolean) => void;
  /** Abrir el formulario de alta apenas se muestra (cuando se llega desde «Agregar un tercero»). */
  abrirAlta?: boolean;
  /**
   * Cómo se consulta el Padrón para «Validar CUIT». Por defecto, el de la sesión (`afipAPI`); el registro
   * público no tiene sesión y pasa el suyo, que va con el token de la invitación.
   */
  consultarCuit?: (cuit: string) => Promise<{ estado?: string; nombre?: string; apellido?: string; denominacion?: string; tipoPersona?: string; fechaFallecimiento?: string }>;
  /**
   * El CUIT de la persona tal como está en Personales en este momento (guardado o recién tipeado y sin
   * guardar). Ningún tercero puede tenerlo: ese CUIT es necesariamente el de su cuenta.
   */
  cuitPropio?: string;
}

const VACIA: Partial<CuentaDeTercero> = { nombre: "", cuit: "", vinculo: "", tipoEntidadFinanciera: "", cbu: "", aliasBancario: "", tipoDeCuentaBancaria: "", nroDeCuentaBancaria: "" };

export const CuentasDeTerceros: React.FC<Props> = ({ cuentas, onChange, banks, tiposEntidad, onEditando, abrirAlta, consultarCuit, cuitPropio }) => {
  // null = nada abierto; -1 = uno nuevo; n = editando el n.º n.
  const [abierta, setAbierta] = useState<number | null>(abrirAlta && cuentas.length === 0 ? -1 : null);
  const [borrador, setBorrador] = useState<Partial<CuentaDeTercero>>(VACIA);
  const [faltan, setFaltan] = useState<string[]>([]);

  const abrir = (i: number) => {
    setAbierta(i);
    setBorrador(i >= 0 ? { ...VACIA, ...cuentas[i] } : VACIA);
    setFaltan([]);
    onEditando?.(true);
  };
  const cerrar = () => {
    setAbierta(null);
    setFaltan([]);
    onEditando?.(false);
  };
  const guardar = () => {
    const c = normalizarCuentaDeTercero(borrador);
    const f = faltasDeCuentaDeTercero(c);
    if (cuentas.some((o, i) => i !== abierta && o.cuit === c.cuit)) f.push("un CUIT que no esté ya en otra cuenta");
    if (terceroConCuitPropio([c], cuitPropio)) f.push(MARCA_PROPIO);
    if (f.length > 0) {
      setFaltan(f);
      // El aviso va arriba del formulario: se lo trae a la vista, que el botón queda abajo de todo.
      requestAnimationFrame(() => avisoRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      return;
    }
    onChange(abierta !== null && abierta >= 0 ? cuentas.map((o, i) => (i === abierta ? { ...c, creadaEl: o.creadaEl } : o)) : [...cuentas, c]);
    cerrar();
  };

  // La misma cascada que la cuenta propia: tipo → entidad → datos de la cuenta.
  const tipo = borrador.tipoEntidadFinanciera || "";
  const campos = camposDe(tipo, tiposEntidad);
  const entidades = banks.filter((it) => !tipo || String((it as { tipoEntidad?: string }).tipoEntidad || "banco") === tipo);
  const set = (cambios: Partial<CuentaDeTercero>) => setBorrador((p) => ({ ...p, ...cambios }));
  // El CBU completo y válido elige tipo y entidad (`compartido/cbu.ts`), como en la cuenta propia.
  const aplicarCbu = (c: { tipoEntidadFinanciera?: string; bancoId?: number | null }): Partial<CuentaDeTercero> => ({
    ...(c.tipoEntidadFinanciera ? { tipoEntidadFinanciera: c.tipoEntidadFinanciera } : {}),
    ...("bancoId" in c ? { bancoId: c.bancoId ?? undefined } : {}),
  });
  const setCbu = (cbu: string) => setBorrador((p) => ({ ...p, cbu, ...aplicarCbu(cambiosPorCbu(cbu, p, banks as never)) }));

  /*
    VALIDAR EL CUIT DEL TERCERO CONTRA ARCA (pedido del usuario, 13/12/2026).

    El mismo Padrón que el CUIT de la persona. El verificador ya se controla al guardar
    (`faltasDeCuentaDeTercero`); esto confirma que el CUIT existe y completa el titular tal como lo
    tiene ARCA —razón social si es una empresa, «APELLIDO NOMBRE» si es una persona—, que es como
    figura en la factura y a nombre de quien tiene que estar la cuenta.

    No se guarda un sello: el estado vale mientras no se cambie el CUIT. Y no es obligatorio, para que
    una caída de ARCA no impida cargar la cuenta.
  */
  const cuitDelBorrador = String(borrador.cuit || "").replace(/\D/g, "");
  const [consultando, setConsultando] = useState(false);
  const [validadoCuit, setValidadoCuit] = useState<string | null>(null);
  const [inactivo, setInactivo] = useState<string | null>(null);
  const validado = validadoCuit !== null && validadoCuit === cuitDelBorrador;
  const esElPropio = !!terceroConCuitPropio([{ cuit: cuitDelBorrador }], cuitPropio);
  // Los avisos van ARRIBA de «Nuevo tercero» (pedido del usuario, 13/12/2026): abajo, junto al botón, no se veían.
  const avisoRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (esElPropio) avisoRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [esElPropio]);
  const MARCA_PROPIO = "un CUIT distinto del de la persona";
  const otrasFaltas = faltan.filter((f) => !f.startsWith(MARCA_PROPIO));
  const validarCuit = async () => {
    const cuit = cuitDelBorrador;
    if (!cuitEsValido(cuit) || esElPropio) return;
    setConsultando(true);
    try {
      const r = await (consultarCuit ? consultarCuit(cuit) : afipAPI.consultarPadron(cuit));
      if (r.estado === "inactivo") {
        setInactivo(cuit);
        sweetAlert.warningAlert("El CUIT existe, pero figura INACTIVO en ARCA", "El número está bien, pero ARCA no devuelve el nombre de un CUIT dado de baja: cargalo a mano. Revisá con la persona que la cuenta siga vigente.");
        return;
      }
      const titular = String((esPersonaJuridica(r) ? r.denominacion : nombreSinPartir(r) || [r.apellido, r.nombre].filter(Boolean).join(" ")) || "").trim();
      if (!titular) {
        sweetAlert.warningAlert("ARCA no devolvió el nombre", "El CUIT existe, pero la respuesta no trae nombre ni razón social: cargalo a mano.");
        return;
      }
      setBorrador((p) => ({ ...p, nombre: titular }));
      setValidadoCuit(cuit);
      setInactivo(null);
      if (r.fechaFallecimiento) sweetAlert.warningAlert("ARCA lo registra como fallecido", `El padrón devuelve fecha de fallecimiento ${r.fechaFallecimiento} para este CUIT. Revisá que sea el titular correcto.`);
    } catch (e: any) {
      const m = mensajeErrorArca(e?.response?.status, e?.response?.data);
      sweetAlert.error(m.titulo, m.detalle);
    } finally {
      setConsultando(false);
    }
  };

  // El formulario se dibuja como un JSX y no como un componente interno, para que no se remonte en cada tecla.
  const formulario = (
    <div className="rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-900/10 p-4 space-y-4">
      {(esElPropio || otrasFaltas.length > 0) && (
        <div ref={avisoRef} role="alert" className="scroll-mt-4 rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 space-y-1 text-sm text-red-800 dark:text-red-300">
          {esElPropio && (
            <p>
              <span className="font-semibold">ATENCIÓN:</span> ese es el CUIT de la persona. Un tercero tiene que facturar con otro CUIT; si cobra con el suyo, es «Su cuenta».
            </p>
          )}
          {otrasFaltas.length > 0 && (
            <p>
              <span className="font-semibold">FALTA:</span> {otrasFaltas.join(", ")}.
            </p>
          )}
        </div>
      )}
      <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">{abierta === -1 ? "Nuevo tercero" : "Editar tercero"}</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className={label}>Nombre o razón social *</label>
          <input type="text" value={borrador.nombre || ""} onChange={(e) => set({ nombre: e.target.value })} className="input-field" placeholder="Ej: Productora Sur SRL" />
        </div>
        <div>
          <label className={label}>CUIT / CUIL *</label>
          {/* Input y botón en la misma línea, como el CUIT de la persona: el botón es lo que hace ese campo. */}
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <CuitInput value={borrador.cuit || ""} onChange={(v) => set({ cuit: v })} className="input-field" />
            </div>
            <button
              type="button"
              onClick={validarCuit}
              disabled={consultando || validado || esElPropio || !cuitEsValido(cuitDelBorrador)}
              title={validado ? "El nombre es el que tiene ARCA para este CUIT." : "Consulta el Padrón de ARCA y completa el nombre o la razón social del titular."}
              className={`shrink-0 inline-flex items-center gap-2 px-3 h-[42px] rounded-lg text-xs font-semibold border transition-colors disabled:cursor-not-allowed whitespace-nowrap ${validado ? "border-green-300 dark:border-green-700 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-900/20 disabled:opacity-100" : "border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-50"}`}
            >
              <FontAwesomeIcon icon={consultando ? faSpinner : validado ? faCircleCheck : faLandmark} spin={consultando} className="h-3 w-3" />
              {consultando ? "Validando…" : validado ? "Validado" : "Validar CUIT"}
            </button>
          </div>
          {esElPropio ? null : cuitDelBorrador.length === 11 && !cuitEsValido(cuitDelBorrador) ? (
            <p className="text-[11px] mt-1 text-red-600 dark:text-red-400">El CUIT no es válido: revisá los dígitos.</p>
          ) : inactivo === cuitDelBorrador ? (
            <p className="text-[11px] mt-1 text-amber-700 dark:text-amber-400">El CUIT existe pero figura INACTIVO en ARCA: el nombre se carga a mano.</p>
          ) : (
            <p className="text-[11px] mt-1 text-gray-400">El que figura en la factura: con él se encuentra a la persona desde Usuarios.</p>
          )}
        </div>
        <div>
          <label className={label}>Vínculo</label>
          <input type="text" value={borrador.vinculo || ""} onChange={(e) => set({ vinculo: e.target.value })} className="input-field" placeholder="Ej: Productora propia, cónyuge" />
        </div>
        <div>
          <label className={label}>Email</label>
          <input type="email" value={borrador.email || ""} onChange={(e) => set({ email: e.target.value })} className="input-field" placeholder="Opcional" />
        </div>
      </div>

      <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 px-4 py-3 text-[12.5px] text-blue-800 dark:text-blue-300">
        <span className="font-semibold">IMPORTANTE:</span> La cuenta debe estar a nombre del tercero, el del CUIT de arriba.
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* El CBU primero (13/12/2026): con los 22 dígitos se eligen solos el tipo de entidad y la entidad. */}
        <div>
          <label className={label}>
            {tipo ? campos.cbuLabel : "CBU/CVU"} <span className="normal-case tracking-normal font-medium text-gray-400">(sin guiones)</span>
          </label>
          <input type="text" inputMode="numeric" value={borrador.cbu || ""} onChange={(e) => setCbu(soloDigitosCbu(e.target.value))} onBlur={() => campos.cbuLabel === "CVU" && setCbu(completarCvu(borrador.cbu || ""))} className="input-field" placeholder={`${CBU_DIGITOS} dígitos, sin guiones`} />
          <EstadoCbu cbu={borrador.cbu || ""} tipoEntidadFinanciera={tipo} bancoId={borrador.bancoId} entidades={banks as never} rotulo={campos.cbuLabel} onUsar={(c) => set(aplicarCbu(c))} />
        </div>
        {!borrador.cbu ? <p className="self-center text-[12px] text-gray-500 dark:text-gray-400">Pegá el CBU o CVU del tercero: el banco o la billetera se completan solos.</p> : <div className="hidden md:block" />}
        <div>
          <label className={label}>Tipo de entidad financiera *</label>
          <select value={tipo} onChange={(e) => {
              // El CBU no se borra al cambiar el tipo: es lo que eligió la entidad, que se vuelve a sacar de él si es de ese tipo.
              const nuevo = e.target.value;
              const ent = entidadDelCbu(borrador.cbu || "", banks as never);
              set({ tipoEntidadFinanciera: nuevo, bancoId: ent?.tipoEntidadFinanciera === nuevo ? ent.bancoId : undefined, tipoDeCuentaBancaria: "", nroDeCuentaBancaria: "" });
            }} className="input-field">
            <option value="">Seleccionar...</option>
            {opcionesTipoEntidad(tiposEntidad, tipo)
              .filter((o) => !declaraSinBanco(o.value))
              .map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className={label}>{tipo ? labelTipo(tipo, tiposEntidad) : "Entidad"} *</label>
          <select value={borrador.bancoId ?? ""} onChange={(e) => set({ bancoId: parseInt(e.target.value) || undefined })} className="input-field" disabled={!tipo}>
            <option value="">{tipo ? "Seleccionar..." : "Elegí primero el tipo de entidad"}</option>
            {entidades.map((it) => (
              <option key={it._id} value={it.data?.id}>
                {it.name}
              </option>
            ))}
          </select>
        </div>
        {campos.tipoCuenta && (
          <div>
            <label className={label}>Tipo de cuenta</label>
            <select value={borrador.tipoDeCuentaBancaria || ""} onChange={(e) => set({ tipoDeCuentaBancaria: e.target.value })} className="input-field">
              <option value="">Seleccionar...</option>
              <option value="Caja de ahorro $">Caja de ahorro $</option>
              <option value="Cuenta Corriente $">Cuenta Corriente $</option>
              <option value="Caja de ahorro u$s">Caja de ahorro u$s</option>
            </select>
          </div>
        )}
        <div>
          <label className={label}>Alias</label>
          <input type="text" value={borrador.aliasBancario || ""} onChange={(e) => set({ aliasBancario: e.target.value })} className="input-field" placeholder="Ej: LUNES.MALETA.CUNA" />
        </div>
        {campos.nroCuenta && (
          <div>
            <label className={label}>Nro. de cuenta</label>
            <input type="text" value={borrador.nroDeCuentaBancaria || ""} onChange={(e) => set({ nroDeCuentaBancaria: e.target.value })} className="input-field" placeholder="Ej: 347-333020/7" />
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={cerrar} className="px-4 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">
          Cancelar
        </button>
        <button type="button" onClick={guardar} className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-sm font-semibold text-white">
          {abierta === -1 ? "Agregar tercero" : "Guardar cambios"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-3">
      <p className={label}>Terceros que facturan y cobran por la persona</p>
      {cuentas.map((c, i) =>
        abierta === i ? (
          <React.Fragment key={c.cuit || i}>{formulario}</React.Fragment>
        ) : (
          <TarjetaCuenta
            key={c.cuit || i}
            titulo={
              <>
                {c.nombre} <span className="ml-1 font-mono text-[12px] font-normal text-gray-500 dark:text-gray-400">{formatCuit(c.cuit)}</span>
              </>
            }
            detalle={
              terceroConCuitPropio([c], cuitPropio) ? (
                <span className="text-red-600 dark:text-red-400">Tiene el mismo CUIT que la persona: editalo o eliminalo (con el suyo es «Su cuenta»).</span>
              ) : (
                c.vinculo
              )
            }
            cuenta={lineaDeCuenta(c, banks, tiposEntidad)}
            onEditar={abierta === null ? () => abrir(i) : undefined}
            onEliminar={abierta === null ? () => onChange(cuentas.filter((_, j) => j !== i)) : undefined}
          />
        ),
      )}
      {abierta === -1 && formulario}
      {abierta === null && (
        <button type="button" onClick={() => abrir(-1)} className="inline-flex items-center gap-2 rounded-md border border-blue-300 dark:border-blue-700 px-4 py-2 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-900/20">
          <FontAwesomeIcon icon={faPlus} /> Agregar un tercero
        </button>
      )}
    </div>
  );
};
