import React, { useState, useEffect } from "react";

export interface PresetAvatarInfo {
  id: string;
  inicial: string;
  rol: "ADMIN" | "QF" | "TECNICO" | "CLINICO";
  genero: "M" | "F";
  nombre: string;
  cargo: string;
}

export const PRESETS_FUNCIONARIOS: PresetAvatarInfo[] = [
  { id: "preset:0", inicial: "R", rol: "ADMIN", genero: "M", nombre: "Rodrigo Castro", cargo: "Administrador" },
  { id: "preset:1", inicial: "N", rol: "QF", genero: "F", nombre: "Nataly Caamaño", cargo: "Químico Farmacéutico" },
  { id: "preset:2", inicial: "C", rol: "TECNICO", genero: "F", nombre: "Camila Fuentes", cargo: "Técnico Farmacia (TENS)" },
  { id: "preset:3", inicial: "M", rol: "CLINICO", genero: "M", nombre: "Matías Herrera", cargo: "Personal Clínico" },
  { id: "preset:4", inicial: "J", rol: "QF", genero: "M", nombre: "Jorge Valenzuela", cargo: "Químico Farmacéutico" },
  { id: "preset:5", inicial: "A", rol: "TECNICO", genero: "F", nombre: "Andrea Morales", cargo: "Técnico Farmacia (TENS)" },
];

const CONFIG_ROLES = {
  ADMIN: {
    bg1: "#991B1B",
    bg2: "#450A0A",
    borde: "#F87171",
    uniforme: "#1E293B",
    acento: "#DC2626",
    badgeBg: "#7F1D1D",
    badgeTexto: "ADMIN",
  },
  QF: {
    bg1: "#0D9488",
    bg2: "#134E4A",
    borde: "#5EEAD4",
    uniforme: "#FFFFFF",
    acento: "#0F766E",
    badgeBg: "#115E59",
    badgeTexto: "Q.F.",
  },
  TECNICO: {
    bg1: "#2563EB",
    bg2: "#1E3A8A",
    borde: "#93C5FD",
    uniforme: "#FFFFFF",
    acento: "#1D4ED8",
    badgeBg: "#1E40AF",
    badgeTexto: "TENS",
  },
  CLINICO: {
    bg1: "#6366F1",
    bg2: "#312E81",
    borde: "#C7D2FE",
    uniforme: "#312E81",
    acento: "#4F46E5",
    badgeBg: "#3730A3",
    badgeTexto: "CLÍNICO",
  },
};

const MEDIDAS_TAMANO = {
  xs: "h-7 w-7 text-[9px]",
  sm: "h-9 w-9 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-16 w-16 text-xl",
  xl: "h-20 w-20 text-2xl",
};

interface AvatarFuncionarioProps {
  fotoUrl?: string | null;
  nombre?: string;
  rol?: string;
  genero?: "M" | "F";
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  presetIndex?: number;
}

export const AvatarFuncionario: React.FC<AvatarFuncionarioProps> = ({
  fotoUrl,
  nombre = "Funcionario",
  rol = "ADMIN",
  genero = "M",
  size = "md",
  className = "",
  presetIndex,
}) => {
  const [errorCarga, setErrorCarga] = useState(false);

  // Si cambia la URL externa, reintentar cargarla
  useEffect(() => {
    setErrorCarga(false);
  }, [fotoUrl]);

  // Si se solicita un preset específico por índice
  let configPreset: PresetAvatarInfo | null = null;
  if (typeof presetIndex === "number" && PRESETS_FUNCIONARIOS[presetIndex]) {
    configPreset = PRESETS_FUNCIONARIOS[presetIndex];
  } else if (fotoUrl && fotoUrl.startsWith("preset:")) {
    const idx = parseInt(fotoUrl.replace("preset:", ""), 10);
    if (!isNaN(idx) && PRESETS_FUNCIONARIOS[idx]) {
      configPreset = PRESETS_FUNCIONARIOS[idx];
    }
  }

  // Determinar inicial
  const inicial = (configPreset?.inicial || (nombre ? nombre.trim().charAt(0) : "F")).toUpperCase();

  // Determinar código de rol normalizado
  let rolNormalizado: "ADMIN" | "QF" | "TECNICO" | "CLINICO" = "ADMIN";
  const rolStr = (configPreset?.rol || rol || "").toUpperCase();
  if (rolStr.includes("QF") || rolStr.includes("QUIMIC") || rolStr.includes("FARMACEUT")) {
    rolNormalizado = "QF";
  } else if (rolStr.includes("TECNIC") || rolStr.includes("TENS")) {
    rolNormalizado = "TECNICO";
  } else if (rolStr.includes("CLINIC") || rolStr.includes("MEDIC") || rolStr.includes("ENFERM")) {
    rolNormalizado = "CLINICO";
  } else {
    rolNormalizado = "ADMIN";
  }

  const gen = configPreset?.genero || genero || (rolNormalizado === "QF" || rolNormalizado === "TECNICO" ? "F" : "M");
  const cfg = CONFIG_ROLES[rolNormalizado];

  // ¿Es una foto personalizada subida por el usuario (base64, blob o URL)?
  const esFotoPersonalizada =
    Boolean(fotoUrl) &&
    typeof fotoUrl === "string" &&
    !fotoUrl.startsWith("preset:") &&
    !fotoUrl.includes("unsplash.com") &&
    (fotoUrl.startsWith("data:image/") ||
      fotoUrl.startsWith("blob:") ||
      fotoUrl.startsWith("/") ||
      fotoUrl.startsWith("http://") ||
      fotoUrl.startsWith("https://"));

  const clasesTamano = MEDIDAS_TAMANO[size] || MEDIDAS_TAMANO.md;

  // Si el usuario subió una fotografía real y no ha fallado, mostrar la foto con fallback seguro
  if (esFotoPersonalizada && !errorCarga) {
    return (
      <div className={`relative shrink-0 overflow-hidden rounded-full border-2 border-[#C4121A] shadow-sm bg-slate-100 ${clasesTamano} ${className}`}>
        <img
          src={fotoUrl!}
          alt={nombre}
          onError={() => setErrorCarga(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  // Renderizado Vectorial Clínico 100% Inmune a Caídas (SVG Puro en DOM)
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full border-2 border-white shadow-sm ring-1 ring-slate-900/10 ${clasesTamano} ${className}`}
      title={`${nombre} (${cfg.badgeTexto})`}
    >
      <svg
        viewBox="0 0 100 100"
        className="h-full w-full select-none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`grad-${rolNormalizado}-${inicial}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={cfg.bg1} />
            <stop offset="100%" stopColor={cfg.bg2} />
          </linearGradient>
        </defs>

        {/* Fondo circular con gradiente de especialidad */}
        <circle cx="50" cy="50" r="50" fill={`url(#grad-${rolNormalizado}-${inicial})`} />

        {/* Cuerpo y Uniforme Clínico */}
        <path
          d="M 18 92 C 18 72, 32 67, 50 67 C 68 67, 82 72, 82 92 Z"
          fill={cfg.uniforme}
          stroke={cfg.acento}
          strokeWidth="1.5"
        />

        {/* Detalle Corbata / Solapa Médica */}
        <polygon points="50,69 43,88 57,88" fill={cfg.acento} />

        {/* Cuello y Cabeza */}
        <circle cx="50" cy="40" r="19" fill="#FEF08A" fillOpacity="0.3" />
        <circle cx="50" cy="40" r="17" fill="#FDE047" fillOpacity="0.85" />

        {/* Cabello estilizado */}
        {gen === "F" ? (
          <path
            d="M 30 38 C 30 18, 70 18, 70 38 C 70 28, 60 23, 50 23 C 40 23, 30 28, 30 38 Z"
            fill="#3F1D11"
          />
        ) : (
          <path
            d="M 32 34 C 32 22, 68 22, 68 34 C 62 25, 38 25, 32 34 Z"
            fill="#0F172A"
          />
        )}

        {/* Inicial prominente */}
        <text
          x="50"
          y="46"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="15"
          fontWeight="900"
          fill="#0F172A"
          textAnchor="middle"
        >
          {inicial}
        </text>

        {/* Badge del Rol en la base */}
        <rect
          x="20"
          y="78"
          width="60"
          height="16"
          rx="8"
          fill={cfg.badgeBg}
          stroke="#FFFFFF"
          strokeWidth="1"
        />
        <text
          x="50"
          y="89.5"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="8.5"
          fontWeight="900"
          fill="#FFFFFF"
          textAnchor="middle"
          letterSpacing="0.5"
        >
          {cfg.badgeTexto}
        </text>
      </svg>
    </div>
  );
};
