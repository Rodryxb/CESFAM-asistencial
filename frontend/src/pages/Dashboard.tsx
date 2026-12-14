import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  Boxes,
  Building2,
  Calendar,
  CalendarClock,
  ChevronUp,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Lightbulb,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { DispensacionesSemanaChart } from "../components/dashboard/DispensacionesSemanaChart";
import { EstadoCarrosPanel } from "../components/dashboard/EstadoCarrosPanel";
import {
  FiltroTablaVigilancia,
  VigilanciaStockTable,
} from "../components/dashboard/VigilanciaStockTable";
import {
  construirCarrosDashboard,
  construirFilasVigilancia,
  ETIQUETA_ESTADO,
  FilaVigilancia,
  formatearCobertura,
  obtenerSerieDispensaciones,
  PeriodoId,
  PERIODOS,
  RecintoId,
  RECINTOS,
  resumirDispensaciones,
} from "../data/dashboardMock";
import {
  programarPrefillSolicitudStock,
  useMedicamentos,
  Vista,
} from "../data/demo";
import {
  descargarReporteOficialBackend,
  obtenerCarrosClinicosAPI,
  obtenerDashboardResumenAPI,
  obtenerPrediccionDemanda90Dias,
} from "../services/cesfamApi";
import { CarroClinicoDashboard } from "../data/dashboardMock";
import { IndicadorCategoriaDTO, PrediccionDemandaMedicamento } from "../types/cesfam";

const escaparHtml = (texto: string | number): string =>
  String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

interface DashboardProps {
  avisar: (m: string) => void;
  setVista?: (v: Vista) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ avisar, setVista }) => {
  const { meds, pedidosCarro, dispensaciones, branding } = useMedicamentos();

  // Controles de contexto en cabecera
  const [recinto, setRecinto] = useState<RecintoId>("CENTRAL");
  const [periodo, setPeriodo] = useState<PeriodoId>("HOY");
  // Guía operativa colapsada por defecto para priorizar KPIs y tabla Above the Fold
  const [guiaAbierta, setGuiaAbierta] = useState<boolean>(false);
  const [filtroTabla, setFiltroTabla] = useState<FiltroTablaVigilancia>("PRIORITARIOS");
  const [tipoReporteBackend, setTipoReporteBackend] = useState<string>("inventario_fefo");
  const [indicadoresCategoriaApi, setIndicadoresCategoriaApi] = useState<IndicadorCategoriaDTO[]>([]);
  const [prediccionesCenabast, setPrediccionesCenabast] = useState<PrediccionDemandaMedicamento[]>([]);
  const [carrosApiDashboard, setCarrosApiDashboard] = useState<CarroClinicoDashboard[]>([]);

  useEffect(() => {
    obtenerDashboardResumenAPI()
      .then((res) => {
        if (res.indicadores_por_categoria?.length) {
          setIndicadoresCategoriaApi(res.indicadores_por_categoria);
        }
      })
      .catch(() => undefined);

    obtenerCarrosClinicosAPI()
      .then((lista) => {
        if (Array.isArray(lista) && lista.length > 0) {
          setCarrosApiDashboard(
            lista.map((c) => {
              const falt = c.dotacion.reduce(
                (acc, d) => acc + Math.max(0, d.cantidad_estandar - d.cantidad_actual),
                0
              );
              const totEst = c.dotacion.reduce((acc, d) => acc + d.cantidad_estandar, 0);
              const totAct = c.dotacion.reduce((acc, d) => acc + d.cantidad_actual, 0);
              const venc = c.dotacion.filter((d) => d.dias_para_vencer_lote <= 60).length;
              return {
                id: String(c.id),
                nombre: c.nombre,
                ubicacion: c.ubicacion_clinica,
                recinto: c.tipo_carro === "CARRO_PARO" ? "SAPU" : "CENTRAL",
                tipo: c.tipo_carro === "CARRO_PARO" ? "PARO" : "UNIDOSIS",
                estado: falt > 0 ? "CRITICO" : venc > 0 ? "ATENCION" : "OPERATIVO",
                nivelCarga: totEst > 0 ? Math.round((totAct / totEst) * 100) : 100,
                detalles: [
                  {
                    etiqueta: "Faltantes",
                    valor: falt > 0 ? `${falt} u.` : "0 u.",
                    tono: falt > 0 ? "danger" : "ok",
                  },
                  {
                    etiqueta: "Vencimientos ≤60d",
                    valor: venc > 0 ? `${venc} lote(s)` : "Vigentes",
                    tono: venc > 0 ? "warn" : "ok",
                  },
                ],
              };
            })
          );
        }
      })
      .catch(() => undefined);

    obtenerPrediccionDemanda90Dias()
      .then((res) => {
        if (res.predicciones_por_medicamento?.length) {
          setPrediccionesCenabast(res.predicciones_por_medicamento);
        }
      })
      .catch(() => undefined);
  }, [meds.length]);

  const indicadoresPorCategoria = useMemo<IndicadorCategoriaDTO[]>(() => {
    if (indicadoresCategoriaApi.length > 0) return indicadoresCategoriaApi;
    const dispensadoPorNombre = new Map<string, number>();
    dispensaciones.forEach((d) => {
      d.items.forEach((it) => {
        const key = it.nombre.toLowerCase();
        dispensadoPorNombre.set(key, (dispensadoPorNombre.get(key) || 0) + it.cantidad);
      });
    });

    const mapa = new Map<string, IndicadorCategoriaDTO>();
    meds.forEach((m, idx) => {
      const cat = m.categoria_nombre || "Arsenal Farmacia Universitaria";
      const bod = m.lotes.filter((l) => l.dias_para_vencer > 0).reduce((s, l) => s + l.stock_bodega, 0);
      const vit = m.lotes.filter((l) => l.dias_para_vencer > 0).reduce((s, l) => s + l.stock_vitrina, 0);
      const venc = m.lotes.filter((l) => l.dias_para_vencer > 0 && l.dias_para_vencer <= 90 && l.stock_total > 0).length;
      const crit = bod + vit <= m.stock_critico_alerta ? 1 : 0;
      const dispMed = dispensadoPorNombre.get(m.nombre_generico.toLowerCase()) || 0;
      const prev = mapa.get(cat);
      if (prev) {
        prev.total_productos += 1;
        prev.stock_bodega += bod;
        prev.stock_vitrina += vit;
        prev.stock_total += bod + vit;
        prev.lotes_por_vencer_90d += venc;
        prev.productos_criticos += crit;
        prev.unidades_dispensadas += dispMed;
      } else {
        mapa.set(cat, {
          categoria_id: idx + 1,
          codigo: `CAT-${idx + 1}`,
          categoria: cat,
          total_productos: 1,
          stock_bodega: bod,
          stock_vitrina: vit,
          stock_total: bod + vit,
          lotes_por_vencer_90d: venc,
          productos_criticos: crit,
          unidades_dispensadas: dispMed,
        });
      }
    });
    return Array.from(mapa.values()).sort((a, b) => b.stock_total - a.stock_total);
  }, [indicadoresCategoriaApi, meds, dispensaciones]);

  const cfgRecinto = RECINTOS.find((r) => r.id === recinto) ?? RECINTOS[0];
  const cfgPeriodo = PERIODOS.find((p) => p.id === periodo) ?? PERIODOS[0];

  const filas = useMemo(() => construirFilasVigilancia(meds, recinto), [meds, recinto]);
  const carrosDashboard = useMemo(
    () => (carrosApiDashboard.length > 0 ? carrosApiDashboard : construirCarrosDashboard(meds, recinto)),
    [carrosApiDashboard, meds, recinto]
  );

  const seriePeriodo = useMemo(
    () => obtenerSerieDispensaciones(recinto, periodo),
    [recinto, periodo]
  );
  const resumenDisp = useMemo(
    () => resumirDispensaciones(recinto, periodo, seriePeriodo),
    [recinto, periodo, seriePeriodo]
  );

  // Separación estricta de estados en KPIs
  const itemsQuiebre = useMemo(
    () => filas.filter((f) => f.estado === "QUIEBRE" || !!f.quiebreLocal),
    [filas]
  );
  const itemsCriticos = useMemo(
    () => filas.filter((f) => f.estado === "CRITICO" && !f.quiebreLocal),
    [filas]
  );
  const itemsPorVencer = useMemo(
    () => filas.filter((f) => f.diasCaducidad > 0 && f.diasCaducidad < 90 && f.total > 0),
    [filas]
  );

  const totalUnidadesRecinto = useMemo(
    () => filas.reduce((acc, f) => acc + f.total, 0),
    [filas]
  );
  const pedidosEnTransito = pedidosCarro.filter((p) => p.estado === "En camino").length;

  const ahora = new Date();
  const fechaEmisionISO = ahora.toISOString().slice(0, 10);
  const fechaHoraLegible = ahora.toLocaleString("es-CL", {
    dateStyle: "long",
    timeStyle: "short",
  });
  const fechaCortaCabecera = ahora.toLocaleDateString("es-CL", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const horaCortaCabecera = ahora.toLocaleTimeString("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
  });

  // Navegación directa a Solicitud de Stock precargando el medicamento y lote FEFO sugerido
  const handleSolicitarReposicion = (fila: FilaVigilancia) => {
    const esQuiebre = fila.estado === "QUIEBRE" || !!fila.quiebreLocal;
    const esCritico = fila.estado === "CRITICO";
    const prioridad = esQuiebre
      ? "Quiebre Asistencial"
      : esCritico
      ? "Urgente"
      : "Normal";

    const unidadDestino =
      recinto === "SAPU" || fila.quiebreLocal === "SAPU"
        ? "Salón de Procedimientos / Box de Reanimación"
        : "Farmacia Asistencial Central";

    const cant = Math.max(10, fila.cantidadSugerida || 30);

    programarPrefillSolicitudStock({
      destinoTemplate: "BODEGA",
      medicamentoId: fila.med.id,
      medicamentoNombre: fila.med.nombre_generico,
      concentracion: fila.med.concentracion,
      loteSugerido: fila.loteFefo,
      cantidadSugerida: cant,
      unidadDestino,
      prioridad,
      motivo: esQuiebre
        ? `Reposición prioritaria por quiebre de stock (${fila.med.nombre_generico} ${fila.med.concentracion}) detectado en Vigilancia Dashboard.`
        : `Reposición preventiva asistencial (${ETIQUETA_ESTADO[fila.estado]} · Cobertura ${formatearCobertura(
            fila.coberturaDias
          )}) — Lote FEFO sugerido ${fila.loteFefo}.`,
      timestamp: Date.now(),
    });

    if (setVista) {
      setVista("carros");
    }
    avisar(
      `Solicitud precargada: ${fila.med.nombre_generico} ${fila.med.concentracion} (+${cant} u. · Lote ${fila.loteFefo}).`
    );
  };

  const handleGestionarCarros = (destino: "BODEGA" | "PARO" | "UNIDOSIS" = "PARO") => {
    programarPrefillSolicitudStock({
      destinoTemplate: destino,
      timestamp: Date.now(),
    });
    if (setVista) {
      setVista("carros");
    }
    avisar(
      destino === "UNIDOSIS"
        ? "Abriendo gestión de Carro Unidosis Turno 24h..."
        : destino === "PARO"
        ? "Abriendo control normativo de Carro de Paro..."
        : "Abriendo módulo de Solicitud y Carros Clínicos..."
    );
  };

  /**
   * Exporta el informe auditado del recinto activo a Excel (.xls compatible con MS Excel / LibreOffice).
   */
  const exportarReporteExcel = () => {
    const filasHtml = filas
      .map((f, idx) => {
        const bgFila =
          f.estado === "QUIEBRE"
            ? "#FEE2E2"
            : f.estado === "CRITICO"
            ? "#FFEDD5"
            : f.estado === "POR_VENCER"
            ? "#FEF3C7"
            : idx % 2 === 0
            ? "#FFFFFF"
            : "#F8FAFC";

        const colorEstado =
          f.estado === "QUIEBRE"
            ? "#991B1B"
            : f.estado === "CRITICO"
            ? "#9A3412"
            : f.estado === "POR_VENCER"
            ? "#92400E"
            : "#065F46";

        const etiquetasSanitarias =
          f.badges.length > 0 ? f.badges.join(" · ") : "Arsenal Estándar APS";

        return `<tr style="background-color:${bgFila};">
          <td style="text-align:center;font-weight:bold;border:1px solid #CBD5E1;padding:6px;">${
            idx + 1
          }</td>
          <td style="font-weight:bold;color:${colorEstado};border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            ETIQUETA_ESTADO[f.estado]
          )}</td>
          <td style="font-family:monospace;border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            f.med.codigo_cenabast
          )}</td>
          <td style="font-weight:bold;border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            f.med.nombre_generico
          )}</td>
          <td style="border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            f.med.concentracion
          )}</td>
          <td style="border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            f.med.forma_farmaceutica
          )}</td>
          <td style="border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            f.med.categoria_nombre
          )}</td>
          <td style="text-align:right;font-weight:bold;color:${colorEstado};border:1px solid #CBD5E1;padding:6px;">${
          f.total
        }</td>
          <td style="text-align:right;border:1px solid #CBD5E1;padding:6px;">${f.stockA}</td>
          <td style="text-align:right;border:1px solid #CBD5E1;padding:6px;">${f.stockB}</td>
          <td style="text-align:right;border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            formatearCobertura(f.coberturaDias)
          )}</td>
          <td style="text-align:right;border:1px solid #CBD5E1;padding:6px;">${f.stockMinimo}</td>
          <td style="font-family:monospace;border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            f.loteFefo
          )}</td>
          <td style="text-align:center;font-weight:bold;border:1px solid #CBD5E1;padding:6px;">${escaparHtml(
            f.fechaCaducidad
          )}</td>
          <td style="text-align:right;border:1px solid #CBD5E1;padding:6px;">${
            f.diasCaducidad
          } días</td>
          <td style="border:1px solid #CBD5E1;padding:6px;">${escaparHtml(etiquetasSanitarias)}</td>
        </tr>`;
      })
      .join("");

    const contenidoExcel = `\uFEFF<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
        <title>Auditoría de Inventario y Caducidades CESFAM</title>
      </head>
      <body style="font-family:Segoe UI,Arial,sans-serif;font-size:12px;">
        <table style="border-collapse:collapse;width:100%;">
          <tr>
            <td colspan="16" style="background-color:#C4121A;color:#FFFFFF;font-size:16px;font-weight:bold;padding:10px;border:1px solid #C4121A;">
              ${escaparHtml(branding.servicioSalud.toUpperCase())} · ${escaparHtml(
      branding.nombreCentro.toUpperCase()
    )} — AUDITORÍA DE STOCK Y CADUCIDADES FEFO (${escaparHtml(cfgRecinto.label.toUpperCase())})
            </td>
          </tr>
          <tr>
            <td colspan="16" style="background-color:#FDF2F2;color:#1C0D0F;font-weight:bold;padding:6px;border:1px solid #CBD5E1;">
              Emisión: ${escaparHtml(fechaHoraLegible)} | Período: ${escaparHtml(
      cfgPeriodo.label
    )} | Quiebres (0 u.): ${itemsQuiebre.length} | Stock Crítico (&lt;5d): ${
      itemsCriticos.length
    } | Próximos a Vencer (&lt;90d): ${itemsPorVencer.length} | Total Unidades: ${totalUnidadesRecinto}
            </td>
          </tr>
          <tr style="background-color:#1C0D0F;color:#FFFFFF;font-weight:bold;">
            <th style="border:1px solid #CBD5E1;padding:8px;">#</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Estado Sanitario</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Código CENABAST</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Medicamento (DCI)</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Concentración</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Forma Farmacéutica</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Programa / Categoría</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Stock Total</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">${escaparHtml(cfgRecinto.colA)}</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">${escaparHtml(cfgRecinto.colB)}</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Cobertura Estimada</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Stock Mínimo (5d)</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Lote FEFO</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Fecha Caducidad</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Vigencia</th>
            <th style="border:1px solid #CBD5E1;padding:8px;">Control ISP / MINSAL</th>
          </tr>
          ${filasHtml}
        </table>
      </body>
    </html>`;

    const blob = new Blob([contenidoExcel], {
      type: "application/vnd.ms-excel;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Auditoria_Farmacia_CESFAM_${recinto}_${fechaEmisionISO}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    avisar(
      `Planilla Excel descargada (${filas.length} ítems · ${cfgRecinto.label} · estados diferenciados y cobertura).`
    );
  };

  const exportarReportePDF = () => {
    const tituloOriginal = document.title;
    document.title = `Auditoria_Farmacia_CESFAM_${recinto}_${fechaEmisionISO}`;
    avisar("Preparando Acta de Auditoría PDF... Elija 'Guardar como PDF' en la ventana.");
    setTimeout(() => {
      window.print();
      document.title = tituloOriginal;
    }, 100);
  };

  const tituloKpiDispensaciones =
    periodo === "HOY"
      ? "Entregas de Hoy"
      : periodo === "7D"
      ? "Entregas (7 días)"
      : "Entregas del Mes";

  const tendenciaPositiva = resumenDisp.variacionPct >= 0;
  const textoTendencia = `${tendenciaPositiva ? "+" : ""}${resumenDisp.variacionPct.toLocaleString(
    "es-CL",
    { maximumFractionDigits: 0 }
  )}% ${resumenDisp.etiquetaComparacion}`;

  const totalCriticosYQuiebres = itemsQuiebre.length + itemsCriticos.length;
  const seccionTablaRef = React.useRef<HTMLDivElement | null>(null);

  const activarFiltroDesdeKpi = (nuevoFiltro: FiltroTablaVigilancia) => {
    const siguiente = filtroTabla === nuevoFiltro ? "TODOS" : nuevoFiltro;
    setFiltroTabla(siguiente);
    setTimeout(() => {
      seccionTablaRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  };

  return (
    <>
      {/* ================= VISTA EN PANTALLA (OCULTA AL IMPRIMIR PDF) ================= */}
      <div className="pantalla-no-imprimir space-y-6">
        {/* Cabecera limpia con aire visual, filtros simples y Guía Rápida */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FCEAEB] text-[#C4121A] shadow-inner">
              <LayoutDashboard size={25} aria-hidden />
            </span>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#1C0D0F]">
                Reportes y Dashboard
              </h1>
              <p className="mt-0.5 text-sm font-medium text-slate-600">
                Resumen claro del stock, vencimientos y entregas de{" "}
                <strong className="font-bold text-[#9E0E15]">{cfgRecinto.label}</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Selector de Recinto / Botiquín */}
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 shadow-sm">
              <Building2 size={16} className="text-[#C4121A] shrink-0" aria-hidden />
              <label htmlFor="selector-recinto-dashboard" className="sr-only">
                Seleccionar área de farmacia
              </label>
              <select
                id="selector-recinto-dashboard"
                value={recinto}
                onChange={(e) => {
                  setRecinto(e.target.value as RecintoId);
                  setFiltroTabla("PRIORITARIOS");
                }}
                className="bg-transparent text-xs sm:text-sm font-bold text-[#1C0D0F] focus:outline-none cursor-pointer"
              >
                {RECINTOS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtro rápido de Período */}
            <div
              role="group"
              aria-label="Período de consulta"
              className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/90 p-1"
            >
              {PERIODOS.map((p) => {
                const activo = periodo === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPeriodo(p.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                      activo
                        ? "bg-[#C4121A] text-white shadow-sm"
                        : "text-slate-700 hover:bg-white hover:text-[#1C0D0F]"
                    }`}
                  >
                    {p.corto === "Mes / REM" ? "Mes" : p.corto}
                  </button>
                );
              })}
            </div>

            {/* Fecha actual discreta */}
            <div className="hidden xl:flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm">
              <Calendar size={15} className="text-[#C4121A]" aria-hidden />
              <span className="capitalize">{fechaCortaCabecera}</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-500">{horaCortaCabecera}</span>
            </div>

            {/* Botón de Guía Rápida */}
            <button
              type="button"
              aria-expanded={guiaAbierta}
              onClick={() => setGuiaAbierta((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition shadow-sm ${
                guiaAbierta
                  ? "border-[#C4121A] bg-[#FDF2F2] text-[#C4121A]"
                  : "border-slate-200 bg-white text-slate-700 hover:border-[#F5C2C6] hover:bg-[#FDF2F2] hover:text-[#C4121A]"
              }`}
            >
              <Lightbulb size={15} className="text-[#C4121A]" aria-hidden />
              <span>{guiaAbierta ? "Ocultar guía rápida" : "Guía rápida"}</span>
            </button>
          </div>
        </header>

        {/* Guía Rápida en lenguaje sencillo */}
        {guiaAbierta && (
          <section
            aria-label="Guía rápida de uso"
            className="rounded-2xl border border-[#F5C2C6] bg-[#FCF0F1] p-5 shadow-sm"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-black text-[#1C0D0F]">
                <Lightbulb size={19} className="text-[#C4121A]" aria-hidden />
                <span>¿Cómo revisar el estado de la farmacia en 3 pasos?</span>
              </h2>
              <button
                type="button"
                onClick={() => setGuiaAbierta(false)}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-[#C4121A] hover:bg-[#FBE6E8]"
              >
                Cerrar <ChevronUp size={15} aria-hidden />
              </button>
            </div>
            <ol className="grid gap-3 md:grid-cols-3">
              {[
                "Haga clic en las tarjetas superiores de Vencimiento o Stock Crítico para ver de inmediato esos medicamentos en la tabla.",
                "En la tabla revise cuántas unidades quedan en Bodega y Vitrina, y pulse 'Reponer' o 'Solicitar' cuando falte stock.",
                "Revise a la derecha las entregas de la semana, el estado de los carros clínicos o descargue el reporte en PDF o Excel.",
              ].map((paso, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-3 rounded-xl border border-[#FCE1E3] bg-white p-3.5 text-xs sm:text-sm font-medium text-slate-800"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#C4121A] text-xs font-black text-white">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{paso}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ================= 4 TARJETAS SUPERIORES (KPIs LIMPIOS Y ESCANEABLES) ================= */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* KPI 1: Alertas de Vencimiento (filtra tabla al hacer clic) */}
          <button
            type="button"
            aria-pressed={filtroTabla === "FEFO"}
            onClick={() => activarFiltroDesdeKpi("FEFO")}
            className={`group flex flex-col justify-between rounded-2xl border p-5 text-left transition-all hover:shadow-md ${
              filtroTabla === "FEFO"
                ? "border-2 border-amber-500 bg-amber-50 ring-2 ring-amber-200 shadow-md"
                : "border-amber-200 bg-amber-50/70 hover:border-amber-400 hover:bg-amber-50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                <CalendarClock size={23} aria-hidden />
              </span>
              <span className="text-xs font-bold text-amber-900/80 group-hover:text-amber-950">
                {filtroTabla === "FEFO" ? "✓ Filtro activo" : "Ver en tabla →"}
              </span>
            </div>
            <div className="mt-4">
              <p className="text-4xl font-black tracking-tight text-amber-950">
                {itemsPorVencer.length}
              </p>
              <h2 className="mt-1.5 text-base font-extrabold text-amber-950">
                Alertas de Vencimiento
              </h2>
              <p className="mt-1 text-xs font-medium text-amber-900/85">
                {itemsPorVencer.length === 0
                  ? "Ningún lote vence en los próximos 90 días"
                  : "Lotes que vencen dentro de los próximos 90 días"}
              </p>
            </div>
          </button>

          {/* KPI 2: Quiebres y Stock Crítico (filtra tabla al hacer clic) */}
          <button
            type="button"
            aria-pressed={filtroTabla === "QUIEBRES_CRITICOS"}
            onClick={() => activarFiltroDesdeKpi("QUIEBRES_CRITICOS")}
            className={`group flex flex-col justify-between rounded-2xl border p-5 text-left transition-all hover:shadow-md ${
              filtroTabla === "QUIEBRES_CRITICOS"
                ? "border-2 border-[#C4121A] bg-red-50 ring-2 ring-red-200 shadow-md"
                : "border-red-200 bg-red-50/70 hover:border-[#C4121A]/60 hover:bg-red-50"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-100 text-[#C4121A]">
                <AlertOctagon size={23} aria-hidden />
              </span>
              <span className="text-xs font-bold text-[#9E0E15] group-hover:text-[#C4121A]">
                {filtroTabla === "QUIEBRES_CRITICOS" ? "✓ Filtro activo" : "Ver en tabla →"}
              </span>
            </div>
            <div className="mt-4">
              <p className="text-4xl font-black tracking-tight text-[#1C0D0F]">
                {totalCriticosYQuiebres}
              </p>
              <h2 className="mt-1.5 text-base font-extrabold text-[#1C0D0F]">
                Quiebres y Stock Crítico
              </h2>
              <p className="mt-1 text-xs font-medium text-slate-700">
                {totalCriticosYQuiebres === 0
                  ? "Todo el stock está sobre el nivel mínimo"
                  : `${itemsQuiebre.length} sin stock y ${itemsCriticos.length} con pocas unidades`}
              </p>
            </div>
          </button>

          {/* KPI 3: Entregas Realizadas */}
          <section className="flex flex-col justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-emerald-950 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
                <ClipboardCheck size={23} aria-hidden />
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                {tendenciaPositiva ? (
                  <TrendingUp size={14} aria-hidden />
                ) : (
                  <TrendingDown size={14} aria-hidden />
                )}
                <span>{textoTendencia}</span>
              </span>
            </div>
            <div className="mt-4">
              <p className="text-4xl font-black tracking-tight text-emerald-950">
                {resumenDisp.total.toLocaleString("es-CL")}
              </p>
              <h2 className="mt-1.5 text-base font-extrabold text-emerald-950">
                {tituloKpiDispensaciones}
              </h2>
              <p className="mt-1 text-xs font-medium text-emerald-900/85">
                Recetas entregadas gratuitamente a pacientes
              </p>
            </div>
          </section>

          {/* KPI 4: Medicamentos Disponibles */}
          <button
            type="button"
            aria-pressed={filtroTabla === "TODOS"}
            onClick={() => activarFiltroDesdeKpi("TODOS")}
            className={`group flex flex-col justify-between rounded-2xl border p-5 text-left transition-all hover:shadow-md ${
              filtroTabla === "TODOS"
                ? "border-2 border-slate-500 bg-white ring-2 ring-slate-200 shadow-md"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FDF2F2] text-[#C4121A]">
                <Boxes size={23} aria-hidden />
              </span>
              <span className="text-xs font-bold text-slate-600 group-hover:text-[#1C0D0F]">
                {filtroTabla === "TODOS" ? "✓ Viendo todos" : "Ver catálogo →"}
              </span>
            </div>
            <div className="mt-4">
              <p className="text-4xl font-black tracking-tight text-[#1C0D0F]">
                {filas.length}
              </p>
              <h2 className="mt-1.5 text-base font-extrabold text-[#1C0D0F]">
                Medicamentos en Stock
              </h2>
              <p className="mt-1 text-xs font-medium text-slate-600">
                {totalUnidadesRecinto.toLocaleString("es-CL")} unidades totales en el recinto
              </p>
            </div>
          </button>
        </div>

        {/* ================= CUERPO PRINCIPAL EN 2 COLUMNAS ================= */}
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Columna Izquierda (7 cols): Tabla de Vigilancia Simple y Legible */}
          <div ref={seccionTablaRef} className="lg:col-span-7">
            <VigilanciaStockTable
              filas={filas}
              recinto={recinto}
              filtro={filtroTabla}
              onCambiarFiltro={setFiltroTabla}
              onSolicitarReposicion={handleSolicitarReposicion}
            />
          </div>

          {/* Columna Derecha (5 cols): Gráfico Semanal + Estado Carros Clínicos */}
          <div className="space-y-6 lg:col-span-5">
            <DispensacionesSemanaChart
              recinto={recinto}
              periodo={periodo}
              dispensacionesReales={dispensaciones}
            />
            <EstadoCarrosPanel
              carros={carrosDashboard}
              pedidosEnTransito={pedidosEnTransito}
              onGestionarCarros={handleGestionarCarros}
            />
          </div>
        </div>

        {/* ================= INDICADORES POR CATEGORÍA, PRODUCTO Y PREDICCIÓN CENABAST 90D ================= */}
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-black text-[#1C0D0F]">
                  Indicadores por Categoría Farmacológica y Producto
                </h2>
                <p className="text-xs text-slate-600">
                  Distribución real de stock en Bodega, Vitrina, alertas FEFO y criticidad por grupo terapéutico
                </p>
              </div>
              <span className="rounded-full bg-[#FCF0F1] px-3 py-1 text-xs font-extrabold text-[#9E0E15]">
                {indicadoresPorCategoria.length} categorías activas
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 font-extrabold uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Categoría</th>
                    <th className="px-3 py-2.5 text-center">Productos</th>
                    <th className="px-3 py-2.5 text-right">Bodega</th>
                    <th className="px-3 py-2.5 text-right">Vitrina</th>
                    <th className="px-3 py-2.5 text-right">Total</th>
                    <th className="px-3 py-2.5 text-center">FEFO &lt;90d</th>
                    <th className="px-3 py-2.5 text-center">Críticos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {indicadoresPorCategoria.map((c) => (
                    <tr key={c.categoria} className="hover:bg-slate-50">
                      <td className="px-3 py-2.5 font-extrabold text-slate-900">{c.categoria}</td>
                      <td className="px-3 py-2.5 text-center font-bold">{c.total_productos}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{c.stock_bodega.toLocaleString("es-CL")}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{c.stock_vitrina.toLocaleString("es-CL")}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-black text-[#1C0D0F]">
                        {c.stock_total.toLocaleString("es-CL")}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`rounded-full px-2 py-0.5 font-black ${
                            c.lotes_por_vencer_90d > 0
                              ? "bg-amber-100 text-amber-900"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {c.lotes_por_vencer_90d}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`rounded-full px-2 py-0.5 font-black ${
                            c.productos_criticos > 0
                              ? "bg-red-100 text-red-900"
                              : "bg-emerald-100 text-emerald-900"
                          }`}
                        >
                          {c.productos_criticos}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-[#1C0D0F]">
                Predicción de Demanda a 90 Días · Sugerencia CENABAST
              </h2>
              <p className="text-xs text-slate-600">
                Proyección basada en cuotas activas GES/Crónicos + consumo histórico (+15% margen Ley 21.198)
              </p>
            </div>

            {prediccionesCenabast.length === 0 ? (
              <div className="space-y-2 text-xs">
                {filas.slice(0, 5).map((f) => (
                  <div
                    key={f.med.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <p className="font-extrabold text-slate-900">
                        {f.med.nombre_generico} {f.med.concentracion}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Cobertura estimada: {formatearCobertura(f.coberturaDias)}
                      </p>
                    </div>
                    <span className="rounded-lg bg-[#FCF0F1] px-2.5 py-1 font-mono font-black text-[#C4121A]">
                      Sugerido: +{Math.max(50, f.cantidadSugerida * 3)} u.
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2 text-xs max-h-72 overflow-y-auto pr-1">
                {prediccionesCenabast.slice(0, 6).map((p) => (
                  <div
                    key={p.medicamento_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <p className="font-extrabold text-slate-900">
                        {p.nombre_generico} {p.concentracion}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Stock útil: {p.inventario_actual.stock_util_total} u. · Demanda 90d:{" "}
                        {p.proyeccion_demanda_90_dias.demanda_total_proyectada_90_dias} u. ·{" "}
                        <strong>{p.indicadores_riesgo_y_abastecimiento.nivel_riesgo_quiebre}</strong>
                      </p>
                    </div>
                    <span className="shrink-0 rounded-lg bg-[#FCF0F1] px-2.5 py-1 font-mono font-black text-[#C4121A]">
                      +{p.indicadores_riesgo_y_abastecimiento.sugerencia_abastecimiento_cenabast_unidades} u.
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* ================= ÚLTIMAS ENTREGAS DE MEDICAMENTOS (HISTORIAL REAL) ================= */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-[#1C0D0F]">
                Últimas Entregas de Medicamentos
              </h2>
              <p className="text-xs text-slate-600">
                Registro reciente de dispensaciones con trazabilidad de paciente, fármaco y lote FEFO ({dispensaciones.length} en historial).
              </p>
            </div>
            {setVista && (
              <button
                type="button"
                onClick={() => setVista("registros")}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-extrabold text-slate-800 transition hover:bg-slate-100 cursor-pointer"
              >
                Ver Historial Completo →
              </button>
            )}
          </div>
          {dispensaciones.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">
              Aún no se registran entregas de medicamentos en el historial.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-black uppercase text-slate-500">
                    <th className="py-2 pr-3">Folio / Fecha</th>
                    <th className="py-2 px-3">Paciente</th>
                    <th className="py-2 px-3">Medicamentos Entregados</th>
                    <th className="py-2 pl-3 text-right">Total Unid.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dispensaciones.slice(0, 5).map((d) => {
                    const totU = d.items.reduce((acc, it) => acc + it.cantidad, 0);
                    return (
                      <tr key={d.folio} className="hover:bg-slate-50/70">
                        <td className="py-2 pr-3">
                          <span className="font-mono font-bold text-slate-900">{d.folio}</span>
                          <span className="block text-[11px] text-slate-500">{d.fechaHora}</span>
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-bold text-slate-800">{d.pacienteNombre}</span>
                          <span className="block font-mono text-[11px] text-slate-500">{d.pacienteRut}</span>
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          {d.items
                            .slice(0, 2)
                            .map((it) => `${it.nombre} (${it.cantidad} u. · ${it.lote})`)
                            .join(" · ")}
                          {d.items.length > 2 ? ` +${d.items.length - 2} más` : ""}
                        </td>
                        <td className="py-2 pl-3 text-right font-black text-slate-900">{totU} u.</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* ================= BARRA INFERIOR DE EXPORTACIÓN CON AIRE VISUAL (RF-16) ================= */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <div>
            <p className="text-sm font-bold text-[#1C0D0F]">
              Centro de Reportes Oficiales Exportables en PDF y Excel
            </p>
            <p className="text-xs text-slate-600">
              Seleccione el tipo de reporte sanitario para generarlo directamente desde el servidor o imprimir acta local.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={tipoReporteBackend}
              onChange={(e) => setTipoReporteBackend(e.target.value)}
              aria-label="Tipo de reporte oficial a exportar"
              className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-extrabold text-slate-800"
            >
              <option value="inventario_fefo">Inventario Bodega/Vitrina y Lotes FEFO</option>
              <option value="indicadores_categorias">Indicadores por Categoría y Producto</option>
              <option value="carros_clinicos">Carros Clínicos: Faltantes, Vencimientos y Consumo</option>
              <option value="dispensaciones">Historial de Entregas de Medicamentos</option>
              <option value="prediccion_cenabast">Proyección de Demanda a 90 días</option>
              <option value="programas_salud">Cuotas GES/AUGE y Pacientes Crónicos</option>
              <option value="movimientos_kardex">Kardex Histórico de Movimientos</option>
              <option value="libro_isp">Libro Digital de Controlados ISP</option>
            </select>

            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white shadow-sm transition hover:bg-[#9E0E15]"
              onClick={() =>
                descargarReporteOficialBackend("pdf", tipoReporteBackend)
                  .then(() =>
                    avisar(`✓ Reporte PDF oficial (${tipoReporteBackend}) descargado desde el servidor.`)
                  )
                  .catch(() => exportarReportePDF())
              }
            >
              <FileText size={16} aria-hidden />
              Exportar a PDF
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-xl border-2 border-[#C4121A] bg-white px-4 py-2.5 text-xs sm:text-sm font-extrabold text-[#C4121A] shadow-sm transition hover:bg-[#FDF2F2]"
              onClick={() =>
                descargarReporteOficialBackend("xlsx", tipoReporteBackend)
                  .then(() =>
                    avisar(`✓ Planilla Excel .xlsx oficial (${tipoReporteBackend}) descargada.`)
                  )
                  .catch(() => exportarReporteExcel())
              }
            >
              <FileSpreadsheet size={16} aria-hidden />
              Exportar a Excel (.xlsx)
            </button>
          </div>
        </div>
      </div>

      {/* ================= DOCUMENTO OFICIAL PARA EXPORTAR A PDF (@media print) ================= */}
      <div className="comprobante-oficial-print hidden print:block">
        <div className="border-b-2 border-black pb-3 mb-4 flex items-start justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider">
              {branding.nombreCentro} · {branding.servicioSalud}
            </p>
            <h1 className="text-lg font-black uppercase mt-0.5">
              Acta de Vigilancia de Stock, Cobertura y Caducidades FEFO — {cfgRecinto.label}
            </h1>
            <p className="text-xs font-semibold">
              {branding.sigla} · {branding.nombreCentro} · Período: {cfgPeriodo.label}
            </p>
          </div>
          <div className="text-right text-xs border border-black p-2">
            <p className="font-black">FOLIO AUDITORÍA: AUD-{fechaEmisionISO.replace(/-/g, "")}</p>
            <p>Emisión: {fechaHoraLegible}</p>
            <p>Total Ítems: {filas.length} medicamentos</p>
          </div>
        </div>

        {/* Resumen Ejecutivo de Indicadores */}
        <table className="w-full border-collapse text-xs mb-4">
          <thead>
            <tr>
              <th className="text-left font-bold">Quiebres (0 u.)</th>
              <th className="text-left font-bold">Stock Crítico (&lt; 5d cob.)</th>
              <th className="text-left font-bold">Alertas FEFO (&lt; 90d)</th>
              <th className="text-left font-bold">Dispensaciones ({cfgPeriodo.corto})</th>
              <th className="text-left font-bold">Carros Clínicos</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="font-bold">{itemsQuiebre.length} medicamentos agotados</td>
              <td className="font-bold">{itemsCriticos.length} bajo umbral mínimo</td>
              <td className="font-bold">{itemsPorVencer.length} próximos a caducar</td>
              <td className="font-bold">
                {resumenDisp.total} atenciones ({textoTendencia})
              </td>
              <td>{carrosDashboard.length} carros supervisados</td>
            </tr>
          </tbody>
        </table>

        {/* Nómina Completa del Arsenal Auditado */}
        <h2 className="text-xs font-black uppercase mb-1.5">
          Nómina de Arsenal Farmacéutico Auditado (Priorizada por Severidad Sanitaria y FEFO)
        </h2>
        <table className="w-full border-collapse text-[10px] mb-5">
          <thead>
            <tr>
              <th>#</th>
              <th>Estado</th>
              <th>Cód. CENABAST</th>
              <th>Medicamento y Control ISP/GES</th>
              <th>Total</th>
              <th>{cfgRecinto.colA}</th>
              <th>{cfgRecinto.colB}</th>
              <th>Cobertura</th>
              <th>Lote FEFO</th>
              <th>Caducidad</th>
              <th>Vigencia</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f, idx) => (
              <tr key={f.med.id}>
                <td className="text-center font-bold">{idx + 1}</td>
                <td className="font-bold">{ETIQUETA_ESTADO[f.estado]}</td>
                <td className="font-mono">{f.med.codigo_cenabast}</td>
                <td>
                  <strong>{f.med.nombre_generico}</strong> {f.med.concentracion}
                  {f.badges.length > 0 ? ` [${f.badges.join(", ")}]` : ""}
                </td>
                <td className="text-right font-black">{f.total} u.</td>
                <td className="text-right">{f.stockA}</td>
                <td className="text-right">{f.stockB}</td>
                <td className="text-right">{formatearCobertura(f.coberturaDias)}</td>
                <td className="font-mono">{f.loteFefo}</td>
                <td className="text-center font-bold">{f.fechaCaducidad}</td>
                <td className="text-right">{f.diasCaducidad}d</td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Firmas de Conformidad Normativa */}
        <div className="mt-8 grid grid-cols-2 gap-12 pt-5 text-center text-xs">
          <div className="border-t border-black pt-2">
            <p className="font-bold">Químico Farmacéutico (Q.F.) Director Técnico</p>
            <p className="text-[10px]">Visación Técnica de Stock, Controlados ISP y FEFO · D.S. 466 MINSAL</p>
          </div>
          <div className="border-t border-black pt-2">
            <p className="font-bold">Jefatura de Farmacia / Dirección CESFAM</p>
            <p className="text-[10px]">Recepción Conforme para Reposición CENABAST / Corte REM</p>
          </div>
        </div>
      </div>
    </>
  );
};
