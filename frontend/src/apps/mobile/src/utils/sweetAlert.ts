import Swal from "sweetalert2";

export const sweetAlert = {
  success: (title: string, text?: string) => {
    return Swal.fire({
      icon: "success",
      title,
      text,
      timer: 2500,
      showConfirmButton: false,
      toast: true,
      position: "top",
      timerProgressBar: true,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
      didOpen: (toast) => {
        toast.addEventListener("mouseenter", Swal.stopTimer);
        toast.addEventListener("mouseleave", Swal.resumeTimer);
      },
    });
  },

  error: (title: string, text?: string, confirmButtonText = "Entendido") => {
    return Swal.fire({
      icon: "error",
      title,
      text,
      confirmButtonText,
      confirmButtonColor: "#3b82f6",
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },

  alert: (title: string, text: string, icon: "warning" | "info" = "warning", confirmButtonText = "Entendido") => {
    return Swal.fire({
      icon,
      title,
      text,
      confirmButtonText,
      confirmButtonColor: "#3b82f6",
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },

  /**
   * EL RESUMEN DE UNA CONTRATACIÓN EN LOTE, para confirmar antes de mandar.
   *
   * Casi todo el ancho y con scroll adentro: en un celular, un equipo de 20 personas no entra en un
   * cartel común. `html` lo arma quien llama (con los datos ya escapados). Al confirmar corre `enviar`
   * con el cartel en modo «cargando»: no se puede tocar dos veces ni cerrar mientras tanto. Devuelve lo
   * que devolvió `enviar`, o `{ error }` si falló, o `null` si se volvió a editar.
   */
  resumenLote: async <T,>(opts: { title: string; html: string; confirmText: string; cancelText?: string; enviar: () => Promise<T> }): Promise<{ ok: true; valor: T } | { ok: false; error: any } | null> => {
    let resultado: { ok: true; valor: T } | { ok: false; error: any } | null = null;
    const r = await Swal.fire({
      title: opts.title,
      html: `<div style="max-height:58vh;overflow-y:auto;text-align:left">${opts.html}</div>`,
      width: "96%",
      padding: "1rem",
      showCancelButton: true,
      confirmButtonText: opts.confirmText,
      cancelButtonText: opts.cancelText || "Volver a editar",
      confirmButtonColor: "#10b981",
      cancelButtonColor: "#6b7280",
      reverseButtons: true,
      showLoaderOnConfirm: true,
      allowOutsideClick: () => !Swal.isLoading(),
      allowEscapeKey: () => !Swal.isLoading(),
      customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" },
      preConfirm: async () => {
        try {
          resultado = { ok: true, valor: await opts.enviar() };
        } catch (error) {
          resultado = { ok: false, error };
        }
        return true;
      },
    });
    return r.isConfirmed ? resultado : null;
  },

  /**
   * Confirmación con una LISTA de puntos (cada uno en su renglón). `confirm` usa `text`, y ahí los saltos
   * de línea se pierden. El contenido se escapa: son mensajes armados con datos de la base.
   */
  confirmLista: (title: string, items: string[], pie: string, confirmText = "Confirmar", cancelText = "Cancelar") => {
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    return Swal.fire({
      title,
      html: `<ul style="text-align:left;margin:0;padding-left:1.1em;font-size:.85em;line-height:1.45">${items.map((i) => `<li style="margin-bottom:.4em">${esc(i)}</li>`).join("")}</ul><p style="margin-top:.8em;font-size:.85em">${esc(pie)}</p>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: confirmText,
      cancelButtonText: cancelText,
      reverseButtons: true,
      focusCancel: true,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },

  /**
   * Confirmar ANTES DE MANDAR algo que no se deshace: qué va a pasar, punto por punto. A diferencia de
   * `confirmLista` no es una advertencia (botón verde, no rojo): es el último vistazo antes de enviar.
   * El contenido se escapa: son mensajes armados con datos de la base.
   */
  confirmEnvio: (title: string, items: string[], confirmText = "Enviar", cancelText = "Volver") => {
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    return Swal.fire({
      title,
      html: `<ul style="text-align:left;margin:0;padding-left:1.1em;font-size:.88em;line-height:1.45">${items.map((i) => `<li style="margin-bottom:.5em">${esc(i)}</li>`).join("")}</ul>`,
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#2563eb",
      cancelButtonColor: "#6b7280",
      confirmButtonText: confirmText,
      cancelButtonText: cancelText,
      reverseButtons: true,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },

  /** Pide un texto obligatorio (un motivo de rechazo, por ejemplo). `value` trae lo escrito si se confirma. */
  motivo: (title: string, text: string, opts: { placeholder?: string; confirmText?: string; mensajeVacio?: string } = {}) => {
    return Swal.fire({
      title,
      text,
      input: "textarea",
      inputPlaceholder: opts.placeholder,
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: opts.confirmText || "Confirmar",
      cancelButtonText: "Cancelar",
      reverseButtons: true,
      inputValidator: (valor: string) => (String(valor || "").trim() ? null : opts.mensajeVacio || "Escribí el motivo."),
      customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" },
    });
  },

  /** Dos caminos y cancelar (07/12/2026): devuelve "a", "b" o null. */
  elegirEntre: async (title: string, text: string, opcionA: string, opcionB: string, cancelText = "Cancelar"): Promise<"a" | "b" | null> => {
    const r = await Swal.fire({
      title,
      text,
      icon: "question",
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonColor: "#2563eb",
      denyButtonColor: "#d97706",
      cancelButtonColor: "#6b7280",
      confirmButtonText: opcionA,
      denyButtonText: opcionB,
      cancelButtonText: cancelText,
      customClass: { popup: "mobile-swal-popup", title: "mobile-swal-title" },
    });
    return r.isConfirmed ? "a" : r.isDenied ? "b" : null;
  },

  confirm: (title: string, text: string, confirmText = "Confirmar", cancelText = "Cancelar") => {
    return Swal.fire({
      title,
      text,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6b7280",
      confirmButtonText: confirmText,
      cancelButtonText: cancelText,
      reverseButtons: true,
      focusCancel: true,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },

  info: (title: string, text: string, timer = 2000) => {
    return Swal.fire({
      icon: "info",
      title,
      text,
      timer,
      showConfirmButton: false,
      toast: true,
      position: "top",
      timerProgressBar: true,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },

  warning: (title: string, text?: string) => {
    return Swal.fire({
      icon: "warning",
      title,
      text,
      timer: 3000,
      showConfirmButton: false,
      toast: true,
      position: "top",
      timerProgressBar: true,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
      didOpen: (toast) => {
        toast.addEventListener("mouseenter", Swal.stopTimer);
        toast.addEventListener("mouseleave", Swal.resumeTimer);
      },
    });
  },

  /**
   * Un aviso que NO se va solo: para cuando lo que se dice hay que leerlo, no alcanza con verlo pasar.
   *
   * Los `success`/`warning` de arriba son toasts de 2-3 segundos, bien para "listo" y mal para
   * explicar algo: con un link de registro el mensaje incluye qué es, cuánto dura y qué hacer con él, y
   * en 3 segundos no se llega a leer. Acá hay que tocar un botón para cerrarlo, y tocar afuera no lo
   * cierra —con un dedo en el celular es muy fácil hacerlo sin querer—.
   *
   * `onDeny` es un segundo botón que hace algo SIN cerrar el aviso (por ejemplo, volver a copiar):
   * devuelve si salió bien, y el botón lo dice por un momento.
   */
  persistente: (opts: { icon: "success" | "warning" | "info"; title: string; html: string; confirmButtonText?: string; denyButtonText?: string; onDeny?: () => Promise<boolean> | boolean }) => {
    return Swal.fire({
      icon: opts.icon,
      title: opts.title,
      html: opts.html,
      confirmButtonText: opts.confirmButtonText || "Entendido",
      confirmButtonColor: "#3b82f6",
      showDenyButton: !!opts.onDeny,
      denyButtonText: opts.denyButtonText,
      denyButtonColor: "#64748b",
      allowOutsideClick: false,
      preDeny: opts.onDeny
        ? async () => {
            const ok = await opts.onDeny!();
            const boton = Swal.getDenyButton();
            if (boton) {
              const original = opts.denyButtonText || "";
              boton.textContent = ok ? "¡Copiado!" : "No se pudo";
              setTimeout(() => {
                boton.textContent = original;
              }, 1500);
            }
            return false; // no cierra el aviso
          }
        : undefined,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },

  loading: (title: string, text?: string) => {
    return Swal.fire({
      title,
      text,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
      didOpen: () => {
        Swal.showLoading();
      },
    });
  },

  close: () => {
    Swal.close();
  },

  confirmOrder: (informacion: string) => {
    return Swal.fire({
      title: "Confirmación del Pedido",
      html: informacion.replace(/\n/g, "<br>"),
      icon: "info",
      showCancelButton: true,
      confirmButtonColor: "#3b82f6",
      cancelButtonColor: "#6b7280",
      confirmButtonText: "Aceptar",
      cancelButtonText: "Cancelar",
      reverseButtons: true,
      customClass: {
        popup: "mobile-swal-popup",
        title: "mobile-swal-title",
      },
    });
  },
};
