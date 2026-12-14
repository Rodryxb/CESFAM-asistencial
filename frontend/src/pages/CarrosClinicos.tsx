import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  HeartPulse,
  Lock,
  LockOpen,
  MapPin,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  sincronizarEstadoConBackend,
  stockBodegaHabilMed,
  useMedicamentos,
} from "../data/demo";
import {
  getLoggedUser,
  obtenerCarrosClinicosAPI,
  operarCarroClinicoAPI,
} from "../services/cesfamApi";
import { CodigoRolRBAC } from "../types/cesfam";
import { registrarEventoAuditoriaLocal } from "../utils/auditoriaLocal";

type TipoCarro = "CARRO_PARO" | "CARRO_UNIDOSIS";

const IlustracionCarroClinico: React.FC<{
  tipo: TipoCarro;
  alerta: boolean;
}> = ({ tipo, alerta }) => {
  const esParo = tipo === "CARRO_PARO";
  const bodyFill = esParo ? "#DC2626" : "#2563EB";
  const bodyDark = esParo ? "#991B1B" : "#1D4ED8";
  const drawerFill = esParo ? "#EF4444" : "#3B82F6";
  const topFill = "#F1F5F9";

  return (
    <svg
      viewBox="0 0 96 96"
      className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 drop-shadow-sm"
      aria-hidden="true"
    >
      {/* Sombra */}
      <ellipse cx="48" cy="88" rx="30" ry="4.5" fill="#CBD5E1" opacity="0.6" />
      {/* Ruedas */}
      <circle cx="28" cy="83" r="5" fill="#334155" />
      <circle cx="28" cy="83" r="2" fill="#94A3B8" />
      <circle cx="68" cy="83" r="5" fill="#334155" />
      <circle cx="68" cy="83" r="2" fill="#94A3B8" />
      {/* Manilla lateral */}
      <path
        d="M18 26 L12 26 Q9 26 9 29 L9 40 Q9 43 12 43 L18 43"
        fill="none"
        stroke="#475569"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Bandeja superior */}
      <rect x="18" y="18" width="60" height="9" rx="3" fill={topFill} stroke="#94A3B8" strokeWidth="1.5" />
      {/* Baranda superior */}
      <path d="M22 18 L22 12 L74 12 L74 18" fill="none" stroke="#64748B" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* Cuerpo principal */}
      <rect x="18" y="27" width="60" height="51" rx="4" fill={bodyFill} stroke={bodyDark} strokeWidth="1.5" />
      {/* Cajón 1 */}
      <rect x="23" y="32" width="50" height="10" rx="2" fill={drawerFill} stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1" />
      <rect x="42" y="36" width="12" height="2.5" rx="1.2" fill="#FFFFFF" />
      {/* Cajón 2 (ligeramente abierto si alerta) */}
      <rect
        x={alerta ? "27" : "23"}
        y="46"
        width="50"
        height="11"
        rx="2"
        fill={drawerFill}
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="1"
      />
      <rect x={alerta ? "46" : "42"} y="50.5" width="12" height="2.5" rx="1.2" fill="#FFFFFF" />
      {/* Cajón 3 */}
      <rect x="23" y="61" width="50" height="12" rx="2" fill={drawerFill} stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="1" />
      <rect x="42" y="66" width="12" height="2.5" rx="1.2" fill="#FFFFFF" />
      {/* Cruz blanca o triángulo de alerta */}
      {alerta ? (
        <g transform="translate(60, 4)">
          <path d="M14 2 L27 24 L1 24 Z" fill="#F59E0B" stroke="#78350F" strokeWidth="1.8" strokeLinejoin="round" />
          <rect x="12.7" y="9" width="2.6" height="8" rx="1" fill="#78350F" />
          <circle cx="14" cy="20.2" r="1.5" fill="#78350F" />
        </g>
      ) : (
        <g transform="translate(64, 6)">
          <circle cx="11" cy="11" r="10" fill={esParo ? "#FFFFFF" : "#EFF6FF"} stroke={bodyDark} strokeWidth="1.5" />
          <rect x="9.5" y="6" width="3" height="10" rx="1" fill={bodyFill} />
          <rect x="6" y="9.5" width="10" height="3" rx="1" fill={bodyFill} />
        </g>
      )}
    </svg>
  );
};

interface ItemDotacionCarro {
  medicamento_id: number;
  nombre: string;
  concentracion: string;
  cantidad_estandar: number;
  cantidad_actual: number;
  numero_lote: string;
  fecha_vencimiento: string;
  dias_para_vencer: number;
}

interface RegistroMovimientoCarro {
  id: string;
  tipo: "USO" | "REPOSICION";
  fecha: string;
  responsable: string;
  paciente?: string;
  motivo: string;
  precinto?: string;
  items: { nombre: string; cantidad: number }[];
}

interface CarroClinicoUI {
  id: string;
  codigo_carro: string;
  nombre: string;
  tipo_carro: TipoCarro;
  ubicacion: string;
  precinto_actual: string;
  precinto_anterior: string;
  precinto_abierto: boolean;
  ultimo_precintado: string;
  dotacion: ItemDotacionCarro[];
  historial: RegistroMovimientoCarro[];
}

const STORAGE_KEY_CARROS = "cesfam_carros_clinicos_v2";

const CARROS_INICIALES: CarroClinicoUI[] = [
  {
    id: "carro-paro-1",
    codigo_carro: "CP-URG-01",
    nombre: "Carro de Paro N° 1 - Reanimación Adulto",
    tipo_carro: "CARRO_PARO",
    ubicacion: "Box de Reanimación Cardiopulmonar (Salón de Práctica)",
    precinto_actual: "",
    precinto_anterior: "PREC-2026-PARO-01",
    precinto_abierto: true,
    ultimo_precintado: "07/12/2026 01:20",
    dotacion: [
      {
        medicamento_id: 10,
        nombre: "Adrenalina (Epinefrina)",
        concentracion: "1 mg/mL Ampolla",
        cantidad_estandar: 10,
        cantidad_actual: 8,
        numero_lote: "LOT-ADR-2026-01",
        fecha_vencimiento: "2027-06-15",
        dias_para_vencer: 184,
      },
      {
        medicamento_id: 11,
        nombre: "Amiodarona Clorhidrato",
        concentracion: "150 mg/3 mL Ampolla",
        cantidad_estandar: 6,
        cantidad_actual: 6,
        numero_lote: "LOT-AMI-2026-02",
        fecha_vencimiento: "2027-04-20",
        dias_para_vencer: 128,
      },
      {
        medicamento_id: 12,
        nombre: "Atropina Sulfato",
        concentracion: "1 mg/mL Ampolla",
        cantidad_estandar: 10,
        cantidad_actual: 10,
        numero_lote: "LOT-ATR-2026-04",
        fecha_vencimiento: "2027-08-10",
        dias_para_vencer: 240,
      },
    ],
    historial: [
      {
        id: "mov-init-1",
        tipo: "USO",
        fecha: "07/12/2026 01:35",
        responsable: "Equipo Clínico / Práctica",
        paciente: "Paciente Código Azul Box 1",
        motivo: "Atención de emergencia — Reanimación",
        items: [{ nombre: "Adrenalina (Epinefrina) 1 mg/mL Ampolla", cantidad: 2 }],
      },
    ],
  },
  {
    id: "carro-unidosis-1",
    codigo_carro: "CU-PROC-01",
    nombre: "Carro de Tratamiento Unidosis - Box Procedimientos",
    tipo_carro: "CARRO_UNIDOSIS",
    ubicacion: "Sala de Curaciones y Tratamientos",
    precinto_actual: "",
    precinto_anterior: "",
    precinto_abierto: false,
    ultimo_precintado: "",
    dotacion: [
      {
        medicamento_id: 1,
        nombre: "Paracetamol",
        concentracion: "500 mg Comprimido",
        cantidad_estandar: 20,
        cantidad_actual: 20,
        numero_lote: "LOT-PAR-2026-09",
        fecha_vencimiento: "2027-01-25",
        dias_para_vencer: 43,
      },
      {
        medicamento_id: 2,
        nombre: "Losartán Potásico",
        concentracion: "50 mg Comprimido",
        cantidad_estandar: 15,
        cantidad_actual: 15,
        numero_lote: "LOT-LOS-2026-11",
        fecha_vencimiento: "2027-07-12",
        dias_para_vencer: 211,
      },
      {
        medicamento_id: 3,
        nombre: "Salbutamol Sulfato",
        concentracion: "100 mcg/dosis Inhalador",
        cantidad_estandar: 5,
        cantidad_actual: 5,
        numero_lote: "LOT-SAL-2026-03",
        fecha_vencimiento: "2027-05-30",
        dias_para_vencer: 168,
      },
      {
        medicamento_id: 4,
        nombre: "Metformina Clorhidrato",
        concentracion: "850 mg Comprimido",
        cantidad_estandar: 20,
        cantidad_actual: 20,
        numero_lote: "LOT-MET-2026-08",
        fecha_vencimiento: "2027-09-01",
        dias_para_vencer: 262,
      },
    ],
    historial: [],
  },
];

const totalFaltantesCarro = (c: CarroClinicoUI): number =>
  c.dotacion.reduce((acc, it) => acc + Math.max(0, it.cantidad_estandar - it.cantidad_actual), 0);

const itemsPorVencerCarro = (c: CarroClinicoUI): number =>
  c.dotacion.filter((it) => it.dias_para_vencer <= 60).length;

const estaCompletoCarro = (c: CarroClinicoUI): boolean =>
  c.dotacion.length > 0 &&
  totalFaltantesCarro(c) === 0 &&
  (c.tipo_carro === "CARRO_UNIDOSIS" || !c.precinto_abierto);

export const CarrosClinicos: React.FC<{
  avisar: (m: string) => void;
  rol?: CodigoRolRBAC;
}> = ({ avisar, rol }) => {
  const { meds } = useMedicamentos();
  const usuario = getLoggedUser();
  const rolActivo: CodigoRolRBAC = (rol || usuario?.codigo_rol || "QF") as CodigoRolRBAC;
  const nombreResponsable =
    usuario?.nombre_completo?.trim() ||
    [usuario?.first_name, usuario?.last_name].filter(Boolean).join(" ").trim() ||
    usuario?.username ||
    "Funcionario CESFAM";
  const puedeReponer = rolActivo === "QF" || rolActivo === "ADMIN" || rolActivo === "TECNICO";
  const puedeEditarCarros = rolActivo === "QF" || rolActivo === "ADMIN";

  const [carros, setCarros] = useState<CarroClinicoUI[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CARROS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return CARROS_INICIALES;
  });

  const [filtroTipo, setFiltroTipo] = useState<"TODOS" | TipoCarro>("TODOS");
  const [carroActivoId, setCarroActivoId] = useState<string | null>(null);

  // Modal: Crear / Editar Carro
  const [modalCarro, setModalCarro] = useState(false);
  const [editandoCarroId, setEditandoCarroId] = useState<string | null>(null);
  const [formNombre, setFormNombre] = useState("");
  const [formTipo, setFormTipo] = useState<TipoCarro>("CARRO_PARO");
  const [formUbicacion, setFormUbicacion] = useState("");
  const [formPrecinto, setFormPrecinto] = useState("");
  const [formDotacion, setFormDotacion] = useState<{ medicamento_id: number; cantidad_estandar: number }[]>([]);

  // Modal: Utilizar Carro (Consumo)
  const [carroUsarId, setCarroUsarId] = useState<string | null>(null);
  const [usoPaciente, setUsoPaciente] = useState("");
  const [usoMotivo, setUsoMotivo] = useState("");
  const [usoCantidades, setUsoCantidades] = useState<Record<number, number>>({});
  const [procesandoUso, setProcesandoUso] = useState(false);

  // Modal: Reponer y Sellar Carro
  const [carroReponerId, setCarroReponerId] = useState<string | null>(null);
  const [repoCantidades, setRepoCantidades] = useState<Record<number, number>>({});
  const [repoNuevoPrecinto, setRepoNuevoPrecinto] = useState("");
  const [repoObservacion, setRepoObservacion] = useState("");
  const [procesandoRepo, setProcesandoRepo] = useState(false);

  // Persistir en localStorage ante cada cambio
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CARROS, JSON.stringify(carros));
    } catch {
      // ignore
    }
  }, [carros]);

  // Sincronización con el backend (mantiene historial local y actualiza dotación/vencimientos reales)
  useEffect(() => {
    obtenerCarrosClinicosAPI()
      .then((apiCarros) => {
        if (!apiCarros || apiCarros.length === 0) return;
        setCarros((prev) => {
          const histPorCodigo = new Map(prev.map((p) => [p.codigo_carro, p.historial]));
          const mapeados: CarroClinicoUI[] = apiCarros.map((c) => {
            const falt = c.dotacion.reduce(
              (acc, d) => acc + Math.max(0, d.cantidad_estandar - d.cantidad_actual),
              0
            );
            const abierto =
              c.tipo_carro === "CARRO_PARO" && (falt > 0 || c.estado !== "OPERATIVO_SELLADO");
            return {
              id: `api-${c.id}`,
              codigo_carro: c.codigo_carro,
              nombre: c.nombre,
              tipo_carro: c.tipo_carro,
              ubicacion: c.ubicacion_clinica,
              precinto_actual: abierto ? "" : c.codigo_sello_seguridad || `PREC-${c.codigo_carro}`,
              precinto_anterior: abierto ? c.codigo_sello_seguridad || `PREC-${c.codigo_carro}` : "",
              precinto_abierto: abierto,
              ultimo_precintado: c.ultima_revision
                ? new Date(c.ultima_revision).toLocaleString("es-CL")
                : new Date().toLocaleString("es-CL"),
              dotacion: c.dotacion.map((d) => ({
                medicamento_id: d.medicamento,
                nombre: d.medicamento_nombre,
                concentracion: d.medicamento_concentracion || "",
                cantidad_estandar: d.cantidad_estandar,
                cantidad_actual: d.cantidad_actual,
                numero_lote: d.numero_lote,
                fecha_vencimiento: d.fecha_vencimiento_lote,
                dias_para_vencer: d.dias_para_vencer_lote,
              })),
              historial: histPorCodigo.get(c.codigo_carro) || [],
            };
          });
          return mapeados;
        });
      })
      .catch(() => {
        // mantener iniciales locales si el backend no está disponible
      });
  }, []);

  const carroActivo = useMemo(
    () => carros.find((c) => c.id === carroActivoId) || null,
    [carros, carroActivoId]
  );

  const carroUsar = useMemo(
    () => carros.find((c) => c.id === carroUsarId) || null,
    [carros, carroUsarId]
  );

  const carroReponer = useMemo(
    () => carros.find((c) => c.id === carroReponerId) || null,
    [carros, carroReponerId]
  );

  const carrosPendientes = useMemo(
    () => carros.filter((c) => !estaCompletoCarro(c)),
    [carros]
  );

  const carrosFiltrados = useMemo(
    () =>
      filtroTipo === "TODOS" ? carros : carros.filter((c) => c.tipo_carro === filtroTipo),
    [carros, filtroTipo]
  );

  // Abrir modal Crear / Editar Carro
  const abrirModalCrearCarro = () => {
    setEditandoCarroId(null);
    setFormNombre("");
    setFormTipo("CARRO_PARO");
    setFormUbicacion("");
    setFormPrecinto(`PREC-${new Date().getFullYear()}-${String(carros.length + 1).padStart(2, "0")}`);
    setFormDotacion([{ medicamento_id: meds[0]?.id || 0, cantidad_estandar: 10 }]);
    setModalCarro(true);
  };

  const abrirModalEditarCarro = (c: CarroClinicoUI) => {
    setEditandoCarroId(c.id);
    setFormNombre(c.nombre);
    setFormTipo(c.tipo_carro);
    setFormUbicacion(c.ubicacion);
    setFormPrecinto(c.precinto_actual || c.precinto_anterior);
    setFormDotacion(
      c.dotacion.map((d) => ({
        medicamento_id: d.medicamento_id,
        cantidad_estandar: d.cantidad_estandar,
      }))
    );
    setModalCarro(true);
  };

  const guardarCarro = (e: React.FormEvent) => {
    e.preventDefault();
    const itemsValidos = formDotacion.filter((x) => x.medicamento_id > 0 && x.cantidad_estandar > 0);
    if (!formNombre.trim() || !formUbicacion.trim() || itemsValidos.length === 0) {
      avisar("Complete nombre, ubicación y al menos un medicamento para el carro.");
      return;
    }

    const construirDotacion = (prevDot: ItemDotacionCarro[] = []): ItemDotacionCarro[] =>
      itemsValidos.map((item) => {
        const previo = prevDot.find((p) => p.medicamento_id === item.medicamento_id);
        const med = meds.find((m) => m.id === item.medicamento_id);
        const loteFefo = med?.lotes.find((l) => l.dias_para_vencer > 0 && l.stock_total > 0);
        return {
          medicamento_id: item.medicamento_id,
          nombre: med?.nombre_generico || previo?.nombre || "Medicamento",
          concentracion: med?.concentracion || previo?.concentracion || "",
          cantidad_estandar: item.cantidad_estandar,
          cantidad_actual: previo
            ? Math.min(previo.cantidad_actual, item.cantidad_estandar)
            : item.cantidad_estandar,
          numero_lote: loteFefo?.numero_lote || previo?.numero_lote || "LOTE-FEFO",
          fecha_vencimiento: loteFefo?.fecha_vencimiento || previo?.fecha_vencimiento || "2027-06-30",
          dias_para_vencer: loteFefo?.dias_para_vencer ?? previo?.dias_para_vencer ?? 180,
        };
      });

    if (editandoCarroId) {
      setCarros((prev) =>
        prev.map((c) =>
          c.id === editandoCarroId
            ? {
                ...c,
                nombre: formNombre.trim(),
                tipo_carro: formTipo,
                ubicacion: formUbicacion.trim(),
                dotacion: construirDotacion(c.dotacion),
              }
            : c
        )
      );
      avisar(`Carro "${formNombre.trim()}" actualizado correctamente.`);
      registrarEventoAuditoriaLocal({
        operacion: "Actualización de Carro Clínico",
        registroAfectado: formNombre.trim(),
        entidad: "CarroClinico",
        rolOverride: rolActivo,
        detalle: {
          tipo_carro: formTipo,
          ubicacion: formUbicacion.trim(),
          items_dotacion: itemsValidos.length,
        },
      });
    } else {
      const nuevo: CarroClinicoUI = {
        id: `carro-${Date.now()}`,
        codigo_carro: `${formTipo === "CARRO_PARO" ? "CP" : "CU"}-${carros.length + 1}`,
        nombre: formNombre.trim(),
        tipo_carro: formTipo,
        ubicacion: formUbicacion.trim(),
        precinto_actual: formTipo === "CARRO_PARO" ? formPrecinto.trim() || "PREC-2026-NEW" : "",
        precinto_anterior: "",
        precinto_abierto: false,
        ultimo_precintado: new Date().toLocaleString("es-CL"),
        dotacion: construirDotacion(),
        historial: [],
      };
      setCarros((prev) => [nuevo, ...prev]);
      avisar(`Carro "${nuevo.nombre}" creado y operativo.`);
      registrarEventoAuditoriaLocal({
        operacion: "Creación de Carro Clínico",
        registroAfectado: `${nuevo.nombre} (${nuevo.codigo_carro})`,
        entidad: "CarroClinico",
        rolOverride: rolActivo,
        detalle: {
          codigo_carro: nuevo.codigo_carro,
          tipo_carro: nuevo.tipo_carro,
          ubicacion: nuevo.ubicacion,
          precinto: nuevo.precinto_actual || "Uso diario (sin precinto)",
          items_dotacion: nuevo.dotacion.length,
        },
      });
    }
    setModalCarro(false);
  };

  // Abrir modal Utilizar Carro
  const abrirModalUsarCarro = (c: CarroClinicoUI) => {
    const init: Record<number, number> = {};
    c.dotacion.forEach((d) => {
      init[d.medicamento_id] = 0;
    });
    setUsoCantidades(init);
    setUsoPaciente("");
    setUsoMotivo("");
    setCarroUsarId(c.id);
  };

  const confirmarUsoCarro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carroUsar) return;
    const usados = carroUsar.dotacion
      .map((d) => ({
        item: d,
        cantidad: Math.min(d.cantidad_actual, Math.max(0, Number(usoCantidades[d.medicamento_id] || 0))),
      }))
      .filter((x) => x.cantidad > 0);

    if (usados.length === 0) {
      avisar("Indique al menos 1 unidad utilizada de algún medicamento del carro.");
      return;
    }

    setProcesandoUso(true);
    try {
      await operarCarroClinicoAPI({
        tipo_carro: carroUsar.tipo_carro,
        codigo_carro: carroUsar.codigo_carro,
        modo: "CONSUMO",
        motivo: `${usoMotivo.trim() || "Uso clínico de carro"}${usoPaciente.trim() ? ` · Paciente: ${usoPaciente.trim()}` : ""}`,
        items: usados.map((u) => ({
          medicamento_id: u.item.medicamento_id,
          nombre: u.item.nombre,
          cantidad: u.cantidad,
        })),
      }).catch(() => null);

      const ahora = new Date().toLocaleString("es-CL");
      setCarros((prev) =>
        prev.map((c) => {
          if (c.id !== carroUsar.id) return c;
          return {
            ...c,
            precinto_anterior: c.precinto_actual || c.precinto_anterior,
            precinto_actual: "",
            precinto_abierto: c.tipo_carro === "CARRO_PARO" ? true : c.precinto_abierto,
            dotacion: c.dotacion.map((d) => {
              const match = usados.find((u) => u.item.medicamento_id === d.medicamento_id);
              return match ? { ...d, cantidad_actual: Math.max(0, d.cantidad_actual - match.cantidad) } : d;
            }),
            historial: [
              {
                id: `uso-${Date.now()}`,
                tipo: "USO",
                fecha: ahora,
                responsable: nombreResponsable,
                paciente: usoPaciente.trim() || undefined,
                motivo: usoMotivo.trim() || "Uso clínico de medicamentos del carro",
                items: usados.map((u) => ({
                  nombre: `${u.item.nombre} ${u.item.concentracion}`.trim(),
                  cantidad: u.cantidad,
                })),
              },
              ...c.historial,
            ],
          };
        })
      );

      setCarroUsarId(null);
      registrarEventoAuditoriaLocal({
        operacion: "Consumo / Uso de Carro Clínico",
        registroAfectado: `${carroUsar.nombre} (${carroUsar.codigo_carro})`,
        entidad: "CarroClinico",
        rolOverride: rolActivo,
        detalle: {
          codigo_carro: carroUsar.codigo_carro,
          paciente: usoPaciente.trim() || "No especificado",
          motivo: usoMotivo.trim() || "Uso clínico de carro",
          precinto_abierto: carroUsar.tipo_carro === "CARRO_PARO",
          medicamentos_utilizados: usados.map((u) => ({
            medicamento: u.item.nombre,
            cantidad: u.cantidad,
          })),
        },
      });
      avisar(
        `Consumo registrado en "${carroUsar.nombre}". Alerta enviada a Farmacia / Q.F. para reposición.`
      );
    } finally {
      setProcesandoUso(false);
    }
  };

  // Abrir modal Reponer y Sellar Carro
  const abrirModalReponerCarro = (c: CarroClinicoUI) => {
    const init: Record<number, number> = {};
    c.dotacion.forEach((d) => {
      init[d.medicamento_id] = Math.max(0, d.cantidad_estandar - d.cantidad_actual);
    });
    setRepoCantidades(init);
    setRepoNuevoPrecinto(
      c.tipo_carro === "CARRO_PARO"
        ? `PREC-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`
        : ""
    );
    setRepoObservacion("");
    setCarroReponerId(c.id);
  };

  const confirmarReposicionCarro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!carroReponer) return;

    const aReponer = carroReponer.dotacion
      .map((d) => {
        const falt = Math.max(0, d.cantidad_estandar - d.cantidad_actual);
        const cant = Math.min(falt, Math.max(0, Number(repoCantidades[d.medicamento_id] || 0)));
        return { item: d, cantidad: cant };
      })
      .filter((x) => x.cantidad > 0);

    if (carroReponer.tipo_carro === "CARRO_PARO" && !repoNuevoPrecinto.trim()) {
      avisar("Debe ingresar el número de nuevo precinto para sellar el Carro de Paro.");
      return;
    }

    setProcesandoRepo(true);
    try {
      if (aReponer.length > 0) {
        await operarCarroClinicoAPI({
          tipo_carro: carroReponer.tipo_carro,
          codigo_carro: carroReponer.codigo_carro,
          modo: "REPOSICION_FEFO",
          motivo: repoObservacion.trim() || "Reposición FEFO y resellado de carro",
          nuevo_sello_seguridad: repoNuevoPrecinto.trim() || "SIN-PRECINTO",
          items: aReponer.map((r) => ({
            medicamento_id: r.item.medicamento_id,
            nombre: r.item.nombre,
            cantidad: r.cantidad,
          })),
        }).catch(() => null);
        await sincronizarEstadoConBackend();
      }

      const ahora = new Date().toLocaleString("es-CL");
      setCarros((prev) =>
        prev.map((c) => {
          if (c.id !== carroReponer.id) return c;
          const nuevaDot = c.dotacion.map((d) => {
            const match = aReponer.find((r) => r.item.medicamento_id === d.medicamento_id);
            return match
              ? { ...d, cantidad_actual: Math.min(d.cantidad_estandar, d.cantidad_actual + match.cantidad) }
              : d;
          });
          const quedaCompleto = nuevaDot.every((d) => d.cantidad_actual >= d.cantidad_estandar);
          return {
            ...c,
            precinto_actual:
              c.tipo_carro === "CARRO_PARO" && quedaCompleto
                ? repoNuevoPrecinto.trim()
                : c.precinto_actual,
            precinto_abierto: c.tipo_carro === "CARRO_PARO" ? !quedaCompleto : false,
            ultimo_precintado:
              c.tipo_carro === "CARRO_PARO" && quedaCompleto ? ahora : c.ultimo_precintado,
            dotacion: nuevaDot,
            historial: [
              {
                id: `repo-${Date.now()}`,
                tipo: "REPOSICION",
                fecha: ahora,
                responsable: nombreResponsable,
                motivo: repoObservacion.trim() || "Reposición desde inventario y verificación de dotación",
                precinto: c.tipo_carro === "CARRO_PARO" ? repoNuevoPrecinto.trim() : undefined,
                items: aReponer.map((r) => ({
                  nombre: `${r.item.nombre} ${r.item.concentracion}`.trim(),
                  cantidad: r.cantidad,
                })),
              },
              ...c.historial,
            ],
          };
        })
      );

      setCarroReponerId(null);
      registrarEventoAuditoriaLocal({
        operacion:
          carroReponer.tipo_carro === "CARRO_PARO"
            ? "Reposición y Precintado de Carro de Paro"
            : "Reposición de Carro Unidosis",
        registroAfectado: `${carroReponer.nombre} (${carroReponer.codigo_carro})`,
        entidad: "CarroClinico",
        rolOverride: rolActivo,
        detalle: {
          codigo_carro: carroReponer.codigo_carro,
          nuevo_precinto:
            carroReponer.tipo_carro === "CARRO_PARO" ? repoNuevoPrecinto.trim() : "Sin precinto",
          observacion: repoObservacion.trim() || "Reposición desde inventario",
          items_repuestos: aReponer.map((r) => ({
            medicamento: r.item.nombre,
            cantidad: r.cantidad,
          })),
        },
      });
      avisar(
        carroReponer.tipo_carro === "CARRO_PARO"
          ? `Carro repuesto y sellado con precinto ${repoNuevoPrecinto.trim()}.`
          : `Dotación de "${carroReponer.nombre}" repuesta correctamente.`
      );
    } finally {
      setProcesandoRepo(false);
    }
  };

  // ============================================================================
  // VISTA DETALLE DE UN CARRO CLÍNICO
  // ============================================================================
  if (carroActivo) {
    const faltantes = totalFaltantesCarro(carroActivo);
    const completo = estaCompletoCarro(carroActivo);
    const esParo = carroActivo.tipo_carro === "CARRO_PARO";

    return (
      <div className="space-y-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => setCarroActivoId(null)}
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 mt-0.5"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-black text-slate-900">{carroActivo.nombre}</h1>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white ${
                    esParo ? "bg-[#C4121A]" : "bg-sky-600"
                  }`}
                >
                  {esParo ? "Carro de Paro" : "Carro Unidosis"}
                </span>
                {completo ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-extrabold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Completo - Operativo
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-900 text-xs font-extrabold">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Requiere Reposición ({faltantes} faltantes)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-red-600" />
                  {carroActivo.ubicacion}
                </span>
                {esParo ? (
                  carroActivo.precinto_abierto ? (
                    <span className="inline-flex items-center gap-1 text-red-700 font-bold">
                      <LockOpen className="w-3.5 h-3.5" />
                      Precinto Abierto — Pendiente Resellado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                      <Lock className="w-3.5 h-3.5" />
                      Precinto: <code>{carroActivo.precinto_actual}</code>
                    </span>
                  )
                ) : (
                  <span className="text-slate-600 font-semibold">Uso diario en sala (sin precinto)</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => abrirModalUsarCarro(carroActivo)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-xs font-extrabold shadow-sm"
            >
              <Zap className="w-4 h-4" />
              Utilizar Carro
            </button>

            {puedeReponer && !completo && (
              <button
                type="button"
                onClick={() => abrirModalReponerCarro(carroActivo)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm"
              >
                <RotateCcw className="w-4 h-4" />
                {esParo ? "Reponer y Sellar Carro" : "Reponer Dotación"}
              </button>
            )}

            {puedeEditarCarros && (
              <button
                type="button"
                onClick={() => abrirModalEditarCarro(carroActivo)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Editar Carro
              </button>
            )}
          </div>
        </div>

        {/* Tabla de Dotación */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-700">
              Medicamentos Asignados al Carro ({carroActivo.dotacion.length} ítems)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Medicamento</th>
                  <th className="px-5 py-3">Lote / Vencimiento</th>
                  <th className="px-5 py-3">Stock en Carro</th>
                  <th className="px-5 py-3">Stock Bodega</th>
                  <th className="px-5 py-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {carroActivo.dotacion.map((it) => {
                  const falt = Math.max(0, it.cantidad_estandar - it.cantidad_actual);
                  const med = meds.find((m) => m.id === it.medicamento_id);
                  const stockBod = med ? stockBodegaHabilMed(med) : 0;
                  return (
                    <tr key={it.medicamento_id} className={falt > 0 ? "bg-red-50/40" : ""}>
                      <td className="px-5 py-3">
                        <div className="font-extrabold text-slate-900 text-sm">{it.nombre}</div>
                        <div className="text-slate-500">{it.concentracion}</div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-mono font-bold text-slate-800">{it.numero_lote}</div>
                        <div className="text-slate-500 flex items-center gap-1.5 mt-0.5">
                          <span>{it.fecha_vencimiento}</span>
                          {it.dias_para_vencer <= 60 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                              {it.dias_para_vencer}d
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`text-sm font-black ${falt > 0 ? "text-red-700" : "text-emerald-700"}`}>
                          {it.cantidad_actual}
                        </span>{" "}
                        <span className="text-slate-500">/ {it.cantidad_estandar} u.</span>
                        {falt > 0 && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-red-600 text-white font-bold text-[10px]">
                            -{falt} u.
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3 font-bold text-slate-700">{stockBod} u.</td>
                      <td className="px-5 py-3">
                        {falt === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                            Completo
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold">
                            Faltan {falt} u.
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Historial reciente del carro */}
        {carroActivo.historial.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
              Historial de Uso y Reposiciones
            </h3>
            <div className="space-y-2">
              {carroActivo.historial.slice(0, 10).map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span
                      className={`px-2 py-0.5 rounded font-extrabold text-[10px] mr-2 ${
                        h.tipo === "USO"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {h.tipo === "USO" ? "CONSUMO" : "REPOSICIÓN"}
                    </span>
                    <strong className="text-slate-900">{h.motivo}</strong>
                    {h.paciente && <span className="text-slate-600"> · Paciente: {h.paciente}</span>}
                    {h.precinto && (
                      <span className="ml-2 font-mono text-emerald-700 font-bold">
                        Precinto: {h.precinto}
                      </span>
                    )}
                    <div className="text-slate-500 mt-0.5">
                      {h.items.map((it) => `${it.nombre} (×${it.cantidad})`).join(", ")} · Por {h.responsable}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">{h.fecha}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Modales compartidos */}
        {renderModales()}
      </div>
    );
  }

  // ============================================================================
  // MODALES (CREAR/EDITAR, UTILIZAR, REPONER)
  // ============================================================================
  function renderModales() {
    return (
      <>
        {/* MODAL: CREAR / EDITAR CARRO */}
        {modalCarro && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden border border-slate-200 my-6">
              <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
                <h3 className="text-sm font-extrabold">
                  {editandoCarroId ? "Editar Carro Clínico y Dotación" : "Crear Nuevo Carro Clínico"}
                </h3>
                <button type="button" onClick={() => setModalCarro(false)} className="p-1 hover:bg-white/10 rounded-lg">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={guardarCarro} autoComplete="off" className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Nombre del Carro *</label>
                    <input
                      type="text"
                      required
                      value={formNombre}
                      onChange={(e) => setFormNombre(e.target.value)}
                      placeholder="Ej. Carro de Paro N° 2 - Urgencia"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Tipo de Carro *</label>
                    <select
                      value={formTipo}
                      onChange={(e) => setFormTipo(e.target.value as TipoCarro)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold"
                    >
                      <option value="CARRO_PARO">Carro de Paro (Emergencias / Reanimación)</option>
                      <option value="CARRO_UNIDOSIS">Carro Unidosis (Atención / Tratamiento)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Ubicación Física *</label>
                    <input
                      type="text"
                      required
                      value={formUbicacion}
                      onChange={(e) => setFormUbicacion(e.target.value)}
                      placeholder="Ej. Box de Reanimación / Sala Procedimientos"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  {formTipo === "CARRO_PARO" && !editandoCarroId && (
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Precinto Inicial</label>
                      <input
                        type="text"
                        value={formPrecinto}
                        onChange={(e) => setFormPrecinto(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-900">Medicamentos Asignados *</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFormDotacion((prev) => [
                          ...prev,
                          { medicamento_id: meds[0]?.id || 0, cantidad_estandar: 5 },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agregar medicamento
                    </button>
                  </div>

                  {formDotacion.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200">
                      <div className="col-span-8">
                        <select
                          value={row.medicamento_id}
                          onChange={(e) =>
                            setFormDotacion((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, medicamento_id: Number(e.target.value) } : x))
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                        >
                          <option value={0}>Seleccione medicamento...</option>
                          {meds.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.nombre_generico} {m.concentracion}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          min={1}
                          value={row.cantidad_estandar}
                          onChange={(e) =>
                            setFormDotacion((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, cantidad_estandar: Math.max(1, Number(e.target.value) || 1) } : x
                              )
                            )
                          }
                          placeholder="Cant."
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-bold text-center"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        {formDotacion.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setFormDotacion((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setModalCarro(false)}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-[#C4121A] hover:bg-[#9E0E15] text-white font-extrabold"
                  >
                    {editandoCarroId ? "Guardar Cambios" : "Crear Carro"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: UTILIZAR CARRO (CONSUMO) */}
        {carroUsar && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 my-6">
              <div className="px-6 py-4 bg-amber-400 text-slate-900 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="w-5 h-5" />
                  <h3 className="text-sm font-black">Utilizar Carro — {carroUsar.nombre}</h3>
                </div>
                <button type="button" onClick={() => setCarroUsarId(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={confirmarUsoCarro} autoComplete="off" className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Paciente (Opcional)</label>
                    <input
                      type="text"
                      value={usoPaciente}
                      onChange={(e) => setUsoPaciente(e.target.value)}
                      placeholder="Nombre o RUT del paciente"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Motivo de Uso *</label>
                    <input
                      type="text"
                      required
                      value={usoMotivo}
                      onChange={(e) => setUsoMotivo(e.target.value)}
                      placeholder="Ej. Emergencia / Procedimiento en box"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block font-extrabold text-slate-800">
                    Medicamentos Utilizados y Cantidades
                  </label>
                  {carroUsar.dotacion.map((d) => (
                    <div
                      key={d.medicamento_id}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-200 bg-slate-50"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {d.nombre} <span className="font-normal text-slate-500">{d.concentracion}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Disponible en carro: <strong>{d.cantidad_actual} u.</strong>
                        </div>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={d.cantidad_actual}
                        value={usoCantidades[d.medicamento_id] ?? 0}
                        onChange={(e) =>
                          setUsoCantidades((prev) => ({
                            ...prev,
                            [d.medicamento_id]: Math.max(
                              0,
                              Math.min(d.cantidad_actual, Number(e.target.value) || 0)
                            ),
                          }))
                        }
                        className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold text-center"
                      />
                    </div>
                  ))}
                </div>

                {carroUsar.tipo_carro === "CARRO_PARO" && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold">
                    Al registrar consumo, el Carro de Paro quedará con <strong>Precinto Abierto</strong> y
                    generará alerta para reposición por el Químico Farmacéutico.
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setCarroUsarId(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={procesandoUso}
                    className="px-5 py-2 rounded-xl bg-[#C4121A] hover:bg-[#9E0E15] text-white font-extrabold disabled:opacity-50"
                  >
                    {procesandoUso ? "Descontando..." : "Confirmar Consumo"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: REPONER Y SELLAR CARRO */}
        {carroReponer && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 my-6">
              <div className="px-6 py-4 bg-emerald-700 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5" />
                  <h3 className="text-sm font-extrabold">
                    Reponer y Sellar — {carroReponer.nombre}
                  </h3>
                </div>
                <button type="button" onClick={() => setCarroReponerId(null)}>
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={confirmarReposicionCarro} autoComplete="off" className="p-6 space-y-4 text-xs">
                <div className="space-y-2">
                  <label className="block font-extrabold text-slate-800">
                    Unidades Faltantes a Reponer desde Inventario
                  </label>
                  {carroReponer.dotacion
                    .filter((d) => d.cantidad_estandar > d.cantidad_actual)
                    .map((d) => {
                      const falt = d.cantidad_estandar - d.cantidad_actual;
                      return (
                        <div
                          key={d.medicamento_id}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50"
                        >
                          <div>
                            <div className="font-bold text-slate-900">
                              {d.nombre} <span className="font-normal text-slate-500">{d.concentracion}</span>
                            </div>
                            <div className="text-[11px] text-red-700 font-semibold">
                              Actual: {d.cantidad_actual}/{d.cantidad_estandar} (Faltan {falt} u.)
                            </div>
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={falt}
                            value={repoCantidades[d.medicamento_id] ?? falt}
                            onChange={(e) =>
                              setRepoCantidades((prev) => ({
                                ...prev,
                                [d.medicamento_id]: Math.max(0, Math.min(falt, Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-20 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-white font-bold text-center"
                          />
                        </div>
                      );
                    })}
                </div>

                {carroReponer.tipo_carro === "CARRO_PARO" && (
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Nuevo Número de Precinto de Seguridad *
                    </label>
                    <input
                      type="text"
                      required
                      value={repoNuevoPrecinto}
                      onChange={(e) => setRepoNuevoPrecinto(e.target.value)}
                      placeholder="Ej. PREC-2026-PARO-02"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono font-bold"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Observación (Opcional)</label>
                  <input
                    type="text"
                    value={repoObservacion}
                    onChange={(e) => setRepoObservacion(e.target.value)}
                    placeholder="Reposición conforme FEFO..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setCarroReponerId(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={procesandoRepo}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold disabled:opacity-50"
                  >
                    {procesandoRepo ? "Reponiendo..." : "Confirmar Reposición y Sellar"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </>
    );
  }

  // ============================================================================
  // VISTA PRINCIPAL: TARJETAS DE CARROS CLÍNICOS ASISTENCIALES
  // ============================================================================
  const totalParo = carros.filter((c) => c.tipo_carro === "CARRO_PARO").length;
  const totalUnidosis = carros.filter((c) => c.tipo_carro === "CARRO_UNIDOSIS").length;
  const totalOperativos = carros.filter((c) => estaCompletoCarro(c)).length;
  const totalLotesCriticos = carros.reduce((acc, c) => acc + itemsPorVencerCarro(c), 0);

  return (
    <div className="space-y-6 pb-8">
      {/* Encabezado + 4 KPIs compactos */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <HeartPulse className="w-7 h-7 text-[#B71C1C]" />
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">
              Carros Clínicos Asistenciales
            </h1>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            Monitoreo y dispensación de dotación crítica en tiempo real
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
            <div className="text-xs font-bold text-slate-500">Total Carros</div>
            <div className="text-2xl font-black text-slate-900 leading-tight mt-0.5">{carros.length}</div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 shadow-xs">
            <div className="text-xs font-bold text-emerald-800">Operativos</div>
            <div className="text-2xl font-black text-emerald-700 leading-tight mt-0.5">{totalOperativos}</div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 shadow-xs">
            <div className="text-xs font-bold text-amber-900">Requiere Reposición</div>
            <div className="text-2xl font-black text-amber-700 leading-tight mt-0.5">{carrosPendientes.length}</div>
          </div>
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-2.5 shadow-xs">
            <div className="text-xs font-bold text-rose-800">Lotes Críticos / FEFO</div>
            <div className="text-2xl font-black text-[#B71C1C] leading-tight mt-0.5">{totalLotesCriticos}</div>
          </div>
        </div>
      </div>

      {/* Barra de filtros + Botón Nuevo Carro */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "TODOS", label: `Todos (${carros.length})` },
              { id: "CARRO_PARO", label: `Carros de Paro (${totalParo})` },
              { id: "CARRO_UNIDOSIS", label: `Carros Unidosis (${totalUnidosis})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroTipo(f.id)}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition border ${
                filtroTipo === f.id
                  ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {puedeEditarCarros && (
          <button
            type="button"
            onClick={abrirModalCrearCarro}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#B71C1C] hover:bg-[#991515] text-white text-sm font-extrabold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Nuevo Carro
          </button>
        )}
      </div>

      {/* Alerta visible para Químico Farmacéutico cuando hay carros abiertos / faltantes */}
      {carrosPendientes.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-amber-950">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <strong className="font-extrabold">
                Alerta de Reposición para Químico Farmacéutico ({carrosPendientes.length}):
              </strong>{" "}
              {carrosPendientes.map((c) => `${c.nombre} (-${totalFaltantesCarro(c)} u.)`).join(" · ")}
            </div>
          </div>
          {puedeReponer && (
            <button
              type="button"
              onClick={() => abrirModalReponerCarro(carrosPendientes[0])}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold shadow-xs"
            >
              <RotateCcw className="w-4 h-4" />
              Reponer ahora
            </button>
          )}
        </div>
      )}

      {/* Grilla de Tarjetas (2 columnas, tipografía más distintiva y legible) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {carrosFiltrados.map((c) => {
          const esParo = c.tipo_carro === "CARRO_PARO";
          const faltantes = totalFaltantesCarro(c);
          const porVencer = itemsPorVencerCarro(c);
          const completo = estaCompletoCarro(c);
          const totalReq = c.dotacion.reduce((s, d) => s + d.cantidad_estandar, 0);
          const totalAct = c.dotacion.reduce((s, d) => s + d.cantidad_actual, 0);
          const pct = totalReq > 0 ? Math.round((totalAct / totalReq) * 100) : 100;
          const itemsFaltantesLista = c.dotacion.filter((d) => d.cantidad_actual < d.cantidad_estandar);

          return (
            <div
              key={c.id}
              className={`bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col justify-between border-t-4 ${
                esParo ? "border-t-[#C4121A]" : "border-t-blue-600"
              }`}
            >
              <div className="p-6 space-y-4">
                {/* Fila superior de badges */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold tracking-wide text-white ${
                      esParo ? "bg-[#C4121A]" : "bg-blue-600"
                    }`}
                  >
                    {esParo ? "Carro de Paro" : "Carro Unidosis"}
                  </span>

                  {!completo ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {esParo && c.precinto_abierto
                        ? "Precinto Abierto · Requiere Reposición"
                        : `Requiere Reposición (${faltantes} falt.)`}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 text-white text-xs font-extrabold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Completo - Operativo
                    </span>
                  )}
                </div>

                {/* Bloque central: Título + Ubicación + Precinto (izquierda) + Ilustración del carro (derecha) */}
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <div>
                      <button
                        type="button"
                        onClick={() => setCarroActivoId(c.id)}
                        className="text-left text-xl font-black text-slate-900 hover:text-[#B71C1C] transition-colors leading-snug"
                      >
                        {c.nombre}
                      </button>
                      <p className="mt-1 text-sm font-medium text-slate-600 flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-[#C4121A] shrink-0" />
                        <span className="truncate">{c.ubicacion}</span>
                      </p>
                    </div>

                    {/* Estado de Precinto / Control */}
                    {esParo ? (
                      c.precinto_abierto ? (
                        <div className="space-y-1.5">
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-xs font-extrabold">
                            <LockOpen className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                            PRECINTO ROTO (Abierto) — Pendiente de Resellado
                          </div>
                          {itemsFaltantesLista.length > 0 && (
                            <p className="text-xs font-semibold text-slate-700">
                              <span className="text-[#B71C1C] font-extrabold">
                                Faltantes ({faltantes} u.):
                              </span>{" "}
                              {itemsFaltantesLista
                                .map((it) => `${it.nombre} (${it.cantidad_actual}/${it.cantidad_estandar})`)
                                .join(", ")}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-600">Precinto de Seguridad:</span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 font-mono font-extrabold">
                            <Lock className="w-3 h-3" />
                            {c.precinto_actual}
                          </span>
                          {c.ultimo_precintado && (
                            <span className="text-slate-500 font-medium">
                              · {c.ultimo_precintado}
                            </span>
                          )}
                        </div>
                      )
                    ) : (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-600">Control:</span>
                          <span className="font-bold text-slate-800">
                            Uso diario libre (sin precinto)
                          </span>
                        </div>
                        {porVencer > 0 && (
                          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            Alerta FEFO: {porVencer}{" "}
                            {porVencer === 1 ? "lote expira pronto" : "lotes expiran pronto"}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <IlustracionCarroClinico tipo={c.tipo_carro} alerta={!completo} />
                </div>

                {/* Barra de dotación + resumen de fármacos */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-600">Ítems de Dotación Estándar:</span>
                    <span className="text-sm font-black text-slate-900">
                      {totalAct} / {totalReq} unid. ({pct}% Dotación)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        !completo ? "bg-amber-500" : "bg-emerald-600"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    <strong className="text-slate-800">
                      {esParo ? "Dotación destacada:" : "Fármacos frecuentes:"}
                    </strong>{" "}
                    {c.dotacion
                      .slice(0, 3)
                      .map((it) => `${it.nombre} (${it.cantidad_actual}/${it.cantidad_estandar})`)
                      .join(" · ")}
                  </p>
                </div>
              </div>

              {/* Botones inferiores */}
              <div className="px-6 pb-5 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {!completo && puedeReponer ? (
                  <button
                    type="button"
                    onClick={() => abrirModalReponerCarro(c)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-extrabold shadow-xs transition"
                  >
                    <Lock className="w-4 h-4" />
                    Reponer y Sellar (FEFO)
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCarroActivoId(c.id)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-extrabold transition"
                  >
                    <Eye className="w-4 h-4 text-slate-600" />
                    Ver Dotación y FEFO
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => abrirModalUsarCarro(c)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 text-sm font-extrabold shadow-xs transition"
                >
                  <Zap className="w-4 h-4" />
                  {esParo ? "Utilizar Carro (Emergencia)" : "Utilizar Carro"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ================= PANEL: CONTROL DE CONSUMO Y ALERTAS DE VENCIMIENTO POR CARRO ================= */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-black text-slate-900">
              Control de Consumo y Alertas de Vencimiento por Carro Clínico
            </h2>
            <p className="text-xs text-slate-600">
              Consolidado de unidades consumidas, reposiciones efectuadas y lotes vencidos o próximos a vencer (≤ 60 días) en cada carro.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-extrabold text-slate-700">
            {carros.length} carros monitoreados
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-black uppercase text-slate-500">
                <th className="py-2 pr-3">Carro Clínico</th>
                <th className="py-2 px-3 text-center">Usos Registrados</th>
                <th className="py-2 px-3 text-center">Unidades Consumidas</th>
                <th className="py-2 px-3 text-center">Reposiciones</th>
                <th className="py-2 px-3 text-center">Faltantes Actuales</th>
                <th className="py-2 px-3 text-center">Alertas Vencimiento (≤60d)</th>
                <th className="py-2 pl-3">Insumos Más Consumidos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {carros.map((c) => {
                const usos = c.historial.filter((h) => h.tipo === "USO");
                const repos = c.historial.filter((h) => h.tipo === "REPOSICION");
                const mapaConsumo = new Map<string, number>();
                let totalConsumido = 0;
                usos.forEach((u) => {
                  u.items.forEach((it) => {
                    totalConsumido += it.cantidad;
                    mapaConsumo.set(it.nombre, (mapaConsumo.get(it.nombre) || 0) + it.cantidad);
                  });
                });
                const topItems = Array.from(mapaConsumo.entries())
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 2);
                const faltantes = c.dotacion.reduce(
                  (acc, it) => acc + Math.max(0, it.cantidad_estandar - it.cantidad_actual),
                  0
                );
                const alertasVenc = c.dotacion.filter((it) => it.dias_para_vencer <= 60);

                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-3">
                      <p className="font-extrabold text-slate-900">{c.nombre}</p>
                      <p className="font-mono text-[11px] text-slate-500">{c.codigo_carro}</p>
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-slate-800">{usos.length}</td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-black text-indigo-800">
                        {totalConsumido} u.
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-emerald-700">{repos.length}</td>
                    <td className="py-2.5 px-3 text-center">
                      {faltantes > 0 ? (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-black text-amber-900">
                          -{faltantes} u.
                        </span>
                      ) : (
                        <span className="font-bold text-emerald-700">Completo</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {alertasVenc.length > 0 ? (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 font-black text-red-800">
                          {alertasVenc.length} {alertasVenc.length === 1 ? "lote" : "lotes"}
                        </span>
                      ) : (
                        <span className="font-bold text-emerald-700">Vigentes</span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-slate-600">
                      {topItems.length > 0
                        ? topItems.map(([nom, cant]) => `${nom} (${cant} u.)`).join(" · ")
                        : "Sin consumos registrados"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {renderModales()}
    </div>
  );
};
