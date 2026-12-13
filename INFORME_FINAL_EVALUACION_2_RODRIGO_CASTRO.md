# INFORME TÉCNICO FINAL — EVALUACIÓN 2 (PROYECTO INTEGRADO AP-N4-C1)
## Sistema Web de Gestión para Farmacia Asistencial CESFAM (Red Pública MINSAL / APS)

- **Autor:** Rodrigo Bastián Castro Sandoval
- **Asignatura / Nivel:** Proyecto Integrado — Ingeniería en Informática (AP-N4-C1)
- **Establecimiento Modelo:** CESFAM Dr. Salvador Allende (Atención Primaria de Salud — Red Pública MINSAL)
- **Stack Tecnológico:** Python 3.12 · Django 5 + Django REST Framework · PostgreSQL (Híbrido Relacional ACID + Documental `JSONB` con Índices `GIN`) · React 18 + TypeScript 5.6 + TailwindCSS + Vite 5.4
- **Alcance Institucional Estricto:** **100% Salud Pública Asistencial Gratuita (FONASA Tramos A, B, C y D — Copago Cero APS)**. Excluye de raíz ventas comerciales, POS, precios unitarios, IVA, boletas/facturas tributarias, Isapres y perfiles de vendedor.

---

## 1. Arquitectura de Software y Diseño Limpio de 3 Capas

El sistema implementa una arquitectura desacoplada orientada a servicios clínicos de misión crítica bajo el modelo arquitectónico **4+1 de Kruchten**:

1. **Capa de Presentación Accesible ("Cero Fricción" — React 18 + TypeScript):**
   - SPA tipada con barra lateral fija (`sticky top-0 h-screen`), persistencia de estado y sesión en `localStorage` con sincronización entre pestañas (`StorageEvent`), modo **Alto Contraste WCAG AAA** jerarquizado y escalado tipográfico accesible.
   - Integrada con el backend REST mediante cliente HTTP tipado (`frontend/src/services/cesfamApi.ts`) sobre `/api/v1/`, gestionando respuestas normativas y códigos de autorización (`HTTP 200`, `201`, `400`, `401`, `403 Forbidden`).
2. **Capa de Lógica de Negocio, Seguridad TI y Servicios Sanitarios (Django REST Framework):**
   - **`FEFOService` (`backend/core/services/fefo_service.py`):** Motor transaccional atómico para preselección del lote hábil más próximo a vencer (*First Expired, First Out*), bloqueo automático de vencidos, partición multi-lote, dispensación asistencial (titular o tercero autorizado bajo Ley N° 20.584), visación excepcional Q.F. ante retiro anticipado, despacho de controlados ISP, consumo/reposición de Carros Clínicos y bajas sanitarias de lotes.
   - **`AuditDAGService` (`backend/core/services/audit_dag_service.py`):** Cadena criptográfica inmutable tipo DAG (*Directed Acyclic Graph*) encadenada con **SHA-256** bajo estándar **ALCOA+** del Instituto de Salud Pública (ISP).
   - **`DemandPredictionService` (`backend/core/services/demand_prediction_service.py`):** Proyección de demanda a 90 días cruzando consumo histórico e inscripciones activas de cuotas GES/AUGE y Crónicos para sugerir abastecimiento CENABAST (Ley N° 21.198).
   - **`HL7FHIRService` (`backend/core/services/hl7_fhir_service.py`):** Interoperabilidad documental con bus MINSAL/FONASA empleando recursos **HL7 FHIR R4 (`Patient`, `Coverage`, `MedicationRequest`, `OperationOutcome`)**.
3. **Capa de Datos Híbrida (PostgreSQL Relacional + No Estructurado `JSONB` / `GIN`):**
   - **Modelo Estructurado SQL (Criterio 2.1.4.8):** Entidades normalizadas en 3FN con integridad referencial estricta (`ON DELETE PROTECT / RESTRICT`), `UniqueConstraint` y `CheckConstraint` de dominio que impiden físicamente existencias negativas (`stock_bodega >= 0`, `stock_vitrina >= 0`, `cantidad_actual >= 0`), incoherencia en controlados D.S. 404/405 o sobrecupo de cuotas GES.
   - **Modelo No Estructurado Documental (Criterio 2.1.4.9):** Tablas `immutable_audit_dag` (`payload_json JSONB` + `idx_audit_dag_payload_gin`) y `hl7_fhir_validation_log` (`patient_resource`, `coverage_resource`, `medication_request_resource JSONB` + índices `GIN`), protegidas con triggers `BEFORE UPDATE OR DELETE` en PostgreSQL (`database/schema_postgresql.sql`).

---

## 2. Integración End-to-End de Flujos Críticos y Persistencia Real

Todos los módulos operativos conectan la interfaz React con Django REST Framework y PostgreSQL:

| Módulo / Requerimiento | Endpoint RESTful Principal (`/api/v1/`) | Reglas Sanitarias, Concurrencia y Trazabilidad Aplicadas |
| :--- | :--- | :--- |
| **Autenticación RUT + JWT + MFA (RF-01)** | `POST /api/v1/security/auth/login/`<br>`POST /api/v1/security/auth/verify-mfa/`<br>`POST /api/v1/security/auth/refresh/` | Validación Módulo 11 de RUT chileno, emisión JWT HS256 (15 min), rotación de `refresh_token` con revocación `jti` Anti-Replay y desafío TOTP RFC 6238 obligatorio para `QF` y `ADMIN`. |
| **Usuarios, Roles, Configuración y Respaldos (RF-01, RF-02, RNF Disponibilidad)** | `GET/POST/PATCH/DELETE /api/v1/usuarios/`<br>`GET/POST/PATCH/DELETE /api/v1/roles/`<br>`GET/PATCH /api/v1/sistema/configuracion/`<br>`GET/POST /api/v1/sistema/respaldos/` | Exclusivo para `ADMIN` con MFA verificado (`IsAdministradorCESFAM`). Mantiene RUT, nombre, correo y teléfono; persiste parámetros normativos y ejecuta **respaldos periódicos íntegros con checksum SHA-256** (`manage.py backup_cesfam`), rotación automática y registro en `ImmutableAuditDAG`. |
| **Registro de Recetas, Validación de Archivos y Dispensación (RF-08..11)** | `POST /api/v1/recetas/`<br>`POST /api/v1/security/validate-upload/`<br>`POST /api/v1/dispensaciones/registrar-entrega-asistencial/` | Registra recetas físicas, digitales y retenidas; verifica **Magic Bytes reales** (`%PDF-`, PNG, JPEG, máx. 5 MB) bloqueando ejecutables y scripts; valida RUT Módulo 11 y **Documento de Acreditación** de tercero autorizado (Ley N° 20.584) y exige visación Q.F. ante retiro anticipado. |
| **Programas de Salud GES/AUGE, Crónicos y Bus HL7 FHIR (Módulo 5 / RF-10)** | `GET/POST/PATCH /api/v1/inscripciones-programas/`<br>`POST /api/v1/interoperabilidad-fhir/validar-cobertura/` | Vista dedicada (`ProgramasSalud.tsx`) para adscribir pacientes FONASA (Copago Cero APS), controlar cuotas periódicas, renovar ciclos y auditar los recursos `JSONB` **HL7 FHIR R4** (`Patient`, `Coverage`, `MedicationRequest`). |
| **Controlados y Libro Digital ISP (D.S. 404/405)** | `GET /api/v1/libro-controlados-isp/` | Exige Receta Retenida, Folio de Retención y firma de `QF`. Genera asiento inmutable en `LibroControladoISP` con saldos previo/posterior y firma electrónica SHA-256. Acceso de lectura restringido a `QF` y `ADMIN` (**HTTP 403** para `CLINICO`). |
| **Inventario, Categorías, Lotes CENABAST, Alertas Q.F. y Kardex (RF-03..07, RF-17)** | `POST /api/v1/medicamentos/` · `POST /api/v1/lotes/`<br>`GET/POST /api/v1/alertas/`<br>`GET /api/v1/movimientos-inventario/` | Alta y edición persistida en PostgreSQL de categorías, fármacos y recepción de lotes CENABAST; decisión Q.F. de canje (`EN_DEVOLUCION`) o donación (`PARA_DONACION`); bajas sanitarias atómicas y **Kardex histórico completo** (`MovimientoInventario`). |
| **Carro de Paro, Carro Unidosis, Alertas y Control de Diferencias (RF-12..14)** | `GET /api/v1/carros-clinicos/alertas-carros/`<br>`POST /api/v1/carros-clinicos/operacion-asistencial/`<br>`POST /api/v1/reposiciones-carros/{id}/aprobar-fefo/` | Alertas activas por faltantes o vencimientos en cada carro; registro de consumos de urgencia (`CLINICO`) y cola de aprobación por `Farmacia` con **control explícito de diferencias de stock** (`cantidades_autorizadas` vs solicitadas) y resellado FEFO. |
| **Dashboard por Categoría/Producto y Reportes PDF/Excel (RF-15, RF-16)** | `GET /api/v1/dashboard-resumen/`<br>`GET /api/v1/reportes/exportar-pdf/`<br>`GET /api/v1/reportes/exportar-excel/?formato=xlsx` | Indicadores en tiempo real agrupados por categoría farmacológica y producto, predicción CENABAST a 90 días y exportación nativa multipágina `%PDF-1.4` y libros OpenXML `.xlsx` para los 7 tipos de reporte sanitario. |
| **Auditoría Inmutable ALCOA+ y Desbloqueo Seguro (RF-17)** | `GET /api/v1/auditoria-dag/`<br>`GET /api/v1/security/verify-audit-chain/`<br>`POST /api/v1/security/auth/verify-unlock/` | Verifica matemáticamente eslabón por eslabón el encadenamiento `previous_hash -> current_hash`, rota `refresh_token` automáticamente y revalida la contraseña real del funcionario para desbloquear terminales suspendidos. |

---

## 3. Atomicidad Transaccional, Control de Concurrencia y Motor FEFO

Para impedir condiciones de carrera (*race conditions*), sobregiros de inventario o duplicidad de folios cuando múltiples funcionarios operan simultáneamente en ventanilla, bodega y SAPU:

1. **Transacciones ACID y Bloqueos Pesimistas de Fila (`select_for_update`):**
   - Todas las operaciones de mutación en `FEFOService` están encapsuladas en `@transaction.atomic` (además de `ATOMIC_REQUESTS = True` en PostgreSQL).
   - Se aplica `select_for_update(of=("self",))` sobre `RecetaMedica`, `DetalleReceta`, `InscripcionProgramaSalud`, `Lote`, `CarroClinico`, `StockCarroClinico` y `ReposicionCarro` **antes** de evaluar saldos o estados.
   - Esto garantiza que:
     - Una solicitud de reposición de carro (`ReposicionCarro`) jamás pueda aprobarse dos veces en paralelo ni descontar Bodega por duplicado.
     - Una `RecetaMedica` agotada no pueda dispensarse concurrentemente en dos terminales.
     - Ningún `Lote` ni `StockCarroClinico` pueda quedar con saldo negativo (respaldado adicionalmente por `CheckConstraint` en PostgreSQL).
2. **Garantía Estric­ta de Regla FEFO (*First Expired, First Out*):**
   - Antes de cada selección, `sincronizar_y_bloquear_lotes_vencidos()` marca como `VENCIDO` todo lote con `fecha_vencimiento <= hoy`.
   - La consulta bloquea y ordena determinísticamente por `ORDER BY fecha_vencimiento ASC, id ASC`, agotando el lote vigente más próximo a vencer antes de particionar hacia el siguiente lote hábil.
3. **Folios Libres de Colisión y Serialización Criptográfica del DAG:**
   - Los folios transaccionales (`DISP-*`, `ISP-*`, `REP-*`, `ACTA-ISP-*`, `DEV-CEN-*`) incorporan marca temporal y sufijo hexadecimal aleatorio derivado de `UUID4`, eliminando colisiones de clave única bajo ráfagas concurrentes.
   - `ImmutableAuditDAG.save()` serializa el cálculo de `previous_hash -> current_hash` mediante `_DAG_CHAIN_LOCK` + `select_for_update()` sobre el último eslabón, impidiendo bifurcaciones de cadena bajo concurrencia multi-hilo.

---

## 4. Ciberseguridad TI, Protección de Datos (Ley N° 19.628) e Inmutabilidad ISP

- **Cifrado Autenticado en Reposo (AEAD AES-256-CTR + HMAC-SHA256):** Los diagnósticos GES/Crónicos y datos de contacto de `Paciente` se almacenan cifrados en `datos_sensibles_cifrados`; cualquier alteración de un solo byte invalida la etiqueta HMAC disparando `ValueError`.
- **Endurecimiento HTTP y Mitigación OWASP Top 10:** `CESFAMSecurityAndAuditDAGMiddleware` inyecta cabeceras `Strict-Transport-Security` (TLS 1.3 HSTS), `Content-Security-Policy`, `X-Frame-Options: DENY` y `X-Content-Type-Options: nosniff`. Todos los serializadores heredan de `SecureSanitizedModelSerializer` (anti-XSS / anti-SQLi), y la carga de documentos verifica *Magic Bytes* binarios reales (`%PDF-`, PNG, JPEG) bloqueando ejecutables camuflados (`MZ`) o PDFs con `/JavaScript`.
- **Doble Inmutabilidad Normativa (`ImmutableAuditDAG` y `LibroControladoISP`):** Tanto en el ORM de Django (`PermissionDenied` en `.save()` sobre registros existentes, `.delete()` y `QuerySet.update()/delete()`) como a nivel de motor PostgreSQL (`trg_immutable_audit_dag_append_only` y `trg_libro_isp_append_only`), queda prohibida toda modificación o eliminación histórica.

---

## 5. Certificación QA Automatizada y Rendimiento RNF-03 (< 3,0 Segundos)

### 5.1. Suite de Pruebas Unitarias, Integrales, Concurrencia y Seguridad (24/24 OK)
Comando ejecutado: `python backend/manage.py test core`

| Código Caso | Caso de Prueba Automatizado Ejecutado sobre PostgreSQL | Tiempo | Resultado |
| :--- | :--- | :---: | :---: |
| **CP-AUTO-01** | Motor FEFO: Preselecciona lote hábil más próximo a vencer y bloquea expirados | `17,9 ms` | **OK** |
| **CP-AUTO-02** | Motor FEFO: Partición multi-lote y rechazo estricto por stock hábil insuficiente | `14,2 ms` | **OK** |
| **CP-AUTO-03** | Algoritmo Módulo 11: Validación matemática de RUT chileno (`0-9`, `K` y rechazos) | `3,3 ms` | **OK** |
| **CP-AUTO-04** | Control Cuotas GES/Crónicos: Descuento, reprogramación +30d y bloqueo de agotadas | `27,1 ms` | **OK** |
| **CP-AUTO-05** | Seguridad RBAC: Bloqueo **HTTP 403** a `Personal Clínico` en Retenidas, Dispensación y Usuarios | `24,3 ms` | **OK** |
| **CP-AUTO-06** | Carros Clínicos (Paro y Unidosis): Solicitud, reposición FEFO desde Bodega y sellado | `114,3 ms` | **OK** |
| **CP-AUTO-07** | Auditoría ALCOA+ ISP: Inmutabilidad append-only SHA-256 y detección de corrupción SQL | `10,4 ms` | **OK** |
| **CP-AUTO-08** | Tercero Autorizado (Ley N° 20.584 / RF-11) y Retiro Anticipado con Visación Excepcional Q.F. | `121,4 ms` | **OK** |
| **CP-AUTO-09** | Controlados ISP (Libro Inmutable), Consumo de Urgencia en Carros y Baja Atómica de Lotes (403 Clínico) | `93,4 ms` | **OK** |
| **CP-AUTO-10** | Atomicidad Anti-Doble Ejecución en Concurrencia y SLA de Respuesta RNF-03 (`< 3,0 s`) | `122,8 ms` | **OK** |
| **Suite Seguridad, Respaldos y 10 Módulos (`tests.py` — 14 pruebas adicionales)** | Exclusión comercial APS, Predicción Demanda 90d CENABAST, HL7 FHIR R4 JSONB, JWT + MFA TOTP + Anti-Replay, AES-256 Ley 19.628, OWASP XSS/SQLi/Magic Bytes, Registro Recetas RF-08, Control Diferencias RF-14, Respaldo Periódico SHA-256, Indicadores por Categoría y Reportes `.xlsx`/PDF | `7.434,5 ms` | **OK (14/14)** |
| **TOTAL CONSOLIDADO** | **24 pruebas automatizadas ejecutadas (0 fallos, 0 advertencias)** | **`16,685 s`** | **100% APROBADO** |

### 5.2. Prueba de Carga y Estrés Concurrente — Cumplimiento RNF-03 (< 3,0 Segundos)
Comando ejecutado: `python benchmark_rnf03_cesfam.py` (**60 operaciones concurrentes en 12 hilos simultáneos** incluyendo escrituras transaccionales completas de dispensación con tercero autorizado + encadenamiento SHA-256 en PostgreSQL):

| Endpoint / Operación Concurrente (12 Workers) | Muestra ($n$) | Latencia Promedio | Latencia Máxima | Umbral RNF-03 | Estado |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `GET /api/v1/medicamentos/` (Catálogo Arsenal + Lotes FEFO) | 10 | `71,14 ms` | `211,05 ms` | `< 3.000 ms` | **OK** |
| `GET /api/v1/medicamentos/{id}/proximo-lote-fefo/` (Simulación FEFO) | 10 | `90,49 ms` | `272,22 ms` | `< 3.000 ms` | **OK** |
| `GET /api/v1/security/verify-audit-chain/` (Verificación Criptográfica SHA-256) | 10 | `78,45 ms` | `221,14 ms` | `< 3.000 ms` | **OK** |
| `GET /api/v1/dashboard-resumen/` (KPIs + Predicción Demanda IA 90d) | 10 | `307,72 ms` | `526,75 ms` | `< 3.000 ms` | **OK** |
| `POST /api/v1/dispensaciones/registrar-entrega-asistencial/` (Dispensación FEFO + Tercero + DAG) | 10 | `880,36 ms` | `1.117,16 ms` | `< 3.000 ms` | **OK** |
| `POST /api/v1/lotes/traspasar-bodega-vitrina/` (Traspaso Atómico FEFO + DAG) | 10 | `900,29 ms` | `1.135,14 ms` | `< 3.000 ms` | **OK** |
| **RESULTADO GLOBAL CONSOLIDADO** | **60 / 60 (100%)** | **`388,07 ms` (P50: `226,44 ms`)** | **`1.135,14 ms` (P99: `1.117,16 ms`)** | **`< 3.000 ms`** | **APROBADO** |

### 5.3. Compilación Estática y Empaquetado Frontend Producción
Comando ejecutado: `npm --prefix frontend run build` (`tsc && vite build`):
- **2.342 módulos transformados**, **0 errores TypeScript**, bundle de producción generado en **`8,17 s`**.

---

## 6. Conclusión de Coherencia Normativa y Técnica

La plataforma cumple íntegramente con el estándar institucional de una **Farmacia Asistencial Pública CESFAM en Chile**, garantizando trazabilidad sanitaria de extremo a extremo desde el abastecimiento CENABAST hasta la dispensación gratuita a beneficiarios FONASA o terceros acreditados (Ley N° 20.584), custodia inalterable del Libro Digital de Controlados (D.S. 404/405 ISP), atomicidad FEFO libre de condiciones de carrera y verificación matemática SHA-256 bajo norma ALCOA+.
