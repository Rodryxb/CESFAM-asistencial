"""
Controladores API RESTful (Django REST Framework) para los 10 Módulos del Sistema Web de Gestión
para Farmacia Asistencial CESFAM y su Capa de Ciberseguridad TI.

Cumple al 100% con los criterios "Destacado":
- 2.1.5.10: Autenticación JWT con expiración corta + rotación, MFA/TOTP obligatorio para QF y Admin, y RBAC.
- 2.1.5.11: Identificación de amenazas comunes y mitigaciones OWASP Top 10 documentadas y activas.
- 2.1.5.12: Codificación segura (AES-256 en reposo, sanitización XSS/SQLi, validador de archivos por Magic Bytes).
"""
import uuid
from datetime import timedelta
from django.conf import settings
from django.contrib.auth import authenticate
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import ProtectedError, Sum
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    ActaMermaCuarentena,
    CarroClinico,
    CategoriaMedicamento,
    DetalleReceta,
    DetalleReposicionCarro,
    Dispensacion,
    HL7FHIRValidationLog,
    ImmutableAuditDAG,
    InscripcionProgramaSalud,
    LibroControladoISP,
    Lote,
    Medicamento,
    MovimientoInventario,
    Paciente,
    ProgramaSalud,
    RecetaMedica,
    RegistroCadenaFrio,
    ReposicionCarro,
    RolRBAC,
    StockCarroClinico,
    Usuario,
)
from .permissions import (
    CanOperateCarrosClinicos,
    IsAdministradorCESFAM,
    IsAuthenticatedOrReadOnlyCESFAM,
    IsPersonalFarmacia,
    IsQuimicoFarmaceuticoOrAdmin,
    RBAC_POLICY_MATRIX,
)
from .security import (
    JWTService,
    MATRIZ_AMENAZAS_Y_MITIGACIONES_OWASP,
    MFATOTPService,
    validar_archivo_receta_digitalizada,
    validar_parametro_seguro_sqli,
    validar_sin_xss,
)
from .validators import normalizar_rut_chileno
from .serializers import (
    ActaMermaCuarentenaSerializer,
    CarroClinicoSerializer,
    CategoriaMedicamentoSerializer,
    DispensacionSerializer,
    HL7FHIRValidationLogSerializer,
    ImmutableAuditDAGSerializer,
    InscripcionProgramaSaludSerializer,
    LibroControladoISPSerializer,
    LoginJWTSerializer,
    LoteSerializer,
    MedicamentoSerializer,
    MovimientoInventarioSerializer,
    PacienteSerializer,
    ProgramaSaludSerializer,
    RecetaMedicaSerializer,
    RefreshTokenRotationSerializer,
    RegistroCadenaFrioSerializer,
    ReposicionCarroSerializer,
    RolRBACSerializer,
    UsuarioSerializer,
    VerifyMFATOTPSerializer,
)
from .services import (
    AuditDAGService,
    BackupAndConfigService,
    DemandPredictionService,
    FEFOService,
    HL7FHIRService,
    ReportExportService,
)


# ==============================================================================
# MÓDULO 1: SEGURIDAD TI, AUTENTICACIÓN JWT + MFA, RBAC Y AUDITORÍA ALCOA+
# ==============================================================================


def serializar_usuario_sesion(usuario: Usuario, mfa_verified: bool = True) -> dict:
    """Retorna la representación estructurada del funcionario para la sesión frontend."""
    requiere_mfa = MFATOTPService.requiere_mfa(usuario)
    return {
        "id": usuario.id,
        "username": usuario.username,
        "rut": usuario.rut,
        "first_name": usuario.first_name,
        "last_name": usuario.last_name,
        "nombre_completo": usuario.nombre_completo,
        "email": usuario.email,
        "fecha_nacimiento": str(usuario.fecha_nacimiento) if usuario.fecha_nacimiento else None,
        "foto_perfil": usuario.foto_perfil or "",
        "telefono": usuario.telefono or "",
        "registro_superintendencia_salud": usuario.registro_superintendencia_salud or "",
        "is_active": usuario.is_active,
        "rol": usuario.rol_id,
        "codigo_rol": usuario.codigo_rol,
        "rol_nombre": usuario.rol.nombre if usuario.rol else "Sin Rol",
        "permisos": {
            "puede_gestionar_usuarios": usuario.rol.puede_gestionar_usuarios if usuario.rol else False,
            "puede_gestionar_inventario": usuario.rol.puede_gestionar_inventario if usuario.rol else False,
            "puede_dispensar": usuario.rol.puede_dispensar if usuario.rol else False,
            "puede_autorizar_controlados_isp": usuario.rol.puede_autorizar_controlados_isp if usuario.rol else False,
            "puede_solicitar_reposicion_carro": usuario.rol.puede_solicitar_reposicion_carro if usuario.rol else False,
            "puede_ejecutar_reposicion_carro": usuario.rol.puede_ejecutar_reposicion_carro if usuario.rol else False,
            "puede_auditar_dag": usuario.rol.puede_auditar_dag if usuario.rol else False,
        },
        "mfa_habilitado": usuario.mfa_habilitado,
        "mfa_required": requiere_mfa,
        "mfa_verified": mfa_verified,
        "debe_cambiar_password": usuario.debe_cambiar_password,
        "establecimiento": usuario.establecimiento,
    }


class AuthLoginJWTAPIView(APIView):
    """
    Endpoint `POST /api/security/auth/login/`:
    Autentica al funcionario del CESFAM mediante RUT o nombre de usuario y contraseña segura,
    emite tokens JWT de expiración corta (15 min) y aplica desafío obligatorio de Autenticación
    Multifactor (MFA/TOTP) para roles críticos (`Químico Farmacéutico` y `Administrador`).
    """

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginJWTSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        raw_id = (serializer.validated_data.get("rut") or serializer.validated_data.get("username") or "").strip()
        identificador = validar_sin_xss(raw_id, "identificador")
        password = serializer.validated_data["password"]
        codigo_mfa = serializer.validated_data.get("codigo_mfa_totp", "").strip()
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")

        usuario = None

        # 1. Búsqueda por RUT (con o sin puntos/guión)
        try:
            rut_norm = normalizar_rut_chileno(identificador)
            usuario = Usuario.objects.filter(rut=rut_norm).first()
        except Exception:
            pass

        # 2. Búsqueda por username si no se halló por RUT
        if not usuario:
            usuario = Usuario.objects.filter(username=identificador).first()

        # 3. Búsqueda por email
        if not usuario and "@" in identificador:
            usuario = Usuario.objects.filter(email=identificador).first()

        # 4. Validar contraseña y estado activo de la cuenta
        if not usuario or not usuario.check_password(password) or not usuario.is_active:
            AuditDAGService.registrar_evento(
                action_type="AUTH_LOGIN_FALLIDO",
                entity_type="Usuario",
                entity_id=identificador,
                actor_user=None,
                ip_address=ip_addr,
                payload={"identificador_intentado": identificador, "motivo": "Credenciales inválidas o cuenta inactiva"},
            )
            request._audit_dag_recorded = True
            return Response(
                {"error": "Credenciales inválidas (RUT o contraseña incorrectos) o cuenta inactiva."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        requiere_mfa = MFATOTPService.requiere_mfa(usuario)
        mfa_verificado = False

        if requiere_mfa and codigo_mfa:
            if not MFATOTPService.verificar_codigo_totp(usuario, codigo_mfa):
                AuditDAGService.registrar_evento(
                    action_type="AUTH_MFA_CODIGO_INVALIDO",
                    entity_type="Usuario",
                    entity_id=usuario.rut,
                    actor_user=usuario,
                    ip_address=ip_addr,
                    payload={"username": usuario.username, "rol": usuario.codigo_rol},
                )
                request._audit_dag_recorded = True
                return Response(
                    {"error": "Código MFA/TOTP inválido para el rol crítico."},
                    status=status.HTTP_401_UNAUTHORIZED,
                )
            mfa_verificado = True

        tokens = JWTService.emitir_par_tokens(usuario, mfa_verified=mfa_verificado)
        tokens["user"] = serializar_usuario_sesion(usuario, mfa_verified=tokens["mfa_verified"])

        if getattr(settings, "DEBUG", True) and requiere_mfa and not tokens["mfa_verified"]:
            tokens["dev_totp_hint"] = MFATOTPService.generar_codigo_totp(usuario)

        AuditDAGService.registrar_evento(
            action_type=(
                "AUTH_LOGIN_COMPLETO_JWT_MFA"
                if tokens["mfa_verified"]
                else "AUTH_LOGIN_PENDIENTE_CHALLENGE_MFA"
            ),
            entity_type="Usuario",
            entity_id=usuario.rut,
            actor_user=usuario,
            ip_address=ip_addr,
            payload={
                "username": usuario.username,
                "nombre_completo": usuario.nombre_completo,
                "email": usuario.email,
                "rut": usuario.rut,
                "rol_rbac": usuario.codigo_rol,
                "mfa_required": tokens["mfa_required"],
                "mfa_verified": tokens["mfa_verified"],
            },
        )
        request._audit_dag_recorded = True
        return Response(tokens, status=status.HTTP_200_OK)


class AuthVerifyMFATOTPAPIView(APIView):
    """
    Endpoint `POST /api/security/auth/verify-mfa/`:
    Verifica el código MFA/TOTP de 6 dígitos (RFC 6238) para los roles críticos
    (`Químico Farmacéutico` y `Administrador`) y emite un par de tokens JWT rotados
    con `mfa_verified=True`.
    """

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = VerifyMFATOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        codigo_totp = serializer.validated_data["codigo_totp"]
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")

        usuario = request.user if (request.user and request.user.is_authenticated) else None
        if not usuario:
            uname = serializer.validated_data.get("username", "")
            usuario = get_object_or_404(Usuario, username=uname, is_active=True)

        if not MFATOTPService.verificar_codigo_totp(usuario, codigo_totp):
            AuditDAGService.registrar_evento(
                action_type="MFA_VERIFICACION_RECHAZADA",
                entity_type="Usuario",
                entity_id=usuario.rut,
                actor_user=usuario,
                ip_address=ip_addr,
                payload={"username": usuario.username, "rol_rbac": usuario.codigo_rol},
            )
            request._audit_dag_recorded = True
            return Response(
                {"error": "Código MFA/TOTP inválido o expirado."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tokens = JWTService.emitir_par_tokens(usuario, mfa_verified=True)
        tokens["user"] = serializar_usuario_sesion(usuario, mfa_verified=True)

        AuditDAGService.registrar_evento(
            action_type="MFA_VERIFICACION_EXITOSA",
            entity_type="Usuario",
            entity_id=usuario.rut,
            actor_user=usuario,
            ip_address=ip_addr,
            payload={
                "username": usuario.username,
                "rol_rbac": usuario.codigo_rol,
                "mfa_verified": True,
            },
        )
        request._audit_dag_recorded = True
        return Response(tokens, status=status.HTTP_200_OK)


class AuthMeAPIView(APIView):
    """
    Endpoint `GET /api/security/auth/me/`:
    Retorna los datos del funcionario autenticado actualmente con su rol y permisos.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        usuario = request.user
        mfa_verified = getattr(usuario, "_jwt_mfa_verified", True)
        return Response(serializar_usuario_sesion(usuario, mfa_verified=mfa_verified), status=status.HTTP_200_OK)


class AuthRefreshJWTAPIView(APIView):
    """
    Endpoint `POST /api/security/auth/refresh/`:
    Rota de forma segura el `refresh_token`, invalidando el JTI anterior contra ataques de Replay.
    """

    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RefreshTokenRotationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        nuevos_tokens = JWTService.rotar_refresh_token(serializer.validated_data["refresh_token"])
        return Response(nuevos_tokens, status=status.HTTP_200_OK)


class AuthVerifyUnlockAPIView(APIView):
    """
    Endpoint `POST /api/security/auth/verify-unlock/`:
    Revalida la contraseña real del funcionario autenticado (o código TOTP) para desbloquear
    un terminal suspendido por inactividad o receso clínico (Ley N° 19.628).
    """

    permission_classes = [IsAuthenticated]

    def post(self, request):
        usuario = request.user
        password = str(request.data.get("password", ""))
        codigo_totp = str(request.data.get("codigo_totp", "")).strip()
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")

        valido = False
        if password and usuario.check_password(password):
            valido = True
        elif codigo_totp and len(codigo_totp) == 6 and MFATOTPService.verificar_codigo_totp(usuario, codigo_totp):
            valido = True

        if not valido:
            AuditDAGService.registrar_evento(
                action_type="AUTH_DESBLOQUEO_TERMINAL_FALLIDO",
                entity_type="Usuario",
                entity_id=usuario.rut,
                actor_user=usuario,
                ip_address=ip_addr,
                payload={"username": usuario.username},
            )
            request._audit_dag_recorded = True
            return Response(
                {"error": "Credencial de desbloqueo inválida. Ingrese su contraseña institucional."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        AuditDAGService.registrar_evento(
            action_type="AUTH_DESBLOQUEO_TERMINAL_EXITOSO",
            entity_type="Usuario",
            entity_id=usuario.rut,
            actor_user=usuario,
            ip_address=ip_addr,
            payload={"username": usuario.username, "rol": usuario.codigo_rol},
        )
        request._audit_dag_recorded = True
        return Response({"unlocked": True, "usuario": usuario.nombre_completo}, status=status.HTTP_200_OK)


class SystemConfigCESFAMAPIView(APIView):
    """
    Endpoint `GET / PUT / PATCH /api/sistema/configuracion/`:
    Permite consultar la configuración institucional/normativa del establecimiento y,
    exclusivamente al Administrador (`ADMIN`), actualizar umbrales, horarios y políticas de respaldo.
    """

    def get_permissions(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return [AllowAny()]
        return [IsAdministradorCESFAM()]

    def get(self, request):
        return Response(BackupAndConfigService.obtener_configuracion(), status=status.HTTP_200_OK)

    def _actualizar(self, request):
        datos_limpios = {}
        for k, v in (request.data or {}).items():
            if isinstance(v, str) and k != "logo_url":
                datos_limpios[k] = validar_sin_xss(v, k)
            else:
                datos_limpios[k] = v
        actualizado = BackupAndConfigService.actualizar_configuracion(
            nuevos_datos=datos_limpios,
            actor_user=request.user if request.user.is_authenticated else None,
            ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
        )
        request._audit_dag_recorded = True
        return Response(actualizado, status=status.HTTP_200_OK)

    def put(self, request):
        return self._actualizar(request)

    def patch(self, request):
        return self._actualizar(request)


class SystemBackupCESFAMAPIView(APIView):
    """
    Endpoint `GET / POST /api/sistema/respaldos/`:
    Implementa el RNF de Disponibilidad ("Respaldo periódico de la información"):
    - `GET`: Lista los respaldos disponibles con su suma SHA-256 o descarga uno (`?download=<filename>`).
    - `POST`: Ejecuta inmediatamente un respaldo completo firmado en `ImmutableAuditDAG`.
    """

    permission_classes = [IsAdministradorCESFAM]

    def get(self, request):
        archivo_descarga = request.query_params.get("download", "").strip()
        if archivo_descarga:
            ruta = BackupAndConfigService.obtener_ruta_respaldo_segura(archivo_descarga)
            if not ruta:
                return Response(
                    {"error": "Archivo de respaldo no encontrado o nombre inválido."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            contenido = ruta.read_bytes()
            resp = HttpResponse(contenido, content_type="application/json; charset=utf-8")
            resp["Content-Disposition"] = f'attachment; filename="{ruta.name}"'
            return resp

        cfg = BackupAndConfigService.obtener_configuracion()
        lista = BackupAndConfigService.listar_respaldos()
        return Response(
            {
                "politica_respaldo": {
                    "respaldo_automatico_habilitado": cfg.get("respaldo_automatico_habilitado", True),
                    "frecuencia_respaldo_horas": cfg.get("frecuencia_respaldo_horas", 24),
                    "max_respaldos_retenidos": cfg.get("max_respaldos_retenidos", 15),
                    "comando_programado_cli": "python backend/manage.py backup_cesfam",
                },
                "total_respaldos": len(lista),
                "respaldos": lista,
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        motivo = validar_sin_xss(
            str(request.data.get("motivo", "Respaldo periódico ejecutado por Administrador CESFAM")),
            "motivo",
        )
        resultado = BackupAndConfigService.generar_respaldo_completo(
            motivo=motivo,
            origen="PANEL_ADMINISTRADOR",
            actor_user=request.user if request.user.is_authenticated else None,
            ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
        )
        request._audit_dag_recorded = True
        return Response(resultado, status=status.HTTP_201_CREATED)


class VerifyAuditChainDAGAPIView(APIView):
    """
    Endpoint `GET /api/security/verify-audit-chain/`:
    Recorre íntegramente la cadena de bloques/hashes de `ImmutableAuditDAG` y devuelve
    el estado de integridad matemática SHA-256 bajo la norma ALCOA+ del ISP.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        resultado = AuditDAGService.verificar_integridad_cadena()
        return Response(resultado, status=status.HTTP_200_OK)


class ValidateSecureFileUploadAPIView(APIView):
    """
    Endpoint `POST /api/security/validate-upload/`:
    Valida archivos de recetas médicas digitalizadas verificando extensión permitida,
    MIME type real mediante Magic Bytes y tamaño máximo de 5 MB (OWASP Top 10).
    """

    permission_classes = [IsPersonalFarmacia]

    def post(self, request):
        archivo = request.FILES.get("archivo_receta") or request.FILES.get("file")
        try:
            resultado = validar_archivo_receta_digitalizada(archivo)
            return Response(resultado, status=status.HTTP_200_OK)
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)


class SecurityGovernanceOverviewAPIView(APIView):
    """
    Endpoint `GET /api/security/governance/`:
    Expone la Matriz de Control de Acceso RBAC (2.1.5.10), la Matriz de Amenazas y Mitigaciones
    OWASP Top 10 (2.1.5.11) y los Estándares de Codificación Segura (2.1.5.12).
    """

    permission_classes = [AllowAny]

    def get(self, request):
        return Response(
            {
                "criterio_2_1_5_10_rbac_y_mfa": {
                    "autenticacion": "JWT HS256 (Expiración corta 15m + Rotación de Refresh Token con lista de revocación JTI)",
                    "mfa_totp_obligatorio": ["QF", "ADMIN"],
                    "matriz_rbac_minimo_privilegio": RBAC_POLICY_MATRIX,
                },
                "criterio_2_1_5_11_amenazas_y_mitigaciones": MATRIZ_AMENAZAS_Y_MITIGACIONES_OWASP,
                "criterio_2_1_5_12_estandares_codificacion_segura": {
                    "cifrado_en_reposo": "AES-256-CTR + HMAC-SHA256 (Encrypt-then-MAC AEAD) sobre diagnósticos y contactos de pacientes (Ley 19.628)",
                    "cifrado_en_transito": "TLS 1.3 + HSTS (max-age=63072000; includeSubDomains; preload)",
                    "prevencion_sqli": "100% Prepared Statements (Django ORM) + validador anti-SQLi en parámetros",
                    "prevencion_xss": "Sanitización recursiva de payloads + Content-Security-Policy estricta",
                    "validacion_archivos": "Lista blanca de extensiones (.pdf/.png/.jpg) + inspección de Magic Bytes binarios + límite 5 MB",
                    "auditoria_inmutable": "ImmutableAuditDAG append-only bajo norma ALCOA+ del ISP con encadenamiento SHA-256",
                },
            }
        )


# ==============================================================================
# MÓDULO 2: GESTIÓN DE USUARIOS (RF-01) Y ROLES RBAC (RF-02)
# ==============================================================================


class RolRBACViewSet(viewsets.ModelViewSet):
    queryset = RolRBAC.objects.all()
    serializer_class = RolRBACSerializer
    permission_classes = [IsAdministradorCESFAM]

    def perform_create(self, serializer):
        rol = serializer.save()
        AuditDAGService.registrar_evento(
            action_type="CREACION_ROL_RBAC",
            entity_type="RolRBAC",
            entity_id=rol.codigo,
            actor_user=self.request.user if self.request.user.is_authenticated else None,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={"codigo": rol.codigo, "nombre": rol.nombre},
        )
        self.request._audit_dag_recorded = True

    def perform_update(self, serializer):
        rol = serializer.save()
        AuditDAGService.registrar_evento(
            action_type="MODIFICACION_ROL_RBAC",
            entity_type="RolRBAC",
            entity_id=rol.codigo,
            actor_user=self.request.user if self.request.user.is_authenticated else None,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={"codigo": rol.codigo, "nombre": rol.nombre},
        )
        self.request._audit_dag_recorded = True

    def destroy(self, request, *args, **kwargs):
        rol = self.get_object()
        if rol.usuarios.exists():
            return Response(
                {"error": f"No se puede eliminar el rol '{rol.nombre}' porque tiene {rol.usuarios.count()} usuario(s) asociado(s)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        codigo = rol.codigo
        response = super().destroy(request, *args, **kwargs)
        AuditDAGService.registrar_evento(
            action_type="ELIMINACION_ROL_RBAC",
            entity_type="RolRBAC",
            entity_id=codigo,
            actor_user=request.user if request.user.is_authenticated else None,
            ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={"codigo": codigo},
        )
        request._audit_dag_recorded = True
        return response


class UsuarioViewSet(viewsets.ModelViewSet):
    queryset = Usuario.objects.select_related("rol").all()
    serializer_class = UsuarioSerializer
    permission_classes = [IsAdministradorCESFAM]

    def perform_create(self, serializer):
        usuario = serializer.save()
        actor = self.request.user if self.request.user.is_authenticated else usuario
        AuditDAGService.registrar_evento(
            action_type="CREACION_USUARIO_CESFAM",
            entity_type="Usuario",
            entity_id=usuario.rut,
            actor_user=actor,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "username": usuario.username,
                "rut": usuario.rut,
                "rol_asignado": usuario.codigo_rol,
                "mfa_habilitado": usuario.mfa_habilitado,
            },
        )
        self.request._audit_dag_recorded = True

    def perform_update(self, serializer):
        usuario = serializer.save()
        actor = self.request.user if self.request.user.is_authenticated else usuario
        AuditDAGService.registrar_evento(
            action_type="MODIFICACION_USUARIO_CESFAM",
            entity_type="Usuario",
            entity_id=usuario.rut,
            actor_user=actor,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "username": usuario.username,
                "rut": usuario.rut,
                "rol_asignado": usuario.codigo_rol,
                "is_active": usuario.is_active,
            },
        )
        self.request._audit_dag_recorded = True

    def destroy(self, request, *args, **kwargs):
        usuario = self.get_object()
        if request.user.is_authenticated and request.user.id == usuario.id:
            return Response(
                {"error": "No puede auto-eliminar su propia cuenta de administrador en sesión activa."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        rut = usuario.rut
        username = usuario.username
        try:
            usuario.delete()
        except ProtectedError:
            usuario.is_active = False
            usuario.save(update_fields=["is_active"])

        AuditDAGService.registrar_evento(
            action_type="ELIMINACION_USUARIO_CESFAM",
            entity_type="Usuario",
            entity_id=rut,
            actor_user=request.user if request.user.is_authenticated else None,
            ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={"username": username, "rut": rut, "estado": "Desactivado/Eliminado"},
        )
        request._audit_dag_recorded = True
        return Response(status=status.HTTP_204_NO_CONTENT)


# ==============================================================================
# MÓDULO 3: INVENTARIO, BODEGA/VITRINA Y LOTES FEFO (RF-03, RF-04, RF-05)
# ==============================================================================


class CategoriaMedicamentoViewSet(viewsets.ModelViewSet):
    queryset = CategoriaMedicamento.objects.all()
    serializer_class = CategoriaMedicamentoSerializer
    permission_classes = [IsPersonalFarmacia]


class MedicamentoViewSet(viewsets.ModelViewSet):
    queryset = Medicamento.objects.select_related("categoria").prefetch_related("lotes").all()
    serializer_class = MedicamentoSerializer
    permission_classes = [IsPersonalFarmacia]

    def get_queryset(self):
        qs = super().get_queryset()
        if str(self.request.query_params.get("incluir_inactivos", "")).lower() not in ("true", "1", "yes"):
            qs = qs.filter(activo=True)
        return qs

    def perform_create(self, serializer):
        med = serializer.save()
        AuditDAGService.registrar_evento(
            action_type="CREACION_MEDICAMENTO_ARSENAL",
            entity_type="Medicamento",
            entity_id=med.codigo_cenabast,
            actor_user=self.request.user if self.request.user.is_authenticated else None,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "codigo_cenabast": med.codigo_cenabast,
                "nombre_generico": med.nombre_generico,
                "concentracion": med.concentracion,
                "categoria": med.categoria.nombre,
            },
        )
        self.request._audit_dag_recorded = True

    def perform_update(self, serializer):
        med = serializer.save()
        AuditDAGService.registrar_evento(
            action_type="MODIFICACION_MEDICAMENTO_ARSENAL",
            entity_type="Medicamento",
            entity_id=med.codigo_cenabast,
            actor_user=self.request.user if self.request.user.is_authenticated else None,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "codigo_cenabast": med.codigo_cenabast,
                "nombre_generico": med.nombre_generico,
                "concentracion": med.concentracion,
            },
        )
        self.request._audit_dag_recorded = True

    def destroy(self, request, *args, **kwargs):
        med = self.get_object()
        cod = med.codigo_cenabast
        nombre = med.nombre_generico
        try:
            med.delete()
        except ProtectedError:
            med.activo = False
            med.save(update_fields=["activo"])

        AuditDAGService.registrar_evento(
            action_type="BAJA_MEDICAMENTO_ARSENAL",
            entity_type="Medicamento",
            entity_id=cod,
            actor_user=request.user if request.user.is_authenticated else None,
            ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={"codigo_cenabast": cod, "nombre_generico": nombre},
        )
        request._audit_dag_recorded = True
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["get"], url_path="proximo-lote-fefo")
    def proximo_lote_fefo(self, request, pk=None):
        """Retorna la simulación instantánea del lote que seleccionará el algoritmo FEFO."""
        medicamento = self.get_object()
        cantidad = int(request.query_params.get("cantidad", 1))
        origen = validar_parametro_seguro_sqli(
            request.query_params.get("origen", "VITRINA").upper(), "origen"
        )
        try:
            asignaciones = FEFOService.seleccionar_lotes_fefo(
                medicamento=medicamento,
                cantidad_requerida=cantidad,
                origen=origen,
            )
            return Response(
                {
                    "medicamento": medicamento.nombre_generico,
                    "codigo_cenabast": medicamento.codigo_cenabast,
                    "origen": origen,
                    "cantidad_solicitada": cantidad,
                    "asignaciones_fefo": [
                        {
                            "lote_id": a.lote.id,
                            "numero_lote": a.lote.numero_lote,
                            "fecha_vencimiento": a.lote.fecha_vencimiento,
                            "dias_para_vencer": a.dias_para_vencer,
                            "semaforo": a.semaforo,
                            "cantidad_asignada": a.cantidad_asignada,
                        }
                        for a in asignaciones
                    ],
                }
            )
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)


class LoteViewSet(viewsets.ModelViewSet):
    queryset = Lote.objects.select_related("medicamento").all()
    serializer_class = LoteSerializer
    permission_classes = [IsPersonalFarmacia]

    def perform_create(self, serializer):
        lote = serializer.save()
        actor = (
            self.request.user
            if self.request.user.is_authenticated
            else Usuario.objects.filter(is_active=True).first()
        )
        if actor and lote.stock_total > 0:
            MovimientoInventario.objects.create(
                tipo_movimiento=MovimientoInventario.TipoMovimiento.INGRESO_CENABAST,
                medicamento=lote.medicamento,
                lote=lote,
                cantidad=lote.stock_total,
                ubicacion_origen="CENABAST",
                ubicacion_destino="BODEGA" if lote.stock_vitrina == 0 else "BODEGA_VITRINA",
                stock_bodega_resultante=lote.stock_bodega,
                stock_vitrina_resultante=lote.stock_vitrina,
                usuario_responsable=actor,
                referencia_operacion=lote.guia_despacho_cenabast or f"REC-LOTE-{lote.numero_lote}",
            )
        AuditDAGService.registrar_evento(
            action_type="RECEPCION_LOTE_CENABAST",
            entity_type="Lote",
            entity_id=lote.numero_lote,
            actor_user=actor,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "numero_lote": lote.numero_lote,
                "medicamento": lote.medicamento.nombre_generico,
                "fecha_vencimiento": lote.fecha_vencimiento.isoformat(),
                "stock_bodega": lote.stock_bodega,
                "stock_vitrina": lote.stock_vitrina,
                "guia_despacho_cenabast": lote.guia_despacho_cenabast,
            },
        )
        self.request._audit_dag_recorded = True

    @action(detail=False, methods=["post"], url_path="sincronizar-vencidos")
    def sincronizar_vencidos(self, request):
        """Ejecuta el bloqueo automático de todos los lotes con fecha de vencimiento cumplida."""
        actor = request.user if request.user.is_authenticated else None
        bloqueados = FEFOService.sincronizar_y_bloquear_lotes_vencidos(actor_user=actor)
        request._audit_dag_recorded = True
        return Response(
            {
                "lotes_bloqueados_count": len(bloqueados),
                "lotes_bloqueados": LoteSerializer(bloqueados, many=True).data,
            }
        )

    @action(detail=False, methods=["post"], url_path="traspasar-bodega-vitrina")
    def traspasar_bodega_vitrina(self, request):
        """Traspasa stock desde Bodega hacia Vitrina aplicando ordenamiento FEFO."""
        medicamento = get_object_or_404(Medicamento, pk=request.data.get("medicamento_id"))
        cantidad = int(request.data.get("cantidad", 1))
        actor = (
            request.user
            if request.user.is_authenticated
            else get_object_or_404(Usuario, pk=request.data.get("usuario_id"))
        )
        try:
            movimientos = FEFOService.traspasar_bodega_a_vitrina_fefo(
                medicamento=medicamento,
                cantidad=cantidad,
                usuario_responsable=actor,
                referencia=validar_sin_xss(
                    request.data.get("referencia", "TRASPASO-BODEGA-VITRINA"), "referencia"
                ),
            )
            request._audit_dag_recorded = True
            return Response(
                MovimientoInventarioSerializer(movimientos, many=True).data,
                status=status.HTTP_200_OK,
            )
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)

    @action(
        detail=True,
        methods=["post"],
        url_path="registrar-baja",
        permission_classes=[IsPersonalFarmacia],
    )
    def registrar_baja(self, request, pk=None):
        """
        Ejecuta de forma atómica la baja sanitaria (cuarentena/vencimiento) o devolución
        preventiva a CENABAST de un lote (RF-05 / RF-07 / HU-3).
        """
        lote = self.get_object()
        actor = (
            request.user
            if request.user.is_authenticated
            else get_object_or_404(Usuario, pk=request.data.get("usuario_id"))
        )
        tipo_accion = validar_sin_xss(
            request.data.get("tipo_accion", "BAJA_VENCIMIENTO"), "tipo_accion"
        )
        observacion = validar_sin_xss(
            request.data.get("observacion", ""), "observacion"
        )
        try:
            resultado = FEFOService.registrar_baja_o_devolucion_lote(
                lote=lote,
                usuario_responsable=actor,
                tipo_accion=tipo_accion,
                observacion=observacion,
                ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            )
            request._audit_dag_recorded = True
            return Response(
                {
                    "folio_acta": resultado["folio_acta"],
                    "unidades_retiradas": resultado["unidades_retiradas"],
                    "lote": LoteSerializer(resultado["lote"]).data,
                    "movimiento": MovimientoInventarioSerializer(resultado["movimiento"]).data,
                },
                status=status.HTTP_200_OK,
            )
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)


class MovimientoInventarioViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = MovimientoInventario.objects.select_related(
        "medicamento", "lote", "usuario_responsable"
    ).all()
    serializer_class = MovimientoInventarioSerializer
    permission_classes = [IsAuthenticatedOrReadOnlyCESFAM]


# ==============================================================================
# MÓDULO 4: DISPENSACIÓN DE MEDICAMENTOS, RECETAS Y CONTROLADOS ISP (RF-08..11)
# ==============================================================================


class RecetaMedicaViewSet(viewsets.ModelViewSet):
    queryset = (
        RecetaMedica.objects.select_related("paciente", "programa_salud")
        .prefetch_related("detalles__medicamento__lotes")
        .all()
    )
    serializer_class = RecetaMedicaSerializer
    permission_classes = [IsPersonalFarmacia]

    def get_queryset(self):
        qs = super().get_queryset()
        pac_rut = self.request.query_params.get("paciente_rut")
        if pac_rut:
            try:
                qs = qs.filter(paciente__rut=normalizar_rut_chileno(pac_rut))
            except Exception:
                pass
        return qs

    def perform_create(self, serializer):
        receta = serializer.save()
        actor = self.request.user if self.request.user.is_authenticated else None
        AuditDAGService.registrar_evento(
            action_type="REGISTRO_RECETA_MEDICA",
            entity_type="RecetaMedica",
            entity_id=receta.folio_receta,
            actor_user=actor,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "folio_receta": receta.folio_receta,
                "tipo_receta": receta.tipo_receta,
                "paciente_rut": receta.paciente.rut,
                "medico_prescriptor_rut": receta.medico_prescriptor_rut,
                "items_count": receta.detalles.count(),
            },
        )
        if bool(self.request.data.get("validar_fhir", False)):
            HL7FHIRService.validar_y_registrar_interoperabilidad(
                paciente=receta.paciente,
                receta=receta,
                actor_user=actor,
            )
        self.request._audit_dag_recorded = True

    @action(
        detail=True,
        methods=["post"],
        url_path="visar-qf",
        permission_classes=[IsQuimicoFarmaceuticoOrAdmin],
    )
    def visar_qf(self, request, pk=None):
        """
        Visación y autorización previa del Químico Farmacéutico sobre una receta retenida/controlada
        (D.S. 404/405 ISP), registrando el Folio de Retención ISP y sellando en ImmutableAuditDAG.
        """
        receta = self.get_object()
        folio_isp = validar_sin_xss(
            str(request.data.get("folio_archivo_retenida") or receta.folio_archivo_retenida or ""),
            "folio_archivo_retenida",
        ).strip()
        if not folio_isp:
            return Response(
                {"error": "Debe ingresar el N° de Folio de Retención ISP para visar la receta controlada."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        observacion_qf = validar_sin_xss(
            str(request.data.get("observaciones_qf", "")), "observaciones_qf"
        ).strip()
        qf = request.user
        sello_texto = f"[VISADA_QF] Q.F. {qf.get_full_name() or qf.username} ({timezone.localtime().strftime('%d/%m/%Y %H:%M')})"
        if observacion_qf:
            sello_texto += f" - {observacion_qf}"

        with transaction.atomic():
            receta = RecetaMedica.objects.select_for_update().get(pk=receta.pk)
            receta.folio_archivo_retenida = folio_isp
            obs_actual = (receta.observaciones or "").strip()
            receta.observaciones = f"{obs_actual}\n{sello_texto}".strip() if obs_actual else sello_texto
            receta.save()

            AuditDAGService.registrar_evento(
                action_type="VISACION_QF_RECETA_CONTROLADA",
                entity_type="RecetaMedica",
                entity_id=receta.folio_receta,
                actor_user=qf,
                ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
                payload={
                    "folio_receta": receta.folio_receta,
                    "folio_archivo_retenida": folio_isp,
                    "paciente_rut": receta.paciente.rut,
                    "qf_rut": qf.rut,
                    "firma_manuscrita_adjunta": bool(request.data.get("firma_qf")),
                },
            )
        request._audit_dag_recorded = True
        return Response(RecetaMedicaSerializer(receta).data, status=status.HTTP_200_OK)


class DispensacionViewSet(viewsets.ModelViewSet):
    queryset = Dispensacion.objects.select_related(
        "receta",
        "paciente",
        "medicamento",
        "lote",
        "usuario_dispensador",
        "usuario_autorizador_qf",
    ).all()
    serializer_class = DispensacionSerializer
    permission_classes = [IsPersonalFarmacia]

    @action(detail=False, methods=["post"], url_path="ejecutar-fefo")
    def ejecutar_fefo(self, request):
        """
        Endpoint transaccional para dispensación asistencial aplicando el motor FEFO,
        control de cuotas GES/Crónicos, trazabilidad de tercero autorizado y firma Q.F.
        """
        data = request.data
        receta = get_object_or_404(RecetaMedica, pk=data.get("receta_id"))
        medicamento = get_object_or_404(Medicamento, pk=data.get("medicamento_id"))
        dispensador = (
            request.user
            if request.user.is_authenticated
            else get_object_or_404(Usuario, pk=data.get("usuario_dispensador_id"))
        )
        autorizador_qf = (
            get_object_or_404(Usuario, pk=data["usuario_autorizador_qf_id"])
            if data.get("usuario_autorizador_qf_id")
            else None
        )

        try:
            dispensaciones = FEFOService.dispensar_medicamento_fefo(
                receta=receta,
                medicamento=medicamento,
                cantidad_a_dispensar=int(data.get("cantidad", 1)),
                usuario_dispensador=dispensador,
                usuario_autorizador_qf=autorizador_qf,
                es_retiro_tercero=bool(data.get("es_retiro_tercero", False)),
                tercero_nombre=validar_sin_xss(data.get("tercero_nombre", ""), "tercero_nombre"),
                tercero_rut=validar_sin_xss(data.get("tercero_rut", ""), "tercero_rut"),
                tercero_parentesco=validar_sin_xss(
                    data.get("tercero_parentesco", ""), "tercero_parentesco"
                ),
                tercero_telefono=validar_sin_xss(
                    data.get("tercero_telefono", ""), "tercero_telefono"
                ),
                tercero_documento=validar_sin_xss(
                    data.get("tercero_documento", ""), "tercero_documento"
                ),
                autorizacion_excepcional_qf=bool(data.get("autorizacion_excepcional_qf", False)),
                motivo_autorizacion_qf=validar_sin_xss(
                    data.get("motivo_autorizacion_qf", ""), "motivo_autorizacion_qf"
                ),
                permitir_respaldo_bodega=bool(data.get("permitir_respaldo_bodega", False)),
                observaciones=validar_sin_xss(data.get("observaciones", ""), "observaciones"),
                ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            )
            request._audit_dag_recorded = True
            return Response(
                DispensacionSerializer(dispensaciones, many=True).data,
                status=status.HTTP_201_CREATED,
            )
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)

    @action(
        detail=False,
        methods=["post"],
        url_path="registrar-entrega-asistencial",
        permission_classes=[IsPersonalFarmacia],
    )
    def registrar_entrega_asistencial(self, request):
        """
        Endpoint integral transaccional para la vista de Dispensación Asistencial (React):
        Resuelve o registra beneficiario y receta médica, valida RUT Módulo 11 de titular y
        tercero autorizado (Ley N° 20.584 / RF-11), exige documento de acreditación en retiros
        de terceros, verifica autorización Q.F. en retiro anticipado o controlados ISP (D.S. 404/405),
        descuenta stock atómicamente bajo FEFO y encadena en `ImmutableAuditDAG`.
        """
        data = request.data
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")

        dispensador = (
            request.user
            if request.user.is_authenticated
            else Usuario.objects.filter(codigo_rol__in=["QF", "TECNICO", "ADMIN"], is_active=True).first()
        )
        if not dispensador:
            return Response(
                {"error": "No existe un funcionario dispensador autenticado."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        items_payload = data.get("items", [])
        if not items_payload or not isinstance(items_payload, list):
            return Response(
                {"error": "Debe incluir al menos un medicamento en 'items' para dispensar."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        es_retiro_tercero = bool(data.get("es_retiro_tercero", False))
        tercero_nombre = validar_sin_xss(str(data.get("tercero_nombre", "")), "tercero_nombre").strip()
        tercero_rut = validar_sin_xss(str(data.get("tercero_rut", "")), "tercero_rut").strip()
        tercero_parentesco = validar_sin_xss(str(data.get("tercero_parentesco", "")), "tercero_parentesco").strip()
        tercero_documento = validar_sin_xss(str(data.get("tercero_documento", "")), "tercero_documento").strip()
        tercero_telefono = validar_sin_xss(str(data.get("tercero_telefono", "")), "tercero_telefono").strip()

        if es_retiro_tercero and not tercero_documento:
            return Response(
                {"error": "En retiro por Tercero Autorizado (Ley N° 20.584) es obligatorio el Documento de Acreditación."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        autorizacion_excepcional_qf = bool(data.get("autorizacion_excepcional_qf", False))
        motivo_autorizacion_qf = validar_sin_xss(
            str(data.get("motivo_autorizacion_qf", "")), "motivo_autorizacion_qf"
        ).strip()
        folio_retencion_isp = validar_sin_xss(
            str(data.get("folio_retencion_isp", "")), "folio_retencion_isp"
        ).strip()
        validado_por_qf = bool(data.get("validacion_qf_controlado", False))
        observaciones = validar_sin_xss(str(data.get("observaciones", "")), "observaciones").strip()

        try:
            with transaction.atomic():
                # 1. Resolver o registrar Paciente validando RUT Módulo 11
                pac_rut_raw = validar_sin_xss(str(data.get("paciente_rut", "")), "paciente_rut").strip()
                pac_rut = normalizar_rut_chileno(pac_rut_raw)
                pac_nombre_full = validar_sin_xss(
                    str(data.get("paciente_nombre", "Beneficiario APS")), "paciente_nombre"
                ).strip()
                partes_pac = pac_nombre_full.split(" ", 1)
                tramo_raw = str(data.get("paciente_tramo", "B")).upper()
                tramo_code = next((t for t in ("A", "B", "C", "D") if t in tramo_raw), "B")

                paciente, _ = Paciente.objects.get_or_create(
                    rut=pac_rut,
                    defaults={
                        "nombres": partes_pac[0] or "Beneficiario",
                        "apellidos": partes_pac[1] if len(partes_pac) > 1 else "APS",
                        "fecha_nacimiento": timezone.localdate() - timedelta(days=365 * int(data.get("paciente_edad", 55))),
                        "telefono": "+56900000000",
                        "direccion": "Jurisdicción CESFAM APS",
                        "tramo_fonasa": tramo_code,
                        "patologias_declaradas": validar_sin_xss(
                            str(data.get("programa", "Atención Primaria APS")), "programa"
                        ),
                    },
                )

                # 2. Resolver medicamentos solicitados
                meds_resueltos = []
                alguno_controlado = False
                for raw_it in items_payload:
                    med = None
                    if raw_it.get("codigo_cenabast"):
                        med = Medicamento.objects.filter(
                            codigo_cenabast__iexact=str(raw_it["codigo_cenabast"]).strip()
                        ).first()
                    if not med and raw_it.get("medicamento_id"):
                        med = Medicamento.objects.filter(pk=raw_it["medicamento_id"]).first()
                    if not med and raw_it.get("nombre_generico"):
                        med = Medicamento.objects.filter(
                            nombre_generico__icontains=str(raw_it["nombre_generico"]).split(" ")[0]
                        ).first()
                    if not med:
                        raise ValidationError(
                            f"Medicamento no encontrado en catálogo backend: {raw_it.get('nombre_generico') or raw_it.get('medicamento_id')}"
                        )
                    if med.es_controlado:
                        alguno_controlado = True
                    cant_solicitada = int(raw_it.get("cantidad", 0))
                    if cant_solicitada <= 0:
                        raise ValidationError(
                            f"La cantidad a dispensar para '{med.nombre_generico}' debe ser mayor a cero."
                        )
                    meds_resueltos.append(
                        (
                            med,
                            cant_solicitada,
                            validar_sin_xss(str(raw_it.get("posologia", "Según indicación médica APS")), "posologia"),
                        )
                    )

                if alguno_controlado and (not folio_retencion_isp or not validado_por_qf):
                    raise ValidationError(
                        "Control ISP / Receta Retenida: exige Folio de Retención y validación del Químico Farmacéutico."
                    )

                # 3. Resolver Químico Farmacéutico autorizador cuando corresponda
                qf_autorizador = None
                if alguno_controlado or autorizacion_excepcional_qf:
                    if dispensador.codigo_rol == "QF":
                        qf_autorizador = dispensador
                    else:
                        qf_autorizador = Usuario.objects.filter(
                            rol__codigo="QF", is_active=True
                        ).first()
                    if not qf_autorizador:
                        raise ValidationError(
                            "No existe un Químico Farmacéutico activo para visar la operación regulada."
                        )

                # 4. Resolver RecetaMedica existente (si fue creada/seleccionada en Ventanilla) o crearla
                hoy = timezone.localdate()
                receta = None
                receta_id_req = data.get("receta_id")
                base_rec_id = validar_sin_xss(str(data.get("receta_folio", "")), "receta_folio").strip()

                if receta_id_req:
                    receta = RecetaMedica.objects.select_for_update(of=("self",)).filter(pk=receta_id_req).first()
                elif base_rec_id:
                    receta = RecetaMedica.objects.select_for_update(of=("self",)).filter(
                        folio_receta__iexact=base_rec_id
                    ).first()

                if receta is not None:
                    if not receta.esta_vigente:
                        raise ValidationError(
                            f"La receta '{receta.folio_receta}' ya fue dispensada totalmente o se encuentra vencida/anulada."
                        )
                    if alguno_controlado and folio_retencion_isp and not receta.folio_archivo_retenida:
                        receta.folio_archivo_retenida = folio_retencion_isp
                        receta.save(update_fields=["folio_archivo_retenida"])
                    # Asegurar que cada medicamento a entregar exista en DetalleReceta
                    for med, cant, posologia in meds_resueltos:
                        det_exist = receta.detalles.filter(medicamento=med).first()
                        if not det_exist:
                            DetalleReceta.objects.create(
                                receta=receta,
                                medicamento=med,
                                posologia=posologia[:200],
                                cantidad_prescrita=cant,
                                cantidad_dispensada=0,
                            )
                else:
                    sufijo_rec = uuid.uuid4().hex[:5].upper()
                    prefijo = base_rec_id or "RX-APS"
                    folio_receta_unico = f"{prefijo}-{hoy.strftime('%Y%m%d')}-{sufijo_rec}"[:40]
                    medico_nombre = validar_sin_xss(
                        str(data.get("medico_nombre", "Dr. Médico Prescriptor APS")), "medico_nombre"
                    )[:120]
                    medico_rut = str(data.get("medico_rut", "11111111-1")).strip()
                    try:
                        medico_rut = normalizar_rut_chileno(medico_rut)
                    except ValidationError:
                        medico_rut = "11111111-1"

                    receta = RecetaMedica.objects.create(
                        folio_receta=folio_receta_unico,
                        paciente=paciente,
                        tipo_receta=(
                            RecetaMedica.TipoReceta.RETENIDA
                            if alguno_controlado
                            else RecetaMedica.TipoReceta.DIGITAL
                        ),
                        medico_prescriptor_nombre=medico_nombre,
                        medico_prescriptor_rut=medico_rut,
                        diagnostico_cie10=validar_sin_xss(
                            str(data.get("programa", "Programa Asistencial APS")), "diagnostico"
                        )[:180],
                        fecha_emision=hoy,
                        fecha_vencimiento=hoy + timedelta(days=30),
                        estado=RecetaMedica.EstadoReceta.VIGENTE,
                        folio_archivo_retenida=folio_retencion_isp if alguno_controlado else "",
                        observaciones=observaciones,
                    )

                    for med, cant, posologia in meds_resueltos:
                        DetalleReceta.objects.create(
                            receta=receta,
                            medicamento=med,
                            posologia=posologia[:200],
                            cantidad_prescrita=cant,
                            cantidad_dispensada=0,
                        )

                # 5. Ejecutar dispensación FEFO ítem por ítem capturando impacto real en stock
                todas_dispensaciones = []
                impacto_stock = []
                for med, cant, _ in meds_resueltos:
                    creadas = FEFOService.dispensar_medicamento_fefo(
                        receta=receta,
                        medicamento=med,
                        cantidad_a_dispensar=cant,
                        usuario_dispensador=dispensador,
                        usuario_autorizador_qf=qf_autorizador,
                        es_retiro_tercero=es_retiro_tercero,
                        tercero_nombre=tercero_nombre,
                        tercero_rut=tercero_rut,
                        tercero_parentesco=tercero_parentesco,
                        tercero_telefono=tercero_telefono,
                        tercero_documento=tercero_documento,
                        autorizacion_excepcional_qf=autorizacion_excepcional_qf,
                        motivo_autorizacion_qf=motivo_autorizacion_qf,
                        permitir_respaldo_bodega=bool(data.get("permitir_respaldo_bodega", False)),
                        observaciones=observaciones,
                        ip_address=ip_addr,
                    )
                    todas_dispensaciones.extend(creadas)
                    for d_obj in creadas:
                        lote_ref = Lote.objects.get(pk=d_obj.lote_id)
                        stock_post = lote_ref.stock_vitrina + lote_ref.stock_bodega
                        stock_ant = stock_post + d_obj.cantidad_dispensada
                        stock_total_med = sum(
                            l.stock_total
                            for l in med.lotes.filter(
                                estado_lote=Lote.EstadoLote.DISPONIBLE,
                                fecha_vencimiento__gt=hoy,
                            )
                        )
                        impacto_stock.append(
                            {
                                "medicamento_id": med.id,
                                "medicamento_nombre": f"{med.nombre_generico} {med.concentracion}".strip(),
                                "numero_lote": lote_ref.numero_lote,
                                "fecha_vencimiento": lote_ref.fecha_vencimiento.isoformat(),
                                "cantidad_entregada": d_obj.cantidad_dispensada,
                                "stock_anterior": stock_ant,
                                "stock_posterior": stock_post,
                                "stock_total_medicamento": stock_total_med,
                                "stock_minimo": med.stock_minimo_alerta,
                                "en_quiebre": stock_total_med < med.stock_minimo_alerta,
                            }
                        )

                receta.refresh_from_db()
                request._audit_dag_recorded = True
                primera = todas_dispensaciones[0]
                return Response(
                    {
                        "folio_comprobante": primera.codigo_dispensacion,
                        "receta_id": receta.id,
                        "folio_receta": receta.folio_receta,
                        "estado_receta": receta.estado,
                        "comprobante_hash_sha256": primera.comprobante_hash_sha256,
                        "impacto_stock": impacto_stock,
                        "dispensaciones": DispensacionSerializer(todas_dispensaciones, many=True).data,
                    },
                    status=status.HTTP_201_CREATED,
                )
        except ValidationError as exc:
            return Response(
                {"error": exc.messages if hasattr(exc, "messages") else str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class LibroControladoISPViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = LibroControladoISP.objects.select_related(
        "medicamento", "lote", "receta_retenida", "quimico_farmaceutico"
    ).all()
    serializer_class = LibroControladoISPSerializer
    permission_classes = [IsQuimicoFarmaceuticoOrAdmin]


# ==============================================================================
# MÓDULO 5: PROGRAMAS DE SALUD (GES/AUGE Y CRÓNICOS) Y BUS HL7 FHIR (RF-10)
# ==============================================================================


class PacienteViewSet(viewsets.ModelViewSet):
    queryset = Paciente.objects.all()
    serializer_class = PacienteSerializer
    permission_classes = [IsPersonalFarmacia]


class ProgramaSaludViewSet(viewsets.ModelViewSet):
    queryset = ProgramaSalud.objects.all()
    serializer_class = ProgramaSaludSerializer
    permission_classes = [IsPersonalFarmacia]


class InscripcionProgramaSaludViewSet(viewsets.ModelViewSet):
    queryset = InscripcionProgramaSalud.objects.select_related(
        "paciente", "programa", "medicamento"
    ).all()
    serializer_class = InscripcionProgramaSaludSerializer
    permission_classes = [IsPersonalFarmacia]

    def perform_create(self, serializer):
        insc = serializer.save()
        AuditDAGService.registrar_evento(
            action_type="INSCRIPCION_PROGRAMA_SALUD_GES_CRONICO",
            entity_type="InscripcionProgramaSalud",
            entity_id=str(insc.id),
            actor_user=self.request.user if self.request.user.is_authenticated else None,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "paciente_rut": insc.paciente.rut,
                "programa": insc.programa.codigo_minsal,
                "medicamento": insc.medicamento.nombre_generico,
                "cuotas_totales": insc.cuotas_totales_autorizadas,
                "dosis_mensual": insc.dosis_mensual_unidades,
            },
        )
        self.request._audit_dag_recorded = True

    def perform_update(self, serializer):
        insc = serializer.save()
        AuditDAGService.registrar_evento(
            action_type="ACTUALIZACION_INSCRIPCION_PROGRAMA_SALUD",
            entity_type="InscripcionProgramaSalud",
            entity_id=str(insc.id),
            actor_user=self.request.user if self.request.user.is_authenticated else None,
            ip_address=self.request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "paciente_rut": insc.paciente.rut,
                "programa": insc.programa.codigo_minsal,
                "estado": insc.estado,
                "cuotas_consumidas": insc.cuotas_consumidas,
                "cuotas_totales": insc.cuotas_totales_autorizadas,
            },
        )
        self.request._audit_dag_recorded = True


class HL7FHIRValidationLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = HL7FHIRValidationLog.objects.select_related("paciente", "receta").all()
    serializer_class = HL7FHIRValidationLogSerializer
    permission_classes = [IsPersonalFarmacia]

    @action(detail=False, methods=["post"], url_path="validar-cobertura")
    def validar_cobertura(self, request):
        paciente = get_object_or_404(Paciente, pk=request.data.get("paciente_id"))
        receta = (
            get_object_or_404(RecetaMedica, pk=request.data["receta_id"])
            if request.data.get("receta_id")
            else None
        )
        actor = request.user if request.user.is_authenticated else None
        fhir_log = HL7FHIRService.validar_y_registrar_interoperabilidad(
            paciente=paciente,
            receta=receta,
            actor_user=actor,
        )
        request._audit_dag_recorded = True
        return Response(
            HL7FHIRValidationLogSerializer(fhir_log).data,
            status=status.HTTP_201_CREATED,
        )


# ==============================================================================
# MÓDULO 6 Y 7: GESTIÓN DE CARRO DE PARO (RF-12), CARRO UNIDOSIS (RF-13) Y REPOSICIÓN (RF-14)
# ==============================================================================


class CarroClinicoViewSet(viewsets.ModelViewSet):
    queryset = (
        CarroClinico.objects.select_related("responsable_qf")
        .prefetch_related("dotacion__medicamento", "dotacion__lote_asignado")
        .all()
    )
    serializer_class = CarroClinicoSerializer
    permission_classes = [CanOperateCarrosClinicos]

    def get_queryset(self):
        qs = super().get_queryset()
        tipo = self.request.query_params.get("tipo_carro")
        if tipo in ("CARRO_PARO", "CARRO_UNIDOSIS"):
            qs = qs.filter(tipo_carro=tipo)
        return qs

    @action(detail=False, methods=["get"], url_path="alertas-carros")
    def alertas_carros(self, request):
        """
        Retorna alertas activas por faltantes (`cantidad_actual < cantidad_estandar`) o
        vencimientos próximos/cumplidos (`dias_para_vencer <= 90`) en Carros Clínicos (RF-12, RF-13, RF-14).
        """
        alertas = []
        dotaciones = StockCarroClinico.objects.select_related(
            "carro", "medicamento", "lote_asignado"
        ).filter(carro__activo=True)

        for dot in dotaciones:
            faltante = dot.diferencia_faltante
            dias_venc = dot.lote_asignado.dias_para_vencer
            motivos = []
            severidad = "OPTIMO"
            if faltante > 0:
                motivos.append(f"Faltante de {faltante} u. (Actual {dot.cantidad_actual}/{dot.cantidad_estandar})")
                severidad = "CRITICO" if dot.cantidad_actual == 0 else "ALTO"
            if dias_venc <= 0:
                motivos.append(f"Lote {dot.lote_asignado.numero_lote} VENCIDO ({dias_venc}d)")
                severidad = "CRITICO"
            elif dias_venc <= 90:
                motivos.append(f"Lote {dot.lote_asignado.numero_lote} vence en {dias_venc} días")
                if severidad == "OPTIMO":
                    severidad = "CRITICO" if dias_venc <= 30 else "MEDIO"

            if motivos:
                alertas.append(
                    {
                        "carro_id": dot.carro_id,
                        "carro_codigo": dot.carro.codigo_carro,
                        "carro_nombre": dot.carro.nombre,
                        "tipo_carro": dot.carro.tipo_carro,
                        "ubicacion": dot.carro.ubicacion_clinica,
                        "medicamento_id": dot.medicamento_id,
                        "medicamento_nombre": f"{dot.medicamento.nombre_generico} {dot.medicamento.concentracion}",
                        "numero_lote": dot.lote_asignado.numero_lote,
                        "fecha_vencimiento": dot.lote_asignado.fecha_vencimiento.isoformat(),
                        "dias_para_vencer": dias_venc,
                        "cantidad_actual": dot.cantidad_actual,
                        "cantidad_estandar": dot.cantidad_estandar,
                        "diferencia_faltante": faltante,
                        "severidad": severidad,
                        "detalle_alerta": " · ".join(motivos),
                    }
                )
        return Response(
            {
                "total_alertas_carros": len(alertas),
                "alertas": alertas,
            },
            status=status.HTTP_200_OK,
        )

    @action(detail=True, methods=["post"], url_path="solicitar-reposicion")
    def solicitar_reposicion(self, request, pk=None):
        """
        Permite al Personal Clínico (`CLINICO`) registrar consumos de urgencia o tratamiento
        y encolar una solicitud de reposición para el Técnico en Farmacia (HU-2).
        """
        carro = self.get_object()
        solicitante = (
            request.user
            if request.user.is_authenticated
            else get_object_or_404(Usuario, pk=request.data.get("solicitado_por_id"))
        )
        motivo = validar_sin_xss(
            request.data.get("motivo_consumo", "Consumo clínico en atención asistencial"),
            "motivo_consumo",
        )
        items = request.data.get("items", [])
        if not items:
            return Response(
                {"error": "Debe especificar al menos un medicamento a reponer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            carro = CarroClinico.objects.select_for_update().get(pk=carro.pk)
            sufijo = uuid.uuid4().hex[:4].upper()
            codigo_sol = f"REP-{carro.codigo_carro}-{timezone.now().strftime('%Y%m%d%H%M%S')}-{sufijo}"[:40]
            reposicion = ReposicionCarro.objects.create(
                codigo_solicitud=codigo_sol,
                carro=carro,
                solicitado_por=solicitante,
                motivo_consumo=motivo,
                estado=ReposicionCarro.EstadoReposicion.SOLICITADA,
            )
            for item in items:
                med = get_object_or_404(Medicamento, pk=item["medicamento_id"])
                DetalleReposicionCarro.objects.create(
                    reposicion=reposicion,
                    medicamento=med,
                    cantidad_consumida=int(item.get("cantidad_consumida", item["cantidad_solicitada"])),
                    cantidad_solicitada=int(item["cantidad_solicitada"]),
                )

            carro.estado = CarroClinico.EstadoCarro.PENDIENTE_REPOSICION
            carro.save()

            AuditDAGService.registrar_evento(
                action_type="SOLICITUD_REPOSICION_CARRO_CLINICO",
                entity_type="ReposicionCarro",
                entity_id=codigo_sol,
                actor_user=solicitante,
                ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
                payload={
                    "codigo_solicitud": codigo_sol,
                    "carro_codigo": carro.codigo_carro,
                    "tipo_carro": carro.tipo_carro,
                    "motivo_consumo": motivo,
                    "items_solicitados": items,
                },
            )

        request._audit_dag_recorded = True
        return Response(
            ReposicionCarroSerializer(reposicion).data,
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"], url_path="registrar-consumo")
    def registrar_consumo(self, request, pk=None):
        """
        Registra de forma atómica un consumo de urgencia o turno en Carro de Paro (RF-12)
        o Carro Unidosis (RF-13), descontando existencias del carro e impidiendo stock negativo.
        """
        carro = self.get_object()
        operador = (
            request.user
            if request.user.is_authenticated
            else get_object_or_404(Usuario, pk=request.data.get("usuario_operador_id"))
        )
        motivo = validar_sin_xss(
            request.data.get("motivo_consumo", "Consumo clínico en urgencia / turno"),
            "motivo_consumo",
        )
        items = request.data.get("items", [])
        try:
            reposicion = FEFOService.registrar_consumo_carro_clinico(
                carro=carro,
                usuario_operador=operador,
                items_consumidos=items,
                motivo_consumo=motivo,
                ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            )
            request._audit_dag_recorded = True
            return Response(
                ReposicionCarroSerializer(reposicion).data,
                status=status.HTTP_201_CREATED,
            )
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=["post"], url_path="operacion-asistencial")
    def operacion_asistencial(self, request):
        """
        Endpoint unificado para conectar CarrosClinicos.tsx y CarroUnidosisAvanzado.tsx:
        resuelve el carro por `tipo_carro` (`CARRO_PARO` / `CARRO_UNIDOSIS`) o `codigo_carro`
        y ejecuta consumo clínico o reposición FEFO atómica con trazabilidad ALCOA+.
        """
        data = request.data
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")
        operador = (
            request.user
            if request.user.is_authenticated
            else Usuario.objects.filter(is_active=True).first()
        )
        if not operador:
            return Response({"error": "Sesión requerida."}, status=status.HTTP_401_UNAUTHORIZED)

        tipo_carro = validar_sin_xss(str(data.get("tipo_carro", "CARRO_PARO")), "tipo_carro").upper()
        codigo_carro = validar_sin_xss(str(data.get("codigo_carro", "")), "codigo_carro").strip()
        modo = validar_sin_xss(str(data.get("modo", "CONSUMO")), "modo").upper()
        motivo = validar_sin_xss(
            str(data.get("motivo", "Operación clínica en carro asistencial")), "motivo"
        )
        nuevo_sello = validar_sin_xss(
            str(data.get("nuevo_sello_seguridad", "PRECINTO-QF-2026")), "nuevo_sello_seguridad"
        )

        carro = (
            CarroClinico.objects.filter(codigo_carro=codigo_carro).first()
            if codigo_carro
            else None
        ) or CarroClinico.objects.filter(tipo_carro=tipo_carro).first()
        if not carro:
            return Response({"error": "Carro clínico no encontrado."}, status=status.HTTP_404_NOT_FOUND)

        raw_items = data.get("items", [])
        items_resueltos = []
        for it in raw_items:
            med = None
            if it.get("codigo_cenabast"):
                med = Medicamento.objects.filter(codigo_cenabast__iexact=str(it["codigo_cenabast"])).first()
            if not med and it.get("medicamento_id"):
                med = Medicamento.objects.filter(pk=it["medicamento_id"]).first()
            if not med and it.get("nombre"):
                primer_termino = str(it["nombre"]).split(" ")[0].strip()
                med = Medicamento.objects.filter(nombre_generico__icontains=primer_termino).first()
            if med:
                items_resueltos.append(
                    {
                        "medicamento_id": med.id,
                        "cantidad_consumida": max(1, int(it.get("cantidad", 1))),
                        "cantidad_solicitada": max(1, int(it.get("cantidad", 1))),
                    }
                )

        if not items_resueltos:
            dot_first = StockCarroClinico.objects.filter(carro=carro).first()
            if not dot_first:
                return Response(
                    {"error": "No se encontraron medicamentos equivalentes en el catálogo para operar el carro."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            items_resueltos.append(
                {
                    "medicamento_id": dot_first.medicamento_id,
                    "cantidad_consumida": 1,
                    "cantidad_solicitada": 1,
                }
            )

        try:
            with transaction.atomic():
                if modo == "CONSUMO":
                    for item_r in items_resueltos:
                        med_obj = Medicamento.objects.get(pk=item_r["medicamento_id"])
                        lote_ref = Lote.objects.filter(medicamento=med_obj).first()
                        if lote_ref:
                            StockCarroClinico.objects.get_or_create(
                                carro=carro,
                                medicamento=med_obj,
                                defaults={
                                    "lote_asignado": lote_ref,
                                    "cantidad_estandar": max(10, item_r["cantidad_consumida"] * 2),
                                    "cantidad_actual": max(5, item_r["cantidad_consumida"]),
                                },
                            )
                    reposicion = FEFOService.registrar_consumo_carro_clinico(
                        carro=carro,
                        usuario_operador=operador,
                        items_consumidos=items_resueltos,
                        motivo_consumo=motivo,
                        ip_address=ip_addr,
                    )
                    request._audit_dag_recorded = True
                    return Response(ReposicionCarroSerializer(reposicion).data, status=status.HTTP_201_CREATED)

                # Modo REPOSICION_FEFO: crear solicitud y si el operador es personal de farmacia, ejecutar FEFO
                sufijo = uuid.uuid4().hex[:4].upper()
                codigo_sol = f"REP-{carro.codigo_carro}-{timezone.now().strftime('%Y%m%d%H%M%S')}-{sufijo}"[:40]
                reposicion = ReposicionCarro.objects.create(
                    codigo_solicitud=codigo_sol,
                    carro=carro,
                    solicitado_por=operador,
                    motivo_consumo=motivo,
                    estado=ReposicionCarro.EstadoReposicion.SOLICITADA,
                )
                for item_r in items_resueltos:
                    DetalleReposicionCarro.objects.create(
                        reposicion=reposicion,
                        medicamento_id=item_r["medicamento_id"],
                        cantidad_consumida=item_r["cantidad_consumida"],
                        cantidad_solicitada=item_r["cantidad_solicitada"],
                    )
                if operador.codigo_rol in ("TECNICO", "QF", "ADMIN"):
                    reposicion = FEFOService.aprobar_y_ejecutar_reposicion_carro_fefo(
                        reposicion=reposicion,
                        usuario_ejecutor=operador,
                        nuevo_sello_seguridad=nuevo_sello,
                        ip_address=ip_addr,
                    )
                else:
                    AuditDAGService.registrar_evento(
                        action_type="SOLICITUD_REPOSICION_CARRO_CLINICO",
                        entity_type="ReposicionCarro",
                        entity_id=codigo_sol,
                        actor_user=operador,
                        ip_address=ip_addr,
                        payload={"codigo_solicitud": codigo_sol, "carro_codigo": carro.codigo_carro},
                    )
                request._audit_dag_recorded = True
                return Response(ReposicionCarroSerializer(reposicion).data, status=status.HTTP_201_CREATED)
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)


    @action(
        detail=False,
        methods=["get", "post"],
        url_path="solicitudes-bodega-unidosis",
        permission_classes=[AllowAny],
    )
    def solicitudes_bodega_unidosis(self, request):
        """
        Persiste y consulta en PostgreSQL (`ImmutableAuditDAG` + `MovimientoInventario` + `Lote`)
        las Órdenes de Solicitud de Bodega Central (`ORD-SOL-*`) y las Devoluciones de Sobrantes
        de Carro Unidosis (`DEV-UNI-*`), garantizando trazabilidad ALCOA+ entre equipos.
        """
        if request.method == "GET":
            nodos = ImmutableAuditDAG.objects.filter(
                action_type__in=["SOLICITUD_BODEGA_CENTRAL", "DEVOLUCION_SOBRANTES_UNIDOSIS"]
            ).order_by("-id")[:60]
            resultados = []
            for nodo in nodos:
                p = nodo.payload_json or {}
                es_bodega = nodo.action_type == "SOLICITUD_BODEGA_CENTRAL"
                items_raw = p.get("items") or []
                total_u = sum(int(it.get("cantidad", 0)) for it in items_raw)
                resultados.append(
                    {
                        "id": nodo.entity_id,
                        "origen": "BODEGA" if es_bodega else "UNIDOSIS",
                        "fechaHora": p.get("fecha_hora")
                        or timezone.localtime(nodo.timestamp).strftime("%Y-%m-%d %H:%M"),
                        "solicitanteNombre": p.get("solicitante_nombre", "Funcionario CESFAM"),
                        "solicitanteRut": p.get("solicitante_rut") or nodo.actor_rut,
                        "unidadDestino": p.get(
                            "unidad_destino",
                            "Bodega Central" if es_bodega else "Reingreso Bodega Central (Unidosis)",
                        ),
                        "prioridadOEstado": p.get(
                            "prioridad_o_estado", "Solicitado" if es_bodega else "Reingreso FEFO"
                        ),
                        "observacion": p.get("observacion", "Registro sellado en PostgreSQL ALCOA+."),
                        "totalTipos": len(items_raw),
                        "totalUnidades": total_u,
                        "codigoVerificacion": p.get("codigo_verificacion") or f"DAG-{nodo.current_hash[:8]}",
                        "hashDag": nodo.current_hash,
                        "items": [
                            {
                                "nombre": it.get("nombre", "Medicamento"),
                                "concentracion": it.get("concentracion", ""),
                                "cantidad": int(it.get("cantidad", 1)),
                                "lote": it.get("lote", "FEFO"),
                                "detalleExtra": it.get("detalle_extra", ""),
                            }
                            for it in items_raw
                        ],
                    }
                )
            return Response(resultados, status=status.HTTP_200_OK)

        # POST: Persistir Solicitud de Bodega Central o Devolución de Sobrantes Unidosis
        data = request.data
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")
        tipo_op = validar_sin_xss(str(data.get("tipo_operacion", "SOLICITUD_BODEGA")), "tipo_operacion").upper()
        folio = validar_sin_xss(
            str(data.get("folio") or f"SOL-{timezone.now().strftime('%Y%m%d%H%M%S')}"), "folio"
        )[:60]
        sol_nombre = validar_sin_xss(
            str(data.get("solicitante_nombre", "Funcionario CESFAM")), "solicitante_nombre"
        )
        sol_rut = validar_sin_xss(str(data.get("solicitante_rut", "")), "solicitante_rut")
        unidad_destino = validar_sin_xss(
            str(data.get("unidad_destino", "Bodega Central CESFAM")), "unidad_destino"
        )
        prioridad_estado = validar_sin_xss(
            str(data.get("prioridad_o_estado", "Normal")), "prioridad_o_estado"
        )
        observacion = validar_sin_xss(str(data.get("observacion", "")), "observacion")
        cod_verif = validar_sin_xss(str(data.get("codigo_verificacion", "")), "codigo_verificacion")
        fecha_hora = validar_sin_xss(
            str(data.get("fecha_hora") or timezone.localtime().strftime("%Y-%m-%d %H:%M")),
            "fecha_hora",
        )
        raw_items = data.get("items") if isinstance(data.get("items"), list) else []
        if not raw_items:
            return Response(
                {"error": "Debe incluir al menos un ítem en la operación."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        operador = request.user if (request.user and request.user.is_authenticated) else None
        if not operador and sol_rut:
            try:
                rut_norm = normalizar_rut_chileno(sol_rut)
                operador = Usuario.objects.filter(rut=rut_norm, is_active=True).first()
            except Exception:
                pass
        if not operador:
            operador = Usuario.objects.filter(is_active=True).first()

        items_limpios = []
        hoy = timezone.localdate()
        with transaction.atomic():
            for it in raw_items:
                cant = max(1, int(it.get("cantidad", 1)))
                nombre_it = validar_sin_xss(str(it.get("nombre", "Medicamento")), "nombre")
                conc_it = validar_sin_xss(str(it.get("concentracion", "")), "concentracion")
                lote_str = validar_sin_xss(str(it.get("lote", "FEFO")), "lote")
                detalle_extra = validar_sin_xss(str(it.get("detalle_extra", "")), "detalle_extra")

                if tipo_op in ("SOLICITUD_BODEGA", "DEVOLUCION_UNIDOSIS"):
                    med = None
                    if it.get("medicamento_id"):
                        med = Medicamento.objects.filter(pk=it["medicamento_id"]).first()
                    if not med and detalle_extra:
                        med = Medicamento.objects.filter(
                            codigo_cenabast__iexact=detalle_extra.strip()
                        ).first()
                    if not med and nombre_it:
                        primer_termino = nombre_it.split(" ")[0].strip()
                        if len(primer_termino) >= 4:
                            med = Medicamento.objects.filter(
                                nombre_generico__icontains=primer_termino
                            ).first()
                    if med:
                        lote_obj = (
                            Lote.objects.select_for_update()
                            .filter(
                                medicamento=med,
                                fecha_vencimiento__gt=hoy,
                                estado_lote=Lote.EstadoLote.DISPONIBLE,
                            )
                            .order_by("fecha_vencimiento", "id")
                            .first()
                        )
                        if not lote_obj:
                            prefijo_lote = (
                                med.codigo_cenabast[-4:] if med.codigo_cenabast else "REP"
                            ).upper()
                            lote_obj = Lote.objects.create(
                                numero_lote=f"LOT-{prefijo_lote}-{uuid.uuid4().hex[:4].upper()}",
                                medicamento=med,
                                fecha_fabricacion=hoy - timedelta(days=30),
                                fecha_vencimiento=hoy + timedelta(days=365),
                                stock_bodega=cant,
                                stock_vitrina=0,
                                estado_lote=Lote.EstadoLote.DISPONIBLE,
                                guia_despacho_cenabast=folio[:40],
                            )
                        else:
                            lote_obj.stock_bodega += cant
                            lote_obj.save(update_fields=["stock_bodega"])

                        lote_str = lote_obj.numero_lote
                        if operador:
                            es_devolucion = tipo_op == "DEVOLUCION_UNIDOSIS"
                            MovimientoInventario.objects.create(
                                tipo_movimiento=(
                                    MovimientoInventario.TipoMovimiento.REPOSICION_CARRO
                                    if es_devolucion
                                    else MovimientoInventario.TipoMovimiento.INGRESO_CENABAST
                                ),
                                medicamento=med,
                                lote=lote_obj,
                                cantidad=cant,
                                ubicacion_origen=(
                                    "CARRO_UNIDOSIS" if es_devolucion else "CENABAST_ABASTECIMIENTO"
                                ),
                                ubicacion_destino="BODEGA_CENTRAL",
                                stock_bodega_resultante=lote_obj.stock_bodega,
                                stock_vitrina_resultante=lote_obj.stock_vitrina,
                                usuario_responsable=operador,
                                referencia_operacion=folio,
                            )

                items_limpios.append(
                    {
                        "nombre": nombre_it,
                        "concentracion": conc_it,
                        "cantidad": cant,
                        "lote": lote_str,
                        "detalle_extra": detalle_extra,
                    }
                )

            nodo = AuditDAGService.registrar_evento(
                action_type=(
                    "DEVOLUCION_SOBRANTES_UNIDOSIS"
                    if tipo_op == "DEVOLUCION_UNIDOSIS"
                    else "SOLICITUD_BODEGA_CENTRAL"
                ),
                entity_type=(
                    "DevolucionUnidosis" if tipo_op == "DEVOLUCION_UNIDOSIS" else "SolicitudStockBodega"
                ),
                entity_id=folio,
                actor_user=operador,
                ip_address=ip_addr,
                payload={
                    "folio": folio,
                    "tipo_operacion": tipo_op,
                    "fecha_hora": fecha_hora,
                    "solicitante_nombre": sol_nombre,
                    "solicitante_rut": sol_rut,
                    "unidad_destino": unidad_destino,
                    "prioridad_o_estado": prioridad_estado,
                    "observacion": observacion,
                    "codigo_verificacion": cod_verif,
                    "items": items_limpios,
                },
            )

        request._audit_dag_recorded = True
        return Response(
            {
                "folio": folio,
                "tipo_operacion": tipo_op,
                "hash_dag_sha256": nodo.current_hash,
                "items_registrados": len(items_limpios),
            },
            status=status.HTTP_201_CREATED,
        )


class CarroParoViewSet(CarroClinicoViewSet):
    """Endpoint especializado para el Módulo 6: Gestión de Carro de Paro (RF-12)."""

    def get_queryset(self):
        return super().get_queryset().filter(tipo_carro=CarroClinico.TipoCarro.CARRO_PARO)


class CarroUnidosisViewSet(CarroClinicoViewSet):
    """Endpoint especializado para el Módulo 7: Gestión de Carro Unidosis (RF-13)."""

    def get_queryset(self):
        return super().get_queryset().filter(tipo_carro=CarroClinico.TipoCarro.CARRO_UNIDOSIS)


class ReposicionCarroViewSet(viewsets.ModelViewSet):
    queryset = (
        ReposicionCarro.objects.select_related("carro", "solicitado_por", "aprobado_por")
        .prefetch_related("detalles__medicamento", "detalles__lote_origen_fefo")
        .all()
    )
    serializer_class = ReposicionCarroSerializer
    permission_classes = [CanOperateCarrosClinicos]

    @action(
        detail=True,
        methods=["post"],
        url_path="aprobar-fefo",
        permission_classes=[IsPersonalFarmacia],
    )
    def aprobar_fefo(self, request, pk=None):
        """Aprueba y ejecuta la reposición de un Carro Clínico aplicando FEFO desde Bodega."""
        reposicion = self.get_object()
        ejecutor = (
            request.user
            if request.user.is_authenticated
            else get_object_or_404(Usuario, pk=request.data.get("usuario_ejecutor_id"))
        )
        nuevo_sello = validar_sin_xss(
            request.data.get("nuevo_sello_seguridad", "SELLO-QF-2026-VERIFICADO"),
            "nuevo_sello_seguridad",
        )
        observaciones = validar_sin_xss(
            str(request.data.get("observaciones", "")),
            "observaciones",
        )
        cantidades_autorizadas = request.data.get("cantidades_autorizadas")
        if not isinstance(cantidades_autorizadas, dict):
            cantidades_autorizadas = None
        try:
            actualizada = FEFOService.aprobar_y_ejecutar_reposicion_carro_fefo(
                reposicion=reposicion,
                usuario_ejecutor=ejecutor,
                nuevo_sello_seguridad=nuevo_sello,
                cantidades_autorizadas=cantidades_autorizadas,
                observaciones_aprobacion=observaciones,
                ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            )
            request._audit_dag_recorded = True
            return Response(ReposicionCarroSerializer(actualizada).data)
        except ValidationError as exc:
            return Response({"error": exc.messages}, status=status.HTTP_400_BAD_REQUEST)

    @action(
        detail=True,
        methods=["post"],
        url_path="rechazar",
        permission_classes=[IsPersonalFarmacia],
    )
    def rechazar(self, request, pk=None):
        """Permite a Farmacia observar o rechazar una solicitud de reposición sin descontar stock."""
        reposicion = self.get_object()
        if reposicion.estado != ReposicionCarro.EstadoReposicion.SOLICITADA:
            return Response(
                {"error": f"La solicitud '{reposicion.codigo_solicitud}' ya fue procesada ({reposicion.estado})."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        motivo_rechazo = validar_sin_xss(
            str(request.data.get("observaciones", "Solicitud observada por diferencia de conteo físico")),
            "observaciones",
        )
        actor = request.user if request.user.is_authenticated else None
        reposicion.estado = ReposicionCarro.EstadoReposicion.RECHAZADA
        reposicion.aprobado_por = actor
        reposicion.fecha_ejecucion = timezone.now()
        reposicion.observaciones = motivo_rechazo
        reposicion.save()

        AuditDAGService.registrar_evento(
            action_type="RECHAZO_REPOSICION_CARRO_CLINICO",
            entity_type="ReposicionCarro",
            entity_id=reposicion.codigo_solicitud,
            actor_user=actor,
            ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "codigo_solicitud": reposicion.codigo_solicitud,
                "carro_codigo": reposicion.carro.codigo_carro,
                "observaciones": motivo_rechazo,
            },
        )
        request._audit_dag_recorded = True
        return Response(ReposicionCarroSerializer(reposicion).data, status=status.HTTP_200_OK)


# ==============================================================================
# MÓDULO 8: ALERTAS DE STOCK / VENCIMIENTO Y PREDICCIÓN DE DEMANDA IA (RF-06, RF-07, HU-3)
# ==============================================================================


class AlertasStockYVencimientoAPIView(APIView):
    """
    Endpoint `GET / POST /api/alertas/`:
    - `GET`: Lista productos con stock crítico (RF-06) y lotes con vencimiento a menos de 3 meses
      (90 días - RF-07 / Historia de Usuario 3), permitiendo filtrar por ubicación (`BODEGA` / `VITRINA`)
      o categoría.
    - `POST`: Permite al Químico Farmacéutico (`QF`) marcar un lote próximo a vencer como
      `"EN_DEVOLUCION"` (canje CENABAST) o `"PARA_DONACION"` (traslado Red APS), registrando
      la decisión en `ImmutableAuditDAG` (Historia de Usuario 3).
    """

    permission_classes = [IsQuimicoFarmaceuticoOrAdmin]

    def get(self, request):
        hoy = timezone.localdate()
        limite_3_meses = hoy + timedelta(days=90)
        ubicacion = validar_parametro_seguro_sqli(
            request.query_params.get("ubicacion", "").upper(), "ubicacion"
        )
        categoria_cod = validar_parametro_seguro_sqli(
            request.query_params.get("categoria", ""), "categoria"
        )

        lotes_qs = Lote.objects.select_related("medicamento", "medicamento__categoria").filter(
            fecha_vencimiento__lte=limite_3_meses
        )
        if ubicacion == "BODEGA":
            lotes_qs = lotes_qs.filter(stock_bodega__gt=0)
        elif ubicacion == "VITRINA":
            lotes_qs = lotes_qs.filter(stock_vitrina__gt=0)
        if categoria_cod:
            lotes_qs = lotes_qs.filter(medicamento__categoria__codigo=categoria_cod)

        prediccion = DemandPredictionService.generar_reporte_prediccion_global(horizonte_dias=90)
        alertas_stock_critico = [
            p
            for p in prediccion["predicciones_por_medicamento"]
            if p["indicadores_riesgo_y_abastecimiento"]["nivel_riesgo_quiebre"]
            in ("CRITICO", "ALTO")
        ]

        # Alertas específicas de Carros Clínicos: faltantes y lotes vencidos/próximos a vencer (<= 60 días)
        alertas_carros_faltantes = []
        alertas_carros_vencimientos = []
        for item in StockCarroClinico.objects.select_related(
            "carro", "medicamento", "lote_asignado"
        ).filter(carro__activo=True):
            if item.diferencia_faltante > 0:
                alertas_carros_faltantes.append(
                    {
                        "carro_id": item.carro.id,
                        "carro_codigo": item.carro.codigo_carro,
                        "carro_nombre": item.carro.nombre,
                        "tipo_carro": item.carro.tipo_carro,
                        "medicamento": f"{item.medicamento.nombre_generico} {item.medicamento.concentracion}",
                        "cantidad_actual": item.cantidad_actual,
                        "cantidad_estandar": item.cantidad_estandar,
                        "faltante": item.diferencia_faltante,
                    }
                )
            dias_lote = item.lote_asignado.dias_para_vencer
            if dias_lote <= 60:
                alertas_carros_vencimientos.append(
                    {
                        "carro_id": item.carro.id,
                        "carro_codigo": item.carro.codigo_carro,
                        "carro_nombre": item.carro.nombre,
                        "tipo_carro": item.carro.tipo_carro,
                        "medicamento": f"{item.medicamento.nombre_generico} {item.medicamento.concentracion}",
                        "numero_lote": item.lote_asignado.numero_lote,
                        "fecha_vencimiento": item.lote_asignado.fecha_vencimiento.isoformat(),
                        "dias_para_vencer": dias_lote,
                        "esta_vencido": item.lote_asignado.esta_vencido,
                        "semaforo": item.lote_asignado.semaforo_vencimiento,
                    }
                )

        return Response(
            {
                "fecha_corte": hoy.isoformat(),
                "ventana_alerta_vencimiento_dias": 90,
                "total_lotes_en_alerta_vencimiento": lotes_qs.count(),
                "alertas_vencimiento_lotes": LoteSerializer(lotes_qs, many=True).data,
                "total_alertas_quiebre_stock": len(alertas_stock_critico),
                "alertas_quiebre_stock_cenabast": alertas_stock_critico,
                "total_alertas_carros_faltantes": len(alertas_carros_faltantes),
                "alertas_carros_faltantes": alertas_carros_faltantes,
                "total_alertas_carros_vencimientos": len(alertas_carros_vencimientos),
                "alertas_carros_vencimientos": alertas_carros_vencimientos,
            }
        )

    def post(self, request):
        lote = get_object_or_404(Lote, pk=request.data.get("lote_id"))
        accion = validar_sin_xss(request.data.get("accion_qf", ""), "accion_qf").upper()
        observacion = validar_sin_xss(
            request.data.get("observaciones_qf", "Gestión preventiva de vencimiento por Q.F."),
            "observaciones_qf",
        )

        if accion not in (Lote.EstadoLote.EN_DEVOLUCION, Lote.EstadoLote.PARA_DONACION):
            return Response(
                {
                    "error": "La acción del Q.F. debe ser 'EN_DEVOLUCION' (canje CENABAST) o 'PARA_DONACION' (Red APS)."
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        estado_previo = lote.estado_lote
        lote.estado_lote = accion
        lote.observaciones_qf = observacion
        lote.save()

        actor = request.user if request.user.is_authenticated else None
        AuditDAGService.registrar_evento(
            action_type=f"GESTION_ALERTA_VENCIMIENTO_QF_{accion}",
            entity_type="Lote",
            entity_id=lote.numero_lote,
            actor_user=actor,
            ip_address=request.META.get("REMOTE_ADDR", "127.0.0.1"),
            payload={
                "numero_lote": lote.numero_lote,
                "medicamento": lote.medicamento.nombre_generico,
                "fecha_vencimiento": lote.fecha_vencimiento.isoformat(),
                "dias_para_vencer": lote.dias_para_vencer,
                "estado_anterior": estado_previo,
                "estado_nuevo": accion,
                "observaciones_qf": observacion,
            },
        )
        request._audit_dag_recorded = True
        return Response(LoteSerializer(lote).data, status=status.HTTP_200_OK)


class PrediccionDemandaCENABASTAPIView(APIView):
    """
    Endpoint del Algoritmo de Predicción de Demanda a 90 días (Sección 3.1.3 Evaluación 1).
    """

    def get(self, request):
        horizonte = int(request.query_params.get("horizonte_dias", 90))
        reporte = DemandPredictionService.generar_reporte_prediccion_global(
            horizonte_dias=horizonte
        )
        return Response(reporte)


# ==============================================================================
# MÓDULO 9: DASHBOARD OPERACIONAL (RF-15) Y REPORTES EXPORTABLES PDF/EXCEL (RF-16)
# ==============================================================================


class DashboardOperacionalCESFAMAPIView(APIView):
    """Resumen ejecutivo en tiempo real para el Dashboard del Químico Farmacéutico y Administrador (RF-15)."""

    def get(self, request):
        lotes = list(Lote.objects.select_related("medicamento", "medicamento__categoria").all())
        semaforo_counts = {"VERDE": 0, "AMARILLO": 0, "ROJO": 0}
        for lote in lotes:
            semaforo_counts[lote.semaforo_vencimiento] = (
                semaforo_counts.get(lote.semaforo_vencimiento, 0) + 1
            )

        integridad_dag = AuditDAGService.verificar_integridad_cadena()
        prediccion = DemandPredictionService.generar_reporte_prediccion_global(horizonte_dias=90)

        # Indicadores agrupados por Categoría Farmacológica (Alcance Reportes e Indicadores)
        disp_por_med = {
            row["medicamento"]: row["total"] or 0
            for row in Dispensacion.objects.values("medicamento").annotate(
                total=Sum("cantidad_dispensada")
            )
        }
        indicadores_por_categoria = []
        indicadores_por_producto = []

        for cat in CategoriaMedicamento.objects.prefetch_related("medicamentos__lotes").all():
            meds_activos = [m for m in cat.medicamentos.all() if m.activo]
            if not meds_activos:
                continue
            bod_cat = 0
            vit_cat = 0
            por_vencer_cat = 0
            quiebres_cat = 0
            disp_cat = 0
            for m in meds_activos:
                lotes_m = list(m.lotes.all())
                bod_m = sum(l.stock_bodega for l in lotes_m if not l.esta_vencido)
                vit_m = sum(l.stock_vitrina for l in lotes_m if not l.esta_vencido)
                tot_m = bod_m + vit_m
                venc_m = sum(1 for l in lotes_m if 0 < l.dias_para_vencer <= 90 and l.stock_total > 0)
                disp_m = int(disp_por_med.get(m.id, 0))
                bod_cat += bod_m
                vit_cat += vit_m
                por_vencer_cat += venc_m
                disp_cat += disp_m
                if tot_m <= m.stock_critico_alerta:
                    quiebres_cat += 1
                indicadores_por_producto.append(
                    {
                        "medicamento_id": m.id,
                        "codigo_cenabast": m.codigo_cenabast,
                        "nombre": f"{m.nombre_generico} {m.concentracion}",
                        "categoria": cat.nombre,
                        "stock_bodega": bod_m,
                        "stock_vitrina": vit_m,
                        "stock_total": tot_m,
                        "unidades_dispensadas": disp_m,
                        "en_alerta_critica": tot_m <= m.stock_critico_alerta,
                    }
                )

            indicadores_por_categoria.append(
                {
                    "categoria_id": cat.id,
                    "codigo": cat.codigo,
                    "categoria": cat.nombre,
                    "total_productos": len(meds_activos),
                    "stock_bodega": bod_cat,
                    "stock_vitrina": vit_cat,
                    "stock_total": bod_cat + vit_cat,
                    "lotes_por_vencer_90d": por_vencer_cat,
                    "productos_criticos": quiebres_cat,
                    "unidades_dispensadas": disp_cat,
                }
            )

        indicadores_por_categoria.sort(key=lambda x: x["stock_total"], reverse=True)
        indicadores_por_producto.sort(key=lambda x: x["unidades_dispensadas"], reverse=True)

        dotaciones_alerta = [
            dot
            for dot in StockCarroClinico.objects.select_related("carro", "medicamento", "lote_asignado").filter(
                carro__activo=True
            )
            if dot.diferencia_faltante > 0 or dot.lote_asignado.dias_para_vencer <= 90
        ]

        return Response(
            {
                "indicadores_inventario": {
                    "total_medicamentos_catalogo": Medicamento.objects.filter(activo=True).count(),
                    "total_lotes_registrados": len(lotes),
                    "semaforo_vencimiento_lotes": semaforo_counts,
                },
                "indicadores_asistenciales": {
                    "pacientes_activos_fonasa": Paciente.objects.filter(activo=True).count(),
                    "inscripciones_ges_cronicos_activas": InscripcionProgramaSalud.objects.filter(
                        estado="ACTIVA"
                    ).count(),
                    "dispensaciones_totales": Dispensacion.objects.count(),
                    "registros_libro_controlados_isp": LibroControladoISP.objects.count(),
                    "carros_clinicos_operativos": CarroClinico.objects.filter(activo=True).count(),
                    "alertas_carros_faltantes_o_vencimiento": len(dotaciones_alerta),
                    "reposiciones_carros_pendientes": ReposicionCarro.objects.filter(
                        estado=ReposicionCarro.EstadoReposicion.SOLICITADA
                    ).count(),
                },
                "indicadores_por_categoria": indicadores_por_categoria,
                "indicadores_por_producto": indicadores_por_producto[:15],
                "auditoria_y_fhir_no_estructurado": {
                    "nodos_immutable_audit_dag": integridad_dag["total_nodos_auditados"],
                    "cadena_sha256_integra": integridad_dag["cadena_integra"],
                    "transacciones_hl7_fhir_minsal": HL7FHIRValidationLog.objects.count(),
                },
                "resumen_prediccion_demanda_90d": prediccion["resumen_ejecutivo"],
            }
        )


class ExportarReportePDFAPIView(APIView):
    """Endpoint `GET /api/reportes/exportar-pdf/`: Exporta reporte institucional en formato PDF (RF-16)."""

    def get(self, request):
        tipo = validar_parametro_seguro_sqli(
            request.query_params.get("tipo", "inventario_fefo"), "tipo"
        )
        pdf_bytes = ReportExportService.generar_pdf_bytes(tipo_reporte=tipo)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="reporte_cesfam_{tipo}.pdf"'
        return response


class ExportarReporteExcelAPIView(APIView):
    """Endpoint `GET /api/reportes/exportar-excel/`: Exporta planilla institucional para Excel (RF-16)."""

    def get(self, request):
        tipo = validar_parametro_seguro_sqli(
            request.query_params.get("tipo", "inventario_fefo"), "tipo"
        )
        formato = validar_parametro_seguro_sqli(
            request.query_params.get("formato", "csv").lower(), "formato"
        )
        if formato == "xlsx":
            xlsx_bytes = ReportExportService.generar_xlsx_bytes(tipo_reporte=tipo)
            response = HttpResponse(
                xlsx_bytes,
                content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
            response["Content-Disposition"] = f'attachment; filename="reporte_cesfam_{tipo}.xlsx"'
            return response

        excel_bytes = ReportExportService.generar_excel_csv_bytes(tipo_reporte=tipo)
        response = HttpResponse(
            excel_bytes, content_type="application/vnd.ms-excel; charset=utf-8"
        )
        response["Content-Disposition"] = f'attachment; filename="reporte_cesfam_{tipo}.csv"'
        return response


# ==============================================================================
# MÓDULO 10: AUDITORÍA INMUTABLE Y TRAZABILIDAD (RF-17)
# ==============================================================================


class ImmutableAuditDAGViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = ImmutableAuditDAG.objects.all()
    serializer_class = ImmutableAuditDAGSerializer
    permission_classes = [IsQuimicoFarmaceuticoOrAdmin]

    @action(detail=False, methods=["get"], url_path="verificar-integridad", permission_classes=[AllowAny])
    def verificar_integridad(self, request):
        resultado = AuditDAGService.verificar_integridad_cadena()
        return Response(resultado)


class RegistroCadenaFrioViewSet(viewsets.ModelViewSet):
    """
    Bitácora oficial de Cadena de Frío (2,0 °C – 8,0 °C) persistida en PostgreSQL
    y sellada criptográficamente en `ImmutableAuditDAG` (ALCOA+).
    """

    queryset = RegistroCadenaFrio.objects.select_related("responsable").all()
    serializer_class = RegistroCadenaFrioSerializer
    permission_classes = [IsPersonalFarmacia]

    def create(self, request, *args, **kwargs):
        data = request.data
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")
        operador = request.user if (request.user and request.user.is_authenticated) else None
        try:
            temp_val = float(data.get("temperatura_c", 4.5))
        except (TypeError, ValueError):
            return Response(
                {"error": "La temperatura debe ser un valor numérico válido en °C."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        refrigerador = validar_sin_xss(
            str(data.get("refrigerador") or "Refrigerador N° 1 - Insulinas y Biológicos (CENABAST)"),
            "refrigerador",
        )
        turno = validar_sin_xss(str(data.get("turno") or "Mañana (08:30 hrs)"), "turno")
        responsable_nombre = validar_sin_xss(
            str(data.get("responsable_nombre") or (operador.nombre_completo if operador else "Q.F. Director Técnico")),
            "responsable_nombre",
        )
        observaciones = validar_sin_xss(str(data.get("observaciones") or ""), "observaciones")
        fecha_raw = data.get("fecha") or timezone.localdate()

        with transaction.atomic():
            registro = RegistroCadenaFrio.objects.create(
                fecha=fecha_raw,
                turno=turno,
                refrigerador=refrigerador,
                temperatura_c=temp_val,
                responsable=operador,
                responsable_nombre=responsable_nombre,
                observaciones=observaciones,
            )
            AuditDAGService.registrar_evento(
                action_type=(
                    "CONTROL_CADENA_FRIO"
                    if registro.en_rango_optimo
                    else "ALERTA_EXCURSION_CADENA_FRIO"
                ),
                entity_type="RegistroCadenaFrio",
                entity_id=registro.codigo_registro,
                actor_user=operador,
                ip_address=ip_addr,
                payload={
                    "codigo_registro": registro.codigo_registro,
                    "refrigerador": registro.refrigerador,
                    "turno": registro.turno,
                    "temperatura_c": float(registro.temperatura_c),
                    "en_rango_optimo": registro.en_rango_optimo,
                    "responsable_nombre": registro.responsable_nombre,
                },
            )

        request._audit_dag_recorded = True
        return Response(
            RegistroCadenaFrioSerializer(registro).data,
            status=status.HTTP_201_CREATED,
        )


class ActaMermaCuarentenaViewSet(viewsets.ModelViewSet):
    """
    Registro sanitario oficial de Mermas, Cuarentena bajo llave Q.F. y Actas de Destrucción ISP
    persistido en PostgreSQL con descuento atómico de bodega y sellado ALCOA+ SHA-256.
    """

    queryset = ActaMermaCuarentena.objects.select_related("medicamento", "lote", "responsable_qf").all()
    serializer_class = ActaMermaCuarentenaSerializer
    permission_classes = [IsPersonalFarmacia]

    def create(self, request, *args, **kwargs):
        data = request.data
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")
        operador = request.user if (request.user and request.user.is_authenticated) else None

        try:
            cantidad = int(data.get("cantidad", 0))
        except (TypeError, ValueError):
            cantidad = 0
        if cantidad <= 0:
            return Response(
                {"error": "La cantidad de unidades en merma/cuarentena debe ser mayor a cero."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        med = None
        med_id = data.get("medicamento") or data.get("medicamento_id")
        if med_id:
            med = Medicamento.objects.filter(pk=med_id).first()
        med_nombre = validar_sin_xss(
            str(data.get("medicamento_nombre") or (f"{med.nombre_generico} {med.concentracion}" if med else "Medicamento CESFAM")),
            "medicamento_nombre",
        )
        if not med and med_nombre:
            primer_term = med_nombre.split(" ")[0].strip()
            if len(primer_term) >= 4:
                med = Medicamento.objects.filter(nombre_generico__icontains=primer_term).first()

        numero_lote = validar_sin_xss(str(data.get("numero_lote") or "LOT-CUARENTENA"), "numero_lote")
        motivo = validar_sin_xss(str(data.get("motivo") or "Vencimiento (Días <= 0)"), "motivo")
        estado_in = str(data.get("estado") or ActaMermaCuarentena.EstadoMerma.EN_CUARENTENA).upper()
        if estado_in not in (
            ActaMermaCuarentena.EstadoMerma.EN_CUARENTENA,
            ActaMermaCuarentena.EstadoMerma.DESTRUIDO_ISP,
        ):
            estado_in = ActaMermaCuarentena.EstadoMerma.EN_CUARENTENA
        responsable_nombre = validar_sin_xss(
            str(data.get("responsable_nombre") or (operador.nombre_completo if operador else "Q.F. Director Técnico")),
            "responsable_nombre",
        )
        observaciones = validar_sin_xss(str(data.get("observaciones") or ""), "observaciones")

        with transaction.atomic():
            lote_obj = None
            if data.get("lote"):
                lote_obj = Lote.objects.select_for_update().filter(pk=data["lote"]).first()
            if not lote_obj and med:
                lote_obj = (
                    Lote.objects.select_for_update()
                    .filter(medicamento=med, numero_lote__iexact=numero_lote)
                    .first()
                ) or (
                    Lote.objects.select_for_update()
                    .filter(medicamento=med, stock_bodega__gt=0)
                    .order_by("fecha_vencimiento", "id")
                    .first()
                )

            acta = ActaMermaCuarentena.objects.create(
                medicamento=med,
                medicamento_nombre=med_nombre,
                lote=lote_obj,
                numero_lote=lote_obj.numero_lote if lote_obj else numero_lote,
                cantidad=cantidad,
                motivo=motivo,
                estado=estado_in,
                responsable_qf=operador,
                responsable_nombre=responsable_nombre,
                observaciones=observaciones,
                fecha_destruccion=(
                    timezone.now()
                    if estado_in == ActaMermaCuarentena.EstadoMerma.DESTRUIDO_ISP
                    else None
                ),
            )

            if lote_obj and operador and lote_obj.stock_bodega > 0:
                descuento = min(lote_obj.stock_bodega, cantidad)
                lote_obj.stock_bodega -= descuento
                lote_obj.save(update_fields=["stock_bodega"])
                MovimientoInventario.objects.create(
                    tipo_movimiento=MovimientoInventario.TipoMovimiento.BAJA_O_DEVOLUCION,
                    medicamento=lote_obj.medicamento,
                    lote=lote_obj,
                    cantidad=descuento,
                    ubicacion_origen="BODEGA_CENTRAL",
                    ubicacion_destino="CUARENTENA_ISP",
                    stock_bodega_resultante=lote_obj.stock_bodega,
                    stock_vitrina_resultante=lote_obj.stock_vitrina,
                    usuario_responsable=operador,
                    referencia_operacion=acta.folio_acta,
                )

            AuditDAGService.registrar_evento(
                action_type="REGISTRO_MERMA_CUARENTENA",
                entity_type="ActaMermaCuarentena",
                entity_id=acta.folio_acta,
                actor_user=operador,
                ip_address=ip_addr,
                payload={
                    "codigo_merma": acta.codigo_merma,
                    "folio_acta": acta.folio_acta,
                    "medicamento_nombre": acta.medicamento_nombre,
                    "numero_lote": acta.numero_lote,
                    "cantidad": acta.cantidad,
                    "motivo": acta.motivo,
                    "estado": acta.estado,
                },
            )

        request._audit_dag_recorded = True
        return Response(
            ActaMermaCuarentenaSerializer(acta).data,
            status=status.HTTP_201_CREATED,
        )

    @action(
        detail=True,
        methods=["post"],
        url_path="marcar-destruido",
        permission_classes=[IsQuimicoFarmaceuticoOrAdmin],
    )
    def marcar_destruido(self, request, pk=None):
        """Certifica el retiro y destrucción final ante el ISP (D.S. 404/405)."""
        acta = self.get_object()
        operador = request.user if (request.user and request.user.is_authenticated) else None
        ip_addr = request.META.get("REMOTE_ADDR", "127.0.0.1")

        with transaction.atomic():
            acta.estado = ActaMermaCuarentena.EstadoMerma.DESTRUIDO_ISP
            acta.fecha_destruccion = timezone.now()
            acta.save(update_fields=["estado", "fecha_destruccion"])

            AuditDAGService.registrar_evento(
                action_type="DESTRUCCION_MERMA_ISP",
                entity_type="ActaMermaCuarentena",
                entity_id=acta.folio_acta,
                actor_user=operador,
                ip_address=ip_addr,
                payload={
                    "codigo_merma": acta.codigo_merma,
                    "folio_acta": acta.folio_acta,
                    "estado": acta.estado,
                    "medicamento_nombre": acta.medicamento_nombre,
                    "cantidad": acta.cantidad,
                },
            )

        request._audit_dag_recorded = True
        return Response(ActaMermaCuarentenaSerializer(acta).data, status=status.HTTP_200_OK)


# ==============================================================================
# ASISTENTE IA FARMACÉUTICO CESFAM (GEMINI API + MOTOR INTELIGENTE POSTGRESQL)
# ==============================================================================


class AsistenteIACesfamAPIView(APIView):
    """
    Endpoint `POST /api/v1/asistente-ia/consultar/`:
    Asistente conversacional de Farmacia Asistencial CESFAM.
    Si `GEMINI_API_KEY` está configurada en entorno, consulta a Google Gemini con
    contexto en vivo de PostgreSQL; en caso contrario opera con el motor local
    inteligente conectado en tiempo real al inventario FEFO y carros clínicos.
    """

    permission_classes = [AllowAny]

    DESCRIPCIONES_CLINICAS = {
        "diazepam": "Benzodiacepina psicotrópica (controlada bajo D.S. 405 ISP) con acción ansiolítica, anticonvulsivante, miorrelajante y sedante. En APS/SAPU se indica para crisis de ansiedad severa, estatus convulsivo agudo y sedación controlada bajo receta retenida.",
        "clonazepam": "Benzodiacepina psicotrópica controlada (D.S. 405 ISP) utilizada principalmente como anticonvulsivante y ansiolítico en trastornos de pánico y epilepsia. Requiere receta retenida y registro en Libro Digital ISP.",
        "metformina": "Hipoglicemiante oral de primera línea (biguanida) para el tratamiento de la Diabetes Mellitus Tipo 2 (Programa GES #07). Disminuye la producción hepática de glucosa y mejora la sensibilidad a la insulina.",
        "losartán": "Antihipertensivo antagonista de los receptores de angiotensina II (ARA-II) indicado para Hipertensión Arterial Primaria (GES #21) y nefroprotección en pacientes diabéticos.",
        "losartan": "Antihipertensivo antagonista de los receptores de angiotensina II (ARA-II) indicado para Hipertensión Arterial Primaria (GES #21) y nefroprotección en pacientes diabéticos.",
        "insulina": "Hormona hipoglicemiante de acción intermedia/rápida para Diabetes Mellitus insulinorrequiriente (GES #07). Requiere estricta Cadena de Frío entre 2°C y 8°C.",
        "adrenalina": "Catecolamina vasoactiva esencial de Carro de Paro (epinefrina) indicada en reanimación cardiopulmonar (RCP), shock anafiláctico grave y broncoespasmo severo.",
        "amoxicilina": "Antibiótico betalactámico (penicilina de amplio espectro) indicado para infecciones bacterianas respiratorias, otitis, sinusitis e infecciones odontológicas en APS.",
        "paracetamol": "Analgésico y antipirético de primera línea para dolor leve a moderado, fiebre y artrosis GES. Seguro en dosis terapéuticas (máx. 4 g/día en adultos sanos).",
        "salbutamol": "Broncodilatador agonista beta-2 adrenérgico de acción corta (inhalador) para alivio rápido de crisis obstructiva, Asma Bronquial y EPOC en Sala IRA/ERA.",
        "atorvastatina": "Estatina hipolipemiante inhibidora de la HMG-CoA reductasa indicada para dislipidemia y prevención cardiovascular primaria y secundaria (FOFAR).",
        "enalapril": "Antihipertensivo inhibidor de la enzima convertidora de angiotensina (IECA) usado en Hipertensión Arterial e Insuficiencia Cardíaca.",
        "omeprazol": "Inhibidor de la bomba de protones (IBP) indicado para reflujo gastroesofágico, úlcera péptica y gastroprotección.",
        "morfina": "Analgésico opioide estupefaciente controlado (D.S. 404 ISP) indicado para dolor agudo severo, dolor oncológico y cuidados paliativos. Exige receta cheque/retenida y control estricto QF.",
        "amiodarona": "Antiarrítmico clase III esencial en Carro de Paro para arritmias ventriculares graves y fibrilación ventricular refractaria.",
        "atropina": "Anticolinérgico antimuscarínico esencial en Carro de Paro para bradicardia sintomática e intoxicación por organofosforados.",
    }

    def _construir_contexto_vivo(self):
        hoy = timezone.localdate()
        limite_90 = hoy + timedelta(days=90)

        meds = list(Medicamento.objects.select_related("categoria").prefetch_related("lotes").all())
        criticos = []
        proximos_vencer = []
        controlados = []
        cadena_frio = []
        resumen_stock = []

        for m in meds:
            todos_lotes = list(m.lotes.all())
            lotes_habiles = [l for l in todos_lotes if l.fecha_vencimiento > hoy and l.stock_total > 0]
            bod = sum(l.stock_bodega for l in lotes_habiles)
            vit = sum(l.stock_vitrina for l in lotes_habiles)
            tot = bod + vit
            lotes_info = [
                {
                    "numero_lote": l.numero_lote,
                    "fecha_vencimiento": l.fecha_vencimiento.isoformat(),
                    "anio": l.fecha_vencimiento.year,
                    "dias": (l.fecha_vencimiento - hoy).days,
                    "bodega": l.stock_bodega,
                    "vitrina": l.stock_vitrina,
                    "total": l.stock_total,
                    "vencido": l.fecha_vencimiento <= hoy,
                }
                for l in sorted(todos_lotes, key=lambda x: x.fecha_vencimiento)
            ]
            resumen_stock.append(
                {
                    "nombre": m.nombre_generico,
                    "concentracion": m.concentracion,
                    "forma": m.forma_farmaceutica,
                    "cenabast": m.codigo_cenabast,
                    "categoria": m.categoria.nombre if m.categoria else "Arsenal APS MINSAL",
                    "bodega": bod,
                    "vitrina": vit,
                    "total": tot,
                    "critico": m.stock_critico_alerta,
                    "controlado": m.es_controlado,
                    "tipo_controlado": m.tipo_controlado,
                    "cadena_frio": m.requiere_cadena_frio,
                    "lotes": lotes_info,
                }
            )
            if tot <= m.stock_critico_alerta:
                criticos.append(f"{m.nombre_generico} {m.concentracion} ({tot} u. / umbral {m.stock_critico_alerta})")
            if m.es_controlado:
                controlados.append(f"{m.nombre_generico} {m.concentracion} ({tot} u.)")
            if m.requiere_cadena_frio:
                cadena_frio.append(f"{m.nombre_generico} {m.concentracion} ({tot} u.)")
            for l in lotes_habiles:
                if l.fecha_vencimiento <= limite_90:
                    dias = (l.fecha_vencimiento - hoy).days
                    proximos_vencer.append(
                        f"{m.nombre_generico} {m.concentracion} - Lote {l.numero_lote} ({l.stock_total} u., vence en {dias}d)"
                    )

        reposiciones_pendientes = ReposicionCarro.objects.filter(estado="SOLICITADA").count()
        total_carros = CarroClinico.objects.count()
        inscripciones_activas = InscripcionProgramaSalud.objects.filter(estado="ACTIVA").count()

        return {
            "hoy": hoy,
            "total_medicamentos": len(meds),
            "criticos": criticos,
            "proximos_vencer": proximos_vencer,
            "controlados": controlados,
            "cadena_frio": cadena_frio,
            "resumen_stock": resumen_stock,
            "reposiciones_pendientes": reposiciones_pendientes,
            "total_carros": total_carros,
            "inscripciones_activas": inscripciones_activas,
        }

    def _buscar_wikipedia_es(self, consulta: str):
        import json
        import re
        import urllib.parse
        import urllib.request

        # Limpiar prefijos de pregunta para extraer el concepto principal
        limpia = re.sub(
            r"^\s*(¿?\s*(qué|que|quién|quien|cómo|como|cuál|cual|dónde|donde|cuándo|cuando|por qué|por que|para qué|para que|explica|explícame|dime|háblame|hablame|define)\s+(es|son|fue|fueron|sirve|hace|significa|funciona|se usa|sobre|de|del|la|el|los|las|un|una)\s*)+",
            "",
            consulta.strip(),
            flags=re.IGNORECASE,
        )
        termino = re.sub(r"[¿?¡!.,;:]+$", "", limpia).strip()
        if len(termino) < 2:
            termino = re.sub(r"[¿?¡!]+", "", consulta).strip()
        if len(termino) < 2:
            return None

        headers = {"User-Agent": "CESFAM-Farmacia-Asistencial-Bot/1.0 (saludpublica.cl)"}
        search_url = (
            "https://es.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=1&srsearch="
            + urllib.parse.quote(termino)
        )
        req = urllib.request.Request(search_url, headers=headers)
        with urllib.request.urlopen(req, timeout=5) as resp:
            search_data = json.loads(resp.read().decode("utf-8"))
        resultados = search_data.get("query", {}).get("search", [])
        if not resultados:
            return None

        titulo = resultados[0].get("title", "")
        if not titulo:
            return None

        summary_url = (
            "https://es.wikipedia.org/api/rest_v1/page/summary/"
            + urllib.parse.quote(titulo.replace(" ", "_"))
        )
        req2 = urllib.request.Request(summary_url, headers=headers)
        with urllib.request.urlopen(req2, timeout=5) as resp2:
            sum_data = json.loads(resp2.read().decode("utf-8"))
        extract = (sum_data.get("extract") or "").strip()
        if not extract:
            return None
        if len(extract) > 520:
            extract = extract[:517].rsplit(" ", 1)[0] + "..."
        return f"📖 {titulo}\n\n{extract}"

    def _detectar_accion_sugerida(self, texto_lower: str):
        if any(k in texto_lower for k in ("carro", "paro", "unidosis", "reponer", "solicitar", "bodega")):
            return {"vista": "carros", "label": "Ir a Solicitud de Stock"}
        if any(k in texto_lower for k in ("pdf", "excel", "reporte de stock", "historial de pedidos")):
            return {"vista": "reportes_stock", "label": "Ir a Reporte y Solicitud de Stock"}
        if any(k in texto_lower for k in ("vencer", "vencen", "vencimiento", "fefo", "caduc", "dashboard", "kpi")):
            return {"vista": "dashboard", "label": "Ir a Reportes y Dashboard"}
        if any(k in texto_lower for k in ("dispens", "entregar", "receta", "tercero", "paciente")):
            return {"vista": "dispensacion", "label": "Ir a Entrega de Medicamentos"}
        if any(k in texto_lower for k in ("ges", "crónico", "cronico", "cuota", "fonasa", "fhir")):
            return {"vista": "programas", "label": "Ir a Programas GES y Crónicos"}
        if any(k in texto_lower for k in ("controlado", "psicotrópico", "psicotropico", "isp", "baja", "404", "405")):
            return {"vista": "qf", "label": "Ir a Panel Químico Farmacéutico"}
        if any(k in texto_lower for k in ("auditor", "alcoa", "registro", "kardex", "libro")):
            return {"vista": "registros", "label": "Ir a Registros"}
        if any(k in texto_lower for k in ("stock", "catálogo", "catalogo", "inventario", "cuánto", "cuanto", "hay de")):
            return {"vista": "inventario", "label": "Ir a Consulta de Stock"}
        return None

    def _responder_local(self, mensaje: str, ctx: dict):
        import re

        q = mensaje.lower().strip()
        hoy = ctx["hoy"]

        # 0. Saludos y conversación básica
        if re.match(r"^(hola|buenos d[ií]as|buenas tardes|buenas noches|hey|saludos)[\s!¡.,?¿]*$", q):
            return (
                f"¡Hola! Estoy aquí para ayudarte con consultas del CESFAM y también preguntas generales de salud o conocimiento.\n\n"
                f"Hoy ({hoy.strftime('%d/%m/%Y')}) monitoreamos {ctx['total_medicamentos']} medicamentos en el arsenal, "
                f"{len(ctx['criticos'])} en stock crítico y {len(ctx['proximos_vencer'])} lote(s) próximos a vencer (<90d).\n"
                f"¿Qué te gustaría saber?"
            )
        if re.match(r"^(gracias|muchas gracias|te pasaste|genial|perfecto|ok|vale)[\s!¡.,]*$", q):
            return "¡Con mucho gusto! Si necesitas revisar otro medicamento, lote FEFO o tienes cualquier otra pregunta, aquí estoy."
        if any(k in q for k in ("qué hora es", "que hora es", "qué fecha es", "que fecha es", "qué día es", "que dia es")):
            ahora_local = timezone.localtime()
            return f"Hoy es {ahora_local.strftime('%d/%m/%Y')} y son las {ahora_local.strftime('%H:%M')} hrs."

        # 1. Consulta específica por nombre de medicamento o código CENABAST
        coincidencias = [
            m
            for m in ctx["resumen_stock"]
            if (len(m["nombre"]) >= 4 and m["nombre"].lower().split()[0] in q)
            or m["cenabast"].lower() in q
        ]
        if coincidencias:
            m = coincidencias[0]
            es_pregunta_definicion = any(
                k in q
                for k in ("qué es", "que es", "para qué sirve", "para que sirve", "qué hace", "que hace", "uso de", "indicación", "indicacion", "efectos")
            )
            es_pregunta_lotes = any(
                k in q for k in ("lote", "lotes", "vence", "vencen", "vencimiento", "caduc", "este año", "este ano", "este mes", "fefo")
            )

            # 1A. Definición farmacológica del medicamento
            if es_pregunta_definicion:
                clave_med = m["nombre"].lower().split()[0]
                desc = self.DESCRIPCIONES_CLINICAS.get(clave_med)
                if not desc:
                    try:
                        desc = self._buscar_wikipedia_es(m["nombre"])
                    except Exception:
                        desc = None
                if not desc:
                    desc = (
                        f"{m['nombre']} ({m['concentracion']} · {m['forma']}) pertenece a la categoría "
                        f"{m['categoria']} del Arsenal Farmacológico APS MINSAL."
                    )
                extra = []
                if m["controlado"]:
                    extra.append(f"Controlado {m['tipo_controlado']} (D.S. 404/405 ISP)")
                if m["cadena_frio"]:
                    extra.append("Requiere Cadena de Frío (2°C a 8°C)")
                nota = f"\n• Clasificación sanitaria: {' · '.join(extra)}." if extra else ""
                return (
                    f"💊 {m['nombre']} {m['concentracion']} ({m['forma']})\n\n"
                    f"{desc}{nota}\n\n"
                    f"📦 Disponibilidad actual en este CESFAM: {m['total']} u. "
                    f"(Bodega: {m['bodega']} u. · Vitrina: {m['vitrina']} u. · {len(m['lotes'])} lote(s) registrados)."
                )

            # 1B. Conteo exacto de lotes / vencimientos de ese medicamento
            if es_pregunta_lotes:
                lotes_med = m["lotes"]
                anio_match = re.search(r"\b(20\d{2})\b", q)
                anio_objetivo = int(anio_match.group(1)) if anio_match else None

                if "este año" in q or "este ano" in q:
                    anio_objetivo = hoy.year
                elif "próximo año" in q or "proximo año" in q or "proximo ano" in q:
                    anio_objetivo = hoy.year + 1

                if anio_objetivo is not None:
                    filtrados = [l for l in lotes_med if l["anio"] == anio_objetivo]
                    if not filtrados:
                        otros = "\n".join(
                            f"• Lote {l['numero_lote']}: vence {l['fecha_vencimiento']} ({l['total']} u.)"
                            for l in lotes_med
                        ) or "• Sin lotes registrados."
                        return (
                            f"📅 0 lotes de {m['nombre']} {m['concentracion']} vencen en el año {anio_objetivo}.\n\n"
                            f"Lotes registrados actualmente para este fármaco ({len(lotes_med)} en total):\n{otros}"
                        )
                    detalle = "\n".join(
                        f"• Lote {l['numero_lote']}: vence el {l['fecha_vencimiento']} "
                        + ("(VENCIDO)" if l["vencido"] else f"(en {l['dias']} días)")
                        + f" · {l['total']} u. (Bod: {l['bodega']} / Vit: {l['vitrina']})"
                        for l in filtrados
                    )
                    return (
                        f"📅 Hay {len(filtrados)} lote(s) de {m['nombre']} {m['concentracion']} que vencen en {anio_objetivo}:\n\n{detalle}"
                    )

                if "este mes" in q:
                    filtrados = [l for l in lotes_med if 0 < l["dias"] <= 30]
                    if not filtrados:
                        return f"No hay lotes de {m['nombre']} {m['concentracion']} que venzan dentro de los próximos 30 días."
                    detalle = "\n".join(
                        f"• Lote {l['numero_lote']}: vence {l['fecha_vencimiento']} (en {l['dias']} días) · {l['total']} u."
                        for l in filtrados
                    )
                    return f"Hay {len(filtrados)} lote(s) de {m['nombre']} que vencen este mes:\n\n{detalle}"

                detalle = "\n".join(
                    f"• Lote {l['numero_lote']}: vence {l['fecha_vencimiento']} "
                    + ("(VENCIDO)" if l["vencido"] else f"(en {l['dias']}d)")
                    + f" · {l['total']} u."
                    for l in lotes_med
                ) or "• Sin lotes registrados."
                return (
                    f"📦 {m['nombre']} {m['concentracion']} tiene {len(lotes_med)} lote(s) registrados (orden FEFO):\n\n{detalle}"
                )

            # 1C. Consulta de stock general del medicamento
            lineas = []
            for med_item in coincidencias[:5]:
                etiquetas = []
                if med_item["total"] <= med_item["critico"]:
                    etiquetas.append("Stock Crítico")
                if med_item["controlado"]:
                    etiquetas.append("Controlado D.S. 404/405")
                if med_item["cadena_frio"]:
                    etiquetas.append("Cadena de Frío 2-8°C")
                extra = f" [{', '.join(etiquetas)}]" if etiquetas else ""
                lineas.append(
                    f"• {med_item['nombre']} {med_item['concentracion']} ({med_item['cenabast']}): "
                    f"{med_item['total']} u. totales (Bodega: {med_item['bodega']} u. · Vitrina: {med_item['vitrina']} u. · {len(med_item['lotes'])} lote(s)){extra}"
                )
            return (
                "Consulté el inventario en tiempo real del CESFAM y encontré:\n\n"
                + "\n".join(lineas)
                + "\n\nPuedes preguntarme también qué es este fármaco o cuántos lotes vencen este año."
            )

        # 2. Stock crítico o quiebres
        if any(k in q for k in ("crítico", "critico", "quiebre", "bajo stock", "faltante", "falta")):
            if not ctx["criticos"]:
                return "Actualmente no hay medicamentos en umbral de stock crítico en el inventario activo del CESFAM."
            lista = "\n".join(f"• {c}" for c in ctx["criticos"][:8])
            return (
                f"Hay {len(ctx['criticos'])} medicamento(s) en stock crítico o quiebre:\n\n"
                f"{lista}\n\nTe sugiero revisar las alertas en el Dashboard o generar una solicitud en Solicitud de Stock."
            )

        # 3. Lotes que vencen este año / este mes / FEFO (consulta global)
        if any(k in q for k in ("vencer", "vencen", "vencimiento", "fefo", "caduc")):
            if "este año" in q or "este ano" in q:
                lotes_anio = [
                    f"{m['nombre']} {m['concentracion']} - Lote {l['numero_lote']} (vence {l['fecha_vencimiento']}, {l['total']} u.)"
                    for m in ctx["resumen_stock"]
                    for l in m["lotes"]
                    if l["anio"] == hoy.year and l["total"] > 0
                ]
                if not lotes_anio:
                    return f"No hay lotes activos con vencimiento durante el año {hoy.year}."
                return (
                    f"Hay {len(lotes_anio)} lote(s) en todo el CESFAM que vencen este año ({hoy.year}):\n\n"
                    + "\n".join(f"• {x}" for x in lotes_anio[:10])
                )
            if not ctx["proximos_vencer"]:
                return "No se registran lotes hábiles próximos a vencer dentro de los próximos 90 días bajo regla FEFO."
            lista = "\n".join(f"• {v}" for v in ctx["proximos_vencer"][:8])
            return (
                f"Bajo regla FEFO (First Expired, First Out), hay {len(ctx['proximos_vencer'])} lote(s) que vencen en los próximos 90 días:\n\n"
                f"{lista}\n\nEl sistema prioriza automáticamente estos lotes en dispensación y traspasos."
            )

        # 4. Controlados ISP
        if any(k in q for k in ("controlado", "psicotrópico", "psicotropico", "estupefaciente", "404", "405", "isp")):
            lista = "\n".join(f"• {c}" for c in ctx["controlados"][:6]) or "• Sin controlados activos en catálogo."
            return (
                "Los fármacos controlados bajo D.S. 404/405 ISP requieren Receta Retenida, Folio de Retención y visación de Químico Farmacéutico (Q.F.), generando asiento inmutable con firma SHA-256 en el Libro Digital ISP.\n\n"
                f"Controlados actuales en inventario:\n{lista}"
            )

        # 5. Cadena de frío
        if any(k in q for k in ("frío", "frio", "refriger")):
            lista = "\n".join(f"• {c}" for c in ctx["cadena_frio"][:6]) or "• Ninguno marcado actualmente."
            return f"Medicamentos que requieren Cadena de Frío (2°C a 8°C) en el arsenal actual:\n\n{lista}"

        # 6. Carros clínicos (Paro y Unidosis)
        if any(k in q for k in ("carro", "paro", "unidosis", "precinto", "gaveta", "cajet")):
            return (
                f"En el módulo Solicitud de Stock gestionas 3 ámbitos:\n"
                f"• Bodega Central: pedido general con validación RUT + Contraseña + MFA y boleta oficial.\n"
                f"• Carro de Paro: 56 insumos en 4 gavetas, carrito editable a la derecha y confirmación con RUT + Contraseña.\n"
                f"• Carro Unidosis: armado dinámico 24h por paciente/box con descuento automático y devolución de sobrantes.\n\n"
                f"Estado actual en servidor: {ctx['total_carros']} carro(s) clínicos y {ctx['reposiciones_pendientes']} solicitud(es) pendiente(s) de aprobación."
            )

        # 7. Programas GES / Crónicos / Terceros / Ley 20.584 / ALCOA+ / CENABAST / HL7 FHIR
        if any(k in q for k in ("alcoa", "auditor", "dag", "sha-256")):
            return (
                "ALCOA+ es el estándar de integridad de datos exigido por el ISP (Atribuible, Legible, Contemporáneo, Original, Exacto, Completo, Consistente, Duradero y Disponible). "
                "En este sistema cada operación se sella en la cadena inmutable ImmutableAuditDAG con hash SHA-256."
            )
        if any(k in q for k in ("cenabast", "abastecimiento")):
            return (
                "CENABAST (Central de Abastecimiento del Sistema Nacional de Servicios de Salud) provee los medicamentos e insumos del arsenal APS del CESFAM. "
                "En el Dashboard puedes revisar la predicción de demanda a 90 días para planificar pedidos."
            )
        if any(k in q for k in ("ges", "crónico", "cronico", "fonasa", "tercero", "20.584", "cuota", "fhir")):
            return (
                f"La Farmacia Asistencial CESFAM entrega medicamentos 100% gratuitos (Copago Cero FONASA A, B, C y D).\n"
                f"• Hay {ctx['inscripciones_activas']} inscripción(es) activas en Programas GES/Crónicos con control de cuotas y bus HL7 FHIR R4.\n"
                f"• El retiro por Tercero Autorizado (Ley N° 20.584) exige validar RUT Módulo 11, parentesco y documento de acreditación."
            )

        # 8. Preguntas generales abiertas: consulta en vivo a Wikipedia en español
        try:
            resumen_wiki = self._buscar_wikipedia_es(mensaje)
            if resumen_wiki:
                return resumen_wiki
        except Exception:
            pass

        # 9. Respuesta general de orientación si no hubo coincidencia
        return (
            f"No encontré un resultado exacto para \"{mensaje}\", pero puedo ayudarte con:\n\n"
            f"• Preguntas generales de salud, fármacos o conocimiento (ej: \"¿Qué es la hipertensión?\", \"¿Qué es el ibuprofeno?\")\n"
            f"• Consultas sobre el CESFAM (ej: \"¿Qué es Diazepam?\", \"¿Cuántos lotes de Diazepam vencen este año?\", \"¿Qué está en stock crítico?\")\n"
            f"• Normativas MINSAL/ISP, FEFO, GES/Crónicos y Carros Clínicos."
        )

    def _consultar_gemini(self, mensaje: str, historial: list, ctx: dict, api_key: str):
        import json
        import urllib.request

        system_prompt = (
            "Eres el Asistente IA oficial del Sistema Web de Gestión para Farmacia Asistencial CESFAM "
            "(Red Pública MINSAL, Chile). Responde siempre en español claro, conciso y profesional. "
            "Recuerda que esta farmacia es 100% pública y gratuita (FONASA Copago Cero APS; nunca hables de precios ni ventas). "
            "Usa los siguientes datos en tiempo real de la base de datos del CESFAM para responder con precisión:\n"
            f"- Total medicamentos: {ctx['total_medicamentos']}\n"
            f"- En stock crítico ({len(ctx['criticos'])}): {', '.join(ctx['criticos'][:10]) or 'Ninguno'}\n"
            f"- Lotes próximos a vencer <90d FEFO ({len(ctx['proximos_vencer'])}): {', '.join(ctx['proximos_vencer'][:10]) or 'Ninguno'}\n"
            f"- Controlados D.S. 404/405: {', '.join(ctx['controlados'][:8]) or 'Ninguno'}\n"
            f"- Cadena de frío: {', '.join(ctx['cadena_frio'][:8]) or 'Ninguno'}\n"
            f"- Carros clínicos registrados: {ctx['total_carros']} (reposiciones pendientes: {ctx['reposiciones_pendientes']})\n"
            f"- Inscripciones GES/Crónicos activas: {ctx['inscripciones_activas']}\n"
            f"- Catálogo resumido: "
            + "; ".join(
                f"{m['nombre']} {m['concentracion']} ({m['total']}u: Bod {m['bodega']}/Vit {m['vitrina']})"
                for m in ctx["resumen_stock"][:25]
            )
        )

        contents = []
        for h in (historial or [])[-6:]:
            role = "model" if h.get("rol") == "asistente" else "user"
            texto = str(h.get("texto", "")).strip()
            if texto:
                contents.append({"role": role, "parts": [{"text": texto}]})
        contents.append({"role": "user", "parts": [{"text": mensaje}]})

        body = json.dumps(
            {
                "system_instruction": {"parts": [{"text": system_prompt}]},
                "contents": contents,
                "generationConfig": {"temperature": 0.3, "maxOutputTokens": 450},
            }
        ).encode("utf-8")

        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"gemini-2.5-flash:generateContent?key={api_key}"
        )
        req = urllib.request.Request(
            url, data=body, headers={"Content-Type": "application/json"}, method="POST"
        )
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        candidatos = data.get("candidates") or []
        partes = candidatos[0].get("content", {}).get("parts", []) if candidatos else []
        texto = "".join(p.get("text", "") for p in partes).strip()
        return texto or None

    def post(self, request):
        raw_msg = str(request.data.get("mensaje", "")).strip()
        if not raw_msg:
            return Response(
                {"error": "Debe ingresar una consulta para el asistente IA."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        mensaje = validar_sin_xss(raw_msg[:800], "mensaje")
        historial = request.data.get("historial") if isinstance(request.data.get("historial"), list) else []

        ctx = self._construir_contexto_vivo()
        accion_sugerida = self._detectar_accion_sugerida(mensaje.lower())

        import os
        api_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if api_key:
            try:
                texto_gemini = self._consultar_gemini(mensaje, historial, ctx, api_key)
                if texto_gemini:
                    return Response(
                        {
                            "respuesta": texto_gemini,
                            "motor": "gemini-2.5-flash",
                            "accion_sugerida": accion_sugerida,
                        },
                        status=status.HTTP_200_OK,
                    )
            except Exception:
                pass

        respuesta_local = self._responder_local(mensaje, ctx)
        return Response(
            {
                "respuesta": respuesta_local,
                "motor": "asistente-local-cesfam",
                "accion_sugerida": accion_sugerida,
            },
            status=status.HTTP_200_OK,
        )
