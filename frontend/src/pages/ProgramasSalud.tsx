import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  HeartPulse,
  PauseCircle,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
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
  obtenerPacientesAPI,
  obtenerProgramasSaludAPI,
} from "../services/cesfamApi";
import {
  CodigoRolRBAC,
  InscripcionProgramaSaludDTO,
  PacienteBeneficiario,
  ProgramaSaludDTO,
} from "../types/cesfam";
import { formatearRut, validarRutChilenoModulo11 } from "../utils/rutModulo11";
import { registrarEventoAuditoriaLocal } from "../utils/auditoriaLocal";

const PROGRAMAS_FALLBACK: ProgramaSaludDTO[] = [
  {
    id: 1,
    codigo_minsal: "GES-07-DM2",
    nombre: "GES #07 · Diabetes Mellitus Tipo 2",
    tipo_programa: "GES_AUGE",
    numero_garantia_ges: 7,
    periodicidad_retiro_dias: 30,
    descripcion: "Cobertura farmacológica gratuita con control mensual de cuotas.",
    activo: true,
  },
  {
    id: 2,
    codigo_minsal: "GES-21-HTA",
    nombre: "GES #21 · Hipertensión Arterial Primaria",
    tipo_programa: "GES_AUGE",
    numero_garantia_ges: 21,
    periodicidad_retiro_dias: 30,
    descripcion: "Control cardiovascular mensual con dispensación gratuita.",
    activo: true,
  },
  {
    id: 3,
    codigo_minsal: "CRON-PSCV",
    nombre: "Programa Pacientes Crónicos (PSCV)",
    tipo_programa: "CRONICO",
    numero_garantia_ges: null,
    periodicidad_retiro_dias: 30,
    descripcion: "Aseguramiento continuo de medicamentos para tratamientos crónicos.",
    activo: true,
  },
  {
    id: 4,
    codigo_minsal: "GES-70-HIPOTIR",
    nombre: "GES #70 · Hipotiroidismo",
    tipo_programa: "GES_AUGE",
    numero_garantia_ges: 70,
    periodicidad_retiro_dias: 30,
    descripcion: "Terapia hormonal tiroidea con cuotas programadas cada 30 días.",
    activo: true,
  },
];

const INSCRIPCIONES_FALLBACK: InscripcionProgramaSaludDTO[] = [
  {
    id: 1,
    paciente: 1,
    paciente_nombre: "María González Pérez",
    paciente_rut: "12.345.678-5",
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
    paciente_rut: "15.678.942-9",
    programa: 3,
    programa_nombre: "Programa Pacientes Crónicos (PSCV)",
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
    paciente_rut: "9.876.543-3",
    programa: 4,
    programa_nombre: "GES #70 · Hipotiroidismo",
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

const sumarDiasIso = (fechaBaseIso: string, dias: number): string => {
  const base = new Date(`${fechaBaseIso}T00:00:00`);
  if (Number.isNaN(base.getTime())) return enDias(dias);
  base.setDate(base.getDate() + dias);
  return base.toISOString().slice(0, 10);
};

export const ProgramasSalud: React.FC<{
  rol: CodigoRolRBAC;
  avisar: (m: string) => void;
}> = ({ rol, avisar }) => {
  const { meds } = useMedicamentos();

  const [tab, setTab] = useState<"inscripciones" | "programas">("inscripciones");
  const [programas, setProgramas] = useState<ProgramaSaludDTO[]>(PROGRAMAS_FALLBACK);
  const [pacientesApi, setPacientesApi] = useState<PacienteBeneficiario[]>([]);
  const [inscripciones, setInscripciones] =
    useState<InscripcionProgramaSaludDTO[]>(INSCRIPCIONES_FALLBACK);

  const [busqueda, setBusqueda] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<"TODOS" | "GES" | "CRONICO" | "ACTIVA">("TODOS");

  // Modal manual: + Inscribir Beneficiario en Programa
  const [modalInscripcion, setModalInscripcion] = useState(false);
  const [npRut, setNpRut] = useState("");
  const [npNombreCompleto, setNpNombreCompleto] = useState("");
  const [tipoProgramaSel, setTipoProgramaSel] = useState<"GES_AUGE" | "CRONICO">("GES_AUGE");
  const [selProgramaId, setSelProgramaId] = useState<number>(1);
  const [selMedId, setSelMedId] = useState<number>(0);
  const [dosisMensual, setDosisMensual] = useState<number>(30);
  const [cuotasTotales, setCuotasTotales] = useState<number>(12);
  const [fechaInicio, setFechaInicio] = useState<string>(() => enDias(0));
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [guardandoInscripcion, setGuardandoInscripcion] = useState(false);

  // Modal manual: + Nuevo Programa (GES / Crónicos)
  const [modalPrograma, setModalPrograma] = useState(false);
  const [progCodigo, setProgCodigo] = useState("");
  const [progNombre, setProgNombre] = useState("");
  const [progTipo, setProgTipo] = useState<"GES_AUGE" | "CRONICO">("GES_AUGE");
  const [progGarantia, setProgGarantia] = useState<string>("");
  const [progPeriodicidad, setProgPeriodicidad] = useState<number>(30);
  const [progDesc, setProgDesc] = useState("");

  const puedeEditar = rol === "ADMIN" || rol === "QF" || rol === "TECNICO";

  useEffect(() => {
    let mounted = true;
    Promise.all([
      obtenerProgramasSaludAPI().catch(() => []),
      obtenerPacientesAPI().catch(() => []),
      obtenerInscripcionesProgramasAPI().catch(() => []),
    ]).then(([progs, pacs, inscs]) => {
      if (!mounted) return;
      if (progs.length > 0) {
        setProgramas(progs);
        setSelProgramaId(progs[0].id);
      }
      if (pacs.length > 0) setPacientesApi(pacs);
      if (inscs.length > 0) setInscripciones(inscs);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Programas filtrados por el tipo elegido en el formulario manual (GES vs Crónicos)
  const programasDelTipo = useMemo(() => {
    const filtrados = programas.filter((p) =>
      tipoProgramaSel === "GES_AUGE"
        ? p.tipo_programa === "GES_AUGE"
        : p.tipo_programa !== "GES_AUGE"
    );
    return filtrados.length > 0 ? filtrados : programas;
  }, [programas, tipoProgramaSel]);

  useEffect(() => {
    if (programasDelTipo.length > 0 && !programasDelTipo.some((p) => p.id === selProgramaId)) {
      setSelProgramaId(programasDelTipo[0].id);
    }
  }, [programasDelTipo, selProgramaId]);

  const validacionRut = npRut.trim().length >= 8 ? validarRutChilenoModulo11(npRut) : null;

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
          i.programa_nombre.toUpperCase().includes("FOFAR") ||
          !i.programa_nombre.toUpperCase().includes("GES")
        );
      if (filtroTipo === "ACTIVA") return i.estado === "ACTIVA";
      return true;
    });
  }, [inscripciones, busqueda, filtroTipo]);

  const kpis = useMemo(() => {
    const rutsUnicos = new Set(inscripciones.map((i) => i.paciente_rut));
    const activas = inscripciones.filter((i) => i.estado === "ACTIVA");
    const gesCount = activas.filter((i) => i.programa_nombre.toUpperCase().includes("GES")).length;
    const cronicosCount = activas.length - gesCount;
    const cuotasPendientesTotales = activas.reduce((s, i) => s + i.cuotas_pendientes, 0);
    return {
      totalPacientes: rutsUnicos.size,
      activasCount: activas.length,
      gesCount,
      cronicosCount,
      cuotasPendientesTotales,
    };
  }, [inscripciones]);

  const abrirModalInscripcion = () => {
    setErrorForm(null);
    setNpRut("");
    setNpNombreCompleto("");
    setTipoProgramaSel("GES_AUGE");
    setSelMedId(0);
    setDosisMensual(30);
    setCuotasTotales(12);
    setFechaInicio(enDias(0));
    setModalInscripcion(true);
  };

  const guardarNuevaInscripcion = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorForm(null);
    if (!puedeEditar) {
      avisar("Acceso restringido (RBAC): Solo personal de Farmacia puede inscribir pacientes.");
      return;
    }

    const val = validarRutChilenoModulo11(npRut);
    if (!val.esValido) {
      setErrorForm(val.mensajeError || "El RUT ingresado no es válido según Módulo 11.");
      return;
    }
    const nombreLimpio = npNombreCompleto.trim();
    if (!nombreLimpio) {
      setErrorForm("Ingrese el nombre completo del paciente.");
      return;
    }
    if (!selMedId) {
      setErrorForm("Seleccione el medicamento asignado al programa.");
      return;
    }

    setGuardandoInscripcion(true);
    try {
      const rutFormateado = formatearRut(npRut);
      const partes = nombreLimpio.split(/\s+/);
      const nombres = partes[0];
      const apellidos = partes.slice(1).join(" ") || "Paciente APS";

      // Buscar paciente existente por RUT o crearlo manualmente
      const existente = pacientesApi.find(
        (p) => formatearRut(p.rut) === rutFormateado || p.rut === val.rutNormalizado
      );
      let pacienteIdFinal = existente?.id ?? 0;

      if (!pacienteIdFinal) {
        try {
          const pacCreado = await crearPacienteAPI({
            rut: val.rutNormalizado,
            nombres,
            apellidos,
            fecha_nacimiento: "1970-01-01",
            telefono: "+56900000000",
            direccion: "Jurisdicción CESFAM",
            tramo_fonasa: "B",
            patologias_declaradas: tipoProgramaSel === "GES_AUGE" ? "Programa GES" : "Paciente Crónico",
          });
          pacienteIdFinal = pacCreado.id;
          setPacientesApi((prev) => [pacCreado, ...prev]);
        } catch {
          pacienteIdFinal = Date.now();
        }
      }

      const fechaVencCob = sumarDiasIso(fechaInicio, Math.max(30, cuotasTotales * 30));
      try {
        const creada = await crearInscripcionProgramaAPI({
          paciente: pacienteIdFinal,
          programa: selProgramaId,
          medicamento: selMedId,
          dosis_mensual_unidades: Math.max(1, dosisMensual),
          cuotas_totales_autorizadas: Math.max(1, cuotasTotales),
          fecha_proximo_retiro: fechaInicio,
          fecha_vencimiento_cobertura: fechaVencCob,
        });
        setInscripciones((prev) => [creada, ...prev]);
      } catch {
        const progObj = programas.find((p) => p.id === selProgramaId) ?? programas[0];
        const medObj = meds.find((m) => m.id === selMedId) ?? meds[0];
        const local: InscripcionProgramaSaludDTO = {
          id: Date.now(),
          paciente: pacienteIdFinal,
          paciente_nombre: nombreLimpio,
          paciente_rut: rutFormateado,
          programa: progObj.id,
          programa_nombre: progObj.nombre,
          medicamento: medObj.id,
          medicamento_nombre: medObj.nombre_generico,
          dosis_mensual_unidades: Math.max(1, dosisMensual),
          cuotas_totales_autorizadas: Math.max(1, cuotasTotales),
          cuotas_consumidas: 0,
          cuotas_pendientes: Math.max(1, cuotasTotales),
          tiene_cuota_disponible: true,
          fecha_inscripcion: fechaInicio,
          fecha_ultimo_retiro: null,
          fecha_proximo_retiro: fechaInicio,
          fecha_vencimiento_cobertura: fechaVencCob,
          estado: "ACTIVA",
        };
        setInscripciones((prev) => [local, ...prev]);
      }

      setModalInscripcion(false);
      registrarEventoAuditoriaLocal({
        operacion: "Inscripción en Programa GES / Crónicos",
        registroAfectado: `${nombreLimpio} (${rutFormateado}) · ${cuotasTotales} cuotas`,
        entidad: "InscripcionProgramaSalud",
        rolOverride: rol,
        detalle: {
          paciente_nombre: nombreLimpio,
          paciente_rut: rutFormateado,
          tipo_programa: tipoProgramaSel,
          dosis_mensual: dosisMensual,
          cuotas_totales: cuotasTotales,
        },
      });
      avisar(`Paciente ${nombreLimpio} inscrito con ${cuotasTotales} cuotas mensuales.`);
    } catch (err: unknown) {
      setErrorForm(err instanceof Error ? err.message : "Error al registrar la inscripción.");
    } finally {
      setGuardandoInscripcion(false);
    }
  };

  const actualizarInscripcion = async (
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

  const registrarRetiroCuota = (insc: InscripcionProgramaSaludDTO) => {
    if (insc.estado !== "ACTIVA" || insc.cuotas_pendientes <= 0) return;
    const nuevasConsumidas = insc.cuotas_consumidas + 1;
    const finalizo = nuevasConsumidas >= insc.cuotas_totales_autorizadas;
    const hoy = enDias(0);
    const proximo = enDias(30);

    registrarEventoAuditoriaLocal({
      operacion: "Retiro de Cuota Programa GES / Crónicos",
      registroAfectado: `${insc.paciente_nombre} (${insc.paciente_rut}) · Cuota ${nuevasConsumidas}/${insc.cuotas_totales_autorizadas}`,
      entidad: "InscripcionProgramaSalud",
      rolOverride: rol,
      detalle: {
        programa: insc.programa_nombre,
        medicamento: insc.medicamento_nombre,
        cuota_registrada: nuevasConsumidas,
        cuotas_totales: insc.cuotas_totales_autorizadas,
        proximo_retiro: proximo,
      },
    });
    actualizarInscripcion(
      insc,
      {
        cuotas_consumidas: nuevasConsumidas,
        fecha_ultimo_retiro: hoy,
        fecha_proximo_retiro: proximo,
        estado: finalizo ? "FINALIZADA" : "ACTIVA",
      },
      finalizo
        ? `Retiro cuota ${nuevasConsumidas}/${insc.cuotas_totales_autorizadas} registrado. Ciclo finalizado para ${insc.paciente_nombre}.`
        : `Retiro cuota ${nuevasConsumidas}/${insc.cuotas_totales_autorizadas} registrado. Próximo retiro: ${proximo}.`
    );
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
        descripcion: progDesc.trim() || "Programa de cobertura farmacológica gratuita.",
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
          descripcion: progDesc.trim() || "Programa de cobertura gratuita.",
          activo: true,
        },
        ...prev,
      ]);
    }
    setModalPrograma(false);
    setProgCodigo("");
    setProgNombre("");
    setProgGarantia("");
    setProgDesc("");
    avisar(`Programa "${progNombre.trim()}" agregado al catálogo.`);
  };

  return (
    <div className="space-y-6">
      <PageTitle
        icon={<HeartPulse size={26} />}
        title="Programas GES y Crónicos"
        subtitle="Control manual de pacientes inscritos en programas GES/AUGE y crónicos, junto con sus cuotas periódicas de entrega"
      />

      <HelpBanner
        titulo="Control de Programas GES y Crónicos (RF-10)"
        pasos={[
          "Inscriba manualmente pacientes indicando RUT (Módulo 11), programa (GES o Crónicos), medicamento y cantidad de cuotas.",
          "Registre retiros de cuota (+30 días automático), renueve ciclos finalizados o suspenda/active tratamientos.",
          "Exporte la nómina actualizada de pacientes y cuotas a PDF o Excel.",
        ]}
      />

      {/* 3 Tarjetas KPI Superiores */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border-2 border-[#F5C2C6] bg-[#FCF0F1] p-4 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-[#9E0E15]">
            Pacientes en Programa
          </p>
          <p className="mt-1 text-3xl font-black text-[#1C0D0F]">{kpis.totalPacientes}</p>
          <p className="text-xs font-semibold text-slate-600">
            Total inscritos en programas de salud
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-emerald-900">
            Tratamientos Activos
          </p>
          <p className="mt-1 text-3xl font-black text-emerald-950">{kpis.activasCount}</p>
          <p className="text-xs font-semibold text-emerald-800">
            {kpis.gesCount} GES · {kpis.cronicosCount} Crónicos
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
          <p className="text-xs font-black uppercase tracking-wider text-amber-900">
            Retiros Próximos / Pendientes
          </p>
          <p className="mt-1 text-3xl font-black text-amber-950">{kpis.cuotasPendientesTotales}</p>
          <p className="text-xs font-semibold text-amber-800">
            Cuotas por entregar en ciclos activos
          </p>
        </div>
      </div>

      {/* 2 Pestañas Esenciales + Exportación PDF/Excel */}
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
            <span>Pacientes y Cuotas ({inscripciones.length})</span>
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
            <span>Catálogo de Programas (GES / Crónicos) ({programas.length})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              descargarReporteOficialBackend("pdf", "programas_salud")
                .then(() => avisar("Reporte PDF de Programas GES/Crónicos descargado."))
                .catch((e) => avisar(e.message))
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#9E0E15] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#7A0A10]"
          >
            <FileText size={14} />
            <span>PDF Oficial</span>
          </button>
          <button
            type="button"
            onClick={() =>
              descargarReporteOficialBackend("xlsx", "programas_salud")
                .then(() => avisar("Planilla Excel (.xlsx) de Programas GES/Crónicos descargada."))
                .catch((e) => avisar(e.message))
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            <FileSpreadsheet size={14} />
            <span>Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* PESTAÑA 1: PACIENTES Y CUOTAS */}
      {tab === "inscripciones" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  size={16}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por RUT, nombre, programa o fármaco..."
                  className="w-72 rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <select
                value={filtroTipo}
                onChange={(e) =>
                  setFiltroTipo(e.target.value as "TODOS" | "GES" | "CRONICO" | "ACTIVA")
                }
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700"
              >
                <option value="TODOS">Todos los programas</option>
                <option value="GES">Solo GES</option>
                <option value="CRONICO">Solo Crónicos</option>
                <option value="ACTIVA">Solo Activas</option>
              </select>
            </div>

            {puedeEditar && (
              <button
                type="button"
                onClick={abrirModalInscripcion}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-[#9E0E15]"
              >
                <UserPlus size={17} />
                <span>+ Inscribir Beneficiario en Programa</span>
              </button>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-[#FCF0F1] text-xs font-black uppercase text-[#5C1D22]">
                  <tr>
                    <th className="px-4 py-3">Paciente</th>
                    <th className="px-4 py-3">Programa</th>
                    <th className="px-4 py-3">Medicamento y Dosis Mensual</th>
                    <th className="px-4 py-3">Control de Cuotas</th>
                    <th className="px-4 py-3">Próximo Retiro y Estado</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {inscripcionesFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No se encontraron pacientes inscritos con ese criterio.
                      </td>
                    </tr>
                  ) : (
                    inscripcionesFiltradas.map((insc) => {
                      const pct = Math.min(
                        100,
                        Math.round(
                          (insc.cuotas_consumidas / Math.max(1, insc.cuotas_totales_autorizadas)) *
                            100
                        )
                      );
                      const unidadesPendientes =
                        insc.cuotas_pendientes * insc.dosis_mensual_unidades;
                      const esGes = insc.programa_nombre.toUpperCase().includes("GES");

                      return (
                        <tr key={insc.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{insc.paciente_nombre}</div>
                            <div className="font-mono text-xs text-slate-500">
                              RUT: {formatearRut(insc.paciente_rut)}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded-lg px-2.5 py-1 text-xs font-bold ${
                                esGes
                                  ? "bg-red-50 text-[#9E0E15] border border-red-200"
                                  : "bg-sky-50 text-sky-900 border border-sky-200"
                              }`}
                            >
                              {insc.programa_nombre}
                            </span>
                          </td>

                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{insc.medicamento_nombre}</div>
                            <div className="text-xs text-slate-500">
                              {insc.dosis_mensual_unidades} u. cada 30 días (Gratuito)
                            </div>
                          </td>

                          <td className="px-4 py-3 min-w-[180px]">
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-slate-800">
                                {insc.cuotas_consumidas} / {insc.cuotas_totales_autorizadas} cuotas
                              </span>
                              <span className="text-emerald-700">
                                {unidadesPendientes} u. pend.
                              </span>
                            </div>
                            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className={`h-full rounded-full ${
                                  insc.estado === "FINALIZADA"
                                    ? "bg-amber-500"
                                    : insc.estado === "SUSPENDIDA"
                                    ? "bg-slate-400"
                                    : "bg-emerald-600"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>

                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-mono text-xs font-bold text-slate-700">
                              {insc.fecha_proximo_retiro}
                            </div>
                            <span
                              className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-black uppercase ${
                                insc.estado === "ACTIVA"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : insc.estado === "FINALIZADA"
                                  ? "bg-slate-200 text-slate-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {insc.estado === "ACTIVA"
                                ? "Activa"
                                : insc.estado === "FINALIZADA"
                                ? "Finalizada"
                                : "Suspendida"}
                            </span>
                          </td>

                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {puedeEditar && (
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {insc.estado === "ACTIVA" && insc.cuotas_pendientes > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => registrarRetiroCuota(insc)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition"
                                  >
                                    <CheckCircle2 size={14} />
                                    <span>+ Registrar Retiro de Cuota</span>
                                  </button>
                                )}

                                {(insc.estado === "FINALIZADA" || insc.cuotas_pendientes === 0) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      actualizarInscripcion(
                                        insc,
                                        {
                                          cuotas_totales_autorizadas:
                                            insc.cuotas_totales_autorizadas + 6,
                                          estado: "ACTIVA",
                                          fecha_proximo_retiro: enDias(0),
                                        },
                                        `Ciclo renovado (+6 cuotas) para ${insc.paciente_nombre}.`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-sky-800 transition"
                                  >
                                    <RotateCcw size={13} />
                                    <span>Renovar Cuotas</span>
                                  </button>
                                )}

                                {insc.estado === "ACTIVA" ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      actualizarInscripcion(
                                        insc,
                                        { estado: "SUSPENDIDA" },
                                        `Tratamiento de ${insc.paciente_nombre} suspendido.`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
                                  >
                                    <PauseCircle size={13} />
                                    <span>Suspender</span>
                                  </button>
                                ) : insc.estado === "SUSPENDIDA" ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      actualizarInscripcion(
                                        insc,
                                        { estado: "ACTIVA" },
                                        `Tratamiento de ${insc.paciente_nombre} reactivado.`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 transition"
                                  >
                                    <PlayCircle size={13} />
                                    <span>Activar</span>
                                  </button>
                                ) : null}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* PESTAÑA 2: CATÁLOGO DE PROGRAMAS (GES / CRÓNICOS) */}
      {tab === "programas" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600">
              Programas de salud configurados para la asignación manual de cuotas periódicas.
            </p>
            {puedeEditar && (
              <button
                type="button"
                onClick={() => setModalPrograma(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-4 py-2 text-xs font-black text-white hover:bg-[#9E0E15]"
              >
                <Plus size={15} />
                <span>Nuevo Programa</span>
              </button>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {programas.map((p) => (
              <div
                key={p.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500">
                      {p.codigo_minsal}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                        p.tipo_programa === "GES_AUGE"
                          ? "bg-red-50 text-[#9E0E15]"
                          : "bg-sky-50 text-sky-900"
                      }`}
                    >
                      {p.tipo_programa === "GES_AUGE" ? "GES / AUGE" : "Crónicos"}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-black text-slate-900">{p.nombre}</h3>
                  <p className="mt-1 text-xs text-slate-600">{p.descripcion}</p>
                </div>
                <div className="pt-2 border-t border-slate-100 text-xs font-semibold text-slate-500 flex items-center justify-between">
                  <span>Periodicidad de retiro: cada {p.periodicidad_retiro_dias} días</span>
                  <span className="text-emerald-700 font-bold">Activo</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL MANUAL: + INSCRIBIR BENEFICIARIO EN PROGRAMA */}
      {modalInscripcion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-slate-900 px-6 py-4 text-white">
              <div className="flex items-center gap-2">
                <UserPlus size={18} className="text-red-400" />
                <h3 className="text-sm font-extrabold">Inscribir Beneficiario en Programa</h3>
              </div>
              <button
                type="button"
                onClick={() => setModalInscripcion(false)}
                className="rounded-lg p-1 hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={guardarNuevaInscripcion} autoComplete="off" className="space-y-4 p-6 text-xs">
              {errorForm && (
                <div className="rounded-xl border border-red-300 bg-red-50 p-3 font-semibold text-red-800">
                  {errorForm}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    RUT del Paciente (Módulo 11) *
                  </label>
                  <input
                    type="text"
                    required
                    value={npRut}
                    onChange={(e) => setNpRut(e.target.value)}
                    onBlur={() => setNpRut((r) => (r ? formatearRut(r) : r))}
                    placeholder="12.345.678-5"
                    className={`w-full rounded-xl border px-3 py-2 font-mono ${
                      validacionRut && !validacionRut.esValido
                        ? "border-red-500 bg-red-50"
                        : "border-slate-300"
                    }`}
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Nombre Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={npNombreCompleto}
                    onChange={(e) => setNpNombreCompleto(e.target.value)}
                    placeholder="Ej. María González Pérez"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Tipo de Programa *
                  </label>
                  <select
                    value={tipoProgramaSel}
                    onChange={(e) => setTipoProgramaSel(e.target.value as "GES_AUGE" | "CRONICO")}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold"
                  >
                    <option value="GES_AUGE">GES / AUGE</option>
                    <option value="CRONICO">Crónicos</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Programa Específico *
                  </label>
                  <select
                    value={selProgramaId}
                    onChange={(e) => setSelProgramaId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold"
                  >
                    {programasDelTipo.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Medicamento Asignado *
                </label>
                <select
                  required
                  value={selMedId}
                  onChange={(e) => setSelMedId(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold"
                >
                  <option value={0}>Seleccione medicamento...</option>
                  {meds.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre_generico} {m.concentracion} ({m.forma_farmaceutica})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Cantidad por Cuota Mensual *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={dosisMensual}
                    onChange={(e) => setDosisMensual(Math.max(1, Number(e.target.value) || 1))}
                    placeholder="Ej. 30 o 60"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Total de Cuotas *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    required
                    value={cuotasTotales}
                    onChange={(e) => setCuotasTotales(Math.max(1, Number(e.target.value) || 1))}
                    placeholder="Ej. 6 o 12"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    Fecha de Inicio *
                  </label>
                  <input
                    type="date"
                    required
                    value={fechaInicio}
                    onChange={(e) => setFechaInicio(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setModalInscripcion(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoInscripcion}
                  className="rounded-xl bg-[#C4121A] px-5 py-2 font-extrabold text-white hover:bg-[#9E0E15] disabled:opacity-50"
                >
                  {guardandoInscripcion ? "Guardando..." : "Guardar Inscripción"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL MANUAL: NUEVO PROGRAMA */}
      {modalPrograma && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-slate-900 px-6 py-4 text-white">
              <h3 className="text-sm font-extrabold">Nuevo Programa (GES / Crónicos)</h3>
              <button
                type="button"
                onClick={() => setModalPrograma(false)}
                className="rounded-lg p-1 hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={guardarNuevoPrograma} autoComplete="off" className="space-y-3 p-6 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Código *</label>
                  <input
                    type="text"
                    required
                    value={progCodigo}
                    onChange={(e) => setProgCodigo(e.target.value)}
                    placeholder="Ej. GES-39-ASMA"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Tipo *</label>
                  <select
                    value={progTipo}
                    onChange={(e) => setProgTipo(e.target.value as "GES_AUGE" | "CRONICO")}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-semibold"
                  >
                    <option value="GES_AUGE">GES / AUGE</option>
                    <option value="CRONICO">Crónicos</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Nombre del Programa *</label>
                <input
                  type="text"
                  required
                  value={progNombre}
                  onChange={(e) => setProgNombre(e.target.value)}
                  placeholder="Ej. GES #39 · Asma Bronquial"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {progTipo === "GES_AUGE" && (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700">N° Garantía GES</label>
                    <input
                      type="number"
                      value={progGarantia}
                      onChange={(e) => setProgGarantia(e.target.value)}
                      placeholder="Ej. 39"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Periodicidad (días)</label>
                  <input
                    type="number"
                    min={7}
                    value={progPeriodicidad}
                    onChange={(e) => setProgPeriodicidad(Math.max(7, Number(e.target.value) || 30))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700">Descripción</label>
                <input
                  type="text"
                  value={progDesc}
                  onChange={(e) => setProgDesc(e.target.value)}
                  placeholder="Breve descripción del programa..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
                <button
                  type="button"
                  onClick={() => setModalPrograma(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#C4121A] px-5 py-2 font-extrabold text-white hover:bg-[#9E0E15]"
                >
                  Guardar Programa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
