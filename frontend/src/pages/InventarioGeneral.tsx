import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  Calendar,
  CheckCircle2,
  Droplets,
  Edit3,
  FlaskConical,
  Layers,
  PackageCheck,
  PackagePlus,
  Pill,
  RotateCcw,
  Save,
  Search,
  Shield,
  Syringe,
  Trash2,
  Wind,
  X,
} from "lucide-react";
import { HelpBanner, PageTitle, Semaforo } from "../components/ui";
import {
  actualizarMedicamentoCRUD,
  consumirFiltroNavegacion,
  crearMedicamentoCRUD,
  eliminarMedicamentoCRUD,
  enDias,
  FiltroNavegacionGlobal,
  menorDiasMed,
  NuevoMedicamentoInput,
  recepcionarNuevoLoteCRUD,
  registrarBajaODevolucionLote,
  semaforoDeDias,
  stockBodegaMed,
  stockTotalMed,
  stockVitrinaMed,
  useMedicamentos,
} from "../data/demo";
import { crearCategoriaAPI, getLoggedUser, obtenerCategoriasAPI } from "../services/cesfamApi";
import {
  CategoriaMedicamentoDTO,
  CodigoRolRBAC,
  LoteFarmaceutico,
  MedicamentoArsenal,
  TipoControlISP,
} from "../types/cesfam";

/**
 * Devuelve un ícono farmacéutico limpio, etiqueta amigable y tono suave institucional
 * según la forma del medicamento (Comprimido, Cápsula, Frasco/Ampolla, Inhalador).
 */
function obtenerVisualFormaFarmaceutica(formaRaw: string): {
  etiqueta: string;
  icono: React.ReactNode;
  fondoIcono: string;
  bordeIcono: string;
} {
  const f = (formaRaw || "").toLowerCase();

  if (f.includes("inhalador") || f.includes("aerosol")) {
    return {
      etiqueta: "Inhalador / Aerosol",
      icono: <Wind size={30} className="text-sky-700" aria-hidden />,
      fondoIcono: "bg-sky-50",
      bordeIcono: "border-sky-200",
    };
  }

  if (f.includes("ampolla") && !f.includes("frasco")) {
    return {
      etiqueta: "Ampolla Inyectable",
      icono: <Syringe size={30} className="text-[#C4121A]" aria-hidden />,
      fondoIcono: "bg-[#FDF2F2]",
      bordeIcono: "border-[#F5C2C6]",
    };
  }

  if (f.includes("frasco") || f.includes("matraz") || f.includes("jarabe") || f.includes("solución") || f.includes("gotas")) {
    return {
      etiqueta: f.includes("frasco ampolla") ? "Frasco Ampolla" : "Frasco / Solución",
      icono: f.includes("frasco ampolla") ? (
        <FlaskConical size={30} className="text-[#9E0E15]" aria-hidden />
      ) : (
        <Droplets size={30} className="text-teal-700" aria-hidden />
      ),
      fondoIcono: f.includes("frasco ampolla") ? "bg-[#FDF2F2]" : "bg-teal-50",
      bordeIcono: f.includes("frasco ampolla") ? "border-[#F5C2C6]" : "border-teal-200",
    };
  }

  if (f.includes("cápsula") || f.includes("capsula")) {
    return {
      etiqueta: "Cápsula Oral",
      icono: <Pill size={30} className="text-amber-700" aria-hidden />,
      fondoIcono: "bg-amber-50",
      bordeIcono: "border-amber-200",
    };
  }

  // Comprimido / estándar
  return {
    etiqueta: "Comprimido Oral",
    icono: <Pill size={30} className="text-[#C4121A]" aria-hidden />,
    fondoIcono: "bg-[#FDF2F2]",
    bordeIcono: "border-[#F5C2C6]",
  };
}

function formatearNombreProducto(m: MedicamentoArsenal): string {
  if (m.nombre_generico.toLowerCase().includes("adrenalina")) {
    return "Adrenalina (Epinefrina) 1 mg/mL (Ampolla 1 mL)";
  }
  return `${m.nombre_generico} ${m.concentracion} (${m.forma_farmaceutica})`;
}

function formatearFecha(fechaStr?: string): string {
  if (!fechaStr) return "Sin fecha registrada";
  const partes = fechaStr.split("-");
  if (partes.length === 3) {
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }
  return fechaStr;
}

function obtenerProximaCaducidad(m: MedicamentoArsenal): { fecha: string; dias: number } {
  if (!m.lotes || m.lotes.length === 0) {
    return { fecha: "Sin lotes activos", dias: 999 };
  }
  const habilesConStock = m.lotes.filter((l) => l.stock_total > 0 && l.dias_para_vencer > 0);
  const conStock = habilesConStock.length > 0 ? habilesConStock : m.lotes.filter((l) => l.stock_total > 0);
  const base = conStock.length > 0 ? conStock : m.lotes;
  const lotesOrdenados = [...base].sort(
    (a, b) => new Date(a.fecha_vencimiento).getTime() - new Date(b.fecha_vencimiento).getTime()
  );
  const loteMasProximo = lotesOrdenados[0];
  return {
    fecha: formatearFecha(loteMasProximo.fecha_vencimiento),
    dias: loteMasProximo.dias_para_vencer,
  };
}

export const InventarioGeneral: React.FC<{
  rol?: CodigoRolRBAC;
  avisar: (m: string) => void;
}> = ({ rol, avisar }) => {
  const { meds, carros } = useMedicamentos();
  const [busqueda, setBusqueda] = useState("");

  // Determinar si el usuario tiene rol ADMINISTRADOR o Personal de Farmacia
  const usuarioLogueado = getLoggedUser();
  const esAdmin = rol === "ADMIN" || usuarioLogueado?.codigo_rol === "ADMIN";
  const esPersonalFarmacia =
    esAdmin ||
    rol === "QF" ||
    rol === "TECNICO" ||
    usuarioLogueado?.codigo_rol === "QF" ||
    usuarioLogueado?.codigo_rol === "TECNICO";

  const [filtroCategoria, setFiltroCategoria] = useState<string>("TODAS");
  const [categoriasApi, setCategoriasApi] = useState<CategoriaMedicamentoDTO[]>([]);
  const [modalCategoriaAbierto, setModalCategoriaAbierto] = useState(false);
  const [catCodigo, setCatCodigo] = useState("");
  const [catNombre, setCatNombre] = useState("");
  const [catDesc, setCatDesc] = useState("");

  // Recepción de nuevo Lote CENABAST (RF-05)
  const [mostrarFormNuevoLote, setMostrarFormNuevoLote] = useState(false);
  const [nlNumero, setNlNumero] = useState("");
  const [nlFechaFab, setNlFechaFab] = useState(enDias(-60));
  const [nlFechaVenc, setNlFechaVenc] = useState(enDias(365));
  const [nlStockBod, setNlStockBod] = useState(200);
  const [nlStockVit, setNlStockVit] = useState(40);
  const [nlGuia, setNlGuia] = useState("GD-CENABAST-2026");

  React.useEffect(() => {
    obtenerCategoriasAPI()
      .then((lista) => {
        if (Array.isArray(lista) && lista.length > 0) setCategoriasApi(lista);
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

  // Estados del CRUD para Administrador
  const [modalAbierto, setModalAbierto] = useState(false);
  const [medicamentoEditando, setMedicamentoEditando] = useState<MedicamentoArsenal | null>(null);
  const [modalEliminarAbierto, setModalEliminarAbierto] = useState(false);
  const [medicamentoEliminar, setMedicamentoEliminar] = useState<MedicamentoArsenal | null>(null);

  // Vista rápida de Lotes y Vencimientos FEFO (RF-05 / RF-07)
  const [medicamentoLotesId, setMedicamentoLotesId] = useState<number | null>(null);
  const [loteEnProcesoBaja, setLoteEnProcesoBaja] = useState<LoteFarmaceutico | null>(null);
  const [tipoAccionBaja, setTipoAccionBaja] = useState<"BAJA_VENCIMIENTO" | "DEVOLUCION_PROVEEDOR">(
    "BAJA_VENCIMIENTO"
  );
  const [motivoBajaLote, setMotivoBajaLote] = useState("");

  const medicamentoLotesActivo = useMemo(
    () => (medicamentoLotesId !== null ? meds.find((m) => m.id === medicamentoLotesId) ?? null : null),
    [meds, medicamentoLotesId]
  );

  // Campos del Formulario de Creación / Modificación
  const [fNombre, setFNombre] = useState("");
  const [fConcentracion, setFConcentracion] = useState("");
  const [fForma, setFForma] = useState("Comprimido");
  const [fCategoria, setFCategoria] = useState("Arsenal APS MINSAL");
  const [fCodigoCenabast, setFCodigoCenabast] = useState("");
  const [fDescripcion, setFDescripcion] = useState("");
  const [fStockBodega, setFStockBodega] = useState(500);
  const [fStockVitrina, setFStockVitrina] = useState(100);
  const [fDiasVencer, setFDiasVencer] = useState(365);
  const [fStockCritico, setFStockCritico] = useState(50);
  const [fEsControlado, setFEsControlado] = useState(false);
  const [fTipoControlado, setFTipoControlado] = useState<TipoControlISP>("NO_CONTROLADO");
  const [fEsencialParo, setFEsencialParo] = useState(false);
  const [fCadenaFrio, setFCadenaFrio] = useState(false);
  const [fFotoUrl, setFFotoUrl] = useState<string>("");
  const [formError, setFormError] = useState<string | null>(null);

  // Stock en Carros Clínicos por medicamento
  const stockEnCarrosPorMed = useMemo(() => {
    const mapa: Record<number, number> = {};
    for (const c of carros) {
      for (const it of c.items) {
        mapa[it.medicamentoId] = (mapa[it.medicamentoId] || 0) + it.actual;
      }
    }
    return mapa;
  }, [carros]);

  // Cantidad disponible total por medicamento (Bodega + Vitrina + Carros)
  const calcularStockDisponibleTotal = (m: MedicamentoArsenal): number => {
    const bod = stockBodegaMed(m);
    const vit = stockVitrinaMed(m);
    const enCarros = stockEnCarrosPorMed[m.id] || 0;
    return bod + vit + enCarros;
  };

  // 4 Vistas Superiores (KPIs exactos solicitados)
  const kpis = useMemo(() => {
    let totalUnidadesStock = 0;
    let conStock = 0;
    let alertaStock = 0;
    let venceranEsteMes = 0;

    for (const m of meds) {
      const bod = stockBodegaMed(m);
      const vit = stockVitrinaMed(m);
      const enCarros = stockEnCarrosPorMed[m.id] || 0;
      const tot = bod + vit + enCarros;

      totalUnidadesStock += tot;
      if (tot > 0) conStock++;

      const sem = semaforoDeDias(menorDiasMed(m), bod + vit, m.stock_critico_alerta);
      if (sem === "ROJO") alertaStock++;

      const proxima = obtenerProximaCaducidad(m);
      if (proxima.dias > 0 && proxima.dias <= 30) {
        venceranEsteMes++;
      }
    }

    return {
      totalProductos: meds.length,
      productosEnStock: conStock,
      totalUnidadesStock,
      alertaStock,
      venceranEsteMes,
    };
  }, [meds, stockEnCarrosPorMed]);

  // Filtro y ordenamiento estricto: De Mayor a Menor Stock Disponible Total
  const productosOrdenados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();

    const filtrados = meds.filter((m) => {
      if (filtroCategoria !== "TODAS" && m.categoria_nombre !== filtroCategoria) return false;
      if (!q) return true;
      return (
        m.nombre_generico.toLowerCase().includes(q) ||
        m.concentracion.toLowerCase().includes(q) ||
        m.categoria_nombre.toLowerCase().includes(q) ||
        m.forma_farmaceutica.toLowerCase().includes(q) ||
        m.codigo_cenabast.toLowerCase().includes(q) ||
        m.lotes.some((l) => l.numero_lote.toLowerCase().includes(q))
      );
    });

    // Ordenar estrictamente de mayor a menor stock disponible
    return filtrados.sort((a, b) => {
      return calcularStockDisponibleTotal(b) - calcularStockDisponibleTotal(a);
    });
  }, [meds, busqueda, filtroCategoria, stockEnCarrosPorMed]);

  const categoriasUnicas = useMemo(() => {
    const nombres = new Set<string>(meds.map((m) => m.categoria_nombre));
    categoriasApi.forEach((c) => nombres.add(c.nombre));
    return ["TODAS", ...Array.from(nombres)];
  }, [meds, categoriasApi]);

  const guardarNuevaCategoria = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNombre.trim()) return;
    const cod =
      catCodigo.trim().toUpperCase() ||
      `CAT-${catNombre.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10)}`;
    try {
      const creada = await crearCategoriaAPI({
        codigo: cod,
        nombre: catNombre.trim(),
        descripcion: catDesc.trim() || `Categoría farmacológica ${catNombre.trim()}`,
      });
      setCategoriasApi((prev) => [...prev, creada]);
    } catch {
      setCategoriasApi((prev) => [
        ...prev,
        { id: Date.now(), codigo: cod, nombre: catNombre.trim(), descripcion: catDesc.trim() },
      ]);
    }
    setModalCategoriaAbierto(false);
    setCatCodigo("");
    setCatNombre("");
    setCatDesc("");
    avisar(`✓ Categoría "${catNombre.trim()}" registrada en el catálogo farmacológico.`);
  };

  const confirmarRecepcionNuevoLote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medicamentoLotesActivo || !nlNumero.trim()) return;
    const lote = recepcionarNuevoLoteCRUD({
      medicamentoId: medicamentoLotesActivo.id,
      numeroLote: nlNumero.trim(),
      fechaFabricacion: nlFechaFab,
      fechaVencimiento: nlFechaVenc,
      stockBodega: Math.max(0, nlStockBod),
      stockVitrina: Math.max(0, nlStockVit),
      guiaDespacho: nlGuia.trim(),
    });
    if (lote) {
      avisar(
        `✓ Lote ${lote.numero_lote} recepcionado (+${lote.stock_total} u.) y registrado en Kardex / PostgreSQL.`
      );
      setMostrarFormNuevoLote(false);
      setNlNumero("");
    }
  };

  // ==========================================
  // MANEJADORES DE APERTURA DEL CRUD (ADMIN)
  // ==========================================
  const abrirModalCrear = () => {
    setMedicamentoEditando(null);
    setFNombre("");
    setFConcentracion("");
    setFForma("Comprimido");
    setFCategoria("Arsenal APS MINSAL");
    setFCodigoCenabast(`CEN-${Math.floor(10000 + Math.random() * 90000)}`);
    setFDescripcion("Medicamento del arsenal farmacológico asistencial CESFAM.");
    setFStockBodega(500);
    setFStockVitrina(100);
    setFDiasVencer(365);
    setFStockCritico(50);
    setFEsControlado(false);
    setFTipoControlado("NO_CONTROLADO");
    setFEsencialParo(false);
    setFCadenaFrio(false);
    setFFotoUrl("");
    setFormError(null);
    setModalAbierto(true);
  };

  const abrirModalEditar = (m: MedicamentoArsenal) => {
    setMedicamentoEditando(m);
    setFNombre(m.nombre_generico);
    setFConcentracion(m.concentracion);
    setFForma(m.forma_farmaceutica);
    setFCategoria(m.categoria_nombre);
    setFCodigoCenabast(m.codigo_cenabast);
    setFDescripcion(m.descripcion || "");
    const primerLote =
      m.lotes.find((l) => l.dias_para_vencer > 0 && (!l.estado_lote || l.estado_lote === "DISPONIBLE")) ??
      m.lotes[0];
    setFStockBodega(primerLote ? primerLote.stock_bodega : stockBodegaMed(m));
    setFStockVitrina(primerLote ? primerLote.stock_vitrina : stockVitrinaMed(m));
    setFDiasVencer(primerLote && primerLote.dias_para_vencer > 0 ? primerLote.dias_para_vencer : 365);
    setFStockCritico(m.stock_critico_alerta);
    setFEsControlado(m.es_controlado);
    setFTipoControlado(m.tipo_controlado);
    setFEsencialParo(m.esencial_carro_paro);
    setFCadenaFrio(m.requiere_cadena_frio);
    setFFotoUrl(m.foto_url || "");
    setFormError(null);
    setModalAbierto(true);
  };

  const abrirModalConfirmarEliminar = (m: MedicamentoArsenal) => {
    setMedicamentoEliminar(m);
    setModalEliminarAbierto(true);
  };

  const ejecutarEliminar = () => {
    if (!medicamentoEliminar) return;
    eliminarMedicamentoCRUD(medicamentoEliminar.id);
    avisar(`✓ Producto "${medicamentoEliminar.nombre_generico}" eliminado del inventario.`);
    setModalEliminarAbierto(false);
    setMedicamentoEliminar(null);
  };

  const guardarProductoFormulario = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!fNombre.trim()) {
      setFormError("El nombre genérico del medicamento es obligatorio.");
      return;
    }
    if (!fConcentracion.trim()) {
      setFormError("La concentración es obligatoria (ej: 500 mg, 1 mg/mL).");
      return;
    }

    const payload: NuevoMedicamentoInput = {
      nombre_generico: fNombre.trim(),
      concentracion: fConcentracion.trim(),
      forma_farmaceutica: fForma.trim() || "Comprimido",
      categoria_nombre: fCategoria.trim() || "Arsenal APS MINSAL",
      codigo_cenabast: fCodigoCenabast.trim() || `CEN-${Math.floor(10000 + Math.random() * 90000)}`,
      descripcion: fDescripcion.trim() || "Medicamento del arsenal farmacológico asistencial CESFAM.",
      foto_url: fFotoUrl || undefined,
      stock_bodega: Math.max(0, Number(fStockBodega)),
      stock_vitrina: Math.max(0, Number(fStockVitrina)),
      dias_para_vencer: Math.max(1, Number(fDiasVencer)),
      stock_critico_alerta: Math.max(1, Number(fStockCritico)),
      es_controlado: fEsControlado,
      tipo_controlado: fEsControlado ? fTipoControlado : "NO_CONTROLADO",
      esencial_carro_paro: fEsencialParo,
      requiere_cadena_frio: fCadenaFrio,
    };

    if (medicamentoEditando) {
      actualizarMedicamentoCRUD(medicamentoEditando.id, payload);
      avisar(`✓ Producto "${payload.nombre_generico}" modificado exitosamente.`);
    } else {
      crearMedicamentoCRUD(payload);
      avisar(`✓ Producto "${payload.nombre_generico}" creado y agregado al inventario.`);
    }

    setModalAbierto(false);
    setMedicamentoEditando(null);
  };

  const confirmarBajaODevolucionLote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!medicamentoLotesActivo || !loteEnProcesoBaja) return;

    const responsable =
      usuarioLogueado?.nombre_completo?.trim() || "Q.F. Nataly Caamaño Vega";

    const resultado = registrarBajaODevolucionLote({
      medicamentoId: medicamentoLotesActivo.id,
      loteId: loteEnProcesoBaja.id,
      tipoAccion: tipoAccionBaja,
      responsable,
      observacion: motivoBajaLote,
    });

    if (resultado) {
      avisar(
        `✓ ${
          tipoAccionBaja === "DEVOLUCION_PROVEEDOR" ? "Devolución" : "Baja sanitaria"
        } registrada para lote ${resultado.numeroLote} (${resultado.unidadesRetiradas} u. descontadas · Folio ${resultado.folioActa}).`
      );
    }
    setLoteEnProcesoBaja(null);
    setMotivoBajaLote("");
  };

  return (
    <>
      <PageTitle
        icon={<Boxes />}
        title="Consulta de Stock de Productos"
        subtitle="Catálogo completo de medicamentos ordenados de mayor a menor stock disponible"
      />

      <HelpBanner
        titulo="Consulta de Stock y Gestión de Lotes"
        pasos={[
          "Los productos se muestran ordenados de mayor a menor stock disponible con íconos claros según su presentación.",
          "Pulse 'Ver Lotes' en cualquier medicamento para revisar sus lotes individuales, ubicación y fechas de vencimiento.",
          "En lotes vencidos o próximos a vencer puede registrar directamente su Baja o Devolución en un paso.",
        ]}
      />

      {/* ============================================================================== */}
      {/* 4 VISTAS SUPERIORES DE INDICADORES (SOLO LAS 4 SOLICITADAS)                     */}
      {/* ============================================================================== */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Total Productos */}
        <div className="card border-2 border-[#F5C2C6] bg-[#FCF0F1] p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#9E0E15]">
            <Boxes size={16} aria-hidden />
            <span>Total Productos</span>
          </p>
          <p className="mt-1 text-3xl font-black text-[#9E0E15]">{kpis.totalProductos}</p>
          <p className="text-xs font-semibold text-slate-600">Medicamentos en catálogo CESFAM</p>
        </div>

        {/* 2. Productos en stock */}
        <div className="card border border-slate-200 bg-white p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-slate-600">
            <PackageCheck size={16} className="text-emerald-600" aria-hidden />
            <span>Productos en stock</span>
          </p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900">
            {kpis.productosEnStock}
            <span className="ml-1 text-sm font-bold text-slate-500">productos</span>
          </p>
          <p className="text-xs font-medium text-slate-500">
            {kpis.totalUnidadesStock.toLocaleString("es-CL")} unidades disponibles
          </p>
        </div>

        {/* 3. Alerta de stock */}
        <div className="card border-2 border-orange-400 bg-orange-50/70 p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-sm font-black uppercase text-orange-950">
            <AlertTriangle size={18} className="text-orange-600" aria-hidden />
            <span>Alerta de stock</span>
          </p>
          <p className="mt-1 flex items-baseline gap-2 text-3xl font-black text-orange-950">
            <span>{kpis.alertaStock}</span>
            <span className="text-sm font-bold text-orange-800">en umbral crítico</span>
          </p>
          <p className="text-sm font-medium text-orange-900">Monitoreo asistencial FEFO</p>
        </div>

        {/* 4. Productos que vencerán este mes */}
        <div className="card border-2 border-amber-400 bg-amber-50/70 p-4 shadow-sm">
          <p className="flex items-center gap-1.5 text-sm font-black uppercase text-amber-950">
            <Calendar size={18} className="text-amber-600" aria-hidden />
            <span>Productos que venceran este mes</span>
          </p>
          <p className="mt-1 flex items-baseline gap-2 text-3xl font-black text-amber-950">
            <span>{kpis.venceranEsteMes}</span>
            <span className="text-sm font-bold text-amber-800">lotes ≤ 30 días</span>
          </p>
          <p className="text-sm font-medium text-amber-900">Requiere rotación prioritaria</p>
        </div>
      </div>

      {/* ============================================================================== */}
      {/* BARRA DE HERRAMIENTAS: BUSCADOR + BOTÓN CRUD ADMINISTRADOR                     */}
      {/* ============================================================================== */}
      <div className="card mb-6 flex flex-wrap items-center justify-between gap-4 p-4 shadow-sm">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 text-slate-400" size={20} aria-hidden />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar medicamento por nombre, concentración, categoría o CENABAST..."
            className="input pl-11 text-base font-semibold"
          />
        </div>

        <select
          value={filtroCategoria}
          onChange={(e) => setFiltroCategoria(e.target.value)}
          aria-label="Filtrar por categoría farmacológica"
          className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-800 focus:border-[#C4121A] focus:outline-none"
        >
          {categoriasUnicas.map((cat) => (
            <option key={cat} value={cat}>
              {cat === "TODAS" ? "Todas las categorías" : cat}
            </option>
          ))}
        </select>

        {esPersonalFarmacia && (
          <button
            type="button"
            onClick={() => setModalCategoriaAbierto(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-black text-slate-800 hover:border-[#C4121A] hover:bg-red-50 transition"
          >
            <Layers size={15} className="text-[#C4121A]" />
            <span>+ Nueva Categoría</span>
          </button>
        )}

        {/* BOTÓN CRUD EXCLUSIVO ADMINISTRADOR */}
        {esAdmin && (
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-[#C4121A]">
              <Shield size={14} /> Modo Administrador
            </span>
            <button
              type="button"
              onClick={abrirModalCrear}
              className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-5 py-3 text-sm font-black text-white shadow-md hover:bg-[#9E0E15] transition"
            >
              <PackagePlus size={18} aria-hidden />
              <span>+ Agregar Producto al Catálogo</span>
            </button>
          </div>
        )}
      </div>

      {/* ============================================================================== */}
      {/* LISTADO DE PRODUCTOS EN CARTAS (CON FOTOS GARANTIZADAS Y CRUD ADMIN)           */}
      {/* ============================================================================== */}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {productosOrdenados.length === 0 ? (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-300 p-12 text-center text-slate-500">
            No se encontraron medicamentos que coincidan con la búsqueda.
          </div>
        ) : (
          productosOrdenados.map((m) => {
            const totalDisp = calcularStockDisponibleTotal(m);
            const stockBod = stockBodegaMed(m);
            const stockVit = stockVitrinaMed(m);
            const proximaCaducidad = obtenerProximaCaducidad(m);
            const visualForma = obtenerVisualFormaFarmaceutica(m.forma_farmaceutica);
            const nombreCompleto = formatearNombreProducto(m);
            const semaforo = semaforoDeDias(
              menorDiasMed(m),
              stockTotalMed(m),
              m.stock_critico_alerta
            );
            const tieneLotesPorVencer = m.lotes.some(
              (l) => l.stock_total > 0 && l.dias_para_vencer <= 90
            );

            return (
              <article
                key={m.id}
                className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm transition hover:border-[#C4121A]/40 hover:shadow-md"
              >
                {/* 1. Encabezado Visual Limpio con Ícono Farmacéutico sobre Fondo Suave Institucional */}
                <div className="border-b border-[#F5C2C6]/60 bg-gradient-to-br from-[#FDF2F2] via-[#FAF0F1]/70 to-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <span className="max-w-[58%] truncate rounded-full border border-[#F5C2C6] bg-white px-3 py-1 text-xs font-extrabold text-[#9E0E15]">
                      {m.categoria_nombre}
                    </span>
                    <Semaforo nivel={semaforo} />
                  </div>

                  <div className="mt-4 flex items-center gap-3.5">
                    <div
                      className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border ${visualForma.bordeIcono} ${visualForma.fondoIcono} shadow-xs transition-transform group-hover:scale-105`}
                    >
                      {visualForma.icono}
                    </div>
                    <div className="min-w-0">
                      <span className="inline-block rounded-md bg-white/90 px-2 py-0.5 font-mono text-xs font-bold text-slate-600 border border-slate-200/80">
                        {m.codigo_cenabast}
                      </span>
                      <p className="mt-1 text-xs font-extrabold uppercase tracking-wide text-slate-700">
                        {visualForma.etiqueta}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Contenido de la Carta */}
                <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                  {/* 2. Nombre del Producto */}
                  <div>
                    <h3
                      className="text-lg font-black text-slate-900 leading-snug line-clamp-2"
                      title={nombreCompleto}
                    >
                      {nombreCompleto}
                    </h3>
                  </div>

                  <div className="space-y-2.5 border-t border-slate-100 pt-3">
                    {/* 3. Cantidad Disponible Total + Desglose Bodega / Vitrina */}
                    <div className="rounded-xl border border-red-100 bg-[#FCF0F1] px-4 py-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black uppercase tracking-wider text-[#9E0E15]">
                          Disponible total:
                        </span>
                        <span className="font-mono text-lg font-black text-[#9E0E15]">
                          {totalDisp} u.
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-xs font-semibold text-slate-700">
                        <span>Bodega: <strong>{stockBod} u.</strong></span>
                        <span>Vitrina: <strong>{stockVit} u.</strong></span>
                      </div>
                    </div>

                    {/* 4. Próxima Fecha de Caducidad */}
                    <div className="flex items-center justify-between text-sm text-slate-700 px-1 pt-1">
                      <span className="flex items-center gap-1.5 font-bold text-slate-600">
                        <Calendar size={16} className="text-[#C4121A]" aria-hidden />
                        Próxima caducidad:
                      </span>
                      <span
                        className={`font-mono font-extrabold ${
                          proximaCaducidad.dias <= 30
                            ? "text-red-600"
                            : proximaCaducidad.dias <= 90
                            ? "text-amber-700"
                            : "text-slate-800"
                        }`}
                      >
                        {proximaCaducidad.fecha}
                      </span>
                    </div>
                  </div>

                  {/* 5. Botón Ver Lotes (visible para Q.F., Técnico, Admin y Clínico) + CRUD Admin */}
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMedicamentoLotesId(m.id);
                        setLoteEnProcesoBaja(null);
                        setMotivoBajaLote("");
                      }}
                      className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-extrabold transition ${
                        tieneLotesPorVencer
                          ? "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100"
                          : "border-[#C4121A]/40 bg-[#FDF2F2] text-[#C4121A] hover:bg-[#C4121A] hover:text-white"
                      }`}
                    >
                      <Layers size={16} aria-hidden />
                      <span>Ver Lotes ({m.lotes.length})</span>
                      {tieneLotesPorVencer && (
                        <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[11px] font-black text-amber-950">
                          Revisar vencimiento
                        </span>
                      )}
                    </button>

                    {esAdmin && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => abrirModalEditar(m)}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 py-2 text-xs font-black text-slate-700 hover:bg-slate-100 transition"
                        >
                          <Edit3 size={14} className="text-blue-600" />
                          <span>Modificar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => abrirModalConfirmarEliminar(m)}
                          className="flex items-center justify-center rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-black text-red-700 hover:bg-red-100 transition"
                          title="Eliminar producto del inventario"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* ============================================================================== */}
      {/* MODAL: CREAR / MODIFICAR MEDICAMENTO (CRUD ADMIN)                              */}
      {/* ============================================================================== */}
      {modalAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-100 text-[#C4121A]">
                  <PackagePlus size={22} />
                </span>
                <div>
                  <h3 className="text-lg font-black text-slate-900">
                    {medicamentoEditando ? "Modificar Producto del Arsenal" : "Agregar Nuevo Medicamento"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Gestión directa de inventario de farmacia asistencial CESFAM
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalAbierto(false)}
                className="rounded-xl p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-800">
                <AlertCircle size={16} className="text-red-600 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={guardarProductoFormulario} className="mt-4 space-y-4 text-xs">
              {/* Vista Previa del Ícono Farmacéutico según Forma */}
              <div className="flex items-center gap-4 rounded-2xl border border-[#F5C2C6] bg-[#FDF2F2]/70 p-3.5">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#F5C2C6] bg-white shadow-xs">
                  {obtenerVisualFormaFarmaceutica(fForma).icono}
                </div>
                <div>
                  <p className="text-xs font-extrabold text-[#1C0D0F]">
                    Ícono asignado automáticamente: {obtenerVisualFormaFarmaceutica(fForma).etiqueta}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Se adapta de forma automática al elegir la forma farmacéutica del medicamento.
                  </p>
                </div>
              </div>

              {/* Nombre y Concentración */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">Nombre Genérico *</label>
                  <input
                    type="text"
                    required
                    value={fNombre}
                    onChange={(e) => setFNombre(e.target.value)}
                    placeholder="ej: Metformina Clorhidrato"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Concentración *</label>
                  <input
                    type="text"
                    required
                    value={fConcentracion}
                    onChange={(e) => setFConcentracion(e.target.value)}
                    placeholder="ej: 850 mg o 1 mg/mL"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              {/* Forma Farmacéutica y Categoría */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">Forma Farmacéutica</label>
                  <select
                    value={fForma}
                    onChange={(e) => setFForma(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  >
                    <option value="Comprimido">Comprimido</option>
                    <option value="Cápsula">Cápsula</option>
                    <option value="Ampolla">Ampolla (Solución Inyectable)</option>
                    <option value="Frasco Ampolla">Frasco Ampolla (Liofilizado / Insulina)</option>
                    <option value="Inhalador">Inhalador / Aerosol (MDI)</option>
                    <option value="Matraz Solución">Matraz Solución Parenteral (500 mL)</option>
                    <option value="Jarabe">Jarabe / Suspensión Oral</option>
                    <option value="Crema">Crema / Ungüento Dérmico</option>
                    <option value="Gotas">Gotas Oftálmicas / Óticas</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700">Categoría Farmacéutica</label>
                  <input
                    type="text"
                    value={fCategoria}
                    onChange={(e) => setFCategoria(e.target.value)}
                    placeholder="ej: Diabetes GES #07 o Urgencia Vital"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              {/* Código CENABAST y Umbral Crítico */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block font-bold text-slate-700">Código CENABAST</label>
                  <input
                    type="text"
                    value={fCodigoCenabast}
                    onChange={(e) => setFCodigoCenabast(e.target.value)}
                    placeholder="CEN-10001"
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Umbral Alerta Crítica (u.)</label>
                  <input
                    type="number"
                    min={1}
                    value={fStockCritico}
                    onChange={(e) => setFStockCritico(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              {/* Stock Inicial en Bodega y Vitrina */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block font-bold text-slate-700">Stock Bodega Central</label>
                  <input
                    type="number"
                    min={0}
                    value={fStockBodega}
                    onChange={(e) => setFStockBodega(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Stock Vitrina Dispensación</label>
                  <input
                    type="number"
                    min={0}
                    value={fStockVitrina}
                    onChange={(e) => setFStockVitrina(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700">Días para Caducidad Lote</label>
                  <input
                    type="number"
                    min={1}
                    value={fDiasVencer}
                    onChange={(e) => setFDiasVencer(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-slate-900 focus:border-[#C4121A] focus:outline-none"
                  />
                </div>
              </div>

              {/* Flags Clínicos y Asistenciales */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <span className="block font-black text-slate-800 uppercase text-[10px] tracking-wider">
                  Condiciones Especiales de Almacenamiento y Control
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fEsencialParo}
                      onChange={(e) => setFEsencialParo(e.target.checked)}
                      className="rounded text-[#C4121A] focus:ring-[#C4121A]"
                    />
                    <span className="font-bold text-slate-800">Carro de Paro</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fCadenaFrio}
                      onChange={(e) => setFCadenaFrio(e.target.checked)}
                      className="rounded text-[#C4121A] focus:ring-[#C4121A]"
                    />
                    <span className="font-bold text-slate-800">Cadena de Frío (2-8°C)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={fEsControlado}
                      onChange={(e) => {
                        setFEsControlado(e.target.checked);
                        if (e.target.checked && fTipoControlado === "NO_CONTROLADO") {
                          setFTipoControlado("PSICOTROPICO");
                        }
                      }}
                      className="rounded text-[#C4121A] focus:ring-[#C4121A]"
                    />
                    <span className="font-bold text-slate-800">Controlado ISP</span>
                  </label>
                </div>

                {fEsControlado && (
                  <div className="pt-2 border-t border-slate-200">
                    <label className="block font-bold text-purple-900 mb-1">
                      Tipo de Controlado (Receta Retenida / Libro ISP)
                    </label>
                    <select
                      value={fTipoControlado}
                      onChange={(e) => setFTipoControlado(e.target.value as TipoControlISP)}
                      className="w-full rounded-lg border border-purple-300 bg-white px-3 py-1.5 text-purple-900 focus:outline-none"
                    >
                      <option value="PSICOTROPICO">Psicotrópico (D.S. 405 ISP - Receta Retenida)</option>
                      <option value="ESTUPEFACIENTE">Estupefaciente (D.S. 404 ISP - Vale Oficial)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Botones de Acción */}
              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setModalAbierto(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-5 py-2 font-black text-white shadow-md hover:bg-[#9E0E15]"
                >
                  <Save size={15} />
                  <span>{medicamentoEditando ? "Guardar Cambios" : "Crear Medicamento"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* MODAL: CONFIRMAR ELIMINACIÓN DE MEDICAMENTO                                    */}
      {/* ============================================================================== */}
      {modalEliminarAbierto && medicamentoEliminar && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-[#C4121A]">
                <AlertTriangle size={24} />
              </span>
              <div>
                <h4 className="text-base font-black text-slate-900">
                  ¿Eliminar Producto del Catálogo?
                </h4>
                <p className="text-xs text-slate-500">
                  Esta acción dará de baja el producto y sus lotes
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-700 mb-4">
              Está a punto de eliminar definitivamente el medicamento{" "}
              <strong>"{medicamentoEliminar.nombre_generico} {medicamentoEliminar.concentracion}"</strong> ({medicamentoEliminar.codigo_cenabast}) del arsenal activo del CESFAM.
            </p>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 text-xs">
              <button
                type="button"
                onClick={() => setModalEliminarAbierto(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 font-bold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={ejecutarEliminar}
                className="flex items-center gap-1.5 rounded-xl bg-red-600 px-5 py-2 font-black text-white shadow hover:bg-red-700"
              >
                <Trash2 size={15} />
                <span>Confirmar y Eliminar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* MODAL: VISTA RÁPIDA DE LOTES Y BAJA / DEVOLUCIÓN FEFO (RF-05 / RF-07)          */}
      {/* ============================================================================== */}
      {medicamentoLotesActivo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-lotes"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#F5C2C6] bg-[#FDF2F2]">
                  {obtenerVisualFormaFarmaceutica(medicamentoLotesActivo.forma_farmaceutica).icono}
                </div>
                <div>
                  <h3 id="titulo-modal-lotes" className="text-lg font-black text-[#1C0D0F]">
                    Lotes y Vencimientos · {medicamentoLotesActivo.nombre_generico}{" "}
                    {medicamentoLotesActivo.concentracion}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {medicamentoLotesActivo.forma_farmaceutica} · {medicamentoLotesActivo.codigo_cenabast} · Ordenados por fecha de vencimiento (FEFO)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMedicamentoLotesId(null);
                  setLoteEnProcesoBaja(null);
                }}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Cerrar detalle de lotes"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#FAF1F2] text-xs font-extrabold uppercase text-[#1C0D0F]">
                    <th className="px-4 py-3">Código Lote</th>
                    <th className="px-3.5 py-3">Ubicación</th>
                    <th className="px-3.5 py-3 text-center">Cantidad</th>
                    <th className="px-3.5 py-3">Vencimiento y Estado</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {[...medicamentoLotesActivo.lotes]
                    .sort((a, b) => a.dias_para_vencer - b.dias_para_vencer)
                    .map((lote) => {
                      const vencido = lote.dias_para_vencer <= 0;
                      const proximoAVencer = !vencido && lote.dias_para_vencer <= 90;
                      const dadoDeBaja =
                        lote.stock_total === 0 &&
                        (lote.estado_lote === "CUARENTENA" || lote.estado_lote === "EN_DEVOLUCION");
                      const requiereAccion = (vencido || proximoAVencer) && lote.stock_total > 0;

                      return (
                        <tr key={lote.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3.5 font-mono font-bold text-slate-900">
                            {lote.numero_lote}
                          </td>
                          <td className="px-3.5 py-3.5 text-xs text-slate-700">
                            <span>Bodega: <strong>{lote.stock_bodega} u.</strong></span>
                            <span className="mx-1.5 text-slate-300">|</span>
                            <span>Vitrina: <strong>{lote.stock_vitrina} u.</strong></span>
                          </td>
                          <td className="px-3.5 py-3.5 text-center font-mono font-black text-slate-900">
                            {lote.stock_total} u.
                          </td>
                          <td className="px-3.5 py-3.5">
                            <p className="font-mono text-xs font-bold text-slate-800">
                              {formatearFecha(lote.fecha_vencimiento)}
                            </p>
                            <div className="mt-1">
                              {dadoDeBaja ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                                  {lote.estado_lote === "EN_DEVOLUCION"
                                    ? "En devolución CENABAST"
                                    : "Retirado / Baja"}
                                </span>
                              ) : vencido ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-100 px-2.5 py-0.5 text-[11px] font-extrabold text-red-900">
                                  <AlertTriangle size={12} aria-hidden />
                                  Lote Vencido
                                </span>
                              ) : proximoAVencer ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-950">
                                  <AlertTriangle size={12} aria-hidden />
                                  Próximo a Vencer ({lote.dias_para_vencer} días)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                                  <CheckCircle2 size={12} aria-hidden />
                                  Stock Seguro
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            {requiereAccion ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setLoteEnProcesoBaja(lote);
                                  setTipoAccionBaja(
                                    vencido ? "BAJA_VENCIMIENTO" : "DEVOLUCION_PROVEEDOR"
                                  );
                                  setMotivoBajaLote(
                                    vencido
                                      ? "Retiro sanitario a cuarentena por fecha de vencimiento cumplida"
                                      : "Devolución preventiva / canje por vencimiento menor a 90 días"
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C4121A] px-3.5 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#9E0E15]"
                              >
                                <RotateCcw size={13} aria-hidden />
                                <span>Baja / Devolución</span>
                              </button>
                            ) : dadoDeBaja ? (
                              <span className="text-xs font-semibold text-slate-400">Procesado</span>
                            ) : (
                              <span className="text-xs font-semibold text-emerald-700">Habilitado FEFO</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>

            {/* Formulario rápido en un paso para confirmar Baja o Devolución */}
            {loteEnProcesoBaja && (
              <form
                onSubmit={confirmarBajaODevolucionLote}
                className="mt-4 space-y-3 rounded-2xl border-2 border-[#C4121A]/40 bg-[#FDF2F2] p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-black text-[#1C0D0F]">
                    Registrar Baja o Devolución · Lote{" "}
                    <span className="font-mono text-[#C4121A]">{loteEnProcesoBaja.numero_lote}</span> (
                    {loteEnProcesoBaja.stock_total} u.)
                  </p>
                  <button
                    type="button"
                    onClick={() => setLoteEnProcesoBaja(null)}
                    className="font-bold text-slate-500 hover:text-slate-800"
                  >
                    Cancelar
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-bold text-slate-800">Tipo de gestión</label>
                    <select
                      value={tipoAccionBaja}
                      onChange={(e) =>
                        setTipoAccionBaja(
                          e.target.value as "BAJA_VENCIMIENTO" | "DEVOLUCION_PROVEEDOR"
                        )
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold text-slate-900 focus:border-[#C4121A] focus:outline-none"
                    >
                      <option value="BAJA_VENCIMIENTO">Baja sanitaria / Envío a cuarentena</option>
                      <option value="DEVOLUCION_PROVEEDOR">Devolución o canje a CENABAST</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-800">Observación breve</label>
                    <input
                      type="text"
                      required
                      value={motivoBajaLote}
                      onChange={(e) => setMotivoBajaLote(e.target.value)}
                      placeholder="Indique motivo de retiro del lote..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-medium text-slate-900 focus:border-[#C4121A] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#9E0E15]"
                  >
                    <CheckCircle2 size={15} aria-hidden />
                    <span>Confirmar Retiro de {loteEnProcesoBaja.stock_total} u.</span>
                  </button>
                </div>
              </form>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              {esPersonalFarmacia ? (
                <button
                  type="button"
                  onClick={() => {
                    setMostrarFormNuevoLote((prev) => !prev);
                    setNlNumero(
                      `LOT-${medicamentoLotesActivo.codigo_cenabast.slice(-4)}-${Math.floor(
                        100 + Math.random() * 900
                      )}`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-black text-white shadow-xs hover:bg-emerald-800"
                >
                  <PackagePlus size={15} />
                  <span>
                    {mostrarFormNuevoLote
                      ? "Ocultar Recepción de Lote"
                      : "+ Recepcionar Nuevo Lote CENABAST (RF-05)"}
                  </span>
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  setMedicamentoLotesId(null);
                  setLoteEnProcesoBaja(null);
                  setMostrarFormNuevoLote(false);
                }}
                className="rounded-xl border border-slate-300 bg-white px-5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
            </div>

            {mostrarFormNuevoLote && esPersonalFarmacia && (
              <form
                onSubmit={confirmarRecepcionNuevoLote}
                className="mt-4 grid gap-3 rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-4 text-xs sm:grid-cols-3"
              >
                <div className="sm:col-span-3 font-black text-emerald-950">
                  Recepción de Abastecimiento CENABAST · Ingreso directo a Bodega / Vitrina
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">N° de Lote *</label>
                  <input
                    required
                    value={nlNumero}
                    onChange={(e) => setNlNumero(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Fecha Elaboración</label>
                  <input
                    type="date"
                    required
                    value={nlFechaFab}
                    onChange={(e) => setNlFechaFab(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Fecha Vencimiento *</label>
                  <input
                    type="date"
                    required
                    value={nlFechaVenc}
                    onChange={(e) => setNlFechaVenc(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Unidades Bodega</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={nlStockBod}
                    onChange={(e) => setNlStockBod(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 text-center font-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Unidades Vitrina</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={nlStockVit}
                    onChange={(e) => setNlStockVit(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 text-center font-black"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Guía CENABAST</label>
                  <input
                    value={nlGuia}
                    onChange={(e) => setNlGuia(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    className="rounded-xl bg-emerald-700 px-5 py-2 font-black text-white hover:bg-emerald-800"
                  >
                    Guardar Lote en Inventario y Kardex
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {modalCategoriaAbierto && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-black text-slate-900">
                Nueva Categoría Farmacológica (RF-03)
              </h3>
              <button type="button" onClick={() => setModalCategoriaAbierto(false)}>
                <X size={20} />
              </button>
            </div>
            <form onSubmit={guardarNuevaCategoria} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Código Categoría</label>
                <input
                  placeholder="Ej: CAT-ENDOCRINO"
                  value={catCodigo}
                  onChange={(e) => setCatCodigo(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Nombre de la Categoría *</label>
                <input
                  required
                  placeholder="Ej: Endocrinología y Metabolismo APS"
                  value={catNombre}
                  onChange={(e) => setCatNombre(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Descripción</label>
                <textarea
                  rows={2}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCategoriaAbierto(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#C4121A] px-4 py-2 font-black text-white"
                >
                  Crear Categoría
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
