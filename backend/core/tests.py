"""
Suite Completa de Pruebas Unitarias, Integrales y de Ciberseguridad TI para la
Farmacia Asistencial CESFAM (Criterios 2.1.4.8, 2.1.4.9, 2.1.5.10, 2.1.5.11, 2.1.5.12 y 2.1.6.13).
"""
from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from seed_cesfam import ejecutar_semilla_cesfam, rut_valido
from .models import (
    HL7FHIRValidationLog,
    ImmutableAuditDAG,
    LibroControladoISP,
    Lote,
    Medicamento,
    MovimientoInventario,
    Paciente,
    RolRBAC,
    Usuario,
)
from .security import (
    AES256DataCipher,
    MFATOTPService,
    validar_archivo_receta_digitalizada,
    validar_parametro_seguro_sqli,
    validar_sin_xss,
)
from .services import AuditDAGService, DemandPredictionService, FEFOService
from .validators import validar_rut_chileno


class CesfamArquitecturaYSeguridadTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.seed_summary = ejecutar_semilla_cesfam()

    def setUp(self):
        self.client = APIClient()

    # ------------------------------------------------------------------
    # FASE 1: ARQUITECTURA DE DATOS HÍBRIDA Y SERVICIOS CRÍTICOS
    # ------------------------------------------------------------------

    def test_01_validador_modulo_11_rut_chileno(self):
        """Verifica que el validador Módulo 11 acepte RUTs válidos y rechace dígitos verificadores erróneos."""
        validar_rut_chileno("11.111.111-1")
        validar_rut_chileno(rut_valido(15234890))
        with self.assertRaises(ValidationError):
            validar_rut_chileno("12.345.678-0")

    def test_02_exclusion_estricta_sector_publico(self):
        """Verifica que no existan roles de venta ni atributos comerciales (precios, boletas, Isapres)."""
        codigos_roles = set(RolRBAC.objects.values_list("codigo", flat=True))
        self.assertEqual(codigos_roles, {"ADMIN", "QF", "TECNICO", "CLINICO"})
        self.assertNotIn("VENDEDOR", codigos_roles)

        campos_medicamento = {f.name for f in Medicamento._meta.get_fields()}
        for prohibido in ("precio", "precio_venta", "iva", "descuento", "boleta", "isapre"):
            self.assertNotIn(prohibido, campos_medicamento)

    def test_03_motor_fefo_bloquea_vencidos_y_prioriza_proximo_a_vencer(self):
        """Verifica bloqueo automático de lotes vencidos y selección FEFO del más próximo a vencer."""
        losartan = Medicamento.objects.get(codigo_cenabast="CEN-100101")
        lote_vencido = Lote.objects.get(numero_lote="LOT-LOS-2024-VENC")
        self.assertEqual(lote_vencido.estado_lote, Lote.EstadoLote.VENCIDO)
        self.assertFalse(lote_vencido.es_habil_fefo)

        asignaciones = FEFOService.seleccionar_lotes_fefo(
            medicamento=losartan,
            cantidad_requerida=30,
            origen="VITRINA",
        )
        self.assertEqual(asignaciones[0].lote.numero_lote, "LOT-LOS-2026-AMAR")

    def test_04_prediccion_demanda_90_dias_cenabast(self):
        """Verifica el algoritmo de Predicción de Demanda a 90 días y sugerencia CENABAST."""
        insulina = Medicamento.objects.get(codigo_cenabast="CEN-100310")
        analisis_insulina = DemandPredictionService.analizar_medicamento_90_dias(
            insulina, horizonte_dias=90
        )
        self.assertEqual(
            analisis_insulina["indicadores_riesgo_y_abastecimiento"]["nivel_riesgo_quiebre"],
            "CRITICO",
        )
        self.assertGreater(
            analisis_insulina["indicadores_riesgo_y_abastecimiento"][
                "sugerencia_abastecimiento_cenabast_unidades"
            ],
            0,
        )

    def test_05_immutable_audit_dag_alcoa_plus_y_cadena_sha256(self):
        """Verifica inmutabilidad append-only y verificación criptográfica SHA-256 de ImmutableAuditDAG."""
        verificacion = AuditDAGService.verificar_integridad_cadena()
        self.assertTrue(verificacion["cadena_integra"])

        primer_nodo = ImmutableAuditDAG.objects.first()
        with self.assertRaises(PermissionDenied):
            primer_nodo.action_type = "INTENTO_ALTERACION"
            primer_nodo.save()

        with self.assertRaises(PermissionDenied):
            primer_nodo.delete()

    def test_06_hl7_fhir_validation_log_recursos_no_estructurados(self):
        """Verifica persistencia JSONB de Patient, Coverage y MedicationRequest en HL7FHIRValidationLog."""
        fhir_log = HL7FHIRValidationLog.objects.first()
        self.assertIsNotNone(fhir_log)
        self.assertEqual(fhir_log.patient_resource["resourceType"], "Patient")
        self.assertEqual(fhir_log.coverage_resource["resourceType"], "Coverage")
        self.assertEqual(fhir_log.medication_request_resource["resourceType"], "MedicationRequest")
        self.assertEqual(LibroControladoISP.objects.count(), 1)

    # ------------------------------------------------------------------
    # FASE 2: CIBERSEGURIDAD TI (JWT + MFA TOTP, RBAC, AES-256, OWASP Y 10 MÓDULOS API)
    # ------------------------------------------------------------------

    def test_07_autenticacion_jwt_mfa_totp_y_rotacion_segura(self):
        """
        Verifica el flujo completo de autenticación JWT + MFA obligatorio para rol crítico (`QF`):
        1. Login inicial emite token con `mfa_required=True` y `mfa_verified=False`.
        2. Sin verificar MFA, el rol crítico es bloqueado en mutaciones protegidas.
        3. `POST /api/security/auth/verify-mfa/` valida el código TOTP RFC 6238 y emite JWT con `mfa_verified=True`.
        4. `POST /api/security/auth/refresh/` rota el Refresh Token y bloquea su reutilización (Anti-Replay).
        """
        qf_user = Usuario.objects.get(username="qf.nataly.caamano")

        # 1. Login sin código TOTP -> mfa_verified=False
        res_login = self.client.post(
            "/api/security/auth/login/",
            {"username": "qf.nataly.caamano", "password": "Cesfam2026!Segura"},
            format="json",
        )
        self.assertEqual(res_login.status_code, 200)
        self.assertTrue(res_login.data["mfa_required"])
        self.assertFalse(res_login.data["mfa_verified"])
        pre_mfa_access = res_login.data["access_token"]

        # 2. Intento de mutar alerta de vencimiento sin MFA verificado -> 403 Forbidden
        lote_amarillo = Lote.objects.get(numero_lote="LOT-LOS-2026-AMAR")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {pre_mfa_access}")
        res_bloqueado = self.client.post(
            "/api/alertas/",
            {"lote_id": lote_amarillo.id, "accion_qf": "PARA_DONACION"},
            format="json",
        )
        self.assertEqual(res_bloqueado.status_code, 403)

        # 3. Verificación exitosa del código TOTP de 6 dígitos en /api/security/auth/verify-mfa/
        codigo_totp_valido = MFATOTPService.generar_codigo_totp(qf_user)
        res_mfa = self.client.post(
            "/api/security/auth/verify-mfa/",
            {"codigo_totp": codigo_totp_valido},
            format="json",
        )
        self.assertEqual(res_mfa.status_code, 200)
        self.assertTrue(res_mfa.data["mfa_verified"])

        # 4. Rotación segura de Refresh Token e invalidación del token anterior
        refresh_1 = res_mfa.data["refresh_token"]
        res_rotacion = self.client.post(
            "/api/security/auth/refresh/",
            {"refresh_token": refresh_1},
            format="json",
        )
        self.assertEqual(res_rotacion.status_code, 200)

        # Reutilizar refresh_1 debe fallar con 401/403 (Anti-Replay)
        res_replay = self.client.post(
            "/api/security/auth/refresh/",
            {"refresh_token": refresh_1},
            format="json",
        )
        self.assertIn(res_replay.status_code, (401, 403))

    def test_08_matriz_rbac_principio_minimo_privilegio(self):
        """
        Verifica el cumplimiento del principio de mínimo privilegio (Criterio 2.1.5.10):
        - `Personal Clínico` puede solicitar reposición de Carro de Paro, pero NO puede crear usuarios ni gestionar alertas Q.F.
        """
        clinico = Usuario.objects.get(username="enf.matias.herrera")
        self.client.force_authenticate(user=clinico)

        # Personal Clínico bloqueado al intentar crear un usuario (exclusivo de Administrador)
        res_usuarios = self.client.post(
            "/api/usuarios/",
            {
                "username": "intruso",
                "rut": rut_valido(19876543),
                "first_name": "Intruso",
                "last_name": "Test",
                "email": "intruso@cesfam.cl",
            },
            format="json",
        )
        self.assertEqual(res_usuarios.status_code, 403)

        # Personal Clínico SÍ puede consultar el Carro de Paro (RF-12)
        res_carro = self.client.get("/api/carro-paro/")
        self.assertEqual(res_carro.status_code, 200)
        self.assertGreaterEqual(len(res_carro.data), 1)

    def test_09_cifrado_simetrico_aes256_en_reposo_ley_19628(self):
        """
        Verifica el cifrado simétrico autenticado AES-256 en reposo para diagnósticos y datos
        de contacto de pacientes (Ley 19.628) y la detección de adulteración de criptogramas.
        """
        paciente = Paciente.objects.first()
        self.assertTrue(paciente.datos_sensibles_cifrados.startswith(AES256DataCipher.PREFIX))

        descifrado = paciente.obtener_datos_sensibles_descifrados()
        self.assertEqual(descifrado["rut"], paciente.rut)
        self.assertEqual(descifrado["patologias_ges_cronicas"], paciente.patologias_declaradas)

        # Adulterar el último carácter del criptograma debe disparar ValueError por fallo HMAC-SHA256
        adulterado = paciente.datos_sensibles_cifrados[:-2] + "AA"
        with self.assertRaises(ValueError):
            AES256DataCipher.decrypt(adulterado)

    def test_10_mitigacion_owasp_xss_sqli_y_validador_archivos(self):
        """
        Verifica sanitización contra XSS, bloqueo de patrones SQLi y validación de archivos
        de recetas digitalizadas mediante inspección de Magic Bytes y límite de tamaño (5 MB).
        """
        with self.assertRaises(ValidationError):
            validar_sin_xss("<script>alert('XSS')</script>", "observaciones")

        with self.assertRaises(ValidationError):
            validar_parametro_seguro_sqli("1' UNION SELECT username, password FROM cesfam_usuario--")

        # Archivo PDF legítimo (con cabecera binaria %PDF-1.4) es aceptado
        pdf_valido = SimpleUploadedFile(
            "receta_retenida_001.pdf",
            b"%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF",
            content_type="application/pdf",
        )
        info_pdf = validar_archivo_receta_digitalizada(pdf_valido)
        self.assertTrue(info_pdf["archivo_seguro"])
        self.assertEqual(info_pdf["mime_type_verificado"], "application/pdf")

        # Ejecutable .exe renombrado como .pdf es bloqueado por Magic Bytes
        exe_disfrazado = SimpleUploadedFile(
            "receta_falsa.pdf",
            b"MZ\x90\x00\x03\x00\x00\x00malware_payload",
            content_type="application/pdf",
        )
        with self.assertRaises(ValidationError):
            validar_archivo_receta_digitalizada(exe_disfrazado)

        # PDF con script activo /JavaScript embebido es bloqueado
        pdf_con_js = SimpleUploadedFile(
            "receta_exploit.pdf",
            b"%PDF-1.4\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>",
            content_type="application/pdf",
        )
        with self.assertRaises(ValidationError):
            validar_archivo_receta_digitalizada(pdf_con_js)

    def test_11_endpoint_verificador_criptografico_dag_y_10_modulos_api(self):
        """
        Verifica el endpoint `GET /api/security/verify-audit-chain/`, las cabeceras de seguridad HSTS/CSP
        y la respuesta de los 10 módulos RESTful del CESFAM (incluyendo exportación PDF y Excel).
        """
        qf_user = Usuario.objects.get(username="qf.nataly.caamano")
        self.client.force_authenticate(user=qf_user)

        # 1. Verificador Criptográfico DAG ALCOA+
        res_dag = self.client.get("/api/security/verify-audit-chain/")
        self.assertEqual(res_dag.status_code, 200)
        self.assertTrue(res_dag.data["cadena_integra"])
        self.assertEqual(res_dag.headers["X-Frame-Options"], "DENY")
        self.assertIn("max-age=63072000", res_dag.headers["Strict-Transport-Security"])

        # 2. Recorrido de los 10 módulos RESTful del CESFAM
        endpoints_lectura = [
            "/api/security/governance/",
            "/api/roles/",
            "/api/usuarios/",
            "/api/medicamentos/",
            "/api/lotes/",
            "/api/recetas/",
            "/api/dispensaciones/",
            "/api/libro-controlados-isp/",
            "/api/pacientes/",
            "/api/programas-salud/",
            "/api/inscripciones-programas/",
            "/api/interoperabilidad-fhir/",
            "/api/carro-paro/",
            "/api/carro-unidosis/",
            "/api/reposiciones-carros/",
            "/api/alertas/",
            "/api/prediccion-demanda-cenabast/",
            "/api/dashboard-resumen/",
            "/api/auditoria-dag/",
        ]
        for ep in endpoints_lectura:
            resp = self.client.get(ep)
            self.assertEqual(resp.status_code, 200, f"Fallo en endpoint {ep}")

        # 3. Exportación de Reportes Institucionales PDF y Excel (RF-16)
        res_pdf = self.client.get("/api/reportes/exportar-pdf/?tipo=inventario_fefo")
        self.assertEqual(res_pdf.status_code, 200)
        self.assertEqual(res_pdf["Content-Type"], "application/pdf")
        self.assertTrue(res_pdf.content.startswith(b"%PDF-1.4"))

        res_excel = self.client.get("/api/reportes/exportar-excel/?tipo=prediccion_cenabast")
        self.assertEqual(res_excel.status_code, 200)
        self.assertIn("application/vnd.ms-excel", res_excel["Content-Type"])

    def test_12_login_rut_y_crud_usuarios_roles_admin(self):
        """
        Verifica el plan de mejora:
        1. Login vía RUT (con o sin formato) y contraseña segura.
        2. CRUD de Usuarios por rol 'Administrador' con: Nombre, Rut, Contraseña,
           Fecha nacimiento, Correo electrónico y Foto de perfil.
        3. CRUD de Roles RBAC por rol 'Administrador'.
        """
        # 1. Login vía RUT con puntos y guión
        res_login_rut = self.client.post(
            "/api/security/auth/login/",
            {"rut": "13.456.789-9", "password": "Cesfam2026!Segura"},
            format="json",
        )
        self.assertEqual(res_login_rut.status_code, 200)
        data = res_login_rut.json()
        self.assertIn("access_token", data)
        self.assertIn("user", data)
        self.assertEqual(data["user"]["rut"], "13456789-9")
        self.assertEqual(data["user"]["codigo_rol"], "ADMIN")

        # 2. Login vía RUT limpio sin formato
        res_login_rut_limpio = self.client.post(
            "/api/security/auth/login/",
            {"rut": "13456789-9", "password": "Cesfam2026!Segura"},
            format="json",
        )
        self.assertEqual(res_login_rut_limpio.status_code, 200)

        # Autenticar como ADMIN
        admin_user = Usuario.objects.get(username="admin.cesfam")
        self.client.force_authenticate(user=admin_user)

        # 3. CRUD Roles: Crear nuevo rol
        res_nuevo_rol = self.client.post(
            "/api/roles/",
            {
                "codigo": "JEFE_BODEGA",
                "nombre": "Jefe de Bodega Central CESFAM",
                "descripcion": "Supervisión de recepción y transferencias a vitrina",
                "puede_gestionar_inventario": True,
            },
            format="json",
        )
        self.assertEqual(res_nuevo_rol.status_code, 201)
        rol_creado = res_nuevo_rol.json()
        self.assertEqual(rol_creado["codigo"], "JEFE_BODEGA")

        # 4. CRUD Usuarios: Crear usuario con todos los campos requeridos
        nuevo_rut = "19.876.543-0"  # DV 0 bajo Módulo 11
        payload_usuario = {
            "nombre": "Carlos Valenzuela M.",
            "rut": nuevo_rut,
            "password": "PasswordSegura2026!",
            "fecha_nacimiento": "1994-06-15",
            "email": "carlos.valenzuela@cesfam.cl",
            "foto_perfil": "https://example.com/foto_carlos.jpg",
            "rol": rol_creado["id"],
        }
        res_crear_usr = self.client.post("/api/usuarios/", payload_usuario, format="json")
        self.assertEqual(res_crear_usr.status_code, 201)
        usr_data = res_crear_usr.json()
        self.assertEqual(usr_data["rut"], "19876543-0")
        self.assertEqual(usr_data["fecha_nacimiento"], "1994-06-15")
        self.assertEqual(usr_data["foto_perfil"], "https://example.com/foto_carlos.jpg")
        self.assertEqual(usr_data["codigo_rol"], "JEFE_BODEGA")

        # 5. Probar login del nuevo usuario creado
        self.client.force_authenticate(user=None)
        res_login_nuevo = self.client.post(
            "/api/security/auth/login/",
            {"rut": "19.876.543-0", "password": "PasswordSegura2026!"},
            format="json",
        )
        self.assertEqual(res_login_nuevo.status_code, 200)
        self.assertEqual(res_login_nuevo.json()["user"]["first_name"], "Carlos")

        # 6. Actualizar y Eliminar usuario por Admin
        self.client.force_authenticate(user=admin_user)
        res_update = self.client.patch(
            f"/api/usuarios/{usr_data['id']}/",
            {"email": "carlos.actualizado@cesfam.cl"},
            format="json",
        )
        self.assertEqual(res_update.status_code, 200)
        self.assertEqual(res_update.json()["email"], "carlos.actualizado@cesfam.cl")

        res_delete = self.client.delete(f"/api/usuarios/{usr_data['id']}/")
        self.assertEqual(res_delete.status_code, 204)

    def test_13_registro_receta_rf08_crud_inventario_y_diferencias_carros_rf14(self):
        """
        Verifica el cierre integral de brechas funcionales:
        1. Registro anidado de Receta Médica (RF-08) con validación HL7 FHIR.
        2. Creación de Medicamento con categoría automática y lote inicial en Kardex (RF-03/RF-05/RF-17).
        3. Alertas de faltantes/vencimientos en Carros Clínicos y control de diferencias en reposición (RF-14).
        """
        qf_user = Usuario.objects.get(username="qf.nataly.caamano")
        self.client.force_authenticate(user=qf_user)

        # 1. Crear medicamento nuevo desde formato UI con lote inicial
        res_med = self.client.post(
            "/api/v1/medicamentos/",
            {
                "codigo_cenabast": "CEN-999101",
                "nombre_generico": "Levotiroxina Sódica",
                "concentracion": "100 mcg",
                "forma_farmaceutica": "Comprimido",
                "categoria_nombre_input": "Endocrinología GES #70",
                "es_controlado": False,
                "tipo_controlado": "NO_CONTROLADO",
                "requiere_cadena_frio": False,
                "esencial_carro_paro": False,
                "stock_critico_alerta": 60,
                "stock_bodega_inicial": 300,
                "stock_vitrina_inicial": 90,
                "dias_para_vencer_inicial": 280,
            },
            format="json",
        )
        self.assertEqual(res_med.status_code, 201)
        med_id = res_med.data["id"]
        self.assertEqual(len(res_med.data["lotes"]), 1)
        self.assertEqual(res_med.data["lotes"][0]["stock_total"], 390)

        # 2. Registrar nueva Receta Médica (RF-08) con ítems anidados y validación FHIR
        pac = Paciente.objects.first()
        res_rec = self.client.post(
            "/api/v1/recetas/",
            {
                "folio_receta": "RX-NUEVA-RF08-01",
                "paciente": pac.id,
                "tipo_receta": "DIGITAL",
                "medico_prescriptor_nombre": "Dra. Camila Soto",
                "medico_prescriptor_rut": "11.111.111-1",
                "diagnostico_cie10": "E03.9 Hipotiroidismo GES #70",
                "validar_fhir": True,
                "items_input": [
                    {
                        "medicamento_id": med_id,
                        "cantidad_prescrita": 30,
                        "posologia": "1 comprimido en ayunas cada 24 horas",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(res_rec.status_code, 201)
        self.assertEqual(len(res_rec.data["detalles"]), 1)

        # 3. Alertas de carros clínicos y control de diferencias en reposición (RF-14)
        res_alertas_carros = self.client.get("/api/v1/carros-clinicos/alertas-carros/")
        self.assertEqual(res_alertas_carros.status_code, 200)
        self.assertIn("alertas", res_alertas_carros.data)

        carro_paro = res_alertas_carros.data["alertas"][0]["carro_id"] if res_alertas_carros.data["alertas"] else 1
        adrenalina = Medicamento.objects.get(codigo_cenabast="CEN-100501")
        res_sol = self.client.post(
            f"/api/v1/carros-clinicos/{carro_paro}/solicitar-reposicion/",
            {
                "motivo_consumo": "Reanimación en Box Urgencia SAPU",
                "items": [{"medicamento_id": adrenalina.id, "cantidad_consumida": 4, "cantidad_solicitada": 4}],
            },
            format="json",
        )
        self.assertEqual(res_sol.status_code, 201)
        rep_id = res_sol.data["id"]

        # Aprobar autorizando 3 de las 4 solicitadas (controlando diferencia = 1)
        res_apr = self.client.post(
            f"/api/v1/reposiciones-carros/{rep_id}/aprobar-fefo/",
            {
                "nuevo_sello_seguridad": "SELLO-RF14-OK",
                "cantidades_autorizadas": {str(adrenalina.id): 3},
                "observaciones": "Ajuste por conteo físico de gaveta",
            },
            format="json",
        )
        self.assertEqual(res_apr.status_code, 200)
        self.assertEqual(res_apr.data["diferencia_total"], 1)

    def test_14_respaldo_periodico_configuracion_desbloqueo_y_reportes_completos(self):
        """
        Verifica RNF Disponibilidad (Respaldo periódico SHA-256), Configuración del Sistema,
        Desbloqueo seguro de terminal e Indicadores por Categoría + Exportación .xlsx / PDF.
        """
        admin_user = Usuario.objects.get(username="admin.cesfam")
        self.client.force_authenticate(user=admin_user)

        # 1. Desbloqueo de terminal con contraseña real
        res_unlock_fail = self.client.post(
            "/api/v1/security/auth/verify-unlock/",
            {"password": "ClaveIncorrecta123"},
            format="json",
        )
        self.assertEqual(res_unlock_fail.status_code, 400)

        res_unlock_ok = self.client.post(
            "/api/v1/security/auth/verify-unlock/",
            {"password": "Cesfam2026!Segura"},
            format="json",
        )
        self.assertEqual(res_unlock_ok.status_code, 200)
        self.assertTrue(res_unlock_ok.data["unlocked"])

        # 2. Actualizar configuración normativa y ejecutar respaldo periódico
        res_cfg = self.client.patch(
            "/api/v1/sistema/configuracion/",
            {"frecuencia_respaldo_horas": 12, "umbral_vencimiento_critico_dias": 30},
            format="json",
        )
        self.assertEqual(res_cfg.status_code, 200)
        self.assertEqual(res_cfg.data["frecuencia_respaldo_horas"], 12)

        res_bkp = self.client.post(
            "/api/v1/sistema/respaldos/",
            {"motivo": "Prueba automatizada RNF Disponibilidad"},
            format="json",
        )
        self.assertEqual(res_bkp.status_code, 201)
        self.assertEqual(len(res_bkp.data["sha256_checksum"]), 64)
        self.assertGreater(res_bkp.data["total_registros"], 10)

        res_dl = self.client.get(f"/api/v1/sistema/respaldos/?download={res_bkp.data['filename']}")
        self.assertEqual(res_dl.status_code, 200)

        # 3. Dashboard con indicadores por categoría y exportación PDF / XLSX de los nuevos tipos
        res_dash = self.client.get("/api/v1/dashboard-resumen/")
        self.assertEqual(res_dash.status_code, 200)
        self.assertIn("indicadores_por_categoria", res_dash.data)
        self.assertGreaterEqual(len(res_dash.data["indicadores_por_categoria"]), 1)

        for tipo in ("dispensaciones", "libro_isp", "movimientos_kardex", "programas_salud", "indicadores_categorias"):
            r_pdf = self.client.get(f"/api/v1/reportes/exportar-pdf/?tipo={tipo}")
            self.assertEqual(r_pdf.status_code, 200)
            self.assertTrue(r_pdf.content.startswith(b"%PDF-1.4"))

            r_xlsx = self.client.get(f"/api/v1/reportes/exportar-excel/?tipo={tipo}&formato=xlsx")
            self.assertEqual(r_xlsx.status_code, 200)
            # Todo archivo OpenXML .xlsx válido inicia con la firma ZIP 'PK'
            self.assertTrue(r_xlsx.content.startswith(b"PK"))

        # Verificar que la cadena DAG sigue 100% íntegra tras todas las operaciones
        self.assertTrue(AuditDAGService.verificar_integridad_cadena()["cadena_integra"])

    def test_15_asistente_ia_y_persistencia_solicitudes_bodega_unidosis(self):
        """
        Verifica el Asistente IA Farmacéutico CESFAM (definiciones clínicas, conteo de lotes
        y stock crítico) y la persistencia PostgreSQL + ImmutableAuditDAG de solicitudes a
        Bodega Central (ORD-SOL-*) y devoluciones de sobrantes Unidosis (DEV-UNI-*).
        """
        qf_user = Usuario.objects.get(username="qf.nataly.caamano")
        self.client.force_authenticate(user=qf_user)

        # 1. Validación de mensaje vacío en Asistente IA -> 400
        res_vacio = self.client.post(
            "/api/v1/asistente-ia/consultar/",
            {"mensaje": "   "},
            format="json",
        )
        self.assertEqual(res_vacio.status_code, 400)

        # 2. Definición clínica farmacológica en Asistente IA -> 200
        res_def = self.client.post(
            "/api/v1/asistente-ia/consultar/",
            {"mensaje": "¿Qué es Diazepam?"},
            format="json",
        )
        self.assertEqual(res_def.status_code, 200)
        self.assertIn("Benzodiacepina", res_def.data["respuesta"])

        # 3. Conteo específico de lotes por medicamento y vencimiento -> 200
        res_lotes = self.client.post(
            "/api/v1/asistente-ia/consultar/",
            {"mensaje": "¿Cuántos lotes de Losartán vencen este año?"},
            format="json",
        )
        self.assertEqual(res_lotes.status_code, 200)
        self.assertIn("Losartán", res_lotes.data["respuesta"])

        # 4. Consulta de stock crítico -> sugiere módulo inventario
        res_crit = self.client.post(
            "/api/v1/asistente-ia/consultar/",
            {"mensaje": "¿Qué medicamentos están en stock crítico?"},
            format="json",
        )
        self.assertEqual(res_crit.status_code, 200)
        self.assertEqual(res_crit.data["accion_sugerida"]["vista"], "inventario")

        # 5. Persistir Orden de Solicitud a Bodega Central (ORD-SOL-*)
        losartan = Medicamento.objects.get(codigo_cenabast="CEN-100101")
        res_sol_bodega = self.client.post(
            "/api/v1/carros-clinicos/solicitudes-bodega-unidosis/",
            {
                "tipo_operacion": "SOLICITUD_BODEGA",
                "folio": "ORD-SOL-TEST-2026",
                "solicitante_nombre": qf_user.nombre_completo,
                "solicitante_rut": qf_user.rut,
                "unidad_destino": "Urgencia SAPU / Box Reanimación",
                "prioridad_o_estado": "Urgente",
                "observacion": "Reposición programada asistencial",
                "codigo_verificacion": "MFA-849201",
                "items": [
                    {
                        "medicamento_id": losartan.id,
                        "nombre": losartan.nombre_generico,
                        "concentracion": losartan.concentracion,
                        "cantidad": 80,
                        "lote": "LOT-LOS-2026-AMAR",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(res_sol_bodega.status_code, 201)
        self.assertEqual(len(res_sol_bodega.data["hash_dag_sha256"]), 64)

        # 6. Persistir Devolución de Sobrantes Unidosis (DEV-UNI-*) e incrementar stock_bodega
        lote_objetivo = (
            Lote.objects.filter(
                medicamento=losartan,
                estado_lote=Lote.EstadoLote.DISPONIBLE,
                fecha_vencimiento__gt=timezone.localdate(),
            )
            .order_by("fecha_vencimiento", "id")
            .first()
        )
        stock_antes = lote_objetivo.stock_bodega
        res_dev_uni = self.client.post(
            "/api/v1/carros-clinicos/solicitudes-bodega-unidosis/",
            {
                "tipo_operacion": "DEVOLUCION_UNIDOSIS",
                "folio": "DEV-UNI-TEST-2026",
                "solicitante_nombre": qf_user.nombre_completo,
                "solicitante_rut": qf_user.rut,
                "unidad_destino": "Reingreso Bodega Central (Unidosis)",
                "prioridad_o_estado": "Reingreso FEFO",
                "observacion": "Dosis selladas no administradas en turno",
                "items": [
                    {
                        "medicamento_id": losartan.id,
                        "nombre": losartan.nombre_generico,
                        "concentracion": losartan.concentracion,
                        "cantidad": 12,
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(res_dev_uni.status_code, 201)
        lote_objetivo.refresh_from_db()
        self.assertEqual(lote_objetivo.stock_bodega, stock_antes + 12)
        self.assertTrue(
            MovimientoInventario.objects.filter(referencia_operacion="DEV-UNI-TEST-2026").exists()
        )

        # 7. Consultar historial persistido y verificar integridad criptográfica ALCOA+
        res_hist = self.client.get("/api/v1/carros-clinicos/solicitudes-bodega-unidosis/")
        self.assertEqual(res_hist.status_code, 200)
        ids_hist = {r["id"] for r in res_hist.data}
        self.assertIn("ORD-SOL-TEST-2026", ids_hist)
        self.assertIn("DEV-UNI-TEST-2026", ids_hist)
        self.assertTrue(AuditDAGService.verificar_integridad_cadena()["cadena_integra"])

    def test_16_cadena_frio_y_mermas_cuarentena_postgresql_alcoa(self):
        """
        Verifica la persistencia PostgreSQL + ImmutableAuditDAG de:
        1. Control térmico de Cadena de Frío (2°C-8°C y detección de excursión).
        2. Actas de Merma/Cuarentena con descuento atómico de bodega y Kardex.
        3. Restricción RBAC para marcar destrucción final ante el ISP (solo Q.F./Admin).
        """
        qf_user = Usuario.objects.get(username="qf.nataly.caamano")
        tens_user = Usuario.objects.get(username="tens.camila.fuentes")
        self.client.force_authenticate(user=qf_user)

        # 1. Cadena de Frío normal (4.3°C) y excursión térmica (11.5°C)
        res_ok = self.client.post(
            "/api/v1/cadena-frio/",
            {
                "refrigerador": "Refrigerador N° 1 - Insulinas CENABAST",
                "turno": "Mañana (08:30 hrs)",
                "temperatura_c": 4.3,
                "responsable_nombre": qf_user.nombre_completo,
                "observaciones": "Control normal en rango",
            },
            format="json",
        )
        self.assertEqual(res_ok.status_code, 201)
        self.assertTrue(res_ok.data["en_rango_optimo"])

        res_exc = self.client.post(
            "/api/v1/cadena-frio/",
            {
                "refrigerador": "Refrigerador N° 1 - Insulinas CENABAST",
                "turno": "Tarde (17:00 hrs)",
                "temperatura_c": 11.5,
                "responsable_nombre": qf_user.nombre_completo,
                "observaciones": "Excursión por corte eléctrico",
            },
            format="json",
        )
        self.assertEqual(res_exc.status_code, 201)
        self.assertFalse(res_exc.data["en_rango_optimo"])
        self.assertTrue(
            ImmutableAuditDAG.objects.filter(action_type="ALERTA_EXCURSION_CADENA_FRIO").exists()
        )

        # 2. Registrar Merma / Cuarentena y descontar stock de bodega atómicamente
        losartan = Medicamento.objects.get(codigo_cenabast="CEN-100101")
        lote_ref = Lote.objects.get(numero_lote="LOT-LOS-2026-AMAR")
        bodega_antes = lote_ref.stock_bodega

        res_merma = self.client.post(
            "/api/v1/mermas-cuarentena/",
            {
                "medicamento": losartan.id,
                "medicamento_nombre": f"{losartan.nombre_generico} {losartan.concentracion}",
                "numero_lote": lote_ref.numero_lote,
                "cantidad": 5,
                "motivo": "Deterioro / Quiebre de Envase",
                "responsable_nombre": qf_user.nombre_completo,
                "observaciones": "Blíster dañado en manipulación de bodega",
            },
            format="json",
        )
        self.assertEqual(res_merma.status_code, 201)
        acta_id = res_merma.data["id"]
        folio_acta = res_merma.data["folio_acta"]
        lote_ref.refresh_from_db()
        self.assertEqual(lote_ref.stock_bodega, bodega_antes - 5)
        self.assertTrue(
            MovimientoInventario.objects.filter(referencia_operacion=folio_acta).exists()
        )

        # 3. TENS no puede certificar destrucción ISP -> 403; Q.F. sí -> 200
        self.client.force_authenticate(user=tens_user)
        res_forbidden = self.client.post(
            f"/api/v1/mermas-cuarentena/{acta_id}/marcar-destruido/",
            {},
            format="json",
        )
        self.assertEqual(res_forbidden.status_code, 403)

        self.client.force_authenticate(user=qf_user)
        res_dest = self.client.post(
            f"/api/v1/mermas-cuarentena/{acta_id}/marcar-destruido/",
            {},
            format="json",
        )
        self.assertEqual(res_dest.status_code, 200)
        self.assertEqual(res_dest.data["estado"], "DESTRUIDO_ISP")
        self.assertIsNotNone(res_dest.data["fecha_destruccion"])

        # 4. Integridad intacta del grafo de auditoría SHA-256
        self.assertTrue(AuditDAGService.verificar_integridad_cadena()["cadena_integra"])
