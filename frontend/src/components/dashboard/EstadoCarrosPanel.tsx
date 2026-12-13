import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Pill,
  ShieldCheck,
  Siren,
  Stethoscope,
} from "lucide-react";
import { CarroClinicoDashboard, TipoCarro } from "../../data/dashboardMock";

interface Props {
  carros: CarroClinicoDashboard[];
  pedidosEnTransito: number;
  onGestionarCarros: (destino?: "BODEGA" | "PARO" | "UNIDOSIS") => void;
}

const ICONO_TIPO: Record<TipoCarro, React.ReactNode> = {
  PARO: <Siren size={18} className="text-[#C4121A]" aria-hidden />,
  UNIDOSIS: <Pill size={18} className="text-sky-700" aria-hidden />,
  PROCEDIMIENTOS: <Stethoscope size={18} className="text-emerald-700" aria-hidden />,
  CURACIONES: <ShieldCheck size={18} className="text-amber-700" aria-hidden />,
};

const DESTINO_CARRO: Record<TipoCarro, "BODEGA" | "PARO" | "UNIDOSIS"> = {
  PARO: "PARO",
  UNIDOSIS: "UNIDOSIS",
  PROCEDIMIENTOS: "BODEGA",
  CURACIONES: "BODEGA",
};

export const EstadoCarrosPanel: React.FC<Props> = ({
  carros,
  pedidosEnTransito,
  onGestionarCarros,
}) => {
  return (
    <section
      aria-labelledby="titulo-estado-carros"
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="titulo-estado-carros" className="text-lg font-black text-[#1C0D0F]">
            Estado Carros Clínicos
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
            {pedidosEnTransito > 0
              ? `${carros.length} carros supervisados · ${pedidosEnTransito} reposición en camino`
              : `${carros.length} carros supervisados en el establecimiento`}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {carros.map((carro) => {
          const requiereReposicion = carro.estado !== "OPERATIVO";

          return (
            <div
              key={carro.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                requiereReposicion
                  ? "border-amber-300 bg-amber-50/50"
                  : "border-slate-200 bg-slate-50/60 hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-xs">
                  {ICONO_TIPO[carro.tipo]}
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-extrabold text-[#1C0D0F]">
                    {carro.nombre}
                  </h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-medium text-slate-600">{carro.ubicacion}</span>
                    <span className="text-slate-300">·</span>
                    {requiereReposicion ? (
                      <span className="inline-flex items-center gap-1 font-bold text-amber-900">
                        <AlertTriangle size={12} className="text-amber-700" aria-hidden />
                        Faltan insumos
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-800">
                        <CheckCircle2 size={12} className="text-emerald-600" aria-hidden />
                        Completo y operativo
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onGestionarCarros(DESTINO_CARRO[carro.tipo])}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold shadow-xs transition shrink-0 ${
                  requiereReposicion
                    ? "bg-[#C4121A] text-white hover:bg-[#9E0E15]"
                    : "border border-[#C4121A]/40 bg-white text-[#C4121A] hover:bg-[#FDF2F2]"
                }`}
              >
                <span>{requiereReposicion ? "Solicitar reposición" : "Ver carro"}</span>
                <ArrowRight size={13} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
