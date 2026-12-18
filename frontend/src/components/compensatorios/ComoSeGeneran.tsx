import React, { useEffect, useState } from "react";
import { compensatoriosAPI, type ConfigCompensatorios } from "../../api/compensatorios";

/**
 * EL INFO DE COMPENSATORIOS (15/12/2026, pedido del usuario: «explicando exactamente cómo se generan ante un
 * feriado o ante un franco»). Describe lo que hacen `compartido/compensatorios/generacion.ts` (qué genera un
 * parte) y `services/compensatorios/desdeNovedades.ts` (cuándo corre y qué pasa al editar). Los números salen de
 * la configuración del tenant, así no queda desactualizado. Si cambia esa lógica, cambiar también este texto.
 */

const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;
const lista = (xs: string[]) => (xs.length ? xs.map((x) => `«${x}»`).join(", ") : "ninguno");

const Titulo: React.FC<{ children: React.ReactNode }> = ({ children }) => <h4 className="mt-4 mb-1 font-semibold text-gray-900 dark:text-gray-100">{children}</h4>;

export const ComoSeGeneran: React.FC = () => {
  const [c, setC] = useState<ConfigCompensatorios | null>(null);
  useEffect(() => {
    compensatoriosAPI
      .config()
      .then(setC)
      .catch(() => setC(null));
  }, []);

  const feriado = c ? dias(c.diasPorFeriado) : "los días configurados";
  const franco = c ? dias(c.diasPorFranco) : "los días configurados";
  const tipos = c ? lista(c.tiposDeFeriadoQueGeneran) : "los tildados en la configuración";
  const vence = c ? `${String(c.vencimiento.dia).padStart(2, "0")}/${String(c.vencimiento.mes).padStart(2, "0")}` : "31/03";

  return (
    <div className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
      <p>
        Los compensatorios salen <b>de los partes de novedades</b>. Cada vez que se guarda, se edita o se borra un parte, se revisa a cada persona de ese parte. Nadie
        los carga a mano, salvo el ajuste manual.
      </p>

      <Titulo>1. Quién «trabajó» ese día</Titulo>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          La persona que figura <b>Presente</b> o <b>Tarde</b> en el parte.
        </li>
        <li>
          La persona que figura como <b>reemplazo</b> de un ausente.
        </li>
        <li>Un ausente (por cualquier motivo) no trabajó y no genera nada.</li>
      </ul>

      <Titulo>2. Feriado trabajado</Titulo>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          La fecha del parte tiene que estar cargada en <b>Configuración › Feriados</b>, y su tipo tiene que estar tildado en la configuración de Compensatorios. Hoy
          generan: {tipos}.
        </li>
        <li>
          Cada persona que trabajó ese día suma <b>{feriado}</b>, sin importar su contrato ni si estaba por un enroque o cambio de turno.
        </li>
        <li>
          Según el tipo, el movimiento se llama «Feriado trabajado» (Nacional, Provincial, Otro), «No laborable trabajado» (No laborable, Feriado Puente) o «12 de
          agosto trabajado» (Convencional).
        </li>
        <li>Si el día es feriado pero su tipo no está tildado, no genera por feriado: se mira si es franco (punto 3).</li>
      </ul>

      <Titulo>3. Franco trabajado</Titulo>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Sólo si está prendido «Genera por franco»{c && !c.generaPorFranco ? " (hoy está apagado: los francos no generan)" : ""}, y sólo si ese día no generó por
          feriado.
        </li>
        <li>
          Se miran los <b>contratos de la persona en el proyecto del parte</b> que están vigentes ese día (alta anterior o igual a la fecha, baja posterior o igual, y
          sin anular).
        </li>
        <li>
          <b>Contrato de franco:</b> si ese día tiene un contrato de un tipo marcado <b>«Es franco trabajado»</b> (Configuración › Tipos de contrato, por
          ejemplo «Servicios Franco»), es franco, sin mirar los días de sus otros contratos. Es la única forma en que un rotativo genera por franco: como no se sabe de antemano qué día es franco, lo dice el contrato, que además paga
          ese día con sus propios valores. Si el contrato se aprueba después de cargado el parte, el parte se vuelve a revisar solo; si se anula, lo generado se
          anula.
        </li>
        <li>
          <b>Contrato fijo:</b> es franco cuando el día de la semana de la fecha <b>no está en los «días de la semana» de ninguno</b> de esos contratos. Ejemplo: un
          contrato de lunes a viernes que trabaja un sábado.
        </li>
        <li>
          <b>Contrato rotativo:</b> no genera solo. Trabajar más días que sus «días por semana» no se cuenta: el franco de un rotativo se carga con un
          contrato de franco (arriba).
        </li>
        <li>
          Genera <b>{franco}</b>.
        </li>
        <li>
          <b>No genera por franco</b> (hay que cargarlo a mano) si:
          <ul className="mt-1 list-[circle] space-y-1 pl-5">
            <li>la persona no tiene contrato vigente ese día en ese proyecto;</li>
            <li>el contrato es por días sueltos (fechas trabajadas) o no tiene días de la semana cargados, y no es de un tipo «Es franco trabajado»;</li>
            <li>es rotativo (o tiene un contrato fijo y uno rotativo a la vez en el proyecto) y no tiene contrato de franco ese día;</li>
            <li>el motivo de su fila es un enroque, un cambio de turno o un intercambio: ese día trabaja en lugar de otro, no es un franco extra.</li>
          </ul>
        </li>
      </ul>

      <Titulo>4. Uno por día, una sola vez</Titulo>
      <ul className="list-disc space-y-1 pl-5">
        <li>Un día genera como máximo un compensatorio por persona: si es feriado y franco a la vez, cuenta el feriado.</li>
        <li>Guardar de nuevo el mismo parte no duplica nada.</li>
        <li>
          Si se edita el parte y la persona deja de figurar como que trabajó, o se borra el parte, lo generado se anula. Si ese día ya se usó, no se anula: queda
          marcado «a revisar» para el admin.
        </li>
      </ul>

      <Titulo>5. Cuándo suma al saldo</Titulo>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          Suma <b>solo</b>, apenas el parte marca presente a la persona: ganar el día no se aprueba.
        </li>
        <li>
          Vence el <b>{vence} del año siguiente</b> a la fecha trabajada, salvo que una <b>campaña</b> lanzada cubra esa fecha: entonces vence en la fecha límite de la campaña y lo que no se tomó se pierde. Se puede pedir desde el lunes de la semana siguiente, y se usan primero los días
          que vencen antes.
        </li>
      </ul>

      <Titulo>6. Cuándo descuenta</Titulo>
      <ul className="list-disc space-y-1 pl-5">
        <li>
          La persona pide los días desde la app. Mientras la solicitud está <b>pendiente</b>, esos días quedan reservados: no se pueden volver a pedir. Si se rechaza o se cancela, vuelven.
        </li>
        <li>
          Pasa por el supervisor y el coordinador, y la <b>aprobación final la da el administrador</b> en Compensatorios › Solicitudes. Ahí descuenta los días, sigue el documento para firmar y marca a la persona ausente con motivo «Compensatorios» en el parte.
        </li>
        <li>
          Si en el parte figura ausente con motivo «Compensatorios» sin una solicitud aprobada, descuenta igual un día. Si hay una aprobada para esa fecha, descuenta la
          solicitud y no se cuenta dos veces.
        </li>
        <li>Sin saldo, el descuento del parte deja el saldo en negativo, y lo cubre el próximo día que se gane. Una solicitud, en cambio, no se puede hacer sin días disponibles.</li>
      </ul>
    </div>
  );
};
