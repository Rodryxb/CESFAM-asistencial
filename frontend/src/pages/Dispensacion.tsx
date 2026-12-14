import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  FilePlus2,
  FileText,
  Hand,
  History,
  Lock,
  Pill,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import {
  ModalComprobanteDispensacion,
  ModalRecetaFormal,
  DatosComprobanteDispensacion,
} from "../components/DocumentosDispensacion";
import { registrarEventoAuditoriaLocal } from "../utils/auditoriaLocal";
import {
  consumirFiltroNavegacion,
  esLoteHabilDispensacion,
  sincronizarEstadoConBackend,
  stockBodegaHabilMed,
  stockVitrinaHabilMed,
  useMedicamentos,
} from "../data/demo";
import {
  crearRecetaMedicaAPI,
  ejecutarDispensacionAsistencialAPI,
  getLoggedUser,
  obtenerDispensacionesAPI,
  obtenerRecetasAPI,
  traspasarBodegaVitrinaAPI,
  validarArchivoRecetaAPI,
} from "../services/cesfamApi";
import {
  CodigoRolRBAC,
  LoteFarmaceutico,
  MedicamentoArsenal,
  RecetaMedicaBackendDTO,
  TipoRecetaMedica,
  UsuarioCESFAM,
} from "../types/cesfam";
import { formatearRut, validarRutChilenoModulo11 } from "../utils/rutModulo11";

interface DispensacionProps {
  avisar: (m: string) => void;
  usuarioAutenticado?: UsuarioCESFAM | null;
  rol?: CodigoRolRBAC;
}

type TabVentanilla = "PENDIENTES" | "ENTREGADAS" | "TODAS";

const ETIQUETA_ROL: Record<CodigoRolRBAC, string> = {
  ADMIN: "Administrador",
  QF: "Químico Farmacéutico",
  TECNICO: "Técnico en Farmacia",
  CLINICO: "Personal Clínico",
};

const ETIQUETA_TIPO_RECETA: Record<TipoRecetaMedica, string> = {
  FISICA: "Receta Simple",
  DIGITAL: "Receta Crónica",
  RETENIDA: "Receta Retenida",
};

const obtenerLotesHabilesVitrinaFEFO = (m?: MedicamentoArsenal): LoteFarmaceutico[] =>
  m
    ? [...m.lotes]
        .filter((l) => esLoteHabilDispensacion(l) && l.stock_vitrina > 0)
        .sort((a, b) => a.dias_para_vencer - b.dias_para_vencer)
    : [];

const diasHastaFecha = (fechaIso: string): number => {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const objetivo = new Date(`${fechaIso}T00:00:00`);
  return Math.ceil((objetivo.getTime() - hoy.getTime()) / (1000 * 60 * 60 * 24));
};

const esRecetaVencida = (r: RecetaMedicaBackendDTO): boolean =>
  r.estado === "VENCIDA" || (r.estado !== "DISPENSADA_TOTAL" && diasHastaFecha(r.fecha_vencimiento) < 0);

export const Dispensacion: React.FC<DispensacionProps> = ({
  avisar,
  usuarioAutenticado,
  rol,
}) => {
  const { meds } = useMedicamentos();
  const usuarioSesion = usuarioAutenticado ?? getLoggedUser();
  const rolActivo: CodigoRolRBAC = (
    rol || usuarioSesion?.codigo_rol || "TECNICO"
  ) as CodigoRolRBAC;

  const nombreFuncionario =
    usuarioSesion?.nombre_completo?.trim() ||
    [usuarioSesion?.first_name, usuarioSesion?.last_name].filter(Boolean).join(" ").trim() ||
    usuarioSesion?.username ||
    "Funcionario Farmacia";

  // Estado principal
  const [recetas, setRecetas] = useState<RecetaMedicaBackendDTO[]>([]);
  const [historialEntregas, setHistorialEntregas] = useState<Record<string, unknown>[]>([]);
  const [cargando, setCargando] = useState(true);
  const [vista, setVista] = useState<"VENTANILLA" | "HISTORIAL">("VENTANILLA");
  const [tab, setTab] = useState<TabVentanilla>("PENDIENTES");
  const [busqueda, setBusqueda] = useState("");

  // Receta activa / Modales
  const [recetaAtendiendo, setRecetaAtendiendo] = useState<RecetaMedicaBackendDTO | null>(null);
  const [recetaVerFormal, setRecetaVerFormal] = useState<RecetaMedicaBackendDTO | null>(null);
  const [comprobanteEmitido, setComprobanteEmitido] = useState<DatosComprobanteDispensacion | null>(null);

  // Estado de Entrega
  const [cantidadesEntrega, setCantidadesEntrega] = useState<Record<number, number>>({});
  const [esRetiroTercero, setEsRetiroTercero] = useState(false);
  const [terceroNombre, setTerceroNombre] = useState("");
  const [terceroRut, setTerceroRut] = useState("");
  const [terceroParentesco, setTerceroParentesco] = useState("");
  const [folioRetencion, setFolioRetencion] = useState("");
  const [observacionesEntrega, setObservacionesEntrega] = useState("");
  const [enviandoEntrega, setEnviandoEntrega] = useState(false);
  const [traspasandoMedId, setTraspasandoMedId] = useState<number | null>(null);

  // Estado Modal "+ Nueva Receta" (simple y manual)
  const [mostrarModalNuevaReceta, setMostrarModalNuevaReceta] = useState(false);
  const [validandoArchivo, setValidandoArchivo] = useState(false);
  const [archivoRecetaNombre, setArchivoRecetaNombre] = useState("");
  const [archivoRecetaEstado, setArchivoRecetaEstado] = useState<{
    ok: boolean;
    mensaje: string;
  } | null>(null);
  const [nrPacienteRut, setNrPacienteRut] = useState("");
  const [nrPacienteNombre, setNrPacienteNombre] = useState("");
  const [nrMedicoNombre, setNrMedicoNombre] = useState("");
  const [nrTipoReceta, setNrTipoReceta] = useState<TipoRecetaMedica>("FISICA");
  const [nrFechaEmision, setNrFechaEmision] = useState(() => new Date().toISOString().slice(0, 10));
  const [nrFechaVencimiento, setNrFechaVencimiento] = useState(() =>
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [nrDiagnostico, setNrDiagnostico] = useState("");
  const [nrItems, setNrItems] = useState<
    { medicamento_id: number; cantidad_prescrita: number; posologia: string; dias_tratamiento: number }[]
  >([]);
  const [guardandoReceta, setGuardandoReceta] = useState(false);
  const [errorCrearReceta, setErrorCrearReceta] = useState<string | null>(null);

  const avisarRef = useRef(avisar);
  avisarRef.current = avisar;

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    try {
      const [recetasData, dispData] = await Promise.all([
        obtenerRecetasAPI(),
        obtenerDispensacionesAPI().catch(() => []),
      ]);
      setRecetas(recetasData);
      setHistorialEntregas(dispData);
    } catch (err) {
      avisarRef.current(
        err instanceof Error ? err.message : "No fue posible cargar las recetas."
      );
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    const filtroNav = consumirFiltroNavegacion("dispensacion");
    if (filtroNav?.query) setBusqueda(filtroNav.query);
    if (rolActivo !== "CLINICO") {
      cargarDatos();
    }
  }, [cargarDatos, rolActivo]);

  const medsById = useMemo(() => {
    const map = new Map<number, MedicamentoArsenal>();
    meds.forEach((m) => map.set(m.id, m));
    return map;
  }, [meds]);

  useEffect(() => {
    if (mostrarModalNuevaReceta && nrItems.length === 0) {
      setNrItems([{ medicamento_id: 0, cantidad_prescrita: 30, posologia: "", dias_tratamiento: 30 }]);
    }
  }, [mostrarModalNuevaReceta, nrItems.length]);

  const abrirEntrega = useCallback(
    (receta: RecetaMedicaBackendDTO) => {
      const iniciales: Record<number, number> = {};
      receta.detalles.forEach((d) => {
        const med = medsById.get(d.medicamento);
        const stockVit = med ? stockVitrinaHabilMed(med) : d.medicamento_stock_vitrina ?? 0;
        iniciales[d.id] = Math.min(d.saldo_pendiente, Math.max(0, stockVit));
      });
      setCantidadesEntrega(iniciales);
      setEsRetiroTercero(false);
      setTerceroNombre("");
      setTerceroRut("");
      setTerceroParentesco("");
      setFolioRetencion(receta.folio_archivo_retenida || `RET-${receta.folio_receta}`);
      setObservacionesEntrega("");
      setRecetaAtendiendo(receta);
    },
    [medsById]
  );

  const atenderSiguientePaciente = useCallback(() => {
    const siguiente = recetas.find(
      (r) =>
        (r.estado === "VIGENTE" || r.estado === "DISPENSADA_PARCIAL") &&
        !esRecetaVencida(r)
    );
    if (siguiente) {
      abrirEntrega(siguiente);
    } else {
      avisar("No hay recetas pendientes vigentes en la cola de ventanilla.");
    }
  }, [recetas, abrirEntrega, avisar]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "n" && !recetaAtendiendo && !mostrarModalNuevaReceta) {
        e.preventDefault();
        atenderSiguientePaciente();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [atenderSiguientePaciente, recetaAtendiendo, mostrarModalNuevaReceta]);

  const conteos = useMemo(() => {
    let pendientes = 0;
    let entregadas = 0;
    recetas.forEach((r) => {
      if (r.estado === "DISPENSADA_TOTAL") entregadas += 1;
      else if (r.esta_vigente && !esRecetaVencida(r)) pendientes += 1;
    });
    return { pendientes, entregadas, todas: recetas.length };
  }, [recetas]);

  const recetasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return recetas.filter((r) => {
      const entregada = r.estado === "DISPENSADA_TOTAL";
      const vencida = esRecetaVencida(r);
      if (tab === "PENDIENTES" && (entregada || vencida || !r.esta_vigente)) return false;
      if (tab === "ENTREGADAS" && !entregada) return false;
      if (!q) return true;
      const medsTexto = r.detalles.map((d) => d.medicamento_nombre.toLowerCase()).join(" ");
      return (
        r.folio_receta.toLowerCase().includes(q) ||
        r.paciente_nombre.toLowerCase().includes(q) ||
        r.paciente_rut.toLowerCase().includes(q) ||
        r.medico_prescriptor_nombre.toLowerCase().includes(q) ||
        medsTexto.includes(q)
      );
    });
  }, [recetas, tab, busqueda]);

  // Bloqueo RBAC para Personal Clínico
  if (rolActivo === "CLINICO") {
    return (
      <div className="max-w-xl mx-auto mt-10 bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto mb-4">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-black text-slate-900">Acceso Restringido</h2>
        <p className="text-sm text-slate-600 mt-2">
          El perfil <strong>Personal Clínico</strong> no puede dispensar medicamentos en ventanilla.
        </p>
      </div>
    );
  }

  const handleTraspasoRapido = async (medicamentoId: number, cantidadSugerida: number) => {
    setTraspasandoMedId(medicamentoId);
    try {
      await traspasarBodegaVitrinaAPI(medicamentoId, Math.max(1, cantidadSugerida), "TRASPASO-FEFO");
      await sincronizarEstadoConBackend();
      await cargarDatos();
      avisar("Stock traspasado desde Bodega a Vitrina (FEFO).");
    } catch (err) {
      avisar(err instanceof Error ? err.message : "No fue posible traspasar stock.");
    } finally {
      setTraspasandoMedId(null);
    }
  };

  const handleCrearReceta = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorCrearReceta(null);

    if (!validarRutChilenoModulo11(nrPacienteRut).esValido) {
      setErrorCrearReceta("El RUT del paciente no es válido (Módulo 11).");
      return;
    }
    const itemsValidos = nrItems.filter((x) => x.medicamento_id > 0);
    if (itemsValidos.length === 0) {
      setErrorCrearReceta("Seleccione al menos un medicamento del arsenal.");
      return;
    }
    if (nrFechaVencimiento < nrFechaEmision) {
      setErrorCrearReceta("La fecha de vencimiento no puede ser anterior a la emisión.");
      return;
    }

    setGuardandoReceta(true);
    try {
      const creada = await crearRecetaMedicaAPI({
        paciente_rut_input: formatearRut(nrPacienteRut),
        paciente_nombre_input: nrPacienteNombre.trim(),
        paciente_tramo_input: "B",
        tipo_receta: nrTipoReceta,
        medico_prescriptor_nombre: nrMedicoNombre.trim() || "Médico Prescriptor",
        medico_prescriptor_rut: "11.111.111-1",
        diagnostico_cie10: nrDiagnostico.trim() || "Indicación Médica",
        fecha_emision: nrFechaEmision,
        fecha_vencimiento: nrFechaVencimiento,
        items_input: itemsValidos.map((it) => ({
          medicamento_id: it.medicamento_id,
          cantidad_prescrita: it.cantidad_prescrita,
          posologia: `${it.posologia.trim() || "Según indicación médica"} (${it.dias_tratamiento} días)`,
        })),
      });

      await sincronizarEstadoConBackend();
      await cargarDatos();
      setMostrarModalNuevaReceta(false);
      setNrPacienteRut("");
      setNrPacienteNombre("");
      setNrMedicoNombre("");
      setNrDiagnostico("");
      setNrItems([]);
      setErrorCrearReceta(null);
      registrarEventoAuditoriaLocal({
        operacion: "Registro de Receta Médica",
        registroAfectado: `Receta ${creada.folio_receta} · ${creada.paciente_nombre} (${creada.paciente_rut})`,
        entidad: "RecetaMedica",
        rolOverride: rolActivo,
        detalle: {
          folio_receta: creada.folio_receta,
          paciente_nombre: creada.paciente_nombre,
          paciente_rut: creada.paciente_rut,
          tipo_receta: creada.tipo_receta,
          medico: creada.medico_prescriptor_nombre,
          medicamentos: itemsValidos.length,
        },
      });
      avisar(`Receta ${creada.folio_receta} registrada.`);
      abrirEntrega(creada);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No fue posible registrar la receta.";
      setErrorCrearReceta(msg);
      avisar(msg);
    } finally {
      setGuardandoReceta(false);
    }
  };

  const handleConfirmarEntrega = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recetaAtendiendo) return;

    const itemsAEntregar = recetaAtendiendo.detalles
      .map((d) => ({
        detalle: d,
        cantidad: Number(cantidadesEntrega[d.id] || 0),
        med: medsById.get(d.medicamento),
      }))
      .filter((x) => x.cantidad > 0);

    if (itemsAEntregar.length === 0) {
      avisar("Indique una cantidad mayor a 0 en al menos un medicamento con stock disponible.");
      return;
    }

    // Bloqueo estricto de stock disponible y stock en vitrina antes de despachar
    for (const item of itemsAEntregar) {
      const stockVit = item.med
        ? stockVitrinaHabilMed(item.med)
        : item.detalle.medicamento_stock_vitrina ?? 0;
      const stockBod = item.med
        ? stockBodegaHabilMed(item.med)
        : item.detalle.medicamento_stock_bodega ?? 0;
      if (stockVit + stockBod <= 0) {
        avisar(`Sin stock disponible para ${item.detalle.medicamento_nombre}.`);
        return;
      }
      if (stockVit <= 0) {
        avisar(`Sin stock en Vitrina para ${item.detalle.medicamento_nombre}. Traspase desde Bodega primero.`);
        return;
      }
      if (item.cantidad > stockVit) {
        avisar(`Stock insuficiente en Vitrina para ${item.detalle.medicamento_nombre} (máx. ${stockVit} u.).`);
        return;
      }
    }

    if (esRetiroTercero) {
      if (!terceroNombre.trim() || !terceroParentesco.trim()) {
        avisar("Complete el nombre y parentesco del tercero que retira.");
        return;
      }
      if (!validarRutChilenoModulo11(terceroRut).esValido) {
        avisar("El RUT del tercero que retira no es válido (Módulo 11).");
        return;
      }
    }

    const tieneControlado =
      recetaAtendiendo.tipo_receta === "RETENIDA" ||
      itemsAEntregar.some((x) => x.detalle.medicamento_es_controlado || x.med?.es_controlado);

    setEnviandoEntrega(true);
    try {
      const resp = await ejecutarDispensacionAsistencialAPI({
        receta_id: recetaAtendiendo.id,
        receta_folio: recetaAtendiendo.folio_receta,
        paciente_rut: recetaAtendiendo.paciente_rut,
        paciente_nombre: recetaAtendiendo.paciente_nombre,
        paciente_tramo: recetaAtendiendo.paciente_tramo || "B",
        programa: recetaAtendiendo.diagnostico_cie10 || "Dispensación",
        medico_nombre: recetaAtendiendo.medico_prescriptor_nombre,
        medico_rut: recetaAtendiendo.medico_prescriptor_rut,
        es_retiro_tercero: esRetiroTercero,
        tercero_nombre: esRetiroTercero ? terceroNombre.trim() : "",
        tercero_rut: esRetiroTercero ? formatearRut(terceroRut) : "",
        tercero_parentesco: esRetiroTercero ? terceroParentesco.trim() : "",
        tercero_documento: esRetiroTercero ? "Cédula de Identidad verificada en ventanilla" : "",
        folio_retencion_isp: tieneControlado ? folioRetencion.trim() || `RET-${recetaAtendiendo.folio_receta}` : "",
        validacion_qf_controlado: tieneControlado,
        observaciones: observacionesEntrega.trim(),
        items: itemsAEntregar.map((x) => ({
          medicamento_id: x.detalle.medicamento,
          codigo_cenabast: x.detalle.medicamento_codigo_cenabast || x.med?.codigo_cenabast,
          nombre_generico: x.detalle.medicamento_nombre,
          cantidad: x.cantidad,
          posologia: x.detalle.posologia,
        })),
      });

      await sincronizarEstadoConBackend();
      await cargarDatos();

      registrarEventoAuditoriaLocal({
        operacion: "Dispensación asistencial gratuita ($0 Copago)",
        registroAfectado: `Dispensación ${resp.folio_comprobante} - Receta ${resp.folio_receta} (${recetaAtendiendo.paciente_nombre})`,
        entidad: "Dispensacion",
        rolOverride: rolActivo,
        detalle: {
          folio_comprobante: resp.folio_comprobante,
          folio_receta: resp.folio_receta,
          paciente_nombre: recetaAtendiendo.paciente_nombre,
          paciente_rut: recetaAtendiendo.paciente_rut,
          retira: esRetiroTercero ? `Tercero: ${terceroNombre.trim()} (${terceroRut})` : "Paciente Titular",
          items: itemsAEntregar.map((x) => ({
            medicamento: x.detalle.medicamento_nombre,
            cantidad: x.cantidad,
          })),
        },
      });

      setComprobanteEmitido({
        folio_comprobante: resp.folio_comprobante,
        folio_receta: resp.folio_receta,
        estado_receta: resp.estado_receta,
        fecha_hora: new Date().toLocaleString("es-CL"),
        hash_sha256: resp.comprobante_hash_sha256,
        paciente_nombre: recetaAtendiendo.paciente_nombre,
        paciente_rut: recetaAtendiendo.paciente_rut,
        paciente_tramo: recetaAtendiendo.paciente_tramo || "B",
        programa_salud: recetaAtendiendo.programa_nombre || "Dispensación Asistencial",
        medico_nombre: recetaAtendiendo.medico_prescriptor_nombre,
        es_retiro_tercero: esRetiroTercero,
        tercero_nombre: terceroNombre.trim(),
        tercero_rut: esRetiroTercero ? formatearRut(terceroRut) : "",
        tercero_parentesco: terceroParentesco.trim(),
        tercero_documento: esRetiroTercero ? "Cédula de Identidad verificada" : "",
        funcionario_nombre: nombreFuncionario,
        funcionario_rol: ETIQUETA_ROL[rolActivo],
        observaciones: observacionesEntrega.trim(),
        impacto_stock: resp.impacto_stock || [],
        items_entregados: (resp.impacto_stock || []).map((imp) => {
          const detMatch = itemsAEntregar.find((x) => x.detalle.medicamento === imp.medicamento_id);
          return {
            medicamento_nombre: imp.medicamento_nombre,
            posologia: detMatch?.detalle.posologia || "Según indicación médica",
            numero_lote: imp.numero_lote,
            fecha_vencimiento: imp.fecha_vencimiento,
            cantidad: imp.cantidad_entregada,
            es_controlado: Boolean(detMatch?.detalle.medicamento_es_controlado),
          };
        }),
      });

      setRecetaAtendiendo(null);
      avisar(`Entrega ${resp.folio_comprobante} registrada y stock descontado.`);
    } catch (err) {
      avisar(err instanceof Error ? err.message : "Error al registrar la entrega.");
    } finally {
      setEnviandoEntrega(false);
    }
  };

  // ============================================================================
  // VISTA DE ENTREGA DIRECTA DE UNA RECETA
  // ============================================================================
  if (recetaAtendiendo) {
    const totalUnidades = Object.values(cantidadesEntrega).reduce((a, n) => a + (Number(n) || 0), 0);
    const tieneControlado =
      recetaAtendiendo.tipo_receta === "RETENIDA" ||
      recetaAtendiendo.detalles.some((d) => d.medicamento_es_controlado);

    return (
      <div className="space-y-5 max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setRecetaAtendiendo(null)}
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700"
              title="Volver"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-lg font-black text-slate-900">
                Entregar Receta — {recetaAtendiendo.folio_receta}
              </h1>
              <p className="text-xs text-slate-500">
                Paciente: <strong className="text-slate-800">{recetaAtendiendo.paciente_nombre}</strong> (
                <code>{recetaAtendiendo.paciente_rut}</code>) · Médico: {recetaAtendiendo.medico_prescriptor_nombre}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRecetaVerFormal(recetaAtendiendo)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800"
          >
            <Eye className="w-4 h-4 text-red-700" />
            Ver Receta
          </button>
        </div>

        <form onSubmit={handleConfirmarEntrega} className="space-y-4">
          {/* Medicamentos y Lote FEFO */}
          {recetaAtendiendo.detalles.map((d) => {
            const med = medsById.get(d.medicamento);
            const primerLote = obtenerLotesHabilesVitrinaFEFO(med)[0];
            const stockVit = med ? stockVitrinaHabilMed(med) : d.medicamento_stock_vitrina ?? 0;
            const stockBod = med ? stockBodegaHabilMed(med) : d.medicamento_stock_bodega ?? 0;
            const maxEntregable = Math.min(d.saldo_pendiente, stockVit);
            const cantidad = cantidadesEntrega[d.id] ?? 0;

            return (
              <div key={d.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm text-slate-900">
                      {d.medicamento_nombre} {d.medicamento_concentracion || ""}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-xs font-bold">
                      Pendiente: {d.saldo_pendiente} u.
                    </span>
                  </div>
                  <span className="text-xs text-slate-500">{d.posologia}</span>
                </div>

                <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-7">
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Lote Próximo a Vencer (FEFO · Vitrina)
                    </label>
                    {primerLote ? (
                      <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-extrabold text-slate-900">{primerLote.numero_lote}</span>{" "}
                          <span className="text-emerald-700 font-bold">✓ FEFO</span>
                          <div className="text-slate-600 mt-0.5">
                            Vence: <strong>{primerLote.fecha_vencimiento}</strong> ({primerLote.dias_para_vencer} días)
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-bold text-emerald-800">Disponible Vitrina: {stockVit} u.</div>
                          <div className="text-[11px] text-slate-500">Bodega: {stockBod} u.</div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {stockBod > 0
                            ? `Sin stock en Vitrina. Hay ${stockBod} u. en Bodega.`
                            : "Sin stock vigente disponible."}
                        </span>
                        {stockBod > 0 && (
                          <button
                            type="button"
                            disabled={traspasandoMedId === d.medicamento}
                            onClick={() => handleTraspasoRapido(d.medicamento, Math.min(d.saldo_pendiente, stockBod))}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" />
                            {traspasandoMedId === d.medicamento ? "Traspasando..." : "Traspasar a Vitrina"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Cantidad a Entregar (Máx. {maxEntregable})
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={cantidad <= 0}
                        onClick={() =>
                          setCantidadesEntrega((prev) => ({ ...prev, [d.id]: Math.max(0, cantidad - 1) }))
                        }
                        className="px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-black text-slate-800 disabled:opacity-40"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={maxEntregable}
                        disabled={maxEntregable === 0}
                        value={cantidad}
                        onChange={(ev) => {
                          const val = Math.max(0, Math.min(maxEntregable, Number(ev.target.value) || 0));
                          setCantidadesEntrega((prev) => ({ ...prev, [d.id]: val }));
                        }}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-center text-sm font-bold text-slate-900 disabled:bg-slate-100"
                      />
                      <button
                        type="button"
                        disabled={stockVit <= 0 || cantidad >= stockVit}
                        onClick={() =>
                          setCantidadesEntrega((prev) => ({
                            ...prev,
                            [d.id]: Math.min(maxEntregable, cantidad + 1),
                          }))
                        }
                        className="px-3 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-black text-slate-800 disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {tieneControlado && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs">
              <label className="block font-bold text-amber-900 mb-1">
                Folio de Receta Retenida (Medicamento Controlado)
              </label>
              <input
                type="text"
                value={folioRetencion}
                onChange={(e) => setFolioRetencion(e.target.value)}
                className="w-full md:w-80 px-3 py-2 rounded-xl border border-amber-300 bg-white font-mono font-bold"
              />
            </div>
          )}

          {/* Quién Retira (Titular o Tercero) */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-red-700" />
                Quién Retira el Medicamento
              </h3>
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setEsRetiroTercero(false)}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    !esRetiroTercero ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                  }`}
                >
                  Paciente Titular
                </button>
                <button
                  type="button"
                  onClick={() => setEsRetiroTercero(true)}
                  className={`px-3 py-1.5 rounded-lg transition ${
                    esRetiroTercero ? "bg-blue-700 text-white shadow-sm" : "text-slate-500"
                  }`}
                >
                  Tercero Autorizado
                </button>
              </div>
            </div>

            {esRetiroTercero && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nombre Completo *</label>
                  <input
                    type="text"
                    required
                    value={terceroNombre}
                    onChange={(e) => setTerceroNombre(e.target.value)}
                    placeholder="Nombre de quien retira"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">RUT (Módulo 11) *</label>
                  <input
                    type="text"
                    required
                    value={terceroRut}
                    onChange={(e) => setTerceroRut(e.target.value)}
                    onBlur={() => setTerceroRut((r) => (r ? formatearRut(r) : r))}
                    placeholder="12.345.678-9"
                    className={`w-full px-3 py-2 rounded-xl border font-mono ${
                      terceroRut && !validarRutChilenoModulo11(terceroRut).esValido
                        ? "border-red-500 bg-red-50"
                        : "border-slate-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Parentesco / Vínculo *</label>
                  <input
                    type="text"
                    required
                    value={terceroParentesco}
                    onChange={(e) => setTerceroParentesco(e.target.value)}
                    placeholder="Ej. Padre, Madre, Hijo/a"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>
            )}

            <div className="text-xs">
              <label className="block font-bold text-slate-700 mb-1">Observaciones (Opcional)</label>
              <input
                type="text"
                value={observacionesEntrega}
                onChange={(e) => setObservacionesEntrega(e.target.value)}
                placeholder="Indicaciones o notas de la entrega..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setRecetaAtendiendo(null)}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviandoEntrega || totalUnidades === 0}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-sm disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {enviandoEntrega ? "Registrando Entrega..." : "Confirmar Entrega y Emitir Comprobante"}
            </button>
          </div>
        </form>

        {recetaVerFormal && (
          <ModalRecetaFormal receta={recetaVerFormal} onClose={() => setRecetaVerFormal(null)} />
        )}
      </div>
    );
  }

  // ============================================================================
  // VISTA PRINCIPAL: VENTANILLA DE ENTREGA DE MEDICAMENTOS
  // ============================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-6 h-6 text-red-700" />
            <h1 className="text-xl font-black text-slate-900 tracking-tight">
              Entrega de Medicamentos
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold">
              $0 Copago
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Busque al paciente o receta, verifique el lote FEFO disponible y confirme la entrega
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setVista("VENTANILLA")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold ${
              vista === "VENTANILLA"
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <FileText className="w-4 h-4" />
            Recetas
          </button>

          <button
            type="button"
            onClick={() => setVista("HISTORIAL")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold ${
              vista === "HISTORIAL"
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <History className="w-4 h-4" />
            Historial de Entregas ({historialEntregas.length})
          </button>

          <button
            type="button"
            onClick={cargarDatos}
            className="inline-flex items-center px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
            title="Actualizar"
          >
            <RefreshCw className={`w-4 h-4 ${cargando ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={atenderSiguientePaciente}
            title="Atender siguiente paciente pendiente (Alt+N)"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-extrabold"
          >
            <span>Siguiente</span>
            <kbd className="rounded bg-white px-1.5 py-0.5 text-[10px] font-black border border-emerald-200">
              Alt+N
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setMostrarModalNuevaReceta(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-extrabold shadow-sm"
          >
            <FilePlus2 className="w-4 h-4" />
            + Nueva Receta
          </button>
        </div>
      </div>

      {vista === "HISTORIAL" ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Folio / Fecha</th>
                  <th className="px-4 py-3">Paciente</th>
                  <th className="px-4 py-3">Medicamento y Lote FEFO</th>
                  <th className="px-4 py-3">Quién Retira</th>
                  <th className="px-4 py-3">Entregado por</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historialEntregas.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Aún no hay entregas registradas.
                    </td>
                  </tr>
                ) : (
                  historialEntregas.slice(0, 50).map((d, idx) => (
                    <tr key={String(d.id ?? idx)} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-900">
                          {String(d.codigo_dispensacion || "-")}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {d.fecha_dispensacion
                            ? new Date(String(d.fecha_dispensacion)).toLocaleString("es-CL")
                            : "-"}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{String(d.paciente_nombre || "-")}</div>
                        <div className="font-mono text-[11px] text-slate-500">{String(d.paciente_rut || "")}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {String(d.medicamento_nombre || "-")} × {String(d.cantidad_dispensada || 0)} u.
                        </div>
                        <div className="font-mono text-[11px] text-slate-500">
                          Lote: {String(d.numero_lote || "-")}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {d.es_retiro_tercero ? (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-bold">
                            {String(d.tercero_nombre || "")} ({String(d.tercero_parentesco || "Tercero")})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold">
                            Titular
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{String(d.dispensador_nombre || "-")}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm">
            <div className="relative">
              <Search className="w-4 h-4 text-red-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por RUT, Nombre del paciente, N° de Receta o Medicamento..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-red-500 outline-none text-sm"
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 pt-3 border-b border-slate-200 flex flex-wrap gap-1">
              {[
                { id: "PENDIENTES" as TabVentanilla, label: "Listas para Entregar", count: conteos.pendientes, dot: "bg-emerald-600" },
                { id: "ENTREGADAS" as TabVentanilla, label: "Entregadas", count: conteos.entregadas, dot: "bg-sky-600" },
                { id: "TODAS" as TabVentanilla, label: "Todas", count: conteos.todas, dot: "bg-slate-600" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold border-b-2 transition ${
                    tab === t.id
                      ? "border-slate-900 text-slate-900"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                  {t.label}
                  <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-extrabold">
                    {t.count}
                  </span>
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50/70 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3">Paciente</th>
                    <th className="px-5 py-3">Receta</th>
                    <th className="px-5 py-3">Medicamento y Stock</th>
                    <th className="px-5 py-3">Vigencia</th>
                    <th className="px-5 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cargando ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                        Cargando recetas...
                      </td>
                    </tr>
                  ) : recetasFiltradas.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-slate-400">
                        No hay recetas en esta vista. Usa <strong>+ Nueva Receta</strong> para crear una.
                      </td>
                    </tr>
                  ) : (
                    recetasFiltradas.map((r) => {
                      const dias = diasHastaFecha(r.fecha_vencimiento);
                      const entregada = r.estado === "DISPENSADA_TOTAL";
                      const vencida = esRecetaVencida(r);

                      return (
                        <tr key={r.id} className="hover:bg-slate-50/80">
                          <td className="px-5 py-3.5 align-top">
                            <div className="font-extrabold text-slate-900 text-sm">{r.paciente_nombre}</div>
                            <code className="font-mono font-bold text-slate-600">{r.paciente_rut}</code>
                          </td>

                          <td className="px-5 py-3.5 align-top">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-extrabold text-slate-900">{r.folio_receta}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold">
                                {ETIQUETA_TIPO_RECETA[r.tipo_receta]}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-1">{r.medico_prescriptor_nombre}</div>
                          </td>

                          <td className="px-5 py-3.5 align-top space-y-1.5">
                            {r.detalles.map((d) => {
                              const med = medsById.get(d.medicamento);
                              const stockVit = med ? stockVitrinaHabilMed(med) : d.medicamento_stock_vitrina ?? 0;
                              const stockBod = med ? stockBodegaHabilMed(med) : d.medicamento_stock_bodega ?? 0;
                              return (
                                <div key={d.id}>
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-slate-900">
                                      {d.medicamento_nombre} {d.medicamento_concentracion || ""}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                                      {d.saldo_pendiente > 0 ? `${d.saldo_pendiente} u.` : "Entregado"}
                                    </span>
                                  </div>
                                  <div className="mt-0.5">
                                    {stockVit > 0 ? (
                                      <span className="inline-block px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                        ✓ En vitrina: {stockVit}
                                      </span>
                                    ) : stockBod > 0 ? (
                                      <span className="inline-block px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[10px] font-bold">
                                        En bodega: {stockBod}
                                      </span>
                                    ) : (
                                      <span className="inline-block px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-700 text-[10px] font-bold">
                                        Sin stock
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </td>

                          <td className="px-5 py-3.5 align-top whitespace-nowrap">
                            <div className="font-bold text-slate-900">{r.fecha_vencimiento}</div>
                            <div className={`text-[11px] flex items-center gap-1 mt-0.5 ${vencida ? "text-red-600 font-bold" : "text-slate-500"}`}>
                              <Clock className="w-3 h-3" />
                              {entregada ? "Entregada" : vencida ? "Vencida" : `Vence en ${dias} días`}
                            </div>
                          </td>

                          <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!entregada && !vencida ? (
                                <button
                                  type="button"
                                  onClick={() => abrirEntrega(r)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                                >
                                  <Hand className="w-3.5 h-3.5" />
                                  Entregar
                                </button>
                              ) : (
                                <span
                                  className={`px-2.5 py-1.5 rounded-lg font-bold ${
                                    entregada
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : "bg-red-50 text-red-700 border border-red-200"
                                  }`}
                                >
                                  {entregada ? "Entregada" : "Vencida"}
                                </span>
                              )}

                              <button
                                type="button"
                                onClick={() => setRecetaVerFormal(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Ver
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* MODAL + NUEVA RECETA (SIMPLE Y DIRECTO) */}
      {mostrarModalNuevaReceta && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-200 my-6">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FilePlus2 className="w-5 h-5 text-red-400" />
                <h3 className="text-sm font-extrabold">Nueva Receta Médica</h3>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalNuevaReceta(false)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCrearReceta} autoComplete="off" className="p-6 space-y-4 text-xs">
              {errorCrearReceta && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-800 font-semibold">
                  {errorCrearReceta}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">RUT Paciente (Módulo 11) *</label>
                  <input
                    type="text"
                    required
                    value={nrPacienteRut}
                    onChange={(e) => setNrPacienteRut(e.target.value)}
                    onBlur={() => setNrPacienteRut((r) => (r ? formatearRut(r) : r))}
                    placeholder="12.345.678-9"
                    className={`w-full px-3 py-2 rounded-xl border font-mono ${
                      nrPacienteRut && !validarRutChilenoModulo11(nrPacienteRut).esValido
                        ? "border-red-500 bg-red-50"
                        : "border-slate-300"
                    }`}
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nombre Paciente *</label>
                  <input
                    type="text"
                    required
                    value={nrPacienteNombre}
                    onChange={(e) => setNrPacienteNombre(e.target.value)}
                    placeholder="Nombre completo del paciente"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tipo de Receta *</label>
                  <select
                    value={nrTipoReceta}
                    onChange={(e) => setNrTipoReceta(e.target.value as TipoRecetaMedica)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                  >
                    <option value="FISICA">Receta Simple</option>
                    <option value="DIGITAL">Receta Crónica</option>
                    <option value="RETENIDA">Receta Retenida</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Médico Prescriptor *</label>
                  <input
                    type="text"
                    required
                    value={nrMedicoNombre}
                    onChange={(e) => setNrMedicoNombre(e.target.value)}
                    placeholder="Nombre del médico"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha Emisión *</label>
                  <input
                    type="date"
                    required
                    value={nrFechaEmision}
                    onChange={(e) => setNrFechaEmision(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Fecha Vencimiento *</label>
                  <input
                    type="date"
                    required
                    value={nrFechaVencimiento}
                    onChange={(e) => setNrFechaVencimiento(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Diagnóstico Clínico</label>
                <input
                  type="text"
                  value={nrDiagnostico}
                  onChange={(e) => setNrDiagnostico(e.target.value)}
                  placeholder="Ej: Hipertensión Arterial / Cuadro Respiratorio"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="space-y-2.5 border-t border-slate-200 pt-3">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-red-700">
                  <Pill className="w-3.5 h-3.5" />
                  Medicamentos Indicados en la Receta
                </div>

                <div className="hidden md:grid md:grid-cols-12 gap-2 px-2 text-[11px] font-bold text-slate-700">
                  <div className="col-span-5">Medicamento (Stock Disponible)</div>
                  <div className="col-span-2">Cantidad</div>
                  <div className="col-span-3">Posología / Indicación</div>
                  <div className="col-span-2">Días Trat.</div>
                </div>

                {nrItems.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    <div className="md:col-span-5">
                      <select
                        required
                        value={it.medicamento_id}
                        onChange={(e) => {
                          const medId = Number(e.target.value);
                          setNrItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, medicamento_id: medId } : row))
                          );
                        }}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                      >
                        <option value={0}>Seleccione medicamento...</option>
                        {meds.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nombre_generico} {m.concentracion} (Vitrina: {stockVitrinaHabilMed(m)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <input
                        type="number"
                        min={1}
                        required
                        value={it.cantidad_prescrita}
                        onChange={(e) =>
                          setNrItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, cantidad_prescrita: Math.max(1, Number(e.target.value) || 1) } : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-bold text-center"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <input
                        type="text"
                        value={it.posologia}
                        onChange={(e) =>
                          setNrItems((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, posologia: e.target.value } : row))
                          )
                        }
                        placeholder="Ej. 1 comp cada 12 horas"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    <div className="md:col-span-2 flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        required
                        value={it.dias_tratamiento}
                        onChange={(e) =>
                          setNrItems((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, dias_tratamiento: Math.max(1, Number(e.target.value) || 1) } : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-bold text-center"
                      />
                      {nrItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setNrItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setNrItems((prev) => [
                      ...prev,
                      { medicamento_id: 0, cantidad_prescrita: 30, posologia: "", dias_tratamiento: 30 },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-700 font-bold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar Otro Medicamento
                </button>
              </div>

              {/* Adjuntar y validar archivo de receta digitalizada (RNF Seguridad: Magic Bytes + <= 5MB) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <Upload className="w-4 h-4 text-red-700" />
                  Adjuntar Receta Digitalizada (Opcional · PDF / JPG / PNG · Máx. 5 MB)
                </label>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) {
                      setArchivoRecetaNombre("");
                      setArchivoRecetaEstado(null);
                      return;
                    }
                    setArchivoRecetaNombre(file.name);
                    setValidandoArchivo(true);
                    try {
                      const res = await validarArchivoRecetaAPI(file);
                      setArchivoRecetaEstado({
                        ok: true,
                        mensaje: `✓ Archivo validado (${res.mime_type_verificado || file.type} · ${Math.round(file.size / 1024)} KB · Magic Bytes OK)`,
                      });
                    } catch (err: unknown) {
                      setArchivoRecetaEstado({
                        ok: false,
                        mensaje: err instanceof Error ? err.message : "Archivo rechazado por validación de seguridad.",
                      });
                    } finally {
                      setValidandoArchivo(false);
                    }
                  }}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white hover:file:bg-slate-800 cursor-pointer"
                />
                {validandoArchivo && (
                  <p className="text-[11px] font-bold text-slate-600">
                    Validando extensión, tamaño y firma Magic Bytes en el servidor...
                  </p>
                )}
                {archivoRecetaEstado && (
                  <p
                    className={`text-[11px] font-bold ${
                      archivoRecetaEstado.ok ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {archivoRecetaNombre}: {archivoRecetaEstado.mensaje}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMostrarModalNuevaReceta(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoReceta}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-extrabold shadow-sm disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {guardandoReceta ? "Registrando..." : "Registrar Receta y Pasar a Entregar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {recetaVerFormal && (
        <ModalRecetaFormal receta={recetaVerFormal} onClose={() => setRecetaVerFormal(null)} />
      )}
      {comprobanteEmitido && (
        <ModalComprobanteDispensacion
          comprobante={comprobanteEmitido}
          onClose={() => setComprobanteEmitido(null)}
        />
      )}
    </div>
  );
};
