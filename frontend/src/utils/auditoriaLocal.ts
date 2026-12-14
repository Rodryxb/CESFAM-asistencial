import { getLoggedUser } from "../services/cesfamApi";
import { CodigoRolRBAC } from "../types/cesfam";

export interface EventoAuditoriaUI {
  id: string;
  folio: string;
  timestamp: string;
  fechaIso: string; // YYYY-MM-DD para filtro de fecha
  ip: string;
  funcionario: string;
  email: string;
  rut: string;
  rol: CodigoRolRBAC | string;
  operacion: string;
  registroAfectado: string;
  entidad: string;
  hash?: string;
  detalle: Record<string, unknown>;
}

const STORAGE_KEY_AUDIT_LOCAL = "cesfam_auditoria_eventos_locales_v1";

export function obtenerEventosAuditoriaLocal(): EventoAuditoriaUI[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AUDIT_LOCAL);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function registrarEventoAuditoriaLocal(params: {
  operacion: string;
  registroAfectado: string;
  entidad: string;
  detalle?: Record<string, unknown>;
  rolOverride?: CodigoRolRBAC;
}): EventoAuditoriaUI {
  const user = getLoggedUser();
  const ahora = new Date();
  const rol = params.rolOverride || user?.codigo_rol || "QF";
  const funcionario =
    user?.nombre_completo?.trim() ||
    [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim() ||
    user?.username ||
    "Funcionario CESFAM";
  const email = user?.email || `${(user?.username || "funcionario").toLowerCase()}@cesfam.cl`;
  const rut = user?.rut || "13.456.789-9";

  const nuevo: EventoAuditoriaUI = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    folio: `LOC-${String(Date.now()).slice(-4)}`,
    timestamp: ahora.toISOString(),
    fechaIso: ahora.toISOString().slice(0, 10),
    ip: "127.0.0.1",
    funcionario,
    email,
    rut,
    rol,
    operacion: params.operacion,
    registroAfectado: params.registroAfectado,
    entidad: params.entidad,
    detalle: {
      usuario_correo: email,
      usuario_rut: rut,
      rol,
      ...(params.detalle || {}),
    },
  };

  try {
    const actuales = obtenerEventosAuditoriaLocal();
    localStorage.setItem(STORAGE_KEY_AUDIT_LOCAL, JSON.stringify([nuevo, ...actuales].slice(0, 150)));
  } catch {
    // ignore
  }
  return nuevo;
}
