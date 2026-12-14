import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { obtenerAuditoriaDAG } from "../services/cesfamApi";
import { ImmutableAuditDAGNode } from "../types/cesfam";
import { EventoAuditoriaUI, obtenerEventosAuditoriaLocal } from "../utils/auditoriaLocal";

interface Props {
  avisar: (m: string) => void;
}

const ETIQUETA_ROL: Record<string, { corto: string; largo: string; clase: string }> = {
  ADMIN: {
    corto: "ADMIN",
    largo: "Administrador",
    clase: "bg-slate-900 text-white",
  },
  QF: {
    corto: "QUÍMICO",
    largo: "Químico Farmacéutico",
    clase: "bg-[#B71C1C] text-white",
  },
  TECNICO: {
    corto: "TÉCNICO",
    largo: "Técnico en Farmacia",
    clase: "bg-slate-600 text-white",
  },
  CLINICO: {
    corto: "CLÍNICO",
    largo: "Personal Clínico (Enfermería)",
    clase: "bg-amber-400 text-slate-950",
  },
};

function infoRol(rol: string) {
  const key = (rol || "").toUpperCase();
  if (ETIQUETA_ROL[key]) return ETIQUETA_ROL[key];
  if (key.includes("ADMIN")) return ETIQUETA_ROL.ADMIN;
  if (key.includes("QF") || key.includes("QUIM")) return ETIQUETA_ROL.QF;
  if (key.includes("TEC")) return ETIQUETA_ROL.TECNICO;
  if (key.includes("CLIN") || key.includes("ENF")) return ETIQUETA_ROL.CLINICO;
  return { corto: key || "SISTEMA", largo: rol || "Sistema", clase: "bg-slate-200 text-slate-800" };
}

function normalizarCodigoRol(rol: string): string {
  const key = (rol || "").toUpperCase();
  if (key.includes("ADMIN")) return "ADMIN";
  if (key.includes("QF") || key.includes("QUIM")) return "QF";
  if (key.includes("TEC")) return "TECNICO";
  if (key.includes("CLIN") || key.includes("ENF")) return "CLINICO";
  return key;
}

function formatearOperacion(actionType: string): string {
  const mapa: Record<string, string> = {
    AUTH_LOGIN_COMPLETO_JWT_MFA: "Inicio de Sesión Exitoso",
    AUTH_LOGIN_PENDIENTE_CHALLENGE_MFA: "Inicio de Sesión Exitoso",
    AUTH_LOGIN_EXITOSO: "Inicio de Sesión Exitoso",
    AUTH_MFA_VERIFICADO: "Verificación MFA Institucional",
    AUTH_LOGOUT: "Cierre de Sesión",
    REGISTRO_RECETA_MEDICA: "Registro de Receta Médica",
    CREAR_RECETA_MEDICA: "Registro de Receta Médica",
    DISPENSACION_MEDICAMENTO_FEFO: "Dispensación asistencial gratuita ($0 Copago)",
    DISPENSACION_ASISTENCIAL_FEFO: "Dispensación asistencial gratuita ($0 Copago)",
    CONSUMO_CARRO_CLINICO: "Consumo / Uso de Carro Clínico",
    REPOSICION_CARRO_CLINICO_FEFO: "Reposición y Precintado de Carro Clínico",
    APROBACION_REPOSICION_CARRO: "Reposición y Precintado de Carro Clínico",
    VERIFICACION_CARRO_PARO: "Verificación y Precintado de Carro de Paro",
    ASIENTO_LIBRO_CONTROLADOS_ISP: "Asiento en Libro Oficial Digital de Controlados (D.S. 404/405)",
    TRASPASO_BODEGA_VITRINA: "Traspaso de Stock Bodega a Vitrina",
    INGRESO_LOTE_CENABAST: "Ingreso de Lote CENABAST",
    BAJA_LOTE_VENCIDO: "Baja / Cuarentena de Lote",
  };
  if (mapa[actionType]) return mapa[actionType];
  if (actionType.startsWith("AUTH_LOGIN")) return "Inicio de Sesión Exitoso";
  return actionType
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());
}

function construirRegistroAfectado(
  node: ImmutableAuditDAGNode,
  email: string,
  rut: string
): string {
  const payload = node.payload_json || {};
  const rolInfo = infoRol(node.actor_role);

  if (node.action_type.startsWith("AUTH_LOGIN")) {
    const partes = [`Sesión RBAC (${rolInfo.largo})`];
    if (email) partes.push(email);
    if (rut) partes.push(`RUT ${rut}`);
    return partes.join(" · ");
  }

  if (node.entity_type === "Dispensacion" || node.action_type.includes("DISPENSACION")) {
    const folioReceta = String(payload.folio_receta || payload.receta_folio || "");
    const paciente = String(payload.paciente_nombre || payload.paciente_rut || "");
    if (folioReceta) {
      return `Dispensación #${node.entity_id || node.id} - Receta ${folioReceta}${paciente ? ` (${paciente})` : ""}`;
    }
    return `Dispensación #${node.entity_id || node.id}`;
  }

  if (node.entity_type === "RecetaMedica" || node.action_type.includes("RECETA")) {
    const folio = String(payload.folio_receta || node.entity_id || node.id);
    const paciente = String(payload.paciente_nombre || "");
    return `Receta ${folio}${paciente ? ` · ${paciente}` : ""}`;
  }

  if (node.entity_type.toLowerCase().includes("carro") || node.action_type.includes("CARRO")) {
    const nombreCarro = String(payload.carro_nombre || payload.nombre_carro || payload.carro_codigo || "");
    return nombreCarro || `Carro Clínico #${node.entity_id || node.id}`;
  }

  if (node.entity_type === "LibroControladosISP") {
    return `LibroControlados Folio #${node.entity_id || node.id}`;
  }

  if (node.entity_type === "Lote") {
    const numLote = String(payload.numero_lote || node.entity_id || node.id);
    return `Lote ${numLote}`;
  }

  return `${node.entity_type || "Registro"} #${node.entity_id || node.id}`;
}

function formatearFechaHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}:${ss}`;
}

function mapearNodoBackend(node: ImmutableAuditDAGNode): EventoAuditoriaUI {
  const payload = node.payload_json || {};
  const email =
    node.actor_email ||
    (typeof payload.email === "string" ? payload.email : "") ||
    (typeof payload.usuario_correo === "string" ? payload.usuario_correo : "") ||
    "";
  const rut =
    node.actor_rut ||
    (typeof payload.rut === "string" ? payload.rut : "") ||
    "";
  const funcionario =
    node.actor_nombre ||
    node.actor_username ||
    (typeof payload.nombre_completo === "string" ? payload.nombre_completo : "") ||
    rut ||
    "Sistema";

  const ts = node.timestamp || new Date().toISOString();
  return {
    id: `dag-${node.id}`,
    folio: `#${node.id}`,
    timestamp: ts,
    fechaIso: ts.slice(0, 10),
    ip: node.ip_address || "127.0.0.1",
    funcionario,
    email,
    rut,
    rol: node.actor_role || "SISTEMA",
    operacion: formatearOperacion(node.action_type),
    registroAfectado: construirRegistroAfectado(node, email, rut),
    entidad: node.entity_type || "Sistema",
    hash: node.current_hash,
    detalle: {
      event_uuid: node.event_uuid,
      action_type: node.action_type,
      entity_type: node.entity_type,
      entity_id: node.entity_id,
      correo: email || "No registrado",
      rut: rut || "No registrado",
      ...payload,
    },
  };
}

export const Auditoria: React.FC<Props> = ({ avisar }) => {
  const [eventosBackend, setEventosBackend] = useState<EventoAuditoriaUI[]>([]);
  const [eventosLocales, setEventosLocales] = useState<EventoAuditoriaUI[]>([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [filtroRol, setFiltroRol] = useState<string>("TODOS");
  const [filtroFecha, setFiltroFecha] = useState<string>("");
  const [seleccionado, setSeleccionado] = useState<EventoAuditoriaUI | null>(null);

  const avisarRef = useRef(avisar);
  useEffect(() => {
    avisarRef.current = avisar;
  }, [avisar]);

  const cargarAuditoria = useCallback(async (notificar = false) => {
    setCargando(true);
    const locales = obtenerEventosAuditoriaLocal();
    setEventosLocales(locales);
    try {
      const nodos = await obtenerAuditoriaDAG();
      setEventosBackend(nodos.map(mapearNodoBackend));
      if (notificar) {
        avisarRef.current("Bitácora de auditoría actualizada.");
      }
    } catch {
      // Si el servidor no responde o el rol no tiene acceso al DAG, mostramos los eventos locales registrados
      setEventosBackend([]);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargarAuditoria(false);
  }, [cargarAuditoria]);

  const todosLosEventos = useMemo(() => {
    const combinados: EventoAuditoriaUI[] = [...eventosBackend];
    for (const loc of eventosLocales) {
      const esDuplicadoLogin =
        loc.operacion.toLowerCase().includes("inicio de sesión") &&
        eventosBackend.some(
          (b) =>
            b.operacion.toLowerCase().includes("inicio de sesión") &&
            b.rut === loc.rut &&
            Math.abs(new Date(b.timestamp).getTime() - new Date(loc.timestamp).getTime()) < 8000
        );
      if (!esDuplicadoLogin) {
        combinados.push(loc);
      }
    }
    return combinados.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  }, [eventosBackend, eventosLocales]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return todosLosEventos.filter((ev) => {
      if (filtroRol !== "TODOS" && normalizarCodigoRol(ev.rol) !== filtroRol) {
        return false;
      }
      if (filtroFecha && ev.fechaIso !== filtroFecha) {
        return false;
      }
      if (q) {
        const texto = [
          ev.folio,
          ev.funcionario,
          ev.email,
          ev.rut,
          ev.operacion,
          ev.registroAfectado,
          ev.entidad,
        ]
          .join(" ")
          .toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [todosLosEventos, busqueda, filtroRol, filtroFecha]);

  return (
    <div className="space-y-5 pb-8">
      {/* Encabezado */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold text-slate-900">
            <ShieldCheck className="h-7 w-7 text-[#B71C1C]" aria-hidden />
            Auditoría y Bitácora de Actividades
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Supervisión detallada de las acciones realizadas por cada funcionario en la farmacia
          </p>
        </div>
        <button
          type="button"
          onClick={() => void cargarAuditoria(true)}
          disabled={cargando}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      {/* Barra de filtros */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por funcionario, correo, RUT, acción o registro afectado..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pl-9 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#B71C1C] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={filtroRol}
              onChange={(e) => setFiltroRol(e.target.value)}
              aria-label="Filtrar por cargo o rol"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 focus:border-[#B71C1C] focus:outline-none"
            >
              <option value="TODOS">Todos los cargos y funciones</option>
              <option value="ADMIN">Administrador</option>
              <option value="QF">Químico Farmacéutico</option>
              <option value="TECNICO">Técnico en Farmacia</option>
              <option value="CLINICO">Personal Clínico</option>
            </select>
          </div>
          <div className="relative md:col-span-3">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="date"
              value={filtroFecha}
              onChange={(e) => setFiltroFecha(e.target.value)}
              aria-label="Filtrar por fecha"
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-700 focus:border-[#B71C1C] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Tabla principal */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/60 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#B71C1C]" />
            Registro Histórico de Actividades
          </div>
          <span className="rounded-full bg-slate-600 px-3 py-1 text-xs font-bold text-white">
            {filtrados.length} {filtrados.length === 1 ? "evento mostrado" : "eventos mostrados"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-white text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Folio / Fecha</th>
                <th className="px-5 py-3">Funcionario</th>
                <th className="px-5 py-3">Operación Realizada</th>
                <th className="px-5 py-3">Registro Afectado</th>
                <th className="px-5 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cargando && filtrados.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-400">
                    Cargando bitácora de actividades...
                  </td>
                </tr>
              ) : filtrados.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-500">
                    No se encontraron registros de auditoría con los filtros aplicados.
                  </td>
                </tr>
              ) : (
                filtrados.map((ev) => {
                  const r = infoRol(ev.rol);
                  const esLogin = ev.operacion.toLowerCase().includes("inicio de sesión");
                  return (
                    <tr key={ev.id} className="transition-colors hover:bg-slate-50/80">
                      <td className="whitespace-nowrap px-5 py-3.5 align-top">
                        <div className="font-semibold text-slate-800">
                          <span className="text-slate-900">{ev.folio}</span>{" "}
                          <span className="font-mono text-xs text-slate-700">
                            {formatearFechaHora(ev.timestamp)}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-400">{ev.ip}</div>
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        <div className="font-semibold text-slate-900">{ev.funcionario}</div>
                        {(ev.email || ev.rut) && (
                          <div className="mt-0.5 text-xs text-slate-500">
                            {ev.email && (
                              <span className={esLogin ? "font-medium text-slate-700" : ""}>
                                {ev.email}
                              </span>
                            )}
                            {ev.email && ev.rut && " · "}
                            {ev.rut && (
                              <span className={`font-mono ${esLogin ? "font-semibold text-slate-800" : ""}`}>
                                {ev.rut}
                              </span>
                            )}
                          </div>
                        )}
                        <span
                          className={`mt-1.5 inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${r.clase}`}
                        >
                          {r.corto}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 align-top font-medium text-slate-800">
                        {ev.operacion}
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        <button
                          type="button"
                          onClick={() => setSeleccionado(ev)}
                          className="text-left font-medium text-blue-600 hover:text-blue-800 hover:underline"
                        >
                          {ev.registroAfectado}
                        </button>
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5 text-right align-top">
                        <button
                          type="button"
                          onClick={() => setSeleccionado(ev)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Ver
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de detalle */}
      {seleccionado && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={() => setSeleccionado(null)}
        >
          <div
            className="w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-red-400" />
                <div>
                  <h2 className="text-base font-bold">Detalle de Actividad {seleccionado.folio}</h2>
                  <p className="text-xs text-slate-300">{seleccionado.operacion}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSeleccionado(null)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Funcionario</div>
                  <div className="mt-0.5 font-semibold text-slate-900">{seleccionado.funcionario}</div>
                  <div className="mt-1 text-xs text-slate-600">
                    Correo: <span className="font-medium text-slate-800">{seleccionado.email || "No registrado"}</span>
                  </div>
                  <div className="text-xs text-slate-600">
                    RUT: <span className="font-mono font-semibold text-slate-800">{seleccionado.rut || "No registrado"}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[11px] font-bold uppercase text-slate-400">Fecha, Rol e IP</div>
                  <div className="mt-0.5 font-mono text-xs font-semibold text-slate-900">
                    {formatearFechaHora(seleccionado.timestamp)}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    Cargo: <span className="font-semibold text-slate-800">{infoRol(seleccionado.rol).largo}</span>
                  </div>
                  <div className="text-xs text-slate-600">
                    IP Origen: <span className="font-mono text-slate-800">{seleccionado.ip}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="text-[11px] font-bold uppercase text-slate-400">Registro Afectado</div>
                <div className="mt-1 font-semibold text-blue-700">{seleccionado.registroAfectado}</div>
              </div>

              {seleccionado.hash && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
                  <div className="text-[11px] font-bold uppercase text-emerald-700">
                    Sello de Integridad SHA-256 (ALCOA+)
                  </div>
                  <div className="mt-1 break-all font-mono text-xs text-emerald-900">
                    {seleccionado.hash}
                  </div>
                </div>
              )}

              <div>
                <div className="mb-1.5 text-[11px] font-bold uppercase text-slate-400">
                  Metadatos Registrados
                </div>
                <pre className="max-h-56 overflow-auto rounded-xl bg-slate-900 p-3.5 font-mono text-xs text-slate-100">
                  {JSON.stringify(seleccionado.detalle, null, 2)}
                </pre>
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setSeleccionado(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
