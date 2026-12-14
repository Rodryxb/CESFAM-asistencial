import React, { useEffect, useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import {
  Building2,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Pill,
  Printer,
  Search,
  Truck,
  X,
} from "lucide-react";
import { HelpBanner, PageTitle } from "../components/ui";
import {
  consumirFiltroNavegacion,
  FiltroNavegacionGlobal,
  RegistroSolicitudStock,
  TipoOrigenSolicitudStock,
  useMedicamentos,
} from "../data/demo";
import {
  obtenerReposicionesCarrosAPI,
  obtenerSolicitudesBodegaUnidosisAPI,
} from "../services/cesfamApi";
import { descargarLibroXlsx } from "../utils/xlsxGenerator";

const ETIQUETA_PESTANA: Record<TipoOrigenSolicitudStock, string> = {
  BODEGA: "Bodega central",
  PARO: "Carro de paro",
  UNIDOSIS: "Carro Unidosis",
};

export const ReporteSolicitudStock: React.FC<{ avisar: (m: string) => void }> = ({ avisar }) => {
  const { solicitudesStock, branding } = useMedicamentos();

  const [pestanaActiva, setPestanaActiva] = useState<TipoOrigenSolicitudStock>("BODEGA");
  const [busqueda, setBusqueda] = useState<string>("");
  const [detalleModal, setDetalleModal] = useState<RegistroSolicitudStock | null>(null);
  const [reposicionesServidor, setReposicionesServidor] = useState<RegistroSolicitudStock[]>([]);

  useEffect(() => {
    const aplicarFiltroSolicitud = (q: string) => {
      setBusqueda(q);
      const qLow = q.toLowerCase();
      const coincidencia = solicitudesStock.find((s) => s.id.toLowerCase().includes(qLow));
      if (coincidencia) setPestanaActiva(coincidencia.origen);
    };

    const fInicial = consumirFiltroNavegacion("reportes_stock");
    if (fInicial?.query) aplicarFiltroSolicitud(fInicial.query);

    const onFiltro = (e: Event) => {
      const f = (e as CustomEvent<FiltroNavegacionGlobal>).detail;
      if (f?.vistaDestino === "reportes_stock" && f.query) {
        aplicarFiltroSolicitud(f.query);
        consumirFiltroNavegacion("reportes_stock");
      }
    };
    window.addEventListener("cesfam_filtro_navegacion", onFiltro);
    return () => window.removeEventListener("cesfam_filtro_navegacion", onFiltro);
  }, [solicitudesStock]);

  // Hidrata reposiciones y órdenes reales persistidas en PostgreSQL sin duplicar las registradas en sesión
  useEffect(() => {
    Promise.allSettled([
      obtenerReposicionesCarrosAPI(),
      obtenerSolicitudesBodegaUnidosisAPI(),
    ]).then(([resCarros, resBodUni]) => {
      const acumulados: RegistroSolicitudStock[] = [];

      if (resBodUni.status === "fulfilled" && Array.isArray(resBodUni.value)) {
        acumulados.push(...resBodUni.value);
      }

      if (resCarros.status === "fulfilled" && Array.isArray(resCarros.value)) {
        const mapeadas: RegistroSolicitudStock[] = resCarros.value.map((r) => {
          const esUnidosis =
            r.tipo_carro === "CARRO_UNIDOSIS" ||
            (r.carro_codigo || "").toUpperCase().startsWith("CU");
          const totalU = (r.detalles || []).reduce(
            (acc, d) => acc + (d.cantidad_repuesta > 0 ? d.cantidad_repuesta : d.cantidad_solicitada),
            0
          );
          return {
            id: r.codigo_solicitud,
            origen: esUnidosis ? "UNIDOSIS" : "PARO",
            fechaHora: (r.fecha_solicitud || "").replace("T", " ").slice(0, 16),
            solicitanteNombre: r.solicitado_por_nombre || "Usuario Farmacia Universitaria",
            solicitanteRut: r.solicitado_por_rut || "Auditado Servidor",
            unidadDestino: `${r.carro_nombre || r.carro_codigo}`,
            prioridadOEstado: r.estado,
            observacion: r.observaciones || r.motivo_consumo || "Registro sincronizado desde PostgreSQL (ALCOA+).",
            totalTipos: (r.detalles || []).length,
            totalUnidades: totalU,
            codigoVerificacion: r.nuevo_sello_seguridad || r.estado,
            items: (r.detalles || []).map((d) => ({
              nombre: d.medicamento_nombre,
              concentracion: d.medicamento_concentracion || "",
              cantidad: d.cantidad_repuesta > 0 ? d.cantidad_repuesta : d.cantidad_solicitada,
              lote: d.numero_lote_fefo || "FEFO",
              detalleExtra:
                d.diferencia_stock !== 0
                  ? `Dif: ${d.diferencia_stock} · ${r.carro_codigo}`
                  : r.carro_codigo,
            })),
          };
        });
        acumulados.push(...mapeadas);
      }

      setReposicionesServidor(acumulados);
    });
  }, []);

  const solicitudesConsolidadas = useMemo(() => {
    const idsLocales = new Set(solicitudesStock.map((s) => s.id));
    const adicionales = reposicionesServidor.filter((r) => !idsLocales.has(r.id));
    return [...solicitudesStock, ...adicionales];
  }, [solicitudesStock, reposicionesServidor]);

  const conteos = useMemo(
    () => ({
      BODEGA: solicitudesConsolidadas.filter((s) => s.origen === "BODEGA").length,
      PARO: solicitudesConsolidadas.filter((s) => s.origen === "PARO").length,
      UNIDOSIS: solicitudesConsolidadas.filter((s) => s.origen === "UNIDOSIS").length,
    }),
    [solicitudesConsolidadas]
  );

  const registrosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return solicitudesConsolidadas.filter((reg) => {
      if (reg.origen !== pestanaActiva) return false;
      if (!q) return true;
      return (
        reg.id.toLowerCase().includes(q) ||
        reg.solicitanteNombre.toLowerCase().includes(q) ||
        reg.solicitanteRut.toLowerCase().includes(q) ||
        reg.unidadDestino.toLowerCase().includes(q) ||
        reg.items.some(
          (it) =>
            it.nombre.toLowerCase().includes(q) ||
            it.lote.toLowerCase().includes(q) ||
            (it.detalleExtra || "").toLowerCase().includes(q)
        )
      );
    });
  }, [solicitudesConsolidadas, pestanaActiva, busqueda]);

  const exportarExcel = (registros: RegistroSolicitudStock[], sufijoNombre: string) => {
    if (registros.length === 0) {
      avisar("No hay registros disponibles para exportar a Excel.");
      return;
    }

    const filas: (string | number)[][] = registros.flatMap((reg) =>
      reg.items.map((it, idx) => [
        reg.id,
        ETIQUETA_PESTANA[reg.origen],
        reg.fechaHora,
        reg.solicitanteNombre,
        reg.solicitanteRut,
        reg.unidadDestino,
        reg.prioridadOEstado,
        reg.codigoVerificacion || "-",
        `${it.nombre} ${it.concentracion}`.trim(),
        it.cantidad,
        it.lote,
        it.detalleExtra || (idx === 0 ? reg.observacion : ""),
      ])
    );

    const nombreArchivo = `Reporte_Stock_${sufijoNombre.replace(/\s+/g, "_")}_${new Date()
      .toISOString()
      .slice(0, 10)}.xlsx`;

    descargarLibroXlsx(nombreArchivo, {
      titulo: `${branding.sigla} - Reporte y Solicitud de Stock (${sufijoNombre})`,
      subtitulo: `${branding.nombreCentro} · ${branding.servicioSalud} · Emitido el ${new Date().toLocaleString("es-CL")} · Filas: ${filas.length}`,
      nombreHoja: sufijoNombre.slice(0, 31),
      columnas: [
        "Folio",
        "Módulo",
        "Fecha y Hora",
        "Solicitante",
        "RUT",
        "Unidad / Destino",
        "Estado / Prioridad",
        "Verificación / Precinto",
        "Medicamento / Insumo",
        "Cantidad (u.)",
        "Lote FEFO",
        "Detalle / Ubicación",
      ],
      filas,
    });

    avisar(`✓ Libro Excel OpenXML (${nombreArchivo}) descargado correctamente.`);
  };

  const generarReportePDF = (registros: RegistroSolicitudStock[], tituloReporte: string) => {
    if (registros.length === 0) {
      avisar("No hay registros disponibles para generar el PDF.");
      return;
    }

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    let y = 18;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${branding.nombreCentro.toUpperCase()} - ${branding.servicioSalud.toUpperCase()}`, 15, y);

    y += 6;
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`${branding.sigla} - ${tituloReporte}`, 15, y);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Emision: ${new Date().toLocaleString("es-CL")}`, pageW - 15, y, { align: "right" });

    y += 4.5;
    doc.setDrawColor(196, 18, 26);
    doc.setLineWidth(0.7);
    doc.line(15, y, pageW - 15, y);
    y += 7;

    for (const reg of registros) {
      if (y > 240) {
        doc.addPage();
        y = 18;
      }

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(196, 18, 26);
      doc.setLineWidth(0.35);
      doc.roundedRect(15, y, pageW - 30, 20, 2, 2, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(196, 18, 26);
      doc.text(`${reg.id} (${ETIQUETA_PESTANA[reg.origen]})`, 19, y + 6);

      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(`${reg.totalUnidades} u. (${reg.totalTipos} items)`, pageW - 19, y + 6, { align: "right" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text(`Solicitante: ${reg.solicitanteNombre} | RUT: ${reg.solicitanteRut}`, 19, y + 11.5);
      doc.text(reg.fechaHora, pageW - 19, y + 11.5, { align: "right" });
      doc.text(
        `Destino: ${reg.unidadDestino} | Verificacion: ${reg.codigoVerificacion || reg.prioridadOEstado}`,
        19,
        y + 16.5
      );

      y += 23;

      // Cabecera tabla de items
      doc.setFillColor(241, 245, 249);
      doc.rect(15, y, pageW - 30, 6.5, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text("MEDICAMENTO / INSUMO", 18, y + 4.5);
      doc.text("UBICACION / CODIGO", 102, y + 4.5);
      doc.text("LOTE FEFO", 140, y + 4.5);
      doc.text("CANTIDAD", pageW - 18, y + 4.5, { align: "right" });
      y += 7;

      for (const it of reg.items) {
        if (y > 272) {
          doc.addPage();
          y = 18;
        }
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${it.nombre} ${it.concentracion}`.slice(0, 44), 18, y + 4);

        doc.setFont("helvetica", "normal");
        doc.setTextColor(71, 85, 105);
        doc.text((it.detalleExtra || "-").slice(0, 20), 102, y + 4);

        doc.setFont("courier", "normal");
        doc.setFontSize(8);
        doc.text(it.lote.slice(0, 22), 140, y + 4);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(196, 18, 26);
        doc.text(`${it.cantidad} u.`, pageW - 18, y + 4, { align: "right" });

        doc.setDrawColor(241, 245, 249);
        doc.line(15, y + 5.8, pageW - 15, y + 5.8);
        y += 6.2;
      }

      y += 6;
    }

    const nombreArchivo = `Reporte_Stock_${tituloReporte.replace(/[^a-zA-Z0-9_-]+/g, "_")}.pdf`;
    doc.save(nombreArchivo);
    avisar(`✓ Documento PDF (${nombreArchivo}) descargado correctamente.`);
  };

  return (
    <div className="mx-auto max-w-[1650px] w-full px-3 py-4 sm:px-6">
      <PageTitle
        icon={<FileSpreadsheet size={24} aria-hidden />}
        title="Reporte y solicitud de stock"
        subtitle="Consolidado oficial de solicitudes de Bodega Central, Carro de Paro y Carro Unidosis con exportación a PDF y Excel"
      />

      <HelpBanner
        titulo="¿Cómo consultar y exportar los reportes de solicitudes de stock?"
        pasos={[
          "Seleccione una de las 3 pestañas ('Bodega central', 'Carro de paro' o 'Carro Unidosis') para visualizar sus registros generados.",
          "Cada solicitud creada desde 'Solicitud de stock' se incorpora automáticamente a su lista correspondiente con trazabilidad FEFO.",
          "Utilice los botones 'Generar PDF' o 'Exportar Excel' para obtener el reporte consolidado o individual de cualquier solicitud.",
        ]}
      />

      {/* CUADRADO GRANDE PRINCIPAL CON PESTAÑAS, EXPORTACIÓN Y LISTADO */}
      <section
        aria-label="Listado general de reportes y solicitudes de stock"
        className="rounded-3xl border-2 border-[#C4121A] bg-white p-6 shadow-md ring-1 ring-[#C4121A]/20"
      >
        {/* Cabecera superior: 3 Pestañas + Botones PDF / Excel */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          {/* 3 Pestañas solicitadas */}
          <div className="flex flex-wrap items-center gap-2.5" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={pestanaActiva === "BODEGA"}
              onClick={() => setPestanaActiva("BODEGA")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition-all ${
                pestanaActiva === "BODEGA"
                  ? "bg-[#C4121A] text-white shadow-md"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Building2 size={18} aria-hidden />
              <span>Bodega central</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  pestanaActiva === "BODEGA" ? "bg-white/20 text-white" : "bg-white text-slate-700"
                }`}
              >
                {conteos.BODEGA}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={pestanaActiva === "PARO"}
              onClick={() => setPestanaActiva("PARO")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition-all ${
                pestanaActiva === "PARO"
                  ? "bg-[#C4121A] text-white shadow-md"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Truck size={18} aria-hidden />
              <span>Carro de paro</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  pestanaActiva === "PARO" ? "bg-white/20 text-white" : "bg-white text-slate-700"
                }`}
              >
                {conteos.PARO}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={pestanaActiva === "UNIDOSIS"}
              onClick={() => setPestanaActiva("UNIDOSIS")}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition-all ${
                pestanaActiva === "UNIDOSIS"
                  ? "bg-[#C4121A] text-white shadow-md"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <Pill size={18} aria-hidden />
              <span>Carro Unidosis</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
                  pestanaActiva === "UNIDOSIS" ? "bg-white/20 text-white" : "bg-white text-slate-700"
                }`}
              >
                {conteos.UNIDOSIS}
              </span>
            </button>
          </div>

          {/* Botones globales de exportación PDF y Excel */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                generarReportePDF(
                  registrosFiltrados,
                  `Solicitudes ${ETIQUETA_PESTANA[pestanaActiva]}`
                )
              }
              className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-[#9E0E15] transition"
            >
              <FileText size={17} aria-hidden />
              <span>Generar PDF</span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportarExcel(registrosFiltrados, ETIQUETA_PESTANA[pestanaActiva])
              }
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-black text-white shadow-sm hover:bg-emerald-800 transition"
            >
              <Download size={17} aria-hidden />
              <span>Exportar Excel</span>
            </button>
          </div>
        </div>

        {/* Subcabecera descriptiva + Buscador */}
        <div className="my-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-black text-slate-900">
              Listado de Solicitudes · {ETIQUETA_PESTANA[pestanaActiva]}
            </h3>
            <p className="text-sm font-medium text-slate-600">
              {pestanaActiva === "BODEGA" &&
                "Registros generados al confirmar el Resumen de Insumos de Bodega Central con validación RUT + MFA."}
              {pestanaActiva === "PARO" &&
                "Registros generados al ejecutar 'Generar solicitud de reposición' hacia el Carro de Paro con descuento de Bodega."}
              {pestanaActiva === "UNIDOSIS" &&
                "Registros generados al ejecutar 'Armar Dosis 24h y Descontar de Bodega' para los cajetines de pacientes."}
            </p>
          </div>

          <div className="relative w-full sm:w-80">
            <Search size={17} className="absolute left-3.5 top-3 text-slate-400" aria-hidden />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por folio, funcionario o insumo..."
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm font-semibold text-slate-900 focus:border-[#C4121A] focus:outline-none shadow-xs"
            />
          </div>
        </div>

        {/* Tabla / Listado Principal de Solicitudes */}
        {registrosFiltrados.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-12 text-center">
            <FileSpreadsheet size={40} className="mx-auto mb-3 text-slate-300" />
            <p className="text-base font-bold text-slate-700">
              No se encontraron solicitudes en {ETIQUETA_PESTANA[pestanaActiva]}.
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Genere una nueva solicitud desde el módulo "Solicitud de stock" para visualizarla aquí inmediatamente.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-800">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase font-black text-slate-600">
                  <tr>
                    <th className="px-4 py-3.5">Folio y Fecha</th>
                    <th className="px-4 py-3.5">Solicitante / RUT</th>
                    <th className="px-4 py-3.5">Destino / Ámbito</th>
                    <th className="px-4 py-3.5">Insumos y Lotes</th>
                    <th className="px-4 py-3.5 text-center">Total Stock</th>
                    <th className="px-4 py-3.5 text-right">Acciones / Exportar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {registrosFiltrados.map((reg) => (
                    <tr key={reg.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-4 align-top">
                        <span className="font-mono text-sm font-black text-[#C4121A]">
                          {reg.id}
                        </span>
                        <span className="block text-xs font-medium text-slate-500 mt-0.5">
                          {reg.fechaHora}
                        </span>
                        {reg.codigoVerificacion && (
                          <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            <CheckCircle2 size={12} /> {reg.codigoVerificacion}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-4 align-top">
                        <p className="font-bold text-slate-900">{reg.solicitanteNombre}</p>
                        <p className="font-mono text-xs font-semibold text-slate-500">
                          RUT: {reg.solicitanteRut}
                        </p>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <p className="font-semibold text-slate-800">{reg.unidadDestino}</p>
                        <span className="mt-1 inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-700">
                          {reg.prioridadOEstado}
                        </span>
                      </td>

                      <td className="px-4 py-4 align-top max-w-md">
                        <div className="flex flex-wrap gap-1.5">
                          {reg.items.slice(0, 3).map((it, idx) => (
                            <span
                              key={idx}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700"
                            >
                              {it.nombre} <strong className="text-[#C4121A]">({it.cantidad}u)</strong>
                            </span>
                          ))}
                          {reg.items.length > 3 && (
                            <span className="rounded-lg bg-red-50 px-2.5 py-1 text-xs font-black text-[#C4121A]">
                              +{reg.items.length - 3} más
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top text-center">
                        <span className="text-base font-black text-[#C4121A]">
                          {reg.totalUnidades} u.
                        </span>
                        <span className="block text-xs font-semibold text-slate-500">
                          {reg.totalTipos} tipo(s)
                        </span>
                      </td>

                      <td className="px-4 py-4 align-top text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetalleModal(reg)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                          >
                            <Eye size={14} /> Detalle
                          </button>
                          <button
                            type="button"
                            onClick={() => generarReportePDF([reg], `Solicitud ${reg.id}`)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-black text-[#C4121A] hover:bg-red-100"
                          >
                            <Printer size={14} /> PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => exportarExcel([reg], reg.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-black text-emerald-800 hover:bg-emerald-100"
                          >
                            <Download size={14} /> Excel
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* MODAL DETALLE DE SOLICITUD */}
      {detalleModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b-2 border-[#C4121A] pb-4">
              <div>
                <span className="text-xs font-black uppercase text-slate-500">
                  {ETIQUETA_PESTANA[detalleModal.origen]} · Comprobante de Solicitud
                </span>
                <h3 className="text-xl font-black text-slate-900 mt-0.5">
                  Folio {detalleModal.id}
                </h3>
                <p className="text-xs font-semibold text-slate-600 mt-0.5">
                  Fecha: {detalleModal.fechaHora} · Destino: {detalleModal.unidadDestino}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetalleModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Cerrar detalle"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div>
                <span className="text-xs font-bold uppercase text-slate-500">Solicitante:</span>
                <p className="font-bold text-slate-900">{detalleModal.solicitanteNombre}</p>
                <p className="font-mono text-xs text-slate-600">RUT: {detalleModal.solicitanteRut}</p>
              </div>
              <div>
                <span className="text-xs font-bold uppercase text-slate-500">Verificación / Estado:</span>
                <p className="font-bold text-emerald-800">
                  {detalleModal.codigoVerificacion || detalleModal.prioridadOEstado}
                </p>
                <p className="text-xs text-slate-600">{detalleModal.observacion}</p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-100 text-xs font-bold uppercase text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5">Insumo / Medicamento</th>
                    <th className="px-3.5 py-2.5">Ubicación / Código</th>
                    <th className="px-3.5 py-2.5">Lote</th>
                    <th className="px-3.5 py-2.5 text-right">Cantidad</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detalleModal.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3.5 py-2.5 font-bold text-slate-900">
                        {it.nombre} <span className="font-normal text-slate-600">{it.concentracion}</span>
                      </td>
                      <td className="px-3.5 py-2.5 text-xs text-slate-600">{it.detalleExtra || "-"}</td>
                      <td className="px-3.5 py-2.5 font-mono text-xs text-slate-700">{it.lote}</td>
                      <td className="px-3.5 py-2.5 text-right font-black text-[#C4121A]">{it.cantidad} u.</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setDetalleModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => exportarExcel([detalleModal], detalleModal.id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-black text-white hover:bg-emerald-800"
              >
                <Download size={16} /> Exportar Excel
              </button>
              <button
                type="button"
                onClick={() => generarReportePDF([detalleModal], `Solicitud ${detalleModal.id}`)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-4 py-2 text-sm font-black text-white hover:bg-[#9E0E15]"
              >
                <Printer size={16} /> Generar PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
