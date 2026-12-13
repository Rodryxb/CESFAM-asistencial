import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  HelpCircle,
  Home,
  Info,
  Lightbulb,
  X,
  XCircle,
} from "lucide-react";
import { SemaforoFEFO } from "../types/cesfam";

const HELP_BANNER_PREF_KEY = "cesfam_pref_help_banner_abierto";

/** Semáforo textual: nunca solo color; siempre icono + texto (estilo cápsula médica limpia). */
export const Semaforo: React.FC<{ nivel: SemaforoFEFO }> = ({ nivel }) => {
  const cfg = {
    VERDE: {
      t: "Stock Seguro",
      c: "bg-emerald-100 text-emerald-800 border-emerald-300",
      i: <CheckCircle2 size={16} aria-hidden />,
    },
    AMARILLO: {
      t: "Próximo a Vencer",
      c: "bg-amber-100 text-amber-900 border-amber-300",
      i: <AlertTriangle size={16} aria-hidden />,
    },
    ROJO: {
      t: "Stock Crítico",
      c: "bg-orange-400 text-slate-950 border-2 border-orange-600 font-black shadow-sm",
      i: <AlertTriangle size={16} className="fill-slate-950 text-orange-200" aria-hidden />,
    },
  }[nivel];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-sm font-bold ${cfg.c}`}>
      {cfg.i}
      {cfg.t}
    </span>
  );
};

/**
 * Tarjeta superior con instrucciones de 3 pasos, plegable y con preferencia recordada en localStorage
 * para no ocupar espacio vertical innecesario a funcionarios experimentados.
 */
export const HelpBanner: React.FC<{ titulo: string; pasos: [string, string, string] }> = ({
  titulo,
  pasos,
}) => {
  const [abierto, setAbierto] = useState<boolean>(() => {
    try {
      if (typeof window !== "undefined") {
        const guardado = window.localStorage.getItem(HELP_BANNER_PREF_KEY);
        if (guardado !== null) return JSON.parse(guardado);
      }
    } catch {
      // ignore
    }
    return true;
  });

  const alternar = () => {
    setAbierto((prev) => {
      const nuevo = !prev;
      try {
        window.localStorage.setItem(HELP_BANNER_PREF_KEY, JSON.stringify(nuevo));
      } catch {
        // ignore
      }
      return nuevo;
    });
  };

  return (
    <section
      aria-label="Ayuda rápida"
      className={`mb-5 rounded-2xl border border-[#F5C2C6] bg-[#FCF0F1] transition-all ${
        abierto ? "px-5 py-4" : "px-4 py-2.5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base sm:text-lg font-black text-[#1C0D0F]">
          <Lightbulb size={20} className="shrink-0 text-[#C4121A]" aria-hidden />
          <span>{titulo}</span>
        </h2>
        <button
          type="button"
          onClick={alternar}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5C2C6] bg-white/80 px-3 py-1 text-sm font-extrabold text-[#C4121A] transition hover:bg-white cursor-pointer"
        >
          {abierto ? (
            <>
              <span>Ocultar guía</span>
              <ChevronUp size={16} aria-hidden />
            </>
          ) : (
            <>
              <HelpCircle size={15} aria-hidden />
              <span>Ver pasos</span>
              <ChevronDown size={16} aria-hidden />
            </>
          )}
        </button>
      </div>
      {abierto && (
        <ol className="mt-3.5 grid gap-3 md:grid-cols-3">
          {pasos.map((p, i) => (
            <li
              key={i}
              className="flex items-start gap-3 rounded-xl border border-[#FCE1E3] bg-white px-4 py-3 text-base font-medium text-slate-800 shadow-sm"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#C4121A] text-sm font-black text-white">
                {i + 1}
              </span>
              <span className="leading-snug">{p}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};

export const PageTitle: React.FC<{ icon: React.ReactNode; title: string; subtitle?: string }> = ({
  icon,
  title,
  subtitle,
}) => {
  const [ahora, setAhora] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setAhora(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const fechaFormateada = ahora.toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const horaFormateada = ahora.toLocaleTimeString("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const esVistaInicio = title.toLowerCase().startsWith("inicio");

  const volverAInicio = () => {
    window.dispatchEvent(new CustomEvent("cesfam_ir_vista", { detail: "inicio" }));
  };

  return (
    <header className="mb-5 border-b border-slate-100 pb-4">
      {!esVistaInicio && (
        <nav
          aria-label="Miga de pan"
          className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-500"
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={volverAInicio}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-slate-600 transition hover:bg-red-50 hover:text-[#C4121A] cursor-pointer"
            >
              <Home size={13} aria-hidden />
              <span>Inicio</span>
            </button>
            <ChevronRight size={13} className="text-slate-400" aria-hidden />
            <span className="font-extrabold text-[#C4121A]">{title}</span>
          </div>

          <button
            type="button"
            onClick={volverAInicio}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-extrabold text-slate-700 transition hover:border-[#C4121A]/40 hover:bg-red-50 hover:text-[#C4121A] cursor-pointer"
          >
            <ArrowLeft size={13} aria-hidden />
            <span>Volver a Inicio</span>
          </button>
        </nav>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#FCEAEB] text-[#C4121A] shadow-inner">
            {icon}
          </span>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#1C0D0F]">{title}</h1>
            {subtitle && <p className="text-base font-semibold text-[#9E0E15]">{subtitle}</p>}
          </div>
        </div>

        {/* Pastilla de Fecha y Reloj en Vivo */}
        <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-2.5 text-sm shadow-sm">
          <Calendar size={20} className="text-[#C4121A]" aria-hidden />
          <div>
            <p className="font-bold capitalize text-[#1C0D0F]">{fechaFormateada}</p>
            <p className="text-xs font-semibold text-slate-500">{horaFormateada} hrs.</p>
          </div>
        </div>
      </div>
    </header>
  );
};

function detectarTonoToast(msg: string): "exito" | "error" | "aviso" | "info" {
  const m = msg.toLowerCase();
  if (
    msg.startsWith("⛔") ||
    m.includes("error") ||
    m.includes("denegado") ||
    m.includes("no fue posible") ||
    m.includes("inválido") ||
    m.includes("invalido") ||
    m.includes("rechazado")
  ) {
    return "error";
  }
  if (
    msg.startsWith("⚠") ||
    m.includes("debe ") ||
    m.includes("no hay ") ||
    m.includes("falta ") ||
    m.includes("bloqueado") ||
    m.includes("restringido")
  ) {
    return "aviso";
  }
  if (
    msg.startsWith("✓") ||
    msg.startsWith("✔") ||
    m.includes("correctamente") ||
    m.includes("descargado") ||
    m.includes("registrada") ||
    m.includes("actualizados")
  ) {
    return "exito";
  }
  return "info";
}

export const Toast: React.FC<{
  msg: string | null;
  onClose?: () => void;
  onHoverChange?: (hover: boolean) => void;
}> = ({ msg, onClose, onHoverChange }) => {
  if (!msg) return null;
  const tono = detectarTonoToast(msg);

  const estilos = {
    exito: {
      box: "border-emerald-400 bg-emerald-50 text-emerald-950",
      icon: <CheckCircle2 className="shrink-0 text-emerald-600" size={20} aria-hidden />,
    },
    error: {
      box: "border-red-400 bg-red-50 text-red-950",
      icon: <XCircle className="shrink-0 text-[#C4121A]" size={20} aria-hidden />,
    },
    aviso: {
      box: "border-amber-400 bg-amber-50 text-amber-950",
      icon: <AlertTriangle className="shrink-0 text-amber-600" size={20} aria-hidden />,
    },
    info: {
      box: "border-slate-300 bg-white text-slate-900",
      icon: <Info className="shrink-0 text-[#C4121A]" size={20} aria-hidden />,
    },
  }[tono];

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      className={`fixed bottom-6 right-6 z-50 flex max-w-md items-start gap-2.5 rounded-2xl border-2 px-4 py-3.5 text-sm font-bold shadow-2xl transition-all ${estilos.box}`}
    >
      <span className="mt-0.5">{estilos.icon}</span>
      <span className="flex-1 leading-snug">{msg}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar notificación"
          className="ml-1 rounded-lg p-0.5 opacity-60 transition hover:bg-black/10 hover:opacity-100 cursor-pointer"
        >
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
  );
};

/** Skeleton clínico limpio durante la carga diferida de módulos pesados (Suspense). */
export const ModuleSkeleton: React.FC = () => (
  <div
    role="status"
    aria-label="Cargando módulo asistencial"
    className="animate-pulse space-y-5 py-2"
  >
    <div className="flex items-center justify-between border-b border-slate-100 pb-4">
      <div className="flex items-center gap-3.5">
        <div className="h-12 w-12 rounded-2xl bg-red-100/70" />
        <div className="space-y-2">
          <div className="h-6 w-64 rounded-lg bg-slate-200" />
          <div className="h-4 w-44 rounded-lg bg-slate-100" />
        </div>
      </div>
      <div className="h-11 w-40 rounded-xl bg-slate-100" />
    </div>

    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div className="h-24 rounded-2xl border border-slate-100 bg-slate-50" />
      <div className="h-24 rounded-2xl border border-slate-100 bg-slate-50" />
      <div className="h-24 rounded-2xl border border-slate-100 bg-slate-50" />
    </div>

    <div className="h-64 rounded-2xl border border-slate-100 bg-slate-50" />
  </div>
);
