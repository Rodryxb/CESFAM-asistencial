import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Boxes,
  CheckCircle2,
  Edit3,
  Eye,
  History,
  Layers,
  PackagePlus,
  Pill,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import {
  actualizarMedicamentoCRUD,
  consumirFiltroNavegacion,
  crearMedicamentoCRUD,
  eliminarMedicamentoCRUD,
  enDias,
  FiltroNavegacionGlobal,
  NuevoMedicamentoInput,
  recepcionarNuevoLoteCRUD,
  registrarBajaODevolucionLote,
  sincronizarEstadoConBackend,
  stockBodegaHabilMed,
  stockBodegaMed,
  stockTotalMed,
  stockVitrinaMed,
  useMedicamentos,
} from "../data/demo";
import {
  getLoggedUser,
  obtenerCategoriasAPI,
  obtenerMovimientosInventarioAPI,
  traspasarBodegaVitrinaAPI,
} from "../services/cesfamApi";
import {
  CategoriaMedicamentoDTO,
  CodigoRolRBAC,
  LoteFarmaceutico,
  MedicamentoArsenal,
  MovimientoInventarioDTO,
  TipoControlISP,
} from "../types/cesfam";
import { registrarEventoAuditoriaLocal } from "../utils/auditoriaLocal";

interface Props {
  rol: CodigoRolRBAC;
  avisar: (m: string) => void;
}

function formatearFecha(fechaStr?: string): string {
  if (!fechaStr) return "—";
  const partes = fechaStr.slice(0, 10).split("-");
  if (partes.length === 3) return `${partes[2]}/${partes[1]}/${partes[0]}`;
  return fechaStr;
}

function estadoStockMed(m: MedicamentoArsenal): {
  etiqueta: "ÓPTIMO" | "BAJO MÍNIMO" | "QUIEBRE";
  clase: string;
} {
  const total = stockTotalMed(m);
  if (total <= 0) {
    return { etiqueta: "QUIEBRE", clase: "bg-red-600 text-white" };
  }
  if (total <= m.stock_critico_alerta) {
    return { etiqueta: "BAJO MÍNIMO", clase: "bg-amber-500 text-slate-950" };
  }
  return { etiqueta: "ÓPTIMO", clase: "bg-emerald-600 text-white" };
}

function etiquetaControlISP(tipo: TipoControlISP, esControlado: boolean): string | null {
  if (!esControlado || tipo === "NO_CONTROLADO") return null;
  if (tipo === "ESTUPEFACIENTE") return "D.S. 404 · ESTUPEFACIENTE";
  if (tipo === "PSICOTROPICO") return "D.S. 405 · PSICOTRÓPICO";
  return "CONTROLADO ISP";
}

function semaforoLote(l: LoteFarmaceutico): { texto: string; clase: string } {
  if (l.estado_lote && l.estado_lote !== "DISPONIBLE") {
    return { texto: l.estado_lote, clase: "bg-slate-200 text-slate-700" };
  }
  if (l.dias_para_vencer <= 0) {
    return { texto: "VENCIDO", clase: "bg-red-600 text-white" };
  }
  if (l.dias_para_vencer <= 30) {
    return { texto: "CRÍTICO", clase: "bg-red-100 text-red-800" };
  }
  if (l.dias_para_vencer <= 90) {
    return { texto: "ALERTA", clase: "bg-amber-100 text-amber-900" };
  }
  return { texto: "NORMAL", clase: "bg-emerald-100 text-emerald-800" };
}

export const InventarioGeneral: React.FC<Props> = ({ rol, avisar }) => {
  const { meds } = useMedicamentos();
  const [movimientosApi, setMovimientosApi] = useState<MovimientoInventarioDTO[]>([]);
  const usuarioLogueado = getLoggedUser();
  const puedeEditar = rol === "ADMIN" || rol === "QF" || rol === "TECNICO";
  const puedeEliminar = rol === "ADMIN" || rol === "QF";

  // Filtros vista principal
  const [busqueda, setBusqueda] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState<string>("TODAS");
  const [soloQuiebre, setSoloQuiebre] = useState(false);
  const [soloControlados, setSoloControlados] = useState(false);
  const [categoriasApi, setCategoriasApi] = useState<CategoriaMedicamentoDTO[]>([]);

  // Vista de Ficha / Lotes del medicamento seleccionado
  const [medDetalleId, setMedDetalleId] = useState<number | null>(null);

  // Modal Crear / Editar Medicamento
  const [modalMedAbierto, setModalMedAbierto] = useState(false);
  const [medEditando, setMedEditando] = useState<MedicamentoArsenal | null>(null);
  const [fCodigo, setFCodigo] = useState("");
  const [fNombre, setFNombre] = useState("");
  const [fConcentracion, setFConcentracion] = useState("");
  const [fForma, setFForma] = useState("Comprimido");
  const [fCategoria, setFCategoria] = useState("Arsenal Salón Universitario");
  const [fStockMin, setFStockMin] = useState(50);
  const [fTipoControl, setFTipoControl] = useState<TipoControlISP>("NO_CONTROLADO");
  const [fEsencialParo, setFEsencialParo] = useState(false);
  const [fCadenaFrio, setFCadenaFrio] = useState(false);
  const [fDescripcion, setFDescripcion] = useState("");
  const [fStockBodInicial, setFStockBodInicial] = useState(200);
  const [fStockVitInicial, setFStockVitInicial] = useState(50);
  const [fDiasVencerInicial, setFDiasVencerInicial] = useState(365);
  const [errorMedForm, setErrorMedForm] = useState<string | null>(null);

  // Modal Ingresar Lote FEFO
  const [modalLoteAbierto, setModalLoteAbierto] = useState(false);
  const [nlMedId, setNlMedId] = useState<number>(0);
  const [nlNumero, setNlNumero] = useState("");
  const [nlGuia, setNlGuia] = useState("");
  const [nlFechaFab, setNlFechaFab] = useState(() => enDias(-60));
  const [nlFechaVec, setNlFechaVec] = useState(() => enDias(365));
  const [nlStockBod, setNlStockBod] = useState(100);
  const [nlStockVit, setNlStockVit] = useState(20);

  // Modal Traspaso Bodega -> Vitrina
  const [modalTraspasoAbierto, setModalTraspasoAbierto] = useState(false);
  const [traspasoCant, setTraspasoCant] = useState(20);
  const [traspasoRef, setTraspasoRef] = useState("REPOSICION-VITRINA");
  const [traspasando, setTraspasando] = useState(false);

  // Modal Baja / Devolución de Lote
  const [loteBaja, setLoteBaja] = useState<LoteFarmaceutico | null>(null);
  const [tipoBaja, setTipoBaja] = useState<"BAJA_VENCIMIENTO" | "DEVOLUCION_PROVEEDOR">(
    "BAJA_VENCIMIENTO"
  );
  const [motivoBaja, setMotivoBaja] = useState("");

  // Modal Confirmar Eliminación de Medicamento
  const [medEliminar, setMedEliminar] = useState<MedicamentoArsenal | null>(null);

  useEffect(() => {
    obtenerCategoriasAPI()
      .then((lista) => {
        if (Array.isArray(lista) && lista.length > 0) setCategoriasApi(lista);
      })
      .catch(() => undefined);

    obtenerMovimientosInventarioAPI()
      .then((lista) => {
        if (Array.isArray(lista)) setMovimientosApi(lista);
      })
      .catch(() => undefined);

    const fInicial = consumirFiltroNavegacion("inventario");
    if (fInicial?.query) setBusqueda(fInicial.query);

    const onFiltro = (e: Event) => {
      const f = (e as CustomEvent<FiltroNavegacionGlobal>).detail;
      if (f?.vistaDestino === "inventario" && f.query) {
        setBusqueda(f.query);
        consumirFiltroNavegacion("inventario");
      }
    };
    window.addEventListener("cesfam_filtro_navegacion", onFiltro);
    return () => window.removeEventListener("cesfam_filtro_navegacion", onFiltro);
  }, []);

  const medDetalle = useMemo(
    () => (medDetalleId !== null ? meds.find((m) => m.id === medDetalleId) ?? null : null),
    [meds, medDetalleId]
  );

  const categoriasUnicas = useMemo(() => {
    const set = new Set<string>(meds.map((m) => m.categoria_nombre).filter(Boolean));
    categoriasApi.forEach((c) => set.add(c.nombre));
    return ["TODAS", ...Array.from(set).sort((a, b) => a.localeCompare(b, "es"))];
  }, [meds, categoriasApi]);

  const kpis = useMemo(() => {
    let optimos = 0;
    let bajoMinimoOQuiebre = 0;
    let lotesPorVencer90 = 0;
    for (const m of meds) {
      const tot = stockTotalMed(m);
      if (tot <= m.stock_critico_alerta) bajoMinimoOQuiebre++;
      else optimos++;
      for (const l of m.lotes) {
        if (
          (!l.estado_lote || l.estado_lote === "DISPONIBLE") &&
          l.stock_total > 0 &&
          l.dias_para_vencer > 0 &&
          l.dias_para_vencer <= 90
        ) {
          lotesPorVencer90++;
        }
      }
    }
    return {
      total: meds.length,
      optimos,
      bajoMinimoOQuiebre,
      lotesPorVencer90,
    };
  }, [meds]);

  const medsFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return meds
      .filter((m) => {
        if (filtroCategoria !== "TODAS" && m.categoria_nombre !== filtroCategoria) return false;
        if (soloQuiebre && stockTotalMed(m) > m.stock_critico_alerta) return false;
        if (soloControlados && !m.es_controlado) return false;
        if (!q) return true;
        return (
          m.nombre_generico.toLowerCase().includes(q) ||
          m.concentracion.toLowerCase().includes(q) ||
          m.codigo_cenabast.toLowerCase().includes(q) ||
          m.forma_farmaceutica.toLowerCase().includes(q) ||
          m.categoria_nombre.toLowerCase().includes(q) ||
          m.lotes.some((l) => l.numero_lote.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.nombre_generico.localeCompare(b.nombre_generico, "es"));
  }, [meds, busqueda, filtroCategoria, soloQuiebre, soloControlados]);

  // Lotes ordenados FEFO para el medicamento en detalle
  const lotesOrdenadosFEFO = useMemo(() => {
    if (!medDetalle) return [];
    return [...medDetalle.lotes].sort((a, b) => a.dias_para_vencer - b.dias_para_vencer);
  }, [medDetalle]);

  const primerLoteHabilId = useMemo(() => {
    const habil = lotesOrdenadosFEFO.find(
      (l) =>
        (!l.estado_lote || l.estado_lote === "DISPONIBLE") &&
        l.dias_para_vencer > 0 &&
        l.stock_total > 0
    );
    return habil?.id ?? null;
  }, [lotesOrdenadosFEFO]);

  // Kardex filtrado para el medicamento en detalle
  const kardexMedicamento = useMemo(() => {
    if (!medDetalle) return [];
    return movimientosApi
      .filter(
        (k) =>
          k.medicamento === medDetalle.id ||
          k.medicamento_nombre.toLowerCase() === medDetalle.nombre_generico.toLowerCase()
      )
      .slice(0, 20);
  }, [medDetalle, movimientosApi]);

  // Handlers
  const abrirModalCrearMed = () => {
    setMedEditando(null);
    setFCodigo(`FARMA-${String(meds.length + 1).padStart(3, "0")}`);
    setFNombre("");
    setFConcentracion("");
    setFForma("Comprimido");
    setFCategoria(categoriasUnicas.find((c) => c !== "TODAS") || "Arsenal Salón Universitario");
    setFStockMin(50);
    setFTipoControl("NO_CONTROLADO");
    setFEsencialParo(false);
    setFCadenaFrio(false);
    setFDescripcion("");
    setFStockBodInicial(200);
    setFStockVitInicial(50);
    setFDiasVencerInicial(365);
    setErrorMedForm(null);
    setModalMedAbierto(true);
  };

  const abrirModalEditarMed = (m: MedicamentoArsenal) => {
    setMedEditando(m);
    setFCodigo(m.codigo_cenabast);
    setFNombre(m.nombre_generico);
    setFConcentracion(m.concentracion);
    setFForma(m.forma_farmaceutica);
    setFCategoria(m.categoria_nombre);
    setFStockMin(m.stock_critico_alerta);
    setFTipoControl(m.es_controlado ? m.tipo_controlado : "NO_CONTROLADO");
    setFEsencialParo(m.esencial_carro_paro);
    setFCadenaFrio(m.requiere_cadena_frio);
    setFDescripcion(m.descripcion || "");
    const loteRef = m.lotes[0];
    setFStockBodInicial(loteRef ? loteRef.stock_bodega : stockBodegaMed(m));
    setFStockVitInicial(loteRef ? loteRef.stock_vitrina : stockVitrinaMed(m));
    setFDiasVencerInicial(loteRef && loteRef.dias_para_vencer > 0 ? loteRef.dias_para_vencer : 365);
    setErrorMedForm(null);
    setModalMedAbierto(true);
  };

  const guardarMedicamento = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMedForm(null);
    if (!fNombre.trim() || !fConcentracion.trim()) {
      setErrorMedForm("Complete el nombre genérico (DCI) y la concentración.");
      return;
    }

    const esControlado = fTipoControl !== "NO_CONTROLADO";
    const payload: NuevoMedicamentoInput = {
      nombre_generico: fNombre.trim(),
      concentracion: fConcentracion.trim(),
      forma_farmaceutica: fForma.trim() || "Comprimido",
      categoria_nombre: fCategoria.trim() || "Arsenal Salón Universitario",
      codigo_cenabast: fCodigo.trim() || `FARMA-${Date.now().toString().slice(-4)}`,
      descripcion:
        fDescripcion.trim() || "Medicamento del inventario del salón de práctica universitario.",
      stock_bodega: Math.max(0, Number(fStockBodInicial)),
      stock_vitrina: Math.max(0, Number(fStockVitInicial)),
      dias_para_vencer: Math.max(1, Number(fDiasVencerInicial)),
      stock_critico_alerta: Math.max(1, Number(fStockMin)),
      es_controlado: esControlado,
      tipo_controlado: fTipoControl,
      esencial_carro_paro: fEsencialParo,
      requiere_cadena_frio: fCadenaFrio,
    };

    if (medEditando) {
      actualizarMedicamentoCRUD(medEditando.id, payload);
      registrarEventoAuditoriaLocal({
        operacion: "Actualización en Arsenal Farmacológico",
        registroAfectado: `${payload.nombre_generico} ${payload.concentracion} (${payload.codigo_cenabast})`,
        entidad: "Medicamento",
        rolOverride: rol,
        detalle: {
          codigo: payload.codigo_cenabast,
          categoria: payload.categoria_nombre,
          stock_minimo: payload.stock_critico_alerta,
          control_isp: payload.tipo_controlado,
        },
      });
      avisar(`Medicamento "${payload.nombre_generico}" actualizado correctamente.`);
    } else {
      crearMedicamentoCRUD(payload);
      registrarEventoAuditoriaLocal({
        operacion: "Ingreso de Medicamento al Arsenal Farmacológico",
        registroAfectado: `${payload.nombre_generico} ${payload.concentracion} (${payload.codigo_cenabast})`,
        entidad: "Medicamento",
        rolOverride: rol,
        detalle: {
          codigo: payload.codigo_cenabast,
          categoria: payload.categoria_nombre,
          stock_inicial: payload.stock_bodega + payload.stock_vitrina,
          control_isp: payload.tipo_controlado,
        },
      });
      avisar(`Medicamento "${payload.nombre_generico}" incorporado al arsenal.`);
    }

    setModalMedAbierto(false);
    setMedEditando(null);
  };

  const abrirModalIngresarLote = (medIdPre?: number) => {
    setNlMedId(medIdPre ?? medDetalle?.id ?? meds[0]?.id ?? 0);
    setNlNumero(`LOT-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`);
    setNlGuia(`GD-CEN-${String(Math.floor(1000 + Math.random() * 9000))}`);
    setNlFechaFab(enDias(-60));
    setNlFechaVec(enDias(365));
    setNlStockBod(100);
    setNlStockVit(20);
    setModalLoteAbierto(true);
  };

  const confirmarIngresarLote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlMedId || !nlNumero.trim()) {
      avisar("Seleccione un medicamento e ingrese el número de lote.");
      return;
    }
    const lote = recepcionarNuevoLoteCRUD({
      medicamentoId: nlMedId,
      numeroLote: nlNumero.trim().toUpperCase(),
      fechaFabricacion: nlFechaFab,
      fechaVencimiento: nlFechaVec,
      stockBodega: Math.max(0, Number(nlStockBod)),
      stockVitrina: Math.max(0, Number(nlStockVit)),
      guiaDespacho: nlGuia.trim() || "INGRESO-MANUAL",
    });
    if (lote) {
      const medObj = meds.find((m) => m.id === nlMedId);
      registrarEventoAuditoriaLocal({
        operacion: "Ingreso de Lote FEFO al Arsenal",
        registroAfectado: `Lote ${lote.numero_lote} · ${medObj?.nombre_generico || "Medicamento"} (+${lote.stock_total} u.)`,
        entidad: "Lote",
        rolOverride: rol,
        detalle: {
          numero_lote: lote.numero_lote,
          vencimiento: lote.fecha_vencimiento,
          bodega: lote.stock_bodega,
          vitrina: lote.stock_vitrina,
        },
      });
      avisar(`Lote ${lote.numero_lote} ingresado (+${lote.stock_total} unidades).`);
      setModalLoteAbierto(false);
    }
  };

  const confirmarTraspaso = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!medDetalle) return;
    const dispBodega = stockBodegaHabilMed(medDetalle);
    const cant = Math.min(dispBodega, Math.max(1, Number(traspasoCant)));
    if (dispBodega <= 0) {
      avisar("No hay stock hábil en Bodega para traspasar a Vitrina.");
      return;
    }
    setTraspasando(true);
    try {
      await traspasarBodegaVitrinaAPI(medDetalle.id, cant, traspasoRef.trim() || "TRASPASO-FEFO");
      await sincronizarEstadoConBackend();
      registrarEventoAuditoriaLocal({
        operacion: "Traspaso de Stock Bodega a Vitrina (FEFO)",
        registroAfectado: `${medDetalle.nombre_generico} ${medDetalle.concentracion} (${cant} u.)`,
        entidad: "MovimientoInventario",
        rolOverride: rol,
        detalle: {
          medicamento: medDetalle.nombre_generico,
          cantidad: cant,
          referencia: traspasoRef.trim() || "TRASPASO-FEFO",
        },
      });
      avisar(`Se traspasaron ${cant} unidades de Bodega a Vitrina (FEFO).`);
      setModalTraspasoAbierto(false);
    } catch (err) {
      avisar(err instanceof Error ? err.message : "No fue posible ejecutar el traspaso.");
    } finally {
      setTraspasando(false);
    }
  };

  const confirmarBajaLote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medDetalle || !loteBaja) return;
    const resp =
      usuarioLogueado?.nombre_completo?.trim() || usuarioLogueado?.username || "Q.F. Responsable";
    const ok = registrarBajaODevolucionLote({
      medicamentoId: medDetalle.id,
      loteId: loteBaja.id,
      tipoAccion: tipoBaja,
      responsable: resp,
      observacion: motivoBaja.trim() || "Gestión sanitaria de lote FEFO",
    });
    if (ok) {
      registrarEventoAuditoriaLocal({
        operacion:
          tipoBaja === "BAJA_VENCIMIENTO"
            ? "Baja / Cuarentena de Lote"
            : "Devolución de Lote a Proveedor",
        registroAfectado: `Lote ${loteBaja.numero_lote} · ${medDetalle.nombre_generico}`,
        entidad: "Lote",
        rolOverride: rol,
        detalle: {
          numero_lote: loteBaja.numero_lote,
          motivo: motivoBaja.trim(),
        },
      });
      avisar(`Lote ${loteBaja.numero_lote} actualizado correctamente.`);
      setLoteBaja(null);
      setMotivoBaja("");
    }
  };

  const confirmarEliminarMed = () => {
    if (!medEliminar) return;
    eliminarMedicamentoCRUD(medEliminar.id);
    registrarEventoAuditoriaLocal({
      operacion: "Eliminación de Medicamento del Arsenal",
      registroAfectado: `${medEliminar.nombre_generico} (${medEliminar.codigo_cenabast})`,
      entidad: "Medicamento",
      rolOverride: rol,
    });
    avisar(`Medicamento "${medEliminar.nombre_generico}" eliminado del arsenal.`);
    if (medDetalleId === medEliminar.id) setMedDetalleId(null);
    setMedEliminar(null);
  };

  // =========================================================================
  // VISTA DE DETALLE: FICHA DEL MEDICAMENTO, LOTES FEFO Y KARDEX
  // =========================================================================
  if (medDetalle) {
    const est = estadoStockMed(medDetalle);
    const vit = stockVitrinaMed(medDetalle);
    const bod = stockBodegaMed(medDetalle);
    const tot = vit + bod;
    const ctrlLabel = etiquetaControlISP(medDetalle.tipo_controlado, medDetalle.es_controlado);

    return (
      <div className="space-y-5 pb-10">
        {/* Botón volver + Encabezado */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setMedDetalleId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#B71C1C]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver al Arsenal Farmacológico
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <Pill className="h-6 w-6 text-[#B71C1C]" aria-hidden />
              <h1 className="text-xl font-black text-slate-900 sm:text-2xl">
                {medDetalle.nombre_generico} {medDetalle.concentracion}
              </h1>
              <span className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-xs font-bold text-[#B71C1C]">
                {medDetalle.codigo_cenabast}
              </span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-black ${est.clase}`}>
                STOCK {est.etiqueta}
              </span>
              {ctrlLabel && (
                <span className="rounded bg-[#B71C1C] px-2 py-0.5 text-[10px] font-black text-white">
                  {ctrlLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Ficha técnica, control de lotes FEFO, traspasos Bodega → Vitrina y kardex de movimientos
            </p>
          </div>

          {puedeEditar && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => abrirModalEditarMed(medDetalle)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Editar Ficha
              </button>
              <button
                type="button"
                onClick={() => abrirModalIngresarLote(medDetalle.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100/70"
              >
                <PackagePlus className="h-3.5 w-3.5" />
                Ingresar Lote Manual
              </button>
              <button
                type="button"
                onClick={() => {
                  setTraspasoCant(Math.min(20, Math.max(1, stockBodegaHabilMed(medDetalle))));
                  setModalTraspasoAbierto(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B71C1C] px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#991515]"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Traspasar Bodega → Vitrina
              </button>
            </div>
          )}
        </div>

        {/* Grilla Ficha + Lotes + Kardex */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Izquierda: Especificaciones */}
          <div className="lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-[11px] font-black uppercase tracking-wider text-[#B71C1C]">
                Especificaciones del Fármaco
              </div>

              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Código Interno:</dt>
                  <dd className="font-mono font-bold text-[#B71C1C]">{medDetalle.codigo_cenabast}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Nombre Genérico (DCI):</dt>
                  <dd className="text-right font-semibold text-slate-900">
                    {medDetalle.nombre_generico}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Concentración:</dt>
                  <dd className="font-semibold text-slate-800">{medDetalle.concentracion}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Forma Farmacéutica:</dt>
                  <dd className="font-semibold text-slate-800">{medDetalle.forma_farmaceutica}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500">Categoría:</dt>
                  <dd>
                    <span className="rounded-md bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-white">
                      {medDetalle.categoria_nombre}
                    </span>
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Control ISP:</dt>
                  <dd className="font-semibold text-slate-800">
                    {ctrlLabel || "Receta Simple / Crónica"}
                  </dd>
                </div>
              </dl>

              <div className="my-4 border-t border-slate-100" />

              <div className="flex items-baseline justify-between">
                <span className="text-sm font-bold text-slate-700">Stock Total Vigente:</span>
                <span
                  className={`text-3xl font-black ${
                    tot <= 0
                      ? "text-red-600"
                      : tot <= medDetalle.stock_critico_alerta
                      ? "text-amber-600"
                      : "text-emerald-600"
                  }`}
                >
                  {tot}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="pr-3">
                  <div className="text-slate-500">Vitrina</div>
                  <div className="mt-0.5 text-sm font-black text-slate-900">{vit} unid.</div>
                </div>
                <div className="pl-3">
                  <div className="text-slate-500">Bodega</div>
                  <div className="mt-0.5 text-sm font-black text-slate-900">{bod} unid.</div>
                </div>
              </div>

              <div className="mt-3 flex justify-between text-xs text-slate-500">
                <span>Umbral Mínimo (Alerta Quiebre):</span>
                <span className="font-bold text-slate-800">
                  {medDetalle.stock_critico_alerta} unid.
                </span>
              </div>

              {puedeEliminar && (
                <button
                  type="button"
                  onClick={() => setMedEliminar(medDetalle)}
                  className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50/50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100/70"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Eliminar del Arsenal
                </button>
              )}
            </div>
          </div>

          {/* Derecha: Lotes FEFO + Kardex */}
          <div className="space-y-5 lg:col-span-8">
            {/* Lotes Registrados */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Layers className="h-4 w-4 text-[#B71C1C]" />
                  Lotes Registrados (Ordenados por Vencimiento Más Próximo)
                </div>
                <span className="text-xs text-slate-500">
                  {lotesOrdenadosFEFO.length}{" "}
                  {lotesOrdenadosFEFO.length === 1 ? "lote" : "lotes"}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-[11px] font-bold uppercase text-slate-500">
                      <th className="px-4 py-3">N° Lote</th>
                      <th className="px-4 py-3">Stock (Vit / Bod)</th>
                      <th className="px-4 py-3">Vencimiento</th>
                      <th className="px-4 py-3">Días</th>
                      <th className="px-4 py-3">Semáforo</th>
                      <th className="px-4 py-3">Prioridad FEFO</th>
                      {puedeEditar && <th className="px-4 py-3 text-right">Acción</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lotesOrdenadosFEFO.length === 0 ? (
                      <tr>
                        <td colSpan={puedeEditar ? 7 : 6} className="px-4 py-8 text-center text-slate-400">
                          No hay lotes registrados para este medicamento.
                        </td>
                      </tr>
                    ) : (
                      lotesOrdenadosFEFO.map((l) => {
                        const esPrimero = l.id === primerLoteHabilId;
                        const sem = semaforoLote(l);
                        return (
                          <tr
                            key={l.id}
                            className={esPrimero ? "bg-emerald-50/60" : "hover:bg-slate-50"}
                          >
                            <td className="px-4 py-3 font-mono font-bold text-[#B71C1C]">
                              {l.numero_lote}
                            </td>
                            <td className="px-4 py-3">
                              <span className="font-bold text-slate-900">{l.stock_total}</span>
                              <span className="ml-1.5 text-slate-500">
                                (Vit: {l.stock_vitrina} · Bod: {l.stock_bodega})
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-700">
                              {formatearFecha(l.fecha_vencimiento)}
                            </td>
                            <td className="px-4 py-3 font-semibold text-slate-800">
                              {l.dias_para_vencer <= 0 ? "Vencido" : `${l.dias_para_vencer}d`}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`rounded px-2 py-0.5 text-[10px] font-black ${sem.clase}`}>
                                {sem.texto}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              {esPrimero ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-black text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" />
                                  1° FEFO
                                </span>
                              ) : (
                                <span className="text-slate-400">En cola</span>
                              )}
                            </td>
                            {puedeEditar && (
                              <td className="px-4 py-3 text-right">
                                {(!l.estado_lote || l.estado_lote === "DISPONIBLE") && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLoteBaja(l);
                                      setTipoBaja(
                                        l.dias_para_vencer <= 0
                                          ? "BAJA_VENCIMIENTO"
                                          : "DEVOLUCION_PROVEEDOR"
                                      );
                                      setMotivoBaja("");
                                    }}
                                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:border-red-200 hover:text-red-700"
                                  >
                                    Baja / Dev.
                                  </button>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Kardex de Movimientos */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-5 py-3.5">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <History className="h-4 w-4 text-[#B71C1C]" />
                  Kardex de Movimientos del Medicamento
                </div>
                <span className="text-xs text-slate-500">
                  {kardexMedicamento.length} movimientos recientes
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-[11px] font-bold uppercase text-slate-500">
                      <th className="px-4 py-3">Fecha</th>
                      <th className="px-4 py-3">Tipo Movimiento</th>
                      <th className="px-4 py-3">Lote</th>
                      <th className="px-4 py-3">Cantidad</th>
                      <th className="px-4 py-3">Detalle / Motivo</th>
                      <th className="px-4 py-3">Operador</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {kardexMedicamento.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          Aún no hay movimientos registrados en el Kardex para este fármaco.
                        </td>
                      </tr>
                    ) : (
                      kardexMedicamento.map((k) => (
                        <tr key={k.id} className="hover:bg-slate-50">
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-600">
                            {new Date(k.fecha_movimiento).toLocaleString("es-CL")}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-black ${
                                k.tipo_movimiento.includes("INGRESO")
                                  ? "bg-emerald-100 text-emerald-800"
                                  : k.tipo_movimiento.includes("DISPENSACION") ||
                                    k.tipo_movimiento.includes("BAJA")
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-blue-100 text-blue-800"
                              }`}
                            >
                              {k.tipo_movimiento.replace(/_/g, " ")}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold text-[#B71C1C]">
                            {k.numero_lote}
                          </td>
                          <td className="px-4 py-3 font-bold text-slate-900">{k.cantidad} u.</td>
                          <td className="px-4 py-3 text-slate-600">
                            {k.ubicacion_origen} → {k.ubicacion_destino}
                            {k.referencia_operacion ? ` · ${k.referencia_operacion}` : ""}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-700">
                            {k.usuario_responsable_nombre || "Funcionario CESFAM"}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Modales compartidos */}
        {renderModales()}
      </div>
    );
  }

  function renderModales() {
    return (
      <>
        {/* Modal Crear / Editar Medicamento */}
        {modalMedAbierto && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
            onClick={() => setModalMedAbierto(false)}
          >
            <div
              className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
                <div className="flex items-center gap-2.5">
                  <Edit3 className="h-5 w-5 text-red-400" />
                  <h2 className="text-base font-bold">
                    {medEditando
                      ? "Editar Medicamento o Insumo del Arsenal"
                      : "Nuevo Medicamento o Insumo del Arsenal"}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMedAbierto(false)}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={guardarMedicamento} className="space-y-4 p-5 text-sm">
                {errorMedForm && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                    {errorMedForm}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Código Interno
                    </label>
                    <input
                      type="text"
                      value={fCodigo}
                      onChange={(e) => setFCodigo(e.target.value)}
                      placeholder="Ej: FARMA-001"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Nombre Genérico (DCI) *
                    </label>
                    <input
                      type="text"
                      value={fNombre}
                      onChange={(e) => setFNombre(e.target.value)}
                      placeholder="Ej: Adrenalina (Epinefrina)"
                      required
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Concentración *
                    </label>
                    <input
                      type="text"
                      value={fConcentracion}
                      onChange={(e) => setFConcentracion(e.target.value)}
                      placeholder="Ej: 500 mg o 1 mg/mL"
                      required
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Forma Farmacéutica *
                    </label>
                    <input
                      type="text"
                      value={fForma}
                      onChange={(e) => setFForma(e.target.value)}
                      placeholder="Ej: Comprimido, Ampolla 1 mL"
                      required
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Categoría *
                    </label>
                    <input
                      type="text"
                      list="lista-categorias-arsenal"
                      value={fCategoria}
                      onChange={(e) => setFCategoria(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                    />
                    <datalist id="lista-categorias-arsenal">
                      {categoriasUnicas
                        .filter((c) => c !== "TODAS")
                        .map((c) => (
                          <option key={c} value={c} />
                        ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Stock Mínimo (Alerta) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={fStockMin}
                      onChange={(e) => setFStockMin(Number(e.target.value))}
                      required
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Control Normativo (D.S. 404 / 405)
                    </label>
                    <select
                      value={fTipoControl}
                      onChange={(e) => setFTipoControl(e.target.value as TipoControlISP)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                    >
                      <option value="NO_CONTROLADO">
                        No controlado (Receta Simple / Crónica)
                      </option>
                      <option value="PSICOTROPICO">
                        D.S. 405 — Psicotrópico (Receta Retenida)
                      </option>
                      <option value="ESTUPEFACIENTE">
                        D.S. 404 — Estupefaciente (Receta Cheque)
                      </option>
                    </select>
                  </div>
                </div>

                {!medEditando && (
                  <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        Stock Inicial Bodega
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={fStockBodInicial}
                        onChange={(e) => setFStockBodInicial(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        Stock Inicial Vitrina
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={fStockVitInicial}
                        onChange={(e) => setFStockVitInicial(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-600">
                        Vigencia Lote Inicial (días)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={fDiasVencerInicial}
                        onChange={(e) => setFDiasVencerInicial(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={fEsencialParo}
                      onChange={(e) => setFEsencialParo(e.target.checked)}
                      className="rounded border-slate-300 text-[#B71C1C]"
                    />
                    Esencial en Carro de Paro
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={fCadenaFrio}
                      onChange={(e) => setFCadenaFrio(e.target.checked)}
                      className="rounded border-slate-300 text-[#B71C1C]"
                    />
                    Requiere Cadena de Frío (2°C – 8°C)
                  </label>
                </div>

                <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setModalMedAbierto(false)}
                    className="rounded-xl bg-slate-600 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#B71C1C] px-4 py-2 text-xs font-bold text-white hover:bg-[#991515]"
                  >
                    <Save className="h-4 w-4" />
                    Guardar Cambios
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Ingresar Lote FEFO */}
        {modalLoteAbierto && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
            onClick={() => setModalLoteAbierto(false)}
          >
            <div
              className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
                <div className="flex items-center gap-2">
                  <PackagePlus className="h-5 w-5 text-blue-400" />
                  <h2 className="text-base font-bold">Ingresar Lote FEFO</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalLoteAbierto(false)}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={confirmarIngresarLote} className="space-y-4 p-5 text-sm">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Medicamento del Arsenal *
                  </label>
                  <select
                    value={nlMedId}
                    onChange={(e) => setNlMedId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#B71C1C] focus:outline-none"
                  >
                    {meds.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nombre_generico} {m.concentracion} ({m.codigo_cenabast})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">N° Lote *</label>
                    <input
                      type="text"
                      value={nlNumero}
                      onChange={(e) => setNlNumero(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm uppercase focus:border-[#B71C1C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Guía de Despacho
                    </label>
                    <input
                      type="text"
                      value={nlGuia}
                      onChange={(e) => setNlGuia(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-[#B71C1C] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Fecha Fabricación
                    </label>
                    <input
                      type="date"
                      value={nlFechaFab}
                      onChange={(e) => setNlFechaFab(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Fecha Vencimiento *
                    </label>
                    <input
                      type="date"
                      value={nlFechaVec}
                      onChange={(e) => setNlFechaVec(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Unidades a Bodega
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={nlStockBod}
                      onChange={(e) => setNlStockBod(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Unidades a Vitrina
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={nlStockVit}
                      onChange={(e) => setNlStockVit(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setModalLoteAbierto(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#B71C1C] px-4 py-2 text-xs font-bold text-white hover:bg-[#991515]"
                  >
                    Registrar Lote FEFO
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Traspaso Bodega -> Vitrina */}
        {modalTraspasoAbierto && medDetalle && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
            onClick={() => setModalTraspasoAbierto(false)}
          >
            <div
              className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="h-5 w-5 text-red-400" />
                  <h2 className="text-base font-bold">Traspasar Bodega → Vitrina</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalTraspasoAbierto(false)}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={confirmarTraspaso} className="space-y-4 p-5 text-sm">
                <div className="rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="font-bold text-slate-900">
                    {medDetalle.nombre_generico} {medDetalle.concentracion}
                  </div>
                  <div className="mt-1 text-slate-600">
                    Disponible en Bodega hábil:{" "}
                    <strong>{stockBodegaHabilMed(medDetalle)} unid.</strong>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Cantidad a traspasar (FEFO) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, stockBodegaHabilMed(medDetalle))}
                    value={traspasoCant}
                    onChange={(e) => setTraspasoCant(Number(e.target.value))}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Referencia</label>
                  <input
                    type="text"
                    value={traspasoRef}
                    onChange={(e) => setTraspasoRef(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setModalTraspasoAbierto(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={traspasando}
                    className="rounded-xl bg-[#B71C1C] px-4 py-2 text-xs font-bold text-white hover:bg-[#991515] disabled:opacity-60"
                  >
                    {traspasando ? "Traspasando..." : "Confirmar Traspaso"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Baja / Devolución de Lote */}
        {loteBaja && medDetalle && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
            onClick={() => setLoteBaja(null)}
          >
            <div
              className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between bg-slate-900 px-5 py-4 text-white">
                <h2 className="text-base font-bold">Gestión de Lote {loteBaja.numero_lote}</h2>
                <button
                  type="button"
                  onClick={() => setLoteBaja(null)}
                  className="rounded-lg p-1 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={confirmarBajaLote} className="space-y-4 p-5 text-sm">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Acción</label>
                  <select
                    value={tipoBaja}
                    onChange={(e) =>
                      setTipoBaja(e.target.value as "BAJA_VENCIMIENTO" | "DEVOLUCION_PROVEEDOR")
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="BAJA_VENCIMIENTO">Baja / Cuarentena por Vencimiento</option>
                    <option value="DEVOLUCION_PROVEEDOR">Devolución a Proveedor / CENABAST</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">Motivo *</label>
                  <textarea
                    rows={3}
                    value={motivoBaja}
                    onChange={(e) => setMotivoBaja(e.target.value)}
                    required
                    placeholder="Indique motivo sanitario o número de acta..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setLoteBaja(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#B71C1C] px-4 py-2 text-xs font-bold text-white"
                  >
                    Confirmar
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal Confirmar Eliminación */}
        {medEliminar && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
            onClick={() => setMedEliminar(null)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-base font-black text-slate-900">¿Eliminar del Arsenal?</h3>
              <p className="mt-2 text-sm text-slate-600">
                Se eliminará <strong>{medEliminar.nombre_generico}</strong> (
                {medEliminar.codigo_cenabast}) del catálogo activo.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMedEliminar(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmarEliminarMed}
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
                >
                  Eliminar
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  // =========================================================================
  // VISTA PRINCIPAL: ARSENAL FARMACOLÓGICO
  // =========================================================================
  return (
    <div className="space-y-5 pb-10">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-black text-slate-900">
            <Pill className="h-7 w-7 text-[#B71C1C]" aria-hidden />
            Arsenal Farmacológico
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Catálogo oficial de medicamentos e insumos clínicos, control de stock mínimo y lotes FEFO
          </p>
        </div>

        {puedeEditar && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => abrirModalIngresarLote()}
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs font-bold text-blue-700 hover:bg-blue-100/70"
            >
              <PackagePlus className="h-4 w-4" />
              Ingresar Lote FEFO
            </button>
            <button
              type="button"
              onClick={abrirModalCrearMed}
              className="inline-flex items-center gap-2 rounded-xl bg-[#B71C1C] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#991515]"
            >
              <Plus className="h-4 w-4" />
              Nuevo Medicamento / Insumo
            </button>
          </div>
        )}
      </div>

      {/* 4 KPIs compactos (sello CESFAM) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>TOTAL EN ARSENAL</span>
            <Boxes className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-slate-900">{kpis.total}</div>
          <div className="text-[11px] text-slate-500">Medicamentos e insumos</div>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-700">
            <span>STOCK ÓPTIMO</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-emerald-800">{kpis.optimos}</div>
          <div className="text-[11px] text-emerald-700/80">Sobre umbral mínimo</div>
        </div>

        <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-[#B71C1C]">
            <span>BAJO MÍNIMO / QUIEBRE</span>
            <AlertTriangle className="h-4 w-4 text-[#B71C1C]" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-[#B71C1C]">
            {kpis.bajoMinimoOQuiebre}
          </div>
          <div className="text-[11px] text-red-700/80">Requieren reposición</div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-amber-800">
            <span>LOTES POR VENCER (≤90d)</span>
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-2xl font-black text-amber-900">{kpis.lotesPorVencer90}</div>
          <div className="text-[11px] text-amber-800/80">Prioridad de salida FEFO</div>
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por código, nombre genérico (DCI), concentración o lote..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#B71C1C] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={filtroCategoria}
            onChange={(e) => setFiltroCategoria(e.target.value)}
            aria-label="Filtrar por categoría"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 focus:border-[#B71C1C] focus:outline-none"
          >
            {categoriasUnicas.map((c) => (
              <option key={c} value={c}>
                {c === "TODAS" ? "Todas las categorías" : c}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
            <input
              type="checkbox"
              checked={soloQuiebre}
              onChange={(e) => setSoloQuiebre(e.target.checked)}
              className="rounded border-slate-300 text-[#B71C1C]"
            />
            Solo quiebre
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
            <input
              type="checkbox"
              checked={soloControlados}
              onChange={(e) => setSoloControlados(e.target.checked)}
              className="rounded border-slate-300 text-[#B71C1C]"
            />
            Controlados ISP
          </label>

          {(busqueda || filtroCategoria !== "TODAS" || soloQuiebre || soloControlados) && (
            <button
              type="button"
              onClick={() => {
                setBusqueda("");
                setFiltroCategoria("TODAS");
                setSoloQuiebre(false);
                setSoloControlados(false);
              }}
              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Limpiar
            </button>
          )}
        </div>
      </div>

      {/* Tabla principal del Arsenal */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3.5">Medicamento (DCI) / Código</th>
                <th className="px-4 py-3.5">Categoría</th>
                <th className="px-4 py-3.5">Stock (Vitrina / Bodega)</th>
                <th className="px-4 py-3.5">Mín.</th>
                <th className="px-4 py-3.5">Estado</th>
                <th className="px-5 py-3.5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {medsFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
                    No se encontraron medicamentos con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                medsFiltrados.map((m) => {
                  const vit = stockVitrinaMed(m);
                  const bod = stockBodegaMed(m);
                  const tot = vit + bod;
                  const est = estadoStockMed(m);
                  const ctrlLabel = etiquetaControlISP(m.tipo_controlado, m.es_controlado);
                  const pct = Math.min(100, Math.round((tot / Math.max(1, m.stock_critico_alerta * 3)) * 100));

                  return (
                    <tr key={m.id} className="transition-colors hover:bg-slate-50/80">
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">{m.nombre_generico}</span>
                          <span className="text-xs font-medium text-slate-500">
                            {m.concentracion}
                          </span>
                          {ctrlLabel && (
                            <span className="rounded bg-[#B71C1C] px-1.5 py-0.5 text-[10px] font-black text-white">
                              {ctrlLabel}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-[#B71C1C]">
                            {m.codigo_cenabast}
                          </span>
                          <span>·</span>
                          <span>{m.forma_farmaceutica}</span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="inline-block rounded-md bg-slate-700 px-2.5 py-1 text-[11px] font-bold text-white">
                          {m.categoria_nombre}
                        </span>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="font-black text-slate-900">{tot}</div>
                        <div className="text-[11px] text-slate-500">
                          Vit: <strong className="text-slate-700">{vit}</strong> · Bod:{" "}
                          <strong className="text-slate-700">{bod}</strong>
                        </div>
                        <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              tot <= 0
                                ? "bg-red-500"
                                : tot <= m.stock_critico_alerta
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3.5 font-semibold text-slate-600">
                        {m.stock_critico_alerta}
                      </td>

                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[10px] font-black uppercase ${est.clase}`}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {est.etiqueta}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {puedeEditar && (
                            <button
                              type="button"
                              onClick={() => abrirModalEditarMed(m)}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-xs font-bold text-blue-700 hover:bg-blue-50"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              Editar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setMedDetalleId(m.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Lotes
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

      {renderModales()}
    </div>
  );
};
