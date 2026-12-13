import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Boxes,
  FileSpreadsheet,
  LayoutGrid,
  Pill,
  Search,
  UserRound,
  X,
} from "lucide-react";
import {
  menorDiasMed,
  PERMISOS_VISTA,
  programarFiltroNavegacion,
  stockTotalMed,
  useMedicamentos,
  Vista,
} from "../data/demo";
import { CodigoRolRBAC } from "../types/cesfam";

interface ResultadoBusqueda {
  id: string;
  categoria: "Módulo" | "Medicamento / Lote" | "Paciente / Receta" | "Solicitud de Stock";
  titulo: string;
  subtitulo: string;
  badge?: string;
  vistaDestino: Vista;
  queryFiltro?: string;
}

const MODULOS_BUSCABLES: { vista: Vista; titulo: string; subtitulo: string; tags: string }[] = [
  { vista: "inicio", titulo: "Inicio · Panel Principal", subtitulo: "Tarjetas de módulos, Asistente IA y Descargas Rápidas", tags: "home inicio panel descargas pdf excel zip" },
  { vista: "dashboard", titulo: "Reportes y Dashboard", subtitulo: "KPIs operacionales, alertas FEFO y predicción 90 días", tags: "kpi alertas fefo vencimiento prediccion cenabast" },
  { vista: "dispensacion", titulo: "Entrega de Medicamentos", subtitulo: "Dispensación gratuita a pacientes y terceros autorizados", tags: "dispensar entregar receta paciente tercero ley 20584" },
  { vista: "programas", titulo: "Programas GES y Crónicos", subtitulo: "Control de cuotas mensuales, FONASA y HL7 FHIR", tags: "ges auge cronicos fonasa cuotas fhir" },
  { vista: "inventario", titulo: "Consulta de Stock", subtitulo: "Catálogo completo, bodega, vitrina y lotes FEFO", tags: "stock catalogo inventario bodega vitrina lotes" },
  { vista: "carros", titulo: "Solicitud de Stock", subtitulo: "Bodega Central, Carro de Paro y Carro Unidosis", tags: "carro paro unidosis bodega reponer solicitar" },
  { vista: "reportes_stock", titulo: "Reporte y Solicitud de Stock", subtitulo: "Historial consolidado de órdenes con PDF y Excel .xlsx", tags: "reportes historial ordenes solicitudes excel pdf" },
  { vista: "productos", titulo: "Productos para Recetar", subtitulo: "Arsenal farmacológico y disponibilidad para prescripción", tags: "arsenal prescribir recetar productos" },
  { vista: "registros", titulo: "Registros y Auditoría", subtitulo: "Historial de recetas, Kardex ALCOA+ y Libro ISP", tags: "registros kardex alcoa auditoria libro isp" },
  { vista: "qf", titulo: "Panel Químico Farmacéutico", subtitulo: "Controlados ISP, Cadena de Frío 2-8°C y Mermas/Cuarentena", tags: "qf quimico controlados psicotropicos frio mermas bajas" },
  { vista: "admin", titulo: "Configuración y Admin", subtitulo: "Usuarios, roles RBAC, respaldos SHA-256 e identidad CESFAM", tags: "admin usuarios roles rbac respaldo configuracion" },
];

interface Props {
  rol: CodigoRolRBAC;
  setVista: (v: Vista) => void;
}

export const BuscadorGlobalCesfam: React.FC<Props> = ({ rol, setVista }) => {
  const { meds, pacientes, solicitudesStock } = useMedicamentos();
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [indiceActivo, setIndiceActivo] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const permitidas = PERMISOS_VISTA[rol] ?? [];
  const puedeVerPacientes = permitidas.includes("dispensacion") || permitidas.includes("programas");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setAbierto((prev) => !prev);
      } else if (e.key === "Escape" && abierto) {
        setAbierto(false);
      }
    };
    const onCustomOpen = () => setAbierto(true);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("cesfam_abrir_buscador_global", onCustomOpen);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("cesfam_abrir_buscador_global", onCustomOpen);
    };
  }, [abierto]);

  useEffect(() => {
    if (abierto) {
      setConsulta("");
      setIndiceActivo(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [abierto]);

  const resultados = useMemo<ResultadoBusqueda[]>(() => {
    const q = consulta.trim().toLowerCase();
    const out: ResultadoBusqueda[] = [];

    // 1. Módulos habilitados para el rol
    for (const m of MODULOS_BUSCABLES) {
      if (!permitidas.includes(m.vista)) continue;
      if (
        !q ||
        m.titulo.toLowerCase().includes(q) ||
        m.subtitulo.toLowerCase().includes(q) ||
        m.tags.includes(q)
      ) {
        out.push({
          id: `mod-${m.vista}`,
          categoria: "Módulo",
          titulo: m.titulo,
          subtitulo: m.subtitulo,
          vistaDestino: m.vista,
        });
      }
    }

    // 2. Medicamentos y Lotes FEFO
    if (permitidas.includes("inventario") || permitidas.includes("productos")) {
      const destinoMed: Vista = permitidas.includes("inventario") ? "inventario" : "productos";
      for (const med of meds) {
        const loteMatch = med.lotes.find((l) => l.numero_lote.toLowerCase().includes(q));
        const coincide =
          !q ||
          med.nombre_generico.toLowerCase().includes(q) ||
          med.codigo_cenabast.toLowerCase().includes(q) ||
          med.concentracion.toLowerCase().includes(q) ||
          Boolean(loteMatch);
        if (!coincide) continue;
        const tot = stockTotalMed(med);
        const minD = menorDiasMed(med);
        out.push({
          id: `med-${med.id}`,
          categoria: "Medicamento / Lote",
          titulo: `${med.nombre_generico} ${med.concentracion}`,
          subtitulo: loteMatch
            ? `Cód. ${med.codigo_cenabast} · Lote ${loteMatch.numero_lote} (vence ${loteMatch.fecha_vencimiento})`
            : `Cód. ${med.codigo_cenabast} · ${med.forma_farmaceutica} · Próx. vence en ${minD}d`,
          badge: `${tot} u.`,
          vistaDestino: destinoMed,
          queryFiltro: loteMatch ? loteMatch.numero_lote : med.nombre_generico,
        });
        if (!q && out.filter((x) => x.categoria === "Medicamento / Lote").length >= 3) break;
      }
    }

    // 3. Pacientes y Recetas (solo roles clínicos de farmacia con acceso por Ley 20.584)
    if (puedeVerPacientes && q.length >= 2) {
      const destinoPac: Vista = permitidas.includes("dispensacion") ? "dispensacion" : "programas";
      for (const pac of pacientes) {
        const recMatch = pac.recetas.find((r) => r.id.toLowerCase().includes(q));
        const rutClean = pac.rut.replace(/[.-]/g, "").toLowerCase();
        const qClean = q.replace(/[.-]/g, "");
        if (
          pac.nombre.toLowerCase().includes(q) ||
          pac.rut.toLowerCase().includes(q) ||
          rutClean.includes(qClean) ||
          Boolean(recMatch)
        ) {
          out.push({
            id: `pac-${pac.rut}`,
            categoria: "Paciente / Receta",
            titulo: `${pac.nombre} (${pac.rut})`,
            subtitulo: recMatch
              ? `Receta ${recMatch.id} · ${recMatch.programa} · ${pac.tramo}`
              : `${pac.tramo} · ${pac.recetas.length} receta(s) vigente(s)`,
            badge: pac.tramo,
            vistaDestino: destinoPac,
            queryFiltro: pac.rut,
          });
        }
      }
    }

    // 4. Solicitudes de Stock
    if (permitidas.includes("reportes_stock") && q.length >= 2) {
      for (const sol of solicitudesStock) {
        if (
          sol.id.toLowerCase().includes(q) ||
          sol.unidadDestino.toLowerCase().includes(q) ||
          sol.solicitanteNombre.toLowerCase().includes(q)
        ) {
          out.push({
            id: `sol-${sol.id}`,
            categoria: "Solicitud de Stock",
            titulo: `${sol.id} · ${sol.unidadDestino}`,
            subtitulo: `${sol.solicitanteNombre} · ${sol.fechaHora} · ${sol.prioridadOEstado}`,
            badge: `${sol.totalUnidades} u.`,
            vistaDestino: "reportes_stock",
            queryFiltro: sol.id,
          });
        }
      }
    }

    return out.slice(0, 14);
  }, [consulta, permitidas, puedeVerPacientes, meds, pacientes, solicitudesStock]);

  useEffect(() => {
    setIndiceActivo(0);
  }, [consulta]);

  const seleccionar = (item: ResultadoBusqueda) => {
    if (item.queryFiltro) {
      programarFiltroNavegacion({
        vistaDestino: item.vistaDestino,
        query: item.queryFiltro,
        timestamp: Date.now(),
      });
    }
    setVista(item.vistaDestino);
    setAbierto(false);
  };

  if (!abierto) return null;

  const iconoCategoria = (cat: ResultadoBusqueda["categoria"]) => {
    if (cat === "Módulo") return <LayoutGrid size={15} className="text-[#C4121A]" aria-hidden />;
    if (cat === "Medicamento / Lote") return <Boxes size={15} className="text-blue-700" aria-hidden />;
    if (cat === "Paciente / Receta") return <UserRound size={15} className="text-emerald-700" aria-hidden />;
    return <FileSpreadsheet size={15} className="text-teal-700" aria-hidden />;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-16 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador global del sistema CESFAM"
      onClick={() => setAbierto(false)}
    >
      <div
        className="buscador-global-modal w-full max-w-2xl overflow-hidden rounded-2xl border-2 border-[#C4121A]/35 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barra de entrada */}
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5">
          <Search size={19} className="shrink-0 text-[#C4121A]" aria-hidden />
          <input
            ref={inputRef}
            type="text"
            value={consulta}
            onChange={(e) => setConsulta(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndiceActivo((i) => Math.min(resultados.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndiceActivo((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter" && resultados[indiceActivo]) {
                e.preventDefault();
                seleccionar(resultados[indiceActivo]);
              }
            }}
            placeholder={
              puedeVerPacientes
                ? "Buscar medicamento, código CENABAST, lote, RUT paciente, receta o módulo..."
                : "Buscar medicamento, código CENABAST, lote, folio de solicitud o módulo..."
            }
            className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setAbierto(false)}
            aria-label="Cerrar buscador global"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Lista de resultados */}
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {resultados.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-slate-500">
              <Pill size={24} className="text-slate-300" aria-hidden />
              <p className="text-sm font-bold text-slate-700">
                Sin coincidencias para "{consulta}"
              </p>
              <p className="text-xs">
                Prueba con otro nombre de fármaco, código CENABAST, lote, RUT o nombre de módulo.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {resultados.map((item, idx) => {
                const activo = idx === indiceActivo;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setIndiceActivo(idx)}
                      onClick={() => seleccionar(item)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition cursor-pointer ${
                        activo
                          ? "bg-red-50 text-[#1C0D0F] ring-1 ring-[#C4121A]/40"
                          : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white">
                          {iconoCategoria(item.categoria)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-black text-slate-900">
                              {item.titulo}
                            </p>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-slate-600">
                              {item.categoria}
                            </span>
                          </div>
                          <p className="truncate text-xs font-medium text-slate-600">
                            {item.subtitulo}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {item.badge && (
                          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs font-extrabold text-slate-700">
                            {item.badge}
                          </span>
                        )}
                        <ArrowRight
                          size={15}
                          className={activo ? "text-[#C4121A]" : "text-slate-400"}
                          aria-hidden
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Pie informativo de atajos */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] font-semibold text-slate-500">
          <span>↑↓ Navegar · Enter Abrir · Esc Cerrar</span>
          <span>Resultados filtrados automáticamente según rol RBAC ({rol})</span>
        </div>
      </div>
    </div>
  );
};
