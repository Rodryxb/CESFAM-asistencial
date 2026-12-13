import React from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Lock,
  PackagePlus,
  Snowflake,
} from "lucide-react";
import {
  BadgeSanitario,
  EstadoStock,
  FilaVigilancia,
  RECINTOS,
  RecintoId,
} from "../../data/dashboardMock";

export type FiltroTablaVigilancia = "PRIORITARIOS" | "QUIEBRES_CRITICOS" | "FEFO" | "TODOS";

interface Props {
  filas: FilaVigilancia[];
  recinto: RecintoId;
  filtro: FiltroTablaVigilancia;
  onCambiarFiltro: (f: FiltroTablaVigilancia) => void;
  onSolicitarReposicion: (fila: FilaVigilancia) => void;
}

/** Condiciones especiales discretas y legibles (sin saturar la fila). */
const CONDICION_DISCRETA_CFG: Partial<
  Record<BadgeSanitario, { label: string; icon?: React.ReactNode; clase: string }>
> = {
  ESTUPEFACIENTE: {
    label: "Controlado ISP",
    icon: <Lock size={11} aria-hidden />,
    clase: "bg-purple-50 text-purple-800 border-purple-200",
  },
  PSICOTROPICO: {
    label: "Controlado ISP",
    icon: <Lock size={11} aria-hidden />,
    clase: "bg-purple-50 text-purple-800 border-purple-200",
  },
  CADENA_FRIO: {
    label: "Cadena de frío",
    icon: <Snowflake size={11} aria-hidden />,
    clase: "bg-sky-50 text-sky-800 border-sky-200",
  },
  GES: {
    label: "GES",
    clase: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export const EstadoStockBadge: React.FC<{
  estado: EstadoStock;
  diasCaducidad: number;
  quiebreLocal?: "SAPU";
}> = ({ estado, diasCaducidad, quiebreLocal }) => {
  const esCritico = estado === "QUIEBRE" || estado === "CRITICO" || !!quiebreLocal;
  const esProximoVencer = !esCritico && (estado === "POR_VENCER" || (diasCaducidad > 0 && diasCaducidad < 90));

  if (esCritico) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-100 px-3 py-1 text-xs font-extrabold text-red-900">
        <AlertTriangle size={13} className="text-[#C4121A]" aria-hidden />
        <span>Crítico</span>
      </span>
    );
  }

  if (esProximoVencer) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-950">
        <CalendarClock size={13} className="text-amber-700" aria-hidden />
        <span>Próximo a vencer</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
      <CheckCircle2 size={13} className="text-emerald-600" aria-hidden />
      <span>Seguro</span>
    </span>
  );
};

export const VigilanciaStockTable: React.FC<Props> = ({
  filas,
  recinto,
  filtro,
  onCambiarFiltro,
  onSolicitarReposicion,
}) => {
  const cfgRecinto = RECINTOS.find((r) => r.id === recinto) ?? RECINTOS[0];

  const conteoCriticos = filas.filter(
    (f) => f.estado === "QUIEBRE" || f.estado === "CRITICO" || !!f.quiebreLocal
  ).length;
  const conteoFefo = filas.filter(
    (f) => f.diasCaducidad > 0 && f.diasCaducidad < 90 && f.total > 0
  ).length;

  const filasVisibles = filas.filter((f, idx) => {
    if (filtro === "PRIORITARIOS") return idx < 6;
    if (filtro === "QUIEBRES_CRITICOS") {
      return f.estado === "QUIEBRE" || f.estado === "CRITICO" || !!f.quiebreLocal;
    }
    if (filtro === "FEFO") return f.diasCaducidad > 0 && f.diasCaducidad < 90 && f.total > 0;
    return true;
  });

  const tabs: { id: FiltroTablaVigilancia; label: string }[] = [
    { id: "PRIORITARIOS", label: "Prioritarios" },
    { id: "QUIEBRES_CRITICOS", label: `Críticos (${conteoCriticos})` },
    { id: "FEFO", label: `Por vencer (${conteoFefo})` },
    { id: "TODOS", label: `Todos (${filas.length})` },
  ];

  return (
    <section
      aria-labelledby="titulo-vigilancia-fefo"
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="titulo-vigilancia-fefo" className="text-lg font-black text-[#1C0D0F]">
            Vigilancia de Stock y Vencimientos
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
            Los medicamentos más urgentes aparecen primero para facilitar su reposición
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filtrar medicamentos"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1"
        >
          {tabs.map((t) => {
            const activo = filtro === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                type="button"
                aria-selected={activo}
                onClick={() => onCambiarFiltro(t.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                  activo
                    ? "bg-[#C4121A] text-white shadow-sm"
                    : "text-slate-700 hover:bg-white hover:text-[#1C0D0F]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-[#FAF1F2] text-xs font-extrabold uppercase tracking-wide text-[#1C0D0F]">
              <th className="px-4 py-3">Medicamento</th>
              <th className="px-3.5 py-3">Lote FEFO y Vencimiento</th>
              <th className="px-3.5 py-3 text-center">Stock ({cfgRecinto.colA} / {cfgRecinto.colB})</th>
              <th className="px-3.5 py-3">Estado</th>
              <th className="px-4 py-3 text-right">Acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {filasVisibles.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-sm font-medium text-slate-500">
                  No hay medicamentos en este filtro para el recinto seleccionado.
                </td>
              </tr>
            ) : (
              filasVisibles.map((f) => {
                const esQuiebre = f.estado === "QUIEBRE" || !!f.quiebreLocal;
                const esUrgente = esQuiebre || f.estado === "CRITICO";
                const caducaPronto = f.diasCaducidad > 0 && f.diasCaducidad < 90;

                // Mostrar condiciones especiales de forma limpia y sin duplicados
                const etiquetasUnicas = f.badges
                  .map((b) => CONDICION_DISCRETA_CFG[b])
                  .filter(
                    (cfg, idx, arr): cfg is NonNullable<typeof cfg> =>
                      Boolean(cfg) && arr.findIndex((x) => x?.label === cfg?.label) === idx
                  );

                return (
                  <tr
                    key={f.med.id}
                    className={`transition-colors ${
                      esQuiebre ? "bg-red-50/40 hover:bg-red-50/70" : "hover:bg-slate-50/80"
                    }`}
                  >
                    <td className="px-4 py-3.5 align-middle">
                      <p className="font-extrabold text-[#1C0D0F]">
                        {f.med.nombre_generico}{" "}
                        <span className="font-semibold text-slate-600">{f.med.concentracion}</span>
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span>{f.med.forma_farmaceutica}</span>
                        {etiquetasUnicas.map((et) => (
                          <span
                            key={et.label}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${et.clase}`}
                          >
                            {et.icon}
                            <span>{et.label}</span>
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 align-middle">
                      <p className="font-mono text-xs font-bold text-slate-800">{f.loteFefo}</p>
                      <p
                        className={`mt-0.5 text-xs font-semibold ${
                          f.diasCaducidad < 30
                            ? "text-[#C4121A]"
                            : caducaPronto
                            ? "text-amber-800"
                            : "text-slate-500"
                        }`}
                      >
                        Vence: {f.fechaCaducidad}
                      </p>
                    </td>

                    <td className="px-3.5 py-3.5 align-middle text-center">
                      <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                        <span>
                          <span className="text-slate-500">{cfgRecinto.colA}:</span>{" "}
                          <strong className="font-extrabold text-slate-900">{f.stockA}</strong>
                        </span>
                        <span className="text-slate-300">|</span>
                        <span>
                          <span className="text-slate-500">{cfgRecinto.colB}:</span>{" "}
                          <strong
                            className={`font-extrabold ${
                              f.stockB === 0 ? "text-[#C4121A]" : "text-slate-900"
                            }`}
                          >
                            {f.stockB}
                          </strong>
                        </span>
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 align-middle whitespace-nowrap">
                      <EstadoStockBadge
                        estado={f.estado}
                        diasCaducidad={f.diasCaducidad}
                        quiebreLocal={f.quiebreLocal}
                      />
                    </td>

                    <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSolicitarReposicion(f)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-sm transition ${
                          esUrgente
                            ? "bg-[#C4121A] text-white hover:bg-[#9E0E15]"
                            : "border border-[#C4121A]/50 bg-white text-[#C4121A] hover:bg-[#FDF2F2]"
                        }`}
                      >
                        <PackagePlus size={14} aria-hidden />
                        <span>{esUrgente ? "Reponer" : "Solicitar"}</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
