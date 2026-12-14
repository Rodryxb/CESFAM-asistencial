import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Boxes,
  ChevronDown,
  ClipboardList,
  Contrast,
  FileSpreadsheet,
  FlaskConical,
  HeartPulse,
  Home,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  Menu,
  PackagePlus,
  Pill,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  Type,
  X,
} from "lucide-react";
import { CodigoRolRBAC, UsuarioCESFAM } from "../types/cesfam";
import { formatearRut } from "../utils/rutModulo11";
import { AvatarFuncionario } from "./AvatarFuncionario";
import { BuscadorGlobalCesfam } from "./BuscadorGlobalCesfam";
import {
  actualizarConfigInstitucional,
  APP_VERSION_CESFAM,
  PERMISOS_VISTA,
  procesarArchivoLogoImagen,
  programarFiltroNavegacion,
  ROLES,
  stockTotalMed,
  useMedicamentos,
  Vista,
} from "../data/demo";

interface ItemMenu {
  vista: Vista;
  label: string;
  icon: React.ReactNode;
  grupo: "farmacia" | "general";
}

const MENU_ITEMS: ItemMenu[] = [
  {
    vista: "dashboard",
    label: "Reportes y Dashboard",
    icon: <LayoutDashboard size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "dispensacion",
    label: "Simulador de Entrega",
    icon: <Pill size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "programas",
    label: "Casos GES y Crónicos",
    icon: <HeartPulse size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "inventario",
    label: "Inventario del Salón",
    icon: <Boxes size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "carros",
    label: "Carros Clínicos (Práctica)",
    icon: <Truck size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "reportes_stock",
    label: "Reporte y solicitud de stock",
    icon: <FileSpreadsheet size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "productos",
    label: "Productos para Recetar",
    icon: <PackagePlus size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "registros",
    label: "Registros",
    icon: <ClipboardList size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "auditoria",
    label: "Auditoría",
    icon: <ShieldCheck size={20} aria-hidden />,
    grupo: "farmacia",
  },
  {
    vista: "qf",
    label: "Panel Docente Q.F.",
    icon: <FlaskConical size={20} aria-hidden />,
    grupo: "general",
  },
  {
    vista: "admin",
    label: "Coordinación y Salón",
    icon: <Settings size={20} aria-hidden />,
    grupo: "general",
  },
];

const PROFESIONAL_POR_ROL: Record<CodigoRolRBAC, { nombre: string; cargo: string }> = {
  QF: { nombre: "María González", cargo: "Docente Químico Farmacéutico" },
  TECNICO: { nombre: "Camila Torres", cargo: "Estudiante / Practicante" },
  CLINICO: { nombre: "Alejandra Rojas", cargo: "Docente / Alumno Prescriptor" },
  ADMIN: { nombre: "Rodrigo Admin", cargo: "Coordinador de Laboratorio" },
};

const FARMACIA_EXPANDIDO_KEY = "cesfam_sidebar_farmacia_expandido";

interface Props {
  rol: CodigoRolRBAC;
  setRol?: (r: CodigoRolRBAC) => void;
  vista: Vista;
  setVista: (v: Vista) => void;
  usuarioAutenticado?: UsuarioCESFAM | null;
  onLogout?: () => void;
  children: React.ReactNode;
}

export const Layout: React.FC<Props> = ({
  rol,
  setRol,
  vista,
  setVista,
  usuarioAutenticado,
  onLogout,
  children,
}) => {
  const { meds, carros, mermas, cadenaFrio, branding } = useMedicamentos();

  const PREF_CONTRASTE_KEY = "cesfam_pref_alto_contraste";
  const PREF_GRANDE_KEY = "cesfam_pref_letra_grande";

  const [contraste, setContrasteState] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(PREF_CONTRASTE_KEY);
      return v !== null ? JSON.parse(v) : false;
    } catch {
      return false;
    }
  });
  const [grande, setGrandeState] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(PREF_GRANDE_KEY);
      return v !== null ? JSON.parse(v) : false;
    } catch {
      return false;
    }
  });
  const [menuAbierto, setMenuAbierto] = useState(false);

  const setContraste = (valor: boolean) => {
    setContrasteState(valor);
    try {
      localStorage.setItem(PREF_CONTRASTE_KEY, JSON.stringify(valor));
    } catch {
      // ignore
    }
  };

  const setGrande = (valor: boolean) => {
    setGrandeState(valor);
    try {
      localStorage.setItem(PREF_GRANDE_KEY, JSON.stringify(valor));
    } catch {
      // ignore
    }
  };

  // Persistencia de estado abierto/cerrado de Farmacia en LocalStorage
  const [farmaciaExpandido, setFarmaciaExpandido] = useState<boolean>(() => {
    try {
      const guardado = localStorage.getItem(FARMACIA_EXPANDIDO_KEY);
      if (guardado !== null) {
        return JSON.parse(guardado);
      }
    } catch {
      // fallback
    }
    return true;
  });

  const alternarFarmacia = () => {
    setFarmaciaExpandido((prev) => {
      const nuevo = !prev;
      try {
        localStorage.setItem(FARMACIA_EXPANDIDO_KEY, JSON.stringify(nuevo));
      } catch {
        // fallback
      }
      return nuevo;
    });
  };

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === FARMACIA_EXPANDIDO_KEY && e.newValue !== null) {
        try {
          setFarmaciaExpandido(JSON.parse(e.newValue));
        } catch {}
      }
      if (e.key === PREF_CONTRASTE_KEY && e.newValue !== null) {
        try {
          setContrasteState(JSON.parse(e.newValue));
        } catch {}
      }
      if (e.key === PREF_GRANDE_KEY && e.newValue !== null) {
        try {
          setGrandeState(JSON.parse(e.newValue));
        } catch {}
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const permitidas = PERMISOS_VISTA[rol];

  useEffect(() => {
    document.documentElement.classList.toggle("alto-contraste", contraste);
  }, [contraste]);

  useEffect(() => {
    document.documentElement.classList.toggle("fuente-grande", grande);
  }, [grande]);

  const [campanaAbierta, setCampanaAbierta] = useState(false);
  const [modalVersionAbierto, setModalVersionAbierto] = useState(false);
  const [filtroAlerta, setFiltroAlerta] = useState<"TODAS" | "STOCK" | "FEFO" | "CARROS" | "QF">("TODAS");
  const campanaRef = useRef<HTMLDivElement | null>(null);
  const sidebarLogoInputRef = useRef<HTMLInputElement | null>(null);

  const manejarCambioLogoDirectoSidebar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await procesarArchivoLogoImagen(file);
      actualizarConfigInstitucional({ logoUrl: dataUrl });
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!campanaAbierta) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (campanaRef.current && !campanaRef.current.contains(e.target as Node)) {
        setCampanaAbierta(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [campanaAbierta]);

  // 1. Medicamentos en Stock Crítico
  const medsCriticos = useMemo(() => {
    return meds.filter(
      (m) =>
        stockTotalMed(m) <= m.stock_critico_alerta ||
        m.lotes.every((l) => l.dias_para_vencer <= 0)
    );
  }, [meds]);

  // 2. Lotes por vencer en <= 30 días o vencidos con stock (FEFO)
  const lotesVencenMes = useMemo(() => {
    return meds.flatMap((m) =>
      m.lotes
        .filter((l) => l.stock_total > 0 && l.dias_para_vencer <= 30)
        .map((l) => ({
          id: l.id,
          medicamento: m.nombre_generico,
          lote: l.numero_lote,
          dias: l.dias_para_vencer,
        }))
    );
  }, [meds]);

  // 3. Brechas en Carros Clínicos (faltantes + lotes vencidos o próximos a vencer <= 60 días)
  const brechasCarros = useMemo(() => {
    const faltantes = carros.flatMap((c) =>
      c.items
        .filter((it) => it.actual < it.requerido)
        .map((it) => ({
          carro: c.tipo,
          nombre: it.nombre,
          etiqueta: `Faltan ${it.requerido - it.actual} u.`,
          esVencimiento: false,
        }))
    );

    const vencimientosCarro: {
      carro: string;
      nombre: string;
      etiqueta: string;
      esVencimiento: boolean;
    }[] = [];
    try {
      const raw = localStorage.getItem("cesfam_carros_clinicos_v2");
      if (raw) {
        const parsed = JSON.parse(raw) as Array<{
          nombre?: string;
          dotacion?: Array<{ nombre: string; numero_lote?: string; dias_para_vencer: number }>;
        }>;
        parsed.forEach((c) => {
          (c.dotacion || []).forEach((it) => {
            if (typeof it.dias_para_vencer === "number" && it.dias_para_vencer <= 60) {
              vencimientosCarro.push({
                carro: c.nombre || "Carro Clínico",
                nombre: `${it.nombre}${it.numero_lote ? ` (${it.numero_lote})` : ""}`,
                etiqueta: it.dias_para_vencer <= 0 ? "Vencido" : `Vence ${it.dias_para_vencer}d`,
                esVencimiento: true,
              });
            }
          });
        });
      }
    } catch {
      // ignore
    }

    return [...vencimientosCarro, ...faltantes];
  }, [carros]);

  // 4. Alertas Sanitarias QF (Excursión Cadena de Frío + Mermas en Cuarentena)
  const alertasSanitariasQF = useMemo(() => {
    if (!permitidas.includes("qf")) return [];
    const exc = cadenaFrio
      .filter((f) => f.estado === "ALERTA_EXCURSION")
      .map((f) => `Frío ${f.temperaturaC}°C · ${f.refrigerador.split("-")[0].trim()}`);
    const cua = mermas
      .filter((m) => m.estado === "EN_CUARENTENA")
      .map((m) => `Cuarentena: ${m.medicamentoNombre} (${m.cantidad} u.)`);
    return [...exc, ...cua];
  }, [permitidas, cadenaFrio, mermas]);

  const totalNotificaciones =
    (permitidas.includes("inventario") ? medsCriticos.length : 0) +
    (permitidas.includes("dashboard") ? lotesVencenMes.length : 0) +
    (permitidas.includes("carros") ? brechasCarros.length : 0) +
    alertasSanitariasQF.length;

  const itemsFarmacia = MENU_ITEMS.filter(
    (m) => m.grupo === "farmacia" && permitidas.includes(m.vista)
  );
  const itemsGeneral = MENU_ITEMS.filter(
    (m) => m.grupo === "general" && permitidas.includes(m.vista)
  );

  const profActual = PROFESIONAL_POR_ROL[rol];

  return (
    <div className="flex min-h-screen flex-col bg-[#F7EDEE] md:flex-row">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3"
      >
        Saltar al contenido
      </a>

      {/* Fondo móvil oscuro al abrir menú */}
      {menuAbierto && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs md:hidden"
          onClick={() => setMenuAbierto(false)}
          aria-hidden="true"
        />
      )}

      {/* ================= SIDEBAR IZQUIERDO INSTITUCIONAL CESFAM ================= */}
      <aside
        aria-label="Menú lateral institucional"
        className={`${
          menuAbierto ? "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw]" : "hidden"
        } flex-col justify-between bg-[#1A0B0E] text-white shadow-xl print:hidden md:flex md:h-screen md:sticky md:top-0 md:shrink-0 md:w-64 md:min-w-64 md:max-w-64 lg:w-72 lg:min-w-72 lg:max-w-72 select-none`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Bloque Superior: Logo Personalizable (Clic directo para subir imagen) + Identidad CESFAM */}
          <div className="shrink-0 border-b border-white/10 p-5">
            <div className="flex items-center gap-3.5">
              <input
                ref={sidebarLogoInputRef}
                type="file"
                accept="image/*,.svg,.png,.jpg,.jpeg,.webp"
                onChange={manejarCambioLogoDirectoSidebar}
                className="hidden"
                aria-label="Subir imagen de logo institucional"
              />
              <button
                type="button"
                onClick={() => sidebarLogoInputRef.current?.click()}
                title="Haga clic para cambiar la imagen del logo institucional"
                className="group relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 cursor-pointer"
              >
                {branding.logoUrl ? (
                  <img
                    src={branding.logoUrl}
                    alt={branding.sigla}
                    className="h-14 w-14 rounded-xl border border-white/25 bg-white object-contain p-1 shadow-md transition group-hover:opacity-85"
                  />
                ) : (
                  <div className="flex h-14 w-14 flex-col items-center justify-center rounded-xl border border-dashed border-red-300/60 bg-gradient-to-br from-[#C4121A] to-[#7A0B10] text-center shadow-inner transition group-hover:border-white">
                    <ImagePlus size={20} className="text-red-200 group-hover:text-white" aria-hidden />
                    <span className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-red-100">
                      Logo
                    </span>
                  </div>
                )}
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-xl bg-black/65 text-[9px] font-black uppercase tracking-wide text-white opacity-0 transition group-hover:opacity-100">
                  Cambiar
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <p className="truncate text-2xl font-black tracking-wide text-white">
                  {branding.sigla}
                </p>
                <p className="truncate text-sm font-semibold text-slate-200">
                  {branding.nombreCentro}
                </p>
                <p className="truncate text-xs font-medium text-slate-300">
                  {branding.servicioSalud}
                </p>
              </div>
            </div>

            {rol === "ADMIN" && (
              <button
                type="button"
                onClick={() => {
                  try {
                    sessionStorage.setItem("cesfam_admin_tab_inicial", "identidad");
                  } catch {
                    // ignore
                  }
                  window.dispatchEvent(new CustomEvent("cesfam_abrir_tab_identidad"));
                  setVista("admin");
                  setMenuAbierto(false);
                }}
                className="mt-3.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2 text-sm font-bold text-red-200 transition hover:bg-red-500/20 shadow-xs cursor-pointer"
              >
                <ImagePlus size={16} aria-hidden />
                Personalizar Logo y Nombre (Admin)
              </button>
            )}
          </div>

          {/* Navegación Principal estilo clínico desplegable */}
          <nav aria-label="Menú principal" className="flex-1 overflow-y-auto p-3.5 space-y-4">
            {/* Botón superior: Inicio (arriba de Farmacia) */}
            {permitidas.includes("inicio") && (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setVista("inicio");
                    setMenuAbierto(false);
                  }}
                  aria-current={vista === "inicio" ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-4 py-3.5 text-left text-base font-black transition cursor-pointer ${
                    vista === "inicio"
                      ? "bg-[#C4121A] text-white shadow-sm ring-1 ring-white/20"
                      : "bg-white/5 text-slate-100 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Home size={20} className={vista === "inicio" ? "text-white" : "text-slate-200"} aria-hidden />
                  <span>Inicio</span>
                </button>
              </div>
            )}

            {/* Grupo Desplegable: Farmacia */}
            {itemsFarmacia.length > 0 && (
              <div>
                <button
                  type="button"
                  onClick={alternarFarmacia}
                  aria-expanded={farmaciaExpandido}
                  className="flex w-full items-center justify-between rounded-xl bg-[#C4121A] px-4 py-3.5 text-left text-base font-black text-white shadow-sm transition hover:bg-[#D91821] cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Pill size={20} aria-hidden />
                    <span>Farmacia</span>
                  </span>
                  <ChevronDown
                    size={18}
                    className={`transition-transform duration-200 ${farmaciaExpandido ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </button>

                {farmaciaExpandido && (
                  <ul className="mt-1.5 space-y-1">
                    {itemsFarmacia.map((m) => {
                      const activo = vista === m.vista;
                      return (
                        <li key={m.vista}>
                          <button
                            type="button"
                            onClick={() => {
                              setVista(m.vista);
                              setMenuAbierto(false);
                            }}
                            aria-current={activo ? "page" : undefined}
                            className={`flex w-full items-center gap-3 rounded-r-xl py-3 pl-4 pr-3 text-left text-base font-bold transition cursor-pointer ${
                              activo
                                ? "border-l-4 border-[#FF4D56] bg-[#3B1115] text-white"
                                : "border-l-4 border-transparent text-slate-200 hover:bg-white/10 hover:text-white"
                            }`}
                          >
                            <span className={activo ? "text-[#FF4D56]" : "text-slate-300"}>
                              {m.icon}
                            </span>
                            <span>{m.label}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* Módulos Generales (Reportes, Panel QF, Configuración/Admin) */}
            <ul className="space-y-1.5 border-t border-white/10 pt-3">
              {itemsGeneral.map((m) => {
                const activo = vista === m.vista;
                return (
                  <li key={m.vista}>
                    <button
                      type="button"
                      onClick={() => {
                        setVista(m.vista);
                        setMenuAbierto(false);
                      }}
                      aria-current={activo ? "page" : undefined}
                      className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-base font-bold transition cursor-pointer ${
                        activo
                          ? "bg-[#C4121A] font-black text-white shadow-sm"
                          : "text-slate-200 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <span className={activo ? "text-white" : "text-slate-300"}>{m.icon}</span>
                      <span>{m.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>

        {/* Pie del Sidebar: Certificación Normativa ISP + Versión */}
        <div className="shrink-0 space-y-2.5 p-4 border-t border-white/10">
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#2B0E12] px-3.5 py-3">
            <ShieldCheck size={26} className="shrink-0 text-emerald-400" aria-hidden />
            <div>
              <p className="text-sm font-black text-emerald-400">Sistema Seguro</p>
              <p className="text-xs font-semibold text-slate-200">Cumple con normativa ISP</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setModalVersionAbierto(true)}
            title="Ver mejoras incluidas en la Versión 2.1.0"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#2B0E12]/80 px-3 py-2.5 text-center text-xs font-bold text-slate-200 transition hover:border-emerald-400/50 hover:bg-[#381218] hover:text-white cursor-pointer"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
            <span>Versión {APP_VERSION_CESFAM} · Farmacia Universitaria</span>
          </button>
        </div>
      </aside>

      {/* ================= COLUMNA DERECHA: TOPBAR + HOJA CLÍNICA + FOOTER ================= */}
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div>
          {/* Topbar Superior Clara con Accesibilidad, Buscador Amplio, Alertas y Perfil */}
          <header className="border-b border-slate-300/80 bg-[#EFE2E4] px-4 py-2.5 print:hidden lg:px-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Izquierda: Botón móvil + Controles de Accesibilidad + Barra de Búsqueda Amplia */}
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  className="rounded-lg bg-[#1A0B0E] p-2 text-white md:hidden"
                  aria-label={menuAbierto ? "Cerrar menú" : "Abrir menú"}
                  onClick={() => setMenuAbierto(!menuAbierto)}
                >
                  {menuAbierto ? <X size={20} /> : <Menu size={20} />}
                </button>

                <button
                  type="button"
                  aria-pressed={contraste}
                  onClick={() => setContraste(!contraste)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-bold transition shadow-xs cursor-pointer ${
                    contraste
                      ? "border-black bg-yellow-300 text-black"
                      : "border-slate-300 bg-white/95 text-[#1C0D0F] hover:bg-white"
                  }`}
                >
                  <Contrast size={17} aria-hidden />
                  <span>Alto Contraste: {contraste ? "SÍ" : "NO"}</span>
                </button>

                <div
                  role="group"
                  aria-label="Tamaño de letra"
                  className="inline-flex items-center rounded-xl border border-slate-300 bg-white/95 p-1 text-sm shadow-xs"
                >
                  <span className="flex items-center gap-1.5 px-2.5 font-bold text-slate-700">
                    <Type size={16} aria-hidden />
                    Letra:
                  </span>
                  {(["Normal", "Grande"] as const).map((t) => {
                    const act = grande === (t === "Grande");
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={act}
                        onClick={() => setGrande(t === "Grande")}
                        className={`rounded-lg px-3 py-1 text-sm font-black transition cursor-pointer ${
                          act
                            ? "bg-[#C4121A] text-white shadow-xs"
                            : "text-slate-700 hover:bg-slate-200/70"
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>

                {/* Barra de Búsqueda Global Amplia */}
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent("cesfam_abrir_buscador_global"))}
                  title="Buscador rápido global (Ctrl+K)"
                  className="inline-flex min-w-[220px] max-w-xl flex-1 items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-500 shadow-xs transition hover:border-[#C4121A]/60 hover:text-[#1C0D0F] cursor-pointer"
                >
                  <span className="flex min-w-0 items-center gap-2.5 truncate">
                    <Search size={17} className="shrink-0 text-[#C4121A]" aria-hidden />
                    <span className="truncate font-semibold">
                      Buscar fármaco, RUT, lote o módulo...
                    </span>
                  </span>
                  <kbd className="shrink-0 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-700">
                    Ctrl+K
                  </kbd>
                </button>
              </div>

              {/* Derecha: Centro de Notificaciones Clínicas + Perfil RBAC + Cerrar Sesión Rojo */}
              <div className="flex items-center gap-3.5">
                <div ref={campanaRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setCampanaAbierta(!campanaAbierta)}
                    title={
                      totalNotificaciones > 0
                        ? `${totalNotificaciones} alerta(s) clínicas activas`
                        : "Centro de notificaciones sin alertas críticas"
                    }
                    aria-label={`Centro de notificaciones (${totalNotificaciones} alertas)`}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-bold shadow-xs transition cursor-pointer ${
                      campanaAbierta
                        ? "border-[#C4121A] bg-white text-[#C4121A]"
                        : "border-slate-300 bg-white/95 text-[#1C0D0F] hover:border-[#C4121A]/40 hover:bg-white"
                    }`}
                  >
                    <Bell size={18} className="text-[#C4121A]" aria-hidden />
                    {totalNotificaciones > 0 ? (
                      <span className="rounded-full bg-[#C4121A] px-2 py-0.5 text-xs font-black text-white">
                        {totalNotificaciones}
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-emerald-700">0</span>
                    )}
                  </button>

                  {campanaAbierta && (
                    <div className="panel-notificaciones-popover absolute right-0 top-12 z-50 w-[350px] sm:w-[420px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ring-1 ring-black/5">
                      {/* Cabecera institucional oscura */}
                      <div className="flex items-center justify-between gap-3 bg-[#1A0B0E] px-4 py-3.5 text-white">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#C4121A] text-white shadow-xs">
                            <Bell size={16} aria-hidden />
                          </span>
                          <div>
                            <p className="text-sm font-black leading-tight text-white">
                              Centro de Alertas Clínicas
                            </p>
                            <p className="text-[11px] font-medium text-slate-300">
                              {totalNotificaciones > 0
                                ? `${totalNotificaciones} avisos activos para su rol`
                                : "Todo en orden para su perfil"}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setCampanaAbierta(false)}
                          aria-label="Cerrar panel de alertas"
                          className="rounded-lg bg-white/10 p-1.5 text-slate-200 transition hover:bg-white/20 hover:text-white cursor-pointer"
                        >
                          <X size={16} aria-hidden />
                        </button>
                      </div>

                      {totalNotificaciones === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-1.5 px-5 py-8 text-center">
                          <ShieldCheck size={28} className="text-emerald-600" aria-hidden />
                          <p className="text-sm font-black text-slate-800">
                            Sin alertas críticas pendientes
                          </p>
                          <p className="text-xs text-slate-500">
                            El stock crítico, vencimientos FEFO y carros se encuentran operativos.
                          </p>
                        </div>
                      ) : (
                        <>
                          {/* Pestañas rápidas de filtro por categoría */}
                          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-3.5 py-2">
                            {(
                              [
                                { id: "TODAS", label: `Todas (${totalNotificaciones})`, visible: true },
                                {
                                  id: "STOCK",
                                  label: `Stock (${medsCriticos.length})`,
                                  visible: permitidas.includes("inventario") && medsCriticos.length > 0,
                                },
                                {
                                  id: "FEFO",
                                  label: `FEFO (${lotesVencenMes.length})`,
                                  visible: permitidas.includes("dashboard") && lotesVencenMes.length > 0,
                                },
                                {
                                  id: "CARROS",
                                  label: `Carros (${brechasCarros.length})`,
                                  visible: permitidas.includes("carros") && brechasCarros.length > 0,
                                },
                                {
                                  id: "QF",
                                  label: `Q.F. (${alertasSanitariasQF.length})`,
                                  visible: alertasSanitariasQF.length > 0,
                                },
                              ] as const
                            )
                              .filter((tab) => tab.visible)
                              .map((tab) => {
                                const activo = filtroAlerta === tab.id;
                                return (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setFiltroAlerta(tab.id)}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition cursor-pointer ${
                                      activo
                                        ? "bg-[#C4121A] text-white shadow-2xs"
                                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                                    }`}
                                  >
                                    {tab.label}
                                  </button>
                                );
                              })}
                          </div>

                          {/* Cuerpo espaciado y limpio de tarjetas */}
                          <div className="max-h-[340px] space-y-3.5 overflow-y-auto p-3.5 text-xs">
                            {(filtroAlerta === "TODAS" || filtroAlerta === "STOCK") &&
                              permitidas.includes("inventario") &&
                              medsCriticos.length > 0 && (
                                <div className="space-y-1.5">
                                  <p className="px-0.5 text-[11px] font-black uppercase tracking-wider text-slate-500">
                                    Stock Crítico ({medsCriticos.length})
                                  </p>
                                  {medsCriticos.slice(0, 5).map((m) => (
                                    <button
                                      key={m.id}
                                      type="button"
                                      onClick={() => {
                                        programarFiltroNavegacion({
                                          vistaDestino: "inventario",
                                          query: m.nombre_generico,
                                          soloCriticos: true,
                                          timestamp: Date.now(),
                                        });
                                        setCampanaAbierta(false);
                                        setVista("inventario");
                                      }}
                                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-orange-400 hover:bg-orange-50/40 cursor-pointer"
                                    >
                                      <div className="flex min-w-0 items-center gap-2.5">
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-100 text-orange-700">
                                          <Boxes size={15} aria-hidden />
                                        </span>
                                        <div className="min-w-0">
                                          <p className="truncate font-extrabold text-slate-900">
                                            {m.nombre_generico} {m.concentracion}
                                          </p>
                                          <p className="text-[11px] text-slate-500">
                                            Umbral mínimo: {m.stock_critico_alerta} u.
                                          </p>
                                        </div>
                                      </div>
                                      <span className="shrink-0 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 font-mono text-[11px] font-black text-orange-800">
                                        {stockTotalMed(m)} u.
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}

                            {(filtroAlerta === "TODAS" || filtroAlerta === "FEFO") &&
                              permitidas.includes("dashboard") &&
                              lotesVencenMes.length > 0 && (
                                <div className="space-y-1.5">
                                  <p className="px-0.5 text-[11px] font-black uppercase tracking-wider text-slate-500">
                                    Vencen ≤ 30 días / Vencidos ({lotesVencenMes.length})
                                  </p>
                                  {lotesVencenMes.slice(0, 5).map((l) => (
                                    <button
                                      key={l.id}
                                      type="button"
                                      onClick={() => {
                                        programarFiltroNavegacion({
                                          vistaDestino: "inventario",
                                          query: l.lote,
                                          timestamp: Date.now(),
                                        });
                                        setCampanaAbierta(false);
                                        setVista("inventario");
                                      }}
                                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-red-300 hover:bg-red-50/40 cursor-pointer"
                                    >
                                      <div className="flex min-w-0 items-center gap-2.5">
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-100 text-[#C4121A]">
                                          <AlertTriangle size={15} aria-hidden />
                                        </span>
                                        <div className="min-w-0">
                                          <p className="truncate font-extrabold text-slate-900">
                                            {l.medicamento}
                                          </p>
                                          <p className="font-mono text-[11px] text-slate-500">
                                            Lote {l.lote}
                                          </p>
                                        </div>
                                      </div>
                                      <span className="shrink-0 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-black text-[#C4121A]">
                                        {l.dias <= 0 ? "Vencido" : `${l.dias} días`}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}

                            {(filtroAlerta === "TODAS" || filtroAlerta === "CARROS") &&
                              permitidas.includes("carros") &&
                              brechasCarros.length > 0 && (
                                <div className="space-y-1.5">
                                  <p className="px-0.5 text-[11px] font-black uppercase tracking-wider text-slate-500">
                                    Alertas en Carros Clínicos ({brechasCarros.length})
                                  </p>
                                  {brechasCarros.slice(0, 6).map((b, i) => (
                                    <button
                                      key={i}
                                      type="button"
                                      onClick={() => {
                                        setCampanaAbierta(false);
                                        setVista("carros");
                                      }}
                                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-amber-300 hover:bg-amber-50/40 cursor-pointer"
                                    >
                                      <div className="flex min-w-0 items-center gap-2.5">
                                        <span
                                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                            b.esVencimiento
                                              ? "bg-red-100 text-red-700"
                                              : "bg-amber-100 text-amber-800"
                                          }`}
                                        >
                                          <Truck size={15} aria-hidden />
                                        </span>
                                        <div className="min-w-0">
                                          <p className="truncate font-extrabold text-slate-900">
                                            {b.nombre}
                                          </p>
                                          <p className="truncate text-[11px] text-slate-500">
                                            {b.carro}
                                          </p>
                                        </div>
                                      </div>
                                      <span
                                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-black ${
                                          b.esVencimiento
                                            ? "border-red-200 bg-red-50 text-[#C4121A]"
                                            : "border-amber-200 bg-amber-50 text-amber-800"
                                        }`}
                                      >
                                        {b.etiqueta}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}

                            {(filtroAlerta === "TODAS" || filtroAlerta === "QF") &&
                              alertasSanitariasQF.length > 0 && (
                                <div className="space-y-1.5">
                                  <p className="px-0.5 text-[11px] font-black uppercase tracking-wider text-slate-500">
                                    Control Sanitario Q.F. ({alertasSanitariasQF.length})
                                  </p>
                                  {alertasSanitariasQF.slice(0, 4).map((txt, i) => (
                                    <button
                                      key={i}
                                      type="button"
                                      onClick={() => {
                                        setCampanaAbierta(false);
                                        setVista("qf");
                                      }}
                                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-violet-300 hover:bg-violet-50/40 cursor-pointer"
                                    >
                                      <div className="flex min-w-0 items-center gap-2.5">
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
                                          <FlaskConical size={15} aria-hidden />
                                        </span>
                                        <p className="truncate font-bold text-slate-900">{txt}</p>
                                      </div>
                                      <span className="shrink-0 rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-extrabold text-violet-700">
                                        Revisar →
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              )}
                          </div>

                          {/* Pie rápido del popover */}
                          {permitidas.includes("dashboard") && (
                            <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setCampanaAbierta(false);
                                  setVista("dashboard");
                                }}
                                className="text-xs font-extrabold text-[#C4121A] hover:underline cursor-pointer"
                              >
                                Ver resumen completo en Dashboard →
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="h-6 w-px bg-slate-300" aria-hidden />

                {/* Perfil de Usuario + Selector interactivo de Rol RBAC */}
                <div className="flex items-center gap-2.5">
                  <AvatarFuncionario
                    fotoUrl={usuarioAutenticado?.foto_perfil}
                    nombre={usuarioAutenticado?.nombre_completo || profActual.nombre}
                    rol={rol}
                    size="sm"
                  />
                  <div className="leading-tight">
                    <p className="text-sm sm:text-base font-black text-[#1C0D0F]">
                      {usuarioAutenticado?.nombre_completo || profActual.nombre}
                    </p>
                    <div className="flex items-center gap-1.5 text-xs">
                      {usuarioAutenticado?.rut && (
                        <span className="font-mono font-bold text-slate-600">
                          {formatearRut(usuarioAutenticado.rut)}
                        </span>
                      )}
                      <span className="text-slate-300">·</span>
                      {setRol && usuarioAutenticado?.codigo_rol === "ADMIN" ? (
                        <select
                          value={rol}
                          onChange={(e) => setRol(e.target.value as CodigoRolRBAC)}
                          className="bg-transparent font-bold text-[#C4121A] hover:underline cursor-pointer focus:outline-none text-xs"
                          title="Modo Supervisión Administrador: simular vista por perfil RBAC"
                        >
                          <option value="ADMIN">Admin</option>
                          <option value="QF">Químico Farmacéutico</option>
                          <option value="TECNICO">Técnico en Farmacia</option>
                          <option value="CLINICO">Personal Clínico</option>
                        </select>
                      ) : (
                        <span
                          className="font-bold text-[#C4121A]"
                          title={`Rol institucional autenticado por JWT: ${ROLES.find((r) => r.codigo === rol)?.nombre || rol}`}
                        >
                          {ROLES.find((r) => r.codigo === rol)?.nombre || rol}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="h-6 w-px bg-slate-300" aria-hidden />

                {/* Botón Cerrar Sesión: Rojo Institucional con Letras Blancas */}
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="btn-cerrar-sesion inline-flex items-center gap-2 rounded-xl border border-[#9E0E15] bg-[#C4121A] px-4 py-2 text-sm font-black text-white shadow-sm transition hover:bg-[#9E0E15] cursor-pointer"
                    title="Cerrar sesión institucional y volver al login"
                  >
                    <LogOut size={16} className="text-white" aria-hidden />
                    <span className="hidden sm:inline text-white">Cerrar Sesión</span>
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Contenedor Principal tipo Hoja Clínica Blanca */}
          <main id="contenido" className="p-3 sm:p-5 lg:p-6 print:m-0 print:p-0">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-6 lg:p-7 print:m-0 print:border-none print:p-0 print:shadow-none">
              {children}
            </div>
          </main>
        </div>

        {/* Footer Institucional Inferior */}
        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-6 py-3.5 text-sm text-slate-700 print:hidden">
          <div className="flex items-center gap-2">
            <strong className="font-black text-[#1C0D0F]">{branding.sigla}</strong>
            <span className="text-slate-300">|</span>
            <span className="font-medium">Salud más cerca de las personas</span>
          </div>
          <div className="font-semibold text-slate-600">
            Sistema de Gestión Farmacia Asistencial v{APP_VERSION_CESFAM}
          </div>
        </footer>
      </div>

      {/* Modal informativo de Novedades de Versión 2.1.0 */}
      {modalVersionAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Notas de Versión ${APP_VERSION_CESFAM}`}
          onClick={() => setModalVersionAbierto(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#1A0B0E] px-5 py-4 text-white">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                  <ShieldCheck size={20} aria-hidden />
                </span>
                <div>
                  <h3 className="text-base font-black text-white">
                    CESFAM Salud Pública · Versión {APP_VERSION_CESFAM}
                  </h3>
                  <p className="text-xs text-slate-300">
                    Plataforma Asistencial MINSAL · Normativa ISP y ALCOA+
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalVersionAbierto(false)}
                aria-label="Cerrar notas de versión"
                className="rounded-lg bg-white/10 p-1.5 text-slate-200 hover:bg-white/20 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5 p-5 text-xs text-slate-700">
              <p className="font-extrabold text-[#1C0D0F]">
                Principales mejoras incorporadas en v{APP_VERSION_CESFAM}:
              </p>
              <ul className="list-disc space-y-1.5 pl-4 leading-relaxed">
                <li>
                  <strong>Ventanilla de Entrega Rediseñada:</strong> flujo clínico limpio en 3 pasos, tabla con Lote FEFO visible, panel fijo de confirmación y atajo <code>Alt+N</code>.
                </li>
                <li>
                  <strong>Inicio + Descargas Rápidas:</strong> 9 reportes oficiales exportables en PDF A4, Excel nativo (<code>.xlsx</code>) y paquete consolidado <code>.zip</code> según rol RBAC.
                </li>
                <li>
                  <strong>Asistente IA Farmacéutico y Buscador Global (Ctrl+K):</strong> consultas por voz/texto y salto directo con pre-filtro automático.
                </li>
                <li>
                  <strong>Persistencia PostgreSQL + Cadena SHA-256:</strong> trazabilidad multi-equipo para Solicitudes, Carros, Cadena de Frío y Mermas ISP.
                </li>
                <li>
                  <strong>Identidad Personalizable:</strong> carga directa de logotipo institucional desde barra lateral y panel de administración.
                </li>
              </ul>
            </div>

            <div className="flex justify-end border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setModalVersionAbierto(false)}
                className="rounded-xl bg-[#C4121A] px-4 py-2 text-xs font-black text-white hover:bg-[#9E0E15] cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      <BuscadorGlobalCesfam rol={rol} setVista={setVista} />
    </div>
  );
};
