import { DIA_DOS_LETRAS } from "@compartido/planVacaciones/fechas";
import { Order } from "../../../../api/management";

export const getUserName = (user: any): string => {
  if (!user) return "Usuario desconocido";
  if (typeof user === "string") return "Usuario desconocido";
  const firstName = user.firstName || "";
  const lastName = user.lastName || "";
  if (firstName || lastName) return `${firstName} ${lastName}`.trim();
  return user.email || "Usuario desconocido";
};

export const getUserRole = (user: any): string => {
  if (!user) return "Usuario";
  if (typeof user === "string") return "Usuario";
  if (user.role) return user.role;
  return "Empleado";
};

export const getUserRoleFrame = (user: any): string => {
  if (!user || typeof user === "string") return "Sin role frame asignado";

  if (user.metadata && user.metadata.projects && user.metadata.projects.length > 0) {
    for (const project of user.metadata.projects) {
      if (project.nombre_rol_frame) return project.nombre_rol_frame;

      if (project.contracts && project.contracts.length > 0) {
        // Find active contract or just take the first one?
        // Let's take the most recent one (assuming order in array or just first)
        for (const contract of project.contracts) {
          if (contract.nombre_rol_frame) {
            return contract.nombre_rol_frame;
          }
        }
      }
    }
  }

  return "Sin role frame asignado";
};

export const getUserAvatar = (user: any): string | null => {
  if (!user || typeof user === "string") return null;
  return user.avatar || user.photoUrl || null;
};

/** «Lu» delante de una fecha (10/12/2026, pedido del usuario: el día de la semana en todas las fechas). */
export const diaDeLaSemana = (d: Date): string => (isNaN(d.getTime()) ? "" : `${DIA_DOS_LETRAS[d.getDay()]} `);

export const formatDateShort = (dateString: string | undefined): string => {
  if (!dateString) return "-";

  // Parse YYYY-MM-DD manually to create Local Date without timezone shift
  // We extract the date part before 'T' to avoid Date(ISOString) UTC behavior
  const datePart = dateString.toString().split("T")[0];
  const [year, month, day] = datePart.split("-").map(Number);

  // If the string is not in YYYY-MM-DD format, fallback to standard Date parsing
  if (!year || !month || !day) {
    const d = new Date(dateString);
    return diaDeLaSemana(d) + d.toLocaleDateString("es-ES", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  const date = new Date(year, month - 1, day);

  return diaDeLaSemana(date) + date.toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export const getCategoryName = (order: Order): string => {
  if (!order.categoryId) return order.category || "Sin categoría";
  if (typeof order.categoryId === "string") return order.category || "Sin categoría";
  const category = order.categoryId as any;
  return category.name || order.category || "Sin categoría";
};

export const getOrderNumber = (orderNumber: string | undefined | null): string => {
  if (!orderNumber) return "";
  return orderNumber;
};

export const getSubcategoriesArray = (order: Order): string[] => {
  if (!order.categoryId || typeof order.categoryId === "string") return [];

  const category = order.categoryId as any;

  if (!order.subcategories || order.subcategories.length === 0 || !category.config?.subtipos) return [];

  const labels = order.subcategories
    .map((subId: string) => {
      const selectedSubtype = category.config.subtipos?.find((st: any) => st.id === subId);
      return selectedSubtype ? selectedSubtype.label : null;
    })
    .filter((label: string | null): label is string => Boolean(label));

  return labels;
};
