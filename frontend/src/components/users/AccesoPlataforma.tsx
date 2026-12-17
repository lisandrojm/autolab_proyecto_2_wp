import { useEffect, useState } from "react";
import { isAxiosError } from "axios";
import { usersAPI, type AccesoCuenta, type User } from "../../api/users";

/** El estado operativo de la persona (metadata.activo) se muestra por separado. */
export function estadoAcceso(user: Pick<User, "tieneCuenta" | "accesoActivo" | "historica" | "metadata">) {
  if (user.historica || user.metadata?.isSolicitud) return;
  if (user.tieneCuenta === false) return "Sin cuenta";
  if (user.tieneCuenta && typeof user.accesoActivo === "boolean") return user.accesoActivo ? "Acceso habilitado" : "Acceso cortado";
}

export function accionAcceso(acceso: AccesoCuenta) {
  // El alta y la rehabilitación requieren una persona. Las cuentas administrativas
  // sin persona no tienen operación inversa en este panel.
  if (!acceso.esPersona || acceso.propia || acceso.isSystem) return;
  if (!acceso.tieneCuenta && !acceso.cuenta) return "Habilitar acceso";
  if (acceso.tieneCuenta && acceso.cuenta) return acceso.cuenta.activo ? "Cortar acceso" : "Rehabilitar acceso";
}

type Props = { user: User; onCambio: () => void };

export function AccesoPlataforma({ user, onCambio }: Props) {
  const [acceso, setAcceso] = useState<AccesoCuenta>();
  const [reintento, setReintento] = useState(0);
  const [error, setError] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vigente = true;
    setError("");
    setAcceso(undefined);
    usersAPI.acceso(user._id).then(
      (datos) => { if (vigente) setAcceso(datos); },
      () => { if (vigente) setError("No se pudo consultar el acceso."); },
    );
    return () => { vigente = false; };
  }, [user._id, reintento]);

  if (!acceso) return error ? (
    <div role="alert" className="text-sm text-red-600">{error} <button type="button" className="underline" onClick={() => setReintento(n => n + 1)}>Reintentar</button></div>
  ) : <p className="text-sm text-gray-500">Consultando acceso…</p>;

  const { cuenta, tieneCuenta } = acceso;
  const accion = accionAcceso(acceso);
  const cortar = cuenta?.activo === true;
  const estilo = cortar ? "text-red-700 dark:text-red-300" : "text-blue-700 dark:text-blue-300";

  const guardar = async (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (!accion || guardando) return;
    const datos = new FormData(evento.currentTarget);
    setGuardando(true);
    setError("");
    try {
      if (cortar) await usersAPI.cortarAcceso(user._id);
      else if (tieneCuenta) await usersAPI.habilitarAcceso(user._id, {});
      else {
        const password = String(datos.get("password") || "");
        await usersAPI.habilitarAcceso(user._id, { email: String(datos.get("email")).trim(), ...(password ? { password } : {}) });
      }
      setConfirmando(false);
      setReintento(n => n + 1);
      onCambio();
    } catch (e) {
      setError((isAxiosError(e) && e.response?.data?.error) || "No se pudo cambiar el acceso.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section aria-label="Acceso a la plataforma" className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 text-sm space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h4 className="font-semibold">Acceso a la plataforma</h4>
          <p className="break-all text-gray-600 dark:text-gray-300">
            {estadoAcceso({ tieneCuenta, accesoActivo: cuenta?.activo })}{cuenta && ` · ${cuenta.email}`}
          </p>
        </div>
        {accion && !confirmando && <button type="button" className={`font-semibold underline ${estilo}`} onClick={() => setConfirmando(true)}>{accion}</button>}
      </div>
      {confirmando && accion && (
        <form className="space-y-3" onSubmit={guardar}>
          {cortar ? (
            <p>La persona perderá el acceso, incluso en las sesiones abiertas. Se conservarán su ficha, sus roles y su historial.</p>
          ) : tieneCuenta ? (
            <p>Podrá volver a ingresar con el mismo correo y la misma contraseña.</p>
          ) : (
            <>
              <label className="block">Correo para ingresar
                <input className="input-field mt-1" type="email" name="email" defaultValue={user.email} autoComplete="off" required />
              </label>
              <label className="block">Contraseña inicial (opcional)
                <input className="input-field mt-1" type="password" name="password" autoComplete="new-password" minLength={6} placeholder="Al menos 6 caracteres" />
              </label>
              <p>Si dejás la contraseña en blanco, se usará el número de documento.</p>
            </>
          )}
          {error && <p role="alert" className="text-red-600 dark:text-red-300">{error}</p>}
          <div className="flex justify-end gap-4">
            <button type="button" disabled={guardando} onClick={() => { setConfirmando(false); setError(""); }}>Cancelar</button>
            <button type="submit" className={`font-bold disabled:opacity-50 ${estilo}`} disabled={guardando}>{guardando ? "Guardando…" : `Confirmar · ${accion}`}</button>
          </div>
        </form>
      )}
    </section>
  );
}
