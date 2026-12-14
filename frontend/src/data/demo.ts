/**
 * Estado reactivo compartido y datos de demostración para el Sistema Web de Gestión
 * de Farmacia Asistencial CESFAM (Red Pública MINSAL).
 * Sin precios ni ventas: farmacia pública asistencial 100% gratuita.
 */
import { useEffect, useState } from "react";
import {
  actualizarMedicamentoAPI,
  crearLoteCENABASTAPI,
  crearMedicamentoAPI,
  eliminarMedicamentoAPI,
  marcarMermaDestruidaISPAPI,
  obtenerCadenaFrioAPI,
  obtenerCarrosClinicosAPI,
  obtenerDispensacionesAPI,
  obtenerLibroControladosISPAPI,
  obtenerMedicamentosConLotesFEFO,
  obtenerMermasCuarentenaAPI,
  obtenerPacientesAPI,
  obtenerRecetasAPI,
  registrarBajaLoteAPI,
  registrarCadenaFrioAPI,
  registrarMermaCuarentenaAPI,
  traspasarBodegaVitrinaAPI,
} from "../services/cesfamApi";
import {
  CodigoRolRBAC,
  LoteFarmaceutico,
  MedicamentoArsenal,
  SemaforoFEFO,
  TipoControlISP,
} from "../types/cesfam";

export type Vista =
  | "inicio"
  | "dashboard"
  | "dispensacion"
  | "programas"
  | "inventario"
  | "carros"
  | "reportes_stock"
  | "productos"
  | "registros"
  | "auditoria"
  | "qf"
  | "admin";

export const ROLES: { codigo: CodigoRolRBAC; nombre: string }[] = [
  { codigo: "TECNICO", nombre: "Estudiante / Practicante" },
  { codigo: "QF", nombre: "Docente Q.F." },
  { codigo: "CLINICO", nombre: "Prescriptor" },
  { codigo: "ADMIN", nombre: "Coordinador / Admin" },
];

/**
 * Matriz RBAC alineada con `RBAC_POLICY_MATRIX` del servidor (Criterio 2.1.5.10):
 * - ADMIN supervisa dashboard, inventario, solicitudes, reportes, registros y administración,
 *   sin ejecutar dispensación clínica directa ni firmar el Libro Digital ISP exclusivo del QF.
 */
export const PERMISOS_VISTA: Record<CodigoRolRBAC, Vista[]> = {
  TECNICO: ["inicio", "dashboard", "dispensacion", "programas", "inventario", "carros", "reportes_stock", "productos", "registros"],
  QF: ["inicio", "dashboard", "dispensacion", "programas", "inventario", "carros", "reportes_stock", "productos", "registros", "auditoria", "qf"],
  CLINICO: ["inicio", "dashboard", "inventario", "carros", "productos"],
  ADMIN: ["inicio", "dashboard", "dispensacion", "programas", "inventario", "carros", "reportes_stock", "productos", "registros", "auditoria", "admin"],
};

export const semaforoDeDias = (dias: number, stock: number, critico: number): SemaforoFEFO => {
  if (stock <= critico || dias <= 0) return "ROJO";
  if (dias <= 90) return "AMARILLO";
  return "VERDE";
};

const hoy = new Date();
export const enDias = (d: number) => new Date(hoy.getTime() + d * 86400000).toISOString().slice(0, 10);

export const crearLoteDemo = (
  id: number,
  medId: number,
  nombre: string,
  num: string,
  dias: number,
  bod: number,
  vit: number
): LoteFarmaceutico => ({
  id,
  numero_lote: num,
  medicamento: medId,
  medicamento_nombre: nombre,
  codigo_cenabast: `CEN-${String(medId).padStart(4, "0")}`,
  fecha_fabricacion: enDias(dias - 700),
  fecha_vencimiento: enDias(dias),
  stock_bodega: bod,
  stock_vitrina: vit,
  stock_total: bod + vit,
  estado_lote: dias <= 0 ? "VENCIDO" : "DISPONIBLE",
  dias_para_vencer: dias,
  esta_vencido: dias <= 0,
  semaforo_vencimiento: dias <= 30 ? "ROJO" : dias <= 90 ? "AMARILLO" : "VERDE",
  es_habil_fefo: dias > 0 && bod + vit > 0,
  guia_despacho_cenabast: `GD-CEN-${202600 + id}`,
});

const med = (
  id: number,
  nombre: string,
  conc: string,
  forma: string,
  descripcion: string,
  extra: Partial<MedicamentoArsenal>,
  lotes: LoteFarmaceutico[]
): MedicamentoArsenal => ({
  id,
  codigo_cenabast: `FARMA-${String(id).padStart(4, "0")}`,
  codigo_atc: `ATC-${id}`,
  nombre_generico: nombre,
  concentracion: conc,
  forma_farmaceutica: forma,
  unidad_medida: forma,
  categoria_nombre: "Arsenal Salón Universitario",
  es_controlado: false,
  tipo_controlado: "NO_CONTROLADO",
  requiere_receta_retenida: false,
  requiere_cadena_frio: false,
  esencial_carro_paro: false,
  stock_minimo_alerta: 200,
  stock_critico_alerta: 60,
  descripcion,
  lotes,
  ...extra,
});

/** Catálogo inicial base (7 medicamentos) */
export const MEDICAMENTOS_DEMO: MedicamentoArsenal[] = [
  med(
    1,
    "Metformina Clorhidrato",
    "850 mg",
    "Comprimido",
    "Hipoglicemiante oral de primera línea para control de Diabetes Mellitus Tipo 2 (Programa GES #07).",
    { categoria_nombre: "Diabetes GES #07" },
    [
      crearLoteDemo(11, 1, "Metformina Clorhidrato", "MET-2401", 45, 300, 80),
      crearLoteDemo(12, 1, "Metformina Clorhidrato", "MET-2509", 400, 900, 120),
    ]
  ),
  med(
    2,
    "Losartán Potásico",
    "50 mg",
    "Comprimido",
    "Antihipertensivo antagonista de receptores de angiotensina II (ARA-II) para Hipertensión Arterial Primaria (GES #21).",
    { categoria_nombre: "Cardiovascular FOFAR" },
    [
      crearLoteDemo(21, 2, "Losartán Potásico", "LOS-2402", 130, 500, 100),
      crearLoteDemo(22, 2, "Losartán Potásico", "LOS-2311", -5, 25, 0),
    ]
  ),
  med(
    3,
    "Atorvastatina Cálcica",
    "20 mg",
    "Comprimido",
    "Hipolipemiante inhibidor de HMG-CoA reductasa para dislipidemia y prevención cardiovascular secundaria.",
    { categoria_nombre: "Cardiovascular FOFAR" },
    [crearLoteDemo(31, 3, "Atorvastatina Cálcica", "ATO-2403", 70, 120, 40)]
  ),
  med(
    4,
    "Insulina Humana NPH",
    "100 UI/mL",
    "Frasco Ampolla",
    "Insulina de acción intermedia para Diabetes Mellitus insulinorrequiriente. Requiere cadena de frío (2°C a 8°C).",
    { categoria_nombre: "Diabetes GES #07", requiere_cadena_frio: true, stock_critico_alerta: 40 },
    [crearLoteDemo(41, 4, "Insulina Humana NPH", "INS-2404", 200, 25, 10)]
  ),
  med(
    5,
    "Clonazepam",
    "2 mg",
    "Comprimido",
    "Benzodiacepina ansiolítica y anticonvulsivante sujeta a fiscalización D.S. 405 ISP. Exige Receta Retenida.",
    {
      categoria_nombre: "Salud Mental / Controlados ISP",
      es_controlado: true,
      tipo_controlado: "PSICOTROPICO",
      requiere_receta_retenida: true,
    },
    [
      crearLoteDemo(51, 5, "Clonazepam", "CLO-2405", 300, 150, 50),
      crearLoteDemo(52, 5, "Clonazepam", "CLO-2399", 42, 20, 10),
    ]
  ),
  med(
    6,
    "Adrenalina (Epinefrina)",
    "1 mg/mL",
    "Ampolla",
    "Catecolamina vasoactiva crítica para Carro de Paro: reanimación cardiopulmonar avanzada y shock anafiláctico.",
    { categoria_nombre: "Urgencia y Carro de Paro", esencial_carro_paro: true, stock_critico_alerta: 20 },
    [crearLoteDemo(61, 6, "Adrenalina (Epinefrina)", "ADR-2406", 25, 15, 3)]
  ),
  med(
    7,
    "Amoxicilina",
    "500 mg",
    "Cápsula",
    "Antibiótico betalactámico de amplio espectro para infecciones respiratorias agudas bacterianas en APS.",
    { categoria_nombre: "Antimicrobianos APS", stock_critico_alerta: 60 },
    [crearLoteDemo(71, 7, "Amoxicilina", "AMO-2407", 365, 0, 0)]
  ),
];

/**
 * Inyección de 20 Medicamentos Farmacéuticos Reales del Arsenal CESFAM / MINSAL / CENABAST.
 * Todos con descripción clínica real, sin precios ni atributos comerciales.
 */
export const ARSENAL_20_MEDICAMENTOS_REALES: MedicamentoArsenal[] = [
  ...MEDICAMENTOS_DEMO,
  med(
    8,
    "Paracetamol",
    "500 mg",
    "Comprimido",
    "Analgésico y antipirético de primera línea para dolor leve a moderado, artrosis GES y cuadros febriles.",
    { categoria_nombre: "Analgesia y Morbilidad" },
    [
      crearLoteDemo(81, 8, "Paracetamol", "PAR-2608", 320, 850, 220),
      crearLoteDemo(82, 8, "Paracetamol", "PAR-2502", 22, 40, 15),
    ]
  ),
  med(
    9,
    "Enalapril Maleato",
    "10 mg",
    "Comprimido",
    "Inhibidor de la enzima convertidora de angiotensina (IECA) para hipertensión arterial e insuficiencia cardíaca.",
    { categoria_nombre: "Cardiovascular FOFAR" },
    [crearLoteDemo(91, 9, "Enalapril Maleato", "ENA-2609", 190, 420, 110)]
  ),
  med(
    10,
    "Amlodipino Besilato",
    "5 mg",
    "Comprimido",
    "Bloqueador de canales de calcio dihidropiridínico para hipertensión arterial y angina crónica estable.",
    { categoria_nombre: "Cardiovascular FOFAR" },
    [crearLoteDemo(101, 10, "Amlodipino Besilato", "AML-2610", 240, 380, 90)]
  ),
  med(
    11,
    "Salbutamol Sulfato",
    "100 mcg/dosis",
    "Inhalador",
    "Broncodilatador agonista beta-2 adrenérgico de acción corta para crisis obstructiva, Asma y EPOC (Sala IRA/ERA).",
    { categoria_nombre: "Respiratorio IRA/ERA", stock_critico_alerta: 35 },
    [crearLoteDemo(111, 11, "Salbutamol Sulfato", "SAL-2611", 80, 22, 8)]
  ),
  med(
    12,
    "Budesonida Inhalador",
    "200 mcg/dosis",
    "Inhalador",
    "Corticoide inhalado de mantención para control antiinflamatorio crónico de Asma Bronquial (GES #39/#61).",
    { categoria_nombre: "Respiratorio IRA/ERA" },
    [crearLoteDemo(121, 12, "Budesonida Inhalador", "BUD-2612", 260, 140, 45)]
  ),
  med(
    13,
    "Levotiroxina Sódica",
    "100 mcg",
    "Comprimido",
    "Hormona tiroidea sintética para terapia de reemplazo en Hipotiroidismo primario (Programa GES #70).",
    { categoria_nombre: "Endocrinología GES #70" },
    [crearLoteDemo(131, 13, "Levotiroxina Sódica", "LEV-2613", 310, 500, 130)]
  ),
  med(
    14,
    "Omeprazol",
    "20 mg",
    "Cápsula",
    "Inhibidor de la bomba de protones para úlcera péptica, reflujo gastroesofágico y gastroprotección.",
    { categoria_nombre: "Gastroenterología APS" },
    [crearLoteDemo(141, 14, "Omeprazol", "OME-2614", 210, 600, 150)]
  ),
  med(
    15,
    "Sertralina Clorhidrato",
    "50 mg",
    "Comprimido",
    "Antidepresivo inhibidor selectivo de recaptación de serotonina (ISRS) para Depresión en APS (GES #34).",
    { categoria_nombre: "Salud Mental APS" },
    [crearLoteDemo(151, 15, "Sertralina Clorhidrato", "SER-2615", 280, 340, 85)]
  ),
  med(
    16,
    "Diazepam",
    "10 mg",
    "Comprimido",
    "Psicotrópico controlado D.S. 405 ISP para crisis de ansiedad severa, convulsiones agudas y sedación.",
    {
      categoria_nombre: "Salud Mental / Controlados ISP",
      es_controlado: true,
      tipo_controlado: "PSICOTROPICO",
      requiere_receta_retenida: true,
      esencial_carro_paro: true,
    },
    [crearLoteDemo(161, 16, "Diazepam", "DIA-2616", 65, 95, 35)]
  ),
  med(
    17,
    "Morfina Clorhidrato",
    "10 mg/mL",
    "Ampolla",
    "Analgésico opioide estupefaciente D.S. 404 ISP para Alivio del Dolor por Cáncer y Cuidados Paliativos (GES #04).",
    {
      categoria_nombre: "Cuidados Paliativos / Controlados ISP",
      es_controlado: true,
      tipo_controlado: "ESTUPEFACIENTE",
      requiere_receta_retenida: true,
      stock_critico_alerta: 25,
    },
    [crearLoteDemo(171, 17, "Morfina Clorhidrato", "MOR-2617", 180, 14, 6)]
  ),
  med(
    18,
    "Amiodarona Clorhidrato",
    "150 mg/3 mL",
    "Ampolla",
    "Antiarrítmico esencial en Carro de Paro para fibrilación ventricular y taquicardia ventricular sin pulso.",
    { categoria_nombre: "Urgencia y Carro de Paro", esencial_carro_paro: true, stock_critico_alerta: 15 },
    [crearLoteDemo(181, 18, "Amiodarona Clorhidrato", "AMI-2618", 195, 10, 4)]
  ),
  med(
    19,
    "Atropina Sulfato",
    "1 mg/mL",
    "Ampolla",
    "Anticolinérgico de urgencia vital en Carro de Paro para bradicardia sinusal sintomática e intoxicación colinérgica.",
    { categoria_nombre: "Urgencia y Carro de Paro", esencial_carro_paro: true, stock_critico_alerta: 15 },
    [crearLoteDemo(191, 19, "Atropina Sulfato", "ATR-2619", 250, 12, 5)]
  ),
  med(
    20,
    "Suero Fisiológico (NaCl 0,9%)",
    "500 mL",
    "Frasco",
    "Solución isotónica estéril para reposición hidroelectrolítica endovenosa y administración en Carro Unidosis.",
    { categoria_nombre: "Insumos y Soluciones Parenterales", stock_critico_alerta: 40 },
    [crearLoteDemo(201, 20, "Suero Fisiológico (NaCl 0,9%)", "SUE-2620", 380, 90, 25)]
  ),
];

// ---- Pacientes y recetas de prueba ----
export interface RecetaItem {
  medicamentoId: number;
  indicacion: string;
  cantidad: number;
}
export interface Receta {
  id: string;
  fecha: string;
  medico: string;
  programa: "GES" | "Crónicos" | "Morbilidad";
  items: RecetaItem[];
}
export interface PacienteDemo {
  rut: string;
  nombre: string;
  edad: number;
  tramo: string;
  programa: string;
  telefono?: string;
  email?: string;
  direccion?: string;
  prevision?: string;
  recetas: Receta[];
}

export const PACIENTES_DEMO: PacienteDemo[] = [
  {
    rut: "12345678-5",
    nombre: "María González Pérez",
    edad: 67,
    tramo: "FONASA A",
    programa: "Crónicos (Diabetes + HTA)",
    recetas: [
      {
        id: "RX-10231",
        fecha: enDias(-3),
        medico: "Dra. Camila Soto (Médico APS)",
        programa: "Crónicos",
        items: [
          { medicamentoId: 1, indicacion: "1 comprimido cada 12 horas con comida", cantidad: 60 },
          { medicamentoId: 2, indicacion: "1 comprimido al día en la mañana", cantidad: 30 },
        ],
      },
      {
        id: "RX-10198",
        fecha: enDias(-20),
        medico: "Dr. Felipe Rojas (Cardiólogo Interconsulta)",
        programa: "GES",
        items: [{ medicamentoId: 3, indicacion: "1 comprimido en la noche", cantidad: 30 }],
      },
    ],
  },
  {
    rut: "15678942-9",
    nombre: "Juan Carlos Tapia Morales",
    edad: 52,
    tramo: "FONASA B",
    programa: "Cardiovascular FOFAR",
    recetas: [
      {
        id: "RX-20412",
        fecha: enDias(-2),
        medico: "Dr. Carlos Rojas (Médico Cirujano APS)",
        programa: "Crónicos",
        items: [
          { medicamentoId: 9, indicacion: "1 comprimido cada 12 horas (8:00 y 20:00)", cantidad: 60 },
          { medicamentoId: 3, indicacion: "1 comprimido en la noche tras la cena", cantidad: 30 },
        ],
      },
      {
        id: "RX-20355",
        fecha: enDias(-14),
        medico: "Dra. Marcela Lagos (Medicina General)",
        programa: "Morbilidad",
        items: [{ medicamentoId: 14, indicacion: "1 cápsula en ayunas 30 minutos antes del desayuno", cantidad: 30 }],
      },
    ],
  },
  {
    rut: "9876543-3",
    nombre: "Rosa Elena Soto Valenzuela",
    edad: 74,
    tramo: "FONASA A",
    programa: "Adulto Mayor GES #70 (Hipotiroidismo)",
    recetas: [
      {
        id: "RX-30119",
        fecha: enDias(-5),
        medico: "Dra. Camila Soto (Médico APS)",
        programa: "GES",
        items: [
          { medicamentoId: 13, indicacion: "1 comprimido en ayunas estricto con un vaso de agua", cantidad: 30 },
          { medicamentoId: 8, indicacion: "1 comprimido cada 8 horas en caso de dolor articular", cantidad: 60 },
        ],
      },
      {
        id: "RX-29980",
        fecha: enDias(-25),
        medico: "Dr. Rodrigo Fuentes (Geriatría APS)",
        programa: "Crónicos",
        items: [{ medicamentoId: 10, indicacion: "1 comprimido al día en la mañana", cantidad: 30 }],
      },
    ],
  },
  {
    rut: "18234567-9",
    nombre: "Matías Ignacio Silva Castro",
    edad: 29,
    tramo: "FONASA B",
    programa: "Respiratorio Adulto Sala ERA (Asma GES #39)",
    recetas: [
      {
        id: "RX-40891",
        fecha: enDias(-1),
        medico: "Dra. Marcela Lagos (Encargada Sala ERA)",
        programa: "GES",
        items: [
          { medicamentoId: 11, indicacion: "2 inhalaciones cada 6 horas en caso de crisis obstructiva", cantidad: 2 },
          { medicamentoId: 12, indicacion: "2 inhalaciones cada 12 horas con aerocámara de mantención", cantidad: 1 },
        ],
      },
    ],
  },
  {
    rut: "7654321-6",
    nombre: "Don Pedro Alarcón Carrasco",
    edad: 81,
    tramo: "FONASA A",
    programa: "Diabetes Insulinorrequiriente GES #07 + HTA",
    recetas: [
      {
        id: "RX-50772",
        fecha: enDias(-4),
        medico: "Dr. Carlos Rojas (Médico Cirujano APS)",
        programa: "GES",
        items: [
          { medicamentoId: 4, indicacion: "28 UI en la mañana y 12 UI en la noche antes de cenar (Mantener refrigerada)", cantidad: 3 },
          { medicamentoId: 2, indicacion: "1 comprimido cada 12 horas", cantidad: 60 },
          { medicamentoId: 10, indicacion: "1 comprimido en la mañana", cantidad: 30 },
        ],
      },
    ],
  },
  {
    rut: "20123456-5",
    nombre: "Valentina Paz Herrera Muñoz",
    edad: 24,
    tramo: "FONASA B",
    programa: "Salud Mental GES #34 (Depresión Leve a Moderada)",
    recetas: [
      {
        id: "RX-60914",
        fecha: enDias(-6),
        medico: "Dr. Felipe Rojas (Equipo Salud Mental APS)",
        programa: "GES",
        items: [
          { medicamentoId: 15, indicacion: "1 comprimido al día en la mañana junto con el desayuno", cantidad: 30 },
          { medicamentoId: 14, indicacion: "1 cápsula diaria en ayunas por gastroprotección", cantidad: 30 },
        ],
      },
      {
        id: "RX-60988",
        fecha: enDias(-1),
        medico: "Dr. Felipe Rojas (Psiquiatría / Salud Mental APS)",
        programa: "GES",
        items: [
          { medicamentoId: 5, indicacion: "1/2 comprimido en la noche según indicación médica (Receta Retenida ISP)", cantidad: 30 },
        ],
      },
    ],
  },
];

export const PACIENTE_QR: PacienteDemo = PACIENTES_DEMO[0];

const CONTACTOS_INICIALES_PACIENTES: Record<
  string,
  { telefono: string; email: string; direccion: string; prevision?: string }
> = {
  "12345678-5": {
    telefono: "+56 9 8452 1983",
    email: "maria.gonzalez@correo.cl",
    direccion: "Pasaje Los Álamos #124, Población Bellavista",
    prevision: "FONASA Tramo A (Gratuidad 100%)",
  },
  "15678942-9": {
    telefono: "+56 9 7321 4455",
    email: "jctapia.morales@gmail.com",
    direccion: "Av. Las Torres #850, Sector 2",
    prevision: "FONASA Tramo B",
  },
  "9876543-3": {
    telefono: "+56 9 6123 9988",
    email: "rosa.morales74@hotmail.com",
    direccion: "Calle Balmaceda #430",
    prevision: "FONASA Tramo A",
  },
  "18234567-9": {
    telefono: "+56 9 9876 5432",
    email: "matias.silva.valle@gmail.com",
    direccion: "Pasaje Los Pinos #56",
    prevision: "FONASA Tramo B",
  },
  "7654321-6": {
    telefono: "+56 9 5544 3322",
    email: "hector.valenzuela@vtr.net",
    direccion: "Camino Real #1022",
    prevision: "FONASA Tramo A",
  },
  "20123456-5": {
    telefono: "+56 9 4433 2211",
    email: "valen.rios@outlook.cl",
    direccion: "Av. Providencia #230",
    prevision: "FONASA Tramo C",
  },
};

let _pacientesState: PacienteDemo[] = PACIENTES_DEMO.map((p) => {
  const c = CONTACTOS_INICIALES_PACIENTES[p.rut];
  return c ? { ...p, ...c } : p;
});

export const obtenerPacientesRegistrados = (): PacienteDemo[] => _pacientesState;

export const buscarPaciente = (rutNormalizado: string): PacienteDemo | null => {
  const norm = rutNormalizado.replace(/[^0-9kK]/g, "").toUpperCase();
  return (
    _pacientesState.find((p) => {
      const pNorm = p.rut.replace(/[^0-9kK]/g, "").toUpperCase();
      return pNorm === norm;
    }) ?? null
  );
};

export const registrarOCargarPacienteQR = (
  rutNormalizado: string,
  nombreOpcional?: string
): { paciente: PacienteDemo; esNuevo: boolean } => {
  const existente = buscarPaciente(rutNormalizado);
  if (existente) {
    if (nombreOpcional && nombreOpcional.trim()) {
      existente.nombre = nombreOpcional.trim();
      notificarCambios();
    }
    return { paciente: existente, esNuevo: false };
  }

  const sufijoFolio = rutNormalizado.split("-")[0].slice(-4) || "9001";
  const nuevoPaciente: PacienteDemo = {
    rut: rutNormalizado,
    nombre: nombreOpcional?.trim() || `Paciente Cédula QR (${rutNormalizado})`,
    edad: 35,
    tramo: "FONASA B",
    programa: "Morbilidad y Crónicos APS",
    recetas: [
      {
        id: `RX-${sufijoFolio}`,
        fecha: enDias(0),
        medico: "Dra. Camila Soto (Médico APS)",
        programa: "Morbilidad",
        items: [
          { medicamentoId: 8, indicacion: "1 comprimido cada 8 horas por 5 días", cantidad: 15 },
          { medicamentoId: 14, indicacion: "1 cápsula en ayunas por 30 días", cantidad: 30 },
        ],
      },
      {
        id: `RX-${sufijoFolio}-C`,
        fecha: enDias(-10),
        medico: "Dr. Felipe Rojas (Cardiólogo Interconsulta)",
        programa: "GES",
        items: [
          { medicamentoId: 3, indicacion: "1 comprimido en la noche", cantidad: 30 },
        ],
      },
    ],
  };

  _pacientesState = [nuevoPaciente, ..._pacientesState];
  notificarCambios();
  return { paciente: nuevoPaciente, esNuevo: true };
};

export const actualizarNombrePaciente = (rutNormalizado: string, nuevoNombre: string): void => {
  const norm = rutNormalizado.replace(/[^0-9kK]/g, "").toUpperCase();
  _pacientesState = _pacientesState.map((p) => {
    const pNorm = p.rut.replace(/[^0-9kK]/g, "").toUpperCase();
    if (pNorm !== norm) return p;
    return { ...p, nombre: nuevoNombre.trim() || p.nombre };
  });
  notificarCambios();
};

export const actualizarDatosCompletosPaciente = (
  rutNormalizado: string,
  datos: Partial<PacienteDemo>
): void => {
  const norm = rutNormalizado.replace(/[^0-9kK]/g, "").toUpperCase();
  _pacientesState = _pacientesState.map((p) => {
    const pNorm = p.rut.replace(/[^0-9kK]/g, "").toUpperCase();
    if (pNorm !== norm) return p;
    return {
      ...p,
      ...datos,
      nombre: datos.nombre?.trim() || p.nombre,
      telefono: datos.telefono !== undefined ? datos.telefono.trim() : p.telefono,
      email: datos.email !== undefined ? datos.email.trim() : p.email,
      direccion: datos.direccion !== undefined ? datos.direccion.trim() : p.direccion,
      tramo: datos.tramo || p.tramo,
      edad: datos.edad !== undefined && !isNaN(datos.edad) ? datos.edad : p.edad,
    };
  });
  notificarCambios();
};

export const actualizarCantidadItemReceta = (
  rutNormalizado: string,
  recetaId: string,
  medicamentoId: number,
  nuevaCantidad: number
): void => {
  const cant = Math.max(1, Math.round(nuevaCantidad || 1));
  const norm = rutNormalizado.replace(/[^0-9kK]/g, "").toUpperCase();
  _pacientesState = _pacientesState.map((p) => {
    const pNorm = p.rut.replace(/[^0-9kK]/g, "").toUpperCase();
    if (pNorm !== norm) return p;
    return {
      ...p,
      recetas: p.recetas.map((r) => {
        if (r.id !== recetaId) return r;
        return {
          ...r,
          items: r.items.map((it) =>
            it.medicamentoId === medicamentoId ? { ...it, cantidad: cant } : it
          ),
        };
      }),
    };
  });
  notificarCambios();
};

export const agregarRecetaNuevaAPaciente = (
  rutNormalizado: string,
  nuevaReceta: Receta
): void => {
  const norm = rutNormalizado.replace(/[^0-9kK]/g, "").toUpperCase();
  _pacientesState = _pacientesState.map((p) => {
    const pNorm = p.rut.replace(/[^0-9kK]/g, "").toUpperCase();
    if (pNorm !== norm) return p;
    return {
      ...p,
      recetas: [nuevaReceta, ...p.recetas.filter((r) => r.id !== nuevaReceta.id)],
    };
  });
  notificarCambios();
};

// ---- Modelos y datos iniciales de Carros Clínicos y Trazabilidad de Pedidos ----
export interface ItemCarroClinico {
  medicamentoId: number;
  nombre: string;
  concentracion: string;
  actual: number;
  requerido: number;
  dias: number;
}

export interface CarroClinicoInfo {
  id: string;
  tipo: string;
  ubicacion: string;
  responsable: string;
  sello: string;
  revision: string;
  items: ItemCarroClinico[];
}

export type EstadoPedidoCarro = "En camino" | "Aceptado" | "Cancelado";

export interface ItemPedidoCarro {
  medicamentoId: number;
  nombre: string;
  concentracion: string;
  lote: string;
  cantidad: number;
}

export interface PedidoReposicionCarro {
  id: string;
  carroId: string;
  carroNombre: string;
  fechaHora: string;
  quienProvee: string;
  solicitadoPor: string;
  motivo: string;
  estado: EstadoPedidoCarro;
  llegoAlCarro: boolean;
  fechaRecepcion?: string;
  items: ItemPedidoCarro[];
}

const CARROS_INICIALES: CarroClinicoInfo[] = [
  {
    id: "BOD-01",
    tipo: "Bodega Central Farmacia",
    ubicacion: "Almacén Central y Estanterías CESFAM",
    responsable: "Q.F. María González · TENS Camila Torres",
    sello: "BOD-CENABAST-01",
    revision: enDias(0),
    items: [
      { medicamentoId: 6, nombre: "Adrenalina (Epinefrina)", concentracion: "1 mg/mL", actual: 18, requerido: 60, dias: 25 },
      { medicamentoId: 4, nombre: "Insulina Humana NPH", concentracion: "100 UI/mL", actual: 35, requerido: 80, dias: 200 },
      { medicamentoId: 7, nombre: "Amoxicilina", concentracion: "500 mg", actual: 50, requerido: 120, dias: 365 },
    ],
  },
  {
    id: "CP-01",
    tipo: "Carro de Paro",
    ubicacion: "Box de Procedimientos y Reanimación",
    responsable: "Enf. Andrea Muñoz · Supervisa Q.F. Nataly Caamaño",
    sello: "SELLO-PARO-041",
    revision: enDias(-2),
    items: [
      { medicamentoId: 6, nombre: "Adrenalina (Epinefrina)", concentracion: "1 mg/mL", actual: 3, requerido: 10, dias: 25 },
      { medicamentoId: 18, nombre: "Amiodarona Clorhidrato", concentracion: "150 mg/3 mL", actual: 4, requerido: 6, dias: 195 },
      { medicamentoId: 19, nombre: "Atropina Sulfato", concentracion: "1 mg/mL", actual: 6, requerido: 6, dias: 250 },
    ],
  },
  {
    id: "CU-01",
    tipo: "Carro de Unidosis",
    ubicacion: "Sala de Observación y Tratamiento",
    responsable: "TENS Luis Vera · Supervisa Q.F. Nataly Caamaño",
    sello: "SELLO-UNI-118",
    revision: enDias(-1),
    items: [
      { medicamentoId: 8, nombre: "Paracetamol", concentracion: "500 mg", actual: 20, requerido: 40, dias: 320 },
      { medicamentoId: 11, nombre: "Salbutamol Sulfato", concentracion: "100 mcg/dosis", actual: 2, requerido: 5, dias: 80 },
      { medicamentoId: 20, nombre: "Suero Fisiológico (NaCl 0,9%)", concentracion: "500 mL", actual: 8, requerido: 8, dias: 380 },
    ],
  },
];

export interface ItemDispensado {
  medicamentoId: number;
  nombre: string;
  concentracion: string;
  forma: string;
  lote: string;
  cantidad: number;
  indicacion: string;
  esControladoISP?: boolean;
  tipoControlado?: TipoControlISP;
}

export interface RegistroDispensacion {
  folio: string;
  fechaHora: string;
  pacienteRut: string;
  pacienteNombre: string;
  pacienteEdad: number;
  pacienteTramo: string;
  programa: string;
  recetaId: string;
  medico: string;
  dispensadoPor: string;
  items: ItemDispensado[];
  observaciones?: string;
  quienRetira?: "TITULAR" | "TERCERO_AUTORIZADO";
  terceroRut?: string;
  terceroNombre?: string;
  terceroParentesco?: string;
  terceroDocumento?: string;
  autorizacionExcepcionalQF?: boolean;
  motivoAutorizacionQF?: string;
  estadoCuota?: "CUOTA_VIGENTE_OK" | "SOBREDISPENSACION_AUTORIZADA_QF";
  folioRetencionISP?: string;
  validadoPorQF?: string;
}

const DISPENSACIONES_INICIALES: RegistroDispensacion[] = [
  {
    folio: "20261019-4587",
    fechaHora: `${enDias(0)} 08:45`,
    pacienteRut: "12345678-5",
    pacienteNombre: "María González Pérez",
    pacienteEdad: 67,
    pacienteTramo: "FONASA A",
    programa: "Crónicos (Diabetes + HTA)",
    recetaId: "RX-10231",
    medico: "Dra. Camila Soto (Médico APS)",
    dispensadoPor: "María González (Químico Farmacéutico)",
    quienRetira: "TITULAR",
    items: [
      { medicamentoId: 1, nombre: "Metformina Clorhidrato", concentracion: "850 mg", forma: "Comprimido", lote: "MET-2401", cantidad: 60, indicacion: "1 comprimido cada 12 horas con comida" },
      { medicamentoId: 2, nombre: "Losartán Potásico", concentracion: "50 mg", forma: "Comprimido", lote: "LOS-2402", cantidad: 30, indicacion: "1 comprimido al día en la mañana" },
    ],
    observaciones: "Paciente retira con carnet de identidad. Control cardiovascular en 30 días.",
  },
  {
    folio: "20261019-4512",
    fechaHora: `${enDias(0)} 09:20`,
    pacienteRut: "15678942-9",
    pacienteNombre: "Juan Carlos Tapia Morales",
    pacienteEdad: 52,
    pacienteTramo: "FONASA B",
    programa: "Cardiovascular FOFAR",
    recetaId: "RX-20412",
    medico: "Dr. Carlos Rojas (Médico Cirujano APS)",
    dispensadoPor: "Camila Torres (Técnico en Farmacia)",
    quienRetira: "TITULAR",
    items: [
      { medicamentoId: 9, nombre: "Enalapril Maleato", concentracion: "10 mg", forma: "Comprimido", lote: "ENA-2609", cantidad: 60, indicacion: "1 comprimido cada 12 horas (8:00 y 20:00)" },
      { medicamentoId: 3, nombre: "Atorvastatina Cálcica", concentracion: "20 mg", forma: "Comprimido", lote: "ATO-2403", cantidad: 30, indicacion: "1 comprimido en la noche tras la cena" },
    ],
    observaciones: "Se refuerza importancia de adherencia a terapia antihipertensiva.",
  },
  {
    folio: "20261018-4390",
    fechaHora: `${enDias(-1)} 11:30`,
    pacienteRut: "9876543-3",
    pacienteNombre: "Rosa Elena Soto Valenzuela",
    pacienteEdad: 74,
    pacienteTramo: "FONASA A",
    programa: "Adulto Mayor GES #70 (Hipotiroidismo)",
    recetaId: "RX-30119",
    medico: "Dra. Camila Soto (Médico APS)",
    dispensadoPor: "Camila Torres (Técnico en Farmacia)",
    quienRetira: "TERCERO_AUTORIZADO",
    terceroNombre: "Patricia Valenzuela Soto",
    terceroRut: "17.452.190-3",
    terceroParentesco: "Hija",
    terceroDocumento: "Poder Simple Firmado + Cédula Física Paciente",
    items: [
      { medicamentoId: 13, nombre: "Levotiroxina Sódica", concentracion: "100 mcg", forma: "Comprimido", lote: "LEV-2613", cantidad: 30, indicacion: "1 comprimido en ayunas estricto con un vaso de agua" },
      { medicamentoId: 8, nombre: "Paracetamol", concentracion: "500 mg", forma: "Comprimido", lote: "PAR-2608", cantidad: 60, indicacion: "1 comprimido cada 8 horas en caso de dolor articular" },
    ],
    observaciones: "Retira hija debidamente autorizada con poder simple y cédula física.",
  },
  {
    folio: "20261018-4288",
    fechaHora: `${enDias(-1)} 15:10`,
    pacienteRut: "7654321-6",
    pacienteNombre: "Don Pedro Alarcón Carrasco",
    pacienteEdad: 81,
    pacienteTramo: "FONASA A",
    programa: "Diabetes Insulinorrequiriente GES #07 + HTA",
    recetaId: "RX-50772",
    medico: "Dr. Carlos Rojas (Médico Cirujano APS)",
    dispensadoPor: "María González (Químico Farmacéutico)",
    quienRetira: "TITULAR",
    items: [
      { medicamentoId: 4, nombre: "Insulina Humana NPH", concentracion: "100 UI/mL", forma: "Frasco Ampolla", lote: "INS-2404", cantidad: 3, indicacion: "28 UI mañana y 12 UI noche (Mantener refrigerada)" },
      { medicamentoId: 2, nombre: "Losartán Potásico", concentracion: "50 mg", forma: "Comprimido", lote: "LOS-2402", cantidad: 60, indicacion: "1 comprimido cada 12 horas" },
    ],
    observaciones: "Se verifica cadena de frío (entrega en bolsa isotérmica con gel refrigerante).",
  },
  {
    folio: "20261017-4105",
    fechaHora: `${enDias(-2)} 10:15`,
    pacienteRut: "20123456-5",
    pacienteNombre: "Valentina Paz Herrera Muñoz",
    pacienteEdad: 24,
    pacienteTramo: "FONASA B",
    programa: "Salud Mental GES #34 (Depresión)",
    recetaId: "RX-60914",
    medico: "Dr. Felipe Rojas (Equipo Salud Mental APS)",
    dispensadoPor: "Camila Torres (Técnico en Farmacia)",
    quienRetira: "TITULAR",
    items: [
      { medicamentoId: 15, nombre: "Sertralina Clorhidrato", concentracion: "50 mg", forma: "Comprimido", lote: "SER-2615", cantidad: 30, indicacion: "1 comprimido al día en la mañana" },
      { medicamentoId: 14, nombre: "Omeprazol", concentracion: "20 mg", forma: "Cápsula", lote: "OME-2614", cantidad: 30, indicacion: "1 cápsula diaria en ayunas" },
    ],
    observaciones: "Entrega conforme mensual Programa Salud Mental.",
  },
];

const PEDIDOS_CARRO_INICIALES: PedidoReposicionCarro[] = [
  {
    id: "PED-CP01-901",
    carroId: "CP-01",
    carroNombre: "Carro de Paro · CP-01",
    fechaHora: `${enDias(0)} 09:15`,
    quienProvee: "Bodega Central Farmacia CESFAM · Despacha Q.F. Nataly Caamaño",
    solicitadoPor: "Enf. Andrea Muñoz (Personal Clínico)",
    motivo: "Reposición urgente post Código Azul en Box Reanimación",
    estado: "En camino",
    llegoAlCarro: false,
    items: [
      { medicamentoId: 6, nombre: "Adrenalina (Epinefrina)", concentracion: "1 mg/mL", lote: "ADR-2406 (FEFO)", cantidad: 7 },
      { medicamentoId: 18, nombre: "Amiodarona Clorhidrato", concentracion: "150 mg/3 mL", lote: "AMI-2618 (FEFO)", cantidad: 2 },
    ],
  },
  {
    id: "PED-CU01-884",
    carroId: "CU-01",
    carroNombre: "Carro de Unidosis · CU-01",
    fechaHora: `${enDias(-1)} 16:40`,
    quienProvee: "Bodega Central Farmacia CESFAM · Despacha TENS Camila Fuentes",
    solicitadoPor: "TENS Luis Vera (Sala de Observación)",
    motivo: "Refuerzo de analgesia y broncodilatadores jornada diurna",
    estado: "Aceptado",
    llegoAlCarro: true,
    fechaRecepcion: `${enDias(-1)} 17:05`,
    items: [
      { medicamentoId: 8, nombre: "Paracetamol", concentracion: "500 mg", lote: "PAR-2608 (FEFO)", cantidad: 20 },
      { medicamentoId: 11, nombre: "Salbutamol Sulfato", concentracion: "100 mcg/dosis", lote: "SAL-2611 (FEFO)", cantidad: 3 },
    ],
  },
  {
    id: "PED-CP01-850",
    carroId: "CP-01",
    carroNombre: "Carro de Paro · CP-01",
    fechaHora: `${enDias(-2)} 11:20`,
    quienProvee: "Droguería Central SSM / CENABAST",
    solicitadoPor: "Enf. Rodrigo Silva (Urgencia SAPU)",
    motivo: "Solicitud duplicada post entrega de turno",
    estado: "Cancelado",
    llegoAlCarro: false,
    items: [
      { medicamentoId: 6, nombre: "Adrenalina (Epinefrina)", concentracion: "1 mg/mL", lote: "ADR-2406", cantidad: 5 },
      { medicamentoId: 19, nombre: "Atropina Sulfato", concentracion: "1 mg/mL", lote: "ATR-2619", cantidad: 4 },
    ],
  },
  {
    id: "PED-CP01-792",
    carroId: "CP-01",
    carroNombre: "Carro de Paro · CP-01",
    fechaHora: `${enDias(-3)} 14:10`,
    quienProvee: "Bodega Central Farmacia CESFAM · Despacha Q.F. Nataly Caamaño",
    solicitadoPor: "Enf. Andrea Muñoz (Personal Clínico)",
    motivo: "Reposición programada semanal",
    estado: "Aceptado",
    llegoAlCarro: true,
    fechaRecepcion: `${enDias(-3)} 14:38`,
    items: [
      { medicamentoId: 18, nombre: "Amiodarona Clorhidrato", concentracion: "150 mg/3 mL", lote: "AMI-2618", cantidad: 3 },
    ],
  },
  {
    id: "PED-CU01-710",
    carroId: "CU-01",
    carroNombre: "Carro de Unidosis · CU-01",
    fechaHora: `${enDias(-5)} 10:05`,
    quienProvee: "Laboratorio Chile S.A.",
    solicitadoPor: "TENS Luis Vera (Sala de Observación)",
    motivo: "Pedido rechazado por no contar con guía de despacho visada",
    estado: "Cancelado",
    llegoAlCarro: false,
    items: [
      { medicamentoId: 8, nombre: "Paracetamol", concentracion: "500 mg", lote: "PAR-2608", cantidad: 50 },
    ],
  },
];

// ==============================================================================
// STORE REACTIVO GLOBAL EN MEMORIA (Sincroniza CRUD, Recetas y Carros Clínicos)
// ==============================================================================
const MEDS_PERSIST_KEY = "cesfam_meds_estado_v2";

function leerMedsPersistidos(): MedicamentoArsenal[] | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.localStorage.getItem(MEDS_PERSIST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed as MedicamentoArsenal[];
  } catch {
    // ignore
  }
  return null;
}

function guardarMedsPersistidos(meds: MedicamentoArsenal[]): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(MEDS_PERSIST_KEY, JSON.stringify(meds));
    }
  } catch {
    // ignore
  }
}

let _medsState: MedicamentoArsenal[] = leerMedsPersistidos() ?? [...ARSENAL_20_MEDICAMENTOS_REALES];
let _origenState: "demo" | "api" = "demo";
let _carrosState: CarroClinicoInfo[] = [...CARROS_INICIALES];
let _pedidosState: PedidoReposicionCarro[] = [...PEDIDOS_CARRO_INICIALES];
let _dispensacionesState: RegistroDispensacion[] = [...DISPENSACIONES_INICIALES];
let _apiConsultada = false;

const _listeners = new Set<() => void>();
const notificarCambios = () => _listeners.forEach((fn) => fn());

export function registrarDispensacionEnHistorial(disp: RegistroDispensacion): void {
  _dispensacionesState = [disp, ..._dispensacionesState];
  notificarCambios();
}

export interface NuevoMedicamentoInput {
  nombre_generico: string;
  concentracion: string;
  forma_farmaceutica: string;
  categoria_nombre: string;
  descripcion: string;
  codigo_cenabast?: string;
  foto_url?: string;
  stock_bodega: number;
  stock_vitrina: number;
  dias_para_vencer: number;
  stock_critico_alerta: number;
  es_controlado: boolean;
  tipo_controlado: TipoControlISP;
  esencial_carro_paro: boolean;
  requiere_cadena_frio: boolean;
}

export function inyectar20MedicamentosReales(): number {
  const mapaExistentes = new Map(_medsState.map((m) => [m.nombre_generico.toLowerCase(), m]));
  const fusionados: MedicamentoArsenal[] = [..._medsState];
  let agregados = 0;

  for (const prod of ARSENAL_20_MEDICAMENTOS_REALES) {
    const clave = prod.nombre_generico.toLowerCase();
    if (!mapaExistentes.has(clave)) {
      fusionados.push({
        ...prod,
        lotes: prod.lotes.map((l) => ({ ...l })),
      });
      agregados++;
    } else {
      // Asegura que tenga su descripción clínica actualizada
      const actual = mapaExistentes.get(clave)!;
      if (!actual.descripcion) {
        actual.descripcion = prod.descripcion;
      }
    }
  }

  _medsState = [...fusionados];
  notificarCambios();
  return agregados;
}

export function crearMedicamentoCRUD(input: NuevoMedicamentoInput): MedicamentoArsenal {
  const nuevoId = _medsState.reduce((max, m) => Math.max(max, m.id), 0) + 1;
  const prefijo = input.nombre_generico.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase() || "MED";
  const loteInicial = crearLoteDemo(
    nuevoId * 10 + 1,
    nuevoId,
    input.nombre_generico,
    `${prefijo}-${2600 + nuevoId}`,
    Math.max(1, input.dias_para_vencer),
    Math.max(0, input.stock_bodega),
    Math.max(0, input.stock_vitrina)
  );

  const nuevo: MedicamentoArsenal = {
    id: nuevoId,
    codigo_cenabast: input.codigo_cenabast?.trim() || `FARMA-${String(nuevoId).padStart(4, "0")}`,
    codigo_atc: `ATC-${nuevoId}`,
    nombre_generico: input.nombre_generico.trim(),
    concentracion: input.concentracion.trim(),
    forma_farmaceutica: input.forma_farmaceutica.trim() || "Comprimido",
    unidad_medida: input.forma_farmaceutica.trim() || "Comprimido",
    categoria_nombre: input.categoria_nombre.trim() || "Arsenal Salón Universitario",
    descripcion: input.descripcion.trim() || "Medicamento del inventario del salón de práctica universitario.",
    foto_url: input.foto_url || undefined,
    es_controlado: input.es_controlado,
    tipo_controlado: input.es_controlado ? input.tipo_controlado : "NO_CONTROLADO",
    requiere_receta_retenida: input.es_controlado,
    requiere_cadena_frio: input.requiere_cadena_frio,
    esencial_carro_paro: input.esencial_carro_paro,
    stock_minimo_alerta: Math.max(input.stock_critico_alerta * 2, 100),
    stock_critico_alerta: Math.max(1, input.stock_critico_alerta),
    lotes: [loteInicial],
  };

  _medsState = [nuevo, ..._medsState];
  notificarCambios();

  crearMedicamentoAPI({
    codigo_cenabast: nuevo.codigo_cenabast,
    codigo_atc: nuevo.codigo_atc,
    nombre_generico: nuevo.nombre_generico,
    concentracion: nuevo.concentracion,
    forma_farmaceutica: nuevo.forma_farmaceutica,
    unidad_medida: nuevo.unidad_medida,
    categoria_nombre_input: nuevo.categoria_nombre,
    es_controlado: nuevo.es_controlado,
    tipo_controlado: nuevo.tipo_controlado,
    requiere_cadena_frio: nuevo.requiere_cadena_frio,
    esencial_carro_paro: nuevo.esencial_carro_paro,
    stock_minimo_alerta: nuevo.stock_minimo_alerta,
    stock_critico_alerta: nuevo.stock_critico_alerta,
    stock_bodega_inicial: Math.max(0, input.stock_bodega),
    stock_vitrina_inicial: Math.max(0, input.stock_vitrina),
    dias_para_vencer_inicial: Math.max(1, input.dias_para_vencer),
    numero_lote_inicial: loteInicial.numero_lote,
  })
    .then((creadoApi) => {
      _medsState = _medsState.map((m) =>
        m.id === nuevoId
          ? {
              ...creadoApi,
              descripcion: nuevo.descripcion,
              foto_url: nuevo.foto_url,
            }
          : m
      );
      notificarCambios();
    })
    .catch(() => undefined);

  return nuevo;
}

export function actualizarMedicamentoCRUD(id: number, input: NuevoMedicamentoInput): void {
  _medsState = _medsState.map((m) => {
    if (m.id !== id) return m;
    const idxHabil = m.lotes.findIndex((l) => l.dias_para_vencer > 0 && (!l.estado_lote || l.estado_lote === "DISPONIBLE"));
    const idxTarget = idxHabil >= 0 ? idxHabil : 0;
    const loteBase =
      m.lotes[idxTarget] ??
      crearLoteDemo(
        id * 10 + 1,
        id,
        input.nombre_generico,
        `LOT-${id}`,
        input.dias_para_vencer,
        input.stock_bodega,
        input.stock_vitrina
      );
    const dias = Math.max(1, input.dias_para_vencer);
    const bod = Math.max(0, input.stock_bodega);
    const vit = Math.max(0, input.stock_vitrina);
    const loteActualizado: LoteFarmaceutico = {
      ...loteBase,
      medicamento_nombre: input.nombre_generico.trim(),
      dias_para_vencer: dias,
      esta_vencido: false,
      estado_lote: "DISPONIBLE",
      es_habil_fefo: bod + vit > 0,
      fecha_vencimiento: enDias(dias),
      stock_bodega: bod,
      stock_vitrina: vit,
      stock_total: bod + vit,
      semaforo_vencimiento: dias <= 30 ? "ROJO" : dias <= 90 ? "AMARILLO" : "VERDE",
    };

    const nuevosLotes =
      m.lotes.length > 0
        ? m.lotes.map((l, idx) => (idx === idxTarget ? loteActualizado : l))
        : [loteActualizado];

    return {
      ...m,
      codigo_cenabast: input.codigo_cenabast?.trim() || m.codigo_cenabast,
      nombre_generico: input.nombre_generico.trim(),
      concentracion: input.concentracion.trim(),
      forma_farmaceutica: input.forma_farmaceutica.trim(),
      categoria_nombre: input.categoria_nombre.trim(),
      descripcion: input.descripcion.trim(),
      foto_url: input.foto_url !== undefined ? input.foto_url : m.foto_url,
      stock_critico_alerta: Math.max(1, input.stock_critico_alerta),
      es_controlado: input.es_controlado,
      tipo_controlado: input.es_controlado ? input.tipo_controlado : "NO_CONTROLADO",
      requiere_receta_retenida: input.es_controlado,
      esencial_carro_paro: input.esencial_carro_paro,
      requiere_cadena_frio: input.requiere_cadena_frio,
      lotes: nuevosLotes,
    };
  });
  guardarMedsPersistidos(_medsState);
  notificarCambios();

  actualizarMedicamentoAPI(id, {
    ...(input.codigo_cenabast ? { codigo_cenabast: input.codigo_cenabast.trim() } : {}),
    nombre_generico: input.nombre_generico.trim(),
    concentracion: input.concentracion.trim(),
    forma_farmaceutica: input.forma_farmaceutica.trim(),
    categoria_nombre_input: input.categoria_nombre.trim(),
    stock_critico_alerta: Math.max(1, input.stock_critico_alerta),
    es_controlado: input.es_controlado,
    tipo_controlado: input.es_controlado ? input.tipo_controlado : "NO_CONTROLADO",
    esencial_carro_paro: input.esencial_carro_paro,
    requiere_cadena_frio: input.requiere_cadena_frio,
    stock_bodega_inicial: Math.max(0, input.stock_bodega),
    stock_vitrina_inicial: Math.max(0, input.stock_vitrina),
    dias_para_vencer_inicial: Math.max(1, input.dias_para_vencer),
  }).catch(() => undefined);
}

export function eliminarMedicamentoCRUD(id: number): void {
  _medsState = _medsState.filter((m) => m.id !== id);
  notificarCambios();
  eliminarMedicamentoAPI(id).catch(() => undefined);
}

export function recepcionarNuevoLoteCRUD(input: {
  medicamentoId: number;
  numeroLote: string;
  fechaFabricacion: string;
  fechaVencimiento: string;
  stockBodega: number;
  stockVitrina: number;
  guiaDespacho?: string;
}): LoteFarmaceutico | null {
  const medTarget = _medsState.find((m) => m.id === input.medicamentoId);
  if (!medTarget) return null;
  const dias = Math.round(
    (new Date(input.fechaVencimiento).getTime() - new Date().getTime()) / 86400000
  );
  const loteLocal: LoteFarmaceutico = {
    id: Date.now(),
    numero_lote: input.numeroLote.trim().toUpperCase(),
    medicamento: medTarget.id,
    medicamento_nombre: medTarget.nombre_generico,
    codigo_cenabast: medTarget.codigo_cenabast,
    fecha_fabricacion: input.fechaFabricacion,
    fecha_vencimiento: input.fechaVencimiento,
    stock_bodega: Math.max(0, input.stockBodega),
    stock_vitrina: Math.max(0, input.stockVitrina),
    stock_total: Math.max(0, input.stockBodega) + Math.max(0, input.stockVitrina),
    estado_lote: dias <= 0 ? "VENCIDO" : "DISPONIBLE",
    dias_para_vencer: dias,
    esta_vencido: dias <= 0,
    semaforo_vencimiento: dias <= 30 ? "ROJO" : dias <= 90 ? "AMARILLO" : "VERDE",
    es_habil_fefo: dias > 0 && input.stockBodega + input.stockVitrina > 0,
    guia_despacho_cenabast: input.guiaDespacho?.trim() || "GD-CENABAST-2026",
  };

  _medsState = _medsState.map((m) =>
    m.id === medTarget.id
      ? {
          ...m,
          lotes: [...m.lotes, loteLocal].sort((a, b) => a.dias_para_vencer - b.dias_para_vencer),
        }
      : m
  );
  notificarCambios();

  crearLoteCENABASTAPI({
    medicamento: medTarget.id,
    numero_lote: loteLocal.numero_lote,
    fecha_fabricacion: input.fechaFabricacion,
    fecha_vencimiento: input.fechaVencimiento,
    stock_bodega: loteLocal.stock_bodega,
    stock_vitrina: loteLocal.stock_vitrina,
    guia_despacho_cenabast: loteLocal.guia_despacho_cenabast,
  })
    .then(() => sincronizarEstadoConBackend())
    .catch(() => undefined);

  return loteLocal;
}

export function ajustarStockMedicamentoCRUD(id: number, deltaBodega: number, deltaVitrina: number): void {
  _medsState = _medsState.map((m) => {
    if (m.id !== id) return m;
    const esReposicion = deltaBodega > 0 || deltaVitrina > 0;
    const idxHabil = m.lotes.findIndex(
      (l) => l.dias_para_vencer > 0 && !l.esta_vencido && (!l.estado_lote || l.estado_lote === "DISPONIBLE")
    );

    if (m.lotes.length === 0 || (esReposicion && idxHabil < 0)) {
      const prefijo = m.nombre_generico.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase() || "MED";
      const nuevoLote = crearLoteDemo(
        Date.now(),
        m.id,
        m.nombre_generico,
        `${prefijo}-${2600 + m.id}`,
        365,
        Math.max(0, deltaBodega),
        Math.max(0, deltaVitrina)
      );
      return { ...m, lotes: [nuevoLote, ...m.lotes] };
    }

    const idxTarget = idxHabil >= 0 ? idxHabil : 0;
    const objetivo = m.lotes[idxTarget];
    const bod = Math.max(0, objetivo.stock_bodega + deltaBodega);
    const vit = Math.max(0, objetivo.stock_vitrina + deltaVitrina);
    const loteMod: LoteFarmaceutico = {
      ...objetivo,
      stock_bodega: bod,
      stock_vitrina: vit,
      stock_total: bod + vit,
      es_habil_fefo: objetivo.dias_para_vencer > 0 && !objetivo.esta_vencido && bod + vit > 0,
    };
    return {
      ...m,
      lotes: m.lotes.map((l, idx) => (idx === idxTarget ? loteMod : l)),
    };
  });
  guardarMedsPersistidos(_medsState);
  notificarCambios();
}

/**
 * Determina si un lote farmacéutico está vigente y habilitado sanitariamente para despacho FEFO
 * (excluye lotes vencidos, en cuarentena, en devolución o reservados para donación).
 */
export const esLoteHabilDispensacion = (lote: LoteFarmaceutico): boolean =>
  lote.dias_para_vencer > 0 &&
  !lote.esta_vencido &&
  (!lote.estado_lote || lote.estado_lote === "DISPONIBLE");

/**
 * Descuenta unidades dispensadas en tiempo real respetando estrictamente orden FEFO:
 * consume desde `stock_vitrina` de los lotes hábiles vigentes más próximos a vencer.
 * Por defecto NO descuenta desde Bodega Central ni permite dispensar sin stock suficiente,
 * retornando `false` sin mutar el inventario si las existencias hábiles no cubren la entrega.
 */
export function descontarStockDispensacionFEFO(
  id: number,
  cantidad: number,
  opciones?: { permitirRespaldoBodega?: boolean }
): boolean {
  let pendiente = Math.max(0, Math.round(cantidad));
  if (pendiente <= 0) return false;

  const medObjetivo = _medsState.find((m) => m.id === id);
  if (!medObjetivo || medObjetivo.lotes.length === 0) return false;

  const permitirBodega = Boolean(opciones?.permitirRespaldoBodega);
  const lotesHabiles = medObjetivo.lotes.filter(esLoteHabilDispensacion);
  const stockDisponible = lotesHabiles.reduce(
    (sum, l) => sum + l.stock_vitrina + (permitirBodega ? l.stock_bodega : 0),
    0
  );

  if (stockDisponible < pendiente) {
    return false;
  }

  _medsState = _medsState.map((m) => {
    if (m.id !== id || m.lotes.length === 0) return m;

    const indicesOrdenados = m.lotes
      .map((l, idx) => ({ l, idx }))
      .sort((a, b) => {
        const aHabil = esLoteHabilDispensacion(a.l) ? 0 : 1;
        const bHabil = esLoteHabilDispensacion(b.l) ? 0 : 1;
        if (aHabil !== bHabil) return aHabil - bHabil;
        return a.l.dias_para_vencer - b.l.dias_para_vencer;
      })
      .map((x) => x.idx);

    const nuevosLotes = m.lotes.map((l) => ({ ...l }));

    // 1. Consumir desde vitrina en orden FEFO únicamente sobre lotes hábiles vigentes
    for (const idx of indicesOrdenados) {
      if (pendiente <= 0) break;
      const lote = nuevosLotes[idx];
      if (!esLoteHabilDispensacion(lote) || lote.stock_vitrina <= 0) continue;
      const usar = Math.min(lote.stock_vitrina, pendiente);
      lote.stock_vitrina -= usar;
      lote.stock_total = lote.stock_bodega + lote.stock_vitrina;
      pendiente -= usar;
    }

    // 2. Respaldo desde bodega SOLO si fue autorizado explícitamente
    if (permitirBodega && pendiente > 0) {
      for (const idx of indicesOrdenados) {
        if (pendiente <= 0) break;
        const lote = nuevosLotes[idx];
        if (!esLoteHabilDispensacion(lote) || lote.stock_bodega <= 0) continue;
        const usar = Math.min(lote.stock_bodega, pendiente);
        lote.stock_bodega -= usar;
        lote.stock_total = lote.stock_bodega + lote.stock_vitrina;
        pendiente -= usar;
      }
    }

    return { ...m, lotes: nuevosLotes };
  });

  notificarCambios();
  return pendiente === 0;
}

/**
 * Traspasa stock de Bodega Central a Vitrina de Atención aplicando estrictamente la regla FEFO:
 * consume prioritariamente las cajas del lote vigente hábil que vence más pronto. Si se agota, continúa con
 * el siguiente lote con vencimiento más cercano, previniendo mermas y vencimientos en estantería.
 */
export function traspasarStockBodegaAVitrinaFEFO(
  medicamentoId: number,
  cantidad: number
): {
  movidas: number;
  lotesImpactados: { lote: string; cantidad: number; dias: number; fechaVenc: string }[];
} {
  let restante = Math.max(0, cantidad);
  const impacto: { lote: string; cantidad: number; dias: number; fechaVenc: string }[] = [];

  _medsState = _medsState.map((m) => {
    if (m.id !== medicamentoId || m.lotes.length === 0) return m;

    // Ordenar lotes estrictamente bajo regla FEFO (menor cantidad de días para vencer primero)
    const lotesOrdenados = [...m.lotes].sort((a, b) => a.dias_para_vencer - b.dias_para_vencer);

    const lotesModificados = lotesOrdenados.map((lote) => {
      if (restante <= 0 || !esLoteHabilDispensacion(lote) || lote.stock_bodega <= 0) return lote;

      const aMover = Math.min(restante, lote.stock_bodega);
      restante -= aMover;
      impacto.push({
        lote: lote.numero_lote,
        cantidad: aMover,
        dias: lote.dias_para_vencer,
        fechaVenc: lote.fecha_vencimiento,
      });

      const nuevoBod = lote.stock_bodega - aMover;
      const nuevoVit = lote.stock_vitrina + aMover;

      return {
        ...lote,
        stock_bodega: nuevoBod,
        stock_vitrina: nuevoVit,
        stock_total: nuevoBod + nuevoVit,
      };
    });

    return {
      ...m,
      lotes: lotesModificados,
    };
  });

  notificarCambios();
  if (cantidad - restante > 0) {
    traspasarBodegaVitrinaAPI(medicamentoId, cantidad - restante, "TRASPASO-FEFO-UI").catch(() => undefined);
  }
  return { movidas: cantidad - restante, lotesImpactados: impacto };
}

export function agregarMedicamentoARecetaDemo(medicamentoId: number, cantidad: number, indicacion: string): void {
  const recetaActiva = PACIENTE_QR.recetas[0];
  const existente = recetaActiva.items.find((i) => i.medicamentoId === medicamentoId);
  if (existente) {
    existente.cantidad += cantidad;
    existente.indicacion = indicacion || existente.indicacion;
  } else {
    recetaActiva.items.push({
      medicamentoId,
      cantidad,
      indicacion: indicacion || "Según indicación médica asistencial APS",
    });
  }
  notificarCambios();
}

// ---- Gestión reactiva de Carros Clínicos y Trazabilidad de Pedidos ----
export function crearPedidoReposicionCarro(params: {
  carroId: string;
  quienProvee: string;
  solicitadoPor: string;
  motivo: string;
  items: { medicamentoId: number; cantidad: number }[];
}): PedidoReposicionCarro | null {
  const carro = _carrosState.find((c) => c.id === params.carroId);
  if (!carro || params.items.length === 0) return null;

  const itemsDetallados: ItemPedidoCarro[] = params.items.map((it) => {
    const medCrud = _medsState.find((m) => m.id === it.medicamentoId);
    const itemCarro = carro.items.find((ci) => ci.medicamentoId === it.medicamentoId);
    const nombre = medCrud?.nombre_generico ?? itemCarro?.nombre ?? `Medicamento #${it.medicamentoId}`;
    const concentracion = medCrud?.concentracion ?? itemCarro?.concentracion ?? "";
    const loteFefo = medCrud?.lotes[0]?.numero_lote ? `${medCrud.lotes[0].numero_lote} (FEFO)` : "LOT-FEFO-2026";
    return {
      medicamentoId: it.medicamentoId,
      nombre,
      concentracion,
      lote: loteFefo,
      cantidad: Math.max(1, it.cantidad),
    };
  });

  const ahora = new Date();
  const horaStr = ahora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  const nuevoPedido: PedidoReposicionCarro = {
    id: `PED-${carro.id.replace("-", "")}-${Math.floor(100 + Math.random() * 900)}`,
    carroId: carro.id,
    carroNombre: `${carro.tipo} · ${carro.id}`,
    fechaHora: `${enDias(0)} ${horaStr}`,
    quienProvee: params.quienProvee,
    solicitadoPor: params.solicitadoPor,
    motivo: params.motivo || "Reposición y armado preventivo de stock clínico",
    estado: "En camino",
    llegoAlCarro: false,
    items: itemsDetallados,
  };

  _pedidosState = [nuevoPedido, ..._pedidosState];
  notificarCambios();
  return nuevoPedido;
}

export function actualizarEstadoPedidoCarro(pedidoId: string, nuevoEstado: EstadoPedidoCarro): boolean {
  const pedidoObjetivo = _pedidosState.find((p) => p.id === pedidoId);
  if (!pedidoObjetivo) return false;

  // SEGURIDAD CLÍNICA ASISTENCIAL: Una vez "Aceptado", NO HAY VUELTA ATRÁS (registro sellado e inmutable)
  if (pedidoObjetivo.estado === "Aceptado") {
    return false;
  }
  // Un pedido cancelado tampoco puede ser reactivado
  if (pedidoObjetivo.estado === "Cancelado") {
    return false;
  }

  // Si pasa a "Aceptado", suma el stock solicitado al destino y abastece el inventario
  if (nuevoEstado === "Aceptado") {
    const esProveedorExterno =
      pedidoObjetivo.quienProvee.includes("CENABAST") ||
      pedidoObjetivo.quienProvee.includes("Laboratorio") ||
      pedidoObjetivo.quienProvee.includes("MINSAL") ||
      pedidoObjetivo.quienProvee.includes("Droguería");
    const esDestinoBodega = pedidoObjetivo.carroId === "BOD-01";

    _carrosState = _carrosState.map((carro) => {
      if (carro.id !== pedidoObjetivo.carroId) return carro;
      const nuevosItems = [...carro.items];

      for (const itemPed of pedidoObjetivo.items) {
        const idx = nuevosItems.findIndex(
          (ci) =>
            ci.medicamentoId === itemPed.medicamentoId ||
            ci.nombre.toLowerCase() === itemPed.nombre.toLowerCase()
        );
        const medCrud = _medsState.find((m) => m.id === itemPed.medicamentoId);
        const diasVenc = medCrud ? menorDiasMed(medCrud) : 180;

        if (idx >= 0) {
          nuevosItems[idx] = {
            ...nuevosItems[idx],
            actual: nuevosItems[idx].actual + itemPed.cantidad,
          };
        } else {
          nuevosItems.push({
            medicamentoId: itemPed.medicamentoId,
            nombre: itemPed.nombre,
            concentracion: itemPed.concentracion,
            actual: itemPed.cantidad,
            requerido: Math.max(10, itemPed.cantidad),
            dias: diasVenc,
          });
        }

        // Ingreso físico de insumos al CESFAM:
        // Si el pedido proviene de CENABAST / Proveedor externo o su destino es la Bodega Central,
        // suma (+) a la Bodega de Farmacia, elevando las existencias por sobre el umbral y apagando la alerta crítica.
        if (medCrud) {
          if (esDestinoBodega || esProveedorExterno) {
            ajustarStockMedicamentoCRUD(medCrud.id, itemPed.cantidad, 0);
          } else {
            // Traslado interno exclusivo desde Bodega hacia carro clínico
            ajustarStockMedicamentoCRUD(medCrud.id, -itemPed.cantidad, 0);
          }
        }
      }

      return {
        ...carro,
        sello: `SELLO-VERIF-${Math.floor(100 + Math.random() * 900)}`,
        revision: enDias(0),
        items: nuevosItems,
      };
    });
  }

  const horaStr = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  _pedidosState = _pedidosState.map((p) => {
    if (p.id !== pedidoId) return p;
    return {
      ...p,
      estado: nuevoEstado,
      llegoAlCarro: nuevoEstado === "Aceptado" ? true : nuevoEstado === "Cancelado" ? false : p.llegoAlCarro,
      fechaRecepcion: nuevoEstado === "Aceptado" ? `${enDias(0)} ${horaStr}` : p.fechaRecepcion,
    };
  });

  notificarCambios();
  return true;
}

export interface ConfigInstitucional {
  sigla: string;
  nombreCentro: string;
  servicioSalud: string;
  logoUrl: string; // URL o DataURL base64 personalizado por el Admin
}

const BRAND_STORAGE_KEY = "cesfam_branding_config_v1";

const cargarBrandingInicial = (): ConfigInstitucional => {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(BRAND_STORAGE_KEY) : null;
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    sigla: "FARMA-U",
    nombreCentro: "Farmacia Asistencial Universitaria",
    servicioSalud: "Salón de Práctica · Simulador de Entrega",
    logoUrl: "",
  };
};

let _brandingState: ConfigInstitucional = cargarBrandingInicial();

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === BRAND_STORAGE_KEY && e.newValue) {
      try {
        _brandingState = JSON.parse(e.newValue);
        notificarCambios();
      } catch {
        // ignore
      }
    }
  });
}

export const APP_VERSION_CESFAM = "2.1.0";

export const LOGOS_INSTITUCIONALES_PRESET: { id: string; nombre: string; dataUri: string }[] = [
  {
    id: "cruz-aps",
    nombre: "Cruz Farmacia APS",
    dataUri:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="26" fill="#C4121A"/><rect x="46" y="22" width="28" height="76" rx="8" fill="#FFFFFF"/><rect x="22" y="46" width="76" height="28" rx="8" fill="#FFFFFF"/><circle cx="60" cy="60" r="9" fill="#C4121A"/></svg>`
      ),
  },
  {
    id: "escudo-minsal",
    nombre: "Escudo Salud Pública",
    dataUri:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="26" fill="#0F172A"/><path d="M20 28h40v52c0 12-18 20-20 21-2-1-20-9-20-21V28z" fill="#1D4ED8"/><path d="M60 28h40v52c0 12-18 20-20 21V28z" fill="#C4121A"/><path d="M53 45h14v11h11v14H67v11H53V70H42V56h11V45z" fill="#FFFFFF"/></svg>`
      ),
  },
  {
    id: "capsula-verde",
    nombre: "Emblema Farmacéutico",
    dataUri:
      "data:image/svg+xml;utf8," +
      encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="26" fill="#065F46"/><rect x="28" y="44" width="64" height="32" rx="16" transform="rotate(-30 60 60)" fill="#FFFFFF"/><path d="M40 71a16 16 0 0 1-8-22l20-11 16 28-20 11a16 16 0 0 1-8-6z" fill="#34D399"/></svg>`
      ),
  },
];

export function procesarArchivoLogoImagen(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|svg|gif|ico|bmp)$/i.test(file.name)) {
      reject(new Error("Seleccione un archivo de imagen válido (PNG, JPG, SVG o WEBP)."));
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      reject(new Error("La imagen supera el tamaño máximo recomendado de 8 MB."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer el archivo seleccionado."));
    reader.onload = () => {
      const dataUri = reader.result;
      if (typeof dataUri !== "string") {
        reject(new Error("Formato de imagen no compatible."));
        return;
      }

      // Conservar SVG vectorial intacto sin rasterizar en canvas
      if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
        resolve(dataUri);
        return;
      }

      const img = new Image();
      img.onerror = () => resolve(dataUri);
      img.onload = () => {
        try {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve(dataUri);
            return;
          }
          const maxDim = 320;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.max(1, Math.round((h * maxDim) / w));
              w = maxDim;
            } else {
              w = Math.max(1, Math.round((w * maxDim) / h));
              h = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const compressed = canvas.toDataURL("image/png");
            if (compressed && compressed.length > 30) {
              resolve(compressed);
              return;
            }
          }
        } catch {
          // fallback directo al dataUri original
        }
        resolve(dataUri);
      };
      img.src = dataUri;
    };
    reader.readAsDataURL(file);
  });
}

export function actualizarConfigInstitucional(parcial: Partial<ConfigInstitucional>): void {
  _brandingState = { ..._brandingState, ...parcial };
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(_brandingState));
    }
  } catch {
    // ignore
  }
  notificarCambios();
}

export type TipoOrigenSolicitudStock = "BODEGA" | "PARO" | "UNIDOSIS";

export interface ItemSolicitudStockRegistro {
  nombre: string;
  concentracion: string;
  cantidad: number;
  lote: string;
  detalleExtra?: string;
}

export interface RegistroSolicitudStock {
  id: string;
  origen: TipoOrigenSolicitudStock;
  fechaHora: string;
  solicitanteNombre: string;
  solicitanteRut: string;
  unidadDestino: string;
  prioridadOEstado: string;
  observacion: string;
  totalTipos: number;
  totalUnidades: number;
  codigoVerificacion?: string;
  items: ItemSolicitudStockRegistro[];
}

const SOLICITUDES_STORAGE_KEY = "cesfam_solicitudes_stock_v1";

const SOLICITUDES_INICIALES_DEMO: RegistroSolicitudStock[] = [
  {
    id: "ORD-SOL-2026-4812",
    origen: "BODEGA",
    fechaHora: `${enDias(-1)} 09:30`,
    solicitanteNombre: "Nataly Caamaño Vega",
    solicitanteRut: "15.234.890-8",
    unidadDestino: "Farmacia Ambulatoria Central",
    prioridadOEstado: "Normal",
    observacion: "Abastecimiento programado semanal para crónicos GES y morbilidad.",
    totalTipos: 3,
    totalUnidades: 270,
    codigoVerificacion: "MFA-849201",
    items: [
      { nombre: "Metformina Clorhidrato", concentracion: "850 mg", cantidad: 150, lote: "MET-2401", detalleExtra: "CEN-0001" },
      { nombre: "Losartán Potásico", concentracion: "50 mg", cantidad: 100, lote: "LOS-2402", detalleExtra: "CEN-0002" },
      { nombre: "Salbutamol Sulfato", concentracion: "100 mcg/dosis", cantidad: 20, lote: "SAL-2611", detalleExtra: "CEN-0011" },
    ],
  },
  {
    id: "REP-CP-2026-304",
    origen: "PARO",
    fechaHora: `${enDias(-1)} 14:15`,
    solicitanteNombre: "Rodrigo Castro Sandoval",
    solicitanteRut: "13.456.789-9",
    unidadDestino: "Carro de Paro · Urgencia SAPU",
    prioridadOEstado: "Precintado",
    observacion: "Reposición post-reanimación desde Bodega Central con descuento FEFO.",
    totalTipos: 4,
    totalUnidades: 16,
    codigoVerificacion: "PRECINTO-CP-9841",
    items: [
      { nombre: "Adrenalina (Epinefrina)", concentracion: "1 mg/mL Ampolla 1 mL", cantidad: 7, lote: "LOT-ADR-2601", detalleExtra: "Gaveta 1" },
      { nombre: "Amiodarona Clorhidrato", concentracion: "150 mg/3 mL Ampolla", cantidad: 4, lote: "LOT-AMI-2602", detalleExtra: "Gaveta 1" },
      { nombre: "Bránula / Catéter periférico 18G", concentracion: "Verde - Infusión rápida", cantidad: 3, lote: "LOT-CAT-18", detalleExtra: "Gaveta 3" },
      { nombre: "Suero Fisiológico 0.9% 500 mL", concentracion: "Matraz colapsable estéril", cantidad: 2, lote: "LOT-SF-500", detalleExtra: "Gaveta 4" },
    ],
  },
  {
    id: "ARM-UNI-2026-119",
    origen: "UNIDOSIS",
    fechaHora: `${enDias(-1)} 08:00`,
    solicitanteNombre: "Camila Fuentes Rojas",
    solicitanteRut: "18.923.456-2",
    unidadDestino: "Carro Unidosis · 5 Cajetines (Turno 24h)",
    prioridadOEstado: "Turno 24h Descontado",
    observacion: "Armado diario de prescripciones agudas 24h descontado de Bodega Central.",
    totalTipos: 5,
    totalUnidades: 15,
    codigoVerificacion: "TURNO-24H-OK",
    items: [
      { nombre: "Ceftriaxona Sódica", concentracion: "1 g", cantidad: 2, lote: "LOT-CEF-2621", detalleExtra: "Box 1 · Camilla A" },
      { nombre: "Paracetamol", concentracion: "1 g", cantidad: 3, lote: "LOT-PAR-2603", detalleExtra: "Box 1 · Camilla A" },
      { nombre: "Furosemida", concentracion: "20 mg/2 mL", cantidad: 3, lote: "LOT-FUR-2622", detalleExtra: "Box 2 · Camilla B" },
      { nombre: "Ketoprofeno", concentracion: "100 mg/2 mL", cantidad: 3, lote: "LOT-KET-2626", detalleExtra: "Box 3 · Camilla C" },
      { nombre: "Ampicilina Sódica", concentracion: "1 g", cantidad: 4, lote: "LOT-AMP-2633", detalleExtra: "Box 5 · Gineco-Obstétrico" },
    ],
  },
];

const cargarSolicitudesStockIniciales = (): RegistroSolicitudStock[] => {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(SOLICITUDES_STORAGE_KEY) : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return SOLICITUDES_INICIALES_DEMO;
};

let _solicitudesStockState: RegistroSolicitudStock[] = cargarSolicitudesStockIniciales();

export function registrarSolicitudStockGlobal(nueva: RegistroSolicitudStock): void {
  _solicitudesStockState = [nueva, ..._solicitudesStockState];
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SOLICITUDES_STORAGE_KEY, JSON.stringify(_solicitudesStockState));
    }
  } catch {
    // ignore
  }
  notificarCambios();
}

export interface RegistroMerma {
  id: string;
  backendId?: number;
  folioActa: string;
  fechaHora: string;
  medicamentoId: number;
  medicamentoNombre: string;
  lote: string;
  cantidad: number;
  motivo: "Vencimiento (Días <= 0)" | "Quiebre de Cadena de Frío (> 8°C)" | "Deterioro / Quiebre de Envase" | "Retiro de Mercado ISP";
  estado: "EN_CUARENTENA" | "DESTRUIDO_ISP";
  responsableQF: string;
  observaciones: string;
}

const MERMAS_INICIALES: RegistroMerma[] = [
  {
    id: "MERMA-2026-081",
    folioActa: "ACTA-ISP-081-2026",
    fechaHora: `${enDias(-3)} 11:00`,
    medicamentoId: 1,
    medicamentoNombre: "Metformina Clorhidrato 850 mg",
    lote: "LOT-MET-V2024",
    cantidad: 15,
    motivo: "Vencimiento (Días <= 0)",
    estado: "EN_CUARENTENA",
    responsableQF: "Q.F. Nataly Caamaño (DT)",
    observaciones: "Frascos separados en estante de cuarentena bajo llave en espera de acta de destrucción municipal.",
  },
  {
    id: "MERMA-2026-074",
    folioActa: "ACTA-ISP-074-2026",
    fechaHora: `${enDias(-12)} 16:30`,
    medicamentoId: 4,
    medicamentoNombre: "Insulina Humana NPH 100 UI/mL",
    lote: "LOT-INS-FROZ",
    cantidad: 4,
    motivo: "Quiebre de Cadena de Frío (> 8°C)",
    estado: "DESTRUIDO_ISP",
    responsableQF: "Q.F. María González",
    observaciones: "Excursión térmica de 12.4°C en corte de energía fin de semana. Desnaturalización proteica descartada para uso clínico.",
  },
];

let _mermasState: RegistroMerma[] = [...MERMAS_INICIALES];

export function registrarMermaCuarentena(
  input: Omit<RegistroMerma, "id" | "folioActa" | "fechaHora">
): RegistroMerma {
  const ahora = new Date();
  const num = Math.floor(100 + Math.random() * 900);
  const nuevo: RegistroMerma = {
    ...input,
    id: `MERMA-${ahora.getFullYear()}-${num}`,
    folioActa: `ACTA-ISP-${num}-${ahora.getFullYear()}`,
    fechaHora: `${enDias(0)} ${ahora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })}`,
  };

  // Descontar inmediatamente del stock físico de bodega
  ajustarStockMedicamentoCRUD(input.medicamentoId, -input.cantidad, 0);

  _mermasState = [nuevo, ..._mermasState];
  notificarCambios();

  registrarMermaCuarentenaAPI({
    medicamento: input.medicamentoId,
    medicamento_nombre: input.medicamentoNombre,
    numero_lote: input.lote,
    cantidad: input.cantidad,
    motivo: input.motivo,
    estado: input.estado,
    responsable_nombre: input.responsableQF,
    observaciones: input.observaciones,
  })
    .then((pers) => {
      _mermasState = _mermasState.map((m) =>
        m.id === nuevo.id
          ? {
              ...m,
              id: pers.codigo_merma,
              backendId: pers.id,
              folioActa: pers.folio_acta,
            }
          : m
      );
      notificarCambios();
    })
    .catch(() => undefined);

  return nuevo;
}

export function marcarMermaDestruida(mermaId: string): void {
  const objetivo = _mermasState.find((m) => m.id === mermaId);
  _mermasState = _mermasState.map((m) =>
    m.id === mermaId ? { ...m, estado: "DESTRUIDO_ISP" } : m
  );
  notificarCambios();
  if (objetivo?.backendId) {
    marcarMermaDestruidaISPAPI(objetivo.backendId).catch(() => undefined);
  }
}

/**
 * Registra la baja por vencimiento/cuarentena o devolución a CENABAST de un lote específico (RF-05 / RF-07),
 * descontando inmediatamente sus unidades disponibles y generando trazabilidad sanitaria.
 */
export function registrarBajaODevolucionLote(input: {
  medicamentoId: number;
  loteId: number;
  tipoAccion: "BAJA_VENCIMIENTO" | "DEVOLUCION_PROVEEDOR";
  responsable: string;
  observacion?: string;
}): { folioActa: string; unidadesRetiradas: number; numeroLote: string } | null {
  const medTarget = _medsState.find((m) => m.id === input.medicamentoId);
  const loteTarget = medTarget?.lotes.find((l) => l.id === input.loteId);
  if (!medTarget || !loteTarget || loteTarget.stock_total <= 0) return null;

  const unidadesRetiradas = loteTarget.stock_total;
  const num = Math.floor(100 + Math.random() * 900);
  const folioActa =
    input.tipoAccion === "DEVOLUCION_PROVEEDOR"
      ? `DEV-CEN-${num}-2026`
      : `ACTA-ISP-${num}-2026`;
  const ahora = new Date();
  const hora = ahora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });

  _medsState = _medsState.map((m) => {
    if (m.id !== input.medicamentoId) return m;
    return {
      ...m,
      lotes: m.lotes.map((l) =>
        l.id === input.loteId
          ? {
              ...l,
              stock_bodega: 0,
              stock_vitrina: 0,
              stock_total: 0,
              es_habil_fefo: false,
              estado_lote:
                input.tipoAccion === "DEVOLUCION_PROVEEDOR" ? "EN_DEVOLUCION" : "CUARENTENA",
            }
          : l
      ),
    };
  });

  const registroMerma: RegistroMerma = {
    id: `MERMA-2026-${num}`,
    folioActa,
    fechaHora: `${enDias(0)} ${hora}`,
    medicamentoId: medTarget.id,
    medicamentoNombre: `${medTarget.nombre_generico} ${medTarget.concentracion}`,
    lote: loteTarget.numero_lote,
    cantidad: unidadesRetiradas,
    motivo: "Vencimiento (Días <= 0)",
    estado: "EN_CUARENTENA",
    responsableQF: input.responsable,
    observaciones:
      input.observacion?.trim() ||
      (input.tipoAccion === "DEVOLUCION_PROVEEDOR"
        ? "Lote próximo a vencer separado para canje / devolución a CENABAST."
        : "Baja sanitaria de lote vencido o próximo a vencer enviado a cuarentena."),
  };

  _mermasState = [registroMerma, ..._mermasState];
  notificarCambios();

  registrarBajaLoteAPI(input.loteId, {
    tipo_accion: input.tipoAccion,
    observacion: registroMerma.observaciones,
  }).catch(() => undefined);

  return {
    folioActa,
    unidadesRetiradas,
    numeroLote: loteTarget.numero_lote,
  };
}

export interface RegistroCadenaFrio {
  id: string;
  fecha: string;
  turno: "Mañana (08:30 hrs)" | "Tarde (17:00 hrs)";
  refrigerador: string;
  temperaturaC: number;
  estado: "NORMAL" | "ALERTA_EXCURSION";
  responsable: string;
  observacion?: string;
}

const CADENA_FRIO_INICIALES: RegistroCadenaFrio[] = [
  {
    id: "CF-2026-104",
    fecha: enDias(0),
    turno: "Mañana (08:30 hrs)",
    refrigerador: "Refrigerador N° 1 - Insulinas y Biológicos (CENABAST)",
    temperaturaC: 4.2,
    estado: "NORMAL",
    responsable: "Camila Torres (TENS Farmacia)",
    observacion: "Termómetro digital calibrado ISP. Sellos herméticos conformes.",
  },
  {
    id: "CF-2026-103",
    fecha: enDias(0),
    turno: "Mañana (08:30 hrs)",
    refrigerador: "Refrigerador N° 2 - Vacunatorio e Inmunoglobulinas",
    temperaturaC: 3.8,
    estado: "NORMAL",
    responsable: "Enf. Andrea Muñoz (Encargada PNI)",
    observacion: "Compresor operando en rango óptimo (2°C a 8°C).",
  },
  {
    id: "CF-2026-102",
    fecha: enDias(-1),
    turno: "Tarde (17:00 hrs)",
    refrigerador: "Refrigerador N° 1 - Insulinas y Biológicos (CENABAST)",
    temperaturaC: 4.6,
    estado: "NORMAL",
    responsable: "Camila Fuentes (TENS)",
  },
  {
    id: "CF-2026-101",
    fecha: enDias(-1),
    turno: "Mañana (08:30 hrs)",
    refrigerador: "Refrigerador N° 1 - Insulinas y Biológicos (CENABAST)",
    temperaturaC: 4.1,
    estado: "NORMAL",
    responsable: "Camila Torres (TENS)",
  },
];

let _cadenaFrioState: RegistroCadenaFrio[] = [...CADENA_FRIO_INICIALES];

export function registrarTemperaturaCadenaFrio(
  input: Omit<RegistroCadenaFrio, "id" | "estado">
): RegistroCadenaFrio {
  const esNormal = input.temperaturaC >= 2.0 && input.temperaturaC <= 8.0;
  const nuevo: RegistroCadenaFrio = {
    ...input,
    id: `CF-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    estado: esNormal ? "NORMAL" : "ALERTA_EXCURSION",
  };
  _cadenaFrioState = [nuevo, ..._cadenaFrioState];
  notificarCambios();

  registrarCadenaFrioAPI({
    fecha: input.fecha,
    turno: input.turno,
    refrigerador: input.refrigerador,
    temperatura_c: input.temperaturaC,
    responsable_nombre: input.responsable,
    observaciones: input.observacion || "",
  })
    .then((pers) => {
      _cadenaFrioState = _cadenaFrioState.map((c) =>
        c.id === nuevo.id ? { ...c, id: pers.codigo_registro } : c
      );
      notificarCambios();
    })
    .catch(() => undefined);

  return nuevo;
}

export function verificarFrecuenciaRetiroPaciente(
  pacienteRut: string,
  recetaId?: string
): {
  puedeRetirar: boolean;
  diasParaProximoRetiro: number;
  ultimaDispensacion?: RegistroDispensacion;
  alertaSobredispensacion: boolean;
  motivoAlerta?: string;
} {
  const norm = pacienteRut.replace(/[^0-9kK]/g, "").toUpperCase();
  const entregasPrevias = _dispensacionesState.filter(
    (d) => d.pacienteRut.replace(/[^0-9kK]/g, "").toUpperCase() === norm
  );

  if (entregasPrevias.length === 0) {
    return {
      puedeRetirar: true,
      diasParaProximoRetiro: 0,
      alertaSobredispensacion: false,
    };
  }

  // Si tiene dispensación registrada en las últimas semanas del historial demo
  const ultima = entregasPrevias[0];
  const coincideReceta = recetaId ? ultima.recetaId === recetaId : false;

  // Si la última entrega fue para la misma receta o fue reciente (ej: hoy o ayer en el demo):
  if (coincideReceta || ultima.fechaHora.includes(enDias(0))) {
    return {
      puedeRetirar: false,
      diasParaProximoRetiro: 28,
      ultimaDispensacion: ultima,
      alertaSobredispensacion: true,
      motivoAlerta: `El paciente ya retiró su cuota mensual de 30 días para la receta ${ultima.recetaId} el ${ultima.fechaHora}. Próximo retiro calendarizado en 28 días.`,
    };
  }

  return {
    puedeRetirar: true,
    diasParaProximoRetiro: 0,
    alertaSobredispensacion: false,
    ultimaDispensacion: ultima,
  };
}

export function sincronizarEstadoConBackend(): void {
  obtenerMedicamentosConLotesFEFO()
    .then((d) => {
      if (Array.isArray(d) && d.length) {
        _medsState = d.map((item) => ({
          ...item,
          descripcion:
            item.descripcion ||
            ARSENAL_20_MEDICAMENTOS_REALES.find(
              (r) => r.nombre_generico.toLowerCase() === item.nombre_generico.toLowerCase()
            )?.descripcion ||
            "Medicamento del arsenal farmacológico asistencial CESFAM.",
        }));
        _origenState = "api";
        guardarMedsPersistidos(_medsState);
        notificarCambios();
      }
    })
    .catch(() => undefined);

  obtenerLibroControladosISPAPI()
    .then((asientos) => {
      if (!Array.isArray(asientos) || asientos.length === 0) return;
      let cambio = false;
      for (const a of asientos) {
        const yaExiste = LIBRO_CONTROLADOS.some(
          (x) => x.folio === a.folio_libro_isp || x.folioRecetaRetenida === a.folio_receta_retenida
        );
        if (!yaExiste) {
          LIBRO_CONTROLADOS.unshift({
            folio: a.folio_libro_isp,
            folioRecetaRetenida: a.folio_receta_retenida || a.folio_libro_isp,
            fecha: String(a.fecha_registro || "").slice(0, 10) || enDias(0),
            paciente: a.paciente_nombre || "Beneficiario APS",
            pacienteRut: a.paciente_rut || "—",
            medicamento: `${a.medicamento_nombre}${a.medicamento_concentracion ? " " + a.medicamento_concentracion : ""}`,
            lote: a.numero_lote || "LOT-FEFO",
            tipo: a.tipo_controlado === "ESTUPEFACIENTE" ? "Estupefaciente" : "Psicotrópico",
            cantidad: a.cantidad_egresada,
            receta: "Retenida ISP",
            saldo: a.saldo_posterior_lote,
            qfAutoriza: a.qf_nombre || "Q.F. Director Técnico",
          });
          cambio = true;
        }
      }
      if (cambio) notificarCambios();
    })
    .catch(() => undefined);

  obtenerDispensacionesAPI()
    .then((lista) => {
      if (!Array.isArray(lista) || lista.length === 0) return;
      let cambio = false;
      for (const raw of lista.slice(0, 15)) {
        const folio = String(raw.codigo_dispensacion || "");
        if (!folio || _dispensacionesState.some((d) => d.folio === folio)) continue;
        _dispensacionesState = [
          {
            folio,
            fechaHora: String(raw.fecha_dispensacion || "").slice(0, 16).replace("T", " "),
            pacienteRut: String(raw.paciente_rut || ""),
            pacienteNombre: String(raw.paciente_nombre || "Beneficiario CESFAM"),
            pacienteEdad: 58,
            pacienteTramo: `FONASA ${raw.paciente_tramo || "B"}`,
            programa: "Programa Asistencial APS",
            recetaId: String(raw.folio_receta || "RX-APS"),
            medico: String(raw.medico_prescriptor || "Médico APS"),
            dispensadoPor: String(raw.dispensador_nombre || "Farmacia CESFAM"),
            quienRetira: raw.es_retiro_tercero ? "TERCERO_AUTORIZADO" : "TITULAR",
            terceroRut: raw.tercero_rut ? String(raw.tercero_rut) : undefined,
            terceroNombre: raw.tercero_nombre ? String(raw.tercero_nombre) : undefined,
            terceroParentesco: raw.tercero_parentesco ? String(raw.tercero_parentesco) : undefined,
            terceroDocumento: raw.tercero_documento ? String(raw.tercero_documento) : undefined,
            autorizacionExcepcionalQF: Boolean(raw.autorizacion_excepcional_qf),
            motivoAutorizacionQF: raw.motivo_autorizacion_qf ? String(raw.motivo_autorizacion_qf) : undefined,
            estadoCuota: raw.autorizacion_excepcional_qf ? "SOBREDISPENSACION_AUTORIZADA_QF" : "CUOTA_VIGENTE_OK",
            validadoPorQF: raw.autorizador_qf_nombre ? String(raw.autorizador_qf_nombre) : undefined,
            items: [
              {
                medicamentoId: Number(raw.medicamento || 1),
                nombre: String(raw.medicamento_nombre || "Medicamento APS"),
                concentracion: String(raw.medicamento_concentracion || ""),
                forma: String(raw.medicamento_forma || "Comprimido"),
                lote: String(raw.numero_lote_fefo || "LOT-FEFO"),
                cantidad: Number(raw.cantidad_dispensada || 1),
                indicacion: "Según prescripción médica APS",
                esControladoISP: Boolean(raw.es_controlado),
                tipoControlado: String(raw.tipo_controlado || "NO_CONTROLADO") as TipoControlISP,
              },
            ],
            observaciones: String(raw.observaciones || ""),
          },
          ..._dispensacionesState,
        ];
        cambio = true;
      }
      if (cambio) notificarCambios();
    })
    .catch(() => undefined);

  Promise.all([obtenerPacientesAPI().catch(() => []), obtenerRecetasAPI().catch(() => [])])
    .then(([pacsBackend, recetasBackend]) => {
      if (!pacsBackend.length && !recetasBackend.length) return;
      let huboCambio = false;

      for (const pb of pacsBackend) {
        const normPb = pb.rut.replace(/[^0-9kK]/g, "").toUpperCase();
        const existe = _pacientesState.find(
          (x) => x.rut.replace(/[^0-9kK]/g, "").toUpperCase() === normPb
        );
        const edadCalc = pb.fecha_nacimiento
          ? Math.max(1, new Date().getFullYear() - Number(pb.fecha_nacimiento.slice(0, 4)))
          : 55;
        if (!existe) {
          _pacientesState.push({
            rut: pb.rut,
            nombre: pb.nombre_completo,
            edad: edadCalc,
            tramo: `FONASA ${pb.tramo_fonasa}`,
            programa: pb.patologias_declaradas || "Programa Asistencial APS",
            telefono: pb.telefono,
            direccion: pb.direccion,
            recetas: [],
          });
          huboCambio = true;
        }
      }

      for (const rb of recetasBackend) {
        const normRut = rb.paciente_rut.replace(/[^0-9kK]/g, "").toUpperCase();
        const pacIdx = _pacientesState.findIndex(
          (x) => x.rut.replace(/[^0-9kK]/g, "").toUpperCase() === normRut
        );
        if (pacIdx >= 0 && rb.detalles && rb.detalles.length > 0) {
          const yaEsta = _pacientesState[pacIdx].recetas.some((r) => r.id === rb.folio_receta);
          if (!yaEsta) {
            const progLabel: "GES" | "Crónicos" | "Morbilidad" = (
              rb.programa_nombre || rb.diagnostico_cie10
            )
              .toUpperCase()
              .includes("GES")
              ? "GES"
              : (rb.programa_nombre || rb.diagnostico_cie10).toUpperCase().includes("CRON")
              ? "Crónicos"
              : "Morbilidad";
            _pacientesState[pacIdx].recetas.unshift({
              id: rb.folio_receta,
              fecha: rb.fecha_emision,
              medico: rb.medico_prescriptor_nombre,
              programa: progLabel,
              items: rb.detalles.map((det) => ({
                medicamentoId: det.medicamento,
                indicacion: det.posologia,
                cantidad: det.saldo_pendiente > 0 ? det.saldo_pendiente : det.cantidad_prescrita,
              })),
            });
            huboCambio = true;
          }
        }
      }
      if (huboCambio) notificarCambios();
    })
    .catch(() => undefined);

  obtenerCadenaFrioAPI()
    .then((lista) => {
      if (!Array.isArray(lista) || lista.length === 0) return;
      _cadenaFrioState = lista.map((r) => ({
        id: r.codigo_registro,
        fecha: r.fecha,
        turno: r.turno.includes("Tarde") ? "Tarde (17:00 hrs)" : "Mañana (08:30 hrs)",
        refrigerador: r.refrigerador,
        temperaturaC: Number(r.temperatura_c),
        estado: r.en_rango_optimo ? "NORMAL" : "ALERTA_EXCURSION",
        responsable: r.responsable_nombre,
        observacion: r.observaciones || undefined,
      }));
      notificarCambios();
    })
    .catch(() => undefined);

  obtenerMermasCuarentenaAPI()
    .then((lista) => {
      if (!Array.isArray(lista) || lista.length === 0) return;
      _mermasState = lista.map((m) => ({
        id: m.codigo_merma,
        backendId: m.id,
        folioActa: m.folio_acta,
        fechaHora: String(m.fecha_registro || "").slice(0, 16).replace("T", " "),
        medicamentoId: m.medicamento ?? 1,
        medicamentoNombre: m.medicamento_nombre,
        lote: m.numero_lote,
        cantidad: m.cantidad,
        motivo: (
          [
            "Vencimiento (Días <= 0)",
            "Quiebre de Cadena de Frío (> 8°C)",
            "Deterioro / Quiebre de Envase",
            "Retiro de Mercado ISP",
          ].includes(m.motivo)
            ? m.motivo
            : "Vencimiento (Días <= 0)"
        ) as RegistroMerma["motivo"],
        estado: m.estado,
        responsableQF: m.responsable_nombre,
        observaciones: m.observaciones || "",
      }));
      notificarCambios();
    })
    .catch(() => undefined);

  obtenerCarrosClinicosAPI()
    .then((carrosApi) => {
      if (!Array.isArray(carrosApi) || carrosApi.length === 0) return;
      const actualizados = _carrosState.map((carroLocal) => {
        const match = carrosApi.find(
          (c) =>
            (carroLocal.id === "CP-01" && c.tipo_carro === "CARRO_PARO") ||
            (carroLocal.id === "CU-01" && c.tipo_carro === "CARRO_UNIDOSIS")
        );
        if (!match) return carroLocal;
        const itemsApi =
          match.dotacion && match.dotacion.length > 0
            ? match.dotacion.map((d) => ({
                medicamentoId: d.medicamento,
                nombre: d.medicamento_nombre,
                concentracion: d.medicamento_concentracion,
                actual: d.cantidad_actual,
                requerido: d.cantidad_estandar,
                dias: d.dias_para_vencer_lote ?? 180,
              }))
            : carroLocal.items;
        return {
          ...carroLocal,
          sello: match.codigo_sello_seguridad || carroLocal.sello,
          ubicacion: match.ubicacion_clinica || carroLocal.ubicacion,
          revision: String(match.ultima_revision || carroLocal.revision).slice(0, 10),
          items: itemsApi,
        };
      });
      _carrosState = actualizados;
      notificarCambios();
    })
    .catch(() => undefined);
}

export function useMedicamentos() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const listener = () => setTick((t) => t + 1);
    _listeners.add(listener);

    if (!_apiConsultada) {
      _apiConsultada = true;
      sincronizarEstadoConBackend();
    }

    return () => {
      _listeners.delete(listener);
    };
  }, []);

  return {
    meds: _medsState,
    origen: _origenState,
    carros: _carrosState,
    pedidosCarro: _pedidosState,
    dispensaciones: _dispensacionesState,
    branding: _brandingState,
    solicitudesStock: _solicitudesStockState,
    pacientes: _pacientesState,
    mermas: _mermasState,
    cadenaFrio: _cadenaFrioState,
    libroControlados: LIBRO_CONTROLADOS,
  };
}

export const stockTotalMed = (m: MedicamentoArsenal) => m.lotes.reduce((s, l) => s + l.stock_total, 0);
export const stockBodegaMed = (m: MedicamentoArsenal) => m.lotes.reduce((s, l) => s + l.stock_bodega, 0);
export const stockVitrinaMed = (m: MedicamentoArsenal) => m.lotes.reduce((s, l) => s + l.stock_vitrina, 0);

/** Existencias hábiles vigentes (FEFO) aptas para dispensación clínica (excluyen vencidos/cuarentena). */
export const stockVitrinaHabilMed = (m: MedicamentoArsenal) =>
  m.lotes.filter(esLoteHabilDispensacion).reduce((s, l) => s + l.stock_vitrina, 0);
export const stockBodegaHabilMed = (m: MedicamentoArsenal) =>
  m.lotes.filter(esLoteHabilDispensacion).reduce((s, l) => s + l.stock_bodega, 0);
export const stockTotalHabilMed = (m: MedicamentoArsenal) =>
  m.lotes.filter(esLoteHabilDispensacion).reduce((s, l) => s + l.stock_total, 0);
export const menorDiasMed = (m: MedicamentoArsenal) => {
  const lotesHabilesConStock = m.lotes.filter(
    (l) => esLoteHabilDispensacion(l) && l.stock_total > 0
  );
  if (lotesHabilesConStock.length > 0) {
    return Math.min(...lotesHabilesConStock.map((l) => l.dias_para_vencer));
  }
  const lotesActivos = m.lotes.filter((l) => l.stock_total > 0);
  const base = lotesActivos.length ? lotesActivos : m.lotes;
  return base.length ? Math.min(...base.map((l) => l.dias_para_vencer)) : 365;
};

// ---- Libro de controlados (recetas retenidas ISP) ----
export interface AsientoLibroControlados {
  folio: string;
  folioRecetaRetenida: string;
  fecha: string;
  paciente: string;
  pacienteRut: string;
  medicamento: string;
  lote: string;
  tipo: string;
  cantidad: number;
  receta: string;
  saldo: number;
  qfAutoriza: string;
}

export const LIBRO_CONTROLADOS: AsientoLibroControlados[] = [
  {
    folio: "LC-0412",
    folioRecetaRetenida: "RET-ISP-2026-0412",
    fecha: enDias(-1),
    paciente: "Jorge Muñoz Rojas",
    pacienteRut: "14.523.891-4",
    medicamento: "Clonazepam 2 mg",
    lote: "CLO-2405",
    tipo: "Psicotrópico",
    cantidad: 30,
    receta: "Retenida",
    saldo: 120,
    qfAutoriza: "Q.F. Nataly Caamaño Vega",
  },
  {
    folio: "LC-0411",
    folioRecetaRetenida: "RET-ISP-2026-0411",
    fecha: enDias(-2),
    paciente: "Patricia Araya Soto",
    pacienteRut: "11.894.302-K",
    medicamento: "Diazepam 10 mg",
    lote: "DIA-2616",
    tipo: "Psicotrópico",
    cantidad: 30,
    receta: "Retenida",
    saldo: 130,
    qfAutoriza: "Q.F. María González",
  },
  {
    folio: "LC-0410",
    folioRecetaRetenida: "RET-ISP-2026-0410",
    fecha: enDias(-4),
    paciente: "Roberto Díaz Tapia",
    pacienteRut: "9.412.678-2",
    medicamento: "Morfina Clorhidrato 10 mg/mL",
    lote: "MOR-2617",
    tipo: "Estupefaciente",
    cantidad: 10,
    receta: "Retenida",
    saldo: 20,
    qfAutoriza: "Q.F. Nataly Caamaño Vega",
  },
];

export function registrarAsientoLibroControlados(asiento: {
  folio: string;
  folioRecetaRetenida?: string;
  fecha: string;
  paciente: string;
  pacienteRut?: string;
  medicamento: string;
  lote?: string;
  tipo: string;
  cantidad: number;
  receta: string;
  saldo: number;
  qfAutoriza?: string;
}): void {
  LIBRO_CONTROLADOS.unshift({
    folio: asiento.folio,
    folioRecetaRetenida: asiento.folioRecetaRetenida || asiento.folio,
    fecha: asiento.fecha,
    paciente: asiento.paciente,
    pacienteRut: asiento.pacienteRut || "—",
    medicamento: asiento.medicamento,
    lote: asiento.lote || "LOT-FEFO",
    tipo: asiento.tipo,
    cantidad: asiento.cantidad,
    receta: asiento.receta,
    saldo: asiento.saldo,
    qfAutoriza: asiento.qfAutoriza || "Q.F. Nataly Caamaño Vega",
  });
  notificarCambios();
}

// ---- Prefill de Solicitud de Stock desde Vigilancia Dashboard ----
export interface PrefillSolicitudStock {
  destinoTemplate: "BODEGA" | "PARO" | "UNIDOSIS";
  medicamentoId?: number;
  medicamentoNombre?: string;
  concentracion?: string;
  loteSugerido?: string;
  cantidadSugerida?: number;
  unidadDestino?: string;
  prioridad?: "Normal" | "Urgente" | "Quiebre Asistencial";
  motivo?: string;
  timestamp: number;
}

let _prefillSolicitudState: PrefillSolicitudStock | null = null;

export const programarPrefillSolicitudStock = (prefill: PrefillSolicitudStock): void => {
  _prefillSolicitudState = prefill;
};

export const consumirPrefillSolicitudStock = (): PrefillSolicitudStock | null => {
  const actual = _prefillSolicitudState;
  _prefillSolicitudState = null;
  return actual;
};

// ---- Pre-filtro inteligente desde Buscador Global (Ctrl+K) y Campana de Notificaciones ----
export interface FiltroNavegacionGlobal {
  vistaDestino: Vista;
  query: string;
  soloCriticos?: boolean;
  timestamp: number;
}

let _filtroNavegacionState: FiltroNavegacionGlobal | null = null;

export const programarFiltroNavegacion = (filtro: FiltroNavegacionGlobal): void => {
  _filtroNavegacionState = filtro;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cesfam_filtro_navegacion", { detail: filtro }));
  }
};

export const consumirFiltroNavegacion = (vistaEsperada?: Vista): FiltroNavegacionGlobal | null => {
  if (!_filtroNavegacionState) return null;
  if (vistaEsperada && _filtroNavegacionState.vistaDestino !== vistaEsperada) return null;
  const actual = _filtroNavegacionState;
  _filtroNavegacionState = null;
  return actual;
};

// ---- Auditoría ALCOA+ ----
export const hashDemo = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0").repeat(8).slice(0, 64);
};
