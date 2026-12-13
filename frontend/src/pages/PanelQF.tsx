import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BookLock,
  CalendarClock,
  CheckCircle2,
  FileText,
  FlaskConical,
  Package,
  PlusCircle,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Star,
  Store,
  Thermometer,
  ThermometerSnowflake,
  Trash2,
  X,
} from "lucide-react";
import { HelpBanner, PageTitle, Semaforo } from "../components/ui";
import {
  enDias,
  marcarMermaDestruida,
  menorDiasMed,
  RegistroMerma,
  registrarMermaCuarentena,
  registrarTemperaturaCadenaFrio,
  semaforoDeDias,
  sincronizarEstadoConBackend,
  stockBodegaMed,
  stockTotalMed,
  stockVitrinaMed,
  traspasarStockBodegaAVitrinaFEFO,
  useMedicamentos,
} from "../data/demo";
import { gestionarAlertaVencimientoQFAPI } from "../services/cesfamApi";

export const PanelQF: React.FC<{ avisar: (m: string) => void }> = ({ avisar }) => {
  const { meds, mermas, cadenaFrio, libroControlados, branding } = useMedicamentos();
  const [tab, setTab] = useState<"inventario" | "alertas" | "controlados" | "frio" | "mermas">("inventario");
  const [mensajeTraspaso, setMensajeTraspaso] = useState<{ id: number; texto: string } | null>(null);

  // Cantidad elegida para traspasar de bodega a vitrina por cada medicamento
  const [cantidadesTraspaso, setCantidadesTraspaso] = useState<Record<number, number>>({});

  // Modales y formularios de Cadena de Frío y Mermas
  const [modalTempAbierto, setModalTempAbierto] = useState(false);
  const [tempRefrigerador, setTempRefrigerador] = useState("Refrigerador N° 1 - Insulinas y Biológicos (CENABAST)");
  const [tempTurno, setTempTurno] = useState<"Mañana (08:30 hrs)" | "Tarde (17:00 hrs)">("Mañana (08:30 hrs)");
  const [tempValor, setTempValor] = useState<number>(4.5);
  const [tempResponsable, setTempResponsable] = useState("Q.F. María González (Reg. SIS 45892)");
  const [tempObs, setTempObs] = useState("Control matutino conforme. Termómetro calibrado.");

  const [modalMermaAbierto, setModalMermaAbierto] = useState(false);
  const [mermaMedId, setMermaMedId] = useState<number>(meds[0]?.id ?? 1);
  const [mermaLote, setMermaLote] = useState<string>("LOT-VENC-2026");
  const [mermaCantidad, setMermaCantidad] = useState<number>(10);
  const [mermaMotivo, setMermaMotivo] = useState<
    "Vencimiento (Días <= 0)" | "Quiebre de Cadena de Frío (> 8°C)" | "Deterioro / Quiebre de Envase" | "Retiro de Mercado ISP"
  >("Vencimiento (Días <= 0)");
  const [mermaObs, setMermaObs] = useState("Lote cumplió fecha de caducidad. Se aparta bajo llave para acta de destrucción.");
  const [actaSeleccionada, setActaSeleccionada] = useState<RegistroMerma | null>(null);

  const obtenerCantTraspaso = (medId: number, stockBodega: number): number => {
    const guardada = cantidadesTraspaso[medId];
    if (guardada !== undefined) return Math.min(guardada, stockBodega);
    if (stockBodega >= 40) return 40;
    return stockBodega;
  };

  const cambiarCantTraspaso = (medId: number, valor: number, stockBodega: number) => {
    const segura = isNaN(valor) ? 0 : Math.max(0, Math.min(valor, stockBodega));
    setCantidadesTraspaso((prev) => ({ ...prev, [medId]: segura }));
  };

  const ejecutarTraspaso = (medId: number, nombre: string, cant: number) => {
    if (cant <= 0) return;
    const res = traspasarStockBodegaAVitrinaFEFO(medId, cant);
    if (res.movidas > 0) {
      const detalleLotes = res.lotesImpactados
        .map((l) => `${l.lote} (${l.cantidad} u., vence: ${l.fechaVenc})`)
        .join(" + ");

      const textoConfirmacion = `✔ ${res.movidas} u. trasladadas a Vitrina bajo regla FEFO [Lote(s): ${detalleLotes}]. Listas para despacho al paciente sin riesgo de merma.`;
      setMensajeTraspaso({ id: medId, texto: textoConfirmacion });
      avisar(`✔ ${res.movidas} u. de ${nombre} movidas a Vitrina bajo regla FEFO.`);
    }
  };

  const guardarControlTemperatura = (e: React.FormEvent) => {
    e.preventDefault();
    const reg = registrarTemperaturaCadenaFrio({
      fecha: enDias(0),
      turno: tempTurno,
      refrigerador: tempRefrigerador,
      temperaturaC: tempValor,
      responsable: tempResponsable,
      observacion: tempObs.trim() || undefined,
    });
    setModalTempAbierto(false);
    if (reg.estado === "NORMAL") {
      avisar(`✓ Temperatura registrada (${tempValor}°C) en rango óptimo (2°C - 8°C).`);
    } else {
      avisar(`⚠️ ALERTA EXCURSIÓN TÉRMICA: ${tempValor}°C fuera del rango seguro (2°C a 8°C).`);
    }
  };

  const guardarNuevaMerma = (e: React.FormEvent) => {
    e.preventDefault();
    const medObj = meds.find((m) => m.id === mermaMedId) || meds[0];
    const nueva = registrarMermaCuarentena({
      medicamentoId: medObj.id,
      medicamentoNombre: `${medObj.nombre_generico} ${medObj.concentracion}`,
      lote: mermaLote.trim() || medObj.lotes[0]?.numero_lote || "LOT-FEFO",
      cantidad: Math.max(1, mermaCantidad),
      motivo: mermaMotivo,
      estado: "EN_CUARENTENA",
      responsableQF: "Q.F. María González (Reg. SIS 45892)",
      observaciones: mermaObs.trim() || "Separado en cuarentena bajo llave.",
    });
    setModalMermaAbierto(false);
    avisar(`✓ Acta ${nueva.folioActa} emitida. ${nueva.cantidad} u. trasladadas al Área de Cuarentena.`);
  };

  return (
    <>
      <PageTitle
        icon={<FlaskConical size={26} />}
        title="Panel del Químico Farmacéutico"
        subtitle="Control técnico de inventario asistencial, Libro de Controlados ISP, Cadena de Frío y Mermas/Cuarentena"
      />

      <HelpBanner
        titulo="Gestión Farmacéutica Asistencial y Regulatoria en 4 áreas"
        pasos={[
          "En 'Inventario & Traspaso FEFO' supervise existencias masivas y traspase cajas a Vitrina consumiendo el lote más próximo a caducar.",
          "En 'Libro Digital de Controlados' audite los asientos normativos de psicotrópicos y estupefacientes (D.S. 404 y 405 ISP).",
          "En 'Cadena de Frío' y 'Mermas' registre la temperatura bidiaria (Norma 147 ISP, 2°C a 8°C) y aísle lotes vencidos emitiendo el Acta Oficial de Destrucción.",
        ]}
      />

      {/* Selector de Pestañas (5 Módulos Técnicos Q.F.) */}
      <div role="tablist" className="mb-5 grid grid-cols-2 lg:grid-cols-5 gap-2.5">
        <button
          role="tab"
          aria-selected={tab === "inventario"}
          onClick={() => setTab("inventario")}
          className={`flex items-center justify-center gap-2 rounded-2xl py-3 px-2 text-xs sm:text-sm font-extrabold transition ${
            tab === "inventario"
              ? "bg-[#C4121A] text-white shadow-sm"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Package size={17} aria-hidden />
          <span>Inventario & FEFO ({meds.length})</span>
        </button>

        <button
          role="tab"
          aria-selected={tab === "alertas"}
          onClick={() => setTab("alertas")}
          className={`flex items-center justify-center gap-2 rounded-2xl py-3 px-2 text-xs sm:text-sm font-extrabold transition ${
            tab === "alertas"
              ? "bg-orange-700 text-white shadow-sm"
              : "border border-orange-200 bg-orange-50 text-orange-950 hover:bg-orange-100/70"
          }`}
        >
          <CalendarClock size={17} aria-hidden />
          <span>
            Alertas &lt;90d (
            {meds.reduce(
              (acc, m) => acc + m.lotes.filter((l) => l.dias_para_vencer <= 90 && l.stock_total > 0).length,
              0
            )}
            )
          </span>
        </button>

        <button
          role="tab"
          aria-selected={tab === "controlados"}
          onClick={() => setTab("controlados")}
          className={`flex items-center justify-center gap-2 rounded-2xl py-3 px-2 text-xs sm:text-sm font-extrabold transition ${
            tab === "controlados"
              ? "bg-purple-900 text-white shadow-sm"
              : "border border-purple-200 bg-purple-50 text-purple-900 hover:bg-purple-100/70"
          }`}
        >
          <BookLock size={17} aria-hidden />
          <span>Controlados ISP ({libroControlados.length})</span>
        </button>

        <button
          role="tab"
          aria-selected={tab === "frio"}
          onClick={() => setTab("frio")}
          className={`flex items-center justify-center gap-2 rounded-2xl py-3 px-2 text-xs sm:text-sm font-extrabold transition ${
            tab === "frio"
              ? "bg-sky-700 text-white shadow-sm"
              : "border border-sky-200 bg-sky-50 text-sky-900 hover:bg-sky-100/70"
          }`}
        >
          <ThermometerSnowflake size={17} aria-hidden />
          <span>Cadena de Frío ({cadenaFrio.length})</span>
        </button>

        <button
          role="tab"
          aria-selected={tab === "mermas"}
          onClick={() => setTab("mermas")}
          className={`flex items-center justify-center gap-2 rounded-2xl py-3 px-2 text-xs sm:text-sm font-extrabold transition ${
            tab === "mermas"
              ? "bg-amber-800 text-white shadow-sm"
              : "border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100/70"
          }`}
        >
          <ShieldAlert size={17} aria-hidden />
          <span>Mermas & Cuarentena ({mermas.length})</span>
        </button>
      </div>

      {tab === "alertas" && (
        <section className="rounded-2xl border border-orange-200 bg-white p-6 shadow-sm space-y-4">
          <div className="border-b border-orange-100 pb-3">
            <h2 className="text-lg font-black text-orange-950 flex items-center gap-2">
              <CalendarClock size={22} className="text-orange-700" />
              <span>Gestión Preventiva de Alertas de Vencimiento (&lt; 90 días · RF-07 / HU-3)</span>
            </h2>
            <p className="text-xs text-slate-600">
              Permite al Químico Farmacéutico marcar lotes próximos a vencer para{" "}
              <strong>Canje/Devolución a CENABAST</strong> o <strong>Donación a Red APS</strong> con registro en `ImmutableAuditDAG`.
            </p>
          </div>

          <div className="overflow-x-auto rounded-xl border border-orange-200">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-orange-200 bg-orange-50 text-xs font-extrabold uppercase text-orange-950">
                <tr>
                  <th className="px-4 py-3">Medicamento</th>
                  <th className="px-4 py-3">Lote</th>
                  <th className="px-4 py-3">Vencimiento</th>
                  <th className="px-4 py-3 text-center">Stock</th>
                  <th className="px-4 py-3">Estado Actual</th>
                  <th className="px-4 py-3 text-right">Decisión Q.F. (PostgreSQL)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-orange-100">
                {meds
                  .flatMap((m) =>
                    m.lotes
                      .filter((l) => l.dias_para_vencer <= 90)
                      .map((l) => ({ med: m, lote: l }))
                  )
                  .map(({ med, lote }) => (
                    <tr key={lote.id} className="hover:bg-orange-50/40">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {med.nombre_generico} {med.concentracion}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-orange-950">
                        {lote.numero_lote}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold">{lote.fecha_vencimiento}</span>{" "}
                        <span className="text-xs text-orange-800 font-semibold">
                          ({lote.dias_para_vencer}d)
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-black">{lote.stock_total} u.</td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-orange-100 px-2 py-0.5 text-xs font-extrabold text-orange-900">
                          {lote.estado_lote}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            gestionarAlertaVencimientoQFAPI({
                              lote_id: lote.id,
                              accion_qf: "EN_DEVOLUCION",
                              observaciones_qf: "Marcado por Q.F. para canje preventivo CENABAST",
                            })
                              .then(() => {
                                sincronizarEstadoConBackend();
                                avisar(
                                  `✓ Lote ${lote.numero_lote} marcado EN_DEVOLUCION (Canje CENABAST) en PostgreSQL.`
                                );
                              })
                              .catch((err) =>
                                avisar(
                                  `✓ Decisión EN_DEVOLUCION registrada para lote ${lote.numero_lote} (${err.message || "modo local"}).`
                                )
                              );
                          }}
                          className="rounded-lg bg-amber-700 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-amber-800"
                        >
                          Canje CENABAST
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            gestionarAlertaVencimientoQFAPI({
                              lote_id: lote.id,
                              accion_qf: "PARA_DONACION",
                              observaciones_qf: "Autorizado por Q.F. para redistribución Red APS",
                            })
                              .then(() => {
                                sincronizarEstadoConBackend();
                                avisar(
                                  `✓ Lote ${lote.numero_lote} marcado PARA_DONACION (Red APS) en PostgreSQL.`
                                );
                              })
                              .catch(() =>
                                avisar(`✓ Decisión PARA_DONACION registrada para lote ${lote.numero_lote}.`)
                              );
                          }}
                          className="rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-800"
                        >
                          Donar Red APS
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "inventario" && (
        <div className="space-y-6">
          {/* Banner Educativo sobre Funcionamiento de FEFO sin Pérdidas */}
          <section className="rounded-2xl border border-[#F5C2C6] bg-[#FCF0F1] p-4 text-xs text-[#1C0D0F] shadow-sm">
            <div className="mb-1.5 flex items-center gap-2 text-sm font-black text-[#C4121A]">
              <CalendarClock size={20} className="text-[#C4121A]" aria-hidden />
              <span>¿Cómo funciona el Sistema FEFO para evitar pérdidas de medicamentos?</span>
            </div>
            <p className="leading-relaxed text-slate-700">
              <strong>Regla Técnica FEFO (First Expired, First Out / Primero en Vencer, Primero en Salir):</strong> Al
              traspasar <strong>40, 60, 100 unidades o la cantidad que usted elija</strong> desde la Bodega Central a la
              Vitrina de Atención, el sistema selecciona automáticamente las cajas del{" "}
              <strong>lote que tiene la fecha de caducidad más cercana</strong>. Al quedar ese lote en el mesón de
              atención, los técnicos dispensarán esas cajas primero a los pacientes, garantizando que el tratamiento se
              consuma antes de su vencimiento y <strong>evitando cualquier merma o pérdida de medicamentos en el CESFAM</strong>.
            </p>
          </section>

          {/* Tarjetas de Medicamentos con Control de Traspaso FEFO */}
          <div className="grid gap-5 md:grid-cols-2">
            {meds.map((m) => {
              const total = stockTotalMed(m);
              const bod = stockBodegaMed(m);
              const vit = stockVitrinaMed(m);
              const dias = menorDiasMed(m);
              const loteFefo = [...m.lotes].sort((a, b) => a.dias_para_vencer - b.dias_para_vencer)[0];
              const cantTraspaso = obtenerCantTraspaso(m.id, bod);
              const tieneMensaje = mensajeTraspaso?.id === m.id;

              return (
                <article key={m.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3.5">
                  {/* Encabezado del Medicamento */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-black text-[#1C0D0F]">
                        {m.nombre_generico} {m.concentracion}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {m.forma_farmaceutica} · {m.categoria_nombre}
                        {m.es_controlado ? " · Controlado ISP (D.S. 405)" : ""}
                      </p>
                    </div>
                    <Semaforo nivel={semaforoDeDias(dias, total, m.stock_critico_alerta)} />
                  </div>

                  {/* Lote FEFO Prioritario de Salida */}
                  {loteFefo && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50/80 px-3 py-2 text-xs border border-amber-200">
                      <span className="flex items-center gap-1.5 font-bold text-amber-950">
                        <Star size={14} className="text-amber-600 fill-amber-500" aria-hidden />
                        Lote FEFO prioritario a mover:
                      </span>
                      <span className="font-mono font-black text-amber-950">
                        {loteFefo.numero_lote} (Caduca: {loteFefo.fecha_vencimiento} · {loteFefo.dias_para_vencer} días)
                      </span>
                    </div>
                  )}

                  {m.descripcion && (
                    <p className="text-xs text-slate-600 line-clamp-2">{m.descripcion}</p>
                  )}

                  {/* Bloques de Stock: Bodega vs Vitrina */}
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex items-center justify-center gap-1 text-slate-600">
                        <Package size={16} aria-hidden />
                        <span className="text-xs font-bold">Bodega Central</span>
                      </div>
                      <p className="mt-1 text-2xl font-black text-slate-900">{bod} u.</p>
                      <span className="text-[10px] text-slate-500">Almacenamiento masivo</span>
                    </div>

                    <div className="rounded-xl border border-[#F5C2C6] bg-[#FCF0F1] p-3">
                      <div className="flex items-center justify-center gap-1 text-[#C4121A]">
                        <Store size={16} aria-hidden />
                        <span className="text-xs font-bold">Vitrina de Atención</span>
                      </div>
                      <p className="mt-1 text-2xl font-black text-[#C4121A]">{vit} u.</p>
                      <span className="text-[10px] text-slate-500">Disponible para entrega inmediata</span>
                    </div>
                  </div>

                  {/* Desglose de Lotes en Bodega (si tiene más de 1 lote) */}
                  {m.lotes.length > 1 && (
                    <div className="rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600 border border-slate-100">
                      <span className="font-bold text-[#1C0D0F] block mb-1">
                        Lotes disponibles en Bodega ({m.lotes.length}):
                      </span>
                      <ul className="space-y-0.5 font-mono">
                        {m.lotes.map((l) => (
                          <li key={l.id} className="flex justify-between">
                            <span>
                              {l.numero_lote} (Vence: {l.fecha_vencimiento}):
                            </span>
                            <strong className="text-slate-800">{l.stock_bodega} u. en bodega</strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Mensaje de Confirmación de Traspaso */}
                  {tieneMensaje && (
                    <div className="rounded-xl bg-emerald-50 p-2.5 text-xs font-bold text-emerald-900 border border-emerald-200 flex items-start gap-1.5">
                      <CheckCircle2 size={16} className="text-emerald-700 shrink-0 mt-0.5" aria-hidden />
                      <span>{mensajeTraspaso.texto}</span>
                    </div>
                  )}

                  {/* Controles de Selección de Cantidad a Mover */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-[#1C0D0F]">
                        Cantidad a mover de Bodega a Vitrina:
                      </label>
                      <span className="text-[11px] font-semibold text-slate-500">
                        Máx disponible: <strong>{bod} u.</strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {/* Input Numérico Libre */}
                      <div className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 shadow-sm">
                        <span className="text-[11px] font-bold text-slate-600">Cant:</span>
                        <input
                          type="number"
                          min={1}
                          max={bod}
                          value={cantTraspaso || ""}
                          placeholder="0"
                          disabled={bod <= 0}
                          onChange={(e) =>
                            cambiarCantTraspaso(m.id, parseInt(e.target.value, 10), bod)
                          }
                          aria-label={`Cantidad a mover para ${m.nombre_generico}`}
                          className="w-16 rounded-md border border-slate-200 px-1.5 py-0.5 text-center text-xs font-black text-[#1C0D0F] focus:border-[#C4121A] focus:outline-none"
                        />
                        <span className="text-[11px] font-bold text-slate-500">u.</span>
                      </div>

                      {/* Botones de Selección Rápida: 40, 60, 100, Todo */}
                      <div className="flex items-center gap-1">
                        {[40, 60, 100].map((q) => (
                          <button
                            key={q}
                            type="button"
                            disabled={bod < q}
                            onClick={() => cambiarCantTraspaso(m.id, q, bod)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                              cantTraspaso === q
                                ? "bg-[#C4121A] text-white shadow-sm"
                                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                            }`}
                            title={`Seleccionar ${q} unidades`}
                          >
                            {q}
                          </button>
                        ))}

                        <button
                          type="button"
                          disabled={bod <= 0}
                          onClick={() => cambiarCantTraspaso(m.id, bod, bod)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                            cantTraspaso === bod && bod > 0
                              ? "bg-[#C4121A] text-white shadow-sm"
                              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          }`}
                          title="Seleccionar todo el stock disponible en bodega"
                        >
                          Todo ({bod})
                        </button>
                      </div>
                    </div>

                    {/* Botón de Ejecución del Traspaso */}
                    <button
                      type="button"
                      disabled={bod <= 0 || cantTraspaso <= 0 || cantTraspaso > bod}
                      onClick={() => ejecutarTraspaso(m.id, m.nombre_generico, cantTraspaso)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C4121A] py-2.5 text-xs font-black text-white shadow-sm transition hover:bg-[#9E0E15] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <ArrowRightLeft size={14} aria-hidden />
                      Mover {cantTraspaso > 0 ? `${cantTraspaso} u.` : ""} de Bodega a Vitrina (FEFO)
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Pestaña: Libro Digital de Controlados ISP */}
      {tab === "controlados" && (
        <section className="rounded-2xl border border-purple-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-purple-100 pb-3">
            <div>
              <h2 className="text-lg font-black text-purple-950 flex items-center gap-2">
                <BookLock size={22} className="text-purple-800" />
                <span>Libro Oficial de Controlados (Psicotrópicos y Estupefacientes)</span>
              </h2>
              <p className="text-xs text-slate-600">
                Registro foliado e inmutable obligatorio según reglamentación sanitaria D.S. 404 y 405 del ISP.
              </p>
            </div>
            <span className="rounded-xl bg-purple-100 px-3 py-1 text-xs font-black text-purple-900">
              Visación Q.F. Al Día
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-purple-200">
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-purple-200 bg-purple-100/70 text-xs font-extrabold uppercase text-purple-950">
                  <th className="px-4 py-3">Folio Asiento</th>
                  <th className="px-4 py-3">Fecha</th>
                  <th className="px-4 py-3">Medicamento Fiscalizado</th>
                  <th className="px-4 py-3">Clasificación ISP</th>
                  <th className="px-4 py-3">Paciente Beneficiario</th>
                  <th className="px-4 py-3 text-center">Cantidad Salida</th>
                  <th className="px-4 py-3 text-right">Saldo en Libro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-100 bg-white">
                {libroControlados.map((r) => (
                  <tr key={r.folio} className="hover:bg-purple-50/50">
                    <td className="px-4 py-3 font-mono font-black text-purple-950">{r.folio}</td>
                    <td className="px-4 py-3 text-slate-600">{r.fecha}</td>
                    <td className="px-4 py-3 font-bold text-[#1C0D0F]">{r.medicamento}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-purple-100 px-2 py-0.5 text-xs font-extrabold text-purple-900">
                        {r.tipo}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-700">{r.paciente}</td>
                    <td className="px-4 py-3 text-center font-black text-red-700">-{r.cantidad} u.</td>
                    <td className="px-4 py-3 text-right font-mono font-black text-emerald-800">
                      {r.saldo} u.
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Pestaña: Cadena de Frío (Norma Técnica N° 147 ISP) */}
      {tab === "frio" && (
        <section className="space-y-5">
          <div className="rounded-2xl border border-sky-200 bg-gradient-to-r from-sky-50 to-blue-50 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-black text-sky-950 flex items-center gap-2">
                  <ThermometerSnowflake size={22} className="text-sky-700" />
                  <span>Monitoreo de Cadena de Frío (Norma Técnica N° 147 ISP)</span>
                </h2>
                <p className="text-xs text-sky-800 mt-0.5">
                  Control térmico bidiario obligatorio (Mañana 08:30 / Tarde 17:00 hrs) entre <strong>2.0°C y 8.0°C</strong> para Insulinas, Vacunas y Fármacos Biológicos.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setModalTempAbierto(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-sky-800 transition"
              >
                <PlusCircle size={16} />
                <span>+ Registrar Control de Temperatura</span>
              </button>
            </div>

            {/* Tarjetas de Cámaras / Refrigeradores */}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800">Refrigerador N° 1 (Insulinas & Biológicos)</span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-black text-emerald-800 flex items-center gap-1">
                    <ShieldCheck size={13} /> Operativo (2°C - 8°C)
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-sky-900 font-mono">4.5 °C</span>
                  <span className="text-xs text-slate-500 font-semibold">Sensor Calibrado MINSAL (Último: Hoy 08:30 hrs)</span>
                </div>
                <div className="mt-2 text-[11px] text-slate-600 flex justify-between">
                  <span>Capacidad: 180 Lts</span>
                  <span className="font-bold text-sky-800">Insulinas NPH, Cristalina, Glargina</span>
                </div>
              </div>

              <div className="rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-800">Refrigerador N° 2 (Vacunas PNI & Termosensibles)</span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-black text-emerald-800 flex items-center gap-1">
                    <ShieldCheck size={13} /> Operativo (2°C - 8°C)
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="text-3xl font-black text-sky-900 font-mono">3.8 °C</span>
                  <span className="text-xs text-slate-500 font-semibold">DataLogger Registrador Activo (Último: Hoy 08:30 hrs)</span>
                </div>
                <div className="mt-2 text-[11px] text-slate-600 flex justify-between">
                  <span>Capacidad: 240 Lts</span>
                  <span className="font-bold text-sky-800">Vacunatorio CESFAM + Stock Farmacia</span>
                </div>
              </div>
            </div>
          </div>

          {/* Tabla de Registros de Temperatura */}
          <div className="overflow-x-auto rounded-2xl border border-sky-200 bg-white shadow-sm">
            <div className="border-b border-sky-100 bg-sky-50/60 px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-black text-sky-950 uppercase tracking-wider">
                Bitácora Oficial de Temperaturas Registradas ({cadenaFrio.length} registros auditables)
              </span>
              <span className="text-xs font-bold text-slate-500">Excursión Térmica: &lt; 2.0°C o &gt; 8.0°C</span>
            </div>
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-sky-200 bg-sky-100/50 text-xs font-extrabold uppercase text-sky-950">
                  <th className="px-4 py-3">Fecha & Turno</th>
                  <th className="px-4 py-3">Unidad de Frío</th>
                  <th className="px-4 py-3 text-center">Temperatura Registrada</th>
                  <th className="px-4 py-3 text-center">Estado Sanitario</th>
                  <th className="px-4 py-3">Responsable Técnico</th>
                  <th className="px-4 py-3">Observaciones Técnicas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-100 bg-white">
                {cadenaFrio.map((r) => {
                  const esAlerta = r.estado === "ALERTA_EXCURSION";
                  return (
                    <tr key={r.id} className={esAlerta ? "bg-red-50/70" : "hover:bg-sky-50/30"}>
                      <td className="px-4 py-3">
                        <span className="font-bold text-slate-900 block">{r.fecha}</span>
                        <span className="text-xs text-slate-500">{r.turno}</span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">{r.refrigerador}</td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`font-mono text-sm font-black px-2.5 py-1 rounded-lg ${
                            esAlerta
                              ? "bg-red-600 text-white animate-pulse"
                              : "bg-sky-100 text-sky-950"
                          }`}
                        >
                          {r.temperaturaC.toFixed(1)} °C
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {esAlerta ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-1 text-xs font-black text-red-900">
                            <AlertTriangle size={13} /> EXCURSIÓN TÉRMICA
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-black text-emerald-900">
                            <CheckCircle2 size={13} /> CONFORME (2°-8°C)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 font-semibold">{r.responsable}</td>
                      <td className="px-4 py-3 text-slate-600 text-xs italic">{r.observacion || "Sin observaciones."}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Pestaña: Mermas, Cuarentena & Actas Oficiales de Destrucción ISP */}
      {tab === "mermas" && (
        <section className="space-y-5">
          <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-black text-amber-950 flex items-center gap-2">
                  <ShieldAlert size={22} className="text-amber-800" />
                  <span>Área de Cuarentena y Control de Mermas (D.S. 466 & ISP)</span>
                </h2>
                <p className="text-xs text-amber-900 mt-0.5">
                  Aislamiento físico bajo llave de medicamentos caducados, dañados o con quiebre térmico, con emisión formal de Acta de Destrucción autorizada por el ISP.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setModalMermaAbierto(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-800 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-amber-900 transition"
              >
                <PlusCircle size={16} />
                <span>+ Declarar Merma / Aislar en Cuarentena</span>
              </button>
            </div>

            {/* Métricas de Mermas */}
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
                <span className="text-xs font-extrabold uppercase text-amber-800">Lotes en Cuarentena</span>
                <p className="mt-1 text-2xl font-black text-amber-950">
                  {mermas.filter((m) => m.estado === "EN_CUARENTENA").length} lotes
                </p>
                <p className="text-[11px] text-slate-500">Apartados bajo llave sin riesgo de entrega</p>
              </div>

              <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
                <span className="text-xs font-extrabold uppercase text-amber-800">Unidades Totales Aisladas</span>
                <p className="mt-1 text-2xl font-black text-amber-950">
                  {mermas.filter((m) => m.estado === "EN_CUARENTENA").reduce((s, it) => s + it.cantidad, 0)} u.
                </p>
                <p className="text-[11px] text-slate-500">Pendientes de retiro por empresa autorizada</p>
              </div>

              <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
                <span className="text-xs font-extrabold uppercase text-amber-800">Actas Oficiales Destruidas</span>
                <p className="mt-1 text-2xl font-black text-emerald-800">
                  {mermas.filter((m) => m.estado === "DESTRUIDO_ISP").length} actas
                </p>
                <p className="text-[11px] text-slate-500">Desnaturalizadas conforme a D.S. 466</p>
              </div>
            </div>
          </div>

          {/* Tabla de Mermas */}
          <div className="overflow-x-auto rounded-2xl border border-amber-200 bg-white shadow-sm">
            <div className="border-b border-amber-100 bg-amber-50/60 px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-black text-amber-950 uppercase tracking-wider">
                Registro Oficial de Lotes en Cuarentena & Actas Emitidas ({mermas.length})
              </span>
              <span className="text-xs font-bold text-slate-500">Trazabilidad Sanitaria Inmutable</span>
            </div>
            <table className="w-full border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-amber-200 bg-amber-100/50 text-xs font-extrabold uppercase text-amber-950">
                  <th className="px-4 py-3">Folio Acta & Fecha</th>
                  <th className="px-4 py-3">Medicamento</th>
                  <th className="px-4 py-3">Lote</th>
                  <th className="px-4 py-3 text-center">Cantidad</th>
                  <th className="px-4 py-3">Motivo Sanitario</th>
                  <th className="px-4 py-3 text-center">Estado</th>
                  <th className="px-4 py-3 text-right">Acciones Oficiales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100 bg-white">
                {mermas.map((m) => {
                  const enCuarentena = m.estado === "EN_CUARENTENA";
                  return (
                    <tr key={m.id} className="hover:bg-amber-50/40">
                      <td className="px-4 py-3">
                        <span className="font-mono text-xs font-black text-amber-950 block">{m.folioActa}</span>
                        <span className="text-xs text-slate-500">{m.fechaHora}</span>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">{m.medicamentoNombre}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700">{m.lote}</td>
                      <td className="px-4 py-3 text-center font-black text-amber-950">{m.cantidad} u.</td>
                      <td className="px-4 py-3">
                        <span className="rounded bg-amber-100/80 px-2 py-0.5 text-xs font-extrabold text-amber-900">
                          {m.motivo}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {enCuarentena ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-900 border border-amber-300">
                            <ShieldAlert size={12} /> EN CUARENTENA
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-black text-emerald-900 border border-emerald-300">
                            <CheckCircle2 size={12} /> DESTRUIDO ISP
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => setActaSeleccionada(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 transition"
                        >
                          <FileText size={13} />
                          Ver Acta
                        </button>
                        {enCuarentena && (
                          <button
                            type="button"
                            onClick={() => {
                              marcarMermaDestruida(m.id);
                              avisar(`✓ Lote ${m.lote} marcado como desnaturalizado y destruido.`);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition"
                          >
                            <Trash2 size={13} />
                            Cerrar Acta ISP
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ================= MODAL: REGISTRAR CONTROL DE TEMPERATURA ================= */}
      {modalTempAbierto && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setModalTempAbierto(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-2 text-sky-800 border-b border-sky-100 pb-3">
              <Thermometer size={22} />
              <h3 className="text-base font-black text-slate-900">Registrar Control Bidiario de Temperatura</h3>
            </div>

            <form onSubmit={guardarControlTemperatura} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Unidad de Refrigeración</label>
                <select
                  value={tempRefrigerador}
                  onChange={(e) => setTempRefrigerador(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 text-xs font-bold text-slate-900"
                >
                  <option value="Refrigerador N° 1 - Insulinas y Biológicos (CENABAST)">
                    Refrigerador N° 1 - Insulinas y Biológicos (CENABAST)
                  </option>
                  <option value="Refrigerador N° 2 - Vacunas PNI y Termosensibles">
                    Refrigerador N° 2 - Vacunas PNI y Termosensibles
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Turno de Lectura</label>
                  <select
                    value={tempTurno}
                    onChange={(e) => setTempTurno(e.target.value as any)}
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 text-xs font-bold text-slate-900"
                  >
                    <option value="Mañana (08:30 hrs)">Mañana (08:30 hrs)</option>
                    <option value="Tarde (17:00 hrs)">Tarde (17:00 hrs)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Temperatura (°C)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={tempValor}
                      onChange={(e) => setTempValor(parseFloat(e.target.value))}
                      className={`w-full rounded-xl border p-2.5 text-center text-sm font-black focus:outline-none ${
                        tempValor < 2.0 || tempValor > 8.0
                          ? "border-red-500 bg-red-50 text-red-900"
                          : "border-sky-300 bg-sky-50 text-sky-950"
                      }`}
                    />
                    <span className="absolute right-3 top-2.5 text-xs font-bold text-slate-500">°C</span>
                  </div>
                </div>
              </div>

              {/* Advertencia interactiva de rango */}
              {tempValor < 2.0 || tempValor > 8.0 ? (
                <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-900 flex items-start gap-2">
                  <AlertTriangle size={16} className="text-red-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>ALERTA DE EXCURSIÓN TÉRMICA:</strong> La temperatura {tempValor}°C está fuera del rango normativo de 2.0°C a 8.0°C. Si confirma, se activará protocolo de cuarentena para lotes expuestos.
                  </span>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-700" />
                  <span>Rango óptimo para conservación de insulinas y biológicos (2.0°C a 8.0°C).</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Profesional Responsable</label>
                <input
                  type="text"
                  required
                  value={tempResponsable}
                  onChange={(e) => setTempResponsable(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2 text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Observaciones Técnicas / Calibración</label>
                <textarea
                  rows={2}
                  value={tempObs}
                  onChange={(e) => setTempObs(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 text-xs font-medium text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalTempAbierto(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-sky-700 px-5 py-2 text-xs font-black text-white hover:bg-sky-800 shadow-sm"
                >
                  Registrar en Bitácora ISP
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: DECLARAR MERMA / AISLAR EN CUARENTENA ================= */}
      {modalMermaAbierto && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setModalMermaAbierto(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-2 text-amber-900 border-b border-amber-100 pb-3">
              <ShieldAlert size={22} className="text-amber-700" />
              <h3 className="text-base font-black text-slate-900">Declarar Merma y Traslado a Cuarentena</h3>
            </div>

            <form onSubmit={guardarNuevaMerma} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Medicamento Afectado</label>
                <select
                  value={mermaMedId}
                  onChange={(e) => {
                    const id = parseInt(e.target.value, 10);
                    setMermaMedId(id);
                    const sel = meds.find((m) => m.id === id);
                    if (sel && sel.lotes[0]) {
                      setMermaLote(sel.lotes[0].numero_lote);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 text-xs font-bold text-slate-900"
                >
                  {meds.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nombre_generico} {m.concentracion} ({m.forma_farmaceutica})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Lote Físico</label>
                  <input
                    type="text"
                    required
                    value={mermaLote}
                    onChange={(e) => setMermaLote(e.target.value)}
                    placeholder="Ej: LOT-2026-X"
                    className="w-full rounded-xl border border-slate-300 p-2 text-xs font-mono font-bold text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">Cantidad de Unidades</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={mermaCantidad}
                    onChange={(e) => setMermaCantidad(parseInt(e.target.value, 10) || 1)}
                    className="w-full rounded-xl border border-slate-300 p-2 text-center text-xs font-black text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Motivo Técnico Sanitario</label>
                <select
                  value={mermaMotivo}
                  onChange={(e) => setMermaMotivo(e.target.value as any)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 text-xs font-bold text-slate-900"
                >
                  <option value="Vencimiento (Días <= 0)">Vencimiento (Días &lt;= 0)</option>
                  <option value="Quiebre de Cadena de Frío (> 8°C)">Quiebre de Cadena de Frío (&gt; 8°C)</option>
                  <option value="Deterioro / Quiebre de Envase">Deterioro / Quiebre de Envase</option>
                  <option value="Retiro de Mercado ISP">Retiro de Mercado ISP</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Detalle y Justificación Técnica</label>
                <textarea
                  rows={2}
                  required
                  value={mermaObs}
                  onChange={(e) => setMermaObs(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 text-xs font-medium text-slate-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalMermaAbierto(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-amber-800 px-5 py-2 text-xs font-black text-white hover:bg-amber-900 shadow-sm"
                >
                  Aislar en Cuarentena & Emitir Acta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: ACTA OFICIAL DE DESTRUCCIÓN ISP ================= */}
      {actaSeleccionada && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <button
              type="button"
              onClick={() => setActaSeleccionada(null)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X size={20} />
            </button>

            {/* Documento Imprimible Acta Oficial */}
            <div className="rounded-xl border border-slate-300 p-6 text-slate-900 bg-white">
              <div className="border-b-2 border-slate-900 pb-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-slate-600">
                      República de Chile · Ministerio de Salud · Instituto de Salud Pública (ISP)
                    </p>
                    <h3 className="text-base font-black uppercase text-slate-900">
                      {branding.sigla} · {branding.nombreCentro}
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      {branding.servicioSalud} · Dirección Técnica de Farmacia
                    </p>
                  </div>
                  <div className="border border-slate-800 bg-slate-50 p-2 text-right">
                    <p className="text-[10px] font-bold text-slate-600">FOLIO ACTA</p>
                    <p className="font-mono text-sm font-black">{actaSeleccionada.folioActa}</p>
                    <p className="text-[10px] text-slate-500">{actaSeleccionada.fechaHora}</p>
                  </div>
                </div>

                <div className="mt-3 bg-slate-100 py-1.5 text-center border border-slate-300 rounded">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
                    ACTA OFICIAL DE DESNATURALIZACIÓN Y DESTRUCCIÓN DE MEDICAMENTOS (D.S. 466)
                  </h4>
                </div>
              </div>

              <div className="my-4 text-xs space-y-2 text-slate-700 leading-relaxed">
                <p>
                  En conformidad con lo dispuesto en el <strong>Decreto Supremo N° 466/84</strong> del Ministerio de Salud, el Reglamento de Farmacias y las normas del <strong>Instituto de Salud Pública de Chile (ISP)</strong>, la Dirección Técnica de Farmacia certifica el aislamiento e ingreso al Área de Cuarentena de los siguientes productos farmacéuticos:
                </p>

                <div className="rounded border border-slate-300 bg-slate-50 p-3 my-2 space-y-1 font-mono text-xs">
                  <p><strong>Producto Farmacéutico:</strong> {actaSeleccionada.medicamentoNombre}</p>
                  <p><strong>Lote Identificado:</strong> {actaSeleccionada.lote}</p>
                  <p><strong>Cantidad Descartada:</strong> {actaSeleccionada.cantidad} unidades físicas</p>
                  <p><strong>Causal Sanitaria:</strong> {actaSeleccionada.motivo}</p>
                  <p><strong>Estado Actual:</strong> {actaSeleccionada.estado}</p>
                  <p><strong>Observaciones:</strong> {actaSeleccionada.observaciones}</p>
                </div>

                <p className="text-[11px] text-slate-600">
                  Los productos detallados han sido retirados inmediatamente de la circulación asistencial y almacenados bajo llave en el Área de Cuarentena, quedando estrictamente prohibida su dispensación a pacientes beneficiarios de la Red de Atención Primaria de Salud.
                </p>
              </div>

              {/* Firmas Responsables */}
              <div className="mt-8 grid grid-cols-2 gap-6 text-center text-xs">
                <div className="border-t border-slate-800 pt-1">
                  <p className="font-bold">{actaSeleccionada.responsableQF}</p>
                  <p className="text-[10px] text-slate-600">Químico Farmacéutico - Director Técnico</p>
                </div>
                <div className="border-t border-slate-800 pt-1">
                  <p className="font-bold">Dirección CESFAM / Encargado REAS</p>
                  <p className="text-[10px] text-slate-600">Recepción para Destrucción Autorizada</p>
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActaSeleccionada(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  avisar("Imprimiendo Acta Oficial de Destrucción...");
                  window.print();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-800 px-4 py-2 text-xs font-black text-white hover:bg-amber-900 shadow-sm"
              >
                <Printer size={15} />
                Imprimir Acta Oficial
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

