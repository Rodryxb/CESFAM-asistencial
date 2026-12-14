import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  PackageCheck,
  Pill,
  Printer,
  Search,
  ShoppingCart,
  UserCheck,
  X,
  XCircle,
} from "lucide-react";
import { HelpBanner, PageTitle } from "../components/ui";
import { enDias, RegistroDispensacion, useMedicamentos } from "../data/demo";
import {
  descargarReporteOficialBackend,
  obtenerMovimientosInventarioAPI,
} from "../services/cesfamApi";
import { MovimientoInventarioDTO } from "../types/cesfam";

export const Registros: React.FC<{ avisar: (m: string) => void }> = ({ avisar }) => {
  const { dispensaciones, pedidosCarro, libroControlados, branding } = useMedicamentos();

  const [vistaActiva, setVistaActiva] = useState<
    "recetas" | "carros" | "controlados" | "kardex"
  >("recetas");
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
  const [busquedaKardex, setBusquedaKardex] = useState("");
  const [filtroTipoKardex, setFiltroTipoKardex] = useState("TODOS");

  useEffect(() => {
    obtenerMovimientosInventarioAPI()
      .then((lista) => {
        if (Array.isArray(lista) && lista.length > 0) setMovimientosKardex(lista);
      })
      .catch(() => undefined);
  }, [dispensaciones.length]);

  const kardexFiltrado = useMemo(() => {
    const q = busquedaKardex.trim().toLowerCase();
    return movimientosKardex.filter((m) => {
      if (filtroTipoKardex !== "TODOS" && m.tipo_movimiento !== filtroTipoKardex) return false;
      if (!q) return true;
      return (
        m.medicamento_nombre.toLowerCase().includes(q) ||
        m.numero_lote.toLowerCase().includes(q) ||
        m.referencia_operacion.toLowerCase().includes(q) ||
        (m.usuario_responsable_nombre || "").toLowerCase().includes(q)
      );
    });
  }, [movimientosKardex, busquedaKardex, filtroTipoKardex]);

  // Filtros para Historial de Recetas
  const [busquedaRecetas, setBusquedaRecetas] = useState("");
  const [filtroPrograma, setFiltroPrograma] = useState("TODOS");
  const [fechaDesdeRecetas, setFechaDesdeRecetas] = useState("");
  const [fechaHastaRecetas, setFechaHastaRecetas] = useState("");
  const [comprobanteSeleccionado, setComprobanteSeleccionado] = useState<RegistroDispensacion | null>(null);

  // Filtro limpio para Libro Digital de Controlados (ISP)
  const [busquedaControlados, setBusquedaControlados] = useState("");

  // Filtros para Historial de Carros
  const [busquedaCarros, setBusquedaCarros] = useState("");
  const [filtroEstadoCarro, setFiltroEstadoCarro] = useState<"TODOS" | "Aceptado" | "Cancelado">("TODOS");
  const [filtroCarroId, setFiltroCarroId] = useState("TODOS");

  // Filtrado de Recetas Entregadas
  const recetasFiltradas = useMemo(() => {
    return dispensaciones.filter((r) => {
      const q = busquedaRecetas.trim().toLowerCase();
      const coincideTexto =
        !q ||
        r.folio.toLowerCase().includes(q) ||
        r.pacienteNombre.toLowerCase().includes(q) ||
        r.pacienteRut.toLowerCase().includes(q) ||
        r.recetaId.toLowerCase().includes(q) ||
        r.items.some((it) => it.nombre.toLowerCase().includes(q) || it.lote.toLowerCase().includes(q));

      const coincideProg =
        filtroPrograma === "TODOS" ||
        r.programa.toLowerCase().includes(filtroPrograma.toLowerCase());

      const fechaIso = (r.fechaHora || "").slice(0, 10);
      const coincideDesde = !fechaDesdeRecetas || (fechaIso >= fechaDesdeRecetas);
      const coincideHasta = !fechaHastaRecetas || (fechaIso <= fechaHastaRecetas);

      return coincideTexto && coincideProg && coincideDesde && coincideHasta;
    });
  }, [dispensaciones, busquedaRecetas, filtroPrograma, fechaDesdeRecetas, fechaHastaRecetas]);

  // Filtrado de Carros Clínicos
  const pedidosCarroFiltrados = useMemo(() => {
    return pedidosCarro.filter((p) => {
      const q = busquedaCarros.trim().toLowerCase();
      const coincideTexto =
        !q ||
        p.id.toLowerCase().includes(q) ||
        p.carroNombre.toLowerCase().includes(q) ||
        p.solicitadoPor.toLowerCase().includes(q) ||
        p.quienProvee.toLowerCase().includes(q) ||
        p.items.some((it) => it.nombre.toLowerCase().includes(q));

      const coincideEstado =
        filtroEstadoCarro === "TODOS" ? true : p.estado === filtroEstadoCarro;

      const coincideCarro =
        filtroCarroId === "TODOS" ? true : p.carroId === filtroCarroId;

      return coincideTexto && coincideEstado && coincideCarro;
    });
  }, [pedidosCarro, busquedaCarros, filtroEstadoCarro, filtroCarroId]);

  // Métricas de Recetas
  const totalRecetas = dispensaciones.length;
  const pacientesUnicos = new Set(dispensaciones.map((d) => d.pacienteRut)).size;
  const totalUnidadesDispensadas = dispensaciones.reduce(
    (sum, d) => sum + d.items.reduce((s, it) => s + it.cantidad, 0),
    0
  );

  // Métricas de Carros
  const carrosAprobados = pedidosCarro.filter((p) => p.estado === "Aceptado").length;
  const carrosRechazados = pedidosCarro.filter((p) => p.estado === "Cancelado").length;
  const carrosEnTransito = pedidosCarro.filter((p) => p.estado === "En camino").length;

  // Filtrado de Libro de Controlados ISP
  const controladosFiltrados = useMemo(() => {
    const q = busquedaControlados.trim().toLowerCase();
    if (!q) return libroControlados;
    return libroControlados.filter(
      (c) =>
        c.folioRecetaRetenida.toLowerCase().includes(q) ||
        c.medicamento.toLowerCase().includes(q) ||
        c.lote.toLowerCase().includes(q) ||
        c.paciente.toLowerCase().includes(q) ||
        c.pacienteRut.toLowerCase().includes(q) ||
        c.qfAutoriza.toLowerCase().includes(q)
    );
  }, [libroControlados, busquedaControlados]);

  const imprimirComprobante = () => {
    avisar("Imprimiendo comprobante oficial...");
    window.print();
  };

  return (
    <>
      <PageTitle
        icon={<ClipboardList size={26} />}
        title="Registros y Bitácora Oficial"
        subtitle="Registro auditable de recetas entregadas a pacientes y movimientos de carros clínicos (Aprobados y Rechazados)"
      />

      <HelpBanner
        titulo="¿Cómo consultar los registros del sistema? 2 vistas especializadas"
        pasos={[
          "En 'Historial de Recetas Entregadas' consulte cada despacho asistencial realizado a pacientes con su folio y médico prescriptor.",
          "En 'Historial de Entregas de Carros' revise todos los abastecimientos aprobados o rechazados/cancelados con trazabilidad de stock.",
          "Haga clic en 'Ver Comprobante' en cualquier receta para previsualizar o imprimir la constancia de entrega oficial.",
        ]}
      />

      {/* ================= PESTAÑAS PRINCIPALES DE SELECCIÓN ================= */}
      <div className="mb-6 flex flex-wrap items-center gap-3 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setVistaActiva("recetas")}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition ${
            vistaActiva === "recetas"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Pill size={18} aria-hidden />
          <span>Historial de Recetas Entregadas</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
              vistaActiva === "recetas" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            {totalRecetas}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setVistaActiva("carros")}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition ${
            vistaActiva === "carros"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <ShoppingCart size={18} aria-hidden />
          <span>Historial de Entregas de Carros</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
              vistaActiva === "carros" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            {pedidosCarro.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setVistaActiva("controlados")}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition ${
            vistaActiva === "controlados"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Lock size={18} aria-hidden />
          <span>Libro de Controlados (ISP)</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
              vistaActiva === "controlados" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            {libroControlados.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setVistaActiva("kardex")}
          className={`inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black transition ${
            vistaActiva === "kardex"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <ArrowRightLeft size={18} aria-hidden />
          <span>Kardex Movimientos Inventario (RF-17)</span>
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${
              vistaActiva === "kardex" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
            }`}
          >
            {movimientosKardex.length}
          </span>
        </button>
      </div>

      {/* ================= VISTA 1: HISTORIAL DE RECETAS ENTREGADAS ================= */}
      {vistaActiva === "recetas" && (
        <div className="space-y-6">
          {/* Tarjetas de Indicadores de Dispensación */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-extrabold uppercase">Recetas Entregadas</span>
                <FileCheck2 size={22} className="text-[#C4121A]" />
              </div>
              <p className="mt-2 text-3xl font-black text-[#1C0D0F]">{totalRecetas}</p>
              <p className="mt-0.5 text-xs text-slate-500">Comprobantes oficiales emitidos</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-extrabold uppercase">Pacientes Atendidos</span>
                <UserCheck size={22} className="text-[#B80F16]" />
              </div>
              <p className="mt-2 text-3xl font-black text-[#1C0D0F]">{pacientesUnicos}</p>
              <p className="mt-0.5 text-xs text-slate-500">Beneficiarios únicos con retiro conforme</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-extrabold uppercase">Unidades Físicas</span>
                <PackageCheck size={22} className="text-emerald-700" />
              </div>
              <p className="mt-2 text-3xl font-black text-[#1C0D0F]">
                {totalUnidadesDispensadas} u.
              </p>
              <p className="mt-0.5 text-xs text-slate-500">Descontadas de vitrina bajo FEFO</p>
            </div>
          </div>

          {/* Barra de Filtros y Búsqueda */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-1 items-stretch min-w-[260px] max-w-md">
              <input
                type="search"
                value={busquedaRecetas}
                onChange={(e) => setBusquedaRecetas(e.target.value)}
                placeholder="Buscar por RUT, paciente, folio o medicamento..."
                className="w-full rounded-l-xl border border-r-0 border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-800 focus:border-[#B80F16] focus:outline-none"
              />
              <span className="flex items-center justify-center rounded-r-xl bg-[#C4121A] px-3.5 text-white">
                <Search size={16} aria-hidden />
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-600">Desde:</span>
                <input
                  type="date"
                  value={fechaDesdeRecetas}
                  onChange={(e) => setFechaDesdeRecetas(e.target.value)}
                  aria-label="Filtrar entregas desde fecha"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-600">Hasta:</span>
                <input
                  type="date"
                  value={fechaHastaRecetas}
                  onChange={(e) => setFechaHastaRecetas(e.target.value)}
                  aria-label="Filtrar entregas hasta fecha"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-800"
                />
              </div>
              <Filter size={15} className="text-slate-500" aria-hidden />
              <span className="text-xs font-bold text-slate-600">Programa:</span>
              <select
                value={filtroPrograma}
                onChange={(e) => setFiltroPrograma(e.target.value)}
                aria-label="Filtrar por programa de salud"
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-[#1C0D0F]"
              >
                <option value="TODOS">Todos los Programas</option>
                <option value="Crónicos">Crónicos (Diabetes + HTA)</option>
                <option value="GES">Programas GES / AUGE</option>
                <option value="Cardiovascular">Cardiovascular FOFAR</option>
                <option value="Morbilidad">Morbilidad General</option>
              </select>
            </div>
          </div>

          {/* Tabla Oficial de Recetas Entregadas */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#FBEBEB] text-xs font-extrabold uppercase tracking-wider text-[#1C0D0F]">
                  <th className="px-4 py-3.5">Folio & Fecha</th>
                  <th className="px-4 py-3.5">Paciente Beneficiario</th>
                  <th className="px-4 py-3.5">Programa</th>
                  <th className="px-4 py-3.5">Fármacos Entregados (Lote FEFO & Cantidad)</th>
                  <th className="px-4 py-3.5">Médico Prescriptor</th>
                  <th className="px-4 py-3.5 text-center">Comprobante</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {recetasFiltradas.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                      No se encontraron entregas que coincidan con los criterios de búsqueda.
                    </td>
                  </tr>
                ) : (
                  recetasFiltradas.map((r) => (
                    <tr key={r.folio} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5">
                        <span className="font-mono text-sm font-black text-[#1C0D0F]">
                          {r.folio}
                        </span>
                        <span className="block text-xs font-medium text-slate-500">
                          {r.fechaHora}
                        </span>
                        <span className="text-[11px] text-slate-400">Receta: {r.recetaId}</span>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-bold text-[#1C0D0F]">{r.pacienteNombre}</p>
                        <p className="text-xs text-slate-600">
                          RUT: <strong>{r.pacienteRut}</strong> · {r.pacienteEdad} años
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-700">
                            {r.pacienteTramo}
                          </span>
                          {r.quienRetira === "TERCERO_AUTORIZADO" ? (
                            <span
                              className="inline-block rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-900 border border-indigo-200"
                              title={`Retira: ${r.terceroNombre} (${r.terceroRut}) - Vínculo: ${r.terceroParentesco} - Doc: ${r.terceroDocumento}`}
                            >
                              👤 Tercero: {r.terceroNombre} ({r.terceroParentesco})
                            </span>
                          ) : (
                            <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              Retira Titular
                            </span>
                          )}
                          {(r.autorizacionExcepcionalQF || r.estadoCuota === "SOBREDISPENSACION_AUTORIZADA_QF") && (
                            <span className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 border border-amber-300">
                              Visación QF
                            </span>
                          )}
                          {r.folioRetencionISP && (
                            <span
                              className="inline-block rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-extrabold text-purple-900 border border-purple-300"
                              title={`Receta Retenida ISP · Folio: ${r.folioRetencionISP}${r.validadoPorQF ? ` · Validado por: ${r.validadoPorQF}` : ""}`}
                            >
                              Control ISP ({r.folioRetencionISP})
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="inline-block rounded-full bg-[#FDE8E8] px-2.5 py-0.5 text-xs font-extrabold text-[#B80F16]">
                          {r.programa}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <ul className="space-y-1 text-xs">
                          {r.items.map((it, idx) => (
                            <li key={idx} className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-[#1C0D0F]">
                                {it.nombre} {it.concentracion}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                                {it.lote}
                              </span>
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-black text-emerald-900">
                                <Lock size={10} aria-hidden /> {it.cantidad} u.
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="text-xs font-bold text-slate-800">{r.medico}</p>
                        <p className="text-[11px] text-slate-500">
                          Dispensado por: {r.dispensadoPor}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => setComprobanteSeleccionado(r)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#C4121A] bg-[#FDF2F2] px-3 py-1.5 text-xs font-bold text-[#C4121A] transition hover:bg-[#C4121A] hover:text-white"
                          title="Ver documento oficial de entrega"
                        >
                          <Eye size={14} aria-hidden />
                          Ver Comprobante
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= VISTA 2: HISTORIAL DE CARROS (APROBADOS Y RECHAZADOS) ================= */}
      {vistaActiva === "carros" && (
        <div className="space-y-6">
          {/* Tarjetas de Indicadores de Carros */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-emerald-200 bg-[#EBFBEE] p-4 shadow-sm text-emerald-950">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase">Pedidos Aprobados</span>
                <CheckCircle2 size={24} className="text-emerald-700" />
              </div>
              <p className="mt-2 text-3xl font-black">{carrosAprobados}</p>
              <p className="mt-0.5 text-xs opacity-85">Stock recibido y sumado al carro clínico</p>
            </div>

            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 shadow-sm text-red-950">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase">Pedidos Rechazados / Anulados</span>
                <XCircle size={24} className="text-red-700" />
              </div>
              <p className="mt-2 text-3xl font-black">{carrosRechazados}</p>
              <p className="mt-0.5 text-xs opacity-85">Solicitudes canceladas sin alterar stock</p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm text-amber-950">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase">En Tránsito (Pendientes)</span>
                <CalendarClock size={24} className="text-amber-700" />
              </div>
              <p className="mt-2 text-3xl font-black">{carrosEnTransito}</p>
              <p className="mt-0.5 text-xs opacity-85">En camino a la espera de recepción física</p>
            </div>
          </div>

          {/* Barra de Filtros y Búsqueda */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-1 items-stretch min-w-[260px] max-w-md">
              <input
                type="search"
                value={busquedaCarros}
                onChange={(e) => setBusquedaCarros(e.target.value)}
                placeholder="Buscar por ID de pedido, carro, insumo o proveedor..."
                className="w-full rounded-l-xl border border-r-0 border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-800 focus:border-[#B80F16] focus:outline-none"
              />
              <span className="flex items-center justify-center rounded-r-xl bg-[#C4121A] px-3.5 text-white">
                <Search size={16} aria-hidden />
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Filtro por Estado */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-600">Estado:</span>
                <select
                  value={filtroEstadoCarro}
                  onChange={(e) =>
                    setFiltroEstadoCarro(e.target.value as "TODOS" | "Aceptado" | "Cancelado")
                  }
                  aria-label="Filtrar por estado del pedido"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-[#1C0D0F]"
                >
                  <option value="TODOS">Todos los Estados ({pedidosCarro.length})</option>
                  <option value="Aceptado">Solo Aprobados ({carrosAprobados})</option>
                  <option value="Cancelado">Solo Rechazados / Cancelados ({carrosRechazados})</option>
                </select>
              </div>

              {/* Filtro por Carro */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-600">Carro:</span>
                <select
                  value={filtroCarroId}
                  onChange={(e) => setFiltroCarroId(e.target.value)}
                  aria-label="Filtrar por carro clínico"
                  className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-[#1C0D0F]"
                >
                  <option value="TODOS">Todos los Carros</option>
                  <option value="CP-01">Carro de Paro (CP-01)</option>
                  <option value="CU-01">Carro de Unidosis (CU-01)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Tabla de Movimientos de Carros Aprobados y Rechazados */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#FBEBEB] text-xs font-extrabold uppercase tracking-wider text-[#1C0D0F]">
                  <th className="px-4 py-3.5">Folio & Fecha Solicitud</th>
                  <th className="px-4 py-3.5">Carro Destino</th>
                  <th className="px-4 py-3.5">Trazabilidad (Solicita / Provee)</th>
                  <th className="px-4 py-3.5">Insumos y Cantidades</th>
                  <th className="px-4 py-3.5">Estado Auditado</th>
                  <th className="px-4 py-3.5">Recepción / Cierre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {pedidosCarroFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                      No se registraron movimientos con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  pedidosCarroFiltrados.map((ped) => {
                    const totalUnidades = ped.items.reduce((s, it) => s + it.cantidad, 0);
                    const esAprobado = ped.estado === "Aceptado";
                    const esRechazado = ped.estado === "Cancelado";

                    return (
                      <tr
                        key={ped.id}
                        className={`transition ${
                          esAprobado
                            ? "bg-emerald-50/30 hover:bg-emerald-50/60"
                            : esRechazado
                            ? "bg-red-50/30 hover:bg-red-50/60"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <span className="font-mono text-sm font-black text-[#1C0D0F]">
                            {ped.id}
                          </span>
                          <span className="block text-xs font-medium text-slate-500">
                            {ped.fechaHora}
                          </span>
                        </td>

                        <td className="px-4 py-3.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FDE8E8] px-2 py-0.5 text-xs font-black text-[#B80F16]">
                            <ShoppingCart size={13} aria-hidden />
                            {ped.carroNombre}
                          </span>
                          <p className="mt-1 text-[11px] text-slate-500 italic">{ped.motivo}</p>
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="font-bold text-[#1C0D0F]">
                            Solicita: <span className="font-normal">{ped.solicitadoPor}</span>
                          </p>
                          <p className="text-xs text-slate-600">
                            <strong>Provee:</strong> {ped.quienProvee}
                          </p>
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="font-extrabold text-[#B80F16]">
                            Total: +{totalUnidades} unidades
                          </p>
                          <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs text-slate-700">
                            {ped.items.map((it, idx) => (
                              <li key={idx}>
                                <strong>{it.nombre}</strong> {it.concentracion} —{" "}
                                <span className="font-mono text-[11px] text-slate-500">
                                  {it.lote}
                                </span>{" "}
                                (<strong>+{it.cantidad} u.</strong>)
                              </li>
                            ))}
                          </ul>
                        </td>

                        <td className="px-4 py-3.5">
                          {esAprobado ? (
                            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-100 px-3 py-1 text-xs font-black text-emerald-950 shadow-sm">
                              <CheckCircle2 size={14} className="text-emerald-700" aria-hidden />
                              APROBADO
                            </span>
                          ) : esRechazado ? (
                            <span className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-100 px-3 py-1 text-xs font-black text-red-950 shadow-sm">
                              <XCircle size={14} className="text-red-700" aria-hidden />
                              RECHAZADO / CANCELADO
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-xl bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-900">
                              En Tránsito
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5">
                          {esAprobado ? (
                            <div className="text-xs">
                              <p className="font-bold text-emerald-900">✔ Stock sumado al carro</p>
                              <p className="text-[11px] text-slate-500">
                                Recepción: {ped.fechaRecepcion || ped.fechaHora}
                              </p>
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-bold">
                                <Lock size={10} /> Registro inmutable
                              </span>
                            </div>
                          ) : esRechazado ? (
                            <div className="text-xs">
                              <p className="font-bold text-red-900">✖ Sin impacto en stock</p>
                              <p className="text-[11px] text-slate-500">Solicitud descartada</p>
                              <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-bold">
                                <Lock size={10} /> Registro cerrado
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-amber-800 font-semibold">
                              Esperando recepción física
                            </span>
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
      )}

      {/* ================= VISTA 3: LIBRO DIGITAL DE CONTROLADOS / RECETAS RETENIDAS (ISP) ================= */}
      {vistaActiva === "controlados" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div>
              <h2 className="text-base font-black text-[#1C0D0F]">
                Libro Digital de Controlados y Recetas Retenidas (ISP)
              </h2>
              <p className="text-xs text-slate-600">
                Registro normativo despejado de psicotrópicos y estupefacientes autorizados por Químico Farmacéutico
              </p>
            </div>

            <div className="flex flex-1 items-stretch min-w-[260px] max-w-md">
              <input
                type="search"
                value={busquedaControlados}
                onChange={(e) => setBusquedaControlados(e.target.value)}
                placeholder="Buscar por folio retenido, fármaco, lote, paciente o Q.F..."
                className="w-full rounded-l-xl border border-r-0 border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-800 focus:border-[#C4121A] focus:outline-none"
              />
              <span className="flex items-center justify-center rounded-r-xl bg-[#C4121A] px-3.5 text-white">
                <Search size={16} aria-hidden />
              </span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#FAF1F2] text-xs font-extrabold uppercase tracking-wide text-[#1C0D0F]">
                  <th className="px-4 py-3.5">Fecha</th>
                  <th className="px-4 py-3.5">Folio Receta Retenida</th>
                  <th className="px-4 py-3.5">Medicamento Controlado</th>
                  <th className="px-4 py-3.5">Lote</th>
                  <th className="px-4 py-3.5">Paciente (RUT)</th>
                  <th className="px-4 py-3.5">Químico Farmacéutico que autorizó</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {controladosFiltrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      No se encontraron asientos en el Libro de Controlados para esta búsqueda.
                    </td>
                  </tr>
                ) : (
                  controladosFiltrados.map((item, idx) => (
                    <tr key={`${item.folioRecetaRetenida}-${idx}`} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-slate-700 whitespace-nowrap">
                        {item.fecha}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5C2C6] bg-[#FDF2F2] px-2.5 py-1 font-mono text-xs font-black text-[#9E0E15]">
                          {item.folioRecetaRetenida}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-extrabold text-[#1C0D0F]">{item.medicamento}</p>
                        <p className="text-xs text-slate-500">
                          {item.tipo} · {item.cantidad} u. entregadas
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs font-bold text-slate-800 whitespace-nowrap">
                        {item.lote}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-bold text-slate-900">{item.paciente}</p>
                        <p className="font-mono text-xs text-slate-600">RUT: {item.pacienteRut}</p>
                      </td>
                      <td className="px-4 py-3.5 font-semibold text-slate-800">
                        {item.qfAutoriza}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= VISTA 4: KARDEX HISTÓRICO DE MOVIMIENTOS DE INVENTARIO (RF-17) ================= */}
      {vistaActiva === "kardex" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-1 flex-wrap items-center gap-2.5">
              <input
                type="search"
                value={busquedaKardex}
                onChange={(e) => setBusquedaKardex(e.target.value)}
                placeholder="Buscar por medicamento, lote, referencia o funcionario..."
                className="min-w-[240px] flex-1 max-w-md rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-800 focus:border-[#C4121A] focus:outline-none"
              />
              <select
                value={filtroTipoKardex}
                onChange={(e) => setFiltroTipoKardex(e.target.value)}
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-extrabold text-slate-800"
              >
                <option value="TODOS">Todos los tipos de movimiento</option>
                <option value="INGRESO_CENABAST">Recepciones CENABAST</option>
                <option value="TRASPASO_BODEGA_VITRINA">Traspasos Bodega → Vitrina</option>
                <option value="DISPENSACION_PACIENTE">Dispensaciones a Paciente</option>
                <option value="REPOSICION_CARRO">Reposiciones de Carros</option>
                <option value="BAJA_O_DEVOLUCION">Bajas Sanitarias / Devoluciones</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  descargarReporteOficialBackend("pdf", "movimientos_kardex")
                    .then(() => avisar("✓ Kardex PDF oficial descargado."))
                    .catch((e) => avisar(e.message))
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-3.5 py-2 text-xs font-black text-white hover:bg-[#9E0E15]"
              >
                <FileText size={14} />
                <span>PDF Kardex</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  descargarReporteOficialBackend("xlsx", "movimientos_kardex")
                    .then(() => avisar("✓ Kardex Excel (.xlsx) descargado."))
                    .catch((e) => avisar(e.message))
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-800"
              >
                <FileSpreadsheet size={14} />
                <span>Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-[#FAF1F2] text-xs font-extrabold uppercase text-[#1C0D0F]">
                  <th className="px-4 py-3">Fecha y Hora</th>
                  <th className="px-4 py-3">Tipo Movimiento</th>
                  <th className="px-4 py-3">Medicamento / Lote</th>
                  <th className="px-4 py-3 text-center">Unidades</th>
                  <th className="px-4 py-3">Origen → Destino</th>
                  <th className="px-4 py-3 text-center">Saldos Resultantes</th>
                  <th className="px-4 py-3">Funcionario / Ref.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {kardexFiltrado.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-slate-700 whitespace-nowrap">
                      {String(m.fecha_movimiento).slice(0, 16).replace("T", " ")}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-800">
                        {m.tipo_movimiento}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">
                        {m.medicamento_nombre} {m.medicamento_concentracion || ""}
                      </p>
                      <p className="font-mono text-xs text-slate-500">Lote: {m.numero_lote}</p>
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-[#C4121A]">
                      {m.cantidad} u.
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                      {m.ubicacion_origen} → {m.ubicacion_destino}
                    </td>
                    <td className="px-4 py-3 text-center text-xs font-mono">
                      Bod: <strong>{m.stock_bodega_resultante}</strong> | Vit:{" "}
                      <strong>{m.stock_vitrina_resultante}</strong>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-bold text-slate-800">
                        {m.usuario_responsable_nombre || `Funcionario #${m.usuario_responsable}`}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{m.referencia_operacion}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= MODAL DE PREVISUALIZACIÓN DE COMPROBANTE OFICIAL ================= */}
      {comprobanteSeleccionado && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="relative max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            {/* Botón Cerrar */}
            <button
              type="button"
              onClick={() => setComprobanteSeleccionado(null)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="Cerrar comprobante"
            >
              <X size={20} />
            </button>

            {/* Documento Formal de Comprobante */}
            <div className="comprobante-oficial-print rounded-xl border border-slate-300 bg-white p-6 text-slate-900">
              <div className="border-b-2 border-slate-900 pb-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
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

                  <div className="rounded border border-slate-800 bg-slate-50 p-2 text-right text-xs">
                    <p className="text-[10px] font-bold uppercase text-slate-600">Folio Dispensación</p>
                    <p className="font-mono text-sm font-black text-slate-900">
                      N° {comprobanteSeleccionado.folio}
                    </p>
                    <p className="text-[10px] text-slate-500">{comprobanteSeleccionado.fechaHora} hrs</p>
                  </div>
                </div>

                <div className="mt-2.5 rounded border border-slate-300 bg-slate-100 py-1 text-center">
                  <p className="text-xs font-black uppercase tracking-wider text-slate-900">
                    Comprobante de Dispensación y Entrega Gratuita de Medicamentos (APS / MINSAL)
                  </p>
                </div>
              </div>

              {/* Datos del Paciente y Retiro */}
              <div className="my-3 grid grid-cols-2 gap-3 rounded border border-slate-300 bg-slate-50/70 p-2.5 text-xs">
                <div className="space-y-0.5">
                  <p>
                    <strong className="text-slate-900">Paciente Titular:</strong> {comprobanteSeleccionado.pacienteNombre}
                  </p>
                  <p>
                    <strong className="text-slate-900">RUT:</strong> {comprobanteSeleccionado.pacienteRut} &nbsp;|&nbsp;{" "}
                    <strong className="text-slate-900">Edad:</strong> {comprobanteSeleccionado.pacienteEdad} años
                  </p>
                  <p>
                    <strong className="text-slate-900">Tramo FONASA:</strong> {comprobanteSeleccionado.pacienteTramo}
                  </p>
                  <p>
                    <strong className="text-slate-900">Programa:</strong> {comprobanteSeleccionado.programa}
                  </p>
                  {comprobanteSeleccionado.quienRetira === "TERCERO_AUTORIZADO" && (
                    <div className="mt-1.5 rounded bg-indigo-50 p-2 border border-indigo-200 text-indigo-950">
                      <p className="font-bold">Retiro por Tercero Autorizado (Ley N° 20.584):</p>
                      <p>Nombre: {comprobanteSeleccionado.terceroNombre} · RUT: {comprobanteSeleccionado.terceroRut}</p>
                      <p>Vínculo: {comprobanteSeleccionado.terceroParentesco} · Doc: {comprobanteSeleccionado.terceroDocumento}</p>
                    </div>
                  )}
                </div>

                <div className="space-y-0.5">
                  <p>
                    <strong className="text-slate-900">Receta Folio:</strong> {comprobanteSeleccionado.recetaId}
                  </p>
                  <p>
                    <strong className="text-slate-900">Médico:</strong> {comprobanteSeleccionado.medico}
                  </p>
                  <p>
                    <strong className="text-slate-900">Dispensado por:</strong> {comprobanteSeleccionado.dispensadoPor}
                  </p>
                  {(comprobanteSeleccionado.autorizacionExcepcionalQF || comprobanteSeleccionado.estadoCuota === "SOBREDISPENSACION_AUTORIZADA_QF") && (
                    <p className="text-amber-900 font-bold bg-amber-50 p-1 rounded border border-amber-200">
                      Visación Excepcional Q.F. aprobada para sobredispensación / retiro anticipado.
                    </p>
                  )}
                  {comprobanteSeleccionado.folioRetencionISP && (
                    <p className="text-purple-950 font-bold bg-purple-50 p-1 rounded border border-purple-200">
                      Control ISP / Receta Retenida: Folio {comprobanteSeleccionado.folioRetencionISP}
                      {comprobanteSeleccionado.validadoPorQF ? ` · Visado por ${comprobanteSeleccionado.validadoPorQF}` : ""}
                    </p>
                  )}
                  {comprobanteSeleccionado.observaciones && (
                    <p>
                      <strong className="text-slate-900">Obs:</strong> {comprobanteSeleccionado.observaciones}
                    </p>
                  )}
                </div>
              </div>

              {/* Tabla de Fármacos */}
              <table className="my-3 w-full border-collapse border border-slate-400 text-xs">
                <thead>
                  <tr className="border-b border-slate-400 bg-slate-200 text-slate-900 font-bold">
                    <th className="border-r border-slate-400 p-1.5 text-center w-8">N°</th>
                    <th className="border-r border-slate-400 p-1.5 text-left">Fármaco y Concentración</th>
                    <th className="border-r border-slate-400 p-1.5 text-left">Presentación</th>
                    <th className="border-r border-slate-400 p-1.5 text-center">Lote FEFO</th>
                    <th className="border-r border-slate-400 p-1.5 text-center">Cantidad</th>
                    <th className="p-1.5 text-left">Posología</th>
                  </tr>
                </thead>
                <tbody>
                  {comprobanteSeleccionado.items.map((it, idx) => (
                    <tr key={idx} className="border-b border-slate-300">
                      <td className="border-r border-slate-300 p-1.5 text-center font-bold">{idx + 1}</td>
                      <td className="border-r border-slate-300 p-1.5 font-bold text-slate-900">
                        {it.nombre} {it.concentracion}
                      </td>
                      <td className="border-r border-slate-300 p-1.5">{it.forma}</td>
                      <td className="border-r border-slate-300 p-1.5 text-center font-mono">{it.lote}</td>
                      <td className="border-r border-slate-300 p-1.5 text-center font-black">{it.cantidad} u.</td>
                      <td className="p-1.5 italic text-slate-700">{it.indicacion}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Firmas de Conformidad */}
              <div className="mt-8 grid grid-cols-2 gap-8 text-center text-xs">
                <div className="border-t border-slate-800 pt-1">
                  <p className="font-bold">Firma y Timbre Farmacia</p>
                  <p className="text-[10px] text-slate-600">Dispensado Conforme APS / MINSAL</p>
                </div>
                <div className="border-t border-slate-800 pt-1">
                  {comprobanteSeleccionado.quienRetira === "TERCERO_AUTORIZADO" ? (
                    <>
                      <p className="font-bold">Firma Tercero Autorizado</p>
                      <p className="text-[10px] text-slate-600">
                        {comprobanteSeleccionado.terceroNombre} (RUT: {comprobanteSeleccionado.terceroRut})
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-bold">Firma Paciente Titular</p>
                      <p className="text-[10px] text-slate-600">
                        {comprobanteSeleccionado.pacienteNombre} (RUT: {comprobanteSeleccionado.pacienteRut})
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Botones de Acción del Modal */}
            <div className="mt-5 flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setComprobanteSeleccionado(null)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={imprimirComprobante}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-5 py-2 text-xs font-black text-white hover:bg-[#9E0E15]"
              >
                <Printer size={15} aria-hidden />
                Imprimir Comprobante Oficial
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
