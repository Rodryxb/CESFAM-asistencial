import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Layout } from "./components/Layout";
import { ModuleSkeleton, Toast } from "./components/ui";
import { PERMISOS_VISTA, Vista } from "./data/demo";
import { Inicio } from "./pages/Inicio";
import { Login } from "./pages/Login";
import { clearSession, getLoggedUser } from "./services/cesfamApi";
import { CodigoRolRBAC, UsuarioCESFAM } from "./types/cesfam";
import { registrarEventoAuditoriaLocal } from "./utils/auditoriaLocal";

const Administracion = lazy(() =>
  import("./pages/Administracion").then((m) => ({ default: m.Administracion }))
);
const Auditoria = lazy(() =>
  import("./pages/Auditoria").then((m) => ({ default: m.Auditoria }))
);
const CarrosClinicos = lazy(() =>
  import("./pages/CarrosClinicos").then((m) => ({ default: m.CarrosClinicos }))
);
const Dashboard = lazy(() =>
  import("./pages/Dashboard").then((m) => ({ default: m.Dashboard }))
);
const Dispensacion = lazy(() =>
  import("./pages/Dispensacion").then((m) => ({ default: m.Dispensacion }))
);
const InventarioGeneral = lazy(() =>
  import("./pages/InventarioGeneral").then((m) => ({ default: m.InventarioGeneral }))
);
const PanelQF = lazy(() =>
  import("./pages/PanelQF").then((m) => ({ default: m.PanelQF }))
);
const ProductosRecetar = lazy(() =>
  import("./pages/ProductosRecetar").then((m) => ({ default: m.ProductosRecetar }))
);
const ProgramasSalud = lazy(() =>
  import("./pages/ProgramasSalud").then((m) => ({ default: m.ProgramasSalud }))
);
const Registros = lazy(() =>
  import("./pages/Registros").then((m) => ({ default: m.Registros }))
);
const ReporteSolicitudStock = lazy(() =>
  import("./pages/ReporteSolicitudStock").then((m) => ({ default: m.ReporteSolicitudStock }))
);

const ROL_STORAGE_KEY = "cesfam_rol_activo";
const VISTA_STORAGE_KEY = "cesfam_vista_activa";

const TODAS_LAS_VISTAS: Vista[] = [
  "inicio",
  "dashboard",
  "dispensacion",
  "programas",
  "inventario",
  "carros",
  "reportes_stock",
  "productos",
  "registros",
  "auditoria",
  "qf",
  "admin",
];

export const App: React.FC = () => {
  const [usuarioAutenticado, setUsuarioAutenticado] = useState<UsuarioCESFAM | null>(() => {
    return getLoggedUser();
  });

  const [rol, setRolState] = useState<CodigoRolRBAC>(() => {
    try {
      const guardado = localStorage.getItem(ROL_STORAGE_KEY) as CodigoRolRBAC | null;
      if (guardado && ["ADMIN", "QF", "TECNICO", "CLINICO"].includes(guardado)) {
        return guardado;
      }
    } catch {
      // fallback
    }
    const user = getLoggedUser();
    if (user && ["ADMIN", "QF", "TECNICO", "CLINICO"].includes(user.codigo_rol)) {
      return user.codigo_rol as CodigoRolRBAC;
    }
    return "ADMIN";
  });

  const setRol = (nuevoRol: CodigoRolRBAC) => {
    setRolState(nuevoRol);
    try {
      localStorage.setItem(ROL_STORAGE_KEY, nuevoRol);
    } catch {
      // fallback
    }
  };

  const [vista, setVistaState] = useState<Vista>(() => {
    try {
      const guardada = localStorage.getItem(VISTA_STORAGE_KEY) as Vista | null;
      if (guardada && TODAS_LAS_VISTAS.includes(guardada)) {
        return guardada;
      }
    } catch {
      // fallback
    }
    return "inicio";
  });

  const setVista = (nuevaVista: Vista) => {
    setVistaState(nuevaVista);
    try {
      localStorage.setItem(VISTA_STORAGE_KEY, nuevaVista);
    } catch {
      // fallback
    }
  };

  const [toast, setToast] = useState<string | null>(null);
  const [toastHover, setToastHover] = useState<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!toast || toastHover) {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      return;
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [toast, toastHover]);

  useEffect(() => {
    const handleIrVista = (e: Event) => {
      const custom = e as CustomEvent<Vista>;
      if (custom.detail && TODAS_LAS_VISTAS.includes(custom.detail)) {
        setVista(custom.detail);
      }
    };
    window.addEventListener("cesfam_ir_vista", handleIrVista);
    return () => window.removeEventListener("cesfam_ir_vista", handleIrVista);
  }, []);

  useEffect(() => {
    const handleUserUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<UsuarioCESFAM>;
      if (customEvent.detail) {
        setUsuarioAutenticado(customEvent.detail);
      }
    };
    window.addEventListener("cesfam_user_updated", handleUserUpdated);
    return () => window.removeEventListener("cesfam_user_updated", handleUserUpdated);
  }, []);

  // Sincronización en tiempo real entre pestañas del navegador
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === VISTA_STORAGE_KEY && e.newValue && TODAS_LAS_VISTAS.includes(e.newValue as Vista)) {
        setVistaState(e.newValue as Vista);
      }
      if (e.key === ROL_STORAGE_KEY && e.newValue && ["ADMIN", "QF", "TECNICO", "CLINICO"].includes(e.newValue)) {
        setRolState(e.newValue as CodigoRolRBAC);
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  const avisar = (m: string) => {
    setToast(m);
  };

  const handleLoginSuccess = (usr: UsuarioCESFAM) => {
    setUsuarioAutenticado(usr);
    const rolNombre =
      usr.codigo_rol === "ADMIN"
        ? "Coordinador de Laboratorio"
        : usr.codigo_rol === "QF"
        ? "Docente Químico Farmacéutico"
        : usr.codigo_rol === "TECNICO"
        ? "Estudiante / Practicante"
        : "Docente / Alumno Prescriptor";
    const emailUsr = usr.email || `${(usr.username || "usuario").toLowerCase()}@farmacia.u.cl`;
    registrarEventoAuditoriaLocal({
      operacion: "Inicio de Sesión Exitoso",
      registroAfectado: `Sesión RBAC (${rolNombre}) · ${emailUsr} · RUT ${usr.rut}`,
      entidad: "UsuarioCESFAM",
      rolOverride: (["ADMIN", "QF", "TECNICO", "CLINICO"].includes(usr.codigo_rol)
        ? usr.codigo_rol
        : "QF") as CodigoRolRBAC,
      detalle: {
        correo: emailUsr,
        rut: usr.rut,
        nombre_completo: usr.nombre_completo || usr.username,
        rol: usr.codigo_rol,
      },
    });
    if (["ADMIN", "QF", "TECNICO", "CLINICO"].includes(usr.codigo_rol)) {
      const rolLogin = usr.codigo_rol as CodigoRolRBAC;
      setRol(rolLogin);
      setVista("inicio");
    }
  };

  const handleLogout = () => {
    clearSession();
    try {
      localStorage.removeItem(ROL_STORAGE_KEY);
      localStorage.removeItem(VISTA_STORAGE_KEY);
    } catch {
      // ignore
    }
    setUsuarioAutenticado(null);
    avisar("Sesión finalizada correctamente.");
  };

  // Si no está autenticado, mostrar la pantalla institucional de Login vía RUT
  if (!usuarioAutenticado) {
    return (
      <>
        <Login onLoginSuccess={handleLoginSuccess} avisar={avisar} />
        <Toast msg={toast} />
      </>
    );
  }

  const vistaSegura: Vista = PERMISOS_VISTA[rol].includes(vista) ? vista : PERMISOS_VISTA[rol][0];

  return (
    <Layout
      rol={rol}
      setRol={setRol}
      vista={vistaSegura}
      setVista={setVista}
      usuarioAutenticado={usuarioAutenticado}
      onLogout={handleLogout}
    >
      <Suspense fallback={<ModuleSkeleton />}>
        {vistaSegura === "inicio" && (
          <Inicio
            rol={rol}
            setVista={setVista}
            usuarioAutenticado={usuarioAutenticado}
            avisar={avisar}
          />
        )}
        {vistaSegura === "dashboard" && <Dashboard avisar={avisar} setVista={setVista} />}
        {vistaSegura === "dispensacion" && (
          <Dispensacion avisar={avisar} usuarioAutenticado={usuarioAutenticado} rol={rol} />
        )}
        {vistaSegura === "programas" && <ProgramasSalud rol={rol} avisar={avisar} />}
        {vistaSegura === "inventario" && <InventarioGeneral rol={rol} avisar={avisar} />}
        {vistaSegura === "carros" && <CarrosClinicos rol={rol} avisar={avisar} />}
        {vistaSegura === "reportes_stock" && <ReporteSolicitudStock avisar={avisar} />}
        {vistaSegura === "productos" && <ProductosRecetar rol={rol} setRol={setRol} avisar={avisar} />}
        {vistaSegura === "registros" && <Registros avisar={avisar} />}
        {vistaSegura === "auditoria" && <Auditoria avisar={avisar} />}
        {vistaSegura === "qf" && <PanelQF avisar={avisar} />}
        {vistaSegura === "admin" && <Administracion avisar={avisar} />}
      </Suspense>
      <Toast
        msg={toast}
        onClose={() => setToast(null)}
        onHoverChange={setToastHover}
      />
    </Layout>
  );
};

export default App;
