/**
 * Generador de imágenes e ilustraciones vectoriales farmacéuticas (SVG Data URIs)
 * 100% autónomas, locales y offline para el Sistema de Farmacia Asistencial CESFAM.
 * Garantiza 0ms de latencia, cero dependencias externas y cero imágenes rotas.
 */

import { MedicamentoArsenal } from "../types/cesfam";

function encodeSvg(svgString: string): string {
  const clean = svgString.trim();
  try {
    if (typeof window !== "undefined" && typeof window.btoa === "function") {
      const b64 = window.btoa(unescape(encodeURIComponent(clean)));
      return `data:image/svg+xml;base64,${b64}`;
    }
    const maybeBuffer = (globalThis as unknown as { Buffer?: { from: (s: string, enc: string) => { toString: (e: string) => string } } }).Buffer;
    if (maybeBuffer) {
      return `data:image/svg+xml;base64,${maybeBuffer.from(clean, "utf-8").toString("base64")}`;
    }
  } catch {
    // fallback
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
}

/**
 * Retorna una ilustración farmacéutica vectorial en formato Data URI SVG de alta resolución,
 * basada en la forma farmacéutica y nombre del medicamento.
 */
export function generarSvgMedicamento(
  nombre: string,
  concentracion: string,
  forma: string,
  categoria: string = "Arsenal APS MINSAL"
): string {
  const n = (nombre || "").toLowerCase();
  const f = (forma || "").toLowerCase();

  // Paleta de colores temáticos según especialidad/forma
  let bgGradientStart = "#1E293B";
  let bgGradientEnd = "#0F172A";
  let accentColor = "#C4121A";
  let badgeText = (categoria || "FÁRMACO ASISTENCIAL APS").toUpperCase();
  let iconoCentral = "";

  if (n.includes("adrenalina") || n.includes("epinefrina") || n.includes("amiodarona") || n.includes("atropina")) {
    bgGradientStart = "#7F1D1D";
    bgGradientEnd = "#450A0A";
    accentColor = "#EF4444";
    badgeText = "URGENCIA VITAL · CARRO DE PARO";
  } else if (n.includes("insulina") || n.includes("metformina")) {
    bgGradientStart = "#1E3A8A";
    bgGradientEnd = "#172554";
    accentColor = "#3B82F6";
    badgeText = "DIABETES MELLITUS · GES #07";
  } else if (n.includes("losartán") || n.includes("enalapril") || n.includes("amlodipino") || n.includes("atorvastatina")) {
    bgGradientStart = "#14532D";
    bgGradientEnd = "#052E16";
    accentColor = "#22C55E";
    badgeText = "CARDIOVASCULAR · GES #21";
  } else if (n.includes("salbutamol") || n.includes("budesonida") || f.includes("inhalador") || f.includes("aerosol")) {
    bgGradientStart = "#0E7490";
    bgGradientEnd = "#164E63";
    accentColor = "#06B6D4";
    badgeText = "RESPIRATORIO / ASMA · GES #08";
  } else if (n.includes("morfina") || n.includes("clonazepam") || n.includes("diazepam")) {
    bgGradientStart = "#581C87";
    bgGradientEnd = "#3B0764";
    accentColor = "#A855F7";
    badgeText = "CONTROLADO D.S. 404/405 ISP";
  } else if (n.includes("amoxicilina") || f.includes("cápsula")) {
    bgGradientStart = "#854D0E";
    bgGradientEnd = "#713F12";
    accentColor = "#EAB308";
    badgeText = "ANTIBIÓTICO ARSENAL APS";
  } else if (n.includes("suero") || f.includes("matraz") || f.includes("solución")) {
    bgGradientStart = "#0369A1";
    bgGradientEnd = "#0C4A6E";
    accentColor = "#38BDF8";
    badgeText = "SOLUCIÓN PARENTERAL ESTÉRIL";
  }

  // Ilustración de la forma farmacéutica
  if (f.includes("ampolla") || f.includes("inyectable") || n.includes("adrenalina") || n.includes("atropina") || n.includes("morfina")) {
    iconoCentral = `
      <!-- Ampolla de Vidrio de Urgencia -->
      <g transform="translate(180, 20)">
        <!-- Cuello y cabeza ampolla -->
        <path d="M 60 15 C 60 8, 80 8, 80 15 L 80 30 C 80 40, 68 45, 68 55 L 68 65 C 68 75, 45 85, 45 100 L 45 185 C 45 195, 95 195, 95 185 L 95 100 C 95 85, 72 75, 72 65 L 72 55 C 72 45, 60 40, 60 30 Z" fill="url(#glassGrad)" stroke="rgba(255,255,255,0.7)" stroke-width="2.5"/>
        <!-- Anillo de fractura de seguridad -->
        <rect x="66" y="48" width="8" height="3.5" rx="1" fill="${accentColor}"/>
        <!-- Nivel de líquido estéril -->
        <path d="M 47 115 L 93 115 L 93 183 C 93 192, 47 192, 47 183 Z" fill="${accentColor}" fill-opacity="0.65"/>
        <!-- Menisco del líquido -->
        <ellipse cx="70" cy="115" rx="23" ry="4" fill="${accentColor}" fill-opacity="0.9"/>
        <!-- Brillo de vidrio -->
        <path d="M 52 105 L 52 175" stroke="rgba(255,255,255,0.8)" stroke-width="3" stroke-linecap="round"/>
        <!-- Etiqueta interna ampolla -->
        <rect x="54" y="130" width="32" height="38" rx="2" fill="white" fill-opacity="0.95"/>
        <line x1="58" y1="138" x2="82" y2="138" stroke="#0F172A" stroke-width="2"/>
        <line x1="58" y1="145" x2="76" y2="145" stroke="${accentColor}" stroke-width="1.8"/>
        <line x1="58" y1="152" x2="80" y2="152" stroke="#64748B" stroke-width="1.2"/>
        <line x1="58" y1="158" x2="72" y2="158" stroke="#64748B" stroke-width="1"/>
      </g>
    `;
  } else if (f.includes("inhalador") || f.includes("aerosol") || n.includes("salbutamol")) {
    iconoCentral = `
      <!-- Inhalador de Dosis Medida MDI -->
      <g transform="translate(165, 20)">
        <!-- Canister metálico presurizado -->
        <rect x="55" y="15" width="40" height="90" rx="8" fill="url(#metalGrad)" stroke="rgba(255,255,255,0.8)" stroke-width="2"/>
        <!-- Cuerpo plástico del inhalador en L -->
        <path d="M 45 45 L 95 45 L 95 130 C 95 155, 110 160, 140 160 L 140 190 L 80 190 C 50 190, 45 165, 45 130 Z" fill="${accentColor}" stroke="rgba(255,255,255,0.7)" stroke-width="2.5"/>
        <!-- Boquilla bucal con tapa -->
        <path d="M 125 155 L 148 155 C 153 155, 155 160, 155 175 C 155 190, 153 195, 148 195 L 125 195 Z" fill="#0F172A" fill-opacity="0.8"/>
        <!-- Brillo lateral -->
        <path d="M 52 55 L 52 140" stroke="rgba(255,255,255,0.4)" stroke-width="3" stroke-linecap="round"/>
        <!-- Spray aerosilizado saliente -->
        <circle cx="168" cy="175" r="4" fill="white" fill-opacity="0.6"/>
        <circle cx="180" cy="171" r="6" fill="white" fill-opacity="0.4"/>
        <circle cx="196" cy="177" r="8" fill="white" fill-opacity="0.25"/>
      </g>
    `;
  } else if (f.includes("matraz") || f.includes("suero") || n.includes("suero")) {
    iconoCentral = `
      <!-- Matraz de Infusión Parenteral 500 mL -->
      <g transform="translate(170, 15)">
        <!-- Colgador superior -->
        <path d="M 60 20 C 60 10, 80 10, 80 20 Z" fill="none" stroke="rgba(255,255,255,0.8)" stroke-width="3"/>
        <!-- Cuerpo del matraz -->
        <rect x="35" y="25" width="70" height="135" rx="12" fill="url(#fluidGrad)" stroke="rgba(255,255,255,0.9)" stroke-width="2.5"/>
        <!-- Graduación volumétrica -->
        <line x1="42" y1="50" x2="52" y2="50" stroke="rgba(255,255,255,0.7)" stroke-width="1.5"/>
        <line x1="42" y1="75" x2="60" y2="75" stroke="rgba(255,255,255,0.9)" stroke-width="2"/>
        <line x1="42" y1="100" x2="52" y2="100" stroke="rgba(255,255,255,0.7)" stroke-width="1.5"/>
        <line x1="42" y1="125" x2="60" y2="125" stroke="rgba(255,255,255,0.9)" stroke-width="2"/>
        <!-- Etiqueta central de infusión -->
        <rect x="52" y="60" width="46" height="55" rx="3" fill="white" fill-opacity="0.95"/>
        <text x="55" y="75" font-family="sans-serif" font-size="9" font-weight="900" fill="#0F172A">NaCl 0.9%</text>
        <text x="55" y="88" font-family="sans-serif" font-size="7" font-weight="700" fill="#2563EB">500 mL</text>
        <line x1="55" y1="95" x2="92" y2="95" stroke="#CBD5E1" stroke-width="1"/>
        <text x="55" y="106" font-family="sans-serif" font-size="6" fill="#64748B">ESTÉRIL IV</text>
        <!-- Puertos inferiores luer lock -->
        <rect x="48" y="160" width="12" height="18" rx="2" fill="#E2E8F0" stroke="#64748B" stroke-width="1.5"/>
        <rect x="80" y="160" width="12" height="18" rx="2" fill="${accentColor}" stroke="#64748B" stroke-width="1.5"/>
      </g>
    `;
  } else if (f.includes("cápsula") || n.includes("amoxicilina") || n.includes("omeprazol")) {
    iconoCentral = `
      <!-- Cápsulas Farmacéuticas en Blíster Asistencial -->
      <g transform="translate(160, 25)">
        <!-- Blíster de Aluminio con Relieve -->
        <rect x="25" y="15" width="120" height="145" rx="10" fill="#E2E8F0" stroke="rgba(255,255,255,0.9)" stroke-width="2.5"/>
        <rect x="29" y="19" width="112" height="137" rx="8" fill="url(#blisterGrad)"/>
        <!-- Cápsula 1 (Bicolor Diagonal) -->
        <g transform="translate(45, 35) rotate(-25)">
          <rect x="0" y="0" width="22" height="35" rx="11" fill="${accentColor}" stroke="rgba(255,255,255,0.8)" stroke-width="1.5"/>
          <rect x="0" y="35" width="22" height="35" rx="11" fill="white" stroke="rgba(255,255,255,0.8)" stroke-width="1.5"/>
          <line x1="0" y1="35" x2="22" y2="35" stroke="rgba(0,0,0,0.2)" stroke-width="1.5"/>
          <path d="M 4 8 L 4 60" stroke="rgba(255,255,255,0.6)" stroke-width="2" stroke-linecap="round"/>
        </g>
        <!-- Cápsula 2 (Bicolor) -->
        <g transform="translate(100, 75) rotate(30)">
          <rect x="0" y="0" width="22" height="35" rx="11" fill="${accentColor}" stroke="rgba(255,255,255,0.8)" stroke-width="1.5"/>
          <rect x="0" y="35" width="22" height="35" rx="11" fill="white" stroke="rgba(255,255,255,0.8)" stroke-width="1.5"/>
          <line x1="0" y1="35" x2="22" y2="35" stroke="rgba(0,0,0,0.2)" stroke-width="1.5"/>
        </g>
      </g>
    `;
  } else {
    // Por defecto: Blíster Asistencial de Comprimidos Recubiertos Ranurados
    iconoCentral = `
      <!-- Blíster de Comprimidos / Tabletas -->
      <g transform="translate(150, 20)">
        <!-- Placa Blíster Farmacéutico -->
        <rect x="15" y="15" width="145" height="150" rx="12" fill="#F1F5F9" stroke="rgba(255,255,255,0.9)" stroke-width="3"/>
        <rect x="20" y="20" width="135" height="140" rx="9" fill="url(#blisterGrad)"/>
        <!-- Comprimidos en Alveolos -->
        <g transform="translate(42, 45)">
          <circle cx="20" cy="20" r="22" fill="url(#pillGrad)" stroke="#CBD5E1" stroke-width="2"/>
          <line x1="5" y1="20" x2="35" y2="20" stroke="#94A3B8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <g transform="translate(112, 45)">
          <circle cx="20" cy="20" r="22" fill="url(#pillGrad)" stroke="#CBD5E1" stroke-width="2"/>
          <line x1="5" y1="20" x2="35" y2="20" stroke="#94A3B8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <g transform="translate(42, 112)">
          <circle cx="20" cy="20" r="22" fill="url(#pillGrad)" stroke="#CBD5E1" stroke-width="2"/>
          <line x1="5" y1="20" x2="35" y2="20" stroke="#94A3B8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <g transform="translate(112, 112)">
          <circle cx="20" cy="20" r="22" fill="url(#pillGrad)" stroke="#CBD5E1" stroke-width="2"/>
          <line x1="5" y1="20" x2="35" y2="20" stroke="#94A3B8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
      </g>
    `;
  }

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 240" width="100%" height="100%">
    <defs>
      <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bgGradientStart}"/>
        <stop offset="60%" stop-color="${bgGradientEnd}"/>
        <stop offset="100%" stop-color="#020617"/>
      </linearGradient>
      <linearGradient id="pillGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#FFFFFF"/>
        <stop offset="100%" stop-color="#E2E8F0"/>
      </linearGradient>
      <linearGradient id="glassGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.3)"/>
        <stop offset="50%" stop-color="rgba(255,255,255,0.7)"/>
        <stop offset="100%" stop-color="rgba(255,255,255,0.2)"/>
      </linearGradient>
      <linearGradient id="fluidGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="rgba(255,255,255,0.4)"/>
        <stop offset="100%" stop-color="rgba(224,242,254,0.6)"/>
      </linearGradient>
      <linearGradient id="blisterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#F8FAFC"/>
        <stop offset="50%" stop-color="#E2E8F0"/>
        <stop offset="100%" stop-color="#CBD5E1"/>
      </linearGradient>
      <linearGradient id="metalGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#94A3B8"/>
        <stop offset="40%" stop-color="#F8FAFC"/>
        <stop offset="100%" stop-color="#64748B"/>
      </linearGradient>
      <linearGradient id="labelGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#0F172A" stop-opacity="0"/>
        <stop offset="35%" stop-color="#0F172A" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="#0F172A" stop-opacity="0.98"/>
      </linearGradient>
      <!-- Patrón de seguridad farmacéutica de fondo -->
      <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
        <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
      </pattern>
    </defs>

    <!-- Fondo de tarjeta con gradiente clínico oscuro -->
    <rect width="500" height="240" fill="url(#bgGrad)"/>
    <rect width="500" height="240" fill="url(#grid)"/>

    <!-- Franja luminosa superior con color de especialidad -->
    <rect x="0" y="0" width="500" height="5" fill="${accentColor}"/>

    <!-- Ilustración de la forma farmacéutica central -->
    ${iconoCentral}

    <!-- Sello y Marca de Agua CENABAST / MINSAL -->
    <g transform="translate(20, 20)">
      <rect x="0" y="0" width="130" height="22" rx="6" fill="rgba(0,0,0,0.5)" stroke="rgba(255,255,255,0.2)" stroke-width="1"/>
      <text x="10" y="15" font-family="sans-serif" font-size="9" font-weight="900" fill="#38BDF8" letter-spacing="1">
        CENABAST · MINSAL
      </text>
    </g>

    <!-- Overlay inferior para legibilidad del texto farmacéutico -->
    <rect x="0" y="145" width="500" height="95" fill="url(#labelGrad)"/>

    <!-- Datos del Medicamento en el pie de la imagen -->
    <g transform="translate(20, 180)">
      <!-- Pastilla de categoría de especialidad -->
      <text x="0" y="0" font-family="sans-serif" font-size="9.5" font-weight="800" fill="${accentColor}" letter-spacing="0.5">
        ${badgeText}
      </text>

      <!-- Nombre y Concentración -->
      <text x="0" y="24" font-family="sans-serif" font-size="16" font-weight="900" fill="#FFFFFF">
        ${escapeXml(nombre)}
      </text>
      <text x="0" y="42" font-family="sans-serif" font-size="12" font-weight="700" fill="#94A3B8">
        ${escapeXml(concentracion)} · ${escapeXml(forma)}
      </text>
    </g>
  </svg>
  `;

  return encodeSvg(svg);
}

function escapeXml(unsafe: string): string {
  return (unsafe || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Obtiene la foto del producto garantizando que NUNCA esté rota:
 * Si el producto tiene una `foto_url` válida (base64 o data URL), se usa esa.
 * Si es un link externo roto (como Unsplash) o no tiene foto, se genera el SVG profesional.
 */
export function obtenerFotoGarantizada(m: Partial<MedicamentoArsenal>): string {
  if (
    m.foto_url &&
    (m.foto_url.startsWith("data:image/") || m.foto_url.startsWith("blob:")) &&
    !m.foto_url.includes("utf8") &&
    !m.foto_url.includes("unsplash.com")
  ) {
    return m.foto_url;
  }
  return generarSvgMedicamento(
    m.nombre_generico || "Medicamento",
    m.concentracion || "",
    m.forma_farmaceutica || "Comprimido",
    m.categoria_nombre || "Arsenal APS"
  );
}

// ==========================================
// AVATARES PROFESIONALES VECTORIALES (MINSAL)
// ==========================================

export function generarSvgAvatarFuncionario(
  inicial: string,
  rol: "ADMIN" | "QF" | "TECNICO" | "CLINICO",
  genero: "M" | "F" = "F"
): string {
  const configs = {
    ADMIN: { bg: "#7F1D1D", collar: "#1E293B", badge: "ADMIN", tie: "#C4121A" },
    QF: { bg: "#0F766E", collar: "#FFFFFF", badge: "Q.F.", tie: "#0D9488" },
    TECNICO: { bg: "#1D4ED8", collar: "#FFFFFF", badge: "TENS", tie: "#2563EB" },
    CLINICO: { bg: "#4338CA", collar: "#312E81", badge: "CLÍNICO", tie: "#6366F1" },
  }[rol] || { bg: "#1E293B", collar: "#FFFFFF", badge: "SALUD", tie: "#C4121A" };

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">
    <defs>
      <linearGradient id="avGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${configs.bg}"/>
        <stop offset="100%" stop-color="#020617"/>
      </linearGradient>
    </defs>
    <!-- Fondo circular -->
    <circle cx="50" cy="50" r="48" fill="url(#avGrad)" stroke="#FFFFFF" stroke-width="3"/>
    
    <!-- Cuerpo y Uniforme Clínico -->
    <path d="M 22 88 C 22 72, 35 68, 50 68 C 65 68, 78 72, 78 88 Z" fill="${configs.collar}"/>
    <polygon points="50,70 43,88 57,88" fill="${configs.tie}"/>
    
    <!-- Cuello y Cabeza -->
    <circle cx="50" cy="42" r="20" fill="#F87171" fill-opacity="0.3"/>
    <circle cx="50" cy="42" r="18" fill="#FCD34D" fill-opacity="0.9"/>
    
    <!-- Pelo estilizado -->
    ${
      genero === "F"
        ? `<path d="M 30 38 C 30 20, 70 20, 70 38 C 70 30, 60 25, 50 25 C 40 25, 30 30, 30 38 Z" fill="#451A03"/>`
        : `<path d="M 32 35 C 32 24, 68 24, 68 35 C 62 26, 38 26, 32 35 Z" fill="#1E293B"/>`
    }
    
    <!-- Letra inicial en el pecho -->
    <text x="50" y="47" font-family="sans-serif" font-size="14" font-weight="900" fill="#1E293B" text-anchor="middle">
      ${escapeXml(inicial)}
    </text>
    
    <!-- Insignia del Rol en la base -->
    <rect x="25" y="78" width="50" height="16" rx="8" fill="#0F172A" stroke="${configs.tie}" stroke-width="1.5"/>
    <text x="50" y="89" font-family="sans-serif" font-size="8.5" font-weight="900" fill="#FFFFFF" text-anchor="middle" letter-spacing="0.5">
      ${configs.badge}
    </text>
  </svg>
  `;
  return encodeSvg(svg);
}

export const AVATARES_PRESETS_GARANTIZADOS: string[] = [
  generarSvgAvatarFuncionario("R", "ADMIN", "M"),
  generarSvgAvatarFuncionario("N", "QF", "F"),
  generarSvgAvatarFuncionario("C", "TECNICO", "F"),
  generarSvgAvatarFuncionario("M", "CLINICO", "M"),
  generarSvgAvatarFuncionario("J", "QF", "M"),
  generarSvgAvatarFuncionario("A", "TECNICO", "F"),
];
