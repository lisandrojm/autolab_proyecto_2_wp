import React, { useEffect, useMemo, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowUpRightFromSquare, faFileContract, faFileLines, faListUl, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { MemberContractsManagerModal } from "./MemberContractsManagerModal";
import { Modal } from "../ui/Modal";
import { User, Contract, usersAPI, type AltaArcaDelContrato } from "../../api/users";
import { contratoFrameAPI, ContratoFrameItem } from "../../api/contratosFrame";
import { releasesAPI, Release } from "../../api/release";
import { sweetAlert } from "../../utils/sweetAlert";
import { afipAPI } from "../../api/afip";
import { getContratoActivo, ordenarContratosDesc } from "../../utils/contratoVigencia";
import { ContractCard, EmpresaOption, findTemplate, templateHasContent } from "./ContractCard";

// La UI de la tarjeta y sus helpers viven en ContractCard (compartidos con MemberContractsManagerModal).
// Se re-exportan para no romper los imports existentes (ContractsPage, etc.).
export type { EmpresaOption } from "./ContractCard";
export {
  DownloadMenu,
  ContractCard,
  formatMoney,
  formatDate,
  isContractVigente,
  findTemplate,
  templateHasContent,
} from "./ContractCard";

interface EmployeeContractsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  projectId: string;
  contratoFrames: ContratoFrameItem[];
  releases: Release[];
  /** Empresas seteadas en el proyecto (contratoEmpresas / releaseEmpresas). Si hay varias, se elige al descargar. */
  contratoEmpresas?: EmpresaOption[];
  releaseEmpresas?: EmpresaOption[];
  /**
   * Abre el wizard de edición del miembro. Si se pasa `contract` + `contractIndex`, precarga y guarda
   * en ESE contrato (no en el último). `contractIndex` es el índice en el array original del UserProject.
   */
  onEdit: (user: User, contract?: Contract, contractIndex?: number) => void;
  onDelete: (userId: string) => void;
  /** Sube (o reemplaza) el PDF de "Alta ARCA"/"Alta Servicios" de un contrato puntual (por índice original). */
  onUploadAltaDocumento?: (user: User, contractIndex: number, file: File) => Promise<void>;
  /** Sin contratos acá pero con uno en otro proyecto: llevar a ese proyecto con sus contratos abiertos. */
  onIrAlProyectoDelContrato?: (projectId: string, user: User) => void;
}

export const EmployeeContractsModal: React.FC<EmployeeContractsModalProps> = ({ isOpen, onClose, user, projectId, contratoFrames, releases, contratoEmpresas = [], releaseEmpresas = [], onEdit, onDelete, onUploadAltaDocumento, onIrAlProyectoDelContrato }) => {
  const fullName = user ? `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email : "";

  /*
    DE ENTRADA, SÓLO EL CONTRATO QUE RIGE.

    Este modal se abre desde la tabla de Gestionar Equipo, y esa tabla ya no trae el historial de nadie:
    traerlo para las 25 filas de una página eran 354 contratos completos, y era la mayor parte de lo que
    tardaba la pantalla en cargar. Cada fila viene con el contrato que rige, que es el que el modal
    muestra desplegado y el único que se mira casi siempre.

    El resto —el historial— se pide al tocar «Ver historial», para UNA persona, a
    `GET /users/:id/contracts`. Mientras no se pida, no viaja.

    Si el usuario llega con sus contratos adentro (la ficha completa, `GET /users/:id`), se usan esos
    y no se pide nada: el modal sigue sirviendo a quien lo abra con un usuario ya hidratado.
  */
  const [historial, setHistorial] = useState<Contract[] | null>(null);
  /** El alta temprana de ARCA de cada contrato, por índice en el UserProject. `null` = todavía no se pidió. */
  const [altasArca, setAltasArca] = useState<Record<number, AltaArcaDelContrato> | null>(null);
  // «Todos los contratos»: el gestor completo (anular cualquiera, mover recibos, ver anulados), filtrado por este proyecto.
  const [verTodos, setVerTodos] = useState(false);
  const [cargandoHistorial, setCargandoHistorial] = useState(false);
  /** Documentos de alta subidos con el modal abierto: índice en la BD → campos nuevos del contrato. */
  const [altaSubida, setAltaSubida] = useState<Record<number, { altaDocumentoUrl?: string; altaDocumentoNombre?: string }>>({});

  /** Los contratos embebidos en el usuario, si los trajo (índice = posición en el array del UserProject). */
  const contratosEmbebidos = useMemo(() => {
    if (!user) return [] as Contract[];
    const projectMeta = user.metadata?.projects?.find((p) => {
      const pId = p.projectId;
      const idToCheck = typeof pId === "object" ? (pId as any)?._id : pId;
      return String(idToCheck) === String(projectId);
    });
    return (projectMeta?.contracts || []) as Contract[];
  }, [user, projectId]);

  /**
   * Lo que se muestra, con la posición de cada contrato EN EL ARRAY DE LA BASE al lado: editar,
   * descargar y subir el alta van por índice, así que mostrar un contrato suelto no puede perderlo.
   */
  const conIndice = useMemo(() => {
    const conParche = (c: Contract, indiceBD: number) => ({ contrato: altaSubida[indiceBD] ? ({ ...c, ...altaSubida[indiceBD] } as Contract) : c, indiceBD });
    if (historial) return historial.map(conParche);
    if (contratosEmbebidos.length > 0) return contratosEmbebidos.map(conParche);
    const rige = user?.lastContract;
    return rige ? [conParche(rige, typeof user?.lastContractIndex === "number" ? user.lastContractIndex : -1)] : [];
  }, [historial, contratosEmbebidos, user, altaSubida]);


  const verHistorial = async () => {
    if (!user || cargandoHistorial) return;
    setCargandoHistorial(true);
    try {
      const r = await usersAPI.contratosYAltasDelProyecto(user._id, projectId);
      setHistorial(r.contracts);
      setAltasArca(r.altasArca);
    } catch {
      /* Sin los contratos completos queda el de la fila: se ve igual, con los releases sin afinar por el texto custom. */
    } finally {
      setCargandoHistorial(false);
    }
  };

  /** Los contratos en el orden de la base: sobre este orden se elige cuál rige. */
  const contratosEnBD = useMemo(() => conIndice.map((x) => x.contrato), [conIndice]);

  // Del más reciente al más viejo: el último contrato arriba de todo.
  const contracts = useMemo(() => ordenarContratosDesc(contratosEnBD as any[]) as Contract[], [contratosEnBD]);

  /**
   * El contrato resaltado es el que RIGE hoy (el vigente más reciente), no el último cargado:
   * un tiempo indeterminado abierto puede tener detrás un contrato viejo ya vencido.
   *
   * Se elige sobre el orden de la BD y no sobre el de la pantalla: cuando varios contratos comparten
   * la fecha de alta, `getContratoActivo` se queda con el último que recorre, y ese tiene que ser el
   * último cargado (el que la lista muestra primero), no el primero.
   */
  const idxQueRige = useMemo(() => {
    const queRige = getContratoActivo(contratosEnBD as any[]);
    return queRige ? contracts.indexOf(queRige as any) : -1;
  }, [contratosEnBD, contracts]);

  /** Índice del contrato en el array del UserProject, que es el que esperan editar/descargar/subir. */
  const indiceEnBD = (contract: Contract) => conIndice.find((x) => x.contrato === contract)?.indiceBD ?? -1;

  const activeReleases = useMemo(() => releases.filter((r) => r.isActive), [releases]);

  /*
    SÓLO EL ÚLTIMO CONTRATO (pedido del usuario, 15/11/2026): el que rige y nada más; el historial está en
    Contratos. Al abrir se piden los contratos de ESTA persona en el proyecto: la fila de la tabla trae el
    que rige recortado, y para saber qué releases le tocan hacen falta su tipo y sus textos custom.
    Mientras llegan se muestra el de la fila.
  */
  useEffect(() => {
    if (!isOpen) return;
    // El historial es de una persona y un proyecto: si cambia cualquiera de los dos, se pide de nuevo.
    setHistorial(null);
    setAltaSubida({});
    setAltasArca(null);
    if (user && contratosEmbebidos.length === 0) void verHistorial();
    // Con los contratos ya en la mano, igual hace falta saber dónde está el alta de ARCA de cada uno.
    else if (user) void usersAPI.contratosYAltasDelProyecto(user._id, projectId).then((r) => setAltasArca(r.altasArca)).catch(() => setAltasArca({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, user?._id, projectId]);

  const visible = useMemo(() => {
    const idx = idxQueRige >= 0 ? idxQueRige : contracts.length > 0 ? 0 : -1;
    return idx >= 0 ? [{ contract: contracts[idx], idx }] : [];
  }, [contracts, idxQueRige]);

  const handleDownloadContract = async (contract: Contract, empresaId?: string) => {
    const template = findTemplate(contract, contratoFrames);
    if (!templateHasContent(template)) {
      sweetAlert.error("Sin contenido", "La plantilla de este tipo de contrato todavía no tiene contenido redactado.");
      return;
    }
    if (!user) return;
    const originalIndex = indiceEnBD(contract);
    try {
      await contratoFrameAPI.downloadFilled(template as ContratoFrameItem, { userId: user._id, projectId, contractIndex: originalIndex, empresaId });
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo descargar el contrato.");
    }
  };

  const handleDownloadRelease = async (release: Release, contract: Contract, empresaId?: string) => {
    if (!user) return;
    const originalIndex = indiceEnBD(contract);
    try {
      await releasesAPI.downloadFilled(release, { userId: user._id, projectId, contractIndex: originalIndex, empresaId });
    } catch (e: any) {
      sweetAlert.error("Error", e?.response?.data?.error || "No se pudo descargar el release.");
    }
  };

  return (
    <>
    <Modal isOpen={isOpen} onClose={onClose} title={fullName || "Empleado"} subtitle="Contratos en el proyecto" size="lg" zIndex={60}>
      <div className="space-y-4">
        {/* Pestaña Contratos */}
        <div className="flex items-end justify-between border-b border-gray-200 dark:border-gray-700">
          <span className="inline-flex items-center gap-2 px-1 pb-2 text-sm font-semibold text-blue-600 dark:text-blue-400 border-b-2 border-blue-500">
            <FontAwesomeIcon icon={faFileContract} className="h-4 w-4" />
            Último contrato
          </span>
          <span className="inline-flex items-center gap-3 pb-2">
            {cargandoHistorial && <FontAwesomeIcon icon={faSpinner} className="h-3.5 w-3.5 animate-spin text-gray-400" />}
            {user && (
              <button
                type="button"
                onClick={() => setVerTodos(true)}
                title="Ver y gestionar todos los contratos de la persona: anular cualquiera (no sólo el último), mover recibos, ver los anulados"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                <FontAwesomeIcon icon={faListUl} className="h-3.5 w-3.5" />
                Todos los contratos
              </button>
            )}
          </span>
        </div>

        {visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center gap-3 py-10">
            <FontAwesomeIcon icon={faFileLines} className="h-10 w-10 text-gray-300 dark:text-gray-600" />
            <p className="text-sm text-gray-500">Este empleado no tiene contratos en el proyecto.</p>
            {/*
              SU CONTRATO ES DE OTRO PROYECTO (03/12/2026): el coordinador, o alguien sumado al equipo sin copiarle
              el contrato. Se lo lleva a ese proyecto, con la misma ventana abierta ahí.
            */}
            {user?.contratoEnOtroProyecto?.projectId && user.contratoEnOtroProyecto.projectId !== projectId && onIrAlProyectoDelContrato && (
              <button
                type="button"
                onClick={() => onIrAlProyectoDelContrato(String(user.contratoEnOtroProyecto!.projectId), user)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold border border-amber-300/60 dark:border-amber-700/60 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-400 dark:hover:bg-amber-900/40"
              >
                <FontAwesomeIcon icon={faArrowUpRightFromSquare} className="h-3.5 w-3.5" />
                Ver su contrato en {user.contratoEnOtroProyecto.nombre_proyecto || "su proyecto"}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map(({ contract, idx }) => (
              // Se resalta el contrato que RIGE hoy (tiempo indeterminado primero), que es el que
              // muestra la fila de la tabla del equipo — no necesariamente el último cargado.
              <ContractCard
                key={idx}
                contract={contract}
                contratoFrames={contratoFrames}
                activeReleases={activeReleases}
                contratoEmpresas={contratoEmpresas}
                releaseEmpresas={releaseEmpresas}
                isLatest={idx === idxQueRige}
                // El que rige va desplegado; el resto es historial y arranca plegado, para no tener
                // que scrollear cuatro tarjetas enteras hasta llegar al contrato que importa.
                colapsable={idx !== idxQueRige}
                onEdit={user ? () => onEdit(user, contract, indiceEnBD(contract)) : undefined}
                onDelete={user ? () => onDelete(user._id) : undefined}
                // OJO: esto saca a la PERSONA del proyecto, no anula el contrato. Anular un contrato: «Todos los contratos».
                deleteTitle="Sacar a la persona del proyecto (para anular un contrato: «Todos los contratos»)"
                onDownloadContract={(empresaId) => handleDownloadContract(contract, empresaId)}
                onDownloadRelease={(release, empresaId) => handleDownloadRelease(release, contract, empresaId)}
                altaArca={altasArca === null ? "cargando" : altasArca[indiceEnBD(contract)] ?? null}
                // El link de Dropbox vence a las pocas horas: se pide al tocar.
                onVerConstanciaCuit={
                  user
                    ? async () => {
                        try {
                          const url = await afipAPI.constanciaLink({ projectId, userId: user._id, contractIndex: indiceEnBD(contract) });
                          window.open(url, "_blank", "noopener,noreferrer");
                        } catch (e: any) {
                          sweetAlert.error("Error", e?.response?.data?.error || "No se pudo abrir el JSON en Dropbox.");
                        }
                      }
                    : undefined
                }
                /* Se guarda el parche acá también: el modal ya no lee el array del usuario, así que el
                   documento recién subido no volvería solo. */
                onUploadAltaDocumento={
                  user && onUploadAltaDocumento
                    ? async (file) => {
                        const iBD = indiceEnBD(contract);
                        await onUploadAltaDocumento(user, iBD, file);
                        setAltaSubida((prev) => ({ ...prev, [iBD]: { altaDocumentoUrl: URL.createObjectURL(file), altaDocumentoNombre: file.name } }));
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )}

      </div>
    </Modal>
      <MemberContractsManagerModal
        isOpen={verTodos}
        onClose={() => setVerTodos(false)}
        userId={user?._id || null}
        userName={fullName}
        contratoFrames={contratoFrames}
        releases={releases}
        proyectoInicial={projectId}
        zIndex={70}
      />
    </>
  );
};
