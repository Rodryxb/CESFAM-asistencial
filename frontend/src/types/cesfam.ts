/**
 * Contratos de Datos Estrictos (TypeScript) para el Sistema Web de Gestión
 * de Farmacia Asistencial CESFAM (Red Pública MINSAL).
 *
 * Cumple exclusión estricta del sector público:
 * CERO ventas comerciales, CERO POS, CERO boletas/facturas, CERO Isapres, CERO precios.
 */

export type CodigoRolRBAC = "ADMIN" | "QF" | "TECNICO" | "CLINICO";
export type TramoFonasa = "A" | "B" | "C" | "D" | "P" | "I" | "NA" | "";
export type SemaforoFEFO = "VERDE" | "AMARILLO" | "ROJO";
export type TipoControlISP = "NO_CONTROLADO" | "PSICOTROPICO" | "ESTUPEFACIENTE";
export type TipoRecetaMedica = "FISICA" | "DIGITAL" | "RETENIDA";
export type TipoCarroClinico = "CARRO_PARO" | "CARRO_UNIDOSIS";
export type NivelRiesgoQuiebre = "CRITICO" | "ALTO" | "MEDIO" | "OPTIMO";

export interface RolRBAC {
  id: number;
  codigo: CodigoRolRBAC | string;
  nombre: string;
  descripcion: string;
  puede_gestionar_usuarios: boolean;
  puede_gestionar_inventario: boolean;
  puede_dispensar: boolean;
  puede_autorizar_controlados_isp: boolean;
  puede_solicitar_reposicion_carro: boolean;
  puede_ejecutar_reposicion_carro: boolean;
  puede_auditar_dag: boolean;
  requiere_mfa_obligatorio: boolean;
  total_usuarios?: number;
}

export interface UsuarioCESFAM {
  id: number;
  username: string;
  rut: string;
  first_name: string;
  last_name: string;
  nombre_completo: string;
  email: string;
  fecha_nacimiento?: string | null;
  foto_perfil?: string;
  telefono?: string;
  rol: number | null;
  rol_detalle?: RolRBAC | null;
  codigo_rol: string;
  registro_superintendencia_salud?: string;
  mfa_habilitado: boolean;
  debe_cambiar_password?: boolean;
  establecimiento?: string;
  is_active: boolean;
}

export interface CredencialesLogin {
  rut: string;
  password: string;
  codigo_mfa_totp?: string;
}

export interface AuthSessionResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in_seconds: number;
  mfa_required: boolean;
  mfa_verified: boolean;
  dev_totp_hint?: string;
  user: UsuarioCESFAM & {
    rol_nombre: string;
    permisos: {
      puede_gestionar_usuarios: boolean;
      puede_gestionar_inventario: boolean;
      puede_dispensar: boolean;
      puede_autorizar_controlados_isp: boolean;
      puede_solicitar_reposicion_carro?: boolean;
      puede_ejecutar_reposicion_carro?: boolean;
      puede_auditar_dag: boolean;
    };
  };
}

export interface PacienteBeneficiario {
  id: number;
  rut: string;
  nombres: string;
  apellidos: string;
  nombre_completo: string;
  fecha_nacimiento: string;
  sexo: "F" | "M" | "I";
  telefono: string;
  direccion: string;
  sector_cesfam?: "SALON_PRACTICA" | "SECTOR_AZUL" | "SECTOR_VERDE" | "SECTOR_ROJO" | "SECTOR_AMARILLO" | string;
  tramo_fonasa?: TramoFonasa;
  patologias_declaradas: string;
  activo: boolean;
}

export interface CategoriaMedicamentoDTO {
  id: number;
  codigo: string;
  nombre: string;
  descripcion: string;
}

export interface LoteFarmaceutico {
  id: number;
  numero_lote: string;
  medicamento: number;
  medicamento_nombre: string;
  codigo_cenabast: string;
  fecha_fabricacion: string;
  fecha_vencimiento: string;
  stock_bodega: number;
  stock_vitrina: number;
  stock_total: number;
  estado_lote: "DISPONIBLE" | "CUARENTENA" | "VENCIDO" | "EN_DEVOLUCION" | "PARA_DONACION";
  dias_para_vencer: number;
  esta_vencido: boolean;
  semaforo_vencimiento: SemaforoFEFO;
  es_habil_fefo: boolean;
  guia_despacho_cenabast: string;
  observaciones_qf?: string;
}

export interface MedicamentoArsenal {
  id: number;
  codigo_cenabast: string;
  codigo_atc: string;
  nombre_generico: string;
  concentracion: string;
  forma_farmaceutica: string;
  unidad_medida: string;
  categoria?: number;
  categoria_nombre: string;
  es_insumo_clinico?: boolean;
  es_controlado: boolean;
  tipo_controlado: TipoControlISP;
  requiere_receta_retenida: boolean;
  requiere_cadena_frio: boolean;
  esencial_carro_paro: boolean;
  stock_minimo_alerta: number;
  stock_critico_alerta: number;
  descripcion?: string;
  foto_url?: string;
  lotes: LoteFarmaceutico[];
}

export interface ProgramaSaludDTO {
  id: number;
  codigo_minsal: string;
  nombre: string;
  tipo_programa: "GES_AUGE" | "CRONICO" | "APS_MINISTERIAL";
  numero_garantia_ges?: number | null;
  periodicidad_retiro_dias: number;
  descripcion: string;
  activo: boolean;
}

export interface InscripcionProgramaSaludDTO {
  id: number;
  paciente: number;
  paciente_nombre: string;
  paciente_rut: string;
  programa: number;
  programa_nombre: string;
  medicamento: number;
  medicamento_nombre: string;
  dosis_mensual_unidades: number;
  cuotas_totales_autorizadas: number;
  cuotas_consumidas: number;
  cuotas_pendientes: number;
  tiene_cuota_disponible: boolean;
  fecha_inscripcion: string;
  fecha_ultimo_retiro: string | null;
  fecha_proximo_retiro: string;
  fecha_vencimiento_cobertura: string;
  estado: "ACTIVA" | "SUSPENDIDA" | "FINALIZADA" | "VENCIDA";
}

export interface DetalleRecetaBackendDTO {
  id: number;
  receta: number;
  medicamento: number;
  medicamento_nombre: string;
  medicamento_concentracion?: string;
  medicamento_codigo_cenabast?: string;
  medicamento_es_controlado?: boolean;
  medicamento_tipo_controlado?: TipoControlISP;
  medicamento_stock_vitrina?: number;
  medicamento_stock_bodega?: number;
  posologia: string;
  cantidad_prescrita: number;
  cantidad_dispensada: number;
  saldo_pendiente: number;
}

export interface RecetaMedicaBackendDTO {
  id: number;
  folio_receta: string;
  paciente: number;
  paciente_nombre: string;
  paciente_rut: string;
  paciente_tramo?: TramoFonasa;
  paciente_edad?: number;
  programa_salud: number | null;
  programa_nombre?: string | null;
  tipo_receta: TipoRecetaMedica;
  medico_prescriptor_nombre: string;
  medico_prescriptor_rut: string;
  medico_registro_sis: string;
  diagnostico_cie10: string;
  fecha_emision: string;
  fecha_vencimiento: string;
  estado: "VIGENTE" | "DISPENSADA_PARCIAL" | "DISPENSADA_TOTAL" | "VENCIDA" | "ANULADA";
  esta_vigente: boolean;
  tiene_controlados?: boolean;
  visada_qf?: boolean;
  folio_archivo_retenida: string;
  observaciones: string;
  detalles: DetalleRecetaBackendDTO[];
}

export interface ImpactoStockDispensacionDTO {
  medicamento_id: number;
  medicamento_nombre: string;
  numero_lote: string;
  fecha_vencimiento: string;
  cantidad_entregada: number;
  stock_anterior: number;
  stock_posterior: number;
  stock_total_medicamento: number;
  stock_minimo: number;
  en_quiebre: boolean;
}

export interface ValidacionArchivoRecetaDTO {
  archivo_seguro: boolean;
  nombre_archivo: string;
  extension?: string;
  mime_type_verificado: string;
  tamano_bytes: number;
}

export interface MovimientoInventarioDTO {
  id: number;
  tipo_movimiento:
    | "INGRESO_CENABAST"
    | "TRASPASO_BODEGA_VITRINA"
    | "DISPENSACION_PACIENTE"
    | "REPOSICION_CARRO"
    | "BAJA_O_DEVOLUCION";
  medicamento: number;
  medicamento_nombre: string;
  medicamento_concentracion?: string;
  codigo_cenabast?: string;
  lote: number;
  numero_lote: string;
  cantidad: number;
  ubicacion_origen: string;
  ubicacion_destino: string;
  stock_bodega_resultante: number;
  stock_vitrina_resultante: number;
  usuario_responsable: number;
  usuario_responsable_nombre?: string;
  usuario_responsable_rut?: string;
  referencia_operacion: string;
  fecha_movimiento: string;
}

export interface AlertaCarroClinicoDTO {
  carro_id: number;
  carro_codigo: string;
  carro_nombre: string;
  tipo_carro: TipoCarroClinico;
  ubicacion: string;
  medicamento_id: number;
  medicamento_nombre: string;
  numero_lote: string;
  fecha_vencimiento: string;
  dias_para_vencer: number;
  cantidad_actual: number;
  cantidad_estandar: number;
  diferencia_faltante: number;
  severidad: "CRITICO" | "ALTO" | "MEDIO" | "OPTIMO";
  detalle_alerta: string;
}

export interface DetalleReposicionCarroDTO {
  id: number;
  reposicion: number;
  medicamento: number;
  medicamento_nombre: string;
  medicamento_concentracion?: string;
  cantidad_consumida: number;
  cantidad_solicitada: number;
  cantidad_repuesta: number;
  diferencia_stock: number;
  lote_origen_fefo: number | null;
  numero_lote_fefo: string | null;
}

export interface ReposicionCarroBackendDTO {
  id: number;
  codigo_solicitud: string;
  carro: number;
  carro_codigo: string;
  carro_nombre: string;
  tipo_carro?: TipoCarroClinico;
  solicitado_por: number;
  solicitado_por_nombre?: string;
  solicitado_por_rut?: string;
  aprobado_por: number | null;
  aprobado_por_nombre?: string | null;
  motivo_consumo: string;
  estado: "SOLICITADA" | "APROBADA_EJECUTADA" | "RECHAZADA";
  nuevo_sello_seguridad: string;
  fecha_solicitud: string;
  fecha_ejecucion: string | null;
  observaciones: string;
  diferencia_total: number;
  detalles: DetalleReposicionCarroDTO[];
}

export interface IndicadorCategoriaDTO {
  categoria_id: number;
  codigo: string;
  categoria: string;
  total_productos: number;
  stock_bodega: number;
  stock_vitrina: number;
  stock_total: number;
  lotes_por_vencer_90d: number;
  productos_criticos: number;
  unidades_dispensadas: number;
}

export interface IndicadorProductoDTO {
  medicamento_id: number;
  codigo_cenabast: string;
  nombre: string;
  categoria: string;
  stock_bodega: number;
  stock_vitrina: number;
  stock_total: number;
  unidades_dispensadas: number;
  en_alerta_critica: boolean;
}

export interface DashboardResumenDTO {
  indicadores_inventario: {
    total_medicamentos_catalogo: number;
    total_lotes_registrados: number;
    semaforo_vencimiento_lotes: Record<SemaforoFEFO, number>;
  };
  indicadores_asistenciales: {
    pacientes_activos_fonasa: number;
    inscripciones_ges_cronicos_activas: number;
    dispensaciones_totales: number;
    registros_libro_controlados_isp: number;
    carros_clinicos_operativos: number;
    alertas_carros_faltantes_o_vencimiento?: number;
    reposiciones_carros_pendientes?: number;
  };
  indicadores_por_categoria?: IndicadorCategoriaDTO[];
  indicadores_por_producto?: IndicadorProductoDTO[];
  auditoria_y_fhir_no_estructurado: {
    nodos_immutable_audit_dag: number;
    cadena_sha256_integra: boolean;
    transacciones_hl7_fhir_minsal: number;
  };
  resumen_prediccion_demanda_90d: {
    total_medicamentos_evaluados: number;
    distribucion_riesgo_quiebre: Record<string, number>;
    total_unidades_a_solicitar_cenabast: number;
  };
}

export interface ConfiguracionSistemaDTO {
  sigla: string;
  establecimiento_nombre: string;
  codigo_deis_minsal: string;
  servicio_salud: string;
  horario_asistencial: string;
  umbral_vencimiento_critico_dias: number;
  umbral_vencimiento_alerta_dias: number;
  horizonte_prediccion_dias: number;
  factor_seguridad_cenabast: number;
  respaldo_automatico_habilitado: boolean;
  frecuencia_respaldo_horas: number;
  max_respaldos_retenidos: number;
  logo_url?: string;
  actualizado_en?: string;
}

export interface RespaldoSistemaDTO {
  backup_id: string;
  filename: string;
  fecha_generacion: string;
  size_bytes: number;
  total_registros: number;
  sha256_checksum: string;
  origen: string;
  motivo: string;
  ejecutado_por?: string;
}

export interface PrediccionDemandaMedicamento {
  medicamento_id: number;
  codigo_cenabast: string;
  nombre_generico: string;
  concentracion: string;
  es_controlado_isp: boolean;
  tipo_controlado: TipoControlISP;
  horizonte_analisis_dias: number;
  inventario_actual: {
    stock_bodega_habil: number;
    stock_vitrina_habil: number;
    stock_util_total: number;
    stock_vencido_bloqueado_fefo: number;
    stock_vence_dentro_90_dias: number;
    distribucion_semaforo_lotes: Record<SemaforoFEFO, number>;
  };
  proyeccion_demanda_90_dias: {
    pacientes_ges_activos: number;
    pacientes_cronicos_activos: number;
    cuotas_pendientes_90_dias: number;
    demanda_programas_ges_cronicos_unidades: number;
    demanda_basal_morbilidad_carros_unidades: number;
    demanda_total_proyectada_90_dias: number;
    margen_seguridad_15_pct: number;
    requerimiento_bruto_90_dias: number;
  };
  indicadores_riesgo_y_abastecimiento: {
    consumo_diario_estimado: number;
    dias_autonomia_estimados: number;
    balance_proyectado_90_dias: number;
    nivel_riesgo_quiebre: NivelRiesgoQuiebre;
    sugerencia_abastecimiento_cenabast_unidades: number;
    multiplo_embalaje_cenabast: number;
    normativa_abastecimiento: string;
    accion_recomendada: string;
  };
}

/**
 * Componente No Estructurado 1 (JSONB con Índice GIN en PostgreSQL):
 * Registro de Auditoría Inmutable encadenado con SHA-256 bajo norma ALCOA+ del ISP.
 */
export interface ImmutableAuditDAGNode {
  id: number;
  event_uuid: string;
  timestamp: string;
  actor_rut: string;
  actor_role: CodigoRolRBAC | string;
  actor_email?: string;
  actor_nombre?: string;
  actor_username?: string;
  ip_address: string;
  action_type: string;
  entity_type: string;
  entity_id: string;
  payload_json: Record<string, unknown>;
  previous_hash: string;
  current_hash: string;
}

/**
 * Componente No Estructurado 2 (JSONB con Índices GIN en PostgreSQL):
 * Recursos HL7 FHIR R4 (Patient, Coverage, MedicationRequest) del Bus MINSAL/FONASA.
 */
export interface HL7FHIRValidationLogRecord {
  id: number;
  transaction_uuid: string;
  paciente_rut: string;
  paciente_nombre: string;
  bus_endpoint: string;
  fhir_version: string;
  tramo_fonasa_confirmado: TramoFonasa;
  cobertura_gratuita_confirmada: boolean;
  estado_validacion: string;
  patient_resource: Record<string, unknown>;
  coverage_resource: Record<string, unknown>;
  medication_request_resource: Record<string, unknown>;
  operation_outcome_resource: Record<string, unknown>;
  fecha_validacion: string;
}
