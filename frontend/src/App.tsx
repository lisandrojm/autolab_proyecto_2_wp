// apps/web/src/App.tsx
import { useEffect, lazy, Suspense } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { cancelPendingGetRequests } from "./api/axiosConfig";
import { useAuthStore } from "./stores/authStore";
import { useThemeStore } from "./stores/themeStore";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { RegisterClientPage } from "./pages/RegisterClientPage";
import { RegistroPage } from "./pages/RegistroPage";
import { ClientsPage } from "./pages/ClientsPage";

import { RolesPage } from "./pages/RolesPage";
import { PermisosPage } from "./pages/PermisosPage";
import { RolesEmpresaPage } from "./pages/RolesEmpresaPage";
import { AreasPage } from "./pages/AreasPage";
import { ShiftsPage } from "./pages/ShiftsPage";

import { UsersPage } from "./pages/UsersPage";
import { ImportUsersWpPage } from "./pages/ImportUsersWpPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { SedesPage } from "./pages/SedesPage";
import { TenantsPage } from "./pages/TenantsPage";
import { ClientDetailPage } from "./pages/ClientDetailPage";
import { ClientProjectsPage } from "./pages/ClientProjectsPage";
import { ContractsPage } from "./pages/ContractsPage";
import { RenovacionesPage } from "./pages/RenovacionesPage";
import { PresentacionesArcaPage } from "./pages/PresentacionesArcaPage";
import { ValidacionObrasSocialesPage } from "./pages/ValidacionObrasSocialesPage";
import { ArcaAltasAutomaticasConfigPage } from "./pages/ArcaAltasAutomaticasConfigPage";
import { AutomatizacionContratacionPage } from "./pages/AutomatizacionContratacionPage";
import { ArcaDescargaConstanciasConfigPage } from "./pages/ArcaDescargaConstanciasConfigPage";
import { DescargasArcaPage } from "./pages/DescargasArcaPage";
import { BajasAutomaticasArcaPage } from "./pages/BajasAutomaticasArcaPage";
import { RecibosSueldoPage } from "./pages/RecibosSueldoPage";
import { BajasArcaPage } from "./pages/BajasArcaPage";
import { AntiguedadArcaPage } from "./pages/AntiguedadArcaPage";
import { AuditoriaArcaPage } from "./pages/AuditoriaArcaPage";
import { SolicitudesPage } from "./pages/SolicitudesPage";
import { BANDEJAS, RUTA_CONTRATACION, RUTA_CONTRATOS_TODOS, RUTA_VIEJA_CONTRATOS, rutaNuevaDeContratos, type ClaveBandeja } from "./config/bandejasContratacion";
import { RUTA_TODOS_LOS_PEDIDOS } from "./config/flujoFirma";

/**
 * /admin/contracts ya no es una pantalla (11/11/2026): cada paso es una bandeja con su URL. Los links
 * viejos —guardados, del historial, de un mail— caen en la bandeja que les corresponde, con sus
 * parámetros (`projectId`, `buscar`). Ver `rutaNuevaDeContratos`.
 */
const RedirigirContratos: React.FC = () => <Navigate to={rutaNuevaDeContratos(useLocation().search)} replace />;
/** «Contratos» pasó a llamarse «Todos» (12/12/2026): la ruta vieja lleva a la nueva con su query (avisos, favoritos). */
const RedirigirContratosATodos: React.FC = () => <Navigate to={`${RUTA_CONTRATOS_TODOS}${useLocation().search}`} replace />;
import { ContratosSinDiasPage } from "./pages/ContratosSinDiasPage";
import { PlantillasGeneralesPage } from "./pages/PlantillasGeneralesPage";
import { ProjectDetailPage } from "./pages/ProjectDetailPage";
import { ProjectTeamPage } from "./pages/ProjectTeamPage";
import { ProtectedRoute, MOTIVO_SIN_ACCESO } from "./components/ProtectedRoute";
import { rutaInicial, tieneAccesoMobile } from "./config/accesoRutas";
import { MobileNavbar } from "./components/Navbar";
import { MiPerfilPage } from "./pages/MiPerfilPage";
import { ServerStatusCard } from "./components/ServerStatusCard";
import { LoadingSpinner } from "./components/ui/LoadingSpinner";

import { RequestsPage } from "./pages/RequestsPage";
import { RequestsConfigPage } from "./pages/RequestsConfigPage";

import { OrdersPage } from "./pages/OrdersPage";
import { OrderTypesPage } from "./pages/OrderTypesPage";
import { VacationsPage } from "./pages/VacationsPage";
import { FlujoFirmaPage } from "./pages/FlujoFirmaPage";
import { VacationsRulesPage } from "./pages/VacationsRulesPage";
import { MongoDbPage } from "./pages/MongoDbPage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { EscaneoDropboxConfigPage } from "./pages/EscaneoDropboxConfigPage";
import { DropboxSignConfigPage } from "./pages/DropboxSignConfigPage";
import { AfipConfigPage } from "./pages/AfipConfigPage";
import { ArcaObrasSocialesConexionPage } from "./pages/ArcaObrasSocialesConexionPage";
import { PdfTemplatesPage } from "./pages/PdfTemplatesPage";
import { ReleasesPage } from "./pages/ReleasesPage";
import { ReleaseTiposPage } from "./pages/ReleaseTiposPage";
import { HolidaysPage } from "./pages/HolidaysPage";
import { ArcaCategoriasPage } from "./pages/ArcaCategoriasPage";
import { BancosPage } from "./pages/BancosPage";
import { TiposEntidadPage } from "./pages/TiposEntidadPage";
import { CompensatoriosPage } from "./pages/CompensatoriosPage";
import { SECCIONES_COMPENSATORIOS } from "./config/seccionesCompensatorios";
import { ObrasSocialesPage } from "./pages/ObrasSocialesPage";
import { SindicatosPage } from "./pages/SindicatosPage";
import { CalificacionesConfigPage } from "./pages/CalificacionesConfigPage";
import { ValoracionesPage } from "./pages/ValoracionesPage";
import { ModalidadesPage } from "./pages/ModalidadesPage";
import { PaisesResidenciaPage } from "./pages/PaisesResidenciaPage";
import { FormasPagoPage } from "./pages/FormasPagoPage";
import { ArcaSucursalesPage } from "./pages/ArcaSucursalesPage";
import { ArcaComoFuncionaPage } from "./pages/ArcaComoFuncionaPage";
import { GuiaObrasSocialesPage } from "./pages/GuiaObrasSocialesPage";
import { EmparejarAsistentePage } from "./pages/EmparejarAsistentePage";
import { NomenclaturaArchivosPage } from "./pages/NomenclaturaArchivosPage";
import { TerminosCondicionesPage } from "./pages/TerminosCondicionesPage";
import { ArcaActividadesPage } from "./pages/ArcaActividadesPage";
import { ArcaModalidadesContratacionPage } from "./pages/ArcaModalidadesContratacionPage";
import { ArcaTiposServicioPage } from "./pages/ArcaTiposServicioPage";
import { ArcaGruposTipoServicioPage } from "./pages/ArcaGruposTipoServicioPage";
import { FuentesParitariaPage } from "./pages/FuentesParitariaPage";
import { ArcaModalidadesLiquidacionPage } from "./pages/ArcaModalidadesLiquidacionPage";
import { ArcaPuestosDesempenadosPage } from "./pages/ArcaPuestosDesempenadosPage";
import { ArcaSituacionesRevistaPage } from "./pages/ArcaSituacionesRevistaPage";
import { ArcaSituacionesBajaPage } from "./pages/ArcaSituacionesBajaPage";
import { ArcaCatalogoPage } from "./pages/ArcaCatalogoPage";
import { ConveniosPage } from "./pages/ConveniosPage";
import { CentrosCostoPage } from "./pages/CentrosCostoPage";
import { ContratosPage } from "./pages/ContratosPage";
import { EmpresasPage } from "./pages/EmpresasPage";
// Contexto Empresa (la empleadora como eje, igual que Cliente).
import { EmpresaInfoPage } from "./pages/empresa/EmpresaInfoPage";
import { EmpresaObrasSocialesPage, EmpresaConveniosPage, EmpresaDomiciliosPage, EmpresaCategoriasPage, EmpresaGruposTipoServicioPage, EmpresaTiposServicioPage, EmpresaModalidadContratacionPage, EmpresaPuestoDesempenadoPage, EmpresaSituacionRevistaPage } from "./pages/empresa/EmpresaArcaPages";
import { EmpresaContratosPage } from "./pages/empresa/EmpresaContratosPage";
import { EmpresaSedesPage } from "./pages/empresa/EmpresaSedesPage";
import { MembretesPage } from "./pages/MembretesPage";
import { ContratosFramePage } from "./pages/ContratosFramePage";

const AppMobile = lazy(() => import("./apps/mobile/src/App"));

// --- `/` y `/dashboard`: a la primera pantalla que la persona puede abrir ---
// Antes mostraba Usuarios a cualquiera, tuviera o no el permiso. Ahora lo decide la tabla de rutas
// (`config/accesoRutas.ts`); quien no puede abrir nada de la plataforma pero sí la app, va a la app.
const DashboardRouter: React.FC = () => {
  const { user, logout } = useAuthStore();
  const destino = user ? rutaInicial(user) ?? (tieneAccesoMobile(user) ? "/mobile" : null) : null;
  // Sin ninguna pantalla que pueda abrir: afuera, igual que la guarda.
  useEffect(() => {
    if (user && !destino) logout();
  }, [user, destino, logout]);
  if (!user) return null;
  if (destino) return <Navigate to={destino} replace />;
  return <Navigate to="/login" replace state={{ motivo: MOTIVO_SIN_ACCESO }} />;
};

// --- Layout público (sin Navbar) ---
const PublicLayout: React.FC = () => {
  return <Outlet />;
};

// --- Layout principal que incluye el MobileNavbar ---
// Esto se aplica a TODAS las rutas protegidas/autenticadas
const AppLayout: React.FC = () => {
  const { isAuthenticated } = useAuthStore();

  return (
    <>
      {isAuthenticated && <MobileNavbar />}
      <Outlet />
    </>
  );
};

// Al cambiar de ruta, cancela los GET en vuelo de la página anterior para que no se
// apilen consultas pesadas contra el server al navegar rápido. La limpieza corre antes
// de que la nueva página dispare sus propios fetch.
//
// SALVO ADENTRO DE PLANTILLAS DEL MÓVIL (`/mobile/plantillas/...`): esas pantallas comparten los
// catálogos (roles, convenios, categorías, áreas) entre rutas, y cancelarlos al pasar de una a otra los
// dejaba vacíos para siempre —el catálogo no se vuelve a pedir—. Salir de Plantillas cancela como siempre.
const esDePlantillas = (path: string) => path.startsWith("/mobile/plantillas");
const RouteChangeCanceller: React.FC = () => {
  const location = useLocation();
  useEffect(() => {
    const desde = location.pathname;
    // En la limpieza (antes de que la página nueva pida lo suyo); la URL ya es la de destino.
    return () => {
      if (!(esDePlantillas(desde) && esDePlantillas(window.location.pathname))) cancelPendingGetRequests();
    };
  }, [location.pathname]);
  return null;
};

function App() {
  const { isAuthenticated, token, user } = useAuthStore();
  const { theme } = useThemeStore();

  useEffect(() => {
    console.log("=== APP STARTUP ===");
    console.log("🌍 VITE_API_URL:", import.meta.env.VITE_API_URL);
    console.log("🌍 MODE:", import.meta.env.MODE);
    console.log("🌍 DEV:", import.meta.env.DEV);
    console.log("🌍 PROD:", import.meta.env.PROD);
    console.log("==================");
  }, []);

  // Restaurar sesión y validar token
  useEffect(() => {
    // 1. Si tenemos token y user pero no estamos marcados como auténticos,
    // restauramos la sesión optimísticamente para renderizar rápido.
    if (token && user && !isAuthenticated) {
      useAuthStore.setState({ isAuthenticated: true });
    }

    // 2. Siempre verificamos la validez del token en segundo plano si existe.
    // Esto maneja el caso donde el token es inválido/expirado pero sigue en localStorage.
    if (token) {
      const checkTokenValidity = async () => {
        try {
          // Usamos un endpoint ligero para validar el token (ping o similar)
          const response = await fetch(`${import.meta.env.VITE_API_URL}/secure/ping`, {
            headers: {
              Authorization: `Bearer ${token}`,
              "X-Tenant-Id": localStorage.getItem("tenantId") || "demo-tenant",
            },
          });

          if (!response.ok) {
            if (response.status === 401 || response.status === 403) {
              console.warn("Token validation failed (expired/unauthorized) -> Logging out");
              useAuthStore.getState().logout();
            } else {
              console.warn(`Server responded with HTTP ${response.status} during token validation. Keeping session.`);
            }
          } else {
            // Token válido: refrescamos el usuario contra /auth/me. Los permisos se guardaban solo en
            // el login, así que un permiso agregado después no llegaba nunca a una sesión ya abierta.
            useAuthStore.getState().refreshSession();

            // Si faltaba el usuario, intentamos recuperarlo de localStorage o parsearlo.
            // Si ya lo teníamos, todo bien.
            if (!user) {
              const savedUser = localStorage.getItem("user");
              if (savedUser) {
                try {
                  const userData = JSON.parse(savedUser);
                  if (userData && (userData.id || userData._id)) {
                    useAuthStore.setState({ user: userData, isAuthenticated: true });
                  } else {
                    console.warn("User data invalid in storage -> Logging out");
                    useAuthStore.getState().logout();
                  }
                } catch {
                  useAuthStore.getState().logout();
                }
              }
            }
          }
        } catch (error) {
          // Si es un error de conexión, CORS o servidor caído, NO deslogueamos al usuario de forma agresiva.
          console.error("Token validation connection error (CORS / Network issue) -> Keeping session:", error);
        }
      };

      checkTokenValidity();
    }
  }, [token]); // Dependencia simplificada para correr al inicio o cambio de token

  // Sincronizar tema
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    root.classList.remove("light", "dark");
    body.classList.remove("light", "dark");
    root.classList.add(theme);
    body.classList.add(theme);
  }, [theme]);

  return (
    <div className={theme}>
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors duration-300">
        <Router>
          <RouteChangeCanceller />
          <Routes>
            {/* Rutas públicas (SIN Navbar) */}
            <Route element={<PublicLayout />}>
              <Route path="/login" element={<LoginPage />} />

              <Route path="/register" element={<RegisterPage />} />
              <Route path="/register-client" element={<RegisterClientPage />} />
              <Route path="/registro" element={<RegistroPage />} />

              {/* Acá cae el navegador que abre el Asistente. Pública porque el redirect al login se
                  comería el fragmento con el token, y porque emparejar no necesita sesión: solo
                  escribe en el localStorage de este navegador. Ver EmparejarAsistentePage. */}
              <Route path="/asistente/emparejar" element={<EmparejarAsistentePage />} />
            </Route>

            {/* Rutas protegidas (CON MobileNavbar) */}
            <Route element={<AppLayout />}>
              {/* Dashboard */}
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <DashboardRouter />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardRouter />
                  </ProtectedRoute>
                }
              />

              {/* General Routes */}
              <Route
                path="/clients"
                element={
                  <ProtectedRoute>
                    <ClientsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clients/:clientId"
                element={
                  <ProtectedRoute>
                    <ClientDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clients/:clientId/projects"
                element={
                  <ProtectedRoute>
                    <ClientProjectsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/clients/:clientId/users"
                element={
                  <ProtectedRoute>
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId"
                element={
                  <ProtectedRoute>
                    <ProjectDetailPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/projects"
                element={
                  <ProtectedRoute>
                    <ProjectsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/sedes"
                element={
                  <ProtectedRoute>
                    <SedesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/contracts"
                element={
                  <ProtectedRoute>
                    <RedirigirContratos />
                  </ProtectedRoute>
                }
              />
              <Route
                path={RUTA_VIEJA_CONTRATOS}
                element={
                  <ProtectedRoute>
                    <RedirigirContratosATodos />
                  </ProtectedRoute>
                }
              />
              {/* Las bandejas de Contratación (11/11/2026): una página por paso del circuito. Solicitudes tiene la suya. */}
              {BANDEJAS.filter((b) => b.ruta.startsWith(RUTA_CONTRATACION)).map((b) => (
                <Route
                  key={b.clave}
                  path={b.ruta}
                  element={
                    <ProtectedRoute>
                      <ContractsPage bandeja={b.clave as Exclude<ClaveBandeja, "solicitudes">} />
                    </ProtectedRoute>
                  }
                />
              ))}
              <Route
                path="/admin/renovaciones"
                element={
                  <ProtectedRoute>
                    <RenovacionesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/bajas-automaticas-arca"
                element={
                  <ProtectedRoute>
                    <BajasAutomaticasArcaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/descargas-arca"
                element={
                  <ProtectedRoute>
                    <DescargasArcaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/arca-bajas"
                element={
                  <ProtectedRoute>
                    <BajasArcaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/recibos-sueldo"
                element={
                  <ProtectedRoute>
                    <RecibosSueldoPage />
                  </ProtectedRoute>
                }
              />
              {/* Antigüedad y Auditoría ARCA: pestañas de «Contratos» (06/12/2026; antes, de Documentos). */}
              <Route
                path="/admin/antiguedad-arca"
                element={
                  <ProtectedRoute>
                    <AntiguedadArcaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/auditoria-arca"
                element={
                  <ProtectedRoute>
                    <AuditoriaArcaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/presentaciones-arca"
                element={
                  <ProtectedRoute>
                    <PresentacionesArcaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/validacion-obras-sociales"
                element={
                  <ProtectedRoute>
                    <ValidacionObrasSocialesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/plantillas-equipo"
                element={
                  <ProtectedRoute>
                    <PlantillasGeneralesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/contratos-sin-dias"
                element={
                  <ProtectedRoute>
                    <ContratosSinDiasPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/solicitudes"
                element={
                  <ProtectedRoute>
                    <SolicitudesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/projects/:projectId/team"
                element={
                  <ProtectedRoute>
                    <ProjectTeamPage />
                  </ProtectedRoute>
                }
              />

              <Route
                path="/tenants"
                element={
                  <ProtectedRoute>
                    <TenantsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/roles"
                element={
                  <ProtectedRoute>
                    <RolesPage />
                  </ProtectedRoute>
                }
              />
              {/* Qué permisos están activos para toda la plataforma. Sólo SuperAdmin (lo valida la página y el server). */}
              <Route
                path="/permisos"
                element={
                  <ProtectedRoute>
                    <PermisosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/roles-empresa"
                element={
                  <ProtectedRoute>
                    <RolesEmpresaPage />
                  </ProtectedRoute>
                }
              />
              {/* Los rol_frame salieron de ARCA → Categorías y son su propia pantalla, bajo Usuarios.
                  Los redirects viejos apuntaban a la de Categorías: ahora van al ABM. */}
              <Route path="/funciones-frame" element={<Navigate to="/roles-empresa" replace />} />
              <Route path="/admin/roles-frame" element={<Navigate to="/roles-empresa" replace />} />
              {/* Cargos y Niveles se eliminaron de la aplicación. Los redirects quedan para que un
                  favorito o un link viejo caiga en Áreas y no en una pantalla en blanco. */}
              <Route path="/positions" element={<Navigate to="/areas" replace />} />
              <Route path="/levels" element={<Navigate to="/areas" replace />} />
              <Route
                path="/areas"
                element={
                  <ProtectedRoute>
                    <AreasPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/shifts"
                element={
                  <ProtectedRoute>
                    <ShiftsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/users"
                element={
                  <ProtectedRoute>
                    <UsersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/users/import-wp"
                element={
                  <ProtectedRoute>
                    <ImportUsersWpPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/mi-perfil"
                element={
                  <ProtectedRoute>
                    <MiPerfilPage />
                  </ProtectedRoute>
                }
              />

              {/* HR Management Routes */}
              <Route
                path="/requests"
                element={
                  <ProtectedRoute>
                    <RequestsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/requests/config"
                element={
                  <ProtectedRoute>
                    <RequestsConfigPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders"
                element={
                  <ProtectedRoute>
                    <OrdersPage />
                  </ProtectedRoute>
                }
              />
              {/* «Pedidos | Todos» (12/12/2026): la misma pantalla, con todos los pedidos (ver OrdersPage). */}
              <Route
                path={RUTA_TODOS_LOS_PEDIDOS}
                element={
                  <ProtectedRoute>
                    <OrdersPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/order-types"
                element={
                  <ProtectedRoute>
                    <OrderTypesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/vacations"
                element={
                  <ProtectedRoute>
                    <VacationsPage />
                  </ProtectedRoute>
                }
              />
              {/* Cada sección de Admin › Vacaciones (ver config/seccionesVacaciones.ts). «calendar» tiene ruta propia y gana por ser fija. */}
              <Route
                path="/vacations/:seccion"
                element={
                  <ProtectedRoute>
                    <VacationsPage />
                  </ProtectedRoute>
                }
              />
              {/* El flujo de vacaciones y de pedidos (08/12/2026): bandejas 2 a 5, ver config/flujoFirma.ts. */}
              <Route
                path="/vacations/flujo/:paso"
                element={
                  <ProtectedRoute>
                    <FlujoFirmaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/orders/flujo/:paso"
                element={
                  <ProtectedRoute>
                    <FlujoFirmaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/compensatorios/flujo/:paso"
                element={
                  <ProtectedRoute>
                    <FlujoFirmaPage />
                  </ProtectedRoute>
                }
              />
              {/* El «Calendario de Vacaciones» se sacó (14/12/2026, pedido del usuario): el calendario está en cada campaña. */}
              <Route path="/vacations/calendar" element={<Navigate to="/vacations/campania" replace />} />
              <Route
                path="/vacations-rules"
                element={
                  <ProtectedRoute>
                    <VacationsRulesPage />
                  </ProtectedRoute>
                }
              />
              {/* Cada sección de Configuración › Vacaciones (ver config/seccionesReglasVacaciones.ts). */}
              <Route
                path="/vacations-rules/:seccion"
                element={
                  <ProtectedRoute>
                    <VacationsRulesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/ddbb/mongodb"
                element={
                  <ProtectedRoute>
                    <MongoDbPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/documents"
                element={
                  <ProtectedRoute>
                    <DocumentsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/escaneo-dropbox"
                element={
                  <ProtectedRoute>
                    <EscaneoDropboxConfigPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dropbox-sign"
                element={
                  <ProtectedRoute>
                    <DropboxSignConfigPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/afip"
                element={
                  <ProtectedRoute>
                    <AfipConfigPage />
                  </ProtectedRoute>
                }
              />
              {/* La otra conexión de ARCA. Vive aparte porque es otra credencial, otro mecanismo y
                  otro dato: ver el comentario de cabecera de esa página. */}
              <Route
                path="/arca/conexion-obras-sociales"
                element={
                  <ProtectedRoute>
                    <ArcaObrasSocialesConexionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pdfs"
                element={
                  <ProtectedRoute>
                    <PdfTemplatesPage scope="pedidos" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pdfs-vacaciones"
                element={
                  <ProtectedRoute>
                    <PdfTemplatesPage scope="vacaciones" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/pdfs-compensatorios"
                element={
                  <ProtectedRoute>
                    <PdfTemplatesPage scope="compensatorios" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/releases"
                element={
                  <ProtectedRoute>
                    <ReleasesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/releases-tipos"
                element={
                  <ProtectedRoute>
                    <ReleaseTiposPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/holidays"
                element={
                  <ProtectedRoute>
                    <HolidaysPage />
                  </ProtectedRoute>
                }
              />
              {/* Las categorías son un catálogo de ARCA como Sucursales o Tipos de Servicio, y viven
                  con ellos. "categorias-sat" nombraba un caso particular —las 106 del convenio
                  0634/11— como si fuera la regla; se conserva como redirect por los links guardados. */}
              <Route path="/categorias-sat" element={<Navigate to="/arca/categorias" replace />} />
              <Route
                path="/arca/categorias"
                element={
                  <ProtectedRoute>
                    <ArcaCategoriasPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/bancos"
                element={
                  <ProtectedRoute>
                    <BancosPage />
                  </ProtectedRoute>
                }
              />
              {/* Banco de Compensatorios (15/12/2026): una ruta por sección, misma pantalla. */}
              {SECCIONES_COMPENSATORIOS.map((sec) => (
                <Route
                  key={sec.ruta}
                  path={sec.ruta}
                  element={
                    <ProtectedRoute>
                      <CompensatoriosPage />
                    </ProtectedRoute>
                  }
                />
              ))}
              <Route
                path="/tipos-entidad"
                element={
                  <ProtectedRoute>
                    <TiposEntidadPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/obras-sociales"
                element={
                  <ProtectedRoute>
                    <ObrasSocialesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/sindicatos"
                element={
                  <ProtectedRoute>
                    <SindicatosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/calificaciones-config"
                element={
                  <ProtectedRoute>
                    <CalificacionesConfigPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/modalidades"
                element={
                  <ProtectedRoute>
                    <ModalidadesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/valoraciones"
                element={
                  <ProtectedRoute>
                    <ValoracionesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/formas-de-pago"
                element={
                  <ProtectedRoute>
                    <FormasPagoPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/paises-residencia"
                element={
                  <ProtectedRoute>
                    <PaisesResidenciaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/sucursales"
                element={
                  <ProtectedRoute>
                    <ArcaSucursalesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/actividades"
                element={
                  <ProtectedRoute>
                    <ArcaActividadesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/terminos-condiciones"
                element={
                  <ProtectedRoute>
                    <TerminosCondicionesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/nomenclatura-archivos"
                element={
                  <ProtectedRoute>
                    <NomenclaturaArchivosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/guia-obras-sociales"
                element={
                  <ProtectedRoute>
                    <GuiaObrasSocialesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/automatizaciones/generacion-documentos"
                element={
                  <ProtectedRoute>
                    <AutomatizacionContratacionPage clave="generacionDocumentos" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/automatizaciones/validacion-cuit"
                element={
                  <ProtectedRoute>
                    <AutomatizacionContratacionPage clave="validacionCuit" />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/altas-automaticas"
                element={
                  <ProtectedRoute>
                    <ArcaAltasAutomaticasConfigPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/descarga-constancias"
                element={
                  <ProtectedRoute>
                    <ArcaDescargaConstanciasConfigPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/como-funciona"
                element={
                  <ProtectedRoute>
                    <ArcaComoFuncionaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/modalidades-contratacion"
                element={
                  <ProtectedRoute>
                    <ArcaModalidadesContratacionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/tipos-servicio"
                element={
                  <ProtectedRoute>
                    <ArcaTiposServicioPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/fuentes-paritaria"
                element={
                  <ProtectedRoute>
                    <FuentesParitariaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/grupos-tipo-servicio"
                element={
                  <ProtectedRoute>
                    <ArcaGruposTipoServicioPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/modalidades-liquidacion"
                element={
                  <ProtectedRoute>
                    <ArcaModalidadesLiquidacionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/puestos-desempenados"
                element={
                  <ProtectedRoute>
                    <ArcaPuestosDesempenadosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/catalogo"
                element={
                  <ProtectedRoute>
                    <ArcaCatalogoPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/situaciones-revista"
                element={
                  <ProtectedRoute>
                    <ArcaSituacionesRevistaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/arca/situaciones-baja"
                element={
                  <ProtectedRoute>
                    <ArcaSituacionesBajaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/convenios"
                element={
                  <ProtectedRoute>
                    <ConveniosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/centros-costo"
                element={
                  <ProtectedRoute>
                    <CentrosCostoPage />
                  </ProtectedRoute>
                }
              />
              {/* Estados ahora es un tab dentro de Contratos, no una página propia. */}
              <Route path="/estados" element={<Navigate to="/contratos" replace />} />
              <Route
                path="/contratos"
                element={
                  <ProtectedRoute>
                    <ContratosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas"
                element={
                  <ProtectedRoute>
                    <EmpresasPage />
                  </ProtectedRoute>
                }
              />
              {/* Contexto Empresa: la empleadora como eje, igual que Cliente. Adentro vive todo lo que
                  ARCA lleva por CUIT ("Datos del Empleador"), sus contratos y su alta masiva. Los
                  NOMENCLADORES universales quedan en Configuración → ARCA. */}
              <Route
                path="/empresas/:empresaId"
                element={
                  <ProtectedRoute>
                    <EmpresaInfoPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/obras-sociales"
                element={
                  <ProtectedRoute>
                    <EmpresaObrasSocialesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/convenios"
                element={
                  <ProtectedRoute>
                    <EmpresaConveniosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/domicilios"
                element={
                  <ProtectedRoute>
                    <EmpresaDomiciliosPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/categorias"
                element={
                  <ProtectedRoute>
                    <EmpresaCategoriasPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/grupos-tipo-servicio"
                element={
                  <ProtectedRoute>
                    <EmpresaGruposTipoServicioPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/tipos-servicio"
                element={
                  <ProtectedRoute>
                    <EmpresaTiposServicioPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/modalidades-contratacion"
                element={
                  <ProtectedRoute>
                    <EmpresaModalidadContratacionPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/puestos-desempenados"
                element={
                  <ProtectedRoute>
                    <EmpresaPuestoDesempenadoPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/arca/situaciones-revista"
                element={
                  <ProtectedRoute>
                    <EmpresaSituacionRevistaPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/sedes"
                element={
                  <ProtectedRoute>
                    <EmpresaSedesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/empresas/:empresaId/contratos"
                element={
                  <ProtectedRoute>
                    <EmpresaContratosPage />
                  </ProtectedRoute>
                }
              />
              {/* No hay ruta de alta masiva por empresa: es la misma pantalla que
                  Admin GENERAL → Contratos → Gestión de Contratos, que ya filtra por Empresa Contrato. */}
              <Route
                path="/empresas-membretes"
                element={
                  <ProtectedRoute>
                    <MembretesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/contratos-frame"
                element={
                  <ProtectedRoute>
                    <ContratosFramePage />
                  </ProtectedRoute>
                }
              />

              {/* Las pantallas del cliente son `/clients/:clientId/...` (ver más arriba). Acá hubo
                  una `/cliente/:id` que renderizaba un `<Outlet />` sin rutas hijas: resto de un
                  intento anterior de contexto, que no llevaba a ningún lado. */}
            </Route>

            {/* Mobile App Route SIN MobileNavbar (no está dentro de AppLayout) */}
            <Route
              path="/mobile/*"
              element={
                <ProtectedRoute>
                  <Suspense
                    fallback={
                      <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                        <LoadingSpinner message="Cargando aplicación mobile..." />
                      </div>
                    }
                  >
                    <AppMobile />
                  </Suspense>
                </ProtectedRoute>
              }
            />
          </Routes>

          <ServerStatusCard />
        </Router>
      </div>
    </div>
  );
}

export default App;
