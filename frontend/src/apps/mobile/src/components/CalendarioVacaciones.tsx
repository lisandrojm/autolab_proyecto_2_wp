import { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft, faChevronRight, faCircleInfo, faInfoCircle, faTimes } from '@fortawesome/free-solid-svg-icons';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, addMonths, subMonths, isSameMonth, isSameDay, parseISO, isWithinInterval, isBefore, isAfter, addDays, subDays, isMonday, isSunday, isFriday, isSaturday, differenceInDays } from 'date-fns';
import { es } from 'date-fns/locale';
import { sweetAlert } from '../utils/sweetAlert';
import { hastaParaDias, normalizarDiasDeInicio, puedeEmpezar, siguienteDiaHabil, textoDiasDeInicio, textoSiCaeFeriado } from '@compartido/vacaciones/campania';
import { primerInicioElegible } from '@compartido/vacaciones/pantallaEmpleado';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * EL CALENDARIO DE «MIS VACACIONES», PARA LA CAMPAÑA (16/11/2026)
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Copia del calendario de `views/Vacations.tsx` (que queda intacto) adaptada a «Elegí tus vacaciones»:
 * la misma UI y el mismo comportamiento al elegir inicio y fin, días
 * ocupados por el equipo (aprobados en rojo, pendientes en ámbar), el fin sugerido según los días
 * disponibles, el ajuste del fin de semana con días corridos, el día de regreso y el contador.
 *
 * Qué días se pueden elegir lo decide quien lo usa (`permitida`: la ventana anual, la de la campaña, el
 * aviso mínimo); los días pasados, los ocupados y los que exceden `disponibles` los bloquea el calendario.
 * Lo que se valida al confirmar (fraccionamiento, saldo restante) también es de quien lo usa.
 *
 * LAS REGLAS DE LA CAMPAÑA SE AVISAN ACÁ MISMO (24/11/2026): los días se ven todos normales (pedido del
 * usuario: en gris «parece bloqueado»), y al tocar uno que no cumple sale el aviso y no se elige: un día en
 * que no puede empezar un tramo (`diasDeInicio`), o un fin que deja el tramo más corto que el mínimo al
 * fraccionar (`minimo`, con desde qué día sí). Lo que todavía está mal en el tramo (`errores`, calculado por
 * quien lo usa con las mismas reglas que el server) se muestra en rojo y no deja confirmar.
 *
 * POR PASOS (27/11/2026, reemplaza lo del 24/11 para los días de inicio): al elegir el INICIO, los días en que se
 * puede empezar se destacan y el resto se atenúa (sólo el texto, sin fondo: no es el gris de «bloqueado»);
 * al elegir el fin se ven todos normales. Abre en el mes del primer día en que se puede empezar, no en el
 * actual. La leyenda de vacaciones de otros se muestra sólo si hay alguna en el mes que se ve.
 */

export type ModoCalendario = 'start' | 'end';

interface Props {
  modo: ModoCalendario | null;
  setModo: (m: ModoCalendario | null) => void;
  desde: string;
  hasta: string;
  onCambiar: (desde: string, hasta: string) => void;
  /** Los días que se pueden tomar en este período (el tope del fin). */
  disponibles: number;
  diasCorridos: boolean;
  ocupadas: string[];
  pendientes: string[];
  /** Si el día (yyyy-MM-dd) se puede elegir, además de no ser pasado ni ocupado. */
  permitida: (fecha: string) => boolean;
  /** «entre el 1/11 y el 30/4»: para el encabezado y el motivo de los días fuera. */
  textoVentana?: string;
  /** Mes en que abre si no hay nada elegido (yyyy-MM-dd). */
  mesInicial?: string;
  onConfirmar: () => void;
  onInfoPendientes?: () => void;
  /** Días de la semana (0 = domingo) en que puede EMPEZAR el tramo; vacío = cualquier día. Los otros no se eligen como inicio. */
  diasDeInicio?: number[] | null;
  /**
   * Los feriados (yyyy-MM-dd) del tenant (06/12/2026): con días de inicio fijados, si el día de inicio cae feriado se
   * empieza el día hábil siguiente (`puedeEmpezar`): el feriado no se puede elegir como inicio y ese día hábil sí.
   */
  feriados?: string[];
  /** Cuántos días tiene que tener este tramo como mínimo (al fraccionar); 0 = nada que avisar. */
  minimo?: number;
  /**
   * El MÓDULO (09/12/2026, pedido del usuario): al tocar un día de inicio válido se elige directo el tramo de
   * `modulo` días (el mínimo por tramo de la campaña), o todos los que quedan si son menos. Después se puede
   * alargar tocando otro fin. 0 = se elige el fin a mano, como antes.
   */
  modulo?: number;
  /** Lo que todavía está mal en este tramo con lo elegido: se muestra en rojo y no deja confirmar. */
  errores?: string[];
  /** Los OTROS tramos de la misma propuesta (con su número; 0 = una solicitud ya enviada): sus días no se eligen y el tramo no puede pisarlos. */
  otrosTramos?: { desde: string; hasta: string; numero: number }[];
}

const SWAL_INFO = { confirmButtonText: 'Entendido', confirmButtonColor: '#3b82f6', customClass: { popup: 'mobile-swal-popup', title: 'mobile-swal-title' } };

export function contarDiasSeleccionados(desde: string, hasta: string, diasCorridos: boolean): number {
  if (!desde || !hasta) return 0;
  const s = parseISO(desde);
  const e = parseISO(hasta);
  if (isBefore(e, s)) return 0;
  if (diasCorridos) return differenceInDays(e, s) + 1;
  return eachDayOfInterval({ start: s, end: e }).filter((d) => !isSaturday(d) && !isSunday(d)).length;
}

export default function CalendarioVacaciones({ modo, setModo, desde, hasta, onCambiar, disponibles, diasCorridos, ocupadas, pendientes, permitida, textoVentana, mesInicial, onConfirmar, onInfoPendientes, diasDeInicio, feriados, minimo = 0, modulo = 0, errores = [], otrosTramos = [] }: Props) {
  const feriadosSet = useMemo(() => new Set(feriados || []), [feriados]);
  const [viewDate, setViewDate] = useState(new Date());

  // Al abrir, el mes de lo elegido o el del primer día en que se puede EMPEZAR (no el actual, que suele no tener ninguno).
  useEffect(() => {
    if (!modo) return;
    const manana = format(addDays(new Date(), 1), 'yyyy-MM-dd');
    const base = desde || primerInicioElegible(mesInicial && mesInicial > manana ? mesInicial : manana, diasDeInicio, permitida, 400, feriadosSet) || mesInicial;
    const d = base ? parseISO(base) : new Date();
    setViewDate(isBefore(d, new Date()) ? new Date() : d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo === null]);

  const limite = Math.max(0, disponibles);
  const diasQueEmpiezan = normalizarDiasDeInicio(diasDeInicio);
  const textoEmpiezan = diasQueEmpiezan.length > 0 ? `Las vacaciones pueden empezar sólo ${textoDiasDeInicio(diasQueEmpiezan)}.` : '';
  // «Si el lunes es feriado, empiezan el día hábil siguiente: el martes (o el miércoles, …)» (06/12/2026, pedido del usuario).
  const textoFeriado = textoSiCaeFeriado(diasQueEmpiezan);
  /*
    LAS REGLAS DEL CALENDARIO EN UN SWEETALERT AL ABRIR (29/11/2026, pedido del usuario): «se pueden pedir entre…» y
    «empiezan sólo los lunes» salen apenas se abre para elegir el primer día, y se cierran con «Entendido», la X o
    tocando afuera. Se vuelven a ver con la ⓘ del encabezado.
  */
  const reglas = [textoVentana ? `Se pueden pedir ${textoVentana}.` : '', textoEmpiezan, textoFeriado].filter(Boolean);
  const mostrarReglas = () => {
    if (reglas.length === 0) return;
    const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    void Swal.fire({
      icon: 'info',
      title: 'Antes de elegir',
      html: reglas.map((r) => `<p style="margin:0 0 .5rem">${escapar(r)}</p>`).join(''),
      showCloseButton: true,
      ...SWAL_INFO,
    });
  };
  useEffect(() => {
    if (modo === 'start') mostrarReglas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo === null]);

  // Al fraccionar, el fin no puede dejar el tramo más corto que el mínimo (recortado a lo disponible, para no trabar el calendario).
  const minimoEfectivo = Math.min(Math.max(0, minimo), limite);

  /*
    CONFIRMAR NO DEJA PASAR UN TRAMO QUE NO CUMPLE (28/11/2026, pedido del usuario): antes, con sólo el inicio
    elegido, «Confirmar» cerraba igual. Ahora el botón se puede tocar siempre y, si algo no cumple, sale un aviso
    con cada regla explicada (lo que falta elegir y los `errores` que calcula quien lo usa) y no se confirma.
  */
  const confirmar = async () => {
    const problemas: string[] = [];
    if (!desde) {
      problemas.push(`Elegí el primer día de tus vacaciones${textoVentana ? ` (se pueden pedir ${textoVentana})` : ''}.${textoEmpiezan ? ` ${textoEmpiezan}` : ''}`);
    } else if (!hasta) {
      const inicio = format(parseISO(desde), "EEEE d 'de' MMMM", { locale: es });
      const primerFin = minimoEfectivo > 0 ? format(parseISO(hastaParaDias(desde, minimoEfectivo, diasCorridos)), "EEEE d 'de' MMMM", { locale: es }) : '';
      problemas.push(`Elegiste sólo el primer día (${inicio}): falta el último día del tramo.`);
      if (minimoEfectivo > 0) problemas.push(`${minimoEfectivo < minimo ? `Te quedan ${minimoEfectivo} días y van todos juntos` : `Cada tramo tiene que tener al menos ${minimoEfectivo} días`}: el último día puede ser desde el ${primerFin}.`);
    }
    problemas.push(...errores);
    if (problemas.length === 0) return onConfirmar();
    const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    await Swal.fire({
      icon: 'warning',
      title: 'Todavía no se puede confirmar',
      html: `<ul style="text-align:left;margin:0;padding-left:1.1rem;list-style:disc">${problemas.map((p) => `<li style="margin-bottom:.4rem">${escapar(p)}</li>`).join('')}</ul>`,
      ...SWAL_INFO,
    });
  };

  const returnDate = useMemo(() => {
    if (!hasta) return null;
    let d = addDays(parseISO(hasta), 1);
    while (isSaturday(d) || isSunday(d)) d = addDays(d, 1);
    return d;
  }, [hasta]);

  const suggestedEndDate = useMemo(() => {
    if (!desde || limite <= 0) return null;
    const s = parseISO(desde);
    if (diasCorridos) return addDays(s, limite - 1);
    let needed = limite;
    let current = s;
    while (needed > 0) {
      if (!isSaturday(current) && !isSunday(current)) needed--;
      if (needed > 0) current = addDays(current, 1);
    }
    return current;
  }, [desde, limite, diasCorridos]);

  if (!modo) return null;

  const generateCalendarDays = () => {
    const monthStart = startOfMonth(viewDate);
    return eachDayOfInterval({ start: startOfWeek(monthStart, { weekStartsOn: 0 }), end: endOfWeek(endOfMonth(monthStart), { weekStartsOn: 0 }) });
  };

  const isOccupied = (day: Date) => ocupadas.includes(format(day, 'yyyy-MM-dd'));

  const handleClearSelection = () => {
    onCambiar('', '');
    setModo('start');
  };

  /*
    LOS DÍAS DE LOS OTROS TRAMOS (28/11/2026, pedido del usuario): al agregar un tramo, los días que ya están en
    otro no se pueden elegir (se ven marcados, «Tramo N») y el tramo nuevo no puede pasar por encima de ellos.
  */
  const tramosConFechas = otrosTramos.filter((t) => t.desde && t.hasta && t.hasta >= t.desde);
  const tramoDelDia = (f: string) => tramosConFechas.find((t) => f >= t.desde && f <= t.hasta) || null;
  const tramoQuePisa = (start: string, end: string) => tramosConFechas.find((t) => t.desde <= end && t.hasta >= start) || null;

  const checkOverlap = (start: string, end: string) => {
    if (!start || !end) return false;
    const s = parseISO(start);
    const e = parseISO(end);
    return ocupadas.some((o) => isWithinInterval(parseISO(o), { start: s, end: e }));
  };

  const modoActual = modo;
  const handleDateSelect = async (day: Date, modoForzado?: 'start' | 'end') => {
    // «Seleccionar todos» fija el fin aunque el calendario siga en modo inicio (`modoForzado`).
    const modo = modoForzado ?? modoActual;
    let formattedDate = format(day, 'yyyy-MM-dd');
    if (isOccupied(day) || !permitida(formattedDate)) return;
    const yaElegido = tramoDelDia(formattedDate);
    if (yaElegido) {
      await Swal.fire({ icon: 'info', title: 'Día ya elegido', text: `${yaElegido.numero ? `Ese día ya está en el tramo ${yaElegido.numero}` : 'Ese día ya está en una solicitud que enviaste'}. Elegí otro.`, ...SWAL_INFO });
      return;
    }
    /*
      CON EL PRIMER DÍA ELEGIDO, CADA TOQUE REDEFINE EL «HASTA» (29/11/2026, pedido del usuario): antes, un día anterior
      al inicio lo reemplazaba y se empezaba de nuevo. Ahora no: el primer día se cambia con «Limpiar».
    */
    if (modo === 'end' && desde && isBefore(day, parseISO(desde))) {
      await Swal.fire({ icon: 'info', title: 'Ese día es antes del inicio', text: `Tus vacaciones empiezan el ${format(parseISO(desde), "EEEE d 'de' MMMM", { locale: es })}: el último día tiene que ser después. Para cambiar el primer día, tocá «Limpiar».`, ...SWAL_INFO });
      return;
    }
    // Este toque fija el INICIO (modo inicio): tiene que ser un día en que se puede empezar.
    const fijaInicio = modo === 'start';
    if (fijaInicio && !puedeEmpezar(formattedDate, diasQueEmpiezan, feriadosSet)) {
      // Un día de inicio que es feriado: se dice cuál es el día hábil en que empiezan.
      if (feriadosSet.has(formattedDate) && diasQueEmpiezan.includes(day.getDay())) {
        const siguiente = format(parseISO(siguienteDiaHabil(formattedDate, feriadosSet)), "EEEE d 'de' MMMM", { locale: es });
        await Swal.fire({ icon: 'info', title: 'Es feriado', text: `El ${format(day, "EEEE d 'de' MMMM", { locale: es })} es feriado: las vacaciones empiezan el día hábil siguiente, el ${siguiente}.`, ...SWAL_INFO });
        return;
      }
      await Swal.fire({ icon: 'info', title: 'Día de inicio', text: `${textoEmpiezan}${textoFeriado ? ` ${textoFeriado}` : ''} Elegí otro día para empezar.`, ...SWAL_INFO });
      return;
    }
    // Este toque fija el FIN: el tramo no puede quedar más corto que el mínimo al fraccionar (contando el fin de
    // semana que se agrega solo si termina viernes o sábado con días corridos). Con módulos, lo resuelve el bloque de abajo.
    if (modo === 'end' && desde && !fijaInicio && minimoEfectivo > 0 && !(modulo > 0)) {
      const finEfectivo = diasCorridos && isFriday(day) ? addDays(day, 2) : diasCorridos && isSaturday(day) ? addDays(day, 1) : day;
      if (contarDiasSeleccionados(desde, format(finEfectivo, 'yyyy-MM-dd'), diasCorridos) < minimoEfectivo) {
        const primerFin = format(parseISO(hastaParaDias(desde, minimoEfectivo, diasCorridos)), "EEEE d 'de' MMMM", { locale: es });
        await Swal.fire({ icon: 'info', title: `Mínimo ${minimoEfectivo} días`, text: `${minimoEfectivo < minimo ? `Te quedan ${minimoEfectivo} días y van todos juntos` : `Al dividir las vacaciones, cada tramo tiene que tener al menos ${minimoEfectivo} días`}: elegí un fin desde el ${primerFin}.`, ...SWAL_INFO });
        return;
      }
    }
    let ajustadoAlModulo = false;
    /*
      EN MÓDULOS (09/12/2026, pedido del usuario): el tramo es de `modulo` días justos (o varios seguidos: 7, 14, …) o
      lleva todos los que quedan; la misma regla valida el server. Un fin que no cae justo se acomoda solo, con aviso:
       - hacia ADELANTE (más días que lo elegido, o sin fin todavía): se marca el bloque que lo contiene entero (9 → 14;
         menos de 7 → 7);
       - hacia ATRÁS (un día dentro de lo ya elegido): se saca el último bloque (14 → 7; con un solo bloque, se borra
         la selección y se vuelve a elegir el inicio).
    */
    if (modo === 'end' && desde && modulo > 0 && limite > 0) {
      const finEfectivo = diasCorridos && isFriday(day) ? addDays(day, 2) : diasCorridos && isSaturday(day) ? addDays(day, 1) : day;
      const n = contarDiasSeleccionados(desde, format(finEfectivo, 'yyyy-MM-dd'), diasCorridos);
      const valido = (x: number) => x === limite || (x > 0 && x < limite && x % modulo === 0);
      if (!valido(n)) {
        const actual = hasta ? contarDiasSeleccionados(desde, hasta, diasCorridos) : 0;
        const fmt = (f: string) => format(parseISO(f), "EEEE d 'de' MMMM", { locale: es });
        // Por qué se acomoda (09/12/2026, pedido del usuario): qué tocó, cuántos días daba y la regla.
        const tocado = format(day, "EEEE d 'de' MMMM", { locale: es });
        const regla = `Las vacaciones se toman en tramos de ${modulo} días seguidos (o con todos los que te quedan, si son menos).`;
        const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const avisar = (titulo: string, ...parrafos: string[]) =>
          Swal.fire({ icon: 'info', title: titulo, html: parrafos.map((p) => `<p style="margin:0 0 .6rem">${escapar(p)}</p>`).join(''), ...SWAL_INFO });
        if (actual > 0 && n < actual) {
          // Retroceder: queda el bloque anterior entero.
          // Con más de un bloque elegido, nunca menos que el primero: un día dentro de los primeros 7 vuelve a esos 7
          // (09/12/2026, pedido del usuario). Con un solo bloque, se borra.
          const largo = actual > modulo ? Math.max(modulo, Math.floor(n / modulo) * modulo) : Math.floor(n / modulo) * modulo;
          if (largo <= 0) {
            await avisar(`Se sacaron los ${actual} días`, regla, `Tocaste el ${tocado}: el tramo quedaría con ${n} ${n === 1 ? 'día' : 'días'}, menos de ${modulo}. Por eso se sacó el bloque entero.`, 'Elegí de nuevo el primer día.');
            onCambiar('', '');
            setModo('start');
            return;
          }
          const fin = hastaParaDias(desde, largo, diasCorridos);
          await avisar(`Se sacaron los últimos ${actual - largo} días`, regla, `Tocaste el ${tocado}: el tramo quedaría con ${n} ${n === 1 ? 'día' : 'días'}, que no es un tramo completo. Por eso ${n < modulo ? `volvió al primer bloque de ${modulo}` : `se sacó el último bloque de ${modulo}`}.`, `Quedan ${largo} días, hasta el ${fmt(fin)}.`);
          onCambiar(desde, fin);
          return;
        }
        // Avanzar: el bloque que contiene ese día, entero (o todos los que quedan).
        const largo = Math.min(limite, Math.max(modulo, Math.ceil(n / modulo) * modulo));
        const fin = hastaParaDias(desde, largo, diasCorridos);
        const fuera = eachDayOfInterval({ start: parseISO(desde), end: parseISO(fin) }).map((d) => format(d, 'yyyy-MM-dd')).find((f) => !permitida(f));
        if (fuera) {
          await avisar('No entra el tramo', regla, `Tocaste el ${tocado}: para completar el tramo habría que llegar a ${largo} días, hasta el ${fmt(fin)}, y el ${format(parseISO(fuera), "d 'de' MMMM", { locale: es })} no se puede pedir.`, 'No se cambió nada.');
          return;
        }
        const agregados = largo - actual;
        await avisar(
          actual > 0 ? `Se agregaron ${agregados} días` : `Se marcaron ${largo} días`,
          regla,
          `Tocaste el ${tocado}: el tramo quedaba con ${n} ${n === 1 ? 'día' : 'días'}, que no es un tramo completo. ${largo === limite && largo % modulo !== 0 ? `Te quedan ${largo} días en total y van todos juntos` : actual > 0 ? `Por eso se agregaron los ${agregados} días siguientes` : `Por eso se marcaron ${largo} días`}.`,
          `Ahora el tramo tiene ${largo} días, hasta el ${fmt(fin)}. Si no los querés, tocá un día anterior para sacarlos o «Limpiar».`,
        );
        day = parseISO(fin);
        formattedDate = fin;
        ajustadoAlModulo = true;
      }
    }

    let newStart = desde;
    let newEnd = hasta;

    if (modo === 'start') {
      newStart = formattedDate;
      if (hasta && isAfter(day, parseISO(hasta))) newEnd = '';
      // El módulo: desde el inicio, `modulo` días (o todos los que quedan, si son menos). Si no entra, no se elige ese inicio.
      const dias = Math.min(Math.max(0, modulo), limite);
      if (dias > 0) {
        const fin = hastaParaDias(formattedDate, dias, diasCorridos);
        const dias_ = eachDayOfInterval({ start: day, end: parseISO(fin) }).map((d) => format(d, 'yyyy-MM-dd'));
        const fuera = dias_.find((f) => !permitida(f));
        if (fuera) {
          await Swal.fire({ icon: 'info', title: 'No entra el tramo', text: `${dias < modulo ? `Te quedan ${dias} días y van todos juntos` : `Cada tramo es de al menos ${dias} días`}: desde el ${format(day, "EEEE d 'de' MMMM", { locale: es })} terminaría el ${format(parseISO(fin), "EEEE d 'de' MMMM", { locale: es })}, y el ${format(parseISO(fuera), "d 'de' MMMM", { locale: es })} no se puede pedir${textoVentana ? ` (se pueden pedir ${textoVentana})` : ''}. Elegí otro día para empezar.`, ...SWAL_INFO });
          return;
        }
        newEnd = fin;
      }
    } else if (diasCorridos && isFriday(day) && !ajustadoAlModulo) {
      const saturday = addDays(day, 1);
      const sunday = addDays(day, 2);
      if (isOccupied(saturday) || isOccupied(sunday)) {
        await sweetAlert.error('Error', 'No se pueden agregar automáticamente el sábado y domingo porque uno de esos días está ocupado por otro miembro del equipo.');
        return;
      }
      await Swal.fire({ icon: 'info', title: 'Días Corridos', text: 'Al finalizar las vacaciones un viernes, se computan automáticamente el sábado y domingo como días corridos.', ...SWAL_INFO });
      newEnd = format(sunday, 'yyyy-MM-dd');
    } else if (diasCorridos && isSaturday(day) && !ajustadoAlModulo) {
      const sunday = addDays(day, 1);
      if (isOccupied(sunday)) {
        await sweetAlert.error('Error', 'No se puede agregar automáticamente el domingo porque está ocupado por otro miembro del equipo.');
        return;
      }
      await Swal.fire({ icon: 'info', title: 'Días Corridos', text: 'Al finalizar las vacaciones un sábado, se computa automáticamente el domingo como día corrido.', ...SWAL_INFO });
      newEnd = format(sunday, 'yyyy-MM-dd');
    } else {
      newEnd = formattedDate;
    }

    if (newStart && newEnd) {
      if (modo === 'end' && !ajustadoAlModulo && (isFriday(day) || isSaturday(day))) {
        const dias = contarDiasSeleccionados(newStart, newEnd, diasCorridos);
        if (dias > limite) {
          // Se corre el inicio para que entre el fin de semana sin pasarse.
          newStart = format(addDays(parseISO(newStart), dias - limite), 'yyyy-MM-dd');
          if (!puedeEmpezar(newStart, diasQueEmpiezan, feriadosSet)) {
            await sweetAlert.error('No entra', `Con el fin de semana el tramo se pasa de tus días y el inicio tendría que correrse a un día en que no se puede empezar. ${textoEmpiezan} Elegí otro fin.`);
            return;
          }
          await Swal.fire({ icon: 'info', title: 'Ajuste Automático', text: 'Se ha ajustado la fecha de inicio para incluir el fin de semana sin exceder tus días disponibles.', ...SWAL_INFO });
        }
      }
      const pisa = tramoQuePisa(newStart, newEnd);
      if (pisa) {
        await Swal.fire({ icon: 'info', title: 'Se pisa con otro tramo', text: `Del ${format(parseISO(newStart), 'd/M')} al ${format(parseISO(newEnd), 'd/M')} pasa por encima ${pisa.numero ? `del tramo ${pisa.numero}` : 'de una solicitud que enviaste'} (${format(parseISO(pisa.desde), 'd/M')} al ${format(parseISO(pisa.hasta), 'd/M')}). Elegí un tramo que no lo toque.`, ...SWAL_INFO });
        return;
      }
      if (checkOverlap(newStart, newEnd)) {
        await sweetAlert.error('Conflicto de fechas', 'El rango seleccionado se solapa con vacaciones de otros miembros del equipo. Por favor selecciona otras fechas.');
        return;
      }
    }

    onCambiar(newStart, newEnd);
    if (modo === 'start') setModo('end');
  };

  /*
    «SELECCIONAR TODOS» (07/12/2026, pedido del usuario): con el primer día elegido, de un toque el tramo con TODOS los
    días que quedan (los de este tramo: lo disponible menos lo de los otros). Es como tocar ese último día: pasa por
    las mismas reglas (`handleDateSelect`: fin de semana, otros tramos, solapamiento). Si ese día queda fuera de lo
    que se puede pedir, se avisa y se elige a mano.
  */
  const finConTodos = desde && limite > 0 ? hastaParaDias(desde, limite, diasCorridos) : '';
  const seleccionarTodos = async () => {
    if (!finConTodos) return;
    if (!permitida(finConTodos) || ocupadas.includes(finConTodos) || tramoDelDia(finConTodos)) {
      await Swal.fire({ icon: 'info', title: 'No entran todos', text: `Con los ${limite} días, el tramo terminaría el ${format(parseISO(finConTodos), "EEEE d 'de' MMMM", { locale: es })}, que no se puede elegir${textoVentana ? ` (se pueden pedir ${textoVentana})` : ''}. Elegí el último día a mano.`, ...SWAL_INFO });
      return;
    }
    if (modo !== 'end') setModo('end');
    await handleDateSelect(parseISO(finConTodos), 'end');
  };

  const seleccionados = contarDiasSeleccionados(desde, hasta, diasCorridos);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diasDelMes = generateCalendarDays();
  // La leyenda de otros usuarios, sólo si hay alguna vacación ajena en el mes que se ve.
  const hayAjenasVisibles = diasDelMes.some((d) => {
    const f = format(d, 'yyyy-MM-dd');
    return ocupadas.includes(f) || pendientes.includes(f);
  });
  // Al elegir el inicio con días de inicio fijados: los que pueden empezar se destacan, el resto se atenúa.
  const destacaInicio = modo === 'start' && diasQueEmpiezan.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full max-w-sm overflow-hidden max-h-full overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        {/*
          EL ENCABEZADO EN DOS RENGLONES (29/11/2026, pedido del usuario): en uno solo, «Limpiar» quedaba pegado al borde
          y la X se salía. Arriba el mes (con la ⓘ) y la X; abajo las flechas y «Limpiar», con su margen.
        */}
        <div className="space-y-2 border-b border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <h3 className="whitespace-nowrap font-bold text-lg text-slate-900 dark:text-white capitalize">{format(viewDate, 'MMMM yyyy', { locale: es })}</h3>
              {reglas.length > 0 && (
                <button type="button" onClick={mostrarReglas} aria-label="Qué días se pueden elegir" className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 active:bg-slate-200 dark:active:bg-slate-700">
                  <FontAwesomeIcon icon={faCircleInfo} className="h-4 w-4" />
                </button>
              )}
            </div>
            <button type="button" onClick={() => setModo(null)} aria-label="Cerrar" className="flex h-8 w-8 shrink-0 items-center justify-center rounded transition-colors hover:bg-slate-200 dark:hover:bg-slate-700">
              <FontAwesomeIcon icon={faTimes} className="text-slate-500 dark:text-slate-400" />
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center rounded bg-slate-100 p-1 dark:bg-slate-800">
              <button type="button" onClick={() => setViewDate(subMonths(viewDate, 1))} aria-label="Mes anterior" className="rounded p-2 transition-colors hover:bg-slate-200 dark:hover:bg-slate-700">
                <FontAwesomeIcon icon={faChevronLeft} className="h-4 w-4 text-slate-600 dark:text-slate-400" />
              </button>
              <button type="button" onClick={() => setViewDate(addMonths(viewDate, 1))} aria-label="Mes siguiente" className="rounded p-2 transition-colors hover:bg-slate-200 dark:hover:bg-slate-700">
                <FontAwesomeIcon icon={faChevronRight} className="h-4 w-4 text-slate-600 dark:text-slate-400" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              {desde && finConTodos && hasta !== finConTodos && (
                <button type="button" onClick={() => void seleccionarTodos()} className="rounded border border-blue-500 px-3 py-1.5 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:border-blue-400 dark:text-blue-300 dark:hover:bg-blue-900/40" title="El tramo con todos los días disponibles, desde el primer día elegido">
                  Seleccionar todos ({limite})
                </button>
              )}
              <button type="button" onClick={handleClearSelection} className="rounded bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-600 transition-colors hover:bg-blue-100 dark:bg-blue-600 dark:text-white dark:hover:bg-blue-900/80" title="Borrar selección">
                Limpiar
              </button>
            </div>
          </div>
        </div>

        <div className="p-4">
          <div className="grid grid-cols-7 mb-2 text-center">
            {['D', 'L', 'M', 'X', 'J', 'V', 'S'].map((d, i) => (
              <div key={i} className="text-xs font-bold text-slate-400">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-1">
            {diasDelMes.map((day, idx) => {
              const isCurrentMonth = isSameMonth(day, viewDate);
              const formattedDay = format(day, 'yyyy-MM-dd');
              const isOccupiedDay = isOccupied(day);
              const isPendingOcc = pendientes.includes(formattedDay);
              const prevOcc = isOccupied(subDays(day, 1));
              const nextOcc = isOccupied(addDays(day, 1));

              const isStart = desde === formattedDay;
              const isEnd = hasta === formattedDay;
              let isInRange = false;
              if (desde && hasta) {
                const s = parseISO(desde);
                const e = parseISO(hasta);
                if (isBefore(s, e) || isSameDay(s, e)) isInRange = isWithinInterval(day, { start: s, end: e });
              }

              const isPast = isBefore(day, today);
              // Con el inicio elegido, los días que se pasan de lo disponible (contados como se cuentan: corridos o hábiles).
              const isExceedingLimit = modo === 'end' && !!desde && !isBefore(day, parseISO(desde)) && contarDiasSeleccionados(desde, formattedDay, diasCorridos) > limite;
              const fueraDeVentana = !permitida(formattedDay);
              // Un día que fijaría el inicio (modo inicio, o antes del inicio elegido) tiene que poder empezar, y un fin no
              // puede dejar el tramo más corto que el mínimo: se ven normales y, al tocarlos, avisan (no se deshabilitan).
              const noPuedeEmpezar = modo === 'start' && !puedeEmpezar(formattedDay, diasQueEmpiezan, feriadosSet);
              // Con el inicio elegido, los días anteriores no son un «hasta» posible (el inicio se cambia con «Limpiar»).
              const antesDelInicio = modo === 'end' && !!desde && isBefore(day, parseISO(desde));
              const demasiadoCorto = modo === 'end' && !!desde && minimoEfectivo > 0 && !isBefore(day, parseISO(desde)) && contarDiasSeleccionados(desde, formattedDay, diasCorridos) < minimoEfectivo;
              const deOtroTramo = tramoDelDia(formattedDay);
              const isDisabled = isPast || isExceedingLimit || isOccupiedDay || fueraDeVentana || !!deOtroTramo;

              const isSelected = isStart || isEnd || isInRange;
              const isSuggested = !isSelected && !isDisabled && !isOccupiedDay && suggestedEndDate && modo === 'end' && desde && isAfter(day, parseISO(desde)) && (isBefore(day, suggestedEndDate) || isSameDay(day, suggestedEndDate));

              let classes = 'h-10 w-full flex items-center justify-center text-sm font-medium transition-all relative';
              const isReturnDay = returnDate && isSameDay(day, returnDate);

              if (isReturnDay) {
                classes += ' bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded font-bold border-2 border-green-500/20';
                if (isDisabled) classes += ' cursor-not-allowed opacity-75';
              } else if (isDisabled) {
                classes += ' cursor-not-allowed';
                if (deOtroTramo && !isOccupiedDay) {
                  // Ya elegido en otro tramo: azul tenue, para que se vea qué se eligió y que no está libre.
                  classes += ' bg-blue-500/15 text-blue-300/70 dark:text-blue-300/60';
                  classes += !tramoDelDia(format(subDays(day, 1), 'yyyy-MM-dd')) || isMonday(day) ? ' rounded-l-lg' : ' rounded-l-none';
                  classes += !tramoDelDia(format(addDays(day, 1), 'yyyy-MM-dd')) || isSunday(day) ? ' rounded-r-lg' : ' rounded-r-none';
                } else if (isOccupiedDay) {
                  classes += isPendingOcc ? ' bg-amber-200 text-amber-700 dark:bg-amber-800/40 dark:text-amber-300' : ' bg-red-200 text-red-700 dark:bg-red-800/40 dark:text-red-300';
                  classes += !prevOcc || isMonday(day) ? ' rounded-l-lg' : ' rounded-l-none';
                  classes += !nextOcc || isSunday(day) ? ' rounded-r-lg' : ' rounded-r-none';
                } else {
                  classes += ' text-slate-300 dark:text-slate-600 bg-slate-50 dark:bg-slate-800/20';
                }
              } else if (isSelected) {
                classes += ' bg-blue-900 text-white z-10 border border-y-blue-800 dark:border-y-blue-400';
                classes += isStart || isMonday(day) ? ' border-l-blue-800 dark:border-l-blue-400 rounded-l-lg' : ' border-l-transparent rounded-l-none';
                classes += isEnd || isSunday(day) ? ' border-r-blue-800 dark:border-r-blue-400 rounded-r-lg' : ' border-r-transparent rounded-r-none';
              } else if (isSuggested) {
                classes += ' bg-transparent text-sky-600 dark:text-white rounded border border-blue-500 border-dashed';
              } else {
                classes += ' border-transparent border-2';
                if (!isCurrentMonth) classes += ' text-slate-300 dark:text-slate-700';
                else if (destacaInicio) classes += noPuedeEmpezar ? ' text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded' : ' font-bold text-primary ring-1 ring-inset ring-primary/40 hover:bg-primary/10 rounded';
                else if (antesDelInicio) classes += ' text-slate-400 dark:text-slate-500 rounded';
                else classes += ' text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded';
              }

              let dayTitle = '';
              if (isOccupiedDay) dayTitle = isPendingOcc ? 'Vacación pendiente de otro usuario' : 'Vacación aprobada de otro usuario';
              else if (isPast) dayTitle = 'Fecha pasada';
              else if (deOtroTramo) dayTitle = deOtroTramo.numero ? `Ya elegido en el tramo ${deOtroTramo.numero}` : 'Ya está en una solicitud que enviaste';
              else if (fueraDeVentana) dayTitle = textoVentana ? `Fuera del período: se pueden pedir ${textoVentana}` : 'Fuera del período';
              else if (isExceedingLimit) dayTitle = 'Excede límite de días';
              else if (noPuedeEmpezar) dayTitle = textoEmpiezan;
              else if (antesDelInicio) dayTitle = 'Antes del inicio: para cambiar el primer día, tocá «Limpiar»';
              else if (demasiadoCorto) dayTitle = `Este tramo tiene que tener al menos ${minimoEfectivo} días`;
              // Los feriados se marcan en el almanaque (06/12/2026, pedido del usuario): un punto rojo debajo del número.
              const esFeriado = feriadosSet.has(formattedDay);
              if (esFeriado) dayTitle = dayTitle ? `Feriado · ${dayTitle}` : "Feriado";

              return (
                <button type="button" key={idx} onClick={() => !isDisabled && handleDateSelect(day)} disabled={isDisabled} className={`${classes}${esFeriado ? ' !text-red-500 dark:!text-red-400' : ''}`} title={dayTitle} aria-label={esFeriado ? `${format(day, 'd')}, feriado` : undefined}>
                  {format(day, 'd')}
                  {esFeriado && <span className="pointer-events-none absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-red-500" />}
                </button>
              );
            })}
          </div>
          {/* La referencia del punto rojo, sólo si este mes tiene algún feriado. */}
          {diasDelMes.some((d) => isSameMonth(d, viewDate) && feriadosSet.has(format(d, 'yyyy-MM-dd'))) && (
            /* Sólo «Feriado» (15/12/2026, pedido del usuario): qué pasa si cae en el día de inicio va en la ⓘ. */
            <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
              Feriado
              {textoFeriado && (
                <button type="button" onClick={() => void Swal.fire({ icon: 'info', title: 'Feriado', text: textoFeriado, ...SWAL_INFO })} aria-label="Qué pasa si el día de inicio es feriado" className="flex h-5 w-5 items-center justify-center rounded-full text-slate-400 active:bg-slate-200 dark:active:bg-slate-700">
                  <FontAwesomeIcon icon={faCircleInfo} className="h-3 w-3" />
                </button>
              )}
            </p>
          )}
        </div>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800">
          {returnDate && (
            <div className="mb-3 px-3 py-2 bg-green-50 border border-green-200 dark:bg-green-900/20 dark:border-green-800 rounded-lg text-xs text-green-700 dark:text-green-300 flex items-center justify-center gap-2">
              <p>
                Volvés a trabajar el{' '}
                <strong className="capitalize">
                  {format(returnDate, "EEEE d 'de' MMMM", { locale: es })}.<br />
                </strong>
                <span>Si corresponde a tu jornada laboral.</span>
              </p>
            </div>
          )}
          <div className="flex justify-between items-center mb-3 bg-slate-50 dark:bg-slate-800/50 p-2 rounded-lg border border-slate-100 dark:border-slate-800">
            <div className="flex flex-col items-center w-full">
              <span className="text-[10px] uppercase text-slate-500 font-bold tracking-wider">Disponibles</span>
              <span className="text-lg font-bold text-blue-500">{limite}</span>
            </div>
            <div className="h-8 w-px bg-slate-200 dark:bg-slate-700 mx-2"></div>
            <div className="flex flex-col items-center w-full">
              <span className="text-[10px] uppercase text-slate-500 font-bold tracking-wider">Seleccionados</span>
              <span className={`text-lg font-bold ${!desde || !hasta ? 'text-slate-400' : seleccionados > disponibles ? 'text-red-500' : 'text-slate-900 dark:text-white'}`}>{seleccionados}</span>
            </div>
            {minimoEfectivo > 0 && (
              <>
                <div className="h-8 w-px bg-slate-200 dark:bg-slate-700 mx-2"></div>
                <div className="flex flex-col items-center w-full" title="Al fraccionar, cada tramo lleva al menos el mínimo; el último, los que queden">
                  <span className="text-[10px] uppercase text-slate-500 font-bold tracking-wider">Mínimo</span>
                  <span className={`text-lg font-bold ${desde && hasta && seleccionados < minimoEfectivo ? 'text-red-500' : 'text-slate-900 dark:text-white'}`}>{minimoEfectivo}</span>
                </div>
              </>
            )}
          </div>

          {hayAjenasVisibles && (
          <div className="flex flex-col gap-2 mb-4">
            <span className="text-[10px] uppercase text-slate-500 font-bold tracking-wider mb-1">Vacaciones de otros usuarios (No seleccionables)</span>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full border border-red-400 bg-red-200 dark:bg-red-800/40"></div>
              <span className="text-xs text-slate-600 dark:text-slate-400">Vacaciones aprobadas / entregadas</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full border border-amber-400 bg-amber-200 dark:bg-amber-800/40"></div>
              <span className="text-xs text-slate-600 dark:text-slate-400">Vacaciones pendientes de aprobación</span>
              {onInfoPendientes && <FontAwesomeIcon icon={faInfoCircle} className="w-3 h-3 text-slate-400 ml-auto" onClick={onInfoPendientes} />}
            </div>
          </div>
          )}

          {errores.length > 0 && (
            <ul className="mb-3 space-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-900/20 dark:text-red-300">
              {errores.map((e) => (
                <li key={e}>· {e}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => {
                onCambiar('', '');
                setModo(null);
              }}
              className="flex-1 rounded-lg h-10 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-300 dark:hover:bg-slate-600 transition-colors"
            >
              Cancelar
            </button>
            <button type="button" onClick={confirmar} className="flex-1 rounded-lg h-10 bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors shadow-lg shadow-blue-600/20">
              Confirmar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
