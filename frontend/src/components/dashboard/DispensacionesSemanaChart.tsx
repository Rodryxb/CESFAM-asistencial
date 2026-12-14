import React, { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { RegistroDispensacion } from "../../data/demo";
import {
  obtenerSerieDispensaciones,
  obtenerSerieSemanal,
  PeriodoId,
  PuntoSerie,
  RecintoId,
  totalPunto,
} from "../../data/dashboardMock";

interface Props {
  recinto: RecintoId;
  periodo: PeriodoId;
  dispensacionesReales?: RegistroDispensacion[];
}

export const DispensacionesSemanaChart: React.FC<Props> = ({
  recinto,
  periodo,
  dispensacionesReales,
}) => {
  const [indiceActivo, setIndiceActivo] = useState<number | null>(null);

  const puntos: PuntoSerie[] = useMemo(() => {
    if (dispensacionesReales && dispensacionesReales.length > 0) {
      const hoy = new Date();
      const diasNombres = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
      const diasLargos = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
      const serie7d: PuntoSerie[] = [];
      for (let offset = 6; offset >= 0; offset--) {
        const d = new Date(hoy.getTime() - offset * 86400000);
        const iso = d.toISOString().slice(0, 10);
        let cronicos = 0;
        let ges = 0;
        let morbilidad = 0;
        dispensacionesReales.forEach((disp) => {
          if ((disp.fechaHora || "").slice(0, 10) === iso) {
            const p = (disp.programa || "").toLowerCase();
            if (p.includes("ges")) ges += 1;
            else if (p.includes("crónic") || p.includes("cronic") || p.includes("cardio")) cronicos += 1;
            else morbilidad += 1;
          }
        });
        serie7d.push({
          clave: iso,
          etiqueta: diasNombres[d.getDay()],
          etiquetaLarga: `${diasLargos[d.getDay()]} ${iso}`,
          cronicos,
          ges,
          morbilidad,
          urgencia: 0,
        });
      }
      if (serie7d.some((pt) => totalPunto(pt) > 0)) {
        return serie7d;
      }
    }
    return periodo === "HOY"
      ? obtenerSerieSemanal(recinto)
      : obtenerSerieDispensaciones(recinto, periodo);
  }, [dispensacionesReales, periodo, recinto]);

  const totales = puntos.map(totalPunto);
  const sumaTotal = totales.reduce((a, b) => a + b, 0);
  const promedio = puntos.length > 0 ? Math.round(sumaTotal / puntos.length) : 0;
  const maxValor = Math.max(...totales, 1);
  const techoEscala = Math.ceil(maxValor * 1.15);
  const ALTURA_PISTA_PX = 164;

  const tituloGrafico =
    periodo === "MES"
      ? "Dispensaciones del Mes"
      : periodo === "7D"
      ? "Dispensaciones · Últimos 7 Días"
      : "Dispensaciones de la Semana";

  const subtituloGrafico =
    periodo === "MES"
      ? "Comparación simple de entregas realizadas cada semana"
      : "Entregas realizadas por día en ventanilla";

  const puntoActivo = indiceActivo !== null ? puntos[indiceActivo] : null;

  return (
    <section
      aria-labelledby="titulo-grafico-dispensaciones"
      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="titulo-grafico-dispensaciones" className="text-lg font-black text-[#1C0D0F]">
            {tituloGrafico}
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-600">{subtituloGrafico}</p>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#F5C2C6] bg-[#FDF2F2] px-3 py-1.5 text-xs font-extrabold text-[#9E0E15]">
          <BarChart3 size={14} aria-hidden />
          <span>{sumaTotal.toLocaleString("es-CL")} entregas</span>
        </span>
      </div>

      {/* Área limpia del gráfico con guías suaves y barras proporcionadas */}
      <div
        className="rounded-2xl border border-slate-200/80 bg-slate-50/70 px-4 pt-6 pb-4"
        role="img"
        aria-label={`${tituloGrafico}. Total ${sumaTotal} entregas, promedio ${promedio}.`}
        onMouseLeave={() => setIndiceActivo(null)}
      >
        <div
          className="relative flex items-end justify-between gap-3 sm:gap-4"
          style={{ height: `${ALTURA_PISTA_PX + 28}px` }}
        >
          {/* Guías horizontales discretas para facilitar la comparación visual */}
          {[0.25, 0.5, 0.75].map((frac) => (
            <div
              key={frac}
              aria-hidden
              className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-slate-200"
              style={{ bottom: `${Math.round(ALTURA_PISTA_PX * frac)}px` }}
            />
          ))}

          {puntos.map((p, idx) => {
            const tot = totales[idx];
            const alturaPx = Math.max(14, Math.round((tot / techoEscala) * ALTURA_PISTA_PX));
            const activo = indiceActivo === idx;
            const esHoy = idx === puntos.length - 1 && periodo === "HOY";
            const esMaximo = tot === maxValor;

            return (
              <button
                key={p.clave}
                type="button"
                onMouseEnter={() => setIndiceActivo(idx)}
                onFocus={() => setIndiceActivo(idx)}
                onBlur={() => setIndiceActivo(null)}
                aria-label={`${p.etiquetaLarga}: ${tot} entregas`}
                className="group relative z-10 flex flex-1 flex-col items-center justify-end focus:outline-none"
              >
                <span
                  className={`mb-1.5 text-sm font-black transition-transform ${
                    activo || esHoy ? "scale-105 text-[#C4121A]" : "text-slate-900"
                  }`}
                >
                  {tot}
                </span>
                <div
                  className={`w-full max-w-[48px] rounded-t-xl transition-all ${
                    activo
                      ? "bg-[#9E0E15] ring-2 ring-[#C4121A]/30 shadow-md"
                      : esHoy || esMaximo
                      ? "bg-[#C4121A] shadow-sm"
                      : "bg-[#E04F56] group-hover:bg-[#C4121A]"
                  }`}
                  style={{ height: `${alturaPx}px` }}
                />
              </button>
            );
          })}
        </div>

        {/* Eje inferior limpio */}
        <div className="mt-2.5 flex justify-between gap-3 sm:gap-4 border-t border-slate-200 pt-2.5">
          {puntos.map((p, idx) => {
            const esHoy = idx === puntos.length - 1 && periodo === "HOY";
            return (
              <div key={p.clave} className="flex-1 text-center">
                <span
                  className={`text-xs ${
                    indiceActivo === idx || esHoy
                      ? "font-extrabold text-[#C4121A]"
                      : "font-bold text-slate-700"
                  }`}
                >
                  {p.etiqueta}
                  {esHoy ? " (Hoy)" : ""}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pie de gráfico sencillo */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        {puntoActivo ? (
          <p className="font-semibold text-slate-800">
            <strong>{puntoActivo.etiquetaLarga}:</strong> {totalPunto(puntoActivo)} entregas (
            {puntoActivo.cronicos} crónicos · {puntoActivo.ges} GES · {puntoActivo.morbilidad} morbilidad)
          </p>
        ) : (
          <p>
            Promedio:{" "}
            <strong className="font-bold text-slate-900">
              {promedio.toLocaleString("es-CL")}{" "}
              {periodo === "MES" ? "entregas por semana" : "entregas por día"}
            </strong>
          </p>
        )}
        {!puntoActivo && (
          <span className="text-slate-500">Toque una barra para ver el detalle</span>
        )}
      </div>
    </section>
  );
};
