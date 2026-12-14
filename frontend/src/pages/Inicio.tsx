import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Bed,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  HeartPulse,
  History,
  Home,
  LayoutDashboard,
  PackagePlus,
  Pill,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Siren,
  Truck,
} from "lucide-react";
import { AsistenteIACesfam } from "../components/AsistenteIACesfam";
import { PageTitle } from "../components/ui";
import {
  enDias,
  menorDiasMed,
  PERMISOS_VISTA,
  RegistroSolicitudStock,
  ROLES,
  stockTotalMed,
  useMedicamentos,
  Vista,
} from "../data/demo";
import {
  obtenerMovimientosInventarioAPI,
  obtenerReposicionesCarrosAPI,
  obtenerSolicitudesBodegaUnidosisAPI,
} from "../services/cesfamApi";
import {
  CodigoRolRBAC,
  MovimientoInventarioDTO,
  UsuarioCESFAM,
} from "../types/cesfam";
import {
  construirTablaReporteRapido,
  ContextoDatosDescargaRapida,
  exportarPaqueteZipRegistrosRol,
  exportarRegistroRapidoExcel,
  exportarRegistroRapidoPDF,
  IdDescargaRapida,
  obtenerTarjetasPermitidasPorRol,
  TARJETAS_DESCARGA_RAPIDA_META,
} from "../utils/descargasRapidasInicio";

interface ModuloInicio {
  vista: Vista;
  titulo: string;
  descripcion: string;
  icon: React.ReactNode;
  cardBorderClass: string;
  iconCircleClass: string;
  linkClass: string;
}

const MODULOS_INICIO: ModuloInicio[] = [
  {
    vista: "dashboard",
    titulo: "Reportes y Dashboard",
    descripcion: "KPIs operacionales, alertas FEFO y carros clínicos.",
    icon: <LayoutDashboard size={26} aria-hidden />,
    cardBorderClass:
      "border-red-200 hover:border-[#C4121A]/60 hover:bg-red-50/40 focus-visible:ring-red-300",
    iconCircleClass: "bg-red-100 text-[#C4121A]",
    linkClass:
      "border-red-200 bg-red-50 text-[#C4121A] group-hover:border-[#C4121A] group-hover:bg-[#C4121A] group-hover:text-white",
  },
  {
    vista: "dispensacion",
    titulo: "Entrega de Medicamentos",
    descripcion: "Dispensación gratuita a pacientes y terceros.",
    icon: <Pill size={26} aria-hidden />,
    cardBorderClass:
      "border-emerald-200 hover:border-emerald-500/60 hover:bg-emerald-50/40 focus-visible:ring-emerald-300",
    iconCircleClass: "bg-emerald-100 text-emerald-700",
    linkClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 group-hover:border-emerald-600 group-hover:bg-emerald-600 group-hover:text-white",
  },
  {
    vista: "programas",
    titulo: "Programas GES y Crónicos",
    descripcion: "Control de cuotas mensuales y recetas vigentes.",
    icon: <HeartPulse size={26} aria-hidden />,
    cardBorderClass:
      "border-rose-200 hover:border-rose-500/60 hover:bg-rose-50/40 focus-visible:ring-rose-300",
    iconCircleClass: "bg-rose-100 text-rose-700",
    linkClass:
      "border-rose-200 bg-rose-50 text-rose-700 group-hover:border-rose-600 group-hover:bg-rose-600 group-hover:text-white",
  },
  {
    vista: "inventario",
    titulo: "Arsenal Farmacológico",
    descripcion: "Catálogo de medicamentos, control de stock mínimo y lotes FEFO.",
    icon: <Boxes size={26} aria-hidden />,
    cardBorderClass:
      "border-blue-200 hover:border-blue-600/60 hover:bg-blue-50/40 focus-visible:ring-blue-300",
    iconCircleClass: "bg-blue-100 text-blue-700",
    linkClass:
      "border-blue-200 bg-blue-50 text-blue-700 group-hover:border-blue-600 group-hover:bg-blue-600 group-hover:text-white",
  },
  {
    vista: "carros",
    titulo: "Carros Clínicos",
    descripcion: "Control de Carro de Paro, Carro Unidosis, uso y reposición con precinto.",
    icon: <Truck size={26} aria-hidden />,
    cardBorderClass:
      "border-amber-200 hover:border-amber-500/60 hover:bg-amber-50/40 focus-visible:ring-amber-300",
    iconCircleClass: "bg-amber-100 text-amber-700",
    linkClass:
      "border-amber-200 bg-amber-50 text-amber-800 group-hover:border-amber-600 group-hover:bg-amber-600 group-hover:text-white",
  },
  {
    vista: "reportes_stock",
    titulo: "Reporte y Solicitud de Stock",
    descripcion: "Historial de pedidos y exportación PDF/Excel.",
    icon: <FileSpreadsheet size={26} aria-hidden />,
    cardBorderClass:
      "border-teal-200 hover:border-teal-600/60 hover:bg-teal-50/40 focus-visible:ring-teal-300",
    iconCircleClass: "bg-teal-100 text-teal-700",
    linkClass:
      "border-teal-200 bg-teal-50 text-teal-700 group-hover:border-teal-600 group-hover:bg-teal-600 group-hover:text-white",
  },
  {
    vista: "productos",
    titulo: "Productos para Recetar",
    descripcion: "Arsenal farmacológico y disponibilidad vitrina/bodega.",
    icon: <PackagePlus size={26} aria-hidden />,
    cardBorderClass:
      "border-indigo-200 hover:border-indigo-600/60 hover:bg-indigo-50/40 focus-visible:ring-indigo-300",
    iconCircleClass: "bg-indigo-100 text-indigo-700",
    linkClass:
      "border-indigo-200 bg-indigo-50 text-indigo-700 group-hover:border-indigo-600 group-hover:bg-indigo-600 group-hover:text-white",
  },
  {
    vista: "registros",
    titulo: "Registros",
    descripcion: "Bitácora de auditoría ALCOA+ y Libro de Controlados ISP.",
    icon: <ClipboardList size={26} aria-hidden />,
    cardBorderClass:
      "border-slate-300 hover:border-slate-500/70 hover:bg-slate-50/70 focus-visible:ring-slate-300",
    iconCircleClass: "bg-slate-200 text-slate-700",
    linkClass:
      "border-slate-300 bg-slate-100 text-slate-700 group-hover:border-slate-700 group-hover:bg-slate-700 group-hover:text-white",
  },
  {
    vista: "qf",
    titulo: "Panel Químico Farmacéutico",
    descripcion: "Visación de recetas retenidas, bajas y control sanitario.",
    icon: <FlaskConical size={26} aria-hidden />,
    cardBorderClass:
      "border-violet-200 hover:border-violet-600/60 hover:bg-violet-50/40 focus-visible:ring-violet-300",
    iconCircleClass: "bg-violet-100 text-violet-700",
    linkClass:
      "border-violet-200 bg-violet-50 text-violet-700 group-hover:border-violet-600 group-hover:bg-violet-600 group-hover:text-white",
  },
  {
    vista: "admin",
    titulo: "Configuración y Admin",
    descripcion: "Gestión de funcionarios, roles RBAC e identidad CESFAM.",
    icon: <Settings size={26} aria-hidden />,
    cardBorderClass:
      "border-[#7F1D1D]/30 hover:border-[#7F1D1D]/70 hover:bg-[#7F1D1D]/5 focus-visible:ring-red-400",
    iconCircleClass: "bg-[#7F1D1D]/15 text-[#7F1D1D]",
    linkClass:
      "border-[#7F1D1D]/30 bg-[#7F1D1D]/10 text-[#7F1D1D] group-hover:border-[#7F1D1D] group-hover:bg-[#7F1D1D] group-hover:text-white",
  },
];

const ICONOS_DESCARGA_RAPIDA: Record<IdDescargaRapida, React.ReactNode> = {
  dispensaciones_recetas: <Pill size={17} aria-hidden />,
  recetas_vigentes: <FileCheck2 size={17} aria-hidden />,
  stock_medicamentos: <Boxes size={17} aria-hidden />,
  lotes_por_vencer: <AlertTriangle size={17} aria-hidden />,
  carro_paro: <Siren size={17} aria-hidden />,
  carro_unidosis: <Bed size={17} aria-hidden />,
  solicitudes_stock: <Truck size={17} aria-hidden />,
  libro_controlados_bajas: <FlaskConical size={17} aria-hidden />,
  kardex_auditoria: <History size={17} aria-hidden />,
};

const EXPLICACION_RBAC_ROL: Record<CodigoRolRBAC, string> = {
  QF: "Acceso sanitario integral (Dirección Técnica): habilitados todos los registros clínicos, stock, carros y Libro de Controlados ISP (D.S. 404/405).",
  TECNICO:
    "Acceso operativo de Farmacia: habilitados registros asistenciales, recetas, stock, carros y Kardex (se excluye Libro de Controlados ISP exclusivo de Q.F.).",
  ADMIN:
    "Acceso de Gestión y Auditoría: habilitados stock, lotes FEFO, carros, solicitudes y Kardex ALCOA+ (sin datos clínicos nominativos de pacientes según Ley 20.584).",
  CLINICO:
    "Acceso Clínico Asistencial: habilitados catálogo de stock disponible, Carro de Paro, Carro Unidosis y solicitudes de reposición.",
};

interface InicioProps {
  rol: CodigoRolRBAC;
  setVista: (v: Vista) => void;
  usuarioAutenticado?: UsuarioCESFAM | null;
  avisar?: (m: string) => void;
}

export const Inicio: React.FC<InicioProps> = ({
  rol,
  setVista,
  usuarioAutenticado,
  avisar,
}) => {
  const {
    meds,
    dispensaciones,
    pacientes,
    carros,
    pedidosCarro,
    solicitudesStock,
    libroControlados,
    mermas,
    cadenaFrio,
    branding,
  } = useMedicamentos();

  const [solicitudesApiExtra, setSolicitudesApiExtra] = useState<RegistroSolicitudStock[]>([]);
  const [movimientosKardex, setMovimientosKardex] = useState<MovimientoInventarioDTO[]>([
    {
      id: 1,
      tipo_movimiento: "INGRESO_CENABAST",
      medicamento: 1,
      medicamento_nombre: "Metformina Clorhidrato",
      medicamento_concentracion: "850 mg",
      lote: 11,
      numero_lote: "MET-2401",
      cantidad: 380,
      ubicacion_origen: "CENABAST",
      ubicacion_destino: "BODEGA_VITRINA",
      stock_bodega_resultante: 300,
      stock_vitrina_resultante: 80,
      usuario_responsable: 2,
      usuario_responsable_nombre: "Q.F. Nataly Caamaño Vega",
      referencia_operacion: "GD-CEN-202611",
      fecha_movimiento: `${enDias(-2)}T09:15:00`,
    },
    {
      id: 2,
      tipo_movimiento: "TRASPASO_BODEGA_VITRINA",
      medicamento: 2,
      medicamento_nombre: "Losartán Potásico",
      medicamento_concentracion: "50 mg",
      lote: 21,
      numero_lote: "LOS-2402",
      cantidad: 60,
      ubicacion_origen: "BODEGA",
      ubicacion_destino: "VITRINA",
      stock_bodega_resultante: 500,
      stock_vitrina_resultante: 100,
      usuario_responsable: 3,
      usuario_responsable_nombre: "Camila Fuentes Rojas (TENS)",
      referencia_operacion: "TRASPASO-FEFO-UI",
      fecha_movimiento: `${enDias(-1)}T11:40:00`,
    },
  ]);
  const [descargandoKey, setDescargandoKey] = useState<string | null>(null);
  const [estadoSyncBd, setEstadoSyncBd] = useState<"cargando" | "sincronizado" | "local">("cargando");
  const [horaSyncBd, setHoraSyncBd] = useState<string>("");

  useEffect(() => {
    let cancelado = false;

    Promise.allSettled([
      obtenerSolicitudesBodegaUnidosisAPI(),
      obtenerReposicionesCarrosAPI(),
      obtenerMovimientosInventarioAPI(),
    ]).then(([rBodUni, rRepos, rKardex]) => {
      if (cancelado) return;

      const algunoOk =
        rBodUni.status === "fulfilled" ||
        rRepos.status === "fulfilled" ||
        rKardex.status === "fulfilled";

      const bodegaUni = rBodUni.status === "fulfilled" ? rBodUni.value : [];
      const reposCarros = rRepos.status === "fulfilled" ? rRepos.value : [];
      const kardexApi = rKardex.status === "fulfilled" ? rKardex.value : [];

      const desdeBodegaUni: RegistroSolicitudStock[] = Array.isArray(bodegaUni)
        ? bodegaUni.map((r) => ({
            id: r.id,
            origen: r.origen,
            fechaHora: r.fechaHora,
            solicitanteNombre: r.solicitanteNombre,
            solicitanteRut: r.solicitanteRut,
            unidadDestino: r.unidadDestino,
            prioridadOEstado: r.prioridadOEstado,
            observacion: r.observacion,
            totalTipos: r.totalTipos,
            totalUnidades: r.totalUnidades,
            codigoVerificacion: r.codigoVerificacion,
            items: r.items,
          }))
        : [];

      const desdeReposCarros: RegistroSolicitudStock[] = Array.isArray(reposCarros)
        ? reposCarros.map((rep) => {
            const esParo = (rep.carro_nombre || "").toUpperCase().includes("PARO");
            const itemsMapeados = (rep.detalles || []).map((d) => ({
              nombre: d.medicamento_nombre,
              concentracion: d.medicamento_concentracion || "",
              cantidad: d.cantidad_repuesta > 0 ? d.cantidad_repuesta : d.cantidad_solicitada,
              lote: d.numero_lote_fefo || "FEFO",
              detalleExtra: d.diferencia_stock ? `Dif: ${d.diferencia_stock}` : "",
            }));
            return {
              id: rep.codigo_solicitud,
              origen: esParo ? "PARO" : "UNIDOSIS",
              fechaHora: String(rep.fecha_solicitud || "").slice(0, 16).replace("T", " "),
              solicitanteNombre: rep.solicitado_por_nombre || "Personal Clínico",
              solicitanteRut: "—",
              unidadDestino: rep.carro_nombre || "Carro Clínico",
              prioridadOEstado: rep.estado,
              observacion: rep.observaciones || rep.motivo_consumo || "Reposición FEFO",
              totalTipos: itemsMapeados.length,
              totalUnidades: itemsMapeados.reduce((s, x) => s + x.cantidad, 0),
              codigoVerificacion: rep.nuevo_sello_seguridad || undefined,
              items: itemsMapeados,
            };
          })
        : [];

      setSolicitudesApiExtra([...desdeBodegaUni, ...desdeReposCarros]);

      if (Array.isArray(kardexApi) && kardexApi.length > 0) {
        setMovimientosKardex(kardexApi);
      }

      setEstadoSyncBd(algunoOk ? "sincronizado" : "local");
      setHoraSyncBd(
        new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })
      );
    });

    return () => {
      cancelado = true;
    };
  }, []);

  const solicitudesConsolidadas = useMemo(() => {
    const mapa = new Map<string, RegistroSolicitudStock>();
    for (const s of solicitudesStock) mapa.set(s.id, s);
    for (const s of solicitudesApiExtra) {
      if (!mapa.has(s.id)) mapa.set(s.id, s);
    }
    return Array.from(mapa.values());
  }, [solicitudesStock, solicitudesApiExtra]);

  const permitidas = PERMISOS_VISTA[rol] ?? [];
  const modulosVisibles = MODULOS_INICIO.filter((m) => permitidas.includes(m.vista));
  const nombreRol = ROLES.find((r) => r.codigo === rol)?.nombre ?? rol;

  const tarjetasDescargaVisibles = useMemo(
    () => obtenerTarjetasPermitidasPorRol(rol),
    [rol]
  );

  const contextoExportacion: ContextoDatosDescargaRapida = useMemo(
    () => ({
      meds,
      dispensaciones,
      pacientes,
      carros,
      pedidosCarro,
      solicitudesStock: solicitudesConsolidadas,
      libroControlados,
      mermas,
      cadenaFrio,
      movimientosKardex,
      branding,
      operadorNombre: usuarioAutenticado?.nombre_completo || "Funcionario CESFAM",
      operadorRol: nombreRol,
    }),
    [
      meds,
      dispensaciones,
      pacientes,
      carros,
      pedidosCarro,
      solicitudesConsolidadas,
      libroControlados,
      mermas,
      cadenaFrio,
      movimientosKardex,
      branding,
      usuarioAutenticado,
      nombreRol,
    ]
  );

  const conteosPorTarjeta = useMemo(() => {
    const res: Record<string, number> = {};
    for (const t of tarjetasDescargaVisibles) {
      res[t.id] = construirTablaReporteRapido(t.id, contextoExportacion).filas.length;
    }
    return res;
  }, [tarjetasDescargaVisibles, contextoExportacion]);

  const handleDescargarPDF = async (id: IdDescargaRapida) => {
    const key = `${id}-pdf`;
    setDescargandoKey(key);
    try {
      const { nombreArchivo, totalFilas } = await exportarRegistroRapidoPDF(
        id,
        contextoExportacion
      );
      avisar?.(`✓ PDF descargado: ${nombreArchivo} (${totalFilas} registros)`);
    } catch {
      avisar?.("No fue posible generar el archivo PDF en este momento.");
    } finally {
      setDescargandoKey(null);
    }
  };

  const handleDescargarExcel = (id: IdDescargaRapida) => {
    const key = `${id}-xlsx`;
    setDescargandoKey(key);
    try {
      const { nombreArchivo, totalFilas } = exportarRegistroRapidoExcel(
        id,
        contextoExportacion
      );
      avisar?.(`✓ Excel descargado: ${nombreArchivo} (${totalFilas} registros)`);
    } catch {
      avisar?.("No fue posible generar el archivo Excel en este momento.");
    } finally {
      setDescargandoKey(null);
    }
  };

  const handleDescargarPaqueteZip = () => {
    setDescargandoKey("paquete-zip");
    try {
      const { nombreArchivo, totalArchivos } = exportarPaqueteZipRegistrosRol(
        rol,
        contextoExportacion
      );
      avisar?.(`✓ Paquete ZIP descargado: ${nombreArchivo} (${totalArchivos} libros Excel)`);
    } catch {
      avisar?.("No fue posible empaquetar los registros en ZIP.");
    } finally {
      setDescargandoKey(null);
    }
  };

  // Badges dinámicos en vivo para cada tarjeta de módulo
  const badgesPorModulo = useMemo(() => {
    const lotesAlertaFefo = meds.reduce(
      (acc, m) => acc + m.lotes.filter((l) => l.stock_total > 0 && l.dias_para_vencer <= 90).length,
      0
    );
    const medsCriticos = meds.filter(
      (m) => stockTotalMed(m) <= m.stock_critico_alerta || menorDiasMed(m) <= 0
    ).length;
    const totalRecetasActivas = pacientes.reduce((s, p) => s + p.recetas.length, 0);
    const brechasCarros = carros.reduce(
      (acc, c) => acc + c.items.filter((it) => it.actual < it.requerido).length,
      0
    );
    const mermasPendientes = mermas.filter((m) => m.estado === "EN_CUARENTENA").length;
    const alertasFrio = cadenaFrio.filter((f) => f.estado === "ALERTA_EXCURSION").length;

    const map: Record<
      Vista,
      { texto: string; tono: "alerta" | "aviso" | "ok" | "neutro" }
    > = {
      inicio: { texto: "Panel principal", tono: "neutro" },
      dashboard:
        lotesAlertaFefo > 0
          ? { texto: `${lotesAlertaFefo} alerta(s) FEFO`, tono: "alerta" }
          : { texto: "FEFO Óptimo", tono: "ok" },
      dispensacion: { texto: `${dispensaciones.length} entregas`, tono: "ok" },
      programas: { texto: `${totalRecetasActivas} recetas activas`, tono: "neutro" },
      inventario:
        medsCriticos > 0
          ? { texto: `${medsCriticos} stock crítico`, tono: "alerta" }
          : { texto: `${meds.length} fármacos OK`, tono: "ok" },
      carros:
        brechasCarros > 0
          ? { texto: `${brechasCarros} ítem(s) por reponer`, tono: "aviso" }
          : { texto: "Carros completos", tono: "ok" },
      reportes_stock: {
        texto: `${solicitudesConsolidadas.length} solicitudes`,
        tono: "neutro",
      },
      productos: { texto: `${meds.length} en arsenal`, tono: "neutro" },
      registros: {
        texto: `${libroControlados.length + movimientosKardex.length} asientos`,
        tono: "neutro",
      },
      auditoria: {
        texto: "Bitácora activa",
        tono: "ok",
      },
      qf:
        alertasFrio > 0
          ? { texto: `${alertasFrio} alerta(s) frío`, tono: "alerta" }
          : mermasPendientes > 0
          ? { texto: `${mermasPendientes} en cuarentena`, tono: "aviso" }
          : { texto: "Control sanitario OK", tono: "ok" },
      admin: { texto: "4 roles RBAC", tono: "neutro" },
    };
    return map;
  }, [
    meds,
    dispensaciones,
    pacientes,
    carros,
    solicitudesConsolidadas,
    libroControlados,
    movimientosKardex,
    mermas,
    cadenaFrio,
  ]);

  const estiloBadgeModulo = (tono: "alerta" | "aviso" | "ok" | "neutro") => {
    if (tono === "alerta") return "border-red-200 bg-red-50 text-[#C4121A]";
    if (tono === "aviso") return "border-amber-200 bg-amber-50 text-amber-800";
    if (tono === "ok") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    return "border-slate-200 bg-slate-50 text-slate-700";
  };

  return (
    <div className="space-y-6">
      <PageTitle
        icon={<Home size={24} aria-hidden />}
        title="Inicio · Farmacia Asistencial CESFAM"
        subtitle="Seleccione el módulo de trabajo al que desea ingresar"
      />

      {/* Resumen discreto del perfil activo, acceso a Buscador Ctrl+K y módulos habilitados */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
        <p className="text-sm font-semibold text-slate-700">
          Sesión activa:{" "}
          <span className="font-black text-[#1C0D0F]">
            {usuarioAutenticado?.nombre_completo || "Funcionario CESFAM"}
          </span>{" "}
          <span className="text-slate-400">·</span>{" "}
          <span className="font-bold text-[#C4121A]">{nombreRol}</span>
        </p>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("cesfam_abrir_buscador_global"))}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:border-[#C4121A]/50 hover:bg-red-50/50 hover:text-[#C4121A] cursor-pointer"
          >
            <Search size={14} aria-hidden />
            <span>Buscar fármaco, RUT o folio...</span>
            <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-black text-slate-600">
              Ctrl+K
            </kbd>
          </button>

          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-extrabold text-slate-700">
            {modulosVisibles.length} módulos habilitados para su rol
          </span>
        </div>
      </div>

      {/* Asistente IA Farmacéutico (Chat + Voz en vivo) */}
      <AsistenteIACesfam rol={rol} setVista={setVista} usuarioAutenticado={usuarioAutenticado} />

      {/* Cuadrícula de 3 columnas con tarjetas codificadas por color de área y badges en vivo */}
      <section aria-label="Módulos del sistema">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {modulosVisibles.map((modulo) => {
            const badge = badgesPorModulo[modulo.vista];
            return (
              <button
                key={modulo.vista}
                type="button"
                onClick={() => setVista(modulo.vista)}
                className={`inicio-modulo-card group flex flex-col justify-between rounded-2xl border-2 bg-white p-6 text-left shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 cursor-pointer ${modulo.cardBorderClass}`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`inicio-modulo-icon flex h-14 w-14 shrink-0 items-center justify-center rounded-full shadow-xs transition-transform duration-150 group-hover:scale-105 ${modulo.iconCircleClass}`}
                    >
                      {modulo.icon}
                    </span>

                    {badge && (
                      <span
                        className={`inicio-live-badge inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-extrabold ${estiloBadgeModulo(
                          badge.tono
                        )}`}
                      >
                        {badge.texto}
                      </span>
                    )}
                  </div>

                  <h2 className="mt-5 text-lg font-black tracking-tight text-[#1C0D0F]">
                    {modulo.titulo}
                  </h2>
                  <p className="mt-2 text-sm font-medium leading-relaxed text-slate-600">
                    {modulo.descripcion}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
                  <span
                    className={`inicio-modulo-link inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-black shadow-xs transition-all duration-150 ${modulo.linkClass}`}
                  >
                    <span>Ingresar</span>
                    <ArrowRight
                      size={16}
                      className="transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Acceso Rápido Inferior: Descarga de Registros Oficiales (Tarjetas compactas de izquierda a derecha) */}
      <section
        aria-label="Descarga rápida de registros oficiales"
        className="inicio-descargas-section rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-start gap-3">
            <span className="inicio-modulo-icon mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-[#C4121A]">
              <Download size={18} aria-hidden />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-black tracking-tight text-[#1C0D0F]">
                  Descarga Rápida de Registros Oficiales
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${
                    estadoSyncBd === "sincronizado"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : estadoSyncBd === "cargando"
                      ? "border-slate-200 bg-slate-50 text-slate-600"
                      : "border-amber-200 bg-amber-50 text-amber-800"
                  }`}
                >
                  {estadoSyncBd === "sincronizado" ? (
                    <>
                      <CheckCircle2 size={11} aria-hidden />
                      <span>PostgreSQL · {horaSyncBd}</span>
                    </>
                  ) : estadoSyncBd === "cargando" ? (
                    <>
                      <RefreshCw size={11} className="animate-spin" aria-hidden />
                      <span>Sincronizando BD...</span>
                    </>
                  ) : (
                    <span>Caché local activa</span>
                  )}
                </span>
              </div>
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                {EXPLICACION_RBAC_ROL[rol]}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-extrabold text-slate-700">
              <ShieldCheck size={14} className="text-[#C4121A]" aria-hidden />
              <span>
                RBAC {nombreRol}: {tarjetasDescargaVisibles.length}/
                {TARJETAS_DESCARGA_RAPIDA_META.length} registros
              </span>
            </span>

            <button
              type="button"
              disabled={descargandoKey === "paquete-zip"}
              onClick={handleDescargarPaqueteZip}
              className="inicio-btn-zip inline-flex items-center gap-1.5 rounded-xl border border-[#C4121A] bg-[#C4121A] px-3 py-1.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#9E0E15] disabled:opacity-60 cursor-pointer"
            >
              <Archive size={14} aria-hidden />
              <span>
                {descargandoKey === "paquete-zip"
                  ? "Empaquetando..."
                  : `Paquete ZIP (${tarjetasDescargaVisibles.length} Excel)`}
              </span>
            </button>
          </div>
        </div>

        {/* Fila compacta alineada de izquierda a derecha */}
        <div className="mt-4 flex flex-wrap items-stretch justify-start gap-3">
          {tarjetasDescargaVisibles.map((tarjeta) => {
            const totalFilas = conteosPorTarjeta[tarjeta.id] ?? 0;
            const cargandoPdf = descargandoKey === `${tarjeta.id}-pdf`;
            const cargandoXlsx = descargandoKey === `${tarjeta.id}-xlsx`;

            return (
              <article
                key={tarjeta.id}
                className={`inicio-descarga-card flex w-full flex-col justify-between rounded-xl border bg-white p-3.5 shadow-xs transition-all duration-150 hover:shadow-sm sm:w-[calc(50%-0.375rem)] md:w-[232px] lg:w-[244px] ${tarjeta.acentoBorde}`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inicio-modulo-icon flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tarjeta.acentoIcono}`}
                    >
                      {ICONOS_DESCARGA_RAPIDA[tarjeta.id]}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-extrabold text-slate-600">
                      {totalFilas} reg.
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-sm font-black leading-snug text-[#1C0D0F]">
                    {tarjeta.titulo}
                  </h3>
                  <p className="mt-1 text-xs font-medium leading-snug text-slate-600">
                    {tarjeta.descripcionCorta}
                  </p>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    disabled={cargandoPdf}
                    onClick={() => handleDescargarPDF(tarjeta.id)}
                    title={`Descargar ${tarjeta.titulo} en PDF`}
                    className="inicio-btn-pdf inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-extrabold text-[#C4121A] transition-colors hover:border-[#C4121A] hover:bg-[#C4121A] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-60 cursor-pointer"
                  >
                    <FileText size={13} aria-hidden />
                    <span>{cargandoPdf ? "..." : "PDF"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={cargandoXlsx}
                    onClick={() => handleDescargarExcel(tarjeta.id)}
                    title={`Descargar ${tarjeta.titulo} en Excel (.xlsx)`}
                    className="inicio-btn-excel inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-extrabold text-emerald-700 transition-colors hover:border-emerald-600 hover:bg-emerald-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 disabled:opacity-60 cursor-pointer"
                  >
                    <FileSpreadsheet size={13} aria-hidden />
                    <span>{cargandoXlsx ? "..." : "Excel"}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
};
