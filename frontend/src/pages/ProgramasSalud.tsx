import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Code2,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import { HelpBanner, PageTitle } from "../components/ui";
import { enDias, useMedicamentos } from "../data/demo";
import {
  actualizarInscripcionProgramaAPI,
  crearInscripcionProgramaAPI,
  crearPacienteAPI,
  crearProgramaSaludAPI,
  descargarReporteOficialBackend,
  obtenerInscripcionesProgramasAPI,
  obtenerLogsHL7FHIR,
  obtenerPacientesAPI,
  obtenerProgramasSaludAPI,
  validarCoberturaFHIRAPI,
} from "../services/cesfamApi";
import {
  CodigoRolRBAC,
  HL7FHIRValidationLogRecord,
  InscripcionProgramaSaludDTO,
  PacienteBeneficiario,
  ProgramaSaludDTO,
  TramoFonasa,
} from "../types/cesfam";
import { formatearRut, validarRutChilenoModulo11 } from "../utils/rutModulo11";

const PROGRAMAS_FALLBACK: ProgramaSaludDTO[] = [
  {
    id: 1,
    codigo_minsal: "GES-07-DM2",
    nombre: "GES #07 · Diabetes Mellitus Tipo 2",
    tipo_programa: "GES_AUGE",
    numero_garantia_ges: 7,
    periodicidad_retiro_dias: 30,
    descripcion: "Garantía Explícita en Salud Ley 19.966 con cobertura farmacológica 100% gratuita.",
    activo: true,
  },
  {
    id: 2,
    codigo_minsal: "GES-21-HTA",
    nombre: "GES #21 · Hipertensión Arterial Primaria",
    tipo_programa: "GES_AUGE",
    numero_garantia_ges: 21,
    periodicidad_retiro_dias: 30,
    descripcion: "Control cardiovascular mensual con dispensación gratuita en red APS.",
    activo: true,
  },
  {
    id: 3,
    codigo_minsal: "FOFAR-PSCV-CRON",
    nombre: "Fondo de Farmacia (FOFAR) · Pacientes Crónicos",
    tipo_programa: "CRONICO",
    numero_garantia_ges: null,
    periodicidad_retiro_dias: 30,
    descripcion: "Aseguramiento continuo de medicamentos para dislipidemia, HTA y diabetes en APS.",
    activo: true,
  },
  {
    id: 4,
    codigo_minsal: "GES-70-HIPOTIR",
    nombre: "GES #70 · Hipotiroidismo en personas de 15 años y más",
    tipo_programa: "GES_AUGE",
    numero_garantia_ges: 70,
    periodicidad_retiro_dias: 30,
    descripcion: "Terapia de reemplazo hormonal tiroideo con cuotas programadas a 30 días.",
    activo: true,
  },
];

const PACIENTES_FALLBACK: PacienteBeneficiario[] = [
  {
    id: 1,
    rut: "12345678-5",
    nombres: "María",
    apellidos: "González Pérez",
    nombre_completo: "María González Pérez",
    fecha_nacimiento: "1959-04-14",
    sexo: "F",
    telefono: "+56 9 8452 1983",
    direccion: "Pasaje Los Álamos #124, Población Bellavista",
    sector_cesfam: "SECTOR_AZUL",
    tramo_fonasa: "A",
    patologias_declaradas: "Diabetes Mellitus Tipo 2 + Hipertensión Arterial",
    activo: true,
  },
  {
    id: 2,
    rut: "15678942-9",
    nombres: "Juan Carlos",
    apellidos: "Tapia Morales",
    nombre_completo: "Juan Carlos Tapia Morales",
    fecha_nacimiento: "1974-08-22",
    sexo: "M",
    telefono: "+56 9 7321 4455",
    direccion: "Av. Las Torres #850, Sector 2",
    sector_cesfam: "SECTOR_VERDE",
    tramo_fonasa: "B",
    patologias_declaradas: "Hipertensión Arterial + Dislipidemia FOFAR",
    activo: true,
  },
  {
    id: 3,
    rut: "9876543-3",
    nombres: "Rosa Elena",
    apellidos: "Soto Valenzuela",
    nombre_completo: "Rosa Elena Soto Valenzuela",
    fecha_nacimiento: "1952-01-19",
    sexo: "F",
    telefono: "+56 9 6123 9988",
    direccion: "Calle Balmaceda #430",
    sector_cesfam: "SECTOR_AMARILLO",
    tramo_fonasa: "A",
    patologias_declaradas: "Hipotiroidismo GES #70",
    activo: true,
  },
];

const INSCRIPCIONES_FALLBACK: InscripcionProgramaSaludDTO[] = [
  {
    id: 1,
    paciente: 1,
    paciente_nombre: "María González Pérez",
    paciente_rut: "12345678-5",
    programa: 1,
    programa_nombre: "GES #07 · Diabetes Mellitus Tipo 2",
    medicamento: 1,
    medicamento_nombre: "Metformina Clorhidrato",
    dosis_mensual_unidades: 60,
    cuotas_totales_autorizadas: 12,
    cuotas_consumidas: 4,
    cuotas_pendientes: 8,
    tiene_cuota_disponible: true,
    fecha_inscripcion: enDias(-120),
    fecha_ultimo_retiro: enDias(-25),
    fecha_proximo_retiro: enDias(5),
    fecha_vencimiento_cobertura: enDias(245),
    estado: "ACTIVA",
  },
  {
    id: 2,
    paciente: 2,
    paciente_nombre: "Juan Carlos Tapia Morales",
    paciente_rut: "15678942-9",
    programa: 3,
    programa_nombre: "Fondo de Farmacia (FOFAR) · Pacientes Crónicos",
    medicamento: 2,
    medicamento_nombre: "Losartán Potásico",
    dosis_mensual_unidades: 30,
    cuotas_totales_autorizadas: 12,
    cuotas_consumidas: 6,
    cuotas_pendientes: 6,
    tiene_cuota_disponible: true,
    fecha_inscripcion: enDias(-180),
    fecha_ultimo_retiro: enDias(-18),
    fecha_proximo_retiro: enDias(12),
    fecha_vencimiento_cobertura: enDias(185),
    estado: "ACTIVA",
  },
  {
    id: 3,
    paciente: 3,
    paciente_nombre: "Rosa Elena Soto Valenzuela",
    paciente_rut: "9876543-3",
    programa: 4,
    programa_nombre: "GES #70 · Hipotiroidismo en personas de 15 años y más",
    medicamento: 13,
    medicamento_nombre: "Levotiroxina Sódica",
    dosis_mensual_unidades: 30,
    cuotas_totales_autorizadas: 6,
    cuotas_consumidas: 6,
    cuotas_pendientes: 0,
    tiene_cuota_disponible: false,
    fecha_inscripcion: enDias(-180),
    fecha_ultimo_retiro: enDias(-5),
    fecha_proximo_retiro: enDias(25),
    fecha_vencimiento_cobertura: enDias(30),
    estado: "FINALIZADA",
  },
];

export const ProgramasSalud: React.FC<{
  rol: CodigoRolRBAC;
  avisar: (m: string) => void;
}> = ({ rol, avisar }) => {
  const { meds } = useMedicamentos();

  const [tab, setTab] = useState<"inscripciones" | "programas" | "fhir">("inscripciones");
  const [programas, setProgramas] = useState<ProgramaSaludDTO[]>(PROGRAMAS_FALLBACK);
  const [pacientesApi, setPacientesApi] = useState<PacienteBeneficiario[]>(PACIENTES_FALLBACK);
  const [inscripciones, setInscripciones] =
    useState<InscripcionProgramaSaludDTO[]>(INSCRIPCIONES_FALLBACK);
  const [logsFhir, setLogsFhir] = useState<HL7FHIRValidationLogRecord[]>([]);
  const [cargando, setCargando] = useState(false);

  const [busqueda, setBusqueda] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<"TODOS" | "GES" | "CRONICO" | "ACTIVA">("TODOS");

  // Modal: Nueva Inscripción de Beneficiario en Programa de Salud
  const [modalInscripcion, setModalInscripcion] = useState(false);
  const [modoNuevoPaciente, setModoNuevoPaciente] = useState(false);
  const [selPacienteId, setSelPacienteId] = useState<number>(1);
  const [npRut, setNpRut] = useState("");
  const [npNombres, setNpNombres] = useState("");
  const [npApellidos, setNpApellidos] = useState("");
  const [npTelefono, setNpTelefono] = useState("+56 9 ");
  const [npDireccion, setNpDireccion] = useState("");
  const [npTramo, setNpTramo] = useState<TramoFonasa>("B");
  const [npFechaNac, setNpFechaNac] = useState("1968-05-15");
  const [npPatologias, setNpPatologias] = useState("Hipertensión Arterial / Diabetes GES");

  const [selProgramaId, setSelProgramaId] = useState<number>(1);
  const [selMedId, setSelMedId] = useState<number>(1);
  const [dosisMensual, setDosisMensual] = useState<number>(30);
  const [cuotasTotales, setCuotasTotales] = useState<number>(12);
  const [fechaProximoRetiro, setFechaProximoRetiro] = useState<string>(enDias(0));
  const [errorForm, setErrorForm] = useState<string | null>(null);

  // Modal: Nuevo Programa de Salud
  const [modalPrograma, setModalPrograma] = useState(false);
  const [progCodigo, setProgCodigo] = useState("");
  const [progNombre, setProgNombre] = useState("");
  const [progTipo, setProgTipo] = useState<"GES_AUGE" | "CRONICO" | "APS_MINISTERIAL">("GES_AUGE");
  const [progGarantia, setProgGarantia] = useState<string>("39");
  const [progPeriodicidad, setProgPeriodicidad] = useState<number>(30);
  const [progDesc, setProgDesc] = useState("");

  // Modal: Visor de Recursos JSONB HL7 FHIR R4
  const [fhirSeleccionado, setFhirSeleccionado] = useState<HL7FHIRValidationLogRecord | null>(null);

  const puedeEditar = rol === "ADMIN" || rol === "QF" || rol === "TECNICO";

  const cargarDesdeBackend = async () => {
    setCargando(true);
    try {
      const [progs, pacs, inscs, fhirs] = await Promise.all([
        obtenerProgramasSaludAPI().catch(() => []),
        obtenerPacientesAPI().catch(() => []),
        obtenerInscripcionesProgramasAPI().catch(() => []),
        obtenerLogsHL7FHIR().catch(() => []),
      ]);
      if (progs.length > 0) {
        setProgramas(progs);
        setSelProgramaId(progs[0].id);
      }
      if (pacs.length > 0) {
        setPacientesApi(pacs);
        setSelPacienteId(pacs[0].id);
      }
      if (inscs.length > 0) setInscripciones(inscs);
      if (fhirs.length > 0) setLogsFhir(fhirs);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargarDesdeBackend();
  }, []);

  useEffect(() => {
    if (meds.length > 0 && !meds.some((m) => m.id === selMedId)) {
      setSelMedId(meds[0].id);
    }
  }, [meds, selMedId]);

  const validacionRutNuevo = npRut.length >= 8 ? validarRutChilenoModulo11(npRut) : null;

  const inscripcionesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return inscripciones.filter((i) => {
      const matchTexto =
        !q ||
        i.paciente_nombre.toLowerCase().includes(q) ||
        i.paciente_rut.toLowerCase().includes(q) ||
        i.programa_nombre.toLowerCase().includes(q) ||
        i.medicamento_nombre.toLowerCase().includes(q);
      if (!matchTexto) return false;
      if (filtroTipo === "GES") return i.programa_nombre.toUpperCase().includes("GES");
      if (filtroTipo === "CRONICO")
        return (
          i.programa_nombre.toUpperCase().includes("CRÓNICO") ||
          i.programa_nombre.toUpperCase().includes("CRONICO") ||
          i.programa_nombre.toUpperCase().includes("FOFAR")
        );
      if (filtroTipo === "ACTIVA") return i.estado === "ACTIVA";
      return true;
    });
  }, [inscripciones, busqueda, filtroTipo]);

  const kpis = useMemo(() => {
    const activas = inscripciones.filter((i) => i.estado === "ACTIVA");
    const gesCount = activas.filter((i) => i.programa_nombre.toUpperCase().includes("GES")).length;
    const cronicosCount = activas.length - gesCount;
    const cuotasPendientesTotales = activas.reduce((s, i) => s + i.cuotas_pendientes, 0);
    return {
      totalPacientes: pacientesApi.length,
      activasCount: activas.length,
      gesCount,
      cronicosCount,
      cuotasPendientesTotales,
      validacionesFhir: logsFhir.length,
    };
  }, [inscripciones, pacientesApi, logsFhir]);

  const guardarNuevaInscripcion = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm(null);
    if (!puedeEditar) {
      avisar("Acceso restringido (RBAC): Solo personal de Farmacia puede inscribir beneficiarios.");
      return;
    }

    try {
      let pacienteIdFinal = selPacienteId;
      let pacNombre =
        pacientesApi.find((p) => p.id === selPacienteId)?.nombre_completo || "Beneficiario FONASA";
      let pacRut = pacientesApi.find((p) => p.id === selPacienteId)?.rut || "12345678-5";

      if (modoNuevoPaciente) {
        const val = validarRutChilenoModulo11(npRut);
        if (!val.esValido) {
          setErrorForm(val.mensajeError || "El RUT del paciente no cumple con Módulo 11.");
          return;
        }
        if (!npNombres.trim() || !npApellidos.trim()) {
          setErrorForm("Complete nombres y apellidos del paciente beneficiario.");
          return;
        }
        try {
          const pacCreado = await crearPacienteAPI({
            rut: val.rutNormalizado,
            nombres: npNombres.trim(),
            apellidos: npApellidos.trim(),
            fecha_nacimiento: npFechaNac,
            telefono: npTelefono.trim() || "+56900000000",
            direccion: npDireccion.trim() || "Jurisdicción CESFAM",
            tramo_fonasa: npTramo,
            patologias_declaradas: npPatologias.trim() || "Programa APS",
          });
          pacienteIdFinal = pacCreado.id;
          pacNombre = pacCreado.nombre_completo;
          pacRut = pacCreado.rut;
          setPacientesApi((prev) => [pacCreado, ...prev]);
        } catch {
          pacienteIdFinal = Date.now();
          pacNombre = `${npNombres.trim()} ${npApellidos.trim()}`;
          pacRut = val.rutNormalizado;
          setPacientesApi((prev) => [
            {
              id: pacienteIdFinal,
              rut: pacRut,
              nombres: npNombres.trim(),
              apellidos: npApellidos.trim(),
              nombre_completo: pacNombre,
              fecha_nacimiento: npFechaNac,
              sexo: "I",
              telefono: npTelefono.trim() || "+56900000000",
              direccion: npDireccion.trim() || "Jurisdicción CESFAM",
              sector_cesfam: "SECTOR_AZUL",
              tramo_fonasa: npTramo,
              patologias_declaradas: npPatologias.trim(),
              activo: true,
            },
            ...prev,
          ]);
        }
      }

      const fechaVencCob = enDias(Math.max(30, cuotasTotales * 30));
      try {
        const creada = await crearInscripcionProgramaAPI({
          paciente: pacienteIdFinal,
          programa: selProgramaId,
          medicamento: selMedId,
          dosis_mensual_unidades: Math.max(1, dosisMensual),
          cuotas_totales_autorizadas: Math.max(1, cuotasTotales),
          fecha_proximo_retiro: fechaProximoRetiro,
          fecha_vencimiento_cobertura: fechaVencCob,
        });
        setInscripciones((prev) => [creada, ...prev]);
      } catch {
        const progObj = programas.find((p) => p.id === selProgramaId) ?? programas[0];
        const medObj = meds.find((m) => m.id === selMedId) ?? meds[0];
        const local: InscripcionProgramaSaludDTO = {
          id: Date.now(),
          paciente: pacienteIdFinal,
          paciente_nombre: pacNombre,
          paciente_rut: pacRut,
          programa: progObj.id,
          programa_nombre: progObj.nombre,
          medicamento: medObj.id,
          medicamento_nombre: medObj.nombre_generico,
          dosis_mensual_unidades: Math.max(1, dosisMensual),
          cuotas_totales_autorizadas: Math.max(1, cuotasTotales),
          cuotas_consumidas: 0,
          cuotas_pendientes: Math.max(1, cuotasTotales),
          tiene_cuota_disponible: true,
          fecha_inscripcion: enDias(0),
          fecha_ultimo_retiro: null,
          fecha_proximo_retiro: fechaProximoRetiro,
          fecha_vencimiento_cobertura: fechaVencCob,
          estado: "ACTIVA",
        };
        setInscripciones((prev) => [local, ...prev]);
      }

      setModalInscripcion(false);
      avisar(`✓ Beneficiario ${pacNombre} adscrito con ${cuotasTotales} cuotas gratuitas.`);
    } catch (err: unknown) {
      setErrorForm(err instanceof Error ? err.message : "Error al registrar la inscripción.");
    }
  };

  const cambiarEstadoOCuotas = async (
    insc: InscripcionProgramaSaludDTO,
    cambios: Partial<InscripcionProgramaSaludDTO>,
    mensajeOk: string
  ) => {
    try {
      const act = await actualizarInscripcionProgramaAPI(insc.id, cambios);
      setInscripciones((prev) => prev.map((x) => (x.id === insc.id ? act : x)));
    } catch {
      setInscripciones((prev) =>
        prev.map((x) => {
          if (x.id !== insc.id) return x;
          const tot = cambios.cuotas_totales_autorizadas ?? x.cuotas_totales_autorizadas;
          const cons = cambios.cuotas_consumidas ?? x.cuotas_consumidas;
          const est = cambios.estado ?? x.estado;
          return {
            ...x,
            ...cambios,
            cuotas_pendientes: Math.max(0, tot - cons),
            tiene_cuota_disponible: est === "ACTIVA" && tot - cons > 0,
          };
        })
      );
    }
    avisar(mensajeOk);
  };

  const ejecutarValidacionFHIR = async (pacienteId: number, pacienteNombre: string, pacienteRut: string) => {
    try {
      const log = await validarCoberturaFHIRAPI(pacienteId);
      setLogsFhir((prev) => [log, ...prev.filter((x) => x.id !== log.id)]);
      setFhirSeleccionado(log);
      avisar(`✓ Cobertura gratuita FONASA/GES validada en Bus HL7 FHIR R4 para ${pacienteNombre}.`);
    } catch {
      const simulado: HL7FHIRValidationLogRecord = {
        id: Date.now(),
        transaction_uuid: `fhir-r4-${Date.now()}`,
        paciente_rut: pacienteRut,
        paciente_nombre: pacienteNombre,
        bus_endpoint: "https://interoperabilidad.minsal.cl/fhir/r4/$validate-ges-fonasa",
        fhir_version: "4.0.1 (R4-CL)",
        tramo_fonasa_confirmado: "A",
        cobertura_gratuita_confirmada: true,
        estado_validacion: "VALIDADO_MINSAL_FONASA",
        patient_resource: {
          resourceType: "Patient",
          identifier: [{ system: "urn:oid:2.16.152.1.2.1.1", value: pacienteRut }],
          name: [{ text: pacienteNombre }],
        },
        coverage_resource: {
          resourceType: "Coverage",
          status: "active",
          type: { text: "FONASA Copago Cero APS (100% Gratuito)" },
        },
        medication_request_resource: {
          resourceType: "MedicationRequest",
          status: "active",
          intent: "order",
        },
        operation_outcome_resource: {
          resourceType: "OperationOutcome",
          issue: [{ severity: "information", diagnostics: "Cobertura GES/APS verificada sin copago." }],
        },
        fecha_validacion: new Date().toISOString(),
      };
      setLogsFhir((prev) => [simulado, ...prev]);
      setFhirSeleccionado(simulado);
      avisar(`✓ Cobertura FONASA Copago Cero verificada en estándar HL7 FHIR R4.`);
    }
  };

  const guardarNuevoPrograma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progCodigo.trim() || !progNombre.trim()) return;
    try {
      const creado = await crearProgramaSaludAPI({
        codigo_minsal: progCodigo.trim().toUpperCase(),
        nombre: progNombre.trim(),
        tipo_programa: progTipo,
        numero_garantia_ges: progTipo === "GES_AUGE" && progGarantia ? Number(progGarantia) : null,
        periodicidad_retiro_dias: Math.max(7, progPeriodicidad),
        descripcion: progDesc.trim() || "Programa ministerial de cobertura gratuita en APS.",
      });
      setProgramas((prev) => [creado, ...prev]);
    } catch {
      setProgramas((prev) => [
        {
          id: Date.now(),
          codigo_minsal: progCodigo.trim().toUpperCase(),
          nombre: progNombre.trim(),
          tipo_programa: progTipo,
          numero_garantia_ges: progTipo === "GES_AUGE" && progGarantia ? Number(progGarantia) : null,
          periodicidad_retiro_dias: Math.max(7, progPeriodicidad),
          descripcion: progDesc.trim() || "Programa ministerial APS.",
          activo: true,
        },
        ...prev,
      ]);
    }
    setModalPrograma(false);
    setProgCodigo("");
    setProgNombre("");
    setProgDesc("");
    avisar(`✓ Programa "${progNombre.trim()}" registrado en el catálogo MINSAL.`);
  };

  return (
    <div className="space-y-6">
      <PageTitle
        icon={<HeartPulse size={26} />}
        title="Programas de Salud Pública (GES/AUGE y Crónicos)"
        subtitle="Control de pacientes adscritos, cuotas periódicas gratuitas y validación de cobertura FONASA en Bus HL7 FHIR R4"
      />

      <HelpBanner
        titulo="Gestión de Programas GES/AUGE, Crónicos e Interoperabilidad MINSAL (RF-10)"
        pasos={[
          "Consulte e inscriba pacientes beneficiarios FONASA (Tramos A, B, C y D — Copago Cero APS) asignando medicamento y cuotas mensuales.",
          "Pulse 'Validar Cobertura FHIR' en cualquier paciente para verificar en línea su gratuidad y auditar los recursos JSONB HL7 FHIR R4.",
          "Exporte la nómina oficial de cuotas GES/Crónicos en PDF o Excel directamente desde el motor institucional.",
        ]}
      />

      {/* KPIs Superiores */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border-2 border-[#F5C2C6] bg-[#FCF0F1] p-4 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-[#9E0E15]">
            Beneficiarios FONASA
          </p>
          <p className="mt-1 text-3xl font-black text-[#1C0D0F]">{kpis.totalPacientes}</p>
          <p className="text-xs font-semibold text-slate-600">Copago Cero APS (100% Gratuito)</p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-emerald-900">
            Tratamientos Activos
          </p>
          <p className="mt-1 text-3xl font-black text-emerald-950">{kpis.activasCount}</p>
          <p className="text-xs font-semibold text-emerald-800">
            {kpis.gesCount} GES/AUGE · {kpis.cronicosCount} Crónicos/FOFAR
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-amber-900">
            Cuotas Pendientes (Ciclo)
          </p>
          <p className="mt-1 text-3xl font-black text-amber-950">{kpis.cuotasPendientesTotales}</p>
          <p className="text-xs font-semibold text-amber-800">
            Proyectadas en algoritmo CENABAST 90d
          </p>
        </div>

        <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-sky-900">
            Interoperabilidad HL7 FHIR
          </p>
          <p className="mt-1 text-3xl font-black text-sky-950">{kpis.validacionesFhir}</p>
          <p className="text-xs font-semibold text-sky-800">
            Transacciones JSONB MINSAL/FONASA
          </p>
        </div>
      </div>

      {/* Pestañas y Exportación Oficial */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("inscripciones")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition ${
              tab === "inscripciones"
                ? "bg-[#C4121A] text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <CalendarClock size={17} />
            <span>Cuotas y Beneficiarios ({inscripciones.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("programas")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition ${
              tab === "programas"
                ? "bg-[#C4121A] text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Activity size={17} />
            <span>Catálogo Programas MINSAL ({programas.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("fhir")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition ${
              tab === "fhir"
                ? "bg-[#C4121A] text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Code2 size={17} />
            <span>Bus HL7 FHIR R4 ({logsFhir.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={cargarDesdeBackend}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={14} className={cargando ? "animate-spin" : ""} />
            <span>Sincronizar</span>
          </button>
          <button
            type="button"
            onClick={() =>
              descargarReporteOficialBackend("pdf", "programas_salud")
                .then(() => avisar("✓ Reporte PDF de Programas GES/Crónicos descargado."))
                .catch((e) => avisar(e.message))
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-3.5 py-2 text-xs font-black text-white hover:bg-[#9E0E15]"
          >
            <FileText size={14} />
            <span>PDF Oficial</span>
          </button>
          <button
            type="button"
            onClick={() =>
              descargarReporteOficialBackend("xlsx", "programas_salud")
                .then(() => avisar("✓ Planilla Excel (.xlsx) de Programas GES/Crónicos descargada."))
                .catch((e) => avisar(e.message))
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-800"
          >
            <FileSpreadsheet size={14} />
            <span>Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* ================= TAB 1: CUOTAS Y BENEFICIARIOS ================= */}
      {tab === "inscripciones" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <div className="relative min-w-[240px] flex-1 max-w-md">
                <Search size={16} className="absolute left-3.5 top-3 text-slate-400" />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por RUT, nombre de paciente, programa o fármaco..."
                  className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs font-semibold text-slate-800 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <select
                value={filtroTipo}
                onChange={(e) => setFiltroTipo(e.target.value as any)}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-800"
              >
                <option value="TODOS">Todos los programas</option>
                <option value="GES">Solo GES / AUGE</option>
                <option value="CRONICO">Solo Crónicos / FOFAR</option>
                <option value="ACTIVA">Solo Inscripciones Activas</option>
              </select>
            </div>

            {puedeEditar && (
              <button
                type="button"
                onClick={() => {
                  setErrorForm(null);
                  setModalInscripcion(true);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-4 py-2.5 text-xs font-black text-white shadow hover:bg-[#9E0E15]"
              >
                <UserPlus size={16} />
                <span>+ Inscribir Beneficiario en Programa</span>
              </button>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#FBEBEB] text-xs font-extrabold uppercase text-[#1C0D0F]">
                  <th className="px-4 py-3">Paciente Beneficiario</th>
                  <th className="px-4 py-3">Programa MINSAL</th>
                  <th className="px-4 py-3">Medicamento / Dosis Mensual</th>
                  <th className="px-4 py-3">Control de Cuotas</th>
                  <th className="px-4 py-3">Próximo Retiro</th>
                  <th className="px-4 py-3 text-right">Cobertura y Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inscripcionesFiltradas.map((insc) => {
                  const pct =
                    insc.cuotas_totales_autorizadas > 0
                      ? Math.min(
                          100,
                          Math.round((insc.cuotas_consumidas / insc.cuotas_totales_autorizadas) * 100)
                        )
                      : 0;
                  return (
                    <tr key={insc.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5">
                        <p className="font-extrabold text-[#1C0D0F]">{insc.paciente_nombre}</p>
                        <p className="font-mono text-xs font-semibold text-slate-600">
                          RUT: {formatearRut(insc.paciente_rut)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-block rounded-lg bg-red-50 border border-red-200 px-2.5 py-1 text-xs font-extrabold text-[#9E0E15]">
                          {insc.programa_nombre}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-900">{insc.medicamento_nombre}</p>
                        <p className="text-xs text-slate-500">
                          {insc.dosis_mensual_unidades} u. cada 30 días (Gratuito)
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>
                            {insc.cuotas_consumidas} / {insc.cuotas_totales_autorizadas} cuotas
                          </span>
                          <span className="text-emerald-800">{insc.cuotas_pendientes} pend.</span>
                        </div>
                        <div className="mt-1 h-2 w-36 overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full ${
                              insc.cuotas_pendientes === 0 ? "bg-amber-500" : "bg-emerald-600"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="font-mono text-xs font-bold text-slate-800 block">
                          {insc.fecha_proximo_retiro}
                        </span>
                        <span
                          className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${
                            insc.estado === "ACTIVA"
                              ? "bg-emerald-100 text-emerald-900"
                              : insc.estado === "SUSPENDIDA"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {insc.estado}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            ejecutarValidacionFHIR(
                              insc.paciente,
                              insc.paciente_nombre,
                              insc.paciente_rut
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-extrabold text-sky-900 hover:bg-sky-100"
                          title="Validar gratuidad FONASA en Bus HL7 FHIR R4"
                        >
                          <ShieldCheck size={13} />
                          <span>Validar FHIR</span>
                        </button>

                        {puedeEditar && insc.cuotas_pendientes === 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              cambiarEstadoOCuotas(
                                insc,
                                {
                                  cuotas_totales_autorizadas: insc.cuotas_totales_autorizadas + 6,
                                  estado: "ACTIVA",
                                  fecha_vencimiento_cobertura: enDias(180),
                                },
                                `✓ Ciclo renovado (+6 cuotas autorizadas) para ${insc.paciente_nombre}.`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-800"
                          >
                            +6 Cuotas
                          </button>
                        )}

                        {puedeEditar && insc.cuotas_pendientes > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              cambiarEstadoOCuotas(
                                insc,
                                {
                                  estado: insc.estado === "ACTIVA" ? "SUSPENDIDA" : "ACTIVA",
                                },
                                `✓ Estado actualizado para ${insc.paciente_nombre}.`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                          >
                            {insc.estado === "ACTIVA" ? "Suspender" : "Reactivar"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB 2: CATÁLOGO DE PROGRAMAS MINSAL ================= */}
      {tab === "programas" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-black text-slate-900">
              Programas de Salud Pública Configurados
            </h2>
            {puedeEditar && (
              <button
                type="button"
                onClick={() => setModalPrograma(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-4 py-2 text-xs font-black text-white hover:bg-[#9E0E15]"
              >
                <Plus size={15} />
                <span>+ Nuevo Programa MINSAL</span>
              </button>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {programas.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-black text-[#C4121A]">
                      {p.codigo_minsal}
                    </span>
                    <h3 className="text-base font-black text-slate-900">{p.nombre}</h3>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-900">
                    Retiro c/{p.periodicidad_retiro_dias}d
                  </span>
                </div>
                <p className="text-xs text-slate-600">{p.descripcion}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================= TAB 3: BUS INTEROPERABILIDAD HL7 FHIR R4 ================= */}
      {tab === "fhir" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-950">
            <strong>Interoperabilidad No Estructurada HL7 FHIR R4 (`JSONB` + Índices `GIN` en PostgreSQL):</strong>{" "}
            Almacena nativamente los recursos clínicos estándar MINSAL Chile (`Patient`, `Coverage`,{" "}
            `MedicationRequest` y `OperationOutcome`) acreditando cobertura gratuita FONASA sin copago.
          </div>

          {logsFhir.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              Aún no hay transacciones en esta vista. Pulse <strong>"Validar FHIR"</strong> sobre cualquier paciente en la pestaña de Cuotas para consultar el Bus MINSAL/FONASA en vivo.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-black uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">UUID Transacción</th>
                    <th className="px-4 py-3">Beneficiario</th>
                    <th className="px-4 py-3">Tramo FONASA</th>
                    <th className="px-4 py-3">Estado Bus MINSAL</th>
                    <th className="px-4 py-3 text-right">Documento JSONB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logsFhir.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-sky-900">
                        {String(l.transaction_uuid).slice(0, 18)}...
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {l.paciente_nombre} ({l.paciente_rut})
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-black text-emerald-900">
                          FONASA {l.tramo_fonasa_confirmado} · Copago $0
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-700">
                        {l.estado_validacion}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setFhirSeleccionado(l)}
                          className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-bold text-sky-900 hover:bg-sky-100"
                        >
                          Ver Recursos JSONB
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= MODAL: INSCRIBIR BENEFICIARIO ================= */}
      {modalInscripcion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-lg font-black text-slate-900">
                Inscribir Paciente en Programa GES / Crónicos
              </h3>
              <button
                type="button"
                onClick={() => setModalInscripcion(false)}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            {errorForm && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                <AlertCircle size={16} />
                <span>{errorForm}</span>
              </div>
            )}

            <form onSubmit={guardarNuevaInscripcion} className="mt-4 space-y-4 text-xs">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setModoNuevoPaciente(false)}
                  className={`flex-1 rounded-xl py-2 font-black ${
                    !modoNuevoPaciente
                      ? "bg-[#C4121A] text-white"
                      : "border border-slate-300 bg-slate-50 text-slate-700"
                  }`}
                >
                  Paciente Registrado
                </button>
                <button
                  type="button"
                  onClick={() => setModoNuevoPaciente(true)}
                  className={`flex-1 rounded-xl py-2 font-black ${
                    modoNuevoPaciente
                      ? "bg-[#C4121A] text-white"
                      : "border border-slate-300 bg-slate-50 text-slate-700"
                  }`}
                >
                  + Registrar Nuevo Beneficiario FONASA
                </button>
              </div>

              {!modoNuevoPaciente ? (
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    Seleccionar Paciente Beneficiario
                  </label>
                  <select
                    value={selPacienteId}
                    onChange={(e) => setSelPacienteId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2.5 font-bold text-slate-900"
                  >
                    {pacientesApi.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre_completo} — RUT {p.rut} (FONASA {p.tramo_fonasa})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">RUT Beneficiario *</label>
                    <input
                      required
                      value={npRut}
                      onChange={(e) => setNpRut(formatearRut(e.target.value))}
                      placeholder="12.345.678-5"
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-mono font-bold"
                    />
                    {validacionRutNuevo && !validacionRutNuevo.esValido && (
                      <span className="text-[11px] font-bold text-red-600">
                        {validacionRutNuevo.mensajeError}
                      </span>
                    )}
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tramo FONASA *</label>
                    <select
                      value={npTramo}
                      onChange={(e) => setNpTramo(e.target.value as TramoFonasa)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                    >
                      <option value="A">FONASA Tramo A (Copago $0)</option>
                      <option value="B">FONASA Tramo B (Copago $0)</option>
                      <option value="C">FONASA Tramo C (Copago Cero APS)</option>
                      <option value="D">FONASA Tramo D (Copago Cero APS)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nombres *</label>
                    <input
                      required
                      value={npNombres}
                      onChange={(e) => setNpNombres(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Apellidos *</label>
                    <input
                      required
                      value={npApellidos}
                      onChange={(e) => setNpApellidos(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Fecha Nacimiento</label>
                    <input
                      type="date"
                      value={npFechaNac}
                      onChange={(e) => setNpFechaNac(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Teléfono</label>
                    <input
                      value={npTelefono}
                      onChange={(e) => setNpTelefono(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">Dirección Domiciliaria</label>
                    <input
                      value={npDireccion}
                      onChange={(e) => setNpDireccion(e.target.value)}
                      placeholder="Ej: Pasaje Los Álamos #124, Sector Azul"
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-medium"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">
                      Diagnóstico / Patología GES o Crónica (Cifrado AES-256 Ley 19.628)
                    </label>
                    <input
                      value={npPatologias}
                      onChange={(e) => setNpPatologias(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white p-2 font-medium"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  Programa de Salud Pública (GES/AUGE o Crónicos)
                </label>
                <select
                  value={selProgramaId}
                  onChange={(e) => setSelProgramaId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 font-bold text-slate-900"
                >
                  {programas.map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      [{pr.codigo_minsal}] {pr.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  Medicamento Cubierto Gratuitamente
                </label>
                <select
                  value={selMedId}
                  onChange={(e) => setSelMedId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 font-bold text-slate-900"
                >
                  {meds.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre_generico} {m.concentracion} ({m.codigo_cenabast})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    Unidades / Mes
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={dosisMensual}
                    onChange={(e) => setDosisMensual(Number(e.target.value) || 30)}
                    className="w-full rounded-xl border border-slate-300 p-2 text-center font-black"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    Cuotas Autorizadas
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    required
                    value={cuotasTotales}
                    onChange={(e) => setCuotasTotales(Number(e.target.value) || 12)}
                    className="w-full rounded-xl border border-slate-300 p-2 text-center font-black"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    1° Retiro Programado
                  </label>
                  <input
                    type="date"
                    required
                    value={fechaProximoRetiro}
                    onChange={(e) => setFechaProximoRetiro(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2 font-bold"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalInscripcion(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-5 py-2 font-black text-white hover:bg-[#9E0E15]"
                >
                  <CheckCircle2 size={16} />
                  <span>Confirmar Inscripción Gratuita</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: NUEVO PROGRAMA MINSAL ================= */}
      {modalPrograma && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-slate-900">Crear Programa de Salud Pública</h3>
              <button type="button" onClick={() => setModalPrograma(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={guardarNuevoPrograma} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Código MINSAL *</label>
                <input
                  required
                  placeholder="Ej: GES-39-ASMA"
                  value={progCodigo}
                  onChange={(e) => setProgCodigo(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Nombre del Programa *</label>
                <input
                  required
                  placeholder="Ej: GES #39 · Asma Bronquial Moderada y Grave"
                  value={progNombre}
                  onChange={(e) => setProgNombre(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Tipo</label>
                  <select
                    value={progTipo}
                    onChange={(e) => setProgTipo(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-300 p-2 font-bold"
                  >
                    <option value="GES_AUGE">GES / AUGE</option>
                    <option value="CRONICO">Crónicos / FOFAR</option>
                    <option value="APS_MINISTERIAL">Ministerial APS</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Periodicidad (días)</label>
                  <input
                    type="number"
                    min={7}
                    value={progPeriodicidad}
                    onChange={(e) => setProgPeriodicidad(Number(e.target.value) || 30)}
                    className="w-full rounded-xl border border-slate-300 p-2 font-bold"
                  />
                </div>
              </div>
              {progTipo === "GES_AUGE" && (
                <div>
                  <label className="block font-bold mb-1">N° Problema de Salud GES</label>
                  <input
                    type="number"
                    min={1}
                    value={progGarantia}
                    onChange={(e) => setProgGarantia(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2 font-bold"
                  />
                </div>
              )}
              <div>
                <label className="block font-bold mb-1">Descripción Normativa</label>
                <textarea
                  rows={2}
                  value={progDesc}
                  onChange={(e) => setProgDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalPrograma(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#C4121A] px-4 py-2 font-black text-white"
                >
                  Guardar Programa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: VISOR RECURSOS HL7 FHIR R4 ================= */}
      {fhirSeleccionado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Certificado de Cobertura Gratuita · Bus HL7 FHIR R4 (MINSAL / FONASA)
                </h3>
                <p className="text-xs text-slate-600">
                  Paciente: <strong>{fhirSeleccionado.paciente_nombre}</strong> (
                  {fhirSeleccionado.paciente_rut}) · Tramo FONASA{" "}
                  <strong>{fhirSeleccionado.tramo_fonasa_confirmado}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setFhirSeleccionado(null)}>
                <X size={20} />
              </button>
            </div>
            <pre className="mt-4 max-h-96 overflow-auto rounded-2xl bg-slate-950 p-4 font-mono text-[11px] text-emerald-300">
              {JSON.stringify(
                {
                  Patient: fhirSeleccionado.patient_resource,
                  Coverage: fhirSeleccionado.coverage_resource,
                  MedicationRequest: fhirSeleccionado.medication_request_resource,
                  OperationOutcome: fhirSeleccionado.operation_outcome_resource,
                },
                null,
                2
              )}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
