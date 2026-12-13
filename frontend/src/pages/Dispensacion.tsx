import React, { useEffect, useMemo, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  HeartPulse,
  Lock,
  Mail,
  MapPin,
  Minus,
  Phone,
  Pill,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldAlert,
  Upload,
  UserCheck,
  UserRound,
  X,
} from "lucide-react";
import { HelpBanner, PageTitle } from "../components/ui";
import {
  actualizarCantidadItemReceta,
  actualizarDatosCompletosPaciente,
  agregarRecetaNuevaAPaciente,
  buscarPaciente,
  consumirFiltroNavegacion,
  descontarStockDispensacionFEFO,
  enDias,
  esLoteHabilDispensacion,
  FiltroNavegacionGlobal,
  PACIENTE_QR,
  PacienteDemo,
  registrarAsientoLibroControlados,
  registrarDispensacionEnHistorial,
  registrarOCargarPacienteQR,
  RegistroDispensacion,
  sincronizarEstadoConBackend,
  stockBodegaHabilMed,
  stockTotalHabilMed,
  stockVitrinaHabilMed,
  traspasarStockBodegaAVitrinaFEFO,
  useMedicamentos,
  verificarFrecuenciaRetiroPaciente,
} from "../data/demo";
import {
  crearPacienteAPI,
  crearRecetaMedicaAPI,
  ejecutarDispensacionAsistencialAPI,
  getLoggedUser,
  validarArchivoRecetaAPI,
} from "../services/cesfamApi";
import {
  extraerDatosCedulaQR,
  formatearRut as formatearRutConPuntos,
  validarRutChilenoModulo11,
} from "../utils/rutModulo11";
import {
  CodigoRolRBAC,
  LoteFarmaceutico,
  MedicamentoArsenal,
  TipoRecetaMedica,
  UsuarioCESFAM,
  ValidacionArchivoRecetaDTO,
} from "../types/cesfam";

/** FEFO en vitrina: primer lote hábil vigente con existencias disponibles en vitrina de atención. */
const loteFEFO = (m?: MedicamentoArsenal): LoteFarmaceutico | undefined =>
  m
    ? [...m.lotes]
        .filter((l) => esLoteHabilDispensacion(l) && l.stock_vitrina > 0)
        .sort((a, b) => a.dias_para_vencer - b.dias_para_vencer)[0]
    : undefined;

/** Próximo lote hábil en el recinto (incluyendo Bodega Central para trazabilidad e información). */
const loteFEFORecinto = (m?: MedicamentoArsenal): LoteFarmaceutico | undefined =>
  m
    ? [...m.lotes]
        .filter((l) => esLoteHabilDispensacion(l) && l.stock_total > 0)
        .sort((a, b) => a.dias_para_vencer - b.dias_para_vencer)[0]
    : undefined;

const esMedicamentoControladoISP = (m: MedicamentoArsenal): boolean =>
  Boolean(
    m.es_controlado ||
      m.requiere_receta_retenida ||
      m.tipo_controlado === "PSICOTROPICO" ||
      m.tipo_controlado === "ESTUPEFACIENTE"
  );

const ETIQUETA_ROL_DISPENSACION: Record<CodigoRolRBAC, string> = {
  ADMIN: "Admin",
  QF: "Químico Farmacéutico (Q.F.)",
  TECNICO: "Técnico en Farmacia",
  CLINICO: "Personal Clínico",
};

const FALLBACK_PROFESIONAL_POR_ROL: Record<CodigoRolRBAC, string> = {
  ADMIN: "Rodrigo Castro Sandoval",
  QF: "Nataly Caamaño Vega",
  TECNICO: "Camila Fuentes Rojas",
  CLINICO: "Matías Herrera Soto",
};

const formatearRut = (v: string) => {
  const l = v.replace(/[^0-9kK]/g, "").toUpperCase().slice(0, 9);
  return l.length > 1 ? `${l.slice(0, -1)}-${l.slice(-1)}` : l;
};

interface DispensacionProps {
  avisar: (m: string) => void;
  usuarioAutenticado?: UsuarioCESFAM | null;
  rol?: CodigoRolRBAC;
}

export const Dispensacion: React.FC<DispensacionProps> = ({
  avisar,
  usuarioAutenticado,
  rol,
}) => {
  const { meds, branding, pacientes, dispensaciones } = useMedicamentos();

  // Sincronización reactiva con la sesión activa del funcionario (nunca con el paciente)
  const [usuarioStorage, setUsuarioStorage] = useState<UsuarioCESFAM | null>(() => getLoggedUser());
  useEffect(() => {
    const syncUser = (e: Event) => {
      const custom = e as CustomEvent<UsuarioCESFAM>;
      setUsuarioStorage(custom.detail ?? getLoggedUser());
    };
    window.addEventListener("cesfam_user_updated", syncUser);
    return () => window.removeEventListener("cesfam_user_updated", syncUser);
  }, []);

  const usuarioSesion = usuarioAutenticado ?? usuarioStorage;
  const rolSesionEfectivo: CodigoRolRBAC = (
    rol && ["ADMIN", "QF", "TECNICO", "CLINICO"].includes(rol)
      ? rol
      : usuarioSesion?.codigo_rol && ["ADMIN", "QF", "TECNICO", "CLINICO"].includes(usuarioSesion.codigo_rol)
      ? usuarioSesion.codigo_rol
      : "TECNICO"
  ) as CodigoRolRBAC;

  const nombreProfesionalSesion = useMemo(() => {
    const desdeNombreCompleto = usuarioSesion?.nombre_completo?.trim();
    if (desdeNombreCompleto) return desdeNombreCompleto;
    const desdePartes = [usuarioSesion?.first_name, usuarioSesion?.last_name]
      .filter(Boolean)
      .join(" ")
      .trim();
    if (desdePartes) return desdePartes;
    if (usuarioSesion?.username?.trim()) return usuarioSesion.username.trim();
    return FALLBACK_PROFESIONAL_POR_ROL[rolSesionEfectivo];
  }, [usuarioSesion, rolSesionEfectivo]);

  const rolProfesionalSesion = ETIQUETA_ROL_DISPENSACION[rolSesionEfectivo] || rolSesionEfectivo;
  const profesionalResponsableDisplay = `${nombreProfesionalSesion} - ${rolProfesionalSesion}`;

  // Paciente activo (sincronizado con store reactivo)
  const [rutInput, setRutInput] = useState(PACIENTE_QR.rut);
  const [errorRut, setErrorRut] = useState<string | null>(null);
  const [pacienteRutActivo, setPacienteRutActivo] = useState<string>(PACIENTE_QR.rut);
  const [recetaIdx, setRecetaIdx] = useState(0);
  const [indicacionesPaciente, setIndicacionesPaciente] = useState("");
  const [folioEntrega, setFolioEntrega] = useState<string | null>(null);
  const [ultimoComprobante, setUltimoComprobante] = useState<RegistroDispensacion | null>(null);
  const [mostrarModalEntregaConforme, setMostrarModalEntregaConforme] = useState(false);
  const [mostrarModalComprobante, setMostrarModalComprobante] = useState(false);
  const rutInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-foco inmediato en ventanilla + recepción de pre-filtro desde Ctrl+K
  useEffect(() => {
    const fInicial = consumirFiltroNavegacion("dispensacion");
    if (fInicial?.query) {
      setRutInput(fInicial.query);
      setPacienteRutActivo(fInicial.query);
      setRecetaIdx(0);
    } else {
      setTimeout(() => rutInputRef.current?.focus(), 60);
    }

    const onFiltro = (e: Event) => {
      const f = (e as CustomEvent<FiltroNavegacionGlobal>).detail;
      if (f?.vistaDestino === "dispensacion" && f.query) {
        setRutInput(f.query);
        setPacienteRutActivo(f.query);
        setRecetaIdx(0);
        setErrorRut(null);
        consumirFiltroNavegacion("dispensacion");
      }
    };
    window.addEventListener("cesfam_filtro_navegacion", onFiltro);
    return () => window.removeEventListener("cesfam_filtro_navegacion", onFiltro);
  }, []);

  // Control de Retiro por Tercero Autorizado (RF-11 / Ley N° 20.584)
  const [quienRetira, setQuienRetira] = useState<"TITULAR" | "TERCERO_AUTORIZADO">("TITULAR");
  const [terceroNombre, setTerceroNombre] = useState("");
  const [terceroRut, setTerceroRut] = useState("");
  const [terceroParentesco, setTerceroParentesco] = useState("Hijo/a");
  const [terceroDocumento, setTerceroDocumento] = useState("Poder Simple Firmado + Cédula Física Paciente");

  // Control de Cuotas Mensuales y Bloqueo de Sobredispensación (RF-10 GES/Crónicos)
  const [autorizacionExcepcionalQF, setAutorizacionExcepcionalQF] = useState(false);
  const [motivoAutorizacionQF, setMotivoAutorizacionQF] = useState("Pérdida/robo justificado de medicamentos crónicos");

  // Control Normativo ISP para Medicamentos Controlados / Receta Retenida (D.S. 404 / 405)
  const [folioRetencionISP, setFolioRetencionISP] = useState("");
  const [validacionQFControlado, setValidacionQFControlado] = useState(false);
  const [qfValidadorControlado, setQfValidadorControlado] = useState(
    "Q.F. Nataly Caamaño Vega (D.T. · Reg. SIS 38910)"
  );

  // Estados para edición completa de datos personales y contacto del paciente
  const [modalEditarPaciente, setModalEditarPaciente] = useState(false);
  const [editNombre, setEditNombre] = useState("");
  const [editEdad, setEditEdad] = useState(67);
  const [editTelefono, setEditTelefono] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editDireccion, setEditDireccion] = useState("");
  const [editTramo, setEditTramo] = useState("FONASA A");

  // Registro de Nueva Receta Médica (RF-08) y Validación de Archivo Digitalizado (RNF Seguridad)
  const [modalNuevaReceta, setModalNuevaReceta] = useState(false);
  const [nrTipo, setNrTipo] = useState<TipoRecetaMedica>("DIGITAL");
  const [nrFolio, setNrFolio] = useState("");
  const [nrMedicoNombre, setNrMedicoNombre] = useState("Dra. Camila Soto (Médico APS)");
  const [nrMedicoRut, setNrMedicoRut] = useState("11.111.111-1");
  const [nrDiagnostico, setNrDiagnostico] = useState("I10 · Hipertensión Arterial Primaria (GES #21)");
  const [nrPrograma, setNrPrograma] = useState<"GES" | "Crónicos" | "Morbilidad">("GES");
  const [nrItems, setNrItems] = useState<{ medicamentoId: number; cantidad: number; posologia: string }[]>([
    { medicamentoId: 1, cantidad: 30, posologia: "1 comprimido cada 12 horas con alimentos" },
  ]);
  const [nrError, setNrError] = useState<string | null>(null);
  const [archivoValidado, setArchivoValidado] = useState<ValidacionArchivoRecetaDTO | null>(null);
  const [errorArchivoUpload, setErrorArchivoUpload] = useState<string | null>(null);
  const [validandoArchivo, setValidandoArchivo] = useState(false);

  const [serialCarnetVerificado, setSerialCarnetVerificado] = useState<string | null>(null);

  // Estados del Escáner Real de Cédula QR (Cámara Web / Foto / Lector USB)
  const [mostrarModalQR, setMostrarModalQR] = useState(false);
  const [camaraActiva, setCamaraActiva] = useState(false);
  const [errorQR, setErrorQR] = useState<string | null>(null);
  const [textoManualQR, setTextoManualQR] = useState("");
  const [nombreTitularQR, setNombreTitularQR] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const paciente: PacienteDemo = useMemo(() => {
    return buscarPaciente(pacienteRutActivo) ?? pacientes[0] ?? PACIENTE_QR;
  }, [pacienteRutActivo, pacientes]);

  const recetaActiva = paciente.recetas[recetaIdx] ?? paciente.recetas[0];

  // Control de Frecuencia y Cuota Mensual de 30 días (RF-10 GES/Crónicos) en tiempo real
  const alertaCuota = useMemo(() => {
    return verificarFrecuenciaRetiroPaciente(paciente.rut, recetaActiva?.id);
  }, [paciente.rut, recetaActiva?.id, dispensaciones]);

  // Reiniciar visaciones sensibles al cambiar de paciente o de receta
  useEffect(() => {
    setAutorizacionExcepcionalQF(false);
    setFolioRetencionISP("");
    setValidacionQFControlado(false);
  }, [paciente.rut, recetaActiva?.id]);

  useEffect(() => {
    if (rolSesionEfectivo === "QF") {
      setQfValidadorControlado(`${nombreProfesionalSesion} (Q.F. Sesión Activa)`);
    }
  }, [rolSesionEfectivo, nombreProfesionalSesion]);

  const medPorId = (id: number) => meds.find((m) => m.id === id) ?? meds[0];

  const abrirModalEditarPaciente = () => {
    setEditNombre(paciente.nombre);
    setEditEdad(paciente.edad);
    setEditTelefono(paciente.telefono || "");
    setEditEmail(paciente.email || "");
    setEditDireccion(paciente.direccion || "");
    setEditTramo(paciente.tramo || "FONASA A");
    setModalEditarPaciente(true);
  };

  const guardarEdicionPaciente = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editNombre.trim()) {
      avisar("El nombre del paciente no puede estar vacío.");
      return;
    }
    actualizarDatosCompletosPaciente(paciente.rut, {
      nombre: editNombre.trim(),
      edad: Number(editEdad) || paciente.edad,
      telefono: editTelefono.trim(),
      email: editEmail.trim(),
      direccion: editDireccion.trim(),
      tramo: editTramo,
    });
    const partes = editNombre.trim().split(" ");
    const tramoLetra = (["A", "B", "C", "D"] as const).find((t) => editTramo.includes(t)) || "B";
    const anioNac = new Date().getFullYear() - (Number(editEdad) || 55);
    crearPacienteAPI({
      rut: paciente.rut,
      nombres: partes[0] || editNombre.trim(),
      apellidos: partes.slice(1).join(" ") || "Beneficiario APS",
      fecha_nacimiento: `${anioNac}-06-15`,
      telefono: editTelefono.trim() || "+56900000000",
      direccion: editDireccion.trim() || "Jurisdicción CESFAM",
      tramo_fonasa: tramoLetra,
      patologias_declaradas: paciente.programa || "Atención Primaria APS",
    }).catch(() => undefined);
    setModalEditarPaciente(false);
    avisar(`✓ Datos personales y de contacto actualizados para ${editNombre.trim()}.`);
  };

  const manejarValidacionArchivoSeguro = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorArchivoUpload(null);
    setValidandoArchivo(true);
    try {
      const resultado = await validarArchivoRecetaAPI(file);
      setArchivoValidado(resultado);
      avisar(
        `✔ Documento "${resultado.nombre_archivo}" adjuntado y verificado correctamente.`
      );
    } catch (err: unknown) {
      setArchivoValidado(null);
      const msg =
        err instanceof Error
          ? err.message
          : "Archivo no válido: adjunte un documento PDF, PNG o JPG de hasta 5 MB.";
      setErrorArchivoUpload(msg);
      avisar(`⛔ ${msg}`);
    } finally {
      setValidandoArchivo(false);
    }
  };

  const guardarNuevaRecetaMedica = async (e: React.FormEvent) => {
    e.preventDefault();
    setNrError(null);
    if (rolSesionEfectivo === "CLINICO") {
      setNrError("Acceso restringido: Solo personal de Farmacia registra recetas en ventanilla.");
      return;
    }
    const valMedRut = validarRutChilenoModulo11(nrMedicoRut);
    if (!valMedRut.esValido) {
      setNrError(`RUT del médico prescriptor inválido: ${valMedRut.mensajeError}`);
      return;
    }
    if (nrItems.length === 0) {
      setNrError("Agregue al menos un medicamento prescrito a la receta.");
      return;
    }

    for (const it of nrItems) {
      const medSel = meds.find((x) => x.id === it.medicamentoId);
      if (!medSel || stockTotalHabilMed(medSel) <= 0) {
        setNrError(
          `No se puede cargar para despacho "${medSel?.nombre_generico ?? "el fármaco seleccionado"}": producto agotado sin stock vigente disponible (0 u.).`
        );
        return;
      }
    }

    const folioGenerado =
      nrFolio.trim().toUpperCase() || `RX-${Math.floor(10000 + Math.random() * 89999)}`;

    try {
      const creadaBackend = await crearRecetaMedicaAPI({
        folio_receta: folioGenerado,
        paciente_rut_input: paciente.rut,
        paciente_nombre_input: paciente.nombre,
        paciente_tramo_input: paciente.tramo,
        tipo_receta: nrTipo,
        medico_prescriptor_nombre: nrMedicoNombre.trim(),
        medico_prescriptor_rut: valMedRut.rutNormalizado,
        diagnostico_cie10: nrDiagnostico.trim() || "Atención Primaria APS",
        folio_archivo_retenida: nrTipo === "RETENIDA" ? folioGenerado : "",
        observaciones: archivoValidado
          ? `Respaldo digital verificado: ${archivoValidado.nombre_archivo} (${archivoValidado.mime_type_verificado})`
          : "",
        validar_fhir: nrTipo === "DIGITAL",
        items_input: nrItems.map((it) => ({
          medicamento_id: it.medicamentoId,
          cantidad_prescrita: Math.max(1, it.cantidad),
          posologia: it.posologia.trim() || "Según indicación médica APS",
        })),
      });

      agregarRecetaNuevaAPaciente(paciente.rut, {
        id: creadaBackend.folio_receta,
        fecha: enDias(0),
        medico: nrMedicoNombre.trim(),
        programa: nrPrograma,
        items: nrItems.map((it) => ({
          medicamentoId: it.medicamentoId,
          cantidad: Math.max(1, it.cantidad),
          indicacion: it.posologia.trim() || "Según indicación médica APS",
        })),
      });
      setRecetaIdx(0);
      setModalNuevaReceta(false);
      avisar(`✓ Receta ${creadaBackend.folio_receta} (${nrTipo}) registrada en PostgreSQL y activa para dispensar.`);
    } catch {
      agregarRecetaNuevaAPaciente(paciente.rut, {
        id: folioGenerado,
        fecha: enDias(0),
        medico: nrMedicoNombre.trim(),
        programa: nrPrograma,
        items: nrItems.map((it) => ({
          medicamentoId: it.medicamentoId,
          cantidad: Math.max(1, it.cantidad),
          indicacion: it.posologia.trim() || "Según indicación médica APS",
        })),
      });
      setRecetaIdx(0);
      setModalNuevaReceta(false);
      avisar(`✓ Receta ${folioGenerado} registrada para ${paciente.nombre}.`);
    }
  };

  const detenerCamaraQR = () => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamaraActiva(false);
  };

  useEffect(() => {
    return () => {
      detenerCamaraQR();
    };
  }, []);

  const procesarResultadoQR = (rawPayload: string) => {
    const resultado = extraerDatosCedulaQR(rawPayload);
    if (!resultado.esValido || !resultado.rutNormalizado) {
      setErrorQR(
        resultado.mensajeError ??
          "El código QR no contiene un RUN/RUT chileno válido de Cédula de Identidad."
      );
      return false;
    }

    const { paciente: cargado, esNuevo } = registrarOCargarPacienteQR(
      resultado.rutNormalizado,
      nombreTitularQR.trim() || undefined
    );

    detenerCamaraQR();
    setMostrarModalQR(false);
    setErrorQR(null);
    setErrorRut(null);
    setRutInput(cargado.rut);
    setPacienteRutActivo(cargado.rut);
    setRecetaIdx(0);
    setSerialCarnetVerificado(resultado.serialDocumento ?? (resultado.esUrlRegistroCivil ? "SIDIV-OK" : null));

    if (esNuevo) {
      setEditNombre(cargado.nombre);
      setEditEdad(cargado.edad);
      setEditTelefono(cargado.telefono || "");
      setEditEmail(cargado.email || "");
      setEditDireccion(cargado.direccion || "");
      setEditTramo(cargado.tramo || "FONASA A");
      setModalEditarPaciente(true);
      avisar(
        `Cédula QR leída (${cargado.rut}): Ficha creada automáticamente. Confirme sus datos de contacto.`
      );
    } else {
      avisar(`Cédula QR verificada: Ficha clínica de ${cargado.nombre} (${cargado.rut}) cargada.`);
    }
    return true;
  };

  const iniciarCamaraQR = async () => {
    setErrorQR(null);
    detenerCamaraQR();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorQR(
        "Su navegador no permite acceso directo a cámara web. Puede subir una foto del QR de su carnet o usar el lector de texto abajo."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCamaraActiva(true);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const escanearFrame = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas || !streamRef.current) return;

        if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imageData.data, imageData.width, imageData.height, {
              inversionAttempts: "dontInvert",
            });
            if (code && code.data) {
              const ok = procesarResultadoQR(code.data);
              if (ok) return;
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(escanearFrame);
      };

      rafRef.current = window.requestAnimationFrame(escanearFrame);
    } catch (err) {
      setCamaraActiva(false);
      setErrorQR(
        "No se pudo acceder a la cámara (verifique los permisos del navegador o suba una foto del QR de su carnet)."
      );
    }
  };

  const manejarSubidaImagenQR = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorQR(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Intentar a distintas escalas y recortes para fotos de celular de alta resolución
        const escalas = [1, 0.6, 1.5];
        for (const esc of escalas) {
          canvas.width = Math.max(200, Math.round(img.width * esc));
          canvas.height = Math.max(200, Math.round(img.height * esc));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "attemptBoth",
          });
          if (code && code.data) {
            if (procesarResultadoQR(code.data)) return;
          }
        }

        setErrorQR(
          "No se logró detectar el código QR en la imagen. Asegúrese de enfocar de cerca el código QR del reverso de su Cédula de Identidad con buena iluminación."
        );
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const manejarBusqueda = (e: React.FormEvent) => {
    e.preventDefault();
    const limpio = rutInput.trim();
    if (!limpio) {
      setErrorRut("Ingrese un RUT chileno o escanee el QR de su carnet.");
      return;
    }

    // Si el usuario escaneó una URL completa con lector USB en la barra de búsqueda
    const desdeQR = extraerDatosCedulaQR(limpio);
    if (desdeQR.esValido && desdeQR.rutNormalizado) {
      const { paciente: p, esNuevo } = registrarOCargarPacienteQR(desdeQR.rutNormalizado);
      setErrorRut(null);
      setRutInput(p.rut);
      setPacienteRutActivo(p.rut);
      setRecetaIdx(0);
      if (esNuevo) {
        setEditNombre(p.nombre);
        setEditEdad(p.edad);
        setEditTelefono(p.telefono || "");
        setEditEmail(p.email || "");
        setEditDireccion(p.direccion || "");
        setEditTramo(p.tramo || "FONASA A");
        setModalEditarPaciente(true);
        avisar(`Ficha activa creada para RUT ${p.rut}. Confirme sus datos.`);
      } else {
        avisar(`Ficha clínica de ${p.nombre} cargada.`);
      }
      return;
    }

    const val = validarRutChilenoModulo11(limpio);
    if (!val.esValido) {
      setErrorRut(val.mensajeError ?? "RUT inválido según dígito verificador Módulo 11.");
      return;
    }

    const { paciente: encontrado, esNuevo } = registrarOCargarPacienteQR(val.rutNormalizado);
    setErrorRut(null);
    setRutInput(encontrado.rut);
    setPacienteRutActivo(encontrado.rut);
    setRecetaIdx(0);
    if (esNuevo) {
      setEditNombre(encontrado.nombre);
      setEditEdad(encontrado.edad);
      setEditTelefono(encontrado.telefono || "");
      setEditEmail(encontrado.email || "");
      setEditDireccion(encontrado.direccion || "");
      setEditTramo(encontrado.tramo || "FONASA A");
      setModalEditarPaciente(true);
      avisar(`RUT válido (${encontrado.rut}): Ficha creada para atención.`);
    } else {
      avisar(`Ficha clínica de ${encontrado.nombre} cargada.`);
    }
  };

  const abrirModalEscanerQR = () => {
    setErrorQR(null);
    setTextoManualQR("");
    setMostrarModalQR(true);
    setTimeout(() => {
      iniciarCamaraQR();
    }, 100);
  };

  const cambiarCantidadPrescrita = (medicamentoId: number, nuevaCantidad: number) => {
    if (!recetaActiva) return;
    const medObj = meds.find((x) => x.id === medicamentoId);
    const stockVitDisponible = medObj ? stockVitrinaHabilMed(medObj) : 0;
    if (stockVitDisponible <= 0) {
      avisar(
        `⛔ Sin stock disponible en vitrina para ${medObj?.nombre_generico ?? "este medicamento"} (0 u.).`
      );
      return;
    }
    const cantRedondeada = Math.max(1, Math.round(nuevaCantidad || 1));
    if (cantRedondeada > stockVitDisponible) {
      actualizarCantidadItemReceta(paciente.rut, recetaActiva.id, medicamentoId, stockVitDisponible);
      avisar(
        `⚠ No es posible superar el stock disponible en vitrina para ${medObj?.nombre_generico} (máximo ${stockVitDisponible} u.).`
      );
      return;
    }
    actualizarCantidadItemReceta(paciente.rut, recetaActiva.id, medicamentoId, cantRedondeada);
  };

  const abastecerVitrinaDesdeBodega = (m: MedicamentoArsenal, faltante: number) => {
    if (rolSesionEfectivo === "CLINICO") {
      avisar("Acceso restringido: Solo personal de Farmacia puede traspasar stock a vitrina.");
      return;
    }
    const bodHabil = stockBodegaHabilMed(m);
    const cantMover = Math.min(Math.max(1, faltante), bodHabil);
    if (cantMover <= 0) {
      avisar(`⛔ No existen unidades vigentes en Bodega Central para ${m.nombre_generico}.`);
      return;
    }
    const res = traspasarStockBodegaAVitrinaFEFO(m.id, cantMover);
    if (res.movidas > 0) {
      const lotesTxt = res.lotesImpactados.map((l) => `${l.lote} (${l.cantidad} u.)`).join(" + ");
      avisar(
        `✓ Traspaso FEFO ejecutado: ${res.movidas} u. de ${m.nombre_generico} movidas de Bodega a Vitrina [${lotesTxt}].`
      );
    }
  };

  const lineas = useMemo(() => {
    if (!recetaActiva) return [];
    return recetaActiva.items
      .map((it) => {
        const m = medPorId(it.medicamentoId);
        if (!m) return null;
        return {
          it,
          m,
          cantidad: it.cantidad,
          lote: loteFEFO(m),
        };
      })
      .filter(
        (
          x
        ): x is {
          it: { medicamentoId: number; indicacion: string; cantidad: number };
          m: MedicamentoArsenal;
          cantidad: number;
          lote: LoteFarmaceutico | undefined;
        } => x !== null
      );
  }, [recetaActiva, meds]);

  // Consolidación de unidades solicitadas por medicamento en la receta activa
  const totalSolicitadoPorMed = useMemo(() => {
    const mapa = new Map<number, number>();
    for (const { m, cantidad } of lineas) {
      mapa.set(m.id, (mapa.get(m.id) ?? 0) + cantidad);
    }
    return mapa;
  }, [lineas]);

  const itemsControlados = useMemo(
    () => lineas.filter(({ m }) => esMedicamentoControladoISP(m)),
    [lineas]
  );
  const tieneControladosISP = itemsControlados.length > 0;

  // Validación en vivo del RUT Módulo 11 para Tercero Autorizado (RF-11)
  const validacionRutTerceroEnVivo = useMemo(() => {
    const limpio = terceroRut.trim();
    if (!limpio) {
      return { vacio: true, esValido: false, rutNormalizado: "", mensajeError: "El RUT del tercero es obligatorio." };
    }
    const res = validarRutChilenoModulo11(limpio);
    return {
      vacio: false,
      esValido: res.esValido,
      rutNormalizado: res.rutNormalizado,
      mensajeError: res.mensajeError,
    };
  }, [terceroRut]);

  // Reglas estrictas que bloquean el botón "Registrar Entrega" con mensajes claros
  const motivosBloqueoEntrega = useMemo(() => {
    const motivos: string[] = [];

    if (rolSesionEfectivo === "CLINICO") {
      motivos.push(
        "Acceso denegado (RBAC): El perfil 'Personal Clínico' no está facultado para dispensar medicamentos en ventanilla."
      );
    }

    if (lineas.length === 0) {
      motivos.push("No hay medicamentos prescritos en la receta seleccionada.");
    }

    // Validación estricta de existencias vigentes FEFO en Vitrina (impide dispensar productos sin stock)
    const medRevisados = new Set<number>();
    for (const { m, lote } of lineas) {
      if (medRevisados.has(m.id)) continue;
      medRevisados.add(m.id);

      const totalSolicitado = totalSolicitadoPorMed.get(m.id) ?? 0;
      const stockVit = stockVitrinaHabilMed(m);
      const stockBod = stockBodegaHabilMed(m);
      const nombreMed = `${m.nombre_generico} ${m.concentracion}`.trim();

      if (totalSolicitado <= 0) {
        motivos.push(`La cantidad a dispensar de ${nombreMed} debe ser mayor a cero.`);
      } else if (stockVit <= 0 && stockBod <= 0) {
        motivos.push(
          `Sin stock disponible para ${nombreMed}: producto agotado (0 u. vigentes en Vitrina y Bodega Central).`
        );
      } else if (stockVit <= 0) {
        motivos.push(
          `Sin stock en Vitrina para ${nombreMed}: solicita ${totalSolicitado} u. y hay 0 u. en ventanilla (${stockBod} u. disponibles en Bodega Central; realice traspaso FEFO a vitrina primero).`
        );
      } else if (!lote) {
        motivos.push(`Sin lote FEFO vigente disponible en Vitrina para ${nombreMed}.`);
      } else if (totalSolicitado > stockVit) {
        motivos.push(
          `Stock insuficiente en Vitrina para ${nombreMed}: solicita ${totalSolicitado} u. y solo hay ${stockVit} u. disponibles en vitrina${
            stockBod > 0 ? ` (${stockBod} u. adicionales en Bodega Central)` : ""
          }.`
        );
      }
    }

    if (alertaCuota.alertaSobredispensacion && !autorizacionExcepcionalQF) {
      motivos.push(
        "Falta la Autorización Excepcional del Químico Farmacéutico (Q.F.) para habilitar el Retiro Anticipado (cuota mensual de 30 días ya entregada)."
      );
    }

    if (tieneControladosISP) {
      const faltaFolio = !folioRetencionISP.trim();
      const faltaQF = !validacionQFControlado;
      if (faltaFolio && faltaQF) {
        motivos.push(
          "Control ISP / Receta Retenida: debe ingresar el Folio de Retención y confirmar la validación del Químico Farmacéutico."
        );
      } else if (faltaFolio) {
        motivos.push(
          "Control ISP / Receta Retenida: falta ingresar el Folio de Retención obligatorio."
        );
      } else if (faltaQF) {
        motivos.push(
          "Control ISP / Receta Retenida: falta confirmar la validación obligatoria del Químico Farmacéutico."
        );
      }
    }

    if (quienRetira === "TERCERO_AUTORIZADO") {
      const faltantes: string[] = [];
      if (!terceroNombre.trim()) faltantes.push("Nombre Completo");
      if (validacionRutTerceroEnVivo.vacio) faltantes.push("RUT");
      if (!terceroParentesco.trim()) faltantes.push("Parentesco/Vínculo");
      if (!terceroDocumento.trim()) faltantes.push("Documento de Acreditación");

      if (faltantes.length > 0) {
        motivos.push(
          `Retiro por tercero autorizado: complete los datos obligatorios (${faltantes.join(", ")}).`
        );
      }
      if (!validacionRutTerceroEnVivo.vacio && !validacionRutTerceroEnVivo.esValido) {
        motivos.push(
          `RUT del Tercero Autorizado inválido: ${validacionRutTerceroEnVivo.mensajeError || "verifique el dígito verificador Módulo 11."}`
        );
      }
    }

    return motivos;
  }, [
    lineas,
    totalSolicitadoPorMed,
    rolSesionEfectivo,
    alertaCuota.alertaSobredispensacion,
    autorizacionExcepcionalQF,
    tieneControladosISP,
    folioRetencionISP,
    validacionQFControlado,
    quienRetira,
    terceroNombre,
    validacionRutTerceroEnVivo,
    terceroParentesco,
    terceroDocumento,
  ]);

  const entregaBloqueada = motivosBloqueoEntrega.length > 0;

  const registrarEntrega = () => {
    if (entregaBloqueada) {
      avisar(`⛔ ${motivosBloqueoEntrega[0]}`);
      return;
    }

    // Doble guardia sincrónica de existencias FEFO antes de descontar inventario o emitir comprobante
    for (const [medId, totalSolicitado] of totalSolicitadoPorMed.entries()) {
      const medActual = meds.find((x) => x.id === medId);
      const stockVitActual = medActual ? stockVitrinaHabilMed(medActual) : 0;
      if (!medActual || totalSolicitado <= 0 || stockVitActual < totalSolicitado) {
        avisar(
          `⛔ Operación bloqueada: stock insuficiente en vitrina para ${medActual?.nombre_generico ?? "el fármaco"} (disponible: ${stockVitActual} u., solicitado: ${totalSolicitado} u.).`
        );
        return;
      }
    }

    const fechaHoraActual = `${new Date().toLocaleDateString("es-CL")} ${new Date().toLocaleTimeString(
      "es-CL",
      {
        hour: "2-digit",
        minute: "2-digit",
      }
    )}`;
    const nuevoFolio = `20261019-${Math.floor(1000 + Math.random() * 9000)}`;
    const rutTerceroFormateado =
      quienRetira === "TERCERO_AUTORIZADO"
        ? formatearRutConPuntos(validacionRutTerceroEnVivo.rutNormalizado || terceroRut)
        : undefined;
    const folioISPNormalizado = tieneControladosISP ? folioRetencionISP.trim().toUpperCase() : undefined;

    // 1. Actualizar stock en tiempo real bajo orden FEFO (solo vitrina vigente)
    for (const { m, cantidad, lote } of lineas) {
      const saldoPrevioHabil = stockTotalHabilMed(m);
      const descontado = descontarStockDispensacionFEFO(m.id, cantidad, {
        permitirRespaldoBodega: false,
      });
      if (!descontado) {
        avisar(
          `⛔ No fue posible descontar stock FEFO para ${m.nombre_generico} ${m.concentracion}: existencias insuficientes en vitrina.`
        );
        return;
      }

      if (esMedicamentoControladoISP(m) && folioISPNormalizado) {
        const saldoPost = Math.max(0, saldoPrevioHabil - cantidad);
        registrarAsientoLibroControlados({
          folio: folioISPNormalizado,
          folioRecetaRetenida: folioISPNormalizado,
          fecha: new Date().toISOString().slice(0, 10),
          paciente: paciente.nombre,
          pacienteRut: paciente.rut,
          medicamento: `${m.nombre_generico} ${m.concentracion}`,
          lote: lote?.numero_lote ?? "LOT-FEFO",
          tipo: m.tipo_controlado === "ESTUPEFACIENTE" ? "Estupefaciente" : "Psicotrópico",
          cantidad,
          receta: `Retenida (${recetaActiva?.id ?? "RX"})`,
          saldo: saldoPost,
          qfAutoriza: qfValidadorControlado,
        });
      }
    }

    // 2. Construir y guardar registro oficial con trazabilidad completa
    const nuevoRegistro: RegistroDispensacion = {
      folio: nuevoFolio,
      fechaHora: fechaHoraActual,
      pacienteRut: paciente.rut,
      pacienteNombre: paciente.nombre,
      pacienteEdad: paciente.edad,
      pacienteTramo: paciente.tramo,
      programa: recetaActiva?.programa ?? paciente.programa,
      recetaId: recetaActiva?.id ?? "RX-REC-01",
      medico: recetaActiva?.medico ?? "Dra. Camila Soto (Médico APS)",
      dispensadoPor: profesionalResponsableDisplay,
      quienRetira,
      terceroRut: rutTerceroFormateado,
      terceroNombre: quienRetira === "TERCERO_AUTORIZADO" ? terceroNombre.trim() : undefined,
      terceroParentesco: quienRetira === "TERCERO_AUTORIZADO" ? terceroParentesco.trim() : undefined,
      terceroDocumento: quienRetira === "TERCERO_AUTORIZADO" ? terceroDocumento.trim() : undefined,
      autorizacionExcepcionalQF: alertaCuota.alertaSobredispensacion && autorizacionExcepcionalQF,
      motivoAutorizacionQF:
        alertaCuota.alertaSobredispensacion && autorizacionExcepcionalQF
          ? motivoAutorizacionQF
          : undefined,
      estadoCuota: alertaCuota.alertaSobredispensacion
        ? "SOBREDISPENSACION_AUTORIZADA_QF"
        : "CUOTA_VIGENTE_OK",
      folioRetencionISP: folioISPNormalizado,
      validadoPorQF: tieneControladosISP ? qfValidadorControlado : undefined,
      items: lineas.map(({ it, m, cantidad, lote }) => ({
        medicamentoId: m.id,
        nombre: m.nombre_generico,
        concentracion: m.concentracion,
        forma: m.forma_farmaceutica,
        lote: lote?.numero_lote ?? "LOT-FEFO-2026",
        cantidad,
        indicacion: it.indicacion,
        esControladoISP: esMedicamentoControladoISP(m),
        tipoControlado: m.tipo_controlado,
      })),
      observaciones: [
        indicacionesPaciente.trim(),
        quienRetira === "TERCERO_AUTORIZADO"
          ? `Retirado por tercero autorizado: ${terceroNombre.trim()} (${terceroParentesco}, RUT: ${rutTerceroFormateado}). Documento: ${terceroDocumento}.`
          : `Retiro presencial efectuado por el propio paciente titular (${paciente.nombre}, RUT: ${paciente.rut}).`,
        tieneControladosISP && folioISPNormalizado
          ? `[Control ISP / Receta Retenida]: Folio ${folioISPNormalizado} · Validado por ${qfValidadorControlado}`
          : undefined,
        alertaCuota.alertaSobredispensacion && autorizacionExcepcionalQF
          ? `[Autorización Excepcional QF]: ${motivoAutorizacionQF}`
          : undefined,
      ]
        .filter(Boolean)
        .join(" | "),
    };

    setFolioEntrega(nuevoFolio);
    setUltimoComprobante(nuevoRegistro);
    registrarDispensacionEnHistorial(nuevoRegistro);

    // 3. Persistir transaccionalmente en Backend Django REST Framework + PostgreSQL / ImmutableAuditDAG
    ejecutarDispensacionAsistencialAPI({
      paciente_rut: paciente.rut,
      paciente_nombre: paciente.nombre,
      paciente_edad: paciente.edad,
      paciente_tramo: paciente.tramo,
      programa: recetaActiva?.programa ?? paciente.programa,
      receta_folio: recetaActiva?.id ?? "RX-REC-01",
      medico_nombre: recetaActiva?.medico ?? "Dra. Camila Soto (Médico APS)",
      es_retiro_tercero: quienRetira === "TERCERO_AUTORIZADO",
      tercero_nombre: quienRetira === "TERCERO_AUTORIZADO" ? terceroNombre.trim() : "",
      tercero_rut: quienRetira === "TERCERO_AUTORIZADO" ? (validacionRutTerceroEnVivo.rutNormalizado || terceroRut.trim()) : "",
      tercero_parentesco: quienRetira === "TERCERO_AUTORIZADO" ? terceroParentesco.trim() : "",
      tercero_documento: quienRetira === "TERCERO_AUTORIZADO" ? terceroDocumento.trim() : "",
      autorizacion_excepcional_qf: alertaCuota.alertaSobredispensacion && autorizacionExcepcionalQF,
      motivo_autorizacion_qf:
        alertaCuota.alertaSobredispensacion && autorizacionExcepcionalQF ? motivoAutorizacionQF : "",
      folio_retencion_isp: folioISPNormalizado || "",
      validacion_qf_controlado: tieneControladosISP ? validacionQFControlado : false,
      observaciones: nuevoRegistro.observaciones,
      items: lineas.map(({ it, m, cantidad }) => ({
        medicamento_id: m.id,
        codigo_cenabast: m.codigo_cenabast,
        nombre_generico: m.nombre_generico,
        cantidad,
        posologia: it.indicacion,
      })),
    })
      .then((resApi) => {
        if (resApi?.folio_comprobante) {
          setFolioEntrega(resApi.folio_comprobante);
          setUltimoComprobante((prev) =>
            prev ? { ...prev, folio: resApi.folio_comprobante } : prev
          );
        }
        sincronizarEstadoConBackend();
      })
      .catch((err: unknown) => {
        if (err instanceof Error && !/Failed to fetch|NetworkError|Load failed/i.test(err.message)) {
          avisar(`⛔ ${err.message}`);
          sincronizarEstadoConBackend();
        }
      });

    // 4. Mostrar comprobante oficial de dispensación de inmediato
    avisar(`✓ Entrega N° ${nuevoFolio} registrada: stock actualizado en tiempo real y comprobante emitido.`);
    setMostrarModalEntregaConforme(true);
  };

  const cancelarLimpiar = () => {
    setIndicacionesPaciente("");
    setErrorRut(null);
    setQuienRetira("TITULAR");
    setTerceroNombre("");
    setTerceroRut("");
    setTerceroParentesco("Hijo/a");
    setTerceroDocumento("Poder Simple Firmado + Cédula Física Paciente");
    setAutorizacionExcepcionalQF(false);
    setFolioRetencionISP("");
    setValidacionQFControlado(false);
    setMostrarModalEntregaConforme(false);
    setMostrarModalComprobante(false);
    avisar("Formulario de entrega reiniciado.");
  };

  const atenderSiguientePaciente = () => {
    setRutInput("");
    setErrorRut(null);
    setIndicacionesPaciente("");
    setFolioEntrega(null);
    setUltimoComprobante(null);
    setQuienRetira("TITULAR");
    setTerceroNombre("");
    setTerceroRut("");
    setTerceroParentesco("Hijo/a");
    setTerceroDocumento("Poder Simple Firmado + Cédula Física Paciente");
    setAutorizacionExcepcionalQF(false);
    setFolioRetencionISP("");
    setValidacionQFControlado(false);
    setMostrarModalEntregaConforme(false);
    setMostrarModalComprobante(false);
    setTimeout(() => {
      rutInputRef.current?.focus();
      rutInputRef.current?.select();
    }, 50);
    avisar("✓ Ventanilla lista para escanear o ingresar el siguiente RUT.");
  };

  useEffect(() => {
    const onKeyAltN = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        atenderSiguientePaciente();
      }
    };
    window.addEventListener("keydown", onKeyAltN);
    return () => window.removeEventListener("keydown", onKeyAltN);
  }, []);

  const abrirImprimir = () => {
    if (!folioEntrega && !ultimoComprobante) {
      avisar("Debe registrar y finalizar la entrega del producto antes de imprimir el comprobante.");
      return;
    }
    setMostrarModalComprobante(true);
  };

  const ejecutarImpresionNavegador = () => {
    avisar("Imprimiendo exclusivamente el comprobante oficial...");
    window.print();
  };

  /** Documento formal del comprobante para visualización limpia en modal e impresión en papel */
  const renderDocumentoComprobante = () => {
    const comp = ultimoComprobante;
    const folioDoc = comp?.folio || folioEntrega || "20261019-4587";
    const fechaHoraDoc =
      comp?.fechaHora ||
      `${new Date().toLocaleDateString("es-CL")} ${new Date().toLocaleTimeString("es-CL", {
        hour: "2-digit",
        minute: "2-digit",
      })}`;
    const pacNombre = comp?.pacienteNombre ?? paciente.nombre;
    const pacRut = comp?.pacienteRut ?? paciente.rut;
    const pacEdad = comp?.pacienteEdad ?? paciente.edad;
    const pacTramo = comp?.pacienteTramo ?? paciente.tramo;
    const progDoc = comp?.programa ?? recetaActiva?.programa ?? paciente.programa;
    const recIdDoc = comp?.recetaId ?? recetaActiva?.id ?? "REC-2026-001";
    const medicoDoc = comp?.medico ?? recetaActiva?.medico ?? "Dr. Carlos Rojas (Médico Cirujano APS)";
    const dispensadorDoc = comp?.dispensadoPor ?? profesionalResponsableDisplay;
    const retiroTipo = comp?.quienRetira ?? quienRetira;
    const retTerceroNombre = comp?.terceroNombre ?? terceroNombre;
    const retTerceroRut = comp?.terceroRut ?? terceroRut;
    const retTerceroParentesco = comp?.terceroParentesco ?? terceroParentesco;
    const retTerceroDoc = comp?.terceroDocumento ?? terceroDocumento;
    const folioRetDoc = comp?.folioRetencionISP ?? (tieneControladosISP ? folioRetencionISP : undefined);
    const qfControlDoc = comp?.validadoPorQF ?? (tieneControladosISP ? qfValidadorControlado : undefined);
    const visacionAnticipada =
      comp?.autorizacionExcepcionalQF ??
      (alertaCuota.alertaSobredispensacion && autorizacionExcepcionalQF);
    const motivoAnticipadoDoc = comp?.motivoAutorizacionQF ?? motivoAutorizacionQF;

    const filasTabla = comp
      ? comp.items.map((it) => {
          const medDoc = medPorId(it.medicamentoId);
          const vencLoteExacto = medDoc?.lotes.find((l) => l.numero_lote === it.lote)?.fecha_vencimiento;
          return {
            id: it.medicamentoId,
            nombreCompleto: `${it.nombre} ${it.concentracion}`,
            forma: it.forma,
            lote: it.lote,
            vencimiento:
              vencLoteExacto ??
              loteFEFORecinto(medDoc)?.fecha_vencimiento ??
              "Vigente FEFO",
            cantidad: it.cantidad,
            indicacion: it.indicacion,
            esControlado: Boolean(it.esControladoISP),
          };
        })
      : lineas.map(({ it, m, cantidad, lote }) => ({
          id: m.id,
          nombreCompleto: `${m.nombre_generico} ${m.concentracion}`,
          forma: m.forma_farmaceutica,
          lote: lote?.numero_lote ?? "LOT-FEFO",
          vencimiento: lote?.fecha_vencimiento ?? "2026-12",
          cantidad,
          indicacion: it.indicacion,
          esControlado: esMedicamentoControladoISP(m),
        }));

    return (
      <div className="comprobante-oficial-print rounded-xl border border-slate-300 bg-white p-6 text-slate-900 shadow-sm">
        {/* Encabezado Oficial */}
        <div className="border-b-2 border-slate-900 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {branding.logoUrl ? (
                <img
                  src={branding.logoUrl}
                  alt={branding.sigla}
                  className="h-14 w-14 object-contain"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded border border-slate-900 bg-slate-100 text-xs font-black">
                  MINSAL
                </div>
              )}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  República de Chile · Ministerio de Salud · Red Asistencial
                </p>
                <h2 className="text-base font-black uppercase text-slate-900">
                  {branding.sigla} · {branding.nombreCentro}
                </h2>
                <p className="text-[11px] text-slate-600">
                  {branding.servicioSalud} · Farmacia Asistencial APS
                </p>
              </div>
            </div>

            <div className="rounded border border-slate-800 bg-slate-50 p-2 text-right">
              <p className="text-[10px] font-bold uppercase text-slate-600">Folio Dispensación</p>
              <p className="font-mono text-sm font-black text-slate-900">N° {folioDoc}</p>
              <p className="text-[10px] text-slate-500">{fechaHoraDoc} hrs</p>
            </div>
          </div>

          <div className="mt-2.5 rounded bg-slate-100 py-1 text-center border border-slate-300">
            <p className="text-xs font-black uppercase tracking-wider text-slate-900">
              Comprobante de Dispensación y Entrega Gratuita de Medicamentos (APS / MINSAL)
            </p>
          </div>
        </div>

        {/* Identificación del Paciente, Quién Retira y Prescripción */}
        <div className="my-3 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded border border-slate-300 bg-slate-50/70 p-2.5 text-xs">
          <div className="space-y-0.5">
            <p>
              <strong className="text-slate-900">Paciente Titular:</strong> {pacNombre}
            </p>
            <p>
              <strong className="text-slate-900">RUT:</strong> {pacRut} &nbsp;|&nbsp;{" "}
              <strong className="text-slate-900">Edad:</strong> {pacEdad} años
            </p>
            <p>
              <strong className="text-slate-900">N° Ficha:</strong> 245678 &nbsp;|&nbsp;{" "}
              <strong className="text-slate-900">Tramo:</strong> {pacTramo}
            </p>
            <p>
              <strong className="text-slate-900">Programa:</strong> {progDoc}
            </p>
            {retiroTipo === "TERCERO_AUTORIZADO" ? (
              <div className="mt-1 border-t border-slate-200 pt-1 text-[11px] font-bold text-slate-800">
                <span className="text-[#C4121A]">Retira Tercero Autorizado (Ley N° 20.584):</span>{" "}
                {retTerceroNombre} (RUT: {retTerceroRut} · {retTerceroParentesco})
                <br />
                <span className="font-normal text-slate-600">
                  Acreditación: {retTerceroDoc}
                </span>
              </div>
            ) : (
              <p className="border-t border-slate-200 pt-1 text-[11px] font-semibold text-emerald-900">
                ✓ Retira presencialmente el Paciente Titular ({pacNombre})
              </p>
            )}
          </div>

          <div className="space-y-0.5">
            <p>
              <strong className="text-slate-900">Receta Folio:</strong> {recIdDoc}
            </p>
            <p>
              <strong className="text-slate-900">Fecha Receta:</strong>{" "}
              {recetaActiva?.fecha || "2026-10-07"}
            </p>
            <p>
              <strong className="text-slate-900">Médico Prescriptor:</strong> {medicoDoc}
            </p>
            <p>
              <strong className="text-slate-900">Profesional Responsable:</strong> {dispensadorDoc}
            </p>
            {folioRetDoc && (
              <p className="border-t border-purple-300 pt-1 text-[10px] font-bold text-purple-950">
                [Control ISP / Receta Retenida]: Folio {folioRetDoc}
                {qfControlDoc ? ` · Validado por ${qfControlDoc}` : ""}
              </p>
            )}
            {visacionAnticipada && (
              <p className="border-t border-amber-300 pt-1 text-[10px] font-bold text-amber-900">
                [Autorización Excepcional Q.F.]: {motivoAnticipadoDoc}
              </p>
            )}
          </div>
        </div>

        {/* Tabla Oficial de Medicamentos */}
        <div className="my-3 overflow-x-auto">
          <table className="w-full border-collapse border border-slate-400 text-xs">
            <thead>
              <tr className="border-b border-slate-400 bg-slate-200 text-slate-900 font-bold">
                <th className="border-r border-slate-400 p-1.5 text-center w-8">N°</th>
                <th className="border-r border-slate-400 p-1.5 text-left">Fármaco y Concentración</th>
                <th className="border-r border-slate-400 p-1.5 text-left">Presentación</th>
                <th className="border-r border-slate-400 p-1.5 text-center">Lote FEFO</th>
                <th className="border-r border-slate-400 p-1.5 text-center">Vence</th>
                <th className="border-r border-slate-400 p-1.5 text-center">Cantidad</th>
                <th className="p-1.5 text-left">Posología / Dosis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {filasTabla.map((fila, idx) => (
                <tr key={`${fila.id}-${idx}`}>
                  <td className="border-r border-slate-300 p-1.5 text-center font-bold">
                    {idx + 1}
                  </td>
                  <td className="border-r border-slate-300 p-1.5 font-bold">
                    {fila.nombreCompleto}
                    {fila.esControlado && (
                      <span className="ml-1.5 inline-block rounded border border-purple-300 bg-purple-50 px-1.5 py-0.5 text-[10px] font-black text-purple-900">
                        Control ISP / Receta Retenida
                      </span>
                    )}
                  </td>
                  <td className="border-r border-slate-300 p-1.5">{fila.forma}</td>
                  <td className="border-r border-slate-300 p-1.5 text-center font-mono">
                    {fila.lote}
                  </td>
                  <td className="border-r border-slate-300 p-1.5 text-center">
                    {fila.vencimiento}
                  </td>
                  <td className="border-r border-slate-300 p-1.5 text-center font-extrabold">
                    {fila.cantidad} u.
                  </td>
                  <td className="p-1.5 text-[11px]">{fila.indicacion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Indicaciones al Paciente */}
        <div className="my-3 rounded border border-slate-300 bg-slate-50 p-2 text-xs">
          <p className="font-bold text-slate-900">Indicaciones de Uso y Cuidados:</p>
          <p className="mt-0.5 text-slate-700">
            {indicacionesPaciente ||
              "Tomar con abundante agua según los horarios prescritos. Mantener en lugar fresco y seco (a menos de 25°C), fuera del alcance de los niños. Ante sospecha de reacción adversa (RAM), acuda a su CESFAM."}
          </p>
        </div>

        {/* Marco Normativo y Legal de Gratuidad */}
        <div className="border-t border-slate-300 pt-1.5 text-[9px] text-slate-600 leading-tight">
          <p>
            * Dispensación asistencial 100% gratuita financiada por el Sistema Nacional de Servicios de Salud (FONASA / APS). Prohibida estrictamente su venta comercial o canje bajo sanciones del Art. 102 del Código Sanitario y Ley N° 20.584 de Derechos y Deberes de los Pacientes.
          </p>
          <p>
            * Verificación FEFO y trazabilidad de lotes garantizada bajo Norma Técnica N° 147 del Instituto de Salud Pública (ISP).
          </p>
        </div>

        {/* Bloque de Firmas */}
        <div className="mt-6 grid grid-cols-2 gap-8 text-center text-xs">
          <div>
            <div className="mx-auto w-56 border-t border-slate-800 pt-1 font-bold text-slate-900">
              Firma y Timbre Farmacia
            </div>
            <p className="text-[10px] text-slate-600">{dispensadorDoc}</p>
          </div>
          <div>
            <div className="mx-auto w-56 border-t border-slate-800 pt-1 font-bold text-slate-900">
              Firma / Huella Conforme
            </div>
            <p className="text-[10px] text-slate-600">
              {retiroTipo === "TERCERO_AUTORIZADO"
                ? `Tercero: ${retTerceroNombre || "Representante"} (RUT: ${retTerceroRut || "-"})`
                : `Paciente: ${pacNombre} (RUT: ${pacRut})`}
            </p>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* ================= CONTENIDO DE PANTALLA (OCULTO AL IMPRIMIR) ================= */}
      <div className="pantalla-no-imprimir space-y-6">
        <PageTitle
          icon={<Pill size={26} />}
          title="Entrega de Medicamentos"
          subtitle="Dispensación asistencial gratuita con asignación automática de lote FEFO"
        />

        <HelpBanner
          titulo="Flujo rápido de atención en ventanilla"
          pasos={[
            "Identifique al paciente por RUT o escanee el código QR de su Cédula de Identidad.",
            "Seleccione la receta activa y verifique los medicamentos, lotes FEFO y cantidades.",
            "Confirme quién retira en el panel derecho y presione “Registrar Entrega” para emitir el comprobante.",
          ]}
        />

        {/* ================= PASO 1: IDENTIFICACIÓN Y FICHA UNIFICADA (5 + 7 = 12 COLUMNAS) ================= */}
        <section aria-label="Identificación del paciente" className="grid gap-5 lg:grid-cols-12">
          {/* Columna 5: Buscador RUT + Escáner QR + Selector limpio */}
          <div className="dispensacion-card flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-5">
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FCEAEB] text-xs font-black text-[#C4121A]">
                    1
                  </span>
                  <label
                    htmlFor="input-buscar-paciente"
                    className="text-sm font-black text-[#1C0D0F]"
                  >
                    Identificación del Paciente
                  </label>
                </div>

                <button
                  type="button"
                  onClick={abrirModalEscanerQR}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-extrabold text-[#C4121A] transition hover:border-[#C4121A] hover:bg-[#C4121A] hover:text-white cursor-pointer"
                >
                  <QrCode size={14} aria-hidden />
                  <span>Escanear QR Carnet</span>
                </button>
              </div>

              <form onSubmit={manejarBusqueda} className="flex items-stretch gap-2">
                <input
                  ref={rutInputRef}
                  id="input-buscar-paciente"
                  type="text"
                  value={rutInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val.length > 12 || /http|RUN|registrocivil|sidiv/i.test(val)) {
                      setRutInput(val);
                    } else {
                      setRutInput(formatearRut(val));
                    }
                    setErrorRut(null);
                  }}
                  placeholder="RUT del paciente (ej: 12.345.678-5) o lector QR..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/60 px-3.5 py-2.5 text-sm font-semibold text-slate-900 transition focus:border-[#C4121A] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Buscar paciente"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#C4121A] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#9E0E15] cursor-pointer"
                >
                  <Search size={16} aria-hidden />
                  <span className="hidden sm:inline">Buscar</span>
                </button>
              </form>

              {errorRut && (
                <p
                  role="alert"
                  className="mt-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-800"
                >
                  ⚠ {errorRut}
                </p>
              )}
            </div>

            <div className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="select-paciente-rapido"
                  className="text-xs font-bold text-slate-500"
                >
                  Acceso rápido a beneficiarios ({pacientes.length}):
                </label>
                {serialCarnetVerificado && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-700">
                    ✓ Carnet QR ({serialCarnetVerificado})
                  </span>
                )}
              </div>
              <select
                id="select-paciente-rapido"
                value={paciente.rut}
                onChange={(e) => {
                  const elegido = pacientes.find((p) => p.rut === e.target.value);
                  if (!elegido) return;
                  setRutInput(elegido.rut);
                  setErrorRut(null);
                  setPacienteRutActivo(elegido.rut);
                  setRecetaIdx(0);
                  avisar(`Ficha de ${elegido.nombre} cargada.`);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 transition focus:border-[#C4121A] focus:bg-white focus:outline-none cursor-pointer"
              >
                {pacientes.map((p) => (
                  <option key={p.rut} value={p.rut}>
                    {p.nombre} — RUT {p.rut} ({p.tramo})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Columna 7: Ficha Unificada del Beneficiario */}
          <div className="dispensacion-card flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-[#C4121A]">
                  <UserRound size={24} aria-hidden />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-black tracking-tight text-[#1C0D0F]">
                    {paciente.nombre}
                  </h2>
                  <p className="mt-0.5 text-xs font-semibold text-slate-600">
                    RUT <span className="font-mono font-bold text-slate-900">{paciente.rut}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span>{paciente.edad} años</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={abrirModalEditarPaciente}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-[#C4121A]/40 hover:bg-red-50 hover:text-[#C4121A] cursor-pointer"
              >
                <Edit3 size={13} aria-hidden />
                <span>Editar ficha</span>
              </button>
            </div>

            {/* Píldoras ejecutivas: Previsión + Programa + Estado de Cuota */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-extrabold text-slate-700">
                {paciente.tramo} · Copago Cero
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-extrabold text-[#C4121A]">
                <HeartPulse size={13} aria-hidden />
                <span>Programa {recetaActiva?.programa ?? paciente.programa}</span>
              </span>

              {alertaCuota.alertaSobredispensacion ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-extrabold text-amber-900">
                  <AlertTriangle size={13} aria-hidden />
                  <span>Retiro anticipado (requiere visación Q.F.)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">
                  <CheckCircle2 size={13} aria-hidden />
                  <span>Cuota mensual habilitada</span>
                </span>
              )}
            </div>

            {/* Datos de contacto discretos */}
            <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600 sm:grid-cols-3">
              <span className="flex items-center gap-1.5 truncate" title={paciente.telefono || "Sin teléfono"}>
                <Phone size={13} className="shrink-0 text-slate-400" aria-hidden />
                <span className="truncate">{paciente.telefono || "Sin teléfono"}</span>
              </span>
              <span className="flex items-center gap-1.5 truncate" title={paciente.email || "Sin correo"}>
                <Mail size={13} className="shrink-0 text-slate-400" aria-hidden />
                <span className="truncate">{paciente.email || "Sin correo"}</span>
              </span>
              <span className="flex items-center gap-1.5 truncate" title={paciente.direccion || "Sin dirección"}>
                <MapPin size={13} className="shrink-0 text-slate-400" aria-hidden />
                <span className="truncate">{paciente.direccion || "Sin dirección"}</span>
              </span>
            </div>
          </div>
        </section>

        {/* Alerta contextual SOLO cuando existe retiro anticipado de cuota mensual */}
        {alertaCuota.alertaSobredispensacion && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4 shadow-xs">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3 max-w-2xl">
                <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-700" aria-hidden />
                <div>
                  <h3 className="text-sm font-black text-amber-950">
                    Control de Cuota Mensual (30 días): Retiro Anticipado Detectado
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-amber-900 leading-relaxed">
                    {alertaCuota.motivoAlerta}
                  </p>
                </div>
              </div>

              <div className="w-full sm:w-auto sm:min-w-[320px] rounded-xl border border-amber-200 bg-white p-3 text-xs">
                <label className="flex items-start gap-2 cursor-pointer font-extrabold text-slate-900">
                  <input
                    type="checkbox"
                    checked={autorizacionExcepcionalQF}
                    onChange={(e) => setAutorizacionExcepcionalQF(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-amber-400 text-[#C4121A] focus:ring-[#C4121A]"
                  />
                  <span>Autorización Excepcional de Químico Farmacéutico</span>
                </label>

                {autorizacionExcepcionalQF && (
                  <div className="mt-2 pt-2 border-t border-slate-100">
                    <select
                      value={motivoAutorizacionQF}
                      onChange={(e) => setMotivoAutorizacionQF(e.target.value)}
                      aria-label="Motivo clínico de autorización excepcional"
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 p-1.5 text-xs font-semibold text-slate-900 focus:outline-none"
                    >
                      <option value="Pérdida/robo justificado de medicamentos crónicos">
                        Pérdida o robo justificado de medicamentos
                      </option>
                      <option value="Ajuste de dosis indicado por médico especialista en interconsulta">
                        Ajuste de dosis por médico especialista
                      </option>
                      <option value="Viaje programado del paciente fuera de la comuna">
                        Viaje programado fuera de la comuna
                      </option>
                      <option value="Deterioro accidental del fármaco en domicilio">
                        Deterioro accidental del fármaco en domicilio
                      </option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= PASOS 2 Y 3: MESA DE TRABAJO EN 12 COLUMNAS (8 IZQUIERDA + 4 DERECHA STICKY) ================= */}
        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* COLUMNA IZQUIERDA (8 col.): PASO 2 · RECETA ACTIVA Y TABLA DE MEDICAMENTOS FEFO */}
          <div className="space-y-5 lg:col-span-8">
            <section
              aria-label="Recetas y medicamentos a dispensar"
              className="dispensacion-card rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              {/* Encabezado Paso 2 + Acciones secundarias limpias */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FCEAEB] text-xs font-black text-[#C4121A]">
                    2
                  </span>
                  <div>
                    <h2 className="text-base font-black text-[#1C0D0F]">
                      Receta Médica y Fármacos a Dispensar
                    </h2>
                    <p className="text-xs font-medium text-slate-500">
                      Seleccione la prescripción activa y verifique las unidades asignadas por orden FEFO
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                    title="Adjuntar copia digital de receta o poder simple (PDF, PNG o JPG hasta 5 MB)"
                  >
                    <Upload size={13} className="text-slate-600" aria-hidden />
                    <span>
                      {validandoArchivo
                        ? "Verificando..."
                        : archivoValidado
                        ? `✔ ${archivoValidado.nombre_archivo}`
                        : "Adjuntar respaldo"}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={manejarValidacionArchivoSeguro}
                      className="hidden"
                    />
                  </label>

                  {rolSesionEfectivo !== "CLINICO" && (
                    <button
                      type="button"
                      onClick={() => {
                        setNrError(null);
                        setNrFolio(`RX-${Math.floor(10000 + Math.random() * 89999)}`);
                        const medInicial =
                          meds.find((x) => stockVitrinaHabilMed(x) > 0) ??
                          meds.find((x) => stockTotalHabilMed(x) > 0) ??
                          meds[0];
                        const vitIni = medInicial ? stockVitrinaHabilMed(medInicial) : 30;
                        setNrItems([
                          {
                            medicamentoId: medInicial?.id ?? 1,
                            cantidad: vitIni > 0 ? Math.min(30, vitIni) : 30,
                            posologia: "1 comprimido cada 12 horas con alimentos",
                          },
                        ]);
                        setModalNuevaReceta(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-800 transition hover:bg-emerald-600 hover:text-white cursor-pointer"
                    >
                      <Plus size={14} aria-hidden />
                      <span>Nueva Receta</span>
                    </button>
                  )}
                </div>
              </div>

              {errorArchivoUpload && (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-800">
                  ⛔ {errorArchivoUpload}
                </div>
              )}

              {/* Selector directo de Recetas del Paciente (Tarjetas compactas en un clic) */}
              <div className="mt-4">
                <p className="mb-2 text-xs font-bold text-slate-500">
                  Recetas vigentes del paciente ({paciente.recetas.length}):
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {paciente.recetas.map((r, i) => {
                    const activa = i === recetaIdx;
                    const esCtrl = r.items.some((it) => {
                      const medRec = medPorId(it.medicamentoId);
                      return medRec ? esMedicamentoControladoISP(medRec) : false;
                    });
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setRecetaIdx(i);
                        }}
                        className={`flex flex-col rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                          activa
                            ? "border-[#C4121A] bg-red-50/50 ring-1 ring-[#C4121A]/30"
                            : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-white"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <FileText
                            size={14}
                            className={activa ? "text-[#C4121A]" : "text-slate-400"}
                            aria-hidden
                          />
                          <span className="font-mono text-xs font-black text-[#1C0D0F]">
                            {r.id}
                          </span>
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-slate-600 border border-slate-200">
                            {r.programa}
                          </span>
                          {esCtrl && (
                            <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-black text-purple-900">
                              Control ISP
                            </span>
                          )}
                        </div>
                        <span className="mt-1 text-[11px] font-medium text-slate-500">
                          {r.fecha} · {r.items.length} fármaco(s)
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tabla clínica limpia de medicamentos + Lote FEFO */}
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                      <th className="px-4 py-3">Medicamento / Indicación</th>
                      <th className="px-3.5 py-3">Lote FEFO</th>
                      <th className="px-3.5 py-3">Disponibilidad</th>
                      <th className="px-4 py-3 text-center">Cantidad</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {lineas.map(({ it, m, cantidad, lote }, rowIdx) => {
                      const controlado = esMedicamentoControladoISP(m);
                      const stockVit = stockVitrinaHabilMed(m);
                      const stockBod = stockBodegaHabilMed(m);
                      const stockTot = stockTotalHabilMed(m);
                      const totalSolicitadoMed = totalSolicitadoPorMed.get(m.id) ?? cantidad;
                      const vitrinaSuficiente =
                        stockVit > 0 && stockVit >= totalSolicitadoMed && Boolean(lote);
                      const loteBodega = !lote ? loteFEFORecinto(m) : undefined;
                      const faltanteVitrina = Math.max(0, totalSolicitadoMed - stockVit);

                      return (
                        <tr
                          key={`${recetaActiva?.id}-${m.id}-${rowIdx}`}
                          className={`transition ${
                            vitrinaSuficiente ? "hover:bg-slate-50/70" : "bg-red-50/40 hover:bg-red-50/60"
                          }`}
                        >
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-black text-[#1C0D0F]">
                                {m.nombre_generico} {m.concentracion}
                              </span>
                              <span className="text-xs font-medium text-slate-500">
                                ({m.forma_farmaceutica})
                              </span>
                              {controlado && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-extrabold text-purple-800">
                                  <ShieldAlert size={11} aria-hidden />
                                  Receta Retenida ISP
                                </span>
                              )}
                              {!vitrinaSuficiente && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-100 px-2 py-0.5 text-[10px] font-extrabold text-red-800">
                                  <AlertTriangle size={11} aria-hidden />
                                  {stockTot <= 0
                                    ? "Producto sin stock"
                                    : stockVit <= 0
                                    ? "Sin stock en vitrina"
                                    : "Stock insuficiente"}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-medium text-slate-600">
                              {it.indicacion}
                            </p>
                          </td>

                          <td className="px-3.5 py-3.5">
                            {lote ? (
                              <div>
                                <span className="inline-block rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-800">
                                  {lote.numero_lote}
                                </span>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  Vence: {lote.fecha_vencimiento}
                                </p>
                              </div>
                            ) : loteBodega ? (
                              <div>
                                <span className="text-xs font-bold text-red-700">
                                  Sin lote en vitrina
                                </span>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  Bodega: <span className="font-mono font-semibold">{loteBodega.numero_lote}</span>
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs font-bold text-red-600">
                                Sin lote vigente
                              </span>
                            )}
                          </td>

                          <td className="px-3.5 py-3.5">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                vitrinaSuficiente
                                  ? "bg-emerald-50 text-emerald-700"
                                  : stockVit <= 0
                                  ? "bg-red-100 text-red-800"
                                  : "bg-amber-100 text-amber-900"
                              }`}
                            >
                              {stockTot <= 0
                                ? "Agotado: 0 u."
                                : `Vitrina: ${stockVit} u.`}
                            </span>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Total vigente: {stockTot} u.
                              {stockBod > 0 ? ` (Bodega: ${stockBod} u.)` : ""}
                            </p>
                            {!vitrinaSuficiente && stockBod > 0 && rolSesionEfectivo !== "CLINICO" && (
                              <button
                                type="button"
                                onClick={() =>
                                  abastecerVitrinaDesdeBodega(m, Math.max(1, faltanteVitrina))
                                }
                                className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-extrabold text-amber-950 transition hover:bg-amber-100 cursor-pointer"
                              >
                                Traspasar {Math.min(Math.max(1, faltanteVitrina), stockBod)} u. FEFO
                              </button>
                            )}
                          </td>

                          <td className="px-4 py-3.5 text-center">
                            <div
                              className={`inline-flex items-center gap-1 rounded-xl border p-1 ${
                                vitrinaSuficiente
                                  ? "border-slate-200 bg-slate-50"
                                  : "border-red-300 bg-white"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => cambiarCantidadPrescrita(m.id, cantidad - 1)}
                                disabled={stockVit <= 0 || cantidad <= 1}
                                aria-label={`Disminuir cantidad de ${m.nombre_generico}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs transition hover:text-[#C4121A] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                              >
                                <Minus size={13} aria-hidden />
                              </button>
                              <input
                                type="number"
                                min={stockVit > 0 ? 1 : 0}
                                max={Math.max(1, stockVit)}
                                disabled={stockVit <= 0}
                                value={cantidad}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10);
                                  if (!Number.isNaN(val)) {
                                    cambiarCantidadPrescrita(m.id, val);
                                  }
                                }}
                                aria-label={`Cantidad prescrita de ${m.nombre_generico}`}
                                className={`w-12 bg-transparent text-center text-xs font-black focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                                  vitrinaSuficiente ? "text-[#1C0D0F]" : "text-red-700"
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => cambiarCantidadPrescrita(m.id, cantidad + 1)}
                                disabled={stockVit <= 0 || cantidad >= stockVit}
                                aria-label={`Aumentar cantidad de ${m.nombre_generico}`}
                                className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs transition hover:text-[#C4121A] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                              >
                                <Plus size={13} aria-hidden />
                              </button>
                            </div>
                            {stockVit > 0 && cantidad > stockVit && (
                              <div className="mt-1">
                                <button
                                  type="button"
                                  onClick={() => cambiarCantidadPrescrita(m.id, stockVit)}
                                  className="text-[11px] font-extrabold text-[#C4121A] underline hover:text-[#9E0E15] cursor-pointer"
                                >
                                  Ajustar al stock ({stockVit} u.)
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Panel Condicional Violeta: SOLO aparece si la receta incluye Controlados ISP */}
            {tieneControladosISP && (
              <section
                aria-label="Control sanitario de receta retenida ISP"
                className="rounded-2xl border border-purple-300 bg-purple-50/60 p-5 shadow-xs"
              >
                <div className="mb-3 flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-purple-700 text-white">
                    <Lock size={15} aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-sm font-black text-purple-950">
                      Visación Obligatoria de Medicamento Controlado (Receta Retenida ISP)
                    </h3>
                    <p className="text-xs text-purple-800">
                      {itemsControlados
                        .map(({ m }) => `${m.nombre_generico} ${m.concentracion}`)
                        .join(", ")}
                    </p>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-12 text-xs">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="input-folio-retencion-isp"
                      className="mb-1 block font-bold text-purple-950"
                    >
                      Folio de Receta Retenida *
                    </label>
                    <input
                      id="input-folio-retencion-isp"
                      type="text"
                      required
                      value={folioRetencionISP}
                      onChange={(e) => setFolioRetencionISP(e.target.value)}
                      placeholder="Ej: RET-ISP-2026-0413"
                      className="w-full rounded-xl border border-purple-300 bg-white px-3 py-2 font-mono font-bold text-slate-900 focus:border-purple-700 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-7 rounded-xl border border-purple-200 bg-white p-3">
                    <label className="flex items-start gap-2 cursor-pointer font-bold text-slate-900">
                      <input
                        type="checkbox"
                        checked={validacionQFControlado}
                        onChange={(e) => setValidacionQFControlado(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-purple-400 text-purple-700"
                      />
                      <span>
                        Confirmo revisión íntegra de receta retenida y custodia bajo llave Q.F. *
                      </span>
                    </label>
                    <div className="mt-2 pl-6">
                      <select
                        value={qfValidadorControlado}
                        onChange={(e) => setQfValidadorControlado(e.target.value)}
                        aria-label="Químico Farmacéutico validador"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none"
                      >
                        {rolSesionEfectivo === "QF" && (
                          <option value={`${nombreProfesionalSesion} (Q.F. Sesión Activa)`}>
                            {nombreProfesionalSesion} (Q.F. Sesión Activa)
                          </option>
                        )}
                        <option value="Q.F. Nataly Caamaño Vega (D.T. · Reg. SIS 38910)">
                          Q.F. Nataly Caamaño Vega (D.T. · Reg. SIS 38910)
                        </option>
                        <option value="Q.F. María González (Reg. SIS 45892)">
                          Q.F. María González (Reg. SIS 45892)
                        </option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* COLUMNA DERECHA STICKY (4 col.): PASO 3 · RECEPTOR, RESUMEN Y CONFIRMACIÓN */}
          <aside
            aria-label="Confirmación de entrega"
            className="dispensacion-card space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-5 lg:col-span-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#FCEAEB] text-xs font-black text-[#C4121A]">
                  3
                </span>
                <h2 className="text-base font-black text-[#1C0D0F]">Confirmar Entrega</h2>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-extrabold text-slate-700">
                {lineas.reduce((s, l) => s + l.cantidad, 0)} u. totales
              </span>
            </div>

            {/* Selector limpio ¿Quién retira? */}
            <div>
              <p className="mb-2 text-xs font-extrabold text-slate-700">
                ¿Quién retira en ventanilla?
              </p>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => setQuienRetira("TITULAR")}
                  className={`rounded-lg py-2 text-xs font-extrabold transition cursor-pointer ${
                    quienRetira === "TITULAR"
                      ? "bg-white text-[#C4121A] shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Paciente Titular
                </button>
                <button
                  type="button"
                  onClick={() => setQuienRetira("TERCERO_AUTORIZADO")}
                  className={`rounded-lg py-2 text-xs font-extrabold transition cursor-pointer ${
                    quienRetira === "TERCERO_AUTORIZADO"
                      ? "bg-white text-[#C4121A] shadow-xs ring-1 ring-slate-200"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tercero Autorizado
                </button>
              </div>

              {quienRetira === "TITULAR" ? (
                <p className="mt-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs text-slate-600">
                  Retira personalmente <strong className="text-slate-800">{paciente.nombre}</strong>.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs">
                  <div>
                    <label htmlFor="tercero-nombre" className="mb-1 block font-bold text-slate-700">
                      Nombre completo del tercero *
                    </label>
                    <input
                      id="tercero-nombre"
                      type="text"
                      value={terceroNombre}
                      onChange={(e) => setTerceroNombre(e.target.value)}
                      placeholder="Ej: Patricia Valenzuela Soto"
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="tercero-rut" className="mb-1 block font-bold text-slate-700">
                        RUT tercero *
                      </label>
                      <input
                        id="tercero-rut"
                        type="text"
                        value={terceroRut}
                        onChange={(e) => setTerceroRut(formatearRutConPuntos(e.target.value))}
                        placeholder="17.452.190-3"
                        className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-slate-900 focus:outline-none ${
                          !validacionRutTerceroEnVivo.vacio && !validacionRutTerceroEnVivo.esValido
                            ? "border-red-400"
                            : "border-slate-300 focus:border-[#C4121A]"
                        }`}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="tercero-parentesco"
                        className="mb-1 block font-bold text-slate-700"
                      >
                        Vínculo *
                      </label>
                      <select
                        id="tercero-parentesco"
                        value={terceroParentesco}
                        onChange={(e) => setTerceroParentesco(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900 focus:outline-none"
                      >
                        <option value="Hijo/a">Hijo/a</option>
                        <option value="Cónyuge / Pareja">Cónyuge / Pareja</option>
                        <option value="Padre / Madre">Padre / Madre</option>
                        <option value="Cuidador/a Acreditado">Cuidador/a</option>
                        <option value="Hermano/a">Hermano/a</option>
                        <option value="Tutor Legal / Curador">Tutor Legal</option>
                      </select>
                    </div>
                  </div>

                  {!validacionRutTerceroEnVivo.vacio && !validacionRutTerceroEnVivo.esValido && (
                    <p role="alert" className="text-[11px] font-bold text-red-600">
                      ⚠ {validacionRutTerceroEnVivo.mensajeError}
                    </p>
                  )}

                  <div>
                    <label
                      htmlFor="tercero-documento"
                      className="mb-1 block font-bold text-slate-700"
                    >
                      Respaldo presentado *
                    </label>
                    <select
                      id="tercero-documento"
                      value={terceroDocumento}
                      onChange={(e) => setTerceroDocumento(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900 focus:outline-none"
                    >
                      <option value="Poder Simple Firmado + Cédula Física Paciente">
                        Poder Simple + Cédula Paciente
                      </option>
                      <option value="Cédula de Identidad Física del Titular">
                        Cédula Física del Titular
                      </option>
                      <option value="Resolución Judicial de Tutoría">
                        Resolución Judicial de Tutoría
                      </option>
                      <option value="Mandato Notarial Vigente">Mandato Notarial Vigente</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Resumen compacto de responsables */}
            <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-500">Prescriptor:</span>
                <span className="truncate font-bold text-slate-800">
                  {recetaActiva?.medico ?? "Médico APS"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-500">Dispensador:</span>
                <span className="truncate font-bold text-[#1C0D0F]">
                  {nombreProfesionalSesion}
                </span>
              </div>
            </div>

            {/* Observaciones breves opcionales */}
            <div>
              <label
                htmlFor="indicaciones-paciente"
                className="mb-1 block text-xs font-bold text-slate-600"
              >
                Observaciones de entrega (opcional)
              </label>
              <textarea
                id="indicaciones-paciente"
                rows={2}
                value={indicacionesPaciente}
                onChange={(e) => setIndicacionesPaciente(e.target.value)}
                placeholder="Ej: Tomar con alimentos, conservar en lugar fresco..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-xs text-slate-800 focus:border-[#C4121A] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Aviso puntual si falta algún requisito normativo */}
            {entregaBloqueada && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900"
              >
                <p className="flex items-center gap-1.5 font-extrabold text-[#C4121A]">
                  <AlertTriangle size={14} className="shrink-0" aria-hidden />
                  <span>Pendiente antes de confirmar:</span>
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] font-medium">
                  {motivosBloqueoEntrega.map((motivo, i) => (
                    <li key={i}>{motivo}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Botones principales claros y jerarquizados */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={registrarEntrega}
                disabled={entregaBloqueada}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C4121A] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-[#9E0E15] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                <Check size={18} aria-hidden />
                <span>Registrar Entrega</span>
              </button>

              {folioEntrega && (
                <button
                  type="button"
                  onClick={abrirImprimir}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#C4121A] bg-red-50/60 px-4 py-2.5 text-xs font-extrabold text-[#C4121A] transition hover:bg-red-100 cursor-pointer"
                >
                  <Printer size={15} aria-hidden />
                  <span>Imprimir Comprobante (N° {folioEntrega})</span>
                </button>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={cancelarLimpiar}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 cursor-pointer"
                >
                  <X size={14} aria-hidden />
                  <span>Limpiar</span>
                </button>

                <button
                  type="button"
                  onClick={atenderSiguientePaciente}
                  title="Limpiar ventanilla y enfocar buscador de RUT (Alt+N)"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-extrabold text-emerald-800 transition hover:bg-emerald-600 hover:text-white cursor-pointer"
                >
                  <UserCheck size={14} aria-hidden />
                  <span>Siguiente (Alt+N)</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* ================= COMPROBANTE OFICIAL (IMPRESIÓN EN PAPEL / PDF) ================= */}
      {/* En pantalla está oculto con CSS, y en @media print es LO ÚNICO que se imprime */}
      <div className="hidden print:block">
        {renderDocumentoComprobante()}
      </div>

      {/* ================= MODAL VENTANA EMERGENTE: ENTREGA CONFORME Y COMPROBANTE ================= */}
      {mostrarModalEntregaConforme && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-entrega-conforme"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 print:hidden"
        >
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            {/* Cabecera verde de confirmación oficial */}
            <div className="bg-gradient-to-r from-emerald-600 to-teal-700 px-6 py-4 text-white">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/20 backdrop-blur-sm shadow-inner">
                    <CheckCircle2 size={28} className="text-white" aria-hidden />
                  </div>
                  <div>
                    <h3 id="titulo-modal-entrega-conforme" className="text-xl font-black tracking-tight">
                      Entrega Conforme · Comprobante de Dispensación
                    </h3>
                    <p className="text-xs font-medium text-emerald-100">
                      ✓ Stock descontado en tiempo real · ✓ Trazabilidad de retiro guardada en Registros
                    </p>
                  </div>
                </div>
                <div className="rounded-xl bg-white/15 px-3.5 py-1.5 backdrop-blur-sm border border-white/20">
                  <span className="font-mono text-xs font-black text-white">
                    Folio N° {ultimoComprobante?.folio ?? folioEntrega}
                  </span>
                </div>
              </div>
            </div>

            {/* Comprobante Oficial de Dispensación integrado inmediatamente */}
            <div className="p-5 overflow-y-auto space-y-3 bg-slate-50/60">
              {renderDocumentoComprobante()}
            </div>

            {/* Acciones del Modal */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMostrarModalEntregaConforme(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                >
                  Cerrar Comprobante
                </button>
                <button
                  type="button"
                  onClick={atenderSiguientePaciente}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-emerald-700 transition cursor-pointer"
                >
                  <UserCheck size={15} aria-hidden />
                  Atender Siguiente Paciente (Alt+N)
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMostrarModalEntregaConforme(false);
                    setMostrarModalComprobante(true);
                  }}
                  className="rounded-xl border border-[#C4121A] bg-white px-4 py-2.5 text-xs font-bold text-[#C4121A] hover:bg-[#FDE8E8] transition"
                >
                  <Eye size={14} className="inline mr-1" aria-hidden />
                  Abrir en Vista Completa
                </button>

                <button
                  type="button"
                  onClick={ejecutarImpresionNavegador}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-5 py-2.5 text-xs font-black text-white shadow-md hover:bg-[#9E0E15] transition"
                >
                  <Printer size={16} aria-hidden />
                  Imprimir Comprobante Oficial
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL DE VISTA PREVIA DEL COMPROBANTE ================= */}
      {mostrarModalComprobante && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-comprobante"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 print:hidden"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Printer size={20} className="text-[#C4121A]" aria-hidden />
                <h3 id="titulo-modal-comprobante" className="text-base font-extrabold text-slate-900">
                  Vista Previa del Comprobante de Entrega
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMostrarModalComprobante(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Cerrar vista previa"
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto p-5">
              {renderDocumentoComprobante()}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3.5 bg-slate-50 rounded-b-2xl">
              <span className="text-xs text-slate-500">
                Al presionar “Imprimir Documento” solo se imprimirá el comprobante oficial (sin la barra lateral ni la web).
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMostrarModalComprobante(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={ejecutarImpresionNavegador}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-5 py-2 text-xs font-extrabold text-white shadow hover:bg-[#9E0E15]"
                >
                  <Printer size={16} aria-hidden />
                  Imprimir Documento
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL ESCÁNER REAL DE CÉDULA DE IDENTIDAD CHILENA (QR) ================= */}
      {mostrarModalQR && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-escaner-qr"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 print:hidden"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#FDF2F2] px-5 py-3.5">
              <div className="flex items-center gap-2">
                <QrCode size={20} className="text-[#C4121A]" aria-hidden />
                <div>
                  <h3 id="titulo-modal-escaner-qr" className="text-sm font-black text-[#1C0D0F]">
                    Escanear QR de Cédula de Identidad Chilena
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    Compatible con el código QR del reverso de su carnet (Registro Civil SIDIV)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  detenerCamaraQR();
                  setMostrarModalQR(false);
                }}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-white"
                aria-label="Cerrar escáner QR"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto p-5 text-xs">
              {/* Visor de Cámara en Vivo */}
              <div className="relative overflow-hidden rounded-xl border-2 border-[#C4121A]/40 bg-slate-900">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-56 w-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />

                {/* Guía visual de encuadre QR */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <div className="h-36 w-36 rounded-2xl border-2 border-dashed border-emerald-400 bg-emerald-500/5 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  <span className="mt-2 rounded-full bg-black/75 px-3 py-1 text-[11px] font-bold text-white">
                    {camaraActiva
                      ? "Acerque el código QR del reverso de su carnet al recuadro..."
                      : "Cámara detenida"}
                  </span>
                </div>
              </div>

              {/* Botones de Cámara y Subida de Foto */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={camaraActiva ? detenerCamaraQR : iniciarCamaraQR}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C4121A] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#9E0E15]"
                >
                  <Camera size={16} aria-hidden />
                  {camaraActiva ? "Detener Cámara" : "Activar Cámara Web"}
                </button>

                <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#C4121A] bg-[#FDF2F2] px-4 py-2.5 text-xs font-extrabold text-[#C4121A] shadow-sm transition hover:bg-[#FDE8E8]">
                  <Upload size={16} aria-hidden />
                  <span>Subir Foto del Carnet QR</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={manejarSubidaImagenQR}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Nombre opcional para personalizar si escanea su propio carnet */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="mb-1 block text-[11px] font-extrabold text-slate-700">
                  Su Nombre (opcional, si escanea su propio carnet personal):
                </label>
                <input
                  type="text"
                  value={nombreTitularQR}
                  onChange={(e) => setNombreTitularQR(e.target.value)}
                  placeholder="Ej: Rodrigo (se asignará automáticamente a su RUT al leer el QR)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              {/* Entrada para lector óptico USB o pegar URL de QR */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <label className="mb-1 block text-[11px] font-extrabold text-slate-700">
                  ¿Usa pistola lectora QR USB o leyó el QR con su celular? Pegue el enlace o RUT aquí:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={textoManualQR}
                    onChange={(e) => {
                      setTextoManualQR(e.target.value);
                      setErrorQR(null);
                    }}
                    placeholder="https://portal.sidiv.registrocivil.cl/docstatus?RUN=..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-[#C4121A] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => procesarResultadoQR(textoManualQR)}
                    className="shrink-0 rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-900"
                  >
                    Validar QR
                  </button>
                </div>
              </div>

              {errorQR && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                  ⚠ {errorQR}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() =>
                  procesarResultadoQR(
                    `https://portal.sidiv.registrocivil.cl/docstatus?RUN=${PACIENTE_QR.rut}&type=CEDULA&serial=A12345678`
                  )
                }
                className="text-xs font-bold text-[#C4121A] underline hover:text-[#9E0E15]"
              >
                Probar con Cédula QR de demostración ({PACIENTE_QR.rut})
              </button>
              <button
                type="button"
                onClick={() => {
                  detenerCamaraQR();
                  setMostrarModalQR(false);
                }}
                className="rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* ================= MODAL: EDITAR DATOS PERSONALES Y CONTACTO DEL PACIENTE ================= */}
      {modalEditarPaciente && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setModalEditarPaciente(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Cerrar modal"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 text-[#C4121A]">
              <Edit3 size={22} />
              <div>
                <h3 className="text-base font-black text-slate-900">Editar Datos Personales del Paciente</h3>
                <p className="text-xs text-slate-500">
                  Actualice correo electrónico, teléfono de contacto y antecedentes demográficos
                </p>
              </div>
            </div>

            <form onSubmit={guardarEdicionPaciente} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nombre Completo del Paciente</label>
                <input
                  type="text"
                  required
                  value={editNombre}
                  onChange={(e) => setEditNombre(e.target.value)}
                  placeholder="Ej: María González Pérez"
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">RUT / RUN (Inmutable)</label>
                  <input
                    type="text"
                    disabled
                    value={paciente.rut}
                    className="w-full rounded-xl border border-slate-200 bg-slate-100 p-2.5 font-mono font-bold text-slate-600 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Edad (Años)</label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    required
                    value={editEdad}
                    onChange={(e) => setEditEdad(parseInt(e.target.value, 10) || 0)}
                    className="w-full rounded-xl border border-slate-300 p-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    <span className="flex items-center gap-1">
                      <Phone size={13} className="text-[#C4121A]" /> Teléfono Móvil
                    </span>
                  </label>
                  <input
                    type="tel"
                    value={editTelefono}
                    onChange={(e) => setEditTelefono(e.target.value)}
                    placeholder="+56 9 8452 1983"
                    className="w-full rounded-xl border border-slate-300 p-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    <span className="flex items-center gap-1">
                      <Mail size={13} className="text-[#C4121A]" /> Correo Electrónico
                    </span>
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    placeholder="maria.gonzalez@correo.cl"
                    className="w-full rounded-xl border border-slate-300 p-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  <span className="flex items-center gap-1">
                    <MapPin size={13} className="text-[#C4121A]" /> Dirección Domiciliaria / Sector
                  </span>
                </label>
                <input
                  type="text"
                  value={editDireccion}
                  onChange={(e) => setEditDireccion(e.target.value)}
                  placeholder="Ej: Pasaje Los Álamos #124, Población Bellavista"
                  className="w-full rounded-xl border border-slate-300 p-2.5 font-medium text-slate-900 focus:border-[#C4121A] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tramo FONASA</label>
                <select
                  value={editTramo}
                  onChange={(e) => setEditTramo(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                >
                  <option value="FONASA A">FONASA Tramo A (Gratuidad 100% - Carentes de recursos)</option>
                  <option value="FONASA B">FONASA Tramo B (Gratuidad 100% - Ingreso hasta sueldo mínimo)</option>
                  <option value="FONASA C">FONASA Tramo C (Copago 10% en extras)</option>
                  <option value="FONASA D">FONASA Tramo D (Copago 20% en extras)</option>
                  <option value="PRAIS">PRAIS (Programa Reparación y Salud Integral)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalEditarPaciente(false)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#C4121A] px-5 py-2 text-xs font-black text-white hover:bg-[#9E0E15] shadow-sm"
                >
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: REGISTRAR NUEVA RECETA MÉDICA (RF-08) ================= */}
      {modalNuevaReceta && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  Registrar Nueva Receta Médica
                </h3>
                <p className="text-xs text-slate-600">
                  Paciente Beneficiario: <strong>{paciente.nombre}</strong> ({paciente.rut})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalNuevaReceta(false)}
                className="rounded-full p-1 text-slate-500 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            {nrError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                {nrError}
              </div>
            )}

            <form onSubmit={guardarNuevaRecetaMedica} className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">Folio Receta</label>
                  <input
                    required
                    value={nrFolio}
                    onChange={(e) => setNrFolio(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">Formato Receta</label>
                  <select
                    value={nrTipo}
                    onChange={(e) => setNrTipo(e.target.value as TipoRecetaMedica)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                  >
                    <option value="FISICA">Física APS</option>
                    <option value="DIGITAL">Digital / Bus HL7 FHIR</option>
                    <option value="RETENIDA">Retenida / Cheque ISP</option>
                  </select>
                </div>
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">Programa</label>
                  <select
                    value={nrPrograma}
                    onChange={(e) => setNrPrograma(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                  >
                    <option value="GES">GES / AUGE</option>
                    <option value="Crónicos">Crónicos / FOFAR</option>
                    <option value="Morbilidad">Morbilidad General</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    Médico Prescriptor *
                  </label>
                  <input
                    required
                    value={nrMedicoNombre}
                    onChange={(e) => setNrMedicoNombre(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 p-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-slate-700 mb-1">
                    RUT Médico Prescriptor (Módulo 11) *
                  </label>
                  <input
                    required
                    value={nrMedicoRut}
                    onChange={(e) => setNrMedicoRut(formatearRutConPuntos(e.target.value))}
                    placeholder="11.111.111-1"
                    className="w-full rounded-xl border border-slate-300 p-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-slate-700 mb-1">
                  Diagnóstico Clínico CIE-10 *
                </label>
                <input
                  required
                  value={nrDiagnostico}
                  onChange={(e) => setNrDiagnostico(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 font-medium"
                />
              </div>

              {/* Respaldo Digitalizado con verificación Magic Bytes */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-extrabold text-slate-800">
                    Respaldo Digitalizado de la Receta (Opcional)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Formatos permitidos: PDF, PNG o JPG · Máximo 5 MB
                  </p>
                </div>
                <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-300 px-3 py-1.5 font-bold text-slate-800 hover:border-[#C4121A]">
                  <Upload size={14} className="text-[#C4121A]" />
                  <span>{archivoValidado ? `✔ ${archivoValidado.nombre_archivo}` : "Subir y Validar Archivo"}</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={manejarValidacionArchivoSeguro}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Ítems de la Receta */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-slate-800">
                    Medicamentos Prescritos ({nrItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const medDisp =
                        meds.find((x) => stockVitrinaHabilMed(x) > 0) ??
                        meds.find((x) => stockTotalHabilMed(x) > 0) ??
                        meds[0];
                      const vitDisp = medDisp ? stockVitrinaHabilMed(medDisp) : 30;
                      setNrItems((prev) => [
                        ...prev,
                        {
                          medicamentoId: medDisp?.id ?? 1,
                          cantidad: vitDisp > 0 ? Math.min(30, vitDisp) : 30,
                          posologia: "1 unidad cada 24 horas",
                        },
                      ]);
                    }}
                    className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-[#C4121A] hover:bg-red-50"
                  >
                    + Agregar Fármaco
                  </button>
                </div>

                {nrItems.map((it, idx) => {
                  const medItem = meds.find((x) => x.id === it.medicamentoId);
                  const maxItemStock = medItem ? Math.max(1, stockTotalHabilMed(medItem)) : 999;
                  return (
                    <div
                      key={idx}
                      className="grid gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-12 items-center"
                    >
                      <select
                        value={it.medicamentoId}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          const nuevoMed = meds.find((x) => x.id === val);
                          const maxDisp = nuevoMed
                            ? stockVitrinaHabilMed(nuevoMed) || stockTotalHabilMed(nuevoMed)
                            : 30;
                          setNrItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    medicamentoId: val,
                                    cantidad: maxDisp > 0 ? Math.min(x.cantidad, maxDisp) : x.cantidad,
                                  }
                                : x
                            )
                          );
                        }}
                        className="sm:col-span-5 rounded-lg border border-slate-300 p-1.5 font-bold"
                      >
                        {meds.map((m) => {
                          const vitM = stockVitrinaHabilMed(m);
                          const totM = stockTotalHabilMed(m);
                          const infoStock =
                            totM <= 0
                              ? "SIN STOCK (0 u.)"
                              : vitM > 0
                              ? `Vitrina: ${vitM} u.`
                              : `Vitrina: 0 u. (Bodega: ${totM} u.)`;
                          return (
                            <option key={m.id} value={m.id} disabled={totM <= 0}>
                              {m.nombre_generico} {m.concentracion} — {infoStock}
                            </option>
                          );
                        })}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={maxItemStock}
                        value={it.cantidad}
                        onChange={(e) => {
                          const val = Math.min(maxItemStock, Math.max(1, Number(e.target.value) || 1));
                          setNrItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, cantidad: val } : x))
                          );
                        }}
                        className="sm:col-span-2 rounded-lg border border-slate-300 p-1.5 text-center font-black"
                      />
                      <input
                        value={it.posologia}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNrItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, posologia: val } : x))
                          );
                        }}
                        placeholder="Posología"
                        className="sm:col-span-4 rounded-lg border border-slate-300 p-1.5"
                      />
                      {nrItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setNrItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="sm:col-span-1 text-center text-red-600 font-black"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalNuevaReceta(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#C4121A] px-5 py-2 font-black text-white hover:bg-[#9E0E15]"
                >
                  Registrar y Cargar Receta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
