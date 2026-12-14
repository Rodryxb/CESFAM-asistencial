import React from "react";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  FileText,
  Printer,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { ImpactoStockDispensacionDTO, RecetaMedicaBackendDTO } from "../types/cesfam";

export interface DatosComprobanteDispensacion {
  folio_comprobante: string;
  folio_receta: string;
  estado_receta: string;
  fecha_hora: string;
  hash_sha256: string;
  paciente_nombre: string;
  paciente_rut: string;
  paciente_tramo: string;
  programa_salud: string;
  medico_nombre: string;
  es_retiro_tercero: boolean;
  tercero_nombre?: string;
  tercero_rut?: string;
  tercero_parentesco?: string;
  tercero_documento?: string;
  tercero_telefono?: string;
  funcionario_nombre: string;
  funcionario_rol: string;
  firma_dispensador?: string;
  observaciones?: string;
  impacto_stock: ImpactoStockDispensacionDTO[];
  items_entregados: {
    medicamento_nombre: string;
    codigo_cenabast?: string;
    posologia: string;
    numero_lote: string;
    fecha_vencimiento: string;
    cantidad: number;
    es_controlado?: boolean;
  }[];
}

export const ModalRecetaFormal: React.FC<{
  receta: RecetaMedicaBackendDTO;
  onClose: () => void;
}> = ({ receta, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full overflow-hidden border border-slate-200 my-6">
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 border-b border-slate-200 print:hidden">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-red-700" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Receta Médica Asistencial Formal — {receta.folio_receta}
              </h3>
              <p className="text-xs text-slate-500">
                Documento clínico oficial APS · Entrega Gratuita ($0 Copago)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
            >
              <Printer className="w-4 h-4" />
              Imprimir Receta
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 transition"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 bg-white">
          {/* Cabecera institucional */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-red-700 pb-4">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-red-700">
                Farmacia Asistencial CESFAM · Red Atención Primaria de Salud (APS)
              </p>
              <h2 className="text-xl font-black text-slate-900 tracking-tight">
                RECETA MÉDICA ASISTENCIAL (Rp.)
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Sistema de Gestión Farmacéutica · Beneficio Público 100% Gratuito ($0 Copago)
              </p>
            </div>
            <div className="border-2 border-slate-900 rounded-xl px-4 py-2 text-right bg-slate-50 min-w-[200px]">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Folio Oficial
              </div>
              <div className="text-base font-black text-slate-900">{receta.folio_receta}</div>
              <div className="text-xs text-slate-700 mt-0.5">
                Tipo:{" "}
                <strong className={receta.tipo_receta === "RETENIDA" ? "text-red-700" : ""}>
                  {receta.tipo_receta}
                </strong>
              </div>
              <div className="mt-1">
                <span
                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    receta.estado === "DISPENSADA_TOTAL"
                      ? "bg-emerald-100 text-emerald-800"
                      : receta.estado === "VENCIDA"
                      ? "bg-red-100 text-red-800"
                      : "bg-slate-900 text-white"
                  }`}
                >
                  {receta.estado}
                </span>
              </div>
            </div>
          </div>

          {/* Datos Paciente y Prescripción */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-700 mb-1.5">
                1. Datos del Paciente Beneficiario
              </div>
              <div className="text-sm font-bold text-slate-900">{receta.paciente_nombre}</div>
              <div>
                <strong>RUT:</strong> <code className="font-mono font-bold">{receta.paciente_rut}</code>
                {receta.paciente_edad ? ` · Edad: ${receta.paciente_edad} años` : ""}
              </div>
              <div>
                <strong>Previsión:</strong> FONASA Tramo {receta.paciente_tramo || "B"}
                {receta.programa_nombre ? ` · ${receta.programa_nombre}` : ""}
              </div>
              <div className="text-emerald-700 font-bold pt-1">
                Cobertura Asistencial: $0 Copago (Red Pública MINSAL)
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 text-xs space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-700 mb-1.5">
                2. Prescripción y Vigencia
              </div>
              <div>
                <strong>Médico Prescriptor:</strong> {receta.medico_prescriptor_nombre}
              </div>
              <div>
                <strong>RUT Médico:</strong> <code>{receta.medico_prescriptor_rut}</code> ·{" "}
                <strong>SIS:</strong> {receta.medico_registro_sis}
              </div>
              <div>
                <strong>Emisión:</strong> {receta.fecha_emision} ·{" "}
                <strong>Vigencia hasta:</strong> {receta.fecha_vencimiento}
              </div>
              <div>
                <strong>Diagnóstico CIE-10:</strong>{" "}
                <span className="font-semibold text-slate-900">{receta.diagnostico_cie10}</span>
              </div>
            </div>
          </div>

          {/* Sello Controlados */}
          {(receta.tipo_receta === "RETENIDA" || receta.tiene_controlados) && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                receta.visada_qf || receta.folio_archivo_retenida
                  ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                  : "bg-amber-50 border-amber-300 text-amber-900"
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {receta.visada_qf || receta.folio_archivo_retenida ? (
                <span>
                  <strong>Sello Validación ISP / Q.F.:</strong> Folio Custodia{" "}
                  <code>{receta.folio_archivo_retenida}</code> · Autorizada para despacho.
                </span>
              ) : (
                <span>
                  <strong>Control Legal ISP (D.S. 404/405):</strong> Requiere visación y folio de
                  retención del Químico Farmacéutico previo a la entrega en ventanilla.
                </span>
              )}
            </div>
          )}

          {/* Tabla Rp. */}
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-red-700 border-b border-slate-200 pb-1.5 mb-2">
              Rp. Prescripción Farmacológica
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="px-3 py-2">Medicamento (DCI)</th>
                    <th className="px-3 py-2">Posología</th>
                    <th className="px-3 py-2 text-center">Prescrita</th>
                    <th className="px-3 py-2 text-center">Entregada</th>
                    <th className="px-3 py-2 text-center">Pendiente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receta.detalles.map((d) => (
                    <tr key={d.id}>
                      <td className="px-3 py-2">
                        <div className="font-bold text-slate-900">
                          {d.medicamento_nombre} {d.medicamento_concentracion || ""}
                        </div>
                        {d.medicamento_es_controlado && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                            CONTROLADO ISP
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{d.posologia}</td>
                      <td className="px-3 py-2 text-center font-bold">{d.cantidad_prescrita}</td>
                      <td className="px-3 py-2 text-center font-bold text-emerald-700">
                        {d.cantidad_dispensada}
                      </td>
                      <td className="px-3 py-2 text-center font-bold text-red-700">
                        {d.saldo_pendiente}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {receta.observaciones && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-line">
              <strong>Observaciones / Trazabilidad:</strong> {receta.observaciones}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const ModalComprobanteDispensacion: React.FC<{
  comprobante: DatosComprobanteDispensacion;
  onClose: () => void;
}> = ({ comprobante, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full overflow-hidden border border-slate-200 my-6">
        {/* Barra acciones no imprimible */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-4 bg-slate-50 border-b border-slate-200 print:hidden">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Entrega Registrada — Comprobante {comprobante.folio_comprobante}
              </h3>
              <p className="text-xs text-slate-500">
                Stock descontado atómicamente (FEFO) · Auditoría ALCOA+ sellada con SHA-256
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition"
            >
              <Printer className="w-4 h-4" />
              Imprimir Comprobante Oficial
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 transition"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* Tarjeta de Impacto Real en Stock y Kardex (solo pantalla, no se imprime) */}
          {comprobante.impacto_stock.length > 0 && (
            <div className="p-4 rounded-xl border-l-4 border-emerald-600 bg-emerald-50/70 space-y-2 print:hidden">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                <Box className="w-4 h-4" />
                Impacto Real en Inventario y Kardex (Stock descontado en PostgreSQL)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {comprobante.impacto_stock.map((imp, idx) => (
                  <div
                    key={idx}
                    className="bg-white rounded-lg border border-emerald-200 px-3 py-2 text-xs flex flex-col gap-1"
                  >
                    <div className="font-bold text-slate-900">
                      {imp.medicamento_nombre}{" "}
                      <span className="font-mono text-slate-500">· Lote {imp.numero_lote}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold">
                        Lote: {imp.stock_anterior} →{" "}
                        <strong className="text-emerald-700">{imp.stock_posterior} u.</strong>{" "}
                        <span className="text-red-600">(-{imp.cantidad_entregada})</span>
                      </span>
                      {imp.en_quiebre && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          Bajo stock mínimo ({imp.stock_total_medicamento}/{imp.stock_minimo})
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hoja Oficial Imprimible */}
          <div className="border-2 border-slate-900 rounded-2xl p-6 space-y-5 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b-2 border-red-700 pb-4">
              <div>
                <h2 className="text-lg font-black text-slate-900">
                  FARMACIA ASISTENCIAL CESFAM — RED APS
                </h2>
                <p className="text-xs text-slate-500 font-semibold">
                  Comprobante Oficial de Entrega de Medicamentos · Ley N° 20.584 / ALCOA+ ISP
                </p>
              </div>
              <div className="text-right">
                <span className="inline-block px-3 py-1 rounded-lg bg-slate-900 text-white text-xs font-black">
                  FOLIO {comprobante.folio_comprobante}
                </span>
                <div className="text-xs text-slate-600 mt-1">
                  Fecha: <strong>{comprobante.fecha_hora}</strong>
                </div>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                  VALOR COPAGO: $0 (100% GRATUITO APS)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-red-700 mb-1">
                  1. Paciente Titular Beneficiario
                </div>
                <div>
                  <strong>Nombre:</strong> {comprobante.paciente_nombre}
                </div>
                <div>
                  <strong>RUT:</strong> <code>{comprobante.paciente_rut}</code> ·{" "}
                  <strong>Previsión:</strong> FONASA {comprobante.paciente_tramo}
                </div>
                <div>
                  <strong>Programa:</strong> {comprobante.programa_salud}
                </div>
                <div>
                  <strong>Receta:</strong> <code>{comprobante.folio_receta}</code> ({comprobante.estado_receta})
                </div>
                <div>
                  <strong>Prescriptor:</strong> {comprobante.medico_nombre}
                </div>
              </div>

              <div
                className={`p-3.5 rounded-xl border space-y-1 ${
                  comprobante.es_retiro_tercero
                    ? "border-blue-300 bg-blue-50/70"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800 mb-1 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5" />
                  2. Persona que Retira en Ventanilla (RF-11)
                </div>
                {comprobante.es_retiro_tercero ? (
                  <>
                    <span className="inline-block px-2 py-0.5 rounded bg-blue-700 text-white text-[10px] font-bold mb-1">
                      RETIRO POR TERCERO AUTORIZADO
                    </span>
                    <div>
                      <strong>Nombre:</strong> {comprobante.tercero_nombre}
                    </div>
                    <div>
                      <strong>RUT:</strong> <code>{comprobante.tercero_rut}</code> ·{" "}
                      <strong>Vínculo:</strong> {comprobante.tercero_parentesco}
                    </div>
                    <div>
                      <strong>Acreditación:</strong> {comprobante.tercero_documento}
                    </div>
                  </>
                ) : (
                  <>
                    <span className="inline-block px-2 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-bold mb-1">
                      RETIRO POR PACIENTE TITULAR
                    </span>
                    <div>
                      <strong>Nombre:</strong> {comprobante.paciente_nombre}
                    </div>
                    <div>
                      <strong>RUT:</strong> <code>{comprobante.paciente_rut}</code>
                    </div>
                    <div>
                      <strong>Observaciones:</strong>{" "}
                      {comprobante.observaciones || "Entrega directa en ventanilla asistencial."}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-800 mb-2">
                3. Desglose de Medicamentos y Lotes FEFO Entregados
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold">
                    <tr>
                      <th className="px-3 py-2">Medicamento</th>
                      <th className="px-3 py-2">Posología</th>
                      <th className="px-3 py-2">Lote FEFO</th>
                      <th className="px-3 py-2">Vencimiento</th>
                      <th className="px-3 py-2 text-center">Cant.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {comprobante.items_entregados.map((it, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          {it.medicamento_nombre}
                          {it.es_controlado && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                              ISP
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{it.posologia}</td>
                        <td className="px-3 py-2 font-mono font-bold">{it.numero_lote}</td>
                        <td className="px-3 py-2">{it.fecha_vencimiento}</td>
                        <td className="px-3 py-2 text-center font-black text-slate-900">
                          {it.cantidad}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Firmas */}
            <div className="grid grid-cols-2 gap-6 pt-4 border-t border-slate-200 text-center text-xs">
              <div className="flex flex-col items-center">
                <div className="h-16 flex items-end justify-center mb-1">
                  {comprobante.firma_dispensador ? (
                    <img
                      src={comprobante.firma_dispensador}
                      alt="Firma Funcionario"
                      className="max-h-16 object-contain"
                    />
                  ) : (
                    <span className="text-slate-400 italic text-[11px]">Firma electrónica registrada</span>
                  )}
                </div>
                <div className="w-48 border-t border-slate-400 pt-1">
                  <div className="font-bold text-slate-900">{comprobante.funcionario_nombre}</div>
                  <div className="text-[11px] text-slate-500">{comprobante.funcionario_rol}</div>
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="h-16 flex items-end justify-center mb-1">
                  <span className="font-serif italic text-lg text-slate-700">
                    {comprobante.es_retiro_tercero
                      ? comprobante.tercero_nombre
                      : comprobante.paciente_nombre}
                  </span>
                </div>
                <div className="w-48 border-t border-slate-400 pt-1">
                  <div className="font-bold text-slate-900">
                    {comprobante.es_retiro_tercero
                      ? comprobante.tercero_nombre
                      : comprobante.paciente_nombre}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Recepción Conforme ({comprobante.es_retiro_tercero ? comprobante.tercero_parentesco : "Paciente Titular"})
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 font-mono">
              <span>AUDITORÍA INMUTABLE ALCOA+ · SHA-256: {comprobante.hash_sha256}</span>
              <span>DISPENSACIÓN GRATUITA APS · $0 COPAGO</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
