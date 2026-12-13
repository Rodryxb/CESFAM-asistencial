import React, { useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import {
  AlertCircle,
  AlertTriangle,
  Bed,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileCheck2,
  FileText,
  KeyRound,
  Layers,
  Lock,
  Pill,
  Printer,
  RotateCcw,
  ShoppingCart,
  Smartphone,
  Truck,
  X,
} from "lucide-react";
import {
  enDias,
  hashDemo,
  sincronizarEstadoConBackend,
  useMedicamentos,
} from "../data/demo";
import { operarCarroClinicoAPI } from "../services/cesfamApi";
import { formatearRut, validarRutChilenoModulo11 } from "../utils/rutModulo11";

// ==========================================
// TIPOS Y MODELOS DEL ARSENAL CESFAM / SAPU
// ==========================================

export type TipoEnvase =
  | "UNIDOSIS_AMPOLLA"
  | "UNIDOSIS_COMPRIMIDO"
  | "MULTIDOSIS_INHALADOR"
  | "MULTIDOSIS_JARABE"
  | "MULTIDOSIS_GOTAS"
  | "MATRAZ";

export type ProgramaArsenal =
  | "Urgencia SAPU / SAR"
  | "Arsenal APS CENABAST"
  | "Canasta GES / AUGE"
  | "Programa Cardiovascular FOFAR"
  | "Programa Respiratorio IRA/ERA";

export interface LoteFEFOItem {
  numeroLote: string;
  fechaVencimiento: string;
  diasParaVencer: number;
  stockDisponible: number;
}

export interface DosisClinicaBox {
  id: string;
  medicamentoId?: number;
  medicamentoNombre: string;
  concentracion: string;
  dosisIndicada: string;
  via: "Endovenosa" | "Oral" | "Inhalatoria" | "Subcutánea" | "Intramuscular";
  frecuencia: string;
  horarios: string[];
  dosis24h: number; // Dosis clínicas de administración (ej. 4 puff, 3 ampollas)
  tipoEnvase: TipoEnvase;
  factorConversion: number; // Ej: 200 en inhalador, 1 en ampolla, 20 en jarabe
  unidadMedidaDespacho: string; // "inhalador", "ampolla", "comprimido", "matraz", "frasco"
  programa: ProgramaArsenal;
  lotesDisponibles: LoteFEFOItem[];
  stockBodega: number;
  stockCritico: number;
  // Estados de conciliación
  administradas: number;
  reingresoIntacto: number;
  mermaDescarte: number;
}

export interface CamillaBoxPaciente {
  boxId: string;
  boxNombre: string;
  pacienteNombre: string;
  pacienteRut: string;
  edad: number;
  diagnostico: string;
  medicoTratante: string;
  estadoPaciente: "EN_OBSERVACION" | "ALTA_MEDICA" | "DERIVADO_HOSPITAL";
  dosis: DosisClinicaBox[];
}

export type EstadoTurno =
  | "BORRADOR"
  | "VALIDADO_MFA"
  | "TURNO_ACTIVO"
  | "CERRADO_CONCILIADO";

// Datos iniciales de Camillas / Boxes en Urgencia SAPU
const CAJETINES_INICIALES_AVANZADOS: CamillaBoxPaciente[] = [
  {
    boxId: "BOX-01",
    boxNombre: "Box 1 · Camilla A (Urgencia)",
    pacienteNombre: "Juan Carlos Morales Valenzuela",
    pacienteRut: "14.892.341-2",
    edad: 58,
    diagnostico: "Neumonía Adquirida en la Comunidad (NAC Moderada) / Crisis Obstructiva",
    medicoTratante: "Dr. Matías Valenzuela (Médico Urgencia SAPU)",
    estadoPaciente: "EN_OBSERVACION",
    dosis: [
      {
        id: "D1-1",
        medicamentoId: 11,
        medicamentoNombre: "Salbutamol Aerosol",
        concentracion: "100 mcg/dosis",
        dosisIndicada: "2 puff inhalados c/6h",
        via: "Inhalatoria",
        frecuencia: "c/6 hrs",
        horarios: ["06:00", "12:00", "18:00", "24:00"],
        dosis24h: 4,
        tipoEnvase: "MULTIDOSIS_INHALADOR",
        factorConversion: 200,
        unidadMedidaDespacho: "inhalador (200 puff)",
        programa: "Programa Respiratorio IRA/ERA",
        lotesDisponibles: [
          { numeroLote: "LOT-SAL-2601", fechaVencimiento: enDias(75), diasParaVencer: 75, stockDisponible: 12 },
          { numeroLote: "LOT-SAL-2602", fechaVencimiento: enDias(280), diasParaVencer: 280, stockDisponible: 45 },
        ],
        stockBodega: 57,
        stockCritico: 15,
        administradas: 2,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D1-2",
        medicamentoNombre: "Ceftriaxona Sódica",
        concentracion: "1 g Polvo liofilizado",
        dosisIndicada: "1 g IV c/12h",
        via: "Endovenosa",
        frecuencia: "c/12 hrs",
        horarios: ["08:00", "20:00"],
        dosis24h: 2,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "f.a. (ampolla)",
        programa: "Arsenal APS CENABAST",
        lotesDisponibles: [
          { numeroLote: "LOT-CEF-2621", fechaVencimiento: enDias(45), diasParaVencer: 45, stockDisponible: 30 },
          { numeroLote: "LOT-CEF-2622", fechaVencimiento: enDias(320), diasParaVencer: 320, stockDisponible: 110 },
        ],
        stockBodega: 140,
        stockCritico: 25,
        administradas: 1,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D1-3",
        medicamentoNombre: "Paracetamol",
        concentracion: "1 g Comprimido",
        dosisIndicada: "1 g VO c/8h",
        via: "Oral",
        frecuencia: "c/8 hrs",
        horarios: ["08:00", "16:00", "24:00"],
        dosis24h: 3,
        tipoEnvase: "UNIDOSIS_COMPRIMIDO",
        factorConversion: 1,
        unidadMedidaDespacho: "comprimido",
        programa: "Arsenal APS CENABAST",
        lotesDisponibles: [
          { numeroLote: "LOT-PAR-2608", fechaVencimiento: enDias(110), diasParaVencer: 110, stockDisponible: 180 },
        ],
        stockBodega: 180,
        stockCritico: 40,
        administradas: 2,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D1-4",
        medicamentoNombre: "Suero Fisiológico 0.9%",
        concentracion: "500 mL Matraz",
        dosisIndicada: "Infusión continua IV 80 mL/h",
        via: "Endovenosa",
        frecuencia: "c/12 hrs",
        horarios: ["08:00", "20:00"],
        dosis24h: 2,
        tipoEnvase: "MATRAZ",
        factorConversion: 1,
        unidadMedidaDespacho: "matraz 500 mL",
        programa: "Urgencia SAPU / SAR",
        lotesDisponibles: [
          { numeroLote: "LOT-SF-2610", fechaVencimiento: enDias(160), diasParaVencer: 160, stockDisponible: 48 },
        ],
        stockBodega: 48,
        stockCritico: 20,
        administradas: 1,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
    ],
  },
  {
    boxId: "BOX-02",
    boxNombre: "Box 2 · Camilla B (Urgencia)",
    pacienteNombre: "María Teresa Soto Alvarado",
    pacienteRut: "12.304.567-K",
    edad: 67,
    diagnostico: "Crisis Hipertensiva / Insuficiencia Cardíaca Congestiva",
    medicoTratante: "Dra. Constanza Lagos (Médico EDF)",
    estadoPaciente: "EN_OBSERVACION",
    dosis: [
      {
        id: "D2-1",
        medicamentoNombre: "Furosemida",
        concentracion: "20 mg/2 mL",
        dosisIndicada: "20 mg IV lenta c/8h",
        via: "Endovenosa",
        frecuencia: "c/8 hrs",
        horarios: ["08:00", "16:00", "24:00"],
        dosis24h: 3,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "ampolla",
        programa: "Programa Cardiovascular FOFAR",
        lotesDisponibles: [
          // Lote con vencimiento cercano con solo 3 unidades disponibles para provocar división FEFO
          { numeroLote: "LOT-FUR-2622", fechaVencimiento: enDias(28), diasParaVencer: 28, stockDisponible: 3 },
          { numeroLote: "LOT-FUR-2623", fechaVencimiento: enDias(190), diasParaVencer: 190, stockDisponible: 60 },
        ],
        stockBodega: 63,
        stockCritico: 15,
        administradas: 1,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D2-2",
        medicamentoNombre: "Captopril",
        concentracion: "25 mg",
        dosisIndicada: "25 mg sublingual/oral c/12h",
        via: "Oral",
        frecuencia: "c/12 hrs",
        horarios: ["09:00", "21:00"],
        dosis24h: 2,
        tipoEnvase: "UNIDOSIS_COMPRIMIDO",
        factorConversion: 1,
        unidadMedidaDespacho: "comprimido",
        programa: "Canasta GES / AUGE",
        lotesDisponibles: [
          { numeroLote: "LOT-CAP-2623", fechaVencimiento: enDias(240), diasParaVencer: 240, stockDisponible: 90 },
        ],
        stockBodega: 90,
        stockCritico: 20,
        administradas: 1,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D2-3",
        medicamentoNombre: "Enoxaparina Sódica",
        concentracion: "40 mg/0.4 mL",
        dosisIndicada: "40 mg SC c/24h",
        via: "Subcutánea",
        frecuencia: "c/24 hrs",
        horarios: ["22:00"],
        dosis24h: 1,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "jeringa prellenada",
        programa: "Urgencia SAPU / SAR",
        lotesDisponibles: [
          { numeroLote: "LOT-ENO-2625", fechaVencimiento: enDias(180), diasParaVencer: 180, stockDisponible: 14 },
        ],
        stockBodega: 14,
        stockCritico: 15, // Stock Crítico
        administradas: 0,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
    ],
  },
  {
    boxId: "BOX-03",
    boxNombre: "Box 3 · Camilla C (Observación)",
    pacienteNombre: "Pedro Pablo González Riquelme",
    pacienteRut: "16.481.902-8",
    edad: 42,
    diagnostico: "Cólico Renal Agudo / Evaluación Urológica",
    medicoTratante: "Dr. Matías Valenzuela (Médico Urgencia SAPU)",
    estadoPaciente: "ALTA_MEDICA", // Paciente con alta para probar devolución
    dosis: [
      {
        id: "D3-1",
        medicamentoNombre: "Ketoprofeno",
        concentracion: "100 mg/2 mL",
        dosisIndicada: "100 mg IV diluido c/8h",
        via: "Endovenosa",
        frecuencia: "c/8 hrs",
        horarios: ["08:00", "16:00", "24:00"],
        dosis24h: 3,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "ampolla",
        programa: "Urgencia SAPU / SAR",
        lotesDisponibles: [
          { numeroLote: "LOT-KET-2626", fechaVencimiento: enDias(210), diasParaVencer: 210, stockDisponible: 55 },
        ],
        stockBodega: 55,
        stockCritico: 15,
        administradas: 1,
        reingresoIntacto: 2,
        mermaDescarte: 0,
      },
      {
        id: "D3-2",
        medicamentoNombre: "Tramadol Clorhidrato",
        concentracion: "50 mg/mL",
        dosisIndicada: "50 mg IV lento c/8h",
        via: "Endovenosa",
        frecuencia: "c/8 hrs",
        horarios: ["08:00", "16:00", "24:00"],
        dosis24h: 3,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "ampolla",
        programa: "Urgencia SAPU / SAR",
        lotesDisponibles: [
          { numeroLote: "LOT-TRA-2627", fechaVencimiento: enDias(310), diasParaVencer: 310, stockDisponible: 40 },
        ],
        stockBodega: 40,
        stockCritico: 10,
        administradas: 1,
        reingresoIntacto: 1,
        mermaDescarte: 1, // 1 ampolla abierta contaminada
      },
      {
        id: "D3-3",
        medicamentoNombre: "Metoclopramida",
        concentracion: "10 mg/2 mL",
        dosisIndicada: "10 mg IV lenta c/8h",
        via: "Endovenosa",
        frecuencia: "c/8 hrs",
        horarios: ["08:00", "16:00", "24:00"],
        dosis24h: 3,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "ampolla",
        programa: "Arsenal APS CENABAST",
        lotesDisponibles: [
          { numeroLote: "LOT-MET-2628", fechaVencimiento: enDias(290), diasParaVencer: 290, stockDisponible: 85 },
        ],
        stockBodega: 85,
        stockCritico: 15,
        administradas: 1,
        reingresoIntacto: 2,
        mermaDescarte: 0,
      },
    ],
  },
  {
    boxId: "BOX-04",
    boxNombre: "Box 4 · Camilla D (Observación)",
    pacienteNombre: "Rosa Herminia Pavez Sepúlveda",
    pacienteRut: "18.291.843-5",
    edad: 34,
    diagnostico: "Pielonefritis Aguda No Complicada / Síndrome Febril",
    medicoTratante: "Dra. Macarena Morales (Médico APS)",
    estadoPaciente: "EN_OBSERVACION",
    dosis: [
      {
        id: "D4-1",
        medicamentoNombre: "Furosemida",
        concentracion: "20 mg/2 mL",
        dosisIndicada: "20 mg IV lenta c/12h",
        via: "Endovenosa",
        frecuencia: "c/12 hrs",
        horarios: ["08:00", "20:00"],
        dosis24h: 2, // Repetido con Box 2 para demostrar consolidación de 3 + 2 = 5 ampollas
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "ampolla",
        programa: "Programa Cardiovascular FOFAR",
        lotesDisponibles: [
          { numeroLote: "LOT-FUR-2622", fechaVencimiento: enDias(28), diasParaVencer: 28, stockDisponible: 3 },
          { numeroLote: "LOT-FUR-2623", fechaVencimiento: enDias(190), diasParaVencer: 190, stockDisponible: 60 },
        ],
        stockBodega: 63,
        stockCritico: 15,
        administradas: 0,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D4-2",
        medicamentoNombre: "Metamizol Sódico",
        concentracion: "1 g/2 mL",
        dosisIndicada: "1 g IV lento c/8h",
        via: "Endovenosa",
        frecuencia: "c/8 hrs",
        horarios: ["06:00", "14:00", "22:00"],
        dosis24h: 3,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "ampolla",
        programa: "Arsenal APS CENABAST",
        lotesDisponibles: [
          { numeroLote: "LOT-MTM-2630", fechaVencimiento: enDias(190), diasParaVencer: 190, stockDisponible: 75 },
        ],
        stockBodega: 75,
        stockCritico: 20,
        administradas: 1,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D4-3",
        medicamentoNombre: "Ciprofloxacino",
        concentracion: "200 mg/100 mL",
        dosisIndicada: "400 mg IV c/12h (2 frascos)",
        via: "Endovenosa",
        frecuencia: "c/12 hrs",
        horarios: ["10:00", "22:00"],
        dosis24h: 2,
        tipoEnvase: "MATRAZ",
        factorConversion: 1,
        unidadMedidaDespacho: "frasco infusión",
        programa: "Arsenal APS CENABAST",
        lotesDisponibles: [
          { numeroLote: "LOT-CIP-2629", fechaVencimiento: enDias(240), diasParaVencer: 240, stockDisponible: 0 }, // AGOTADO
        ],
        stockBodega: 0, // Stock Agotado para probar bloqueo y reposición
        stockCritico: 10,
        administradas: 0,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
    ],
  },
  {
    boxId: "BOX-05",
    boxNombre: "Box 5 · Box Gineco-Obstétrico",
    pacienteNombre: "Camila Andrea Bustos Toro",
    pacienteRut: "20.184.721-3",
    edad: 26,
    diagnostico: "Infección Pélvica Aguda / Observación Obstétrica",
    medicoTratante: "Dr. Matías Valenzuela (Médico Urgencia SAPU)",
    estadoPaciente: "EN_OBSERVACION",
    dosis: [
      {
        id: "D5-1",
        medicamentoNombre: "Ampicilina Sódica",
        concentracion: "1 g Polvo liofilizado",
        dosisIndicada: "1 g IV c/6h",
        via: "Endovenosa",
        frecuencia: "c/6 hrs",
        horarios: ["06:00", "12:00", "18:00", "24:00"],
        dosis24h: 4,
        tipoEnvase: "UNIDOSIS_AMPOLLA",
        factorConversion: 1,
        unidadMedidaDespacho: "f.a. (ampolla)",
        programa: "Arsenal APS CENABAST",
        lotesDisponibles: [
          { numeroLote: "LOT-AMP-2633", fechaVencimiento: enDias(200), diasParaVencer: 200, stockDisponible: 50 },
        ],
        stockBodega: 50,
        stockCritico: 15,
        administradas: 1,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
      {
        id: "D5-2",
        medicamentoNombre: "Nifedipino",
        concentracion: "10 mg",
        dosisIndicada: "10 mg VO c/8h",
        via: "Oral",
        frecuencia: "c/8 hrs",
        horarios: ["08:00", "16:00", "24:00"],
        dosis24h: 3,
        tipoEnvase: "UNIDOSIS_COMPRIMIDO",
        factorConversion: 1,
        unidadMedidaDespacho: "comprimido",
        programa: "Canasta GES / AUGE",
        lotesDisponibles: [
          { numeroLote: "LOT-NIF-2636", fechaVencimiento: enDias(280), diasParaVencer: 280, stockDisponible: 60 },
        ],
        stockBodega: 60,
        stockCritico: 20,
        administradas: 1,
        reingresoIntacto: 0,
        mermaDescarte: 0,
      },
    ],
  },
];

// Helper: calcula las unidades físicas reales que deben despacharse desde Bodega Central
export const calcularUnidadesDespachoFisicas = (
  dosis24h: number,
  factorConversion: number,
  tipoEnvase: TipoEnvase
): number => {
  if (tipoEnvase.startsWith("MULTIDOSIS")) {
    // Si es inhalador, jarabe o gotas: se entrega 1 envase clínico para el paciente durante su estadía
    return Math.max(1, Math.ceil(dosis24h / factorConversion));
  }
  // Para ampollas, comprimidos y matraces: 1 dosis = 1 unidad física
  return dosis24h;
};

// Helper: realiza la división automática de lotes bajo regla FEFO (Batch Splitting)
export interface AsignacionLoteFEFO {
  numeroLote: string;
  fechaVencimiento: string;
  diasParaVencer: number;
  cantidadAsignada: number;
  esLotePrioritario: boolean;
}

export const calcularParticionLotesFEFO = (
  unidadesNecesarias: number,
  lotesDisponibles: LoteFEFOItem[]
): AsignacionLoteFEFO[] => {
  if (unidadesNecesarias <= 0) return [];

  // Ordenar por menor fecha de vencimiento (FEFO)
  const lotesOrdenados = [...lotesDisponibles].sort((a, b) => a.diasParaVencer - b.diasParaVencer);
  const resultado: AsignacionLoteFEFO[] = [];
  let pendientes = unidadesNecesarias;

  for (let i = 0; i < lotesOrdenados.length; i++) {
    if (pendientes <= 0) break;
    const l = lotesOrdenados[i];
    const aTomar = Math.min(pendientes, l.stockDisponible);
    if (aTomar > 0) {
      resultado.push({
        numeroLote: l.numeroLote,
        fechaVencimiento: l.fechaVencimiento,
        diasParaVencer: l.diasParaVencer,
        cantidadAsignada: aTomar,
        esLotePrioritario: i === 0,
      });
      pendientes -= aTomar;
    }
  }

  // Si aún faltan unidades y se agotaron los lotes registrados, asignar al lote más reciente
  if (pendientes > 0) {
    const ultimo = lotesOrdenados[lotesOrdenados.length - 1];
    resultado.push({
      numeroLote: ultimo ? `${ultimo.numeroLote}-SUP` : "LOT-CENABAST-SUP",
      fechaVencimiento: ultimo ? ultimo.fechaVencimiento : enDias(180),
      diasParaVencer: ultimo ? ultimo.diasParaVencer : 180,
      cantidadAsignada: pendientes,
      esLotePrioritario: false,
    });
  }

  return resultado;
};

export const CarroUnidosisAvanzado: React.FC<{ avisar: (m: string) => void }> = ({ avisar }) => {
  const { branding } = useMedicamentos();

  // Subvistas: Cajetines por Box, Picking Consolidado, Devolución/Altas y Acta Oficial
  const [subVista, setSubVista] = useState<"CAJETINES" | "PICKING" | "DEVOLUCION" | "ACTA">("CAJETINES");
  const [estadoTurno, setEstadoTurno] = useState<EstadoTurno>("BORRADOR");

  // Estado reactivo de los cajetines y camillas
  const [cajetines, setCajetines] = useState<CamillaBoxPaciente[]>(CAJETINES_INICIALES_AVANZADOS);

  // Estados de expansión de detalle en Picking Consolidado
  const [detallesExpandidos, setDetallesExpandidos] = useState<Record<string, boolean>>({});

  // Modal de Autenticación con MFA para validar el despacho
  const [modalMfaAbierto, setModalMfaAbierto] = useState(false);
  const [rutResponsableMfa, setRutResponsableMfa] = useState("18.923.456-2");
  const [nombreResponsableMfa, setNombreResponsableMfa] = useState("Camila Fuentes Rojas (TENS Farmacia)");
  const [passwordMfa, setPasswordMfa] = useState("");
  const [tokenMfa, setTokenMfa] = useState("");
  const [errorMfa, setErrorMfa] = useState<string | null>(null);

  // Acta de Despacho y Cierre emitida
  const [actaOficial, setActaOficial] = useState<{
    folio: string;
    fechaHora: string;
    responsable: string;
    rutResponsable: string;
    estadoTurno: EstadoTurno;
    totalDosisClinicas: number;
    totalUnidadesDespacho: number;
    totalPacientes: number;
    tokenMfaHash: string;
  } | null>(null);

  // Modal de Solicitud de Reposición a Bodega Central cuando un insumo está agotado
  const [modalReposicion, setModalReposicion] = useState<{
    abierto: boolean;
    medicamento: string;
    concentracion: string;
    boxNombre: string;
  }>({ abierto: false, medicamento: "", concentracion: "", boxNombre: "" });

  // Box activo seleccionado para el cierre de turno / alta en la vista de Devoluciones
  const [boxParaAlta, setBoxParaAlta] = useState<string>("BOX-03");

  // Registro rápido de Consumo en Urgencia / Turno en Carro Unidosis (RF-12 / RF-13)
  const [modalConsumoTurnoAbierto, setModalConsumoTurnoAbierto] = useState(false);
  const [consumoBoxId, setConsumoBoxId] = useState<string>("BOX-01");
  const [consumoDosisId, setConsumoDosisId] = useState<string>("D1-1");
  const [consumoCantidad, setConsumoCantidad] = useState<number>(1);
  const [consumoMotivo, setConsumoMotivo] = useState<string>("Administración clínica en turno de urgencia");
  const [alertasConsumoUnidosis, setAlertasConsumoUnidosis] = useState<
    {
      id: string;
      boxNombre: string;
      pacienteNombre: string;
      medicamento: string;
      concentracion: string;
      cantidadUsada: number;
      restantesEnCajetin: number;
      fechaHora: string;
    }[]
  >([]);

  const registrarConsumoTurnoUnidosis = (e: React.FormEvent) => {
    e.preventDefault();
    const boxObj = cajetines.find((c) => c.boxId === consumoBoxId);
    const dosisObj = boxObj?.dosis.find((d) => d.id === consumoDosisId);
    if (!boxObj || !dosisObj || dosisObj.dosis24h <= 0) {
      avisar("Seleccione una dosis con saldo disponible en el cajetín del paciente.");
      return;
    }

    const cant = Math.max(1, Math.min(dosisObj.dosis24h, Math.round(consumoCantidad || 1)));
    const restantes = Math.max(0, dosisObj.dosis24h - cant);

    setCajetines((prev) =>
      prev.map((c) => {
        if (c.boxId !== boxObj.boxId) return c;
        return {
          ...c,
          dosis: c.dosis.map((d) =>
            d.id === dosisObj.id
              ? { ...d, dosis24h: restantes, administradas: d.administradas + cant }
              : d
          ),
        };
      })
    );

    const hora = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
    setAlertasConsumoUnidosis((prev) => [
      {
        id: `CONS-UNI-${Date.now()}`,
        boxNombre: boxObj.boxNombre,
        pacienteNombre: boxObj.pacienteNombre,
        medicamento: dosisObj.medicamentoNombre,
        concentracion: dosisObj.concentracion,
        cantidadUsada: cant,
        restantesEnCajetin: restantes,
        fechaHora: `Hoy ${hora}`,
      },
      ...prev,
    ]);

    setModalConsumoTurnoAbierto(false);
    setConsumoCantidad(1);
    operarCarroClinicoAPI({
      tipo_carro: "CARRO_UNIDOSIS",
      codigo_carro: "CU-PROC-01",
      modo: "CONSUMO",
      motivo: `${consumoMotivo.trim()} (${boxObj.boxNombre})`,
      items: [{ nombre: dosisObj.medicamentoNombre, cantidad: cant }],
    })
      .then(() => sincronizarEstadoConBackend())
      .catch(() => undefined);
    avisar(
      `⚠ Consumo en turno registrado (-${cant} dosis de ${dosisObj.medicamentoNombre} en ${boxObj.boxNombre}). Alerta de reposición activada.`
    );
  };

  // ==========================================
  // 1. CÁLCULOS Y CONSOLIDACIÓN DE PICKING FEFO
  // ==========================================

  // Líneas consolidadas de Picking agrupadas por Fármaco + Concentración
  const lineasPickingConsolidadas = useMemo(() => {
    interface GrupoPicking {
      key: string;
      medicamentoNombre: string;
      concentracion: string;
      programa: ProgramaArsenal;
      tipoEnvase: TipoEnvase;
      unidadMedidaDespacho: string;
      totalDosisClinicas: number;
      totalUnidadesFisicasDespacho: number;
      stockBodega: number;
      stockCritico: number;
      lotesDisponibles: LoteFEFOItem[];
      desglosePorBox: {
        boxId: string;
        boxNombre: string;
        pacienteNombre: string;
        pacienteRut: string;
        dosisClinicas: number;
        unidadesFisicas: number;
        indicacion: string;
      }[];
    }

    const mapaGrupos = new Map<string, GrupoPicking>();

    for (const cajetin of cajetines) {
      for (const d of cajetin.dosis) {
        const key = `${d.medicamentoNombre}__${d.concentracion}`;
        const unidadesFisicas = calcularUnidadesDespachoFisicas(
          d.dosis24h,
          d.factorConversion,
          d.tipoEnvase
        );

        if (!mapaGrupos.has(key)) {
          mapaGrupos.set(key, {
            key,
            medicamentoNombre: d.medicamentoNombre,
            concentracion: d.concentracion,
            programa: d.programa,
            tipoEnvase: d.tipoEnvase,
            unidadMedidaDespacho: d.unidadMedidaDespacho,
            totalDosisClinicas: d.dosis24h,
            totalUnidadesFisicasDespacho: unidadesFisicas,
            stockBodega: d.stockBodega,
            stockCritico: d.stockCritico,
            lotesDisponibles: d.lotesDisponibles,
            desglosePorBox: [
              {
                boxId: cajetin.boxId,
                boxNombre: cajetin.boxNombre,
                pacienteNombre: cajetin.pacienteNombre,
                pacienteRut: cajetin.pacienteRut,
                dosisClinicas: d.dosis24h,
                unidadesFisicas,
                indicacion: d.dosisIndicada,
              },
            ],
          });
        } else {
          const item = mapaGrupos.get(key)!;
          item.totalDosisClinicas += d.dosis24h;
          item.totalUnidadesFisicasDespacho += unidadesFisicas;
          item.desglosePorBox.push({
            boxId: cajetin.boxId,
            boxNombre: cajetin.boxNombre,
            pacienteNombre: cajetin.pacienteNombre,
            pacienteRut: cajetin.pacienteRut,
            dosisClinicas: d.dosis24h,
            unidadesFisicas,
            indicacion: d.dosisIndicada,
          });
        }
      }
    }

    // Calcular la partición FEFO para cada línea consolidada
    return Array.from(mapaGrupos.values()).map((grupo) => {
      const particionFEFO = calcularParticionLotesFEFO(
        grupo.totalUnidadesFisicasDespacho,
        grupo.lotesDisponibles
      );

      return {
        ...grupo,
        particionFEFO,
        estaDivididoFEFO: particionFEFO.length > 1,
      };
    });
  }, [cajetines]);

  // Totales globales
  const totalDosisClinicasGlobal = useMemo(() => {
    return lineasPickingConsolidadas.reduce((acc, l) => acc + l.totalDosisClinicas, 0);
  }, [lineasPickingConsolidadas]);

  const totalUnidadesDespachoGlobal = useMemo(() => {
    return lineasPickingConsolidadas.reduce((acc, l) => acc + l.totalUnidadesFisicasDespacho, 0);
  }, [lineasPickingConsolidadas]);

  // Modificar dosis en una camilla / box (+1 o -1)
  const modificarDosisClinicaBox = (boxId: string, dosisId: string, delta: number) => {
    setCajetines((prev) =>
      prev.map((c) => {
        if (c.boxId !== boxId) return c;
        return {
          ...c,
          dosis: c.dosis.map((d) => {
            if (d.id !== dosisId) return d;
            const nueva = Math.max(0, d.dosis24h + delta);
            return { ...d, dosis24h: nueva };
          }),
        };
      })
    );
  };

  // Alternar expansión de desglose por paciente en la tarjeta de Picking
  const toggleDesglosePicking = (key: string) => {
    setDetallesExpandidos((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // ==========================================
  // 2. MÁQUINA DE ESTADOS Y VALIDACIÓN CON MFA
  // ==========================================

  const iniciarValidacionDespachoMFA = () => {
    setErrorMfa(null);
    setPasswordMfa("");
    setTokenMfa("");
    setModalMfaAbierto(true);
  };

  const ejecutarDespachoBodegaConMFA = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenMfa || tokenMfa.length < 6) {
      setErrorMfa("Ingrese el código Token MFA de 6 dígitos emitido por su autenticador.");
      return;
    }

    const valRut = validarRutChilenoModulo11(rutResponsableMfa);
    if (!valRut.esValido) {
      setErrorMfa(valRut.mensajeError ?? "RUT institucional inválido.");
      return;
    }

    // Descontar inventario físico de Bodega Central bajo norma FEFO
    // (En un backend real se descuenta cada lote específico asignado)

    const ahora = new Date();
    const folioGenerado = `ACTA-UNI-${ahora.getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const nuevoActa = {
      folio: folioGenerado,
      fechaHora: `${ahora.toLocaleDateString("es-CL")} ${ahora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}`,
      responsable: nombreResponsableMfa,
      rutResponsable: formatearRut(rutResponsableMfa),
      estadoTurno: "TURNO_ACTIVO" as EstadoTurno,
      totalDosisClinicas: totalDosisClinicasGlobal,
      totalUnidadesDespacho: totalUnidadesDespachoGlobal,
      totalPacientes: cajetines.length,
      tokenMfaHash: hashDemo(`${rutResponsableMfa}:${tokenMfa}:${folioGenerado}`).slice(0, 32),
    };

    setActaOficial(nuevoActa);
    setEstadoTurno("TURNO_ACTIVO");
    setModalMfaAbierto(false);

    avisar(`✔ Solicitud de Unidosis validada con MFA (${folioGenerado}). Stock descontado de Bodega Central y Turno Activo en Boxes.`);
  };

  // ==========================================
  // 3. CONCILIACIÓN DE CIERRE / ALTA / DERIVACIÓN
  // ==========================================

  const boxSeleccionadoObjeto = useMemo(() => {
    return cajetines.find((c) => c.boxId === boxParaAlta) || cajetines[0];
  }, [cajetines, boxParaAlta]);

  const actualizarConteoConciliacion = (
    dosisId: string,
    campo: "administradas" | "reingresoIntacto" | "mermaDescarte",
    valor: number
  ) => {
    setCajetines((prev) =>
      prev.map((c) => {
        if (c.boxId !== boxParaAlta) return c;
        return {
          ...c,
          dosis: c.dosis.map((d) => {
            if (d.id !== dosisId) return d;
            const nuevoVal = Math.max(0, valor);
            return { ...d, [campo]: nuevoVal };
          }),
        };
      })
    );
  };

  const procesarAltaYConciliacionBox = (nuevoEstado: "ALTA_MEDICA" | "DERIVADO_HOSPITAL") => {
    setCajetines((prev) =>
      prev.map((c) => {
        if (c.boxId !== boxParaAlta) return c;
        return {
          ...c,
          estadoPaciente: nuevoEstado,
        };
      })
    );

    const reingresosTotal = boxSeleccionadoObjeto.dosis.reduce((acc, d) => acc + d.reingresoIntacto, 0);
    const mermasTotal = boxSeleccionadoObjeto.dosis.reduce((acc, d) => acc + d.mermaDescarte, 0);

    avisar(
      `✔ Cierre procesado para ${boxSeleccionadoObjeto.boxNombre}: ${reingresosTotal} u. reingresan intactas a Bodega y ${mermasTotal} u. registradas como merma biológica REAS.`
    );
  };

  // ==========================================
  // 4. EXPORTACIÓN DE ACTA OFICIAL A PDF
  // ==========================================

  const exportarActaPDF = () => {
    if (!actaOficial) {
      avisar("Debe validar el despacho con MFA antes de imprimir el Acta Oficial.");
      return;
    }

    try {
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter" });
      const margenX = 15;
      let y = 18;

      // Encabezado Institucional
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(80, 80, 80);
      doc.text("REPÚBLICA DE CHILE · MINISTERIO DE SALUD · RED APS", margenX, y);
      y += 5;

      doc.setFontSize(13);
      doc.setTextColor(196, 18, 26);
      doc.text(`${branding.sigla} · ${branding.nombreCentro.toUpperCase()}`, margenX, y);
      y += 5;

      doc.setFontSize(9);
      doc.setTextColor(30, 30, 30);
      doc.text("SERVICIO DE URGENCIA SAPU / SAR · FARMACIA ASISTENCIAL DE PISO", margenX, y);
      y += 4;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.text("ACTA OFICIAL DE DESPACHO UNIDOSIS, TRAZABILIDAD FEFO Y CONCILIACIÓN DE TURNO", margenX, y);
      y += 6;

      doc.setDrawColor(196, 18, 26);
      doc.setLineWidth(0.6);
      doc.line(margenX, y, 200, y);
      y += 7;

      // Metadatos del Folio y Responsable
      doc.setFillColor(248, 248, 248);
      doc.roundedRect(margenX, y, 185, 24, 2, 2, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.text(`FOLIO ACTA: ${actaOficial.folio}`, margenX + 4, y + 6);
      doc.text(`FECHA Y HORA: ${actaOficial.fechaHora}`, margenX + 95, y + 6);

      doc.setFont("helvetica", "normal");
      doc.text(`RESPONSABLE TENS/QF: ${actaOficial.responsable}`, margenX + 4, y + 12);
      doc.text(`RUT RESPONSABLE: ${actaOficial.rutResponsable}`, margenX + 95, y + 12);

      doc.text(`ESTADO AUDITADO: ${actaOficial.estadoTurno}`, margenX + 4, y + 18);
      doc.text(`SELLO DE FIRMA MFA: ${actaOficial.tokenMfaHash.slice(0, 18)}...`, margenX + 95, y + 18);
      y += 29;

      // Resumen Global de Cifras
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(196, 18, 26);
      doc.text("RESUMEN ASISTENCIAL DEL TURNO (24 HORAS)", margenX, y);
      y += 5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(30, 30, 30);
      doc.text(`• Total Camillas/Boxes Atendidos: ${actaOficial.totalPacientes} pacientes en observación`, margenX, y);
      y += 4;
      doc.text(`• Total Dosis de Administración Clínica: ${actaOficial.totalDosisClinicas} administraciones`, margenX, y);
      y += 4;
      doc.text(`• Total Unidades Físicas Descontadas de Bodega: ${actaOficial.totalUnidadesDespacho} unidades físicas`, margenX, y);
      y += 7;

      // Detalle de Fármacos con FEFO Split
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(196, 18, 26);
      doc.text("DETALLE CONSOLIDADO DE PICKING CON ASIGNACIÓN FEFO Y LOTES", margenX, y);
      y += 5;

      doc.setFillColor(235, 235, 235);
      doc.rect(margenX, y, 185, 6, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      doc.text("FÁRMACO Y CONCENTRACIÓN", margenX + 2, y + 4);
      doc.text("PROGRAMA / ARSENAL", margenX + 65, y + 4);
      doc.text("DOSIS", margenX + 115, y + 4);
      doc.text("DESPACHO", margenX + 130, y + 4);
      doc.text("LOTES ASIGNADOS (FEFO)", margenX + 152, y + 4);
      y += 7;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);

      for (const linea of lineasPickingConsolidadas) {
        if (y > 240) {
          doc.addPage();
          y = 15;
        }

        doc.text(`${linea.medicamentoNombre} ${linea.concentracion}`, margenX + 2, y);
        doc.text(linea.programa.slice(0, 22), margenX + 65, y);
        doc.text(`${linea.totalDosisClinicas}`, margenX + 118, y);
        doc.text(`${linea.totalUnidadesFisicasDespacho} u.`, margenX + 132, y);

        const detalleLotesTexto = linea.particionFEFO
          .map((p) => `${p.numeroLote} (${p.cantidadAsignada}u)`)
          .join(" + ");
        doc.text(detalleLotesTexto.slice(0, 26), margenX + 152, y);
        y += 5;
      }

      y += 10;
      if (y > 240) {
        doc.addPage();
        y = 20;
      }

      // Firmas reglamentarias
      doc.setDrawColor(80, 80, 80);
      doc.line(margenX + 10, y + 15, margenX + 65, y + 15);
      doc.line(margenX + 110, y + 15, margenX + 165, y + 15);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.text("TENS Farmacia / Urgencia", margenX + 18, y + 19);
      doc.text("Químico Farmacéutico / Enfermero Jefe SAPU", margenX + 112, y + 19);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.text("Entrega y Despacho Conforme", margenX + 22, y + 23);
      doc.text("Recepción y Visación Reglamentaria", margenX + 120, y + 23);

      doc.save(`Acta_Unidosis_SAPU_${actaOficial.folio}.pdf`);
      avisar(`✔ Acta Oficial ${actaOficial.folio} descargada exitosamente en formato PDF.`);
    } catch (err) {
      console.error(err);
      window.print();
    }
  };

  return (
    <div className="space-y-6">
      {/* ============================================================== */}
      {/* ENCABEZADO Y MÁQUINA DE ESTADOS DEL TURNO UNIDOSIS               */}
      {/* ============================================================== */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#C4121A] to-[#9E0E15] text-white shadow-sm">
              <Pill size={24} aria-hidden />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-slate-900">
                  Carro Unidosis Asistencial · Servicio de Urgencia SAPU / SAR
                </h3>
                {estadoTurno === "BORRADOR" && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black text-slate-700">
                    Borrador en Preparación
                  </span>
                )}
                {estadoTurno === "TURNO_ACTIVO" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-black text-emerald-800 animate-pulse">
                    <CheckCircle2 size={13} /> Turno Activo (Stock Descontado)
                  </span>
                )}
                {estadoTurno === "CERRADO_CONCILIADO" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-black text-purple-900">
                    <Lock size={13} /> Turno Cerrado y Conciliado
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Gestión de cajetines por paciente/camilla, diferenciación de multidosis, asignación FEFO y control de mermas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const primerBox = cajetines.find((c) => c.dosis.some((d) => d.dosis24h > 0)) ?? cajetines[0];
                const primeraDosis = primerBox?.dosis.find((d) => d.dosis24h > 0) ?? primerBox?.dosis[0];
                if (primerBox) setConsumoBoxId(primerBox.boxId);
                if (primeraDosis) setConsumoDosisId(primeraDosis.id);
                setConsumoCantidad(1);
                setModalConsumoTurnoAbierto(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border-2 border-[#C4121A] bg-white px-4 py-2.5 text-xs font-black text-[#C4121A] shadow-xs hover:bg-[#FDF2F2] transition"
            >
              <Pill size={15} aria-hidden />
              <span>Consumo en Urgencia / Turno</span>
            </button>

            {estadoTurno === "BORRADOR" && (
              <button
                type="button"
                onClick={iniciarValidacionDespachoMFA}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-4 py-2.5 text-xs font-black text-white shadow-md hover:bg-[#9E0E15] transition"
              >
                <KeyRound size={16} />
                <span>Validar Despacho con MFA y Descontar Bodega</span>
              </button>
            )}

            {estadoTurno === "TURNO_ACTIVO" && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEstadoTurno("CERRADO_CONCILIADO");
                    avisar("✔ Turno cerrado y conciliado formalmente. Acta lista para archivo.");
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-purple-800 px-4 py-2.5 text-xs font-black text-white shadow-md hover:bg-purple-900 transition"
                >
                  <Lock size={16} />
                  <span>Cerrar y Conciliar Turno</span>
                </button>
                <button
                  type="button"
                  onClick={exportarActaPDF}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-xs"
                >
                  <Printer size={15} />
                  <span>Imprimir Acta Oficial</span>
                </button>
              </>
            )}

            {estadoTurno === "CERRADO_CONCILIADO" && (
              <button
                type="button"
                onClick={exportarActaPDF}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-black text-white shadow-md hover:bg-emerald-800 transition"
              >
                <Download size={16} />
                <span>Descargar Acta Cierre PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Cifras Clave del Turno */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <span className="font-bold text-slate-500">Camillas en Observación</span>
            <p className="mt-0.5 text-2xl font-black text-slate-900">{cajetines.length} Boxes</p>
            <span className="text-[10px] text-slate-400">Pacientes agudos</span>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
            <span className="font-bold text-sky-900">Dosis Clínicas 24h</span>
            <p className="mt-0.5 text-2xl font-black text-sky-950">{totalDosisClinicasGlobal} dosis</p>
            <span className="text-[10px] text-sky-700">Administraciones en box</span>
          </div>
          <div className="rounded-xl border border-[#F8C8CB] bg-[#FDF2F2] p-3">
            <span className="font-bold text-[#C4121A]">Despacho Físico Bodega</span>
            <p className="mt-0.5 text-2xl font-black text-[#C4121A]">{totalUnidadesDespachoGlobal} u.</p>
            <span className="text-[10px] text-red-700">Calculado sin sobredespacho</span>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <span className="font-bold text-amber-900">Líneas con Partición FEFO</span>
            <p className="mt-0.5 text-2xl font-black text-amber-950">
              {lineasPickingConsolidadas.filter((l) => l.estaDivididoFEFO).length} fármacos
            </p>
            <span className="text-[10px] text-amber-700">Lotes divididos por caducidad</span>
          </div>
        </div>
      </section>

      {/* Alerta Automática de Reposición por Consumo en Turno (Carro Unidosis) */}
      {alertasConsumoUnidosis.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 shadow-xs"
        >
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-black text-amber-950">
              <AlertTriangle size={18} className="text-[#C4121A]" aria-hidden />
              <span>
                Alerta de Reposición Necesaria en Carro Unidosis ({alertasConsumoUnidosis.length}{" "}
                consumo{alertasConsumoUnidosis.length === 1 ? "" : "s"} en turno)
              </span>
            </p>
            <ul className="list-disc space-y-0.5 pl-6 font-semibold text-slate-800">
              {alertasConsumoUnidosis.slice(0, 3).map((al) => (
                <li key={al.id}>
                  <strong>{al.boxNombre}</strong> ({al.pacienteNombre}): consumidas{" "}
                  <strong>{al.cantidadUsada} dosis</strong> de {al.medicamento} {al.concentracion} (
                  {al.fechaHora}). Quedan <strong>{al.restantesEnCajetin} dosis</strong> en cajetín.
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={() => {
              const ultima = alertasConsumoUnidosis[0];
              setModalReposicion({
                abierto: true,
                medicamento: ultima.medicamento,
                concentracion: ultima.concentracion,
                boxNombre: ultima.boxNombre,
              });
            }}
            className="rounded-xl bg-[#C4121A] px-4 py-2.5 text-xs font-black text-white shadow hover:bg-[#9E0E15] shrink-0"
          >
            Solicitar Reposición a Bodega
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* SELECTOR DE SUBVISTAS                                          */}
      {/* ============================================================== */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2 text-xs font-black">
        <button
          type="button"
          onClick={() => setSubVista("CAJETINES")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 transition ${
            subVista === "CAJETINES"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Bed size={16} />
          <span>Cajetines por Paciente ({cajetines.length} Camillas/Boxes)</span>
        </button>

        <button
          type="button"
          onClick={() => setSubVista("PICKING")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 transition ${
            subVista === "PICKING"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Layers size={16} />
          <span>Resumen de Insumos y Picking FEFO ({lineasPickingConsolidadas.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSubVista("DEVOLUCION")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 transition ${
            subVista === "DEVOLUCION"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <RotateCcw size={16} />
          <span>Altas, Derivaciones y Devolución de Sobrantes</span>
        </button>

        {actaOficial && (
          <button
            type="button"
            onClick={() => setSubVista("ACTA")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 transition ${
              subVista === "ACTA"
                ? "bg-purple-900 text-white shadow-sm"
                : "border border-purple-200 bg-purple-50 text-purple-900 hover:bg-purple-100"
            }`}
          >
            <FileText size={16} />
            <span>Acta Oficial de Despacho ({actaOficial.folio})</span>
          </button>
        )}
      </div>

      {/* ============================================================== */}
      {/* SUBVISTA 1: CAJETINES POR BOX Y CAMILLA + PANEL LATERAL        */}
      {/* ============================================================== */}
      {subVista === "CAJETINES" && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
          {/* Columna Izquierda: Tarjetas de Camillas / Boxes */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:col-span-8">
            {cajetines.map((cajetin) => {
              const totalDosisBox = cajetin.dosis.reduce((acc, d) => acc + d.dosis24h, 0);
              const totalUnidadesFisicasBox = cajetin.dosis.reduce(
                (acc, d) => acc + calcularUnidadesDespachoFisicas(d.dosis24h, d.factorConversion, d.tipoEnvase),
                0
              );

              return (
                <article
                  key={cajetin.boxId}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 transition hover:border-[#C4121A]/40"
                >
                  {/* Encabezado del Box */}
                  <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-black text-white">
                          {cajetin.boxId}
                        </span>
                        <h4 className="text-sm font-black text-slate-900">{cajetin.boxNombre}</h4>
                      </div>
                      <p className="text-xs font-bold text-[#1C0D0F] mt-1">{cajetin.pacienteNombre}</p>
                      <p className="text-[11px] text-slate-500">
                        RUT: <strong>{cajetin.pacienteRut}</strong> · {cajetin.edad} años
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="inline-block rounded-xl bg-red-50 border border-red-200 px-2.5 py-1 text-xs font-black text-[#C4121A]">
                        {totalDosisBox} dosis / 24h
                      </span>
                      <p className="text-[10px] text-slate-500 font-semibold mt-1">
                        {totalUnidadesFisicasBox} u. despacho
                      </p>
                    </div>
                  </div>

                  {/* Diagnóstico y Médico */}
                  <div className="rounded-xl bg-slate-50 p-2.5 text-xs text-slate-700 border border-slate-100">
                    <p className="line-clamp-1">
                      <strong className="text-slate-900">Dg:</strong> {cajetin.diagnostico}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate mt-0.5">
                      <strong>Prescriptor:</strong> {cajetin.medicoTratante}
                    </p>
                  </div>

                  {/* Lista de Medicamentos del Cajetín */}
                  <div className="space-y-3">
                    <p className="text-[11px] font-black uppercase text-slate-500">Prescripción Aguda del Cajetín:</p>
                    {cajetin.dosis.map((d) => {
                      const unidadesFisicas = calcularUnidadesDespachoFisicas(
                        d.dosis24h,
                        d.factorConversion,
                        d.tipoEnvase
                      );
                      const esMultidosis = d.tipoEnvase.startsWith("MULTIDOSIS");
                      const esAgotado = d.stockBodega === 0;
                      const esCritico = !esAgotado && d.stockBodega <= d.stockCritico;

                      return (
                        <div
                          key={d.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-2"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-black text-slate-900">{d.medicamentoNombre}</span>
                                <span className="text-slate-600 font-bold">{d.concentracion}</span>
                              </div>
                              <p className="text-[11px] text-slate-600 font-medium">
                                {d.dosisIndicada} ({d.via}) · {d.frecuencia}
                              </p>
                            </div>

                            {/* Controles + / - */}
                            <div className="flex items-center gap-1.5 shrink-0 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                              <button
                                type="button"
                                onClick={() => modificarDosisClinicaBox(cajetin.boxId, d.id, -1)}
                                className="h-6 w-6 rounded-lg bg-slate-100 font-black text-slate-700 hover:bg-slate-200 flex items-center justify-center text-xs"
                              >
                                -
                              </button>
                              <span className="w-8 text-center font-mono text-xs font-black text-[#C4121A]">
                                {d.dosis24h}
                              </span>
                              <button
                                type="button"
                                disabled={esAgotado}
                                onClick={() => modificarDosisClinicaBox(cajetin.boxId, d.id, 1)}
                                className="h-6 w-6 rounded-lg bg-slate-100 font-black text-slate-700 hover:bg-slate-200 flex items-center justify-center text-xs disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          {/* Diferenciación: Dosis de Administración vs Unidad de Despacho de Bodega */}
                          <div className="rounded-lg bg-white px-2.5 py-1.5 border border-slate-200 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                            <span className="font-semibold text-slate-600">
                              Dosis a administrar: <strong className="text-slate-900">{d.dosis24h} dosis</strong>
                            </span>
                            <span className="font-bold text-[#C4121A]">
                              Despacho Bodega:{" "}
                              <strong>
                                {unidadesFisicas} {unidadesFisicas === 1 ? d.unidadMedidaDespacho : `${unidadesFisicas} u.`}
                              </strong>
                              {esMultidosis && (
                                <span className="text-[10px] text-slate-500 font-normal block sm:inline sm:ml-1">
                                  (Envase rinde {d.factorConversion} dosis)
                                </span>
                              )}
                            </span>
                          </div>

                          {/* Programa y Semáforo de Stock de Bodega */}
                          <div className="flex flex-wrap items-center justify-between gap-1 pt-1 text-[10px]">
                            <span className="rounded bg-slate-200/80 px-2 py-0.5 font-bold text-slate-800">
                              {d.programa}
                            </span>

                            {esAgotado ? (
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-red-100 px-2 py-0.5 font-black text-red-900 flex items-center gap-1">
                                  <AlertCircle size={10} /> Stock Bodega: 0 u. (Agotado)
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setModalReposicion({
                                      abierto: true,
                                      medicamento: d.medicamentoNombre,
                                      concentracion: d.concentracion,
                                      boxNombre: cajetin.boxNombre,
                                    })
                                  }
                                  className="text-[#C4121A] font-bold underline hover:text-[#9E0E15]"
                                >
                                  Pedir reposición
                                </button>
                              </div>
                            ) : esCritico ? (
                              <span className="rounded bg-amber-100 px-2 py-0.5 font-black text-amber-900 flex items-center gap-1">
                                <AlertTriangle size={10} /> Stock Bodega: {d.stockBodega} u. (Crítico)
                              </span>
                            ) : (
                              <span className="rounded bg-emerald-100 px-2 py-0.5 font-bold text-emerald-900">
                                Bodega: {d.stockBodega} u. (Óptimo)
                              </span>
                            )}
                          </div>

                          {/* Horarios del Turno */}
                          <div className="flex items-center gap-1 text-[10px] text-slate-400">
                            <Clock size={11} />
                            <span>Horarios: {d.horarios.join(" · ")}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Columna Derecha: Resumen de Insumos Flotante (Consolidado de Picking) */}
          <div className="xl:col-span-4 xl:sticky xl:top-4">
            <div className="rounded-2xl border-2 border-[#C4121A] bg-white p-5 shadow-sm ring-1 ring-[#C4121A]/20 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="flex items-center gap-2 text-base font-black text-slate-900">
                  <ShoppingCart size={19} className="text-[#C4121A]" />
                  <span>Resumen de Insumos</span>
                </h4>
                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-black text-[#C4121A]">
                  {totalUnidadesDespachoGlobal} u. totales
                </span>
              </div>

              <p className="text-xs text-slate-600">
                Consolidado de fármacos a despachar desde Bodega Central para cubrir todos los cajetines de Urgencia en 24 horas:
              </p>

              {/* Lista Resumida de Picking */}
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                {lineasPickingConsolidadas.map((linea) => (
                  <div
                    key={linea.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-black text-slate-900">{linea.medicamentoNombre}</p>
                        <p className="text-[11px] text-slate-500 font-semibold">{linea.concentracion}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-mono text-sm font-black text-[#C4121A]">
                          {linea.totalUnidadesFisicasDespacho} u.
                        </span>
                        <p className="text-[10px] text-slate-500">{linea.totalDosisClinicas} dosis</p>
                      </div>
                    </div>

                    {/* Partición FEFO asignada */}
                    <div className="rounded-lg bg-amber-50/80 p-2 border border-amber-200/80 space-y-1 text-[11px]">
                      <span className="font-bold text-amber-950 block">Lotes FEFO Asignados:</span>
                      {linea.particionFEFO.map((p, idx) => (
                        <div key={idx} className="flex justify-between items-center text-[10px] font-mono">
                          <span className="text-amber-900 font-bold">
                            {p.numeroLote} ({p.diasParaVencer}d):
                          </span>
                          <span className="font-black text-amber-950">{p.cantidadAsignada} u.</span>
                        </div>
                      ))}
                      {linea.estaDivididoFEFO && (
                        <p className="text-[9px] font-bold text-amber-800 italic pt-0.5">
                          ⚠ Lote prioritario agotado. Se divide con siguiente lote disponible.
                        </p>
                      )}
                    </div>

                    {/* Botón para ver desglose por Box */}
                    <button
                      type="button"
                      onClick={() => toggleDesglosePicking(linea.key)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#C4121A] hover:underline"
                    >
                      <span>
                        {detallesExpandidos[linea.key] ? "Ocultar boxes" : `Ver desglose (${linea.desglosePorBox.length} boxes)`}
                      </span>
                      {detallesExpandidos[linea.key] ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>

                    {/* Desglose Expandible */}
                    {detallesExpandidos[linea.key] && (
                      <div className="rounded-lg bg-white p-2 border border-slate-200 space-y-1.5 text-[10px]">
                        {linea.desglosePorBox.map((d, i) => (
                          <div key={i} className="flex justify-between items-center border-b border-slate-100 pb-1 last:border-0 last:pb-0">
                            <div>
                              <strong className="text-slate-800">{d.boxNombre}</strong>
                              <p className="text-slate-500 truncate max-w-[150px]">{d.pacienteNombre}</p>
                            </div>
                            <span className="font-bold text-slate-700">{d.unidadesFisicas} u.</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Botón de Acción Principal */}
              {estadoTurno === "BORRADOR" ? (
                <button
                  type="button"
                  onClick={iniciarValidacionDespachoMFA}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#C4121A] py-3.5 text-xs font-black text-white shadow-md hover:bg-[#9E0E15] transition"
                >
                  <KeyRound size={16} />
                  <span>Validar Despacho con MFA</span>
                </button>
              ) : (
                <div className="rounded-xl bg-emerald-50 p-3 border border-emerald-200 text-center text-xs font-bold text-emerald-900">
                  ✔ Despacho validado y descontado. Carro en turno activo.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* SUBVISTA 2: RESUMEN DE PICKING CONSOLIDADO & FEFO EXPANDIDO    */}
      {/* ============================================================== */}
      {subVista === "PICKING" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Layers size={20} className="text-[#C4121A]" />
                <span>Hoja Consolidada de Picking y Trazabilidad FEFO (CENABAST / APS)</span>
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Consolidación de requerimientos para el TENS de farmacia. Los lotes se fraccionan automáticamente según fecha de caducidad.
              </p>
            </div>
            <button
              type="button"
              onClick={exportarActaPDF}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 shadow-xs"
            >
              <Printer size={15} />
              <span>Imprimir Hoja de Picking</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-black uppercase text-slate-700">
                  <th className="px-4 py-3">Medicamento & Concentración</th>
                  <th className="px-4 py-3">Programa / Canasta</th>
                  <th className="px-4 py-3 text-center">Dosis Clínicas</th>
                  <th className="px-4 py-3 text-center">Unidades Físicas</th>
                  <th className="px-4 py-3">Asignación FEFO (División de Lotes)</th>
                  <th className="px-4 py-3">Distribución por Box</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {lineasPickingConsolidadas.map((linea) => (
                  <tr key={linea.key} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-bold text-slate-900">
                      <span>{linea.medicamentoNombre}</span>
                      <span className="block text-[11px] font-normal text-slate-500">{linea.concentracion}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-800">
                        {linea.programa}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-bold text-slate-700">
                      {linea.totalDosisClinicas}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-[#C4121A]">
                      {linea.totalUnidadesFisicasDespacho} u.
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-1">
                        {linea.particionFEFO.map((p, idx) => (
                          <div key={idx} className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span className="rounded bg-amber-100 px-1.5 py-0.2 font-black text-amber-950">
                              {p.numeroLote}
                            </span>
                            <span className="text-slate-500">vence: {p.fechaVencimiento} ({p.diasParaVencer}d)</span>
                            <strong className="text-slate-900">→ {p.cantidadAsignada} u.</strong>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 text-[11px]">
                      {linea.desglosePorBox.map((d, i) => (
                        <div key={i}>
                          <strong>{d.boxId}:</strong> {d.unidadesFisicas} u. ({d.pacienteNombre.split(" ")[0]})
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ============================================================== */}
      {/* SUBVISTA 3: ALTAS, DERIVACIONES Y CONCILIACIÓN DE SOBRANTES     */}
      {/* ============================================================== */}
      {subVista === "DEVOLUCION" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h4 className="text-base font-black text-slate-900 flex items-center gap-2">
              <RotateCcw size={20} className="text-[#C4121A]" />
              <span>Cierre de Cajetín por Alta Médica / Derivación y Conciliación de Sobrantes</span>
            </h4>
            <p className="text-xs text-slate-600 mt-0.5">
              Al dar de alta a un paciente o derivarlo al hospital base, concilie qué fármacos se administraron, cuáles reingresan intactos a Bodega y cuáles constituyen merma.
            </p>
          </div>

          {/* Selector de Box a Cerrar */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-bold text-slate-700">Seleccionar Camilla/Box a cerrar:</label>
            <select
              value={boxParaAlta}
              onChange={(e) => setBoxParaAlta(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-900 focus:border-[#C4121A] focus:outline-none"
            >
              {cajetines.map((c) => (
                <option key={c.boxId} value={c.boxId}>
                  {c.boxNombre} — {c.pacienteNombre} ({c.estadoPaciente})
                </option>
              ))}
            </select>

            <span className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700">
              Estado: <strong>{boxSeleccionadoObjeto.estadoPaciente}</strong>
            </span>
          </div>

          {/* Tabla de Conciliación de Fármacos del Box */}
          <div className="rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-black uppercase text-slate-700">
                  <th className="px-4 py-3">Medicamento Prescrito</th>
                  <th className="px-4 py-3 text-center">Dosis Planificadas</th>
                  <th className="px-4 py-3 text-center">Dosis Administradas</th>
                  <th className="px-4 py-3 text-center">Reingreso Intacto a Bodega</th>
                  <th className="px-4 py-3 text-center">Merma Biológica / Descarte</th>
                  <th className="px-4 py-3 text-right">Lote Trazado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {boxSeleccionadoObjeto.dosis.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{d.medicamentoNombre}</p>
                      <p className="text-[11px] text-slate-500">{d.concentracion} · {d.via}</p>
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-bold text-slate-700">
                      {d.dosis24h} u.
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={d.dosis24h}
                        value={d.administradas}
                        onChange={(e) =>
                          actualizarConteoConciliacion(d.id, "administradas", parseInt(e.target.value, 10) || 0)
                        }
                        className="w-16 rounded-lg border border-slate-300 p-1 text-center font-mono font-bold text-slate-900"
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={d.dosis24h}
                        value={d.reingresoIntacto}
                        onChange={(e) =>
                          actualizarConteoConciliacion(d.id, "reingresoIntacto", parseInt(e.target.value, 10) || 0)
                        }
                        className="w-16 rounded-lg border border-emerald-300 bg-emerald-50/50 p-1 text-center font-mono font-black text-emerald-900"
                      />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={d.dosis24h}
                        value={d.mermaDescarte}
                        onChange={(e) =>
                          actualizarConteoConciliacion(d.id, "mermaDescarte", parseInt(e.target.value, 10) || 0)
                        }
                        className="w-16 rounded-lg border border-red-300 bg-red-50/50 p-1 text-center font-mono font-black text-red-900"
                      />
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {d.lotesDisponibles[0]?.numeroLote || "LOT-FEFO"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Botones de Cierre y Acciones */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <span className="text-xs text-slate-500">
              Al procesar, los reingresos se reintegran a Bodega y reducen el cálculo de reposición del siguiente turno.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => procesarAltaYConciliacionBox("ALTA_MEDICA")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-black text-white hover:bg-emerald-800 shadow-sm"
              >
                <CheckCircle2 size={15} />
                <span>Procesar Cierre por Alta a Domicilio</span>
              </button>
              <button
                type="button"
                onClick={() => procesarAltaYConciliacionBox("DERIVADO_HOSPITAL")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-black text-white hover:bg-sky-800 shadow-sm"
              >
                <Truck size={15} />
                <span>Cierre por Derivación a Hospital Base</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ============================================================== */}
      {/* SUBVISTA 4: ACTA OFICIAL DE DESPACHO                           */}
      {/* ============================================================== */}
      {subVista === "ACTA" && actaOficial && (
        <section className="rounded-2xl border border-purple-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-100 pb-4">
            <div>
              <h4 className="text-base font-black text-purple-950 flex items-center gap-2">
                <FileCheck2 size={22} className="text-purple-800" />
                <span>Acta Oficial de Despacho y Cierre de Turno SAPU ({actaOficial.folio})</span>
              </h4>
              <p className="text-xs text-slate-600">
                Documento legal foliado, visado con MFA y trazado para auditorías del Servicio de Salud y CENABAST.
              </p>
            </div>
            <button
              type="button"
              onClick={exportarActaPDF}
              className="inline-flex items-center gap-2 rounded-xl bg-purple-900 px-4 py-2 text-xs font-black text-white hover:bg-purple-950 shadow-sm"
            >
              <Download size={15} />
              <span>Descargar PDF Oficial</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-300 p-6 text-xs text-slate-800 bg-white space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-500">República de Chile · MINSAL</p>
                <h5 className="text-sm font-black text-slate-900">{branding.sigla} · {branding.nombreCentro}</h5>
                <p className="text-[11px] text-slate-600">Servicio de Urgencia SAPU / SAR · Botiquín de Piso</p>
              </div>
              <div className="text-right font-mono">
                <p className="text-sm font-black text-[#C4121A]">{actaOficial.folio}</p>
                <p className="text-[10px] text-slate-500">{actaOficial.fechaHora}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-lg">
              <div>
                <p><strong>Responsable Despacho:</strong> {actaOficial.responsable}</p>
                <p><strong>RUT:</strong> {actaOficial.rutResponsable}</p>
              </div>
              <div>
                <p><strong>Estado Auditado:</strong> {actaOficial.estadoTurno}</p>
                <p className="truncate"><strong>Firma Token Hash:</strong> {actaOficial.tokenMfaHash}</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-2 border rounded">
                <span className="text-[10px] text-slate-500 block">Pacientes en Camillas</span>
                <strong className="text-base text-slate-900">{actaOficial.totalPacientes}</strong>
              </div>
              <div className="p-2 border rounded">
                <span className="text-[10px] text-slate-500 block">Dosis Clínicas Turno</span>
                <strong className="text-base text-slate-900">{actaOficial.totalDosisClinicas}</strong>
              </div>
              <div className="p-2 border rounded">
                <span className="text-[10px] text-slate-500 block">Unidades Físicas Bodega</span>
                <strong className="text-base text-[#C4121A]">{actaOficial.totalUnidadesDespacho} u.</strong>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ============================================================== */}
      {/* MODAL: AUTENTICACIÓN CON MFA Y DESCUENTO DE BODEGA              */}
      {/* ============================================================== */}
      {modalMfaAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setModalMfaAbierto(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 text-[#C4121A]">
              <KeyRound size={22} />
              <div>
                <h3 className="text-base font-black text-slate-900">Validación de Despacho Unidosis</h3>
                <p className="text-xs text-slate-500">Autenticación en 2 Pasos (RUT + MFA de 6 dígitos)</p>
              </div>
            </div>

            <form onSubmit={ejecutarDespachoBodegaConMFA} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">RUT del TENS / Profesional Responsable</label>
                <input
                  type="text"
                  required
                  value={rutResponsableMfa}
                  onChange={(e) => setRutResponsableMfa(e.target.value)}
                  placeholder="18.923.456-2"
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-mono font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Nombre Completo y Cargo</label>
                <input
                  type="text"
                  required
                  value={nombreResponsableMfa}
                  onChange={(e) => setNombreResponsableMfa(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Contraseña Institucional CESFAM</label>
                <input
                  type="password"
                  required
                  value={passwordMfa}
                  onChange={(e) => setPasswordMfa(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  <span className="flex items-center gap-1">
                    <Smartphone size={13} className="text-[#C4121A]" /> Token MFA de 6 Dígitos (Google Authenticator)
                  </span>
                </label>
                <input
                  type="text"
                  maxLength={6}
                  required
                  value={tokenMfa}
                  onChange={(e) => setTokenMfa(e.target.value.replace(/\D/g, ""))}
                  placeholder="615678"
                  className="w-full rounded-xl border-2 border-[#C4121A] p-2.5 text-center font-mono text-base font-black tracking-widest text-[#C4121A] focus:outline-none"
                />
              </div>

              {errorMfa && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-2.5 text-xs text-red-900 font-bold">
                  ⚠ {errorMfa}
                </div>
              )}

              <div className="rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600 border border-slate-200">
                Al confirmar, se descontarán <strong>{totalUnidadesDespachoGlobal} unidades físicas</strong> de Bodega Central bajo norma FEFO y se emitirá el Acta Oficial con folio auditado.
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalMfaAbierto(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#C4121A] px-5 py-2 text-xs font-black text-white hover:bg-[#9E0E15] shadow-sm"
                >
                  Confirmar y Descontar Bodega
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: SOLICITUD DE REPOSICIÓN POR QUIEBRE DE STOCK             */}
      {/* ============================================================== */}
      {modalReposicion.abierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setModalReposicion({ abierto: false, medicamento: "", concentracion: "", boxNombre: "" })}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-2.5 border-b border-red-100 pb-3 text-red-700">
              <AlertCircle size={22} />
              <div>
                <h3 className="text-base font-black text-slate-900">Quiebre de Stock en Bodega Central</h3>
                <p className="text-xs text-slate-500">Solicitud urgente de reposición / préstamo entre botiquines</p>
              </div>
            </div>

            <div className="my-4 space-y-3 text-xs text-slate-700">
              <div className="rounded-xl bg-red-50 p-3 border border-red-200 text-red-950 space-y-1">
                <p><strong>Medicamento:</strong> {modalReposicion.medicamento} {modalReposicion.concentracion}</p>
                <p><strong>Destino Afectado:</strong> {modalReposicion.boxNombre}</p>
                <p className="font-bold">Stock Disponible en Bodega Central: 0 unidades</p>
              </div>

              <p>
                Para cubrir la terapia prescrita, puede generar una orden de reposición prioritaria a la Farmacia Central del CESFAM o autorizar un préstamo inmediato desde el botiquín del SAPU / Carro de Paro.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setModalReposicion({ abierto: false, medicamento: "", concentracion: "", boxNombre: "" })}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalReposicion({ abierto: false, medicamento: "", concentracion: "", boxNombre: "" });
                  avisar(`✔ Solicitud de Reposición Prioritaria enviada a Bodega Central para ${modalReposicion.medicamento}.`);
                }}
                className="rounded-xl bg-[#C4121A] px-4 py-2 text-xs font-black text-white hover:bg-[#9E0E15] shadow-sm"
              >
                Generar Reposición Urgente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: REGISTRAR CONSUMO EN URGENCIA / TURNO (CARRO UNIDOSIS)   */}
      {/* ============================================================== */}
      {modalConsumoTurnoAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF2F2] text-[#C4121A]">
                  <Pill size={20} aria-hidden />
                </span>
                <div>
                  <h3 className="text-base font-black text-[#1C0D0F]">
                    Registrar Consumo en Urgencia / Turno
                  </h3>
                  <p className="text-xs text-slate-500">
                    Descuenta dosis del cajetín y genera alerta de reposición para el carro
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalConsumoTurnoAbierto(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={registrarConsumoTurnoUnidosis} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="mb-1 block font-extrabold text-slate-800">
                  Camilla / Box del Paciente *
                </label>
                <select
                  value={consumoBoxId}
                  onChange={(e) => {
                    const nuevoBoxId = e.target.value;
                    setConsumoBoxId(nuevoBoxId);
                    const b = cajetines.find((x) => x.boxId === nuevoBoxId);
                    const primera = b?.dosis.find((d) => d.dosis24h > 0) ?? b?.dosis[0];
                    if (primera) setConsumoDosisId(primera.id);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                >
                  {cajetines.map((c) => (
                    <option key={c.boxId} value={c.boxId}>
                      {c.boxNombre} — {c.pacienteNombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-extrabold text-slate-800">
                  Medicamento administrado en turno *
                </label>
                <select
                  value={consumoDosisId}
                  onChange={(e) => setConsumoDosisId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                >
                  {(cajetines.find((c) => c.boxId === consumoBoxId)?.dosis ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.medicamentoNombre} {d.concentracion} — En cajetín: {d.dosis24h} dosis
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-extrabold text-slate-800">
                    Dosis administradas *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={
                      cajetines
                        .find((c) => c.boxId === consumoBoxId)
                        ?.dosis.find((d) => d.id === consumoDosisId)?.dosis24h ?? 10
                    }
                    required
                    value={consumoCantidad}
                    onChange={(e) => setConsumoCantidad(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-black text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-extrabold text-slate-800">
                    Observación clínica
                  </label>
                  <input
                    type="text"
                    value={consumoMotivo}
                    onChange={(e) => setConsumoMotivo(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-medium text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalConsumoTurnoAbierto(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#C4121A] px-5 py-2 font-black text-white shadow-sm hover:bg-[#9E0E15]"
                >
                  Confirmar Consumo y Alerta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
