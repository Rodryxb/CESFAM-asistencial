/**
 * Modelo de datos y reglas de negocio del Dashboard de Farmacia Asistencial CESFAM.
 *
 * - Estados de stock diferenciados (Quiebre / Crítico por cobertura / Próximo a vencer FEFO /
 *   Bajo punto de reorden / Seguro) calculados con Consumo Promedio Diario (CPD).
 * - Etiquetas sanitarias ISP / MINSAL (Estupefaciente D.S. 404, Psicotrópico D.S. 405,
 *   Carro de Paro, Canasta GES, Cadena de Frío N.T. 147).
 * - Series de dispensación por recinto y período (Hoy / 7 días / Mes - Corte REM).
 * - Estado operativo de los carros clínicos del recinto.
 *
 * Los consumos, el stock del botiquín SAPU, las series de dispensación y el estado de los
 * carros son datos de demostración (mock) realistas; el stock de Farmacia Central proviene
 * del estado vivo del arsenal (useMedicamentos).
 */
import { MedicamentoArsenal } from "../types/cesfam";

// ==========================================================================
// 1. CONTEXTO: RECINTOS Y PERÍODOS
// ==========================================================================

export type RecintoId = "CENTRAL" | "SAPU" | "CONSOLIDADO";
export type PeriodoId = "HOY" | "7D" | "MES";

export const RECINTOS: { id: RecintoId; label: string; colA: string; colB: string }[] = [
  { id: "CENTRAL", label: "Farmacia Central CESFAM", colA: "Bodega", colB: "Vitrina" },
  { id: "SAPU", label: "Botiquín Urgencia SAPU/SAR", colA: "Botiquín", colB: "Carros" },
  { id: "CONSOLIDADO", label: "Consolidado", colA: "Central", colB: "SAPU" },
];

export const PERIODOS: { id: PeriodoId; label: string; corto: string }[] = [
  { id: "HOY", label: "Hoy", corto: "Hoy" },
  { id: "7D", label: "Últimos 7 días", corto: "7 días" },
  { id: "MES", label: "Mes en curso · Corte REM", corto: "Mes / REM" },
];

// ==========================================================================
// 2. UMBRALES DE NEGOCIO
// ==========================================================================

export const UMBRALES = {
  /** Cobertura bajo la cual el ítem es Stock Crítico (tiempo de reposición CENABAST/Bodega). */
  coberturaCriticaDias: 5,
  /** Punto de reorden: cobertura bajo la cual se recomienda programar pedido. */
  coberturaReordenDias: 15,
  /** Ventana de alerta FEFO para lotes próximos a vencer. */
  alertaFefoDias: 90,
  /** Cobertura objetivo al solicitar reposición. */
  coberturaObjetivoCentral: 30,
  coberturaObjetivoSapu: 7,
} as const;

// ==========================================================================
// 3. CONSUMO PROMEDIO DIARIO (CPD, últimos 90 días) Y STOCK BOTIQUÍN SAPU
// ==========================================================================

/** CPD en unidades de despacho por recinto, indexado por id de medicamento del arsenal. */
export const CONSUMO_PROMEDIO_DIARIO: Record<number, { central: number; sapu: number }> = {
  1: { central: 38, sapu: 0 }, // Metformina 850 mg
  2: { central: 22, sapu: 0 }, // Losartán 50 mg
  3: { central: 12, sapu: 0 }, // Atorvastatina 20 mg
  4: { central: 9, sapu: 1 }, // Insulina NPH 100 UI/mL
  5: { central: 6, sapu: 0 }, // Clonazepam 2 mg
  6: { central: 0.6, sapu: 1.5 }, // Adrenalina 1 mg/mL
  7: { central: 14, sapu: 3 }, // Amoxicilina 500 mg
  8: { central: 45, sapu: 12 }, // Paracetamol 500 mg
  9: { central: 20, sapu: 0 }, // Enalapril 10 mg
  10: { central: 14, sapu: 0 }, // Amlodipino 5 mg
  11: { central: 7, sapu: 3 }, // Salbutamol 100 mcg
  12: { central: 5, sapu: 0 }, // Budesonida 200 mcg
  13: { central: 16, sapu: 0 }, // Levotiroxina 100 mcg
  14: { central: 24, sapu: 2 }, // Omeprazol 20 mg
  15: { central: 11, sapu: 0 }, // Sertralina 50 mg
  16: { central: 3, sapu: 1 }, // Diazepam 10 mg
  17: { central: 4.5, sapu: 1 }, // Morfina 10 mg/mL (20 u. -> 4,4 días cob. crítica)
  18: { central: 0.3, sapu: 0.4 }, // Amiodarona 150 mg/3 mL
  19: { central: 0.4, sapu: 0.5 }, // Atropina 1 mg/mL
  20: { central: 6, sapu: 9 }, // Suero Fisiológico 500 mL
};

/** Stock del botiquín de urgencia SAPU/SAR (arsenal restringido de urgencia). */
const SAPU_STORAGE_KEY = "cesfam_stock_botiquin_sapu_v1";

const STOCK_BOTIQUIN_SAPU_BASE: Record<number, { botiquin: number; carros: number }> = {
  4: { botiquin: 4, carros: 0 },
  6: { botiquin: 6, carros: 4 },
  7: { botiquin: 12, carros: 0 },
  8: { botiquin: 80, carros: 0 },
  11: { botiquin: 0, carros: 0 }, // Quiebre inicial: Salbutamol en SAPU
  14: { botiquin: 20, carros: 0 },
  16: { botiquin: 5, carros: 2 },
  17: { botiquin: 0, carros: 0 }, // Quiebre inicial: Morfina en SAPU
  18: { botiquin: 2, carros: 4 },
  19: { botiquin: 3, carros: 4 },
  20: { botiquin: 48, carros: 12 },
};

function cargarStockBotiquinSapu(): Record<number, { botiquin: number; carros: number }> {
  const copia: Record<number, { botiquin: number; carros: number }> = {};
  for (const [k, v] of Object.entries(STOCK_BOTIQUIN_SAPU_BASE)) {
    copia[Number(k)] = { ...v };
  }
  try {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(SAPU_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, { botiquin: number; carros: number }>;
        for (const [k, v] of Object.entries(parsed)) {
          if (v && typeof v.botiquin === "number") {
            copia[Number(k)] = { botiquin: v.botiquin, carros: v.carros ?? 0 };
          }
        }
      }
    }
  } catch {
    // ignore
  }
  return copia;
}

export const STOCK_BOTIQUIN_SAPU: Record<number, { botiquin: number; carros: number }> =
  cargarStockBotiquinSapu();

/**
 * Actualiza el stock del botiquín SAPU cuando se repone hacia Urgencia SAPU o cuando
 * se abastece Bodega Central para un ítem que presentaba quiebre local en SAPU.
 */
export function reponerStockBotiquinSapu(
  medicamentoId: number,
  cantidad: number,
  destinoEsSapu: boolean
): void {
  const actual = STOCK_BOTIQUIN_SAPU[medicamentoId];
  if (!actual && !destinoEsSapu) return;
  const cantSegura = Math.max(0, Math.round(cantidad));
  if (cantSegura <= 0) return;

  if (destinoEsSapu) {
    STOCK_BOTIQUIN_SAPU[medicamentoId] = {
      botiquin: (actual?.botiquin ?? 0) + cantSegura,
      carros: actual?.carros ?? 0,
    };
  } else if (actual && actual.botiquin + actual.carros <= 0) {
    const cpdSapu = CONSUMO_PROMEDIO_DIARIO[medicamentoId]?.sapu ?? 1;
    const dotacionMinima = Math.min(cantSegura, Math.max(10, Math.ceil(cpdSapu * UMBRALES.coberturaObjetivoSapu)));
    STOCK_BOTIQUIN_SAPU[medicamentoId] = {
      botiquin: actual.botiquin + dotacionMinima,
      carros: actual.carros,
    };
  } else {
    return;
  }

  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SAPU_STORAGE_KEY, JSON.stringify(STOCK_BOTIQUIN_SAPU));
    }
  } catch {
    // ignore
  }
}

// ==========================================================================
// 4. ESTADOS DE STOCK Y ETIQUETAS SANITARIAS
// ==========================================================================

export type EstadoStock = "QUIEBRE" | "CRITICO" | "POR_VENCER" | "PRECAUCION" | "OPTIMO";
export type BadgeSanitario = "ESTUPEFACIENTE" | "PSICOTROPICO" | "CARRO_PARO" | "GES" | "CADENA_FRIO";

export const ETIQUETA_ESTADO: Record<EstadoStock, string> = {
  QUIEBRE: "Quiebre (0 u.)",
  CRITICO: "Stock Crítico",
  POR_VENCER: "Próximo a Vencer",
  PRECAUCION: "Bajo Punto de Reorden",
  OPTIMO: "Stock Seguro",
};

const RANGO_ESTADO: Record<EstadoStock, number> = {
  QUIEBRE: 0,
  CRITICO: 1,
  POR_VENCER: 2,
  PRECAUCION: 3,
  OPTIMO: 4,
};

/**
 * Prioridad estricta: Quiebre (0 u.) > Crítico (cobertura < 5 días) > Próximo a vencer (< 90 días)
 * > Bajo punto de reorden (cobertura < 15 días) > Seguro.
 */
export const clasificarEstadoStock = (
  total: number,
  coberturaDias: number | null,
  diasCaducidad: number,
  umbralCritico?: number
): EstadoStock => {
  if (total <= 0) return "QUIEBRE";
  if (umbralCritico !== undefined) {
    if (total <= umbralCritico) return "CRITICO";
  } else if (coberturaDias !== null && coberturaDias < UMBRALES.coberturaCriticaDias) {
    return "CRITICO";
  }
  if (diasCaducidad < UMBRALES.alertaFefoDias) return "POR_VENCER";
  if (coberturaDias !== null && coberturaDias < UMBRALES.coberturaReordenDias) return "PRECAUCION";
  return "OPTIMO";
};

export const obtenerBadgesSanitarios = (m: MedicamentoArsenal): BadgeSanitario[] => {
  const badges: BadgeSanitario[] = [];
  if (m.es_controlado) {
    badges.push(m.tipo_controlado === "ESTUPEFACIENTE" ? "ESTUPEFACIENTE" : "PSICOTROPICO");
  }
  if (m.esencial_carro_paro) badges.push("CARRO_PARO");
  if (/GES\s*#?\s*\d+/i.test(`${m.categoria_nombre} ${m.descripcion ?? ""}`)) badges.push("GES");
  if (m.requiere_cadena_frio) badges.push("CADENA_FRIO");
  return badges;
};

// ==========================================================================
// 5. FILAS DE VIGILANCIA DE STOCK
// ==========================================================================

export interface FilaVigilancia {
  med: MedicamentoArsenal;
  /** Stock en la primera ubicación (Bodega / Botiquín / Central). */
  stockA: number;
  /** Stock en la segunda ubicación (Vitrina / Carros / SAPU). */
  stockB: number;
  total: number;
  consumoDiario: number;
  coberturaDias: number | null;
  /** Stock mínimo = CPD × días de cobertura crítica. */
  stockMinimo: number;
  loteFefo: string;
  fechaCaducidad: string;
  diasCaducidad: number;
  estado: EstadoStock;
  badges: BadgeSanitario[];
  /** En vista consolidada: recinto con quiebre local aunque el total no sea 0. */
  quiebreLocal?: "SAPU";
  cantidadSugerida: number;
}

export const construirFilasVigilancia = (
  meds: MedicamentoArsenal[],
  recinto: RecintoId
): FilaVigilancia[] => {
  const filas = meds.flatMap((m): FilaVigilancia[] => {
    const vigentes = m.lotes.filter((l) => l.dias_para_vencer > 0);
    const lotesOrdenados = [...(vigentes.length ? vigentes : m.lotes)].sort(
      (a, b) => a.dias_para_vencer - b.dias_para_vencer
    );
    const loteFefo = lotesOrdenados[0];
    const bodega = vigentes.reduce((s, l) => s + l.stock_bodega, 0);
    const vitrina = vigentes.reduce((s, l) => s + l.stock_vitrina, 0);

    const cpd = CONSUMO_PROMEDIO_DIARIO[m.id] ?? {
      central: Math.max(1, Math.round((bodega + vitrina) / 30)),
      sapu: 0,
    };
    const sapu = STOCK_BOTIQUIN_SAPU[m.id];

    let stockA: number;
    let stockB: number;
    let consumoDiario: number;
    let coberturaObjetivo: number;
    let quiebreLocal: "SAPU" | undefined;

    if (recinto === "CENTRAL") {
      stockA = bodega;
      stockB = vitrina;
      consumoDiario = cpd.central;
      coberturaObjetivo = UMBRALES.coberturaObjetivoCentral;
    } else if (recinto === "SAPU") {
      if (!sapu) return [];
      stockA = sapu.botiquin;
      stockB = sapu.carros;
      consumoDiario = cpd.sapu;
      coberturaObjetivo = UMBRALES.coberturaObjetivoSapu;
    } else {
      stockA = bodega + vitrina;
      stockB = sapu ? sapu.botiquin + sapu.carros : 0;
      consumoDiario = cpd.central + cpd.sapu;
      coberturaObjetivo = UMBRALES.coberturaObjetivoCentral;
      if (sapu && stockB === 0 && cpd.sapu > 0) quiebreLocal = "SAPU";
    }

    const total = stockA + stockB;
    const coberturaDias = consumoDiario > 0 ? total / consumoDiario : null;
    const diasCaducidad = loteFefo ? loteFefo.dias_para_vencer : 9999;
    const umbralCriticoRecinto = recinto === "SAPU" ? undefined : m.stock_critico_alerta;
    const estado = clasificarEstadoStock(total, coberturaDias, diasCaducidad, umbralCriticoRecinto);
    const urgente = estado === "QUIEBRE" || estado === "CRITICO" || !!quiebreLocal;

    let cantidadSugerida = Math.max(0, Math.ceil(consumoDiario * coberturaObjetivo) - total);
    if (umbralCriticoRecinto !== undefined && total <= umbralCriticoRecinto) {
      cantidadSugerida = Math.max(cantidadSugerida, umbralCriticoRecinto - total + 20);
    }
    if (quiebreLocal) {
      cantidadSugerida = Math.max(cantidadSugerida, Math.ceil(cpd.sapu * UMBRALES.coberturaObjetivoSapu));
    }
    if (urgente) cantidadSugerida = Math.max(10, cantidadSugerida);

    return [
      {
        med: m,
        stockA,
        stockB,
        total,
        consumoDiario,
        coberturaDias,
        stockMinimo: Math.ceil(consumoDiario * UMBRALES.coberturaCriticaDias),
        loteFefo: loteFefo?.numero_lote ?? "SIN-LOTE",
        fechaCaducidad: loteFefo?.fecha_vencimiento ?? "—",
        diasCaducidad,
        estado,
        badges: obtenerBadgesSanitarios(m),
        quiebreLocal,
        cantidadSugerida,
      },
    ];
  });

  const rango = (f: FilaVigilancia) => (f.quiebreLocal && f.estado !== "QUIEBRE" ? 0.5 : RANGO_ESTADO[f.estado]);

  return filas.sort((a, b) => {
    const r = rango(a) - rango(b);
    if (r !== 0) return r;
    const ca = a.coberturaDias ?? Number.POSITIVE_INFINITY;
    const cb = b.coberturaDias ?? Number.POSITIVE_INFINITY;
    if (ca !== cb) return ca - cb;
    return a.diasCaducidad - b.diasCaducidad;
  });
};

export const formatearCobertura = (dias: number | null): string => {
  if (dias === null) return "Sin consumo";
  if (dias >= 99) return "> 99 días";
  return `${dias.toLocaleString("es-CL", { maximumFractionDigits: 1 })} días`;
};

// ==========================================================================
// 6. SERIES DE DISPENSACIÓN (HOY / 7 DÍAS / MES - CORTE REM)
// ==========================================================================

export interface PuntoSerie {
  clave: string;
  etiqueta: string;
  etiquetaLarga: string;
  cronicos: number;
  ges: number;
  morbilidad: number;
  urgencia: number;
}

type Distribucion = [number, number, number, number]; // crónicos, GES, morbilidad, urgencia

export const totalPunto = (p: PuntoSerie): number => p.cronicos + p.ges + p.morbilidad + p.urgencia;

const punto = (clave: string, etiqueta: string, etiquetaLarga: string, d: Distribucion): PuntoSerie => ({
  clave,
  etiqueta,
  etiquetaLarga,
  cronicos: d[0],
  ges: d[1],
  morbilidad: d[2],
  urgencia: d[3],
});

/** Reparte un total según pesos usando el método del mayor resto (suma exacta). */
const dividir = (total: number, pesos: Distribucion): Distribucion => {
  const suma = pesos.reduce((a, b) => a + b, 0) || 1;
  const crudo = pesos.map((p) => (total * p) / suma);
  const base = crudo.map((v) => Math.floor(v));
  let resto = total - base.reduce((a, b) => a + b, 0);
  const orden = crudo
    .map((v, i) => ({ i, frac: v - Math.floor(v) }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; resto > 0 && k < orden.length; k++, resto--) base[orden[k].i]++;
  return base as Distribucion;
};

const sumarDist = (lista: Distribucion[]): Distribucion =>
  lista.reduce<Distribucion>(
    (acc, d) => [acc[0] + d[0], acc[1] + d[1], acc[2] + d[2], acc[3] + d[3]],
    [0, 0, 0, 0]
  );

const FRANJAS = ["08–10", "10–12", "12–14", "14–16", "16–18", "18–22"];

const HOY_POR_FRANJA: Record<"CENTRAL" | "SAPU", Distribucion[]> = {
  CENTRAL: [
    [6, 2, 1, 0],
    [8, 3, 1, 0],
    [5, 2, 1, 0],
    [4, 1, 1, 0],
    [6, 2, 1, 0],
    [3, 1, 0, 0],
  ],
  SAPU: [
    [0, 0, 1, 3],
    [0, 0, 1, 4],
    [0, 0, 1, 3],
    [0, 0, 1, 4],
    [0, 1, 2, 6],
    [0, 1, 3, 11],
  ],
};

const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/** Atenciones típicas por día de semana (índice getDay: 0 = domingo). */
const TOTAL_POR_DIA: Record<"CENTRAL" | "SAPU", number[]> = {
  CENTRAL: [0, 41, 52, 47, 58, 48, 0],
  SAPU: [61, 38, 34, 36, 40, 44, 58],
};
const PESOS: Record<"CENTRAL" | "SAPU", Distribucion> = {
  CENTRAL: [66, 23, 11, 0],
  SAPU: [3, 5, 20, 72],
};

const SEMANAS_MES: Record<"CENTRAL" | "SAPU", number[]> = {
  CENTRAL: [236, 251, 244, 198],
  SAPU: [262, 248, 271, 214],
};

const COMPARATIVO_ANTERIOR: Record<"CENTRAL" | "SAPU", Record<PeriodoId, number>> = {
  CENTRAL: { HOY: 44, "7D": 224, MES: 902 },
  SAPU: { HOY: 46, "7D": 296, MES: 1031 },
};

export const ETIQUETA_COMPARACION: Record<PeriodoId, string> = {
  HOY: "vs. ayer",
  "7D": "vs. 7 días previos",
  MES: "vs. mismo corte mes anterior",
};

const serieRecinto = (r: "CENTRAL" | "SAPU", periodo: PeriodoId): PuntoSerie[] => {
  if (periodo === "HOY") {
    return FRANJAS.map((f, i) => punto(f, f, `Hoy · franja ${f} hrs`, HOY_POR_FRANJA[r][i]));
  }

  if (periodo === "7D") {
    const ahora = new Date();
    return Array.from({ length: 7 }, (_, k) => {
      const offset = 6 - k;
      const d = new Date(ahora.getTime() - offset * 86400000);
      const w = d.getDay();
      const dist =
        offset === 0 ? sumarDist(HOY_POR_FRANJA[r]) : dividir(TOTAL_POR_DIA[r][w], PESOS[r]);
      const larga = d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "short" });
      return punto(d.toISOString().slice(0, 10), offset === 0 ? "Hoy" : DIAS_CORTOS[w], larga, dist);
    });
  }

  return SEMANAS_MES[r].map((total, i) =>
    punto(
      `S${i + 1}`,
      `Sem ${i + 1}`,
      i === 3 ? `Semana ${i + 1} (en curso, corte REM)` : `Semana ${i + 1} del mes`,
      dividir(total, PESOS[r])
    )
  );
};

/** Serie semanal de lunes a viernes para el gráfico "Dispensaciones de la Semana". */
export const obtenerSerieSemanal = (recinto: RecintoId): PuntoSerie[] => {
  const diasHabiles: { etiqueta: string; larga: string; idx: number; esHoy?: boolean }[] = [
    { etiqueta: "Lun", larga: "Lunes · Atención hábil", idx: 1 },
    { etiqueta: "Mar", larga: "Martes · Atención hábil", idx: 2 },
    { etiqueta: "Mié", larga: "Miércoles · Atención hábil", idx: 3 },
    { etiqueta: "Jue", larga: "Jueves · Atención hábil", idx: 4 },
    { etiqueta: "Vie", larga: "Viernes (Hoy) · Atención en curso", idx: 5, esHoy: true },
  ];

  const construir = (r: "CENTRAL" | "SAPU"): PuntoSerie[] =>
    diasHabiles.map((d) =>
      punto(
        `SEM-${d.etiqueta}`,
        d.etiqueta,
        d.larga,
        d.esHoy ? sumarDist(HOY_POR_FRANJA[r]) : dividir(TOTAL_POR_DIA[r][d.idx], PESOS[r])
      )
    );

  if (recinto !== "CONSOLIDADO") return construir(recinto);
  const c = construir("CENTRAL");
  const s = construir("SAPU");
  return c.map((p, i) => ({
    ...p,
    cronicos: p.cronicos + s[i].cronicos,
    ges: p.ges + s[i].ges,
    morbilidad: p.morbilidad + s[i].morbilidad,
    urgencia: p.urgencia + s[i].urgencia,
  }));
};

export const obtenerSerieDispensaciones = (recinto: RecintoId, periodo: PeriodoId): PuntoSerie[] => {
  if (recinto !== "CONSOLIDADO") return serieRecinto(recinto, periodo);
  const c = serieRecinto("CENTRAL", periodo);
  const s = serieRecinto("SAPU", periodo);
  return c.map((p, i) => ({
    ...p,
    cronicos: p.cronicos + s[i].cronicos,
    ges: p.ges + s[i].ges,
    morbilidad: p.morbilidad + s[i].morbilidad,
    urgencia: p.urgencia + s[i].urgencia,
  }));
};

export interface ResumenDispensaciones {
  total: number;
  cronicos: number;
  ges: number;
  morbilidad: number;
  urgencia: number;
  anterior: number;
  variacionPct: number;
  etiquetaComparacion: string;
}

export const resumirDispensaciones = (
  recinto: RecintoId,
  periodo: PeriodoId,
  serie: PuntoSerie[]
): ResumenDispensaciones => {
  const acc = serie.reduce(
    (a, p) => ({
      cronicos: a.cronicos + p.cronicos,
      ges: a.ges + p.ges,
      morbilidad: a.morbilidad + p.morbilidad,
      urgencia: a.urgencia + p.urgencia,
    }),
    { cronicos: 0, ges: 0, morbilidad: 0, urgencia: 0 }
  );
  const total = acc.cronicos + acc.ges + acc.morbilidad + acc.urgencia;
  const anterior =
    recinto === "CONSOLIDADO"
      ? COMPARATIVO_ANTERIOR.CENTRAL[periodo] + COMPARATIVO_ANTERIOR.SAPU[periodo]
      : COMPARATIVO_ANTERIOR[recinto][periodo];
  return {
    ...acc,
    total,
    anterior,
    variacionPct: anterior > 0 ? ((total - anterior) / anterior) * 100 : 0,
    etiquetaComparacion: ETIQUETA_COMPARACION[periodo],
  };
};

// ==========================================================================
// 7. ESTADO DE CARROS CLÍNICOS
// ==========================================================================

export type TipoCarro = "PARO" | "UNIDOSIS" | "PROCEDIMIENTOS" | "CURACIONES";
export type EstadoCarro = "OPERATIVO" | "ATENCION" | "CRITICO";

export interface CarroClinicoDashboard {
  id: string;
  nombre: string;
  tipo: TipoCarro;
  recinto: "CENTRAL" | "SAPU";
  ubicacion: string;
  estado: EstadoCarro;
  nivelCarga: number;
  detalles: { etiqueta: string; valor: string; tono?: "ok" | "warn" | "danger" }[];
  alerta?: string;
}

export const construirCarrosDashboard = (
  meds: MedicamentoArsenal[],
  recinto: RecintoId
): CarroClinicoDashboard[] => {
  // Próximo vencimiento crítico entre los fármacos esenciales del carro de paro (dato vivo)
  const lotesParo = meds
    .filter((m) => m.esencial_carro_paro)
    .flatMap((m) =>
      m.lotes
        .filter((l) => l.dias_para_vencer > 0)
        .map((l) => ({ med: m, lote: l }))
    )
    .sort((a, b) => a.lote.dias_para_vencer - b.lote.dias_para_vencer);
  const proximo = lotesParo[0];
  const diasProximo = proximo ? proximo.lote.dias_para_vencer : 999;

  const carros: CarroClinicoDashboard[] = [
    {
      id: "CP-01",
      nombre: "Carro de Paro Urgencia",
      tipo: "PARO",
      recinto: "SAPU",
      ubicacion: "SAPU · Box de Reanimación",
      estado: diasProximo < 30 ? "ATENCION" : "OPERATIVO",
      nivelCarga: 96,
      detalles: [
        { etiqueta: "Sello", valor: "Sellado / Íntegro · Precinto N° 004518", tono: "ok" },
        { etiqueta: "Última revisión", valor: "Hoy 08:10 · TENS C. Fuentes" },
        {
          etiqueta: "Próx. vencimiento",
          valor: proximo
            ? `${proximo.med.nombre_generico} · ${proximo.lote.numero_lote} · ${diasProximo} d`
            : "Sin vencimientos próximos",
          tono: diasProximo < 30 ? "danger" : diasProximo < 90 ? "warn" : "ok",
        },
      ],
      alerta: diasProximo < 30 ? "Programar recambio del lote antes de su caducidad." : undefined,
    },
    {
      id: "CU-01",
      nombre: "Carro Unidosis Turno 24h",
      tipo: "UNIDOSIS",
      recinto: "SAPU",
      ubicacion: "SAPU · Sala de Observación",
      estado: "OPERATIVO",
      nivelCarga: 85,
      detalles: [
        { etiqueta: "Abastecimiento", valor: "85% cargado · 50 de 59 dosis", tono: "ok" },
        { etiqueta: "Boxes / camillas", valor: "4 activas de 5" },
        { etiqueta: "Turno", valor: "Activo · 08:00 → 08:00 (+1)", tono: "ok" },
      ],
    },
    {
      id: "CPR-01",
      nombre: "Carro de Procedimientos",
      tipo: "PROCEDIMIENTOS",
      recinto: "CENTRAL",
      ubicacion: "CESFAM · Sala de Procedimientos",
      estado: "OPERATIVO",
      nivelCarga: 92,
      detalles: [
        { etiqueta: "Estado", valor: "Operativo · revisado ayer 17:40", tono: "ok" },
        { etiqueta: "Reposición pendiente", valor: "1 ítem (Lidocaína 2% s/e)", tono: "warn" },
      ],
    },
    {
      id: "CCU-01",
      nombre: "Carro de Curaciones",
      tipo: "CURACIONES",
      recinto: "CENTRAL",
      ubicacion: "CESFAM · Box Curaciones / Pie Diabético",
      estado: "ATENCION",
      nivelCarga: 68,
      detalles: [
        { etiqueta: "Estado", valor: "Operativo con faltantes", tono: "warn" },
        { etiqueta: "Reposición pendiente", valor: "3 ítems", tono: "danger" },
      ],
      alerta: "Apósitos hidrocoloides y gasas estériles bajo mínimo.",
    },
  ];

  // Farmacia Central supervisa técnicamente los 4 carros del establecimiento; SAPU filtra su unidad
  return recinto === "SAPU" ? carros.filter((c) => c.recinto === "SAPU") : carros;
};
