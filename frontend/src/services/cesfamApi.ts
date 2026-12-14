/**
 * Cliente HTTP tipado para la API RESTful de Django REST Framework (`/api/v1/`).
 * Incluye rotación transparente de `refresh_token` JWT (Anti-Replay) y cobertura
 * completa de los 10 módulos del Sistema Web de Gestión Farmacia Asistencial CESFAM.
 */
import {
  AlertaCarroClinicoDTO,
  AuthSessionResponse,
  CategoriaMedicamentoDTO,
  ConfiguracionSistemaDTO,
  CredencialesLogin,
  DashboardResumenDTO,
  HL7FHIRValidationLogRecord,
  ImpactoStockDispensacionDTO,
  ImmutableAuditDAGNode,
  InscripcionProgramaSaludDTO,
  LoteFarmaceutico,
  MedicamentoArsenal,
  MovimientoInventarioDTO,
  PacienteBeneficiario,
  PrediccionDemandaMedicamento,
  ProgramaSaludDTO,
  RecetaMedicaBackendDTO,
  ReposicionCarroBackendDTO,
  RespaldoSistemaDTO,
  RolRBAC,
  TipoRecetaMedica,
  UsuarioCESFAM,
  ValidacionArchivoRecetaDTO,
} from "../types/cesfam";

const API_BASE = "/api/v1";

const STORAGE_KEY_TOKEN = "cesfam_auth_token";
const STORAGE_KEY_REFRESH = "cesfam_auth_refresh";
const STORAGE_KEY_USER = "cesfam_auth_user";

export function getAccessToken(): string | null {
  return localStorage.getItem(STORAGE_KEY_TOKEN);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(STORAGE_KEY_REFRESH);
}

export function getLoggedUser(): UsuarioCESFAM | null {
  const data = localStorage.getItem(STORAGE_KEY_USER);
  if (!data) return null;
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

export function saveSession(session: Partial<AuthSessionResponse>): void {
  if (session.access_token) {
    localStorage.setItem(STORAGE_KEY_TOKEN, session.access_token);
  }
  if (session.refresh_token) {
    localStorage.setItem(STORAGE_KEY_REFRESH, session.refresh_token);
  }
  if (session.user) {
    localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(session.user));
  }
}

export function clearSession(): void {
  localStorage.removeItem(STORAGE_KEY_TOKEN);
  localStorage.removeItem(STORAGE_KEY_REFRESH);
  localStorage.removeItem(STORAGE_KEY_USER);
}

export function updateLoggedUser(parcial: Partial<UsuarioCESFAM>): UsuarioCESFAM | null {
  const current = getLoggedUser();
  if (!current) return null;
  const updated = { ...current, ...parcial };
  localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(updated));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("cesfam_user_updated", { detail: updated }));
  }
  return updated;
}

function getAuthHeaders(includeJsonContentType = true): Record<string, string> {
  const token = getAccessToken();
  return {
    ...(includeJsonContentType ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

let _refreshPromise: Promise<boolean> | null = null;

async function intentarRefrescarToken(): Promise<boolean> {
  const refresh = getRefreshToken();
  if (!refresh) return false;
  if (_refreshPromise) return _refreshPromise;

  _refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/security/auth/refresh/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data.access_token) {
        saveSession(data);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      _refreshPromise = null;
    }
  })();

  return _refreshPromise;
}

async function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  const headers: Record<string, string> = {
    ...getAuthHeaders(!isFormData),
    ...((init.headers as Record<string, string>) || {}),
  };
  let res = await fetch(url, { ...init, headers });
  let debeRefrescar = res.status === 401;
  if (!debeRefrescar && res.status === 403 && getRefreshToken()) {
    const cloneText = await res.clone().text().catch(() => "");
    if (cloneText.toLowerCase().includes("expirado")) {
      debeRefrescar = true;
    }
  }
  if (debeRefrescar && getRefreshToken()) {
    const renovado = await intentarRefrescarToken();
    if (renovado) {
      const retryHeaders: Record<string, string> = {
        ...getAuthHeaders(!isFormData),
        ...((init.headers as Record<string, string>) || {}),
      };
      res = await fetch(url, { ...init, headers: retryHeaders });
    }
  }
  return res;
}

function extraerMensajeError(data: unknown, fallback: string): string {
  if (!data || typeof data !== "object") return fallback;
  const obj = data as Record<string, unknown>;
  if (Array.isArray(obj.error)) return obj.error.join(" ");
  if (typeof obj.error === "string") return obj.error;
  if (typeof obj.detail === "string") return obj.detail;
  return (
    Object.entries(obj)
      .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`)
      .join(" | ") || fallback
  );
}

// ==============================================================================
// 1. AUTENTICACIÓN INSTITUCIONAL (RUT + CONTRASEÑA SEGURA + MFA TOTP + UNLOCK)
// ==============================================================================

export async function loginConRut(credenciales: CredencialesLogin): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE}/security/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credenciales),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Error al autenticar con el servidor de salud.");
  }

  saveSession(data);
  return data;
}

export async function verificarMfaTotp(codigo_totp: string, username?: string): Promise<AuthSessionResponse> {
  const res = await apiFetch(`${API_BASE}/security/auth/verify-mfa/`, {
    method: "POST",
    body: JSON.stringify({ codigo_totp, ...(username ? { username } : {}) }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Código MFA/TOTP inválido o expirado.");
  }

  saveSession(data);
  return data;
}

/**
 * Valida RUT y contraseña de un funcionario solicitante contra el backend real
 * SIN sobrescribir la sesión activa del navegador (registra auditoría en ImmutableAuditDAG).
 */
export async function verificarCredencialesSolicitanteAPI(
  rut: string,
  password: string
): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE}/security/auth/login/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rut, password }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      extraerMensajeError(data, "Credenciales inválidas (RUT o contraseña incorrectos) o cuenta inactiva.")
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Valida código MFA/TOTP (RFC 6238) de un solicitante contra el backend real
 * usando su token temporal SIN sobrescribir la sesión activa del navegador.
 */
export async function verificarMfaSolicitanteAPI(
  codigo_totp: string,
  accessTokenTemporal?: string,
  username?: string
): Promise<AuthSessionResponse> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(accessTokenTemporal ? { Authorization: `Bearer ${accessTokenTemporal}` } : {}),
  };
  const res = await fetch(`${API_BASE}/security/auth/verify-mfa/`, {
    method: "POST",
    headers,
    body: JSON.stringify({ codigo_totp, ...(username ? { username } : {}) }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      extraerMensajeError(data, "Código MFA/TOTP inválido o expirado.")
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function obtenerUsuarioActual(): Promise<UsuarioCESFAM> {
  const res = await apiFetch(`${API_BASE}/security/auth/me/`);
  if (!res.ok) throw new Error("No fue posible consultar el perfil de la sesión.");
  return res.json();
}

export async function verificarDesbloqueoTerminalAPI(
  password: string,
  codigo_totp?: string
): Promise<{ unlocked: boolean; usuario: string }> {
  const res = await apiFetch(`${API_BASE}/security/auth/verify-unlock/`, {
    method: "POST",
    body: JSON.stringify({ password, ...(codigo_totp ? { codigo_totp } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Credencial inválida para desbloquear el terminal."));
  }
  return data;
}

export async function validarArchivoRecetaAPI(file: File): Promise<ValidacionArchivoRecetaDTO> {
  const formData = new FormData();
  formData.append("archivo_receta", file);
  const res = await apiFetch(`${API_BASE}/security/validate-upload/`, {
    method: "POST",
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "El archivo no superó la validación de seguridad OWASP."));
  }
  return data;
}

// ==============================================================================
// 2. CRUD DE USUARIOS, ROLES RBAC, CONFIGURACIÓN Y RESPALDOS (ADMIN)
// ==============================================================================

export interface CrearUsuarioPayload {
  nombre: string;
  rut: string;
  password: string;
  fecha_nacimiento?: string;
  email: string;
  foto_perfil?: string;
  rol: number | string;
  telefono?: string;
  registro_superintendencia_salud?: string;
  mfa_habilitado?: boolean;
  is_active?: boolean;
}

export interface ActualizarUsuarioPayload {
  nombre?: string;
  rut?: string;
  password?: string;
  fecha_nacimiento?: string;
  email?: string;
  foto_perfil?: string;
  rol?: number | string;
  telefono?: string;
  registro_superintendencia_salud?: string;
  mfa_habilitado?: boolean;
  is_active?: boolean;
}

export async function obtenerUsuarios(): Promise<UsuarioCESFAM[]> {
  const res = await apiFetch(`${API_BASE}/usuarios/`);
  if (!res.ok) throw new Error("Error al obtener el listado de usuarios.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function crearUsuario(payload: CrearUsuarioPayload): Promise<UsuarioCESFAM> {
  const res = await apiFetch(`${API_BASE}/usuarios/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al crear usuario."));
  }
  return data;
}

export async function actualizarUsuario(id: number, payload: ActualizarUsuarioPayload): Promise<UsuarioCESFAM> {
  const res = await apiFetch(`${API_BASE}/usuarios/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al actualizar usuario."));
  }
  return data;
}

export async function eliminarUsuario(id: number): Promise<void> {
  const res = await apiFetch(`${API_BASE}/usuarios/${id}/`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(extraerMensajeError(data, "Error al eliminar usuario."));
  }
}

export interface RolRBACPayload {
  codigo: string;
  nombre: string;
  descripcion: string;
  puede_gestionar_usuarios?: boolean;
  puede_gestionar_inventario?: boolean;
  puede_dispensar?: boolean;
  puede_autorizar_controlados_isp?: boolean;
  puede_solicitar_reposicion_carro?: boolean;
  puede_ejecutar_reposicion_carro?: boolean;
  puede_auditar_dag?: boolean;
  requiere_mfa_obligatorio?: boolean;
}

export async function obtenerRoles(): Promise<RolRBAC[]> {
  const res = await apiFetch(`${API_BASE}/roles/`);
  if (!res.ok) throw new Error("Error al obtener los roles institucionales.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function crearRol(payload: RolRBACPayload): Promise<RolRBAC> {
  const res = await apiFetch(`${API_BASE}/roles/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al crear rol."));
  }
  return data;
}

export async function actualizarRol(id: number, payload: Partial<RolRBACPayload>): Promise<RolRBAC> {
  const res = await apiFetch(`${API_BASE}/roles/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al actualizar rol."));
  }
  return data;
}

export async function eliminarRol(id: number): Promise<void> {
  const res = await apiFetch(`${API_BASE}/roles/${id}/`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(extraerMensajeError(data, "Error al eliminar rol."));
  }
}

export async function obtenerConfiguracionSistemaAPI(): Promise<ConfiguracionSistemaDTO> {
  const res = await apiFetch(`${API_BASE}/sistema/configuracion/`);
  if (!res.ok) throw new Error("Error al consultar la configuración del sistema.");
  return res.json();
}

export async function actualizarConfiguracionSistemaAPI(
  payload: Partial<ConfiguracionSistemaDTO>
): Promise<ConfiguracionSistemaDTO> {
  const res = await apiFetch(`${API_BASE}/sistema/configuracion/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al guardar la configuración del sistema."));
  }
  return data;
}

export async function obtenerRespaldosSistemaAPI(): Promise<{
  politica_respaldo: {
    respaldo_automatico_habilitado: boolean;
    frecuencia_respaldo_horas: number;
    max_respaldos_retenidos: number;
    comando_programado_cli: string;
  };
  total_respaldos: number;
  respaldos: RespaldoSistemaDTO[];
}> {
  const res = await apiFetch(`${API_BASE}/sistema/respaldos/`);
  if (!res.ok) throw new Error("Error al consultar respaldos periódicos del sistema.");
  return res.json();
}

export async function ejecutarRespaldoSistemaAPI(motivo?: string): Promise<RespaldoSistemaDTO> {
  const res = await apiFetch(`${API_BASE}/sistema/respaldos/`, {
    method: "POST",
    body: JSON.stringify({
      motivo: motivo || "Respaldo institucional ejecutado desde Panel de Administración",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al generar respaldo periódico."));
  }
  return data;
}

export async function descargarRespaldoSistemaAPI(filename: string): Promise<void> {
  const res = await apiFetch(`${API_BASE}/sistema/respaldos/?download=${encodeURIComponent(filename)}`);
  if (!res.ok) throw new Error("No fue posible descargar el archivo de respaldo.");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ==============================================================================
// 3. INVENTARIO, CATEGORÍAS, LOTES FEFO Y ALERTAS Q.F. (MÓDULOS 3 Y 8)
// ==============================================================================

export async function obtenerCategoriasAPI(): Promise<CategoriaMedicamentoDTO[]> {
  const res = await apiFetch(`${API_BASE}/categorias/`);
  if (!res.ok) throw new Error("Error al consultar categorías farmacológicas.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function crearCategoriaAPI(payload: {
  codigo: string;
  nombre: string;
  descripcion?: string;
}): Promise<CategoriaMedicamentoDTO> {
  const res = await apiFetch(`${API_BASE}/categorias/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al crear categoría farmacológica."));
  }
  return data;
}

export async function obtenerMedicamentosConLotesFEFO(): Promise<MedicamentoArsenal[]> {
  const res = await apiFetch(`${API_BASE}/medicamentos/`);
  if (!res.ok) throw new Error("Error al consultar el catálogo de medicamentos CESFAM");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export interface MedicamentoBackendPayload {
  codigo_cenabast?: string;
  codigo_atc?: string;
  nombre_generico: string;
  concentracion: string;
  forma_farmaceutica: string;
  unidad_medida?: string;
  categoria?: number;
  categoria_nombre_input?: string;
  es_insumo_clinico?: boolean;
  es_controlado: boolean;
  tipo_controlado: string;
  requiere_cadena_frio: boolean;
  esencial_carro_paro: boolean;
  stock_minimo_alerta?: number;
  stock_critico_alerta: number;
  stock_bodega_inicial?: number;
  stock_vitrina_inicial?: number;
  dias_para_vencer_inicial?: number;
  numero_lote_inicial?: string;
}

export async function crearMedicamentoAPI(
  payload: MedicamentoBackendPayload
): Promise<MedicamentoArsenal> {
  const res = await apiFetch(`${API_BASE}/medicamentos/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al registrar medicamento en PostgreSQL."));
  }
  return data;
}

export async function actualizarMedicamentoAPI(
  id: number,
  payload: Partial<MedicamentoBackendPayload>
): Promise<MedicamentoArsenal> {
  const res = await apiFetch(`${API_BASE}/medicamentos/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al actualizar medicamento en PostgreSQL."));
  }
  return data;
}

export async function eliminarMedicamentoAPI(id: number): Promise<void> {
  const res = await apiFetch(`${API_BASE}/medicamentos/${id}/`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(extraerMensajeError(data, "Error al dar de baja el medicamento."));
  }
}

export async function crearLoteCENABASTAPI(payload: {
  medicamento: number;
  numero_lote: string;
  fecha_fabricacion: string;
  fecha_vencimiento: string;
  stock_bodega: number;
  stock_vitrina: number;
  guia_despacho_cenabast?: string;
  observaciones_qf?: string;
}): Promise<LoteFarmaceutico> {
  const res = await apiFetch(`${API_BASE}/lotes/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al recepcionar nuevo lote CENABAST."));
  }
  return data;
}

export async function obtenerAlertasVencimientoYStockAPI(): Promise<{
  fecha_corte: string;
  ventana_alerta_vencimiento_dias: number;
  total_lotes_en_alerta_vencimiento: number;
  alertas_vencimiento_lotes: LoteFarmaceutico[];
  total_alertas_quiebre_stock: number;
  alertas_quiebre_stock_cenabast: PrediccionDemandaMedicamento[];
}> {
  const res = await apiFetch(`${API_BASE}/alertas/`);
  if (!res.ok) throw new Error("Error al consultar alertas de stock y vencimiento.");
  return res.json();
}

export async function gestionarAlertaVencimientoQFAPI(payload: {
  lote_id: number;
  accion_qf: "EN_DEVOLUCION" | "PARA_DONACION";
  observaciones_qf?: string;
}): Promise<LoteFarmaceutico> {
  const res = await apiFetch(`${API_BASE}/alertas/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al registrar decisión preventiva del Q.F."));
  }
  return data;
}

export async function registrarBajaLoteAPI(
  loteId: number,
  payload: { tipo_accion: string; observacion?: string }
): Promise<{ folio_acta: string; unidades_retiradas: number }> {
  const res = await apiFetch(`${API_BASE}/lotes/${loteId}/registrar-baja/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403) {
    throw new Error(
      (data as Record<string, string>).detail ||
        "Acceso denegado (HTTP 403 RBAC): Solo personal de Farmacia puede dar de baja lotes."
    );
  }
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al procesar baja de lote."));
  }
  return data;
}

export async function traspasarBodegaVitrinaAPI(
  medicamentoId: number,
  cantidad: number,
  referencia = "TRASPASO-FEFO-UI"
): Promise<unknown> {
  const res = await apiFetch(`${API_BASE}/lotes/traspasar-bodega-vitrina/`, {
    method: "POST",
    body: JSON.stringify({ medicamento_id: medicamentoId, cantidad, referencia }),
  });
  if (!res.ok) throw new Error("No fue posible sincronizar el traspaso FEFO con el backend.");
  return res.json();
}

export async function obtenerMovimientosInventarioAPI(): Promise<MovimientoInventarioDTO[]> {
  const res = await apiFetch(`${API_BASE}/movimientos-inventario/`);
  if (!res.ok) throw new Error("Error al consultar el Kardex de movimientos de inventario.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

// ==============================================================================
// 4. RECETAS, DISPENSACIÓN Y CONTROLADOS ISP (MÓDULO 4)
// ==============================================================================

export async function obtenerRecetasAPI(pacienteRut?: string): Promise<RecetaMedicaBackendDTO[]> {
  const qs = pacienteRut ? `?paciente_rut=${encodeURIComponent(pacienteRut)}` : "";
  let res = await apiFetch(`${API_BASE}/recetas/${qs}`);
  // Si el token guardado en localStorage expiró y no se pudo refrescar, reintentar lectura pública supervisada
  if (res.status === 401) {
    res = await fetch(`${API_BASE}/recetas/${qs}`, {
      headers: { "Content-Type": "application/json" },
    });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      extraerMensajeError(data, `Error HTTP ${res.status} al consultar recetas médicas.`)
    );
  }
  return Array.isArray(data) ? data : data.results || [];
}

export async function crearRecetaMedicaAPI(payload: {
  folio_receta?: string;
  paciente?: number;
  paciente_rut_input?: string;
  paciente_nombre_input?: string;
  paciente_tramo_input?: string;
  programa_salud?: number | null;
  programa_asistencial_texto?: string;
  tipo_receta: TipoRecetaMedica;
  medico_prescriptor_nombre: string;
  medico_prescriptor_rut: string;
  medico_registro_sis?: string;
  diagnostico_cie10: string;
  fecha_emision?: string;
  fecha_vencimiento?: string;
  folio_archivo_retenida?: string;
  observaciones?: string;
  validar_fhir?: boolean;
  items_input: {
    medicamento_id: number;
    posologia: string;
    cantidad_prescrita: number;
  }[];
}): Promise<RecetaMedicaBackendDTO> {
  const res = await apiFetch(`${API_BASE}/recetas/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al registrar la receta médica."));
  }
  return data;
}

export async function visarRecetaQFAPI(
  recetaId: number,
  payload: {
    folio_archivo_retenida: string;
    observaciones_qf?: string;
    firma_qf?: string;
  }
): Promise<RecetaMedicaBackendDTO> {
  const res = await apiFetch(`${API_BASE}/recetas/${recetaId}/visar-qf/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403) {
    throw new Error(
      (data as Record<string, string>).detail ||
        "HTTP 403 RBAC: Solo el Químico Farmacéutico (o Admin) puede visar recetas controladas ISP."
    );
  }
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al visar la receta controlada."));
  }
  return data;
}

export interface DispensacionAsistencialPayload {
  receta_id?: number;
  paciente_rut: string;
  paciente_nombre: string;
  paciente_edad?: number;
  paciente_tramo?: string;
  programa?: string;
  receta_folio?: string;
  medico_nombre?: string;
  medico_rut?: string;
  es_retiro_tercero: boolean;
  tercero_nombre?: string;
  tercero_rut?: string;
  tercero_parentesco?: string;
  tercero_documento?: string;
  tercero_telefono?: string;
  autorizacion_excepcional_qf?: boolean;
  motivo_autorizacion_qf?: string;
  folio_retencion_isp?: string;
  validacion_qf_controlado?: boolean;
  permitir_respaldo_bodega?: boolean;
  firma_dispensador?: string;
  observaciones?: string;
  items: {
    medicamento_id?: number;
    codigo_cenabast?: string;
    nombre_generico?: string;
    cantidad: number;
    posologia?: string;
  }[];
}

export async function ejecutarDispensacionAsistencialAPI(
  payload: DispensacionAsistencialPayload
): Promise<{
  folio_comprobante: string;
  receta_id: number;
  folio_receta: string;
  estado_receta: string;
  comprobante_hash_sha256: string;
  impacto_stock: ImpactoStockDispensacionDTO[];
  dispensaciones: Record<string, unknown>[];
}> {
  const res = await apiFetch(`${API_BASE}/dispensaciones/registrar-entrega-asistencial/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403) {
    throw new Error(
      (data as Record<string, string>).detail ||
        "Acceso denegado (HTTP 403 RBAC): Su rol no está autorizado para dispensar medicamentos."
    );
  }
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al registrar la dispensación en el servidor."));
  }
  return data;
}

export async function obtenerDispensacionesAPI(): Promise<Record<string, unknown>[]> {
  const res = await apiFetch(`${API_BASE}/dispensaciones/`);
  if (!res.ok) throw new Error("Error al consultar historial de dispensaciones.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export interface AsientoLibroControladoBackend {
  id: number;
  folio_libro_isp: string;
  folio_receta_retenida: string;
  fecha_registro: string;
  paciente_nombre: string;
  paciente_rut: string;
  medicamento_nombre: string;
  medicamento_concentracion?: string;
  numero_lote: string;
  tipo_controlado: string;
  cantidad_egresada: number;
  saldo_posterior_lote: number;
  qf_nombre: string;
  firma_electronica_qf_sha256: string;
}

export async function obtenerLibroControladosISPAPI(): Promise<AsientoLibroControladoBackend[]> {
  const res = await apiFetch(`${API_BASE}/libro-controlados-isp/`);
  if (res.status === 403) {
    throw new Error("HTTP 403 Forbidden: Acceso al Libro Digital ISP exclusivo para Químico Farmacéutico y Admin.");
  }
  if (!res.ok) throw new Error("Error al consultar Libro Digital de Controlados ISP.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

// ==============================================================================
// 5. PROGRAMAS DE SALUD GES/AUGE, CRÓNICOS Y BUS HL7 FHIR (MÓDULO 5)
// ==============================================================================

export async function obtenerPacientesAPI(): Promise<PacienteBeneficiario[]> {
  const res = await apiFetch(`${API_BASE}/pacientes/`);
  if (!res.ok) throw new Error("Error al consultar padrón de pacientes FONASA.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function crearPacienteAPI(payload: {
  rut: string;
  nombres: string;
  apellidos: string;
  fecha_nacimiento: string;
  sexo?: "F" | "M" | "I";
  telefono: string;
  direccion: string;
  sector_cesfam?: "SECTOR_AZUL" | "SECTOR_VERDE" | "SECTOR_ROJO" | "SECTOR_AMARILLO";
  tramo_fonasa: "A" | "B" | "C" | "D";
  patologias_declaradas?: string;
}): Promise<PacienteBeneficiario> {
  const res = await apiFetch(`${API_BASE}/pacientes/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al registrar beneficiario FONASA."));
  }
  return data;
}

export async function actualizarPacienteAPI(
  id: number,
  payload: Partial<PacienteBeneficiario>
): Promise<PacienteBeneficiario> {
  const res = await apiFetch(`${API_BASE}/pacientes/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al actualizar ficha del paciente."));
  }
  return data;
}

export async function obtenerProgramasSaludAPI(): Promise<ProgramaSaludDTO[]> {
  const res = await apiFetch(`${API_BASE}/programas-salud/`);
  if (!res.ok) throw new Error("Error al consultar programas de salud pública.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function crearProgramaSaludAPI(payload: {
  codigo_minsal: string;
  nombre: string;
  tipo_programa: "GES_AUGE" | "CRONICO" | "APS_MINISTERIAL";
  numero_garantia_ges?: number | null;
  periodicidad_retiro_dias: number;
  descripcion?: string;
}): Promise<ProgramaSaludDTO> {
  const res = await apiFetch(`${API_BASE}/programas-salud/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al crear programa de salud."));
  }
  return data;
}

export async function obtenerInscripcionesProgramasAPI(): Promise<InscripcionProgramaSaludDTO[]> {
  const res = await apiFetch(`${API_BASE}/inscripciones-programas/`);
  if (!res.ok) throw new Error("Error al consultar inscripciones GES/Crónicos.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function crearInscripcionProgramaAPI(payload: {
  paciente: number;
  programa: number;
  medicamento: number;
  dosis_mensual_unidades: number;
  cuotas_totales_autorizadas: number;
  fecha_proximo_retiro: string;
  fecha_vencimiento_cobertura: string;
}): Promise<InscripcionProgramaSaludDTO> {
  const res = await apiFetch(`${API_BASE}/inscripciones-programas/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al inscribir paciente en programa de salud."));
  }
  return data;
}

export async function actualizarInscripcionProgramaAPI(
  id: number,
  payload: Partial<InscripcionProgramaSaludDTO>
): Promise<InscripcionProgramaSaludDTO> {
  const res = await apiFetch(`${API_BASE}/inscripciones-programas/${id}/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al actualizar cuota/estado de inscripción."));
  }
  return data;
}

export async function validarCoberturaFHIRAPI(
  paciente_id: number,
  receta_id?: number
): Promise<HL7FHIRValidationLogRecord> {
  const res = await apiFetch(`${API_BASE}/interoperabilidad-fhir/validar-cobertura/`, {
    method: "POST",
    body: JSON.stringify({ paciente_id, ...(receta_id ? { receta_id } : {}) }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al validar cobertura gratuita en Bus HL7 FHIR."));
  }
  return data;
}

// ==============================================================================
// 6. CARROS CLÍNICOS, ALERTAS DE CARROS Y REPOSICIONES (MÓDULOS 6 Y 7)
// ==============================================================================

export async function operarCarroClinicoAPI(payload: {
  tipo_carro: "CARRO_PARO" | "CARRO_UNIDOSIS";
  codigo_carro?: string;
  modo: "CONSUMO" | "REPOSICION_FEFO";
  motivo: string;
  nuevo_sello_seguridad?: string;
  items: { medicamento_id?: number; codigo_cenabast?: string; nombre?: string; cantidad: number }[];
}): Promise<Record<string, unknown>> {
  const res = await apiFetch(`${API_BASE}/carros-clinicos/operacion-asistencial/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 403) {
    throw new Error(
      (data as Record<string, string>).detail ||
        "Acceso denegado (HTTP 403 RBAC) en operación de Carro Clínico."
    );
  }
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al operar Carro Clínico."));
  }
  return data;
}

export async function obtenerAlertasCarrosAPI(): Promise<{
  total_alertas_carros: number;
  alertas: AlertaCarroClinicoDTO[];
}> {
  const res = await apiFetch(`${API_BASE}/carros-clinicos/alertas-carros/`);
  if (!res.ok) throw new Error("Error al consultar alertas de carros clínicos.");
  return res.json();
}

export async function obtenerReposicionesCarrosAPI(): Promise<ReposicionCarroBackendDTO[]> {
  const res = await apiFetch(`${API_BASE}/reposiciones-carros/`);
  if (!res.ok) throw new Error("Error al consultar solicitudes de reposición de carros.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function aprobarReposicionCarroFEFOAPI(
  reposicionId: number,
  payload: {
    nuevo_sello_seguridad: string;
    cantidades_autorizadas?: Record<string, number>;
    observaciones?: string;
  }
): Promise<ReposicionCarroBackendDTO> {
  const res = await apiFetch(`${API_BASE}/reposiciones-carros/${reposicionId}/aprobar-fefo/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al aprobar reposición FEFO del carro."));
  }
  return data;
}

export async function rechazarReposicionCarroAPI(
  reposicionId: number,
  observaciones: string
): Promise<ReposicionCarroBackendDTO> {
  const res = await apiFetch(`${API_BASE}/reposiciones-carros/${reposicionId}/rechazar/`, {
    method: "POST",
    body: JSON.stringify({ observaciones }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "Error al observar/rechazar la reposición."));
  }
  return data;
}

// ==============================================================================
// 7. DASHBOARD, REPORTES OFICIALES PDF/EXCEL Y AUDITORÍA DAG (MÓDULOS 9 Y 10)
// ==============================================================================

export async function obtenerDashboardResumenAPI(): Promise<DashboardResumenDTO> {
  const res = await apiFetch(`${API_BASE}/dashboard-resumen/`);
  if (!res.ok) throw new Error("Error al consultar indicadores del Dashboard CESFAM.");
  return res.json();
}

export async function descargarReporteOficialBackend(
  formato: "pdf" | "xlsx" | "csv",
  tipoReporte: string
): Promise<void> {
  const endpoint =
    formato === "pdf"
      ? `${API_BASE}/reportes/exportar-pdf/?tipo=${encodeURIComponent(tipoReporte)}`
      : `${API_BASE}/reportes/exportar-excel/?tipo=${encodeURIComponent(tipoReporte)}&formato=${formato}`;

  const res = await apiFetch(endpoint);
  if (!res.ok) throw new Error("No fue posible generar el reporte oficial desde el servidor.");
  const blob = await res.blob();
  const ext = formato === "pdf" ? "pdf" : formato === "xlsx" ? "xlsx" : "csv";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Reporte_Oficial_CESFAM_${tipoReporte}_${new Date().toISOString().slice(0, 10)}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface VerificacionCadenaDAGResponse {
  normativa: string;
  algoritmo_criptografico: string;
  total_nodos_auditados: number;
  cadena_integra: boolean;
  ultimo_hash_verificado: string;
  anomalia_detectada: unknown[];
}

export async function verificarCadenaAuditoriaDAGAPI(): Promise<VerificacionCadenaDAGResponse> {
  const res = await apiFetch(`${API_BASE}/security/verify-audit-chain/`);
  if (!res.ok) throw new Error("Error al verificar la integridad criptográfica del DAG.");
  return res.json();
}

export async function obtenerPrediccionDemanda90Dias(): Promise<{
  establecimiento: string;
  horizonte_prediccion_dias: number;
  resumen_ejecutivo: {
    total_medicamentos_evaluados: number;
    distribucion_riesgo_quiebre: Record<string, number>;
    total_unidades_a_solicitar_cenabast: number;
  };
  predicciones_por_medicamento: PrediccionDemandaMedicamento[];
}> {
  const res = await apiFetch(`${API_BASE}/prediccion-demanda-cenabast/?horizonte_dias=90`);
  if (!res.ok) throw new Error("Error al calcular la predicción de demanda a 90 días");
  return res.json();
}

export async function obtenerAuditoriaDAG(): Promise<ImmutableAuditDAGNode[]> {
  const res = await apiFetch(`${API_BASE}/auditoria-dag/`);
  if (!res.ok) throw new Error("Error al consultar la cadena ImmutableAuditDAG");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function obtenerLogsHL7FHIR(): Promise<HL7FHIRValidationLogRecord[]> {
  const res = await apiFetch(`${API_BASE}/interoperabilidad-fhir/`);
  if (!res.ok) throw new Error("Error al consultar logs HL7 FHIR MINSAL/FONASA");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}


// ==============================================================================
// 8. ASISTENTE IA FARMACÉUTICO CESFAM (VOZ + TEXTO + CONTEXTO FEFO EN VIVO)
// ==============================================================================

export interface RespuestaAsistenteIA {
  respuesta: string;
  motor: string;
  accion_sugerida?: {
    vista: string;
    label: string;
  } | null;
}

export async function consultarAsistenteIAAPI(
  mensaje: string,
  historial: { rol: "usuario" | "asistente"; texto: string }[] = []
): Promise<RespuestaAsistenteIA> {
  const res = await apiFetch(`${API_BASE}/asistente-ia/consultar/`, {
    method: "POST",
    body: JSON.stringify({ mensaje, historial }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "No fue posible consultar al Asistente IA."));
  }
  return data;
}

export interface SolicitudBodegaODevolucionPayload {
  tipo_operacion: "SOLICITUD_BODEGA" | "DEVOLUCION_UNIDOSIS";
  folio: string;
  fecha_hora?: string;
  solicitante_nombre: string;
  solicitante_rut: string;
  unidad_destino: string;
  prioridad_o_estado: string;
  observacion: string;
  codigo_verificacion?: string;
  items: {
    medicamento_id?: number;
    nombre: string;
    concentracion: string;
    cantidad: number;
    lote: string;
    detalle_extra?: string;
  }[];
}

export async function registrarSolicitudBodegaODevolucionAPI(
  payload: SolicitudBodegaODevolucionPayload
): Promise<{ folio: string; tipo_operacion: string; hash_dag_sha256: string; items_registrados: number }> {
  const res = await apiFetch(`${API_BASE}/carros-clinicos/solicitudes-bodega-unidosis/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "No fue posible persistir la solicitud en PostgreSQL."));
  }
  return data;
}

export interface SolicitudBodegaUnidosisBackendRecord {
  id: string;
  origen: "BODEGA" | "UNIDOSIS";
  fechaHora: string;
  solicitanteNombre: string;
  solicitanteRut: string;
  unidadDestino: string;
  prioridadOEstado: string;
  observacion: string;
  totalTipos: number;
  totalUnidades: number;
  codigoVerificacion: string;
  hashDag?: string;
  items: {
    nombre: string;
    concentracion: string;
    cantidad: number;
    lote: string;
    detalleExtra?: string;
  }[];
}

export async function obtenerSolicitudesBodegaUnidosisAPI(): Promise<SolicitudBodegaUnidosisBackendRecord[]> {
  const res = await apiFetch(`${API_BASE}/carros-clinicos/solicitudes-bodega-unidosis/`);
  if (!res.ok) throw new Error("No fue posible consultar solicitudes de bodega/unidosis en servidor.");
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

// ==============================================================================
// 11. CADENA DE FRÍO (2°C - 8°C), MERMAS / CUARENTENA Y DOTACIÓN DE CARROS
// ==============================================================================

export interface RegistroCadenaFrioBackendDTO {
  id: number;
  codigo_registro: string;
  fecha: string;
  turno: string;
  refrigerador: string;
  temperatura_c: number;
  en_rango_optimo: boolean;
  responsable_nombre: string;
  observaciones: string;
  fecha_registro: string;
}

export async function obtenerCadenaFrioAPI(): Promise<RegistroCadenaFrioBackendDTO[]> {
  const res = await apiFetch(`${API_BASE}/cadena-frio/`);
  if (!res.ok) throw new Error("Error al consultar bitácora de Cadena de Frío.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function registrarCadenaFrioAPI(payload: {
  fecha: string;
  turno: string;
  refrigerador: string;
  temperatura_c: number;
  responsable_nombre: string;
  observaciones?: string;
}): Promise<RegistroCadenaFrioBackendDTO> {
  const res = await apiFetch(`${API_BASE}/cadena-frio/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "No fue posible registrar el control de Cadena de Frío."));
  }
  return data;
}

export interface ActaMermaBackendDTO {
  id: number;
  codigo_merma: string;
  folio_acta: string;
  medicamento: number | null;
  medicamento_nombre: string;
  lote: number | null;
  numero_lote: string;
  cantidad: number;
  motivo: string;
  estado: "EN_CUARENTENA" | "DESTRUIDO_ISP";
  responsable_nombre: string;
  observaciones: string;
  fecha_registro: string;
  fecha_destruccion: string | null;
}

export async function obtenerMermasCuarentenaAPI(): Promise<ActaMermaBackendDTO[]> {
  const res = await apiFetch(`${API_BASE}/mermas-cuarentena/`);
  if (!res.ok) throw new Error("Error al consultar actas de merma y cuarentena.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}

export async function registrarMermaCuarentenaAPI(payload: {
  medicamento?: number;
  medicamento_nombre: string;
  numero_lote: string;
  cantidad: number;
  motivo: string;
  estado?: "EN_CUARENTENA" | "DESTRUIDO_ISP";
  responsable_nombre: string;
  observaciones?: string;
}): Promise<ActaMermaBackendDTO> {
  const res = await apiFetch(`${API_BASE}/mermas-cuarentena/`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "No fue posible registrar el acta de merma/cuarentena."));
  }
  return data;
}

export async function marcarMermaDestruidaISPAPI(actaId: number): Promise<ActaMermaBackendDTO> {
  const res = await apiFetch(`${API_BASE}/mermas-cuarentena/${actaId}/marcar-destruido/`, {
    method: "POST",
    body: JSON.stringify({}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(extraerMensajeError(data, "No fue posible marcar la merma como destruida ante el ISP."));
  }
  return data;
}

export interface StockCarroBackendDTO {
  id: number;
  carro: number;
  medicamento: number;
  medicamento_nombre: string;
  medicamento_concentracion: string;
  lote_asignado: number | null;
  numero_lote: string;
  fecha_vencimiento_lote: string;
  dias_para_vencer_lote: number;
  cantidad_estandar: number;
  cantidad_actual: number;
  diferencia_faltante: number;
}

export interface CarroClinicoBackendDTO {
  id: number;
  codigo_carro: string;
  nombre: string;
  tipo_carro: "CARRO_PARO" | "CARRO_UNIDOSIS";
  ubicacion_clinica: string;
  codigo_sello_seguridad: string;
  estado: string;
  responsable_qf_nombre: string;
  ultima_revision: string;
  dotacion: StockCarroBackendDTO[];
}

export async function obtenerCarrosClinicosAPI(): Promise<CarroClinicoBackendDTO[]> {
  const res = await apiFetch(`${API_BASE}/carros-clinicos/`);
  if (!res.ok) throw new Error("Error al consultar dotación de carros clínicos.");
  const data = await res.json();
  return Array.isArray(data) ? data : data.results || [];
}
