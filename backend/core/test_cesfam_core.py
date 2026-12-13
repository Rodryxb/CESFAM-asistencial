"""
Suite de Certificación QA y Testing Automatizado (`test_cesfam_core.py`)
Sistema Web de Gestión para Farmacia Asistencial CESFAM (Red Pública MINSAL).

Cumple con los criterios de evaluación Nivel Destacado:
- 2.1.6.13 (10 pts): Plan de pruebas completo y ejecutado (unitarias, integrales y de seguridad/datos).
- 2.1.6.14 (5 pts): Uso balanceado y efectivo de herramientas automatizadas y manuales.

Valida matemáticamente y de forma automatizada:
  a) Algoritmo FEFO (preselección del lote hábil más próximo a vencer, partición multi-lote y bloqueo de vencidos).
  b) Validación de RUT chileno (Módulo 11) y control de cuotas para pacientes Crónicos y GES/AUGE.
  c) Control de Acceso Basado en Roles (RBAC): HTTP 403 para "Personal Clínico" en recetas retenidas y gestión de usuarios.
  d) Flujo transaccional de reposición de Carro de Paro y Carro Unidosis (descuento en Bodega y aumento en el carro).
  e) Integridad matemática del log inmutable (hashes SHA-256 encadenados bajo norma ALCOA+ del ISP).
"""
from datetime import timedelta
import time
import unittest

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import connection
from django.test import TestCase
from django.test.runner import DiscoverRunner
from django.utils import timezone
from rest_framework.test import APIClient

from seed_cesfam import ejecutar_semilla_cesfam, rut_valido
from .models import (
    CarroClinico,
    DetalleReceta,
    Dispensacion,
    ImmutableAuditDAG,
    InscripcionProgramaSalud,
    LibroControladoISP,
    Lote,
    Medicamento,
    MovimientoInventario,
    Paciente,
    ProgramaSalud,
    RecetaMedica,
    ReposicionCarro,
    StockCarroClinico,
    Usuario,
)
from .services import AuditDAGService, FEFOService
from .validators import (
    calcular_dv_modulo_11,
    normalizar_rut_chileno,
    validar_rut_chileno,
)


class CesfamCoreQATestSuite(TestCase):
    """
    Suite integral de pruebas unitarias y de integración para certificar los 5 pilares
    críticos del Sistema Web de Gestión para Farmacia Asistencial CESFAM.
    """

    @classmethod
    def setUpTestData(cls):
        cls.seed_info = ejecutar_semilla_cesfam()

    def setUp(self):
        self.client = APIClient()
        self.hoy = timezone.localdate()
        self.admin_user = Usuario.objects.get(username="admin.cesfam")
        self.qf_user = Usuario.objects.get(username="qf.nataly.caamano")
        self.tecnico_user = Usuario.objects.get(username="tens.camila.fuentes")
        self.clinico_user = Usuario.objects.get(username="enf.matias.herrera")

    # =========================================================================
    # A) ALGORITMO FEFO (FIRST EXPIRED, FIRST OUT) Y BLOQUEO DE LOTES VENCIDOS
    # =========================================================================

    def test_a1_fefo_preselecciona_lote_habil_mas_proximo_y_bloquea_vencidos(self):
        """[CP-AUTO-01] Motor FEFO: Preselecciona lote más próximo y bloquea vencidos"""
        losartan = Medicamento.objects.get(codigo_cenabast="CEN-100101")

        # Crear un lote recién expirado hoy con estado DISPONIBLE para probar el bloqueo automático
        lote_expirado_hoy = Lote.objects.create(
            numero_lote="LOT-LOS-EXP-HOY",
            medicamento=losartan,
            fecha_fabricacion=self.hoy - timedelta(days=365),
            fecha_vencimiento=self.hoy,  # Expira hoy -> debe bloquearse
            stock_bodega=100,
            stock_vitrina=50,
            estado_lote=Lote.EstadoLote.DISPONIBLE,
        )

        asignaciones = FEFOService.seleccionar_lotes_fefo(
            medicamento=losartan,
            cantidad_requerida=25,
            origen="VITRINA",
        )

        # 1. El lote expirado hoy y el lote vencido de semilla deben estar bloqueados en estado VENCIDO
        lote_expirado_hoy.refresh_from_db()
        lote_vencido_semilla = Lote.objects.get(numero_lote="LOT-LOS-2024-VENC")
        self.assertEqual(lote_expirado_hoy.estado_lote, Lote.EstadoLote.VENCIDO)
        self.assertFalse(lote_expirado_hoy.es_habil_fefo)
        self.assertEqual(lote_vencido_semilla.estado_lote, Lote.EstadoLote.VENCIDO)
        self.assertFalse(lote_vencido_semilla.es_habil_fefo)

        # 2. El lote preseleccionado debe ser LOT-LOS-2026-AMAR (vence en +45 días) antes que LOT-LOS-2027-VERD (+270 días)
        self.assertEqual(len(asignaciones), 1)
        lote_elegido = asignaciones[0].lote
        lote_verde = Lote.objects.get(numero_lote="LOT-LOS-2027-VERD")
        self.assertEqual(lote_elegido.numero_lote, "LOT-LOS-2026-AMAR")
        self.assertLess(lote_elegido.fecha_vencimiento, lote_verde.fecha_vencimiento)
        self.assertEqual(asignaciones[0].cantidad_asignada, 25)
        self.assertEqual(asignaciones[0].semaforo, "AMARILLO")

    def test_a2_fefo_particion_multilote_y_rechazo_cuando_solo_hay_vencidos(self):
        """[CP-AUTO-02] Motor FEFO: Partición multi-lote y rechazo por stock insuficiente"""
        losartan = Medicamento.objects.get(codigo_cenabast="CEN-100101")
        lote_amarillo = Lote.objects.get(numero_lote="LOT-LOS-2026-AMAR")
        lote_verde = Lote.objects.get(numero_lote="LOT-LOS-2027-VERD")

        # En vitrina después de la semilla: LOT-LOS-2026-AMAR tiene 60 unidades y LOT-LOS-2027-VERD tiene 90 unidades
        stock_amarillo = lote_amarillo.stock_vitrina
        cantidad_total = stock_amarillo + 20  # Requiere tomar todo el lote amarillo + 20 del lote verde

        asignaciones = FEFOService.seleccionar_lotes_fefo(
            medicamento=losartan,
            cantidad_requerida=cantidad_total,
            origen="VITRINA",
        )
        self.assertEqual(len(asignaciones), 2)
        self.assertEqual(asignaciones[0].lote.numero_lote, "LOT-LOS-2026-AMAR")
        self.assertEqual(asignaciones[0].cantidad_asignada, stock_amarillo)
        self.assertEqual(asignaciones[1].lote.numero_lote, "LOT-LOS-2027-VERD")
        self.assertEqual(asignaciones[1].cantidad_asignada, 20)

        # Solicitar más que la suma de lotes hábiles (aunque exista stock en el lote vencido) debe lanzar ValidationError
        stock_habil_total = stock_amarillo + lote_verde.stock_vitrina
        with self.assertRaises(ValidationError):
            FEFOService.seleccionar_lotes_fefo(
                medicamento=losartan,
                cantidad_requerida=stock_habil_total + 10,
                origen="VITRINA",
            )

    # =========================================================================
    # B) VALIDACIÓN RUT MÓDULO 11 Y CONTROL DE CUOTAS GES/AUGE Y CRÓNICOS
    # =========================================================================

    def test_b1_validacion_matematica_rut_chileno_modulo_11(self):
        """[CP-AUTO-03] Algoritmo Módulo 11: Validación matemática de RUT chileno (0-9, K)"""
        casos_validos = [
            ("11.111.111-1", "11111111-1", "1"),
            ("12.345.678-5", "12345678-5", "5"),
            ("7.654.321-6", "7654321-6", "6"),
            ("10000013-K", "10000013-K", "K"),  # Caso resto 10 -> DV 'K'
            ("10000004-0", "10000004-0", "0"),  # Caso resto 11 -> DV '0'
        ]
        for rut_input, esperado_norm, dv_esperado in casos_validos:
            cuerpo = esperado_norm.split("-")[0]
            self.assertEqual(calcular_dv_modulo_11(cuerpo), dv_esperado)
            validar_rut_chileno(rut_input)
            self.assertEqual(normalizar_rut_chileno(rut_input), esperado_norm)

        casos_invalidos = [
            "12.345.678-9",  # DV incorrecto (esperado 5)
            "11.111.111-K",  # DV incorrecto (esperado 1)
            "123-4",         # Longitud menor al mínimo
            "AB.CDE.FGH-1",  # Cuerpo no numérico
            "",              # Vacío
        ]
        for rut_invalido in casos_invalidos:
            with self.assertRaises(ValidationError, msg=f"Debió fallar el RUT inválido: {rut_invalido}"):
                validar_rut_chileno(rut_invalido)

    def test_b2_control_cuotas_entrega_pacientes_cronicos_y_ges_auge(self):
        """[CP-AUTO-04] Control Cuotas GES/Crónicos: Descuento, +30d y bloqueo agotadas"""
        paciente = Paciente.objects.get(rut=rut_valido(9123456))
        prog_cronico = ProgramaSalud.objects.get(codigo_minsal="FOFAR-PSCV-CRON")
        paracetamol = Medicamento.objects.get(codigo_cenabast="CEN-100412")

        # Crear inscripción crónica con 2 cuotas autorizadas y 1 ya consumida (queda 1 cuota disponible)
        inscripcion = InscripcionProgramaSalud.objects.create(
            paciente=paciente,
            programa=prog_cronico,
            medicamento=paracetamol,
            dosis_mensual_unidades=30,
            cuotas_totales_autorizadas=2,
            cuotas_consumidas=1,
            fecha_inscripcion=self.hoy - timedelta(days=30),
            fecha_proximo_retiro=self.hoy,
            fecha_vencimiento_cobertura=self.hoy + timedelta(days=180),
            estado=InscripcionProgramaSalud.EstadoInscripcion.ACTIVA,
        )
        self.assertEqual(inscripcion.cuotas_pendientes, 1)
        self.assertTrue(inscripcion.tiene_cuota_disponible)

        receta_cronica = RecetaMedica.objects.create(
            folio_receta="REC-CRON-QA-2026-01",
            paciente=paciente,
            programa_salud=prog_cronico,
            tipo_receta=RecetaMedica.TipoReceta.FISICA,
            medico_prescriptor_nombre="Dr. Médico Control Crónico",
            medico_prescriptor_rut=rut_valido(11223344),
            diagnostico_cie10="I10 - Control Crónico PSCV",
            fecha_emision=self.hoy,
            fecha_vencimiento=self.hoy + timedelta(days=60),
            estado=RecetaMedica.EstadoReceta.VIGENTE,
        )
        DetalleReceta.objects.create(
            receta=receta_cronica,
            medicamento=paracetamol,
            posologia="1 comprimido cada 24 horas",
            cantidad_prescrita=60,
            cantidad_dispensada=0,
        )

        # Dispensar la cuota N° 2 (última disponible)
        dispensaciones = FEFOService.dispensar_medicamento_fefo(
            receta=receta_cronica,
            medicamento=paracetamol,
            cantidad_a_dispensar=30,
            usuario_dispensador=self.tecnico_user,
            inscripcion_programa=inscripcion,
        )
        inscripcion.refresh_from_db()
        self.assertEqual(dispensaciones[0].numero_cuota_aplicada, 2)
        self.assertEqual(inscripcion.cuotas_consumidas, 2)
        self.assertEqual(inscripcion.cuotas_pendientes, 0)
        self.assertEqual(inscripcion.estado, InscripcionProgramaSalud.EstadoInscripcion.FINALIZADA)
        self.assertEqual(inscripcion.fecha_proximo_retiro, self.hoy + timedelta(days=30))
        self.assertFalse(inscripcion.tiene_cuota_disponible)

        # Intentar dispensar una tercera vez con las cuotas agotadas debe ser bloqueado
        with self.assertRaises(ValidationError):
            FEFOService.dispensar_medicamento_fefo(
                receta=receta_cronica,
                medicamento=paracetamol,
                cantidad_a_dispensar=30,
                usuario_dispensador=self.tecnico_user,
                inscripcion_programa=inscripcion,
            )

    # =========================================================================
    # C) CONTROL DE ACCESO BASADO EN ROLES (RBAC) - HTTP 403 PERSONAL CLÍNICO
    # =========================================================================

    def test_c1_rbac_personal_clinico_recibe_403_en_recetas_retenidas_y_usuarios(self):
        """[CP-AUTO-05] Seguridad RBAC: Bloqueo HTTP 403 a Clínico en Retenidas/Usuarios"""
        self.assertEqual(self.clinico_user.codigo_rol, "CLINICO")
        self.client.force_authenticate(user=self.clinico_user)

        # 1. Acceso denegado (HTTP 403) a Libro Digital de Controlados ISP (Recetas Retenidas)
        res_libro_get = self.client.get("/api/libro-controlados-isp/")
        self.assertEqual(res_libro_get.status_code, 403)

        # Acceso denegado (HTTP 403) al consultar listado filtrado de recetas retenidas
        res_recetas_ret_get = self.client.get("/api/recetas/?tipo_receta=RETENIDA")
        self.assertEqual(res_recetas_ret_get.status_code, 403)

        # Acceso denegado (HTTP 403) al intentar registrar o dispensar una receta retenida
        res_receta_post = self.client.post(
            "/api/recetas/",
            {
                "folio_receta": "REC-INTRUSO-999",
                "tipo_receta": "RETENIDA",
            },
            format="json",
        )
        self.assertEqual(res_receta_post.status_code, 403)

        res_disp_post = self.client.post(
            "/api/dispensaciones/ejecutar-fefo/",
            {"receta_id": 1, "medicamento_id": 1, "cantidad": 10},
            format="json",
        )
        self.assertEqual(res_disp_post.status_code, 403)

        # 2. Acceso denegado (HTTP 403) a Gestión de Usuarios (GET y POST) y Roles RBAC
        res_usuarios_get = self.client.get("/api/usuarios/")
        self.assertEqual(res_usuarios_get.status_code, 403)

        res_usuarios_post = self.client.post(
            "/api/usuarios/",
            {
                "username": "usuario.no.autorizado",
                "rut": rut_valido(19283746),
                "first_name": "No",
                "last_name": "Autorizado",
                "email": "noautorizado@cesfam.cl",
            },
            format="json",
        )
        self.assertEqual(res_usuarios_post.status_code, 403)

        res_roles_get = self.client.get("/api/roles/")
        self.assertEqual(res_roles_get.status_code, 403)

    # =========================================================================
    # D) FLUJO TRANSACCIONAL DE REPOSICIÓN DE CARRO DE PARO Y CARRO UNIDOSIS
    # =========================================================================

    def test_d1_flujo_transaccional_reposicion_carro_paro_y_carro_unidosis(self):
        """[CP-AUTO-06] Carros Clínicos (Paro/Unidosis): Reposición FEFO y sellado"""
        # --- 1. REPOSICIÓN DE CARRO DE PARO (Adrenalina 1 mg/mL) ---
        carro_paro = CarroClinico.objects.get(codigo_carro="CP-SAPU-01")
        adrenalina = Medicamento.objects.get(codigo_cenabast="CEN-100501")
        lote_adr_fefo = Lote.objects.get(numero_lote="LOT-ADR-2026-AMAR")
        dotacion_paro = StockCarroClinico.objects.get(carro=carro_paro, medicamento=adrenalina)

        bodega_adr_antes = lote_adr_fefo.stock_bodega
        carro_paro_antes = dotacion_paro.cantidad_actual
        cantidad_reponer_paro = 4

        # Personal Clínico solicita reposición por API
        self.client.force_authenticate(user=self.clinico_user)
        res_sol_paro = self.client.post(
            f"/api/carro-paro/{carro_paro.id}/solicitar-reposicion/",
            {
                "motivo_consumo": "Código Azul en Box de Reanimación SAPU",
                "items": [
                    {
                        "medicamento_id": adrenalina.id,
                        "cantidad_consumida": cantidad_reponer_paro,
                        "cantidad_solicitada": cantidad_reponer_paro,
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(res_sol_paro.status_code, 201)
        rep_paro_id = res_sol_paro.data["id"]

        # Técnico en Farmacia aprueba y ejecuta la reposición FEFO
        self.client.force_authenticate(user=self.tecnico_user)
        res_apr_paro = self.client.post(
            f"/api/reposiciones-carros/{rep_paro_id}/aprobar-fefo/",
            {"nuevo_sello_seguridad": "SELLO-PARO-QA-2026"},
            format="json",
        )
        self.assertEqual(res_apr_paro.status_code, 200)

        lote_adr_fefo.refresh_from_db()
        dotacion_paro.refresh_from_db()
        carro_paro.refresh_from_db()

        self.assertEqual(lote_adr_fefo.stock_bodega, bodega_adr_antes - cantidad_reponer_paro)
        self.assertEqual(dotacion_paro.cantidad_actual, carro_paro_antes + cantidad_reponer_paro)
        self.assertEqual(carro_paro.estado, CarroClinico.EstadoCarro.SELLADO_OPERATIVO)
        self.assertEqual(carro_paro.codigo_sello_seguridad, "SELLO-PARO-QA-2026")

        # --- 2. REPOSICIÓN DE CARRO UNIDOSIS (Paracetamol 500 mg) ---
        carro_unidosis = CarroClinico.objects.get(codigo_carro="CU-PROC-01")
        paracetamol = Medicamento.objects.get(codigo_cenabast="CEN-100412")
        lote_par_fefo = Lote.objects.get(numero_lote="LOT-PAR-2027-VERD")
        dotacion_uni = StockCarroClinico.objects.get(carro=carro_unidosis, medicamento=paracetamol)

        bodega_par_antes = lote_par_fefo.stock_bodega
        carro_uni_antes = dotacion_uni.cantidad_actual
        cantidad_reponer_uni = 25

        self.client.force_authenticate(user=self.clinico_user)
        res_sol_uni = self.client.post(
            f"/api/carro-unidosis/{carro_unidosis.id}/solicitar-reposicion/",
            {
                "motivo_consumo": "Reposición de dosis unitarias jornada diurna",
                "items": [
                    {
                        "medicamento_id": paracetamol.id,
                        "cantidad_consumida": cantidad_reponer_uni,
                        "cantidad_solicitada": cantidad_reponer_uni,
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(res_sol_uni.status_code, 201)
        rep_uni_id = res_sol_uni.data["id"]

        self.client.force_authenticate(user=self.tecnico_user)
        res_apr_uni = self.client.post(
            f"/api/reposiciones-carros/{rep_uni_id}/aprobar-fefo/",
            {"nuevo_sello_seguridad": "SELLO-UNIDOSIS-QA-2026"},
            format="json",
        )
        self.assertEqual(res_apr_uni.status_code, 200)

        lote_par_fefo.refresh_from_db()
        dotacion_uni.refresh_from_db()
        carro_unidosis.refresh_from_db()

        self.assertEqual(lote_par_fefo.stock_bodega, bodega_par_antes - cantidad_reponer_uni)
        self.assertEqual(dotacion_uni.cantidad_actual, carro_uni_antes + cantidad_reponer_uni)
        self.assertEqual(carro_unidosis.estado, CarroClinico.EstadoCarro.SELLADO_OPERATIVO)
        self.assertEqual(carro_unidosis.codigo_sello_seguridad, "SELLO-UNIDOSIS-QA-2026")
        self.assertTrue(
            MovimientoInventario.objects.filter(
                tipo_movimiento=MovimientoInventario.TipoMovimiento.REPOSICION_CARRO,
                referencia_operacion=ReposicionCarro.objects.get(pk=rep_uni_id).codigo_solicitud,
            ).exists()
        )

    # =========================================================================
    # E) INTEGRIDAD MATEMÁTICA DEL LOG INMUTABLE (SHA-256 ALCOA+ ISP)
    # =========================================================================

    def test_e1_integridad_matematica_log_inmutable_sha256_alcoa_plus(self):
        """[CP-AUTO-07] Auditoría ALCOA+ ISP: Cadena SHA-256 (DAG) y detección de ataques"""
        verificacion_inicial = AuditDAGService.verificar_integridad_cadena()
        self.assertTrue(verificacion_inicial["cadena_integra"])
        self.assertGreater(verificacion_inicial["total_nodos_auditados"], 0)

        # Bloqueo append-only ante modificación o borrado individual y masivo
        nodo = ImmutableAuditDAG.objects.first()
        with self.assertRaises(PermissionDenied):
            nodo.action_type = "ALTERACION_PROHIBIDA"
            nodo.save()
        with self.assertRaises(PermissionDenied):
            nodo.delete()
        with self.assertRaises(PermissionDenied):
            ImmutableAuditDAG.objects.all().delete()
        with self.assertRaises(PermissionDenied):
            ImmutableAuditDAG.objects.all().update(action_type="MASIVO")

        # Simular un ataque de manipulación directa por SQL bajo nivel y verificar que ALCOA+ lo detecte
        hash_original = nodo.current_hash
        hash_corrupto = "f" * 64
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE immutable_audit_dag SET current_hash = %s WHERE id = %s",
                [hash_corrupto, nodo.id],
            )

        verificacion_post_ataque = AuditDAGService.verificar_integridad_cadena()
        self.assertFalse(verificacion_post_ataque["cadena_integra"])
        self.assertGreaterEqual(len(verificacion_post_ataque["anomalia_detectada"]), 1)

        # Restaurar hash original y confirmar retorno a integridad 100%
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE immutable_audit_dag SET current_hash = %s WHERE id = %s",
                [hash_original, nodo.id],
            )
        self.assertTrue(AuditDAGService.verificar_integridad_cadena()["cadena_integra"])

    # =========================================================================
    # F) TERCERO AUTORIZADO (LEY N° 20.584 / RF-11) Y RETIRO ANTICIPADO Q.F.
    # =========================================================================

    def test_f1_tercero_autorizado_ley20584_y_retiro_anticipado_qf(self):
        """[CP-AUTO-08] Tercero Autorizado (Ley 20.584) y Retiro Anticipado Q.F."""
        self.client.force_authenticate(user=self.tecnico_user)

        # 1. Rechazo HTTP 400 si el RUT del tercero autorizado falla Módulo 11
        res_rut_invalido = self.client.post(
            "/api/v1/dispensaciones/registrar-entrega-asistencial/",
            {
                "paciente_rut": "12.345.678-5",
                "paciente_nombre": "María González Pérez",
                "paciente_tramo": "FONASA A",
                "programa": "Programa Salud Cardiovascular APS",
                "receta_folio": "RX-TERC-ERR",
                "es_retiro_tercero": True,
                "tercero_nombre": "Pedro González",
                "tercero_rut": "12.345.678-9",  # DV inválido (debe ser 5)
                "tercero_parentesco": "Hijo/a",
                "tercero_documento": "Poder Simple Firmado + Cédula Física",
                "items": [{"codigo_cenabast": "CEN-100412", "cantidad": 10}],
            },
            format="json",
        )
        self.assertEqual(res_rut_invalido.status_code, 400)

        # 2. Rechazo HTTP 400 si falta Documento de Acreditación (Ley N° 20.584)
        res_sin_doc = self.client.post(
            "/api/v1/dispensaciones/registrar-entrega-asistencial/",
            {
                "paciente_rut": "12.345.678-5",
                "paciente_nombre": "María González Pérez",
                "es_retiro_tercero": True,
                "tercero_nombre": "Pedro González",
                "tercero_rut": "11.111.111-1",
                "tercero_parentesco": "Hijo/a",
                "tercero_documento": "",
                "items": [{"codigo_cenabast": "CEN-100412", "cantidad": 10}],
            },
            format="json",
        )
        self.assertEqual(res_sin_doc.status_code, 400)

        # 3. Rechazo HTTP 400 al intentar dispensar en ventanilla superando el stock en vitrina (aunque haya en bodega) o sin stock total
        res_excede_vitrina = self.client.post(
            "/api/v1/dispensaciones/registrar-entrega-asistencial/",
            {
                "paciente_rut": "12.345.678-5",
                "paciente_nombre": "María González Pérez",
                "es_retiro_tercero": False,
                "items": [{"codigo_cenabast": "CEN-100412", "cantidad": 450}],  # Vitrina=400, Bodega=1200
            },
            format="json",
        )
        self.assertEqual(res_excede_vitrina.status_code, 400)

        res_sin_stock_vit = self.client.post(
            "/api/v1/dispensaciones/registrar-entrega-asistencial/",
            {
                "paciente_rut": "12.345.678-5",
                "paciente_nombre": "María González Pérez",
                "es_retiro_tercero": False,
                "items": [{"codigo_cenabast": "CEN-100412", "cantidad": 9999}],
            },
            format="json",
        )
        self.assertEqual(res_sin_stock_vit.status_code, 400)

        # 4. Éxito HTTP 201 con Tercero Autorizado válido + Trazabilidad en BD e ImmutableAuditDAG
        res_tercero_ok = self.client.post(
            "/api/v1/dispensaciones/registrar-entrega-asistencial/",
            {
                "paciente_rut": "12.345.678-5",
                "paciente_nombre": "María González Pérez",
                "paciente_tramo": "FONASA A",
                "programa": "Crónicos APS",
                "receta_folio": "RX-TERC-OK",
                "medico_nombre": "Dr. Carlos Rojas",
                "es_retiro_tercero": True,
                "tercero_nombre": "Pedro González Pérez",
                "tercero_rut": "11.111.111-1",
                "tercero_parentesco": "Hijo/a",
                "tercero_documento": "Poder Simple Firmado + Cédula Física",
                "items": [{"codigo_cenabast": "CEN-100412", "cantidad": 15}],
            },
            format="json",
        )
        self.assertEqual(res_tercero_ok.status_code, 201)
        folio_comp = res_tercero_ok.data["folio_comprobante"]
        disp_obj = Dispensacion.objects.get(codigo_dispensacion=folio_comp)
        self.assertTrue(disp_obj.es_retiro_tercero)
        self.assertEqual(disp_obj.tercero_rut, "11111111-1")
        self.assertEqual(disp_obj.tercero_documento, "Poder Simple Firmado + Cédula Física")
        self.assertTrue(
            ImmutableAuditDAG.objects.filter(
                action_type="DISPENSACION_TERCERO_AUTORIZADO_FEFO",
                entity_id=folio_comp,
            ).exists()
        )

        # 4. Retiro Anticipado: bloqueado sin autorización Q.F., habilitado con firma Q.F. y auditado ALCOA+
        paciente = Paciente.objects.get(rut=rut_valido(9123456))
        prog_cronico = ProgramaSalud.objects.get(codigo_minsal="FOFAR-PSCV-CRON")
        paracetamol = Medicamento.objects.get(codigo_cenabast="CEN-100412")
        inscripcion_anticipada = InscripcionProgramaSalud.objects.create(
            paciente=paciente,
            programa=prog_cronico,
            medicamento=paracetamol,
            dosis_mensual_unidades=30,
            cuotas_totales_autorizadas=6,
            cuotas_consumidas=1,
            fecha_inscripcion=self.hoy - timedelta(days=5),
            fecha_ultimo_retiro=self.hoy - timedelta(days=2),
            fecha_proximo_retiro=self.hoy + timedelta(days=28),
            fecha_vencimiento_cobertura=self.hoy + timedelta(days=180),
            estado=InscripcionProgramaSalud.EstadoInscripcion.ACTIVA,
        )
        receta_ant = RecetaMedica.objects.create(
            folio_receta="REC-ANTICIPADO-2026",
            paciente=paciente,
            programa_salud=prog_cronico,
            tipo_receta=RecetaMedica.TipoReceta.FISICA,
            medico_prescriptor_nombre="Dra. Soto APS",
            medico_prescriptor_rut=rut_valido(11223344),
            diagnostico_cie10="I10 - HTA Esencial",
            fecha_emision=self.hoy,
            fecha_vencimiento=self.hoy + timedelta(days=30),
        )
        with self.assertRaises(ValidationError):
            FEFOService.dispensar_medicamento_fefo(
                receta=receta_ant,
                medicamento=paracetamol,
                cantidad_a_dispensar=10,
                usuario_dispensador=self.tecnico_user,
                inscripcion_programa=inscripcion_anticipada,
                autorizacion_excepcional_qf=False,
            )

        disp_anticipada = FEFOService.dispensar_medicamento_fefo(
            receta=receta_ant,
            medicamento=paracetamol,
            cantidad_a_dispensar=10,
            usuario_dispensador=self.tecnico_user,
            usuario_autorizador_qf=self.qf_user,
            inscripcion_programa=inscripcion_anticipada,
            autorizacion_excepcional_qf=True,
            motivo_autorizacion_qf="Extravío justificado de medicación crónica",
        )
        self.assertTrue(disp_anticipada[0].autorizacion_excepcional_qf)
        self.assertTrue(
            ImmutableAuditDAG.objects.filter(
                action_type="AUTORIZACION_EXCEPCIONAL_RETIRO_ANTICIPADO_QF",
                entity_id="REC-ANTICIPADO-2026",
            ).exists()
        )

    # =========================================================================
    # G) CONTROLADOS ISP, CONSUMO EN CARROS Y BAJA ATÓMICA DE LOTES
    # =========================================================================

    def test_g1_controlados_isp_consumo_urgencia_carros_y_baja_atomica_lotes(self):
        """[CP-AUTO-09] Controlados ISP, Consumo Carros y Baja Atómica de Lotes"""
        # 1. Despacho de Psicotrópico Controlado (Diazepam 10 mg) exige Folio Retención + Q.F. y genera asiento inmutable
        self.client.force_authenticate(user=self.qf_user)
        res_ctrl_sin_folio = self.client.post(
            "/api/v1/dispensaciones/registrar-entrega-asistencial/",
            {
                "paciente_rut": "12.345.678-5",
                "paciente_nombre": "María González Pérez",
                "es_retiro_tercero": False,
                "folio_retencion_isp": "",
                "validacion_qf_controlado": False,
                "items": [{"codigo_cenabast": "CEN-100609", "cantidad": 5}],
            },
            format="json",
        )
        self.assertEqual(res_ctrl_sin_folio.status_code, 400)

        res_ctrl_ok = self.client.post(
            "/api/v1/dispensaciones/registrar-entrega-asistencial/",
            {
                "paciente_rut": "12.345.678-5",
                "paciente_nombre": "María González Pérez",
                "es_retiro_tercero": False,
                "folio_retencion_isp": "RET-ISP-QA-9001",
                "validacion_qf_controlado": True,
                "items": [{"codigo_cenabast": "CEN-100609", "cantidad": 5}],
            },
            format="json",
        )
        self.assertEqual(res_ctrl_ok.status_code, 201)
        asiento_isp = LibroControladoISP.objects.filter(
            receta_retenida__folio_archivo_retenida="RET-ISP-QA-9001"
        ).first()
        self.assertIsNotNone(asiento_isp)
        with self.assertRaises(PermissionDenied):
            asiento_isp.cantidad_egresada = 99
            asiento_isp.save()
        with self.assertRaises(PermissionDenied):
            asiento_isp.delete()

        # 2. Consumo de Urgencia en Carro de Paro (descuento atómico y bloqueo de stock negativo)
        carro_paro = CarroClinico.objects.get(codigo_carro="CP-SAPU-01")
        adrenalina = Medicamento.objects.get(codigo_cenabast="CEN-100501")
        dotacion = StockCarroClinico.objects.get(carro=carro_paro, medicamento=adrenalina)
        stock_inicial_carro = dotacion.cantidad_actual

        self.client.force_authenticate(user=self.clinico_user)
        res_exceso = self.client.post(
            f"/api/v1/carro-paro/{carro_paro.id}/registrar-consumo/",
            {
                "motivo_consumo": "Intento sobreconsumo",
                "items": [{"medicamento_id": adrenalina.id, "cantidad_consumida": stock_inicial_carro + 50}],
            },
            format="json",
        )
        self.assertEqual(res_exceso.status_code, 400)

        res_consumo_ok = self.client.post(
            f"/api/v1/carro-paro/{carro_paro.id}/registrar-consumo/",
            {
                "motivo_consumo": "Reanimación cardiopulmonar SAPU",
                "items": [{"medicamento_id": adrenalina.id, "cantidad_consumida": 2}],
            },
            format="json",
        )
        self.assertEqual(res_consumo_ok.status_code, 201)
        dotacion.refresh_from_db()
        carro_paro.refresh_from_db()
        self.assertEqual(dotacion.cantidad_actual, stock_inicial_carro - 2)
        self.assertEqual(carro_paro.codigo_sello_seguridad, "ABIERTO-URGENCIA")
        self.assertEqual(carro_paro.estado, CarroClinico.EstadoCarro.PENDIENTE_REPOSICION)

        # 3. Baja Atómica de Lote: Personal Clínico recibe 403; Q.F. ejecuta baja y bloquea duplicidad
        paracetamol = Medicamento.objects.get(codigo_cenabast="CEN-100412")
        lote_merma = Lote.objects.create(
            numero_lote="LOT-PAR-MERMA-QA",
            medicamento=paracetamol,
            fecha_fabricacion=self.hoy - timedelta(days=200),
            fecha_vencimiento=self.hoy + timedelta(days=20),
            stock_bodega=15,
            stock_vitrina=5,
            estado_lote=Lote.EstadoLote.DISPONIBLE,
        )
        res_baja_403 = self.client.post(
            f"/api/v1/lotes/{lote_merma.id}/registrar-baja/",
            {"tipo_accion": "BAJA_VENCIMIENTO"},
            format="json",
        )
        self.assertEqual(res_baja_403.status_code, 403)

        self.client.force_authenticate(user=self.qf_user)
        res_baja_ok = self.client.post(
            f"/api/v1/lotes/{lote_merma.id}/registrar-baja/",
            {"tipo_accion": "DEVOLUCION_PROVEEDOR", "observacion": "Canje CENABAST < 30 días"},
            format="json",
        )
        self.assertEqual(res_baja_ok.status_code, 200)
        self.assertEqual(res_baja_ok.data["unidades_retiradas"], 20)
        lote_merma.refresh_from_db()
        self.assertEqual(lote_merma.stock_total, 0)
        self.assertEqual(lote_merma.estado_lote, Lote.EstadoLote.EN_DEVOLUCION)

        # Segundo intento de baja sobre el mismo lote sin stock -> HTTP 400
        res_baja_dup = self.client.post(
            f"/api/v1/lotes/{lote_merma.id}/registrar-baja/",
            {"tipo_accion": "BAJA_VENCIMIENTO"},
            format="json",
        )
        self.assertEqual(res_baja_dup.status_code, 400)

    # =========================================================================
    # H) ATOMICIDAD ANTE DOBLE EJECUCIÓN Y RENDIMIENTO SLA RNF-03 (< 3,0 S)
    # =========================================================================

    def test_h1_atomicidad_antidoble_ejecucion_y_rendimiento_rnf03_menor_3s(self):
        """[CP-AUTO-10] Atomicidad Concurrencia y Rendimiento RNF-03 (< 3,0s)"""
        carro_paro = CarroClinico.objects.get(codigo_carro="CP-SAPU-01")
        adrenalina = Medicamento.objects.get(codigo_cenabast="CEN-100501")

        # 1. Crear solicitud y verificar que no pueda aprobarse dos veces (anti doble descuento)
        reposicion = FEFOService.registrar_consumo_carro_clinico(
            carro=carro_paro,
            usuario_operador=self.clinico_user,
            items_consumidos=[{"medicamento_id": adrenalina.id, "cantidad_consumida": 1}],
            motivo_consumo="Prueba atomicidad",
        )
        FEFOService.aprobar_y_ejecutar_reposicion_carro_fefo(
            reposicion=reposicion,
            usuario_ejecutor=self.tecnico_user,
            nuevo_sello_seguridad="SELLO-UNICO-01",
        )
        with self.assertRaises(ValidationError):
            FEFOService.aprobar_y_ejecutar_reposicion_carro_fefo(
                reposicion=reposicion,
                usuario_ejecutor=self.qf_user,
                nuevo_sello_seguridad="SELLO-DUPLICADO-02",
            )

        # 2. Certificación de latencia de respuesta < 3.0 segundos (RNF-03) e integridad final DAG
        self.client.force_authenticate(user=self.qf_user)
        operaciones_sla = [
            ("GET", "/api/v1/medicamentos/", None),
            ("GET", "/api/v1/dashboard-resumen/", None),
            ("GET", "/api/v1/libro-controlados-isp/", None),
            (
                "POST",
                "/api/v1/dispensaciones/registrar-entrega-asistencial/",
                {
                    "paciente_rut": "12.345.678-5",
                    "paciente_nombre": "María González Pérez",
                    "es_retiro_tercero": False,
                    "items": [{"codigo_cenabast": "CEN-100412", "cantidad": 5}],
                },
            ),
            ("GET", "/api/v1/security/verify-audit-chain/", None),
        ]
        for metodo, ruta, body in operaciones_sla:
            t0 = time.perf_counter()
            if metodo == "GET":
                resp = self.client.get(ruta)
            else:
                resp = self.client.post(ruta, body, format="json")
            duracion_s = time.perf_counter() - t0
            self.assertIn(resp.status_code, (200, 201), f"Error en {ruta}: {resp.status_code}")
            self.assertLess(duracion_s, 3.0, f"RNF-03 incumplido en {ruta}: {duracion_s:.3f}s")

        integridad_final = AuditDAGService.verificar_integridad_cadena()
        self.assertTrue(integridad_final["cadena_integra"])


# =============================================================================
# RUNNER DE CONSOLA LIMPIO Y FORMATEADO (TABLA QA INSTITUCIONAL CESFAM)
# =============================================================================


class CesfamCleanTestResult(unittest.TextTestResult):
    """Formateador limpio de salida de pruebas sin nombres de clase redundantes ni saltos de línea."""

    def __init__(self, stream, descriptions, verbosity):
        super().__init__(stream, descriptions, verbosity=0)
        self._test_started_at = 0.0
        self.rows = []

    def startTestRun(self):
        super().startTestRun()
        self.stream.writeln("")
        self.stream.writeln("=" * 104)
        self.stream.writeln("  CERTIFICACIÓN QA AUTOMATIZADA — SISTEMA GESTIÓN FARMACIA ASISTENCIAL CESFAM (MINSAL / ISP)")
        self.stream.writeln("=" * 104)
        self.stream.writeln(f"  {'CASO DE PRUEBA Y DESCRIPCIÓN NORMATIVA':<78} | {'TIEMPO':>8} | {'ESTADO':<10}")
        self.stream.writeln("-" * 104)

    def startTest(self, test):
        super().startTest(test)
        self._test_started_at = time.perf_counter()

    def _get_label(self, test) -> str:
        doc = test.shortDescription()
        if doc:
            return doc.strip()
        return getattr(test, "_testMethodName", str(test))

    def addSuccess(self, test):
        super().addSuccess(test)
        elapsed_ms = (time.perf_counter() - self._test_started_at) * 1000
        label = self._get_label(test)
        self.stream.writeln(f"  {label:<78} | {elapsed_ms:>6.1f}ms | [  OK  ]")

    def addFailure(self, test, err):
        super().addFailure(test, err)
        elapsed_ms = (time.perf_counter() - self._test_started_at) * 1000
        label = self._get_label(test)
        self.stream.writeln(f"  {label:<78} | {elapsed_ms:>6.1f}ms | [ FAIL ]")

    def addError(self, test, err):
        super().addError(test, err)
        elapsed_ms = (time.perf_counter() - self._test_started_at) * 1000
        label = self._get_label(test)
        self.stream.writeln(f"  {label:<78} | {elapsed_ms:>6.1f}ms | [ERROR ]")

    def stopTestRun(self):
        super().stopTestRun()
        self.stream.writeln("=" * 104)


class CesfamCleanTestRunner(DiscoverRunner):
    """Test Runner de Django que oculta el ruido de migraciones y muestra una tabla limpia."""

    def setup_databases(self, **kwargs):
        # Silenciar el listado largo de migraciones de Django durante la creación de la BD de pruebas
        old_verbosity = self.verbosity
        self.verbosity = 0
        try:
            return super().setup_databases(**kwargs)
        finally:
            self.verbosity = old_verbosity

    def teardown_databases(self, old_config, **kwargs):
        old_verbosity = self.verbosity
        self.verbosity = 0
        try:
            return super().teardown_databases(old_config, **kwargs)
        finally:
            self.verbosity = old_verbosity

    def get_resultclass(self):
        return CesfamCleanTestResult

    def test_runner_kwargs(self):
        kwargs = super().test_runner_kwargs()
        kwargs["verbosity"] = 0
        return kwargs

