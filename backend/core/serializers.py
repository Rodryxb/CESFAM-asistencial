"""
Serializadores de Django REST Framework para los 10 Módulos del Sistema Web de Gestión
de Farmacia Asistencial CESFAM.
Integra sanitización activa contra XSS/SQLi (OWASP Top 10), cifrado simétrico AES-256 en reposo
(Ley 19.628) y exposición de esquemas estructurados (SQL) y no estructurados (JSONB + GIN).
"""
import uuid
from datetime import timedelta
from django.utils import timezone
from rest_framework import serializers
from .validators import normalizar_rut_chileno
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
from .security.owasp_validators import (
    sanitizar_diccionario_xss,
    validar_archivo_receta_digitalizada,
)


class SecureSanitizedModelSerializer(serializers.ModelSerializer):
    """
    Clase base que aplica sanitización OWASP Top 10 (Anti-XSS y Anti-SQLi)
    sobre todas las cadenas de entrada antes de persistir en la base de datos.
    """

    def validate(self, attrs):
        attrs = super().validate(attrs)
        return sanitizar_diccionario_xss(attrs)


# ==============================================================================
# SERIALIZADORES DE SEGURIDAD TI (JWT + MFA TOTP + UPLOAD SEGURO)
# ==============================================================================


class LoginJWTSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150, required=False, allow_blank=True)
    rut = serializers.CharField(max_length=20, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    codigo_mfa_totp = serializers.CharField(
        max_length=6,
        required=False,
        allow_blank=True,
        help_text="Código TOTP de 6 dígitos (opcional en login directo o verificable en /verify-mfa/).",
    )

    def validate(self, attrs):
        if not attrs.get("username") and not attrs.get("rut"):
            raise serializers.ValidationError("Debe ingresar un RUT o nombre de usuario institucional.")
        if not attrs.get("password"):
            raise serializers.ValidationError("Debe ingresar su contraseña.")
        return attrs


class VerifyMFATOTPSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150, required=False)
    codigo_totp = serializers.CharField(min_length=6, max_length=6)


class RefreshTokenRotationSerializer(serializers.Serializer):
    refresh_token = serializers.CharField()


class RecetaUploadSecuritySerializer(serializers.Serializer):
    archivo_receta = serializers.FileField()

    def validate_archivo_receta(self, archivo):
        validar_archivo_receta_digitalizada(archivo)
        return archivo


# ==============================================================================
# SERIALIZADORES DE LOS 10 MÓDULOS OPERACIONALES CESFAM
# ==============================================================================


class RolRBACSerializer(SecureSanitizedModelSerializer):
    total_usuarios = serializers.SerializerMethodField()

    class Meta:
        model = RolRBAC
        fields = "__all__"

    def get_total_usuarios(self, obj: RolRBAC) -> int:
        return obj.usuarios.count()


class UsuarioSerializer(SecureSanitizedModelSerializer):
    rol_detalle = RolRBACSerializer(source="rol", read_only=True)
    codigo_rol = serializers.ReadOnlyField()
    nombre_completo = serializers.ReadOnlyField()
    password = serializers.CharField(write_only=True, required=False, min_length=8)
    nombre = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = Usuario
        fields = [
            "id",
            "username",
            "password",
            "nombre",
            "rut",
            "first_name",
            "last_name",
            "nombre_completo",
            "email",
            "fecha_nacimiento",
            "foto_perfil",
            "telefono",
            "rol",
            "rol_detalle",
            "codigo_rol",
            "registro_superintendencia_salud",
            "mfa_habilitado",
            "debe_cambiar_password",
            "establecimiento",
            "is_active",
        ]
        extra_kwargs = {
            "username": {"required": False, "allow_blank": True},
            "email": {"required": False, "allow_blank": True},
        }

    def create(self, validated_data):
        password = validated_data.pop("password", "Cesfam2026!Segura")
        nombre = validated_data.pop("nombre", None)
        if nombre:
            partes = nombre.strip().split(" ", 1)
            validated_data["first_name"] = partes[0]
            if len(partes) > 1:
                validated_data["last_name"] = partes[1]
        elif not validated_data.get("first_name") and not validated_data.get("last_name"):
            validated_data["first_name"] = "Funcionario"

        if not validated_data.get("username"):
            rut = validated_data.get("rut", "")
            clean = rut.replace(".", "").replace("-", "").lower()
            base_user = f"user.{clean}" if clean else f"user_{uuid.uuid4().hex[:6]}"
            candidate = base_user
            idx = 1
            while Usuario.objects.filter(username=candidate).exists():
                candidate = f"{base_user}_{idx}"
                idx += 1
            validated_data["username"] = candidate

        usuario = Usuario(**validated_data)
        usuario.set_password(password)
        usuario.save()
        return usuario

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        nombre = validated_data.pop("nombre", None)
        if nombre:
            partes = nombre.strip().split(" ", 1)
            instance.first_name = partes[0]
            instance.last_name = partes[1] if len(partes) > 1 else ""

        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        if password:
            instance.set_password(password)
        instance.save()
        return instance


class PacienteSerializer(SecureSanitizedModelSerializer):
    nombre_completo = serializers.ReadOnlyField()
    ficha_sensible_descifrada_aes256 = serializers.SerializerMethodField()

    class Meta:
        model = Paciente
        fields = [
            "id",
            "rut",
            "nombres",
            "apellidos",
            "nombre_completo",
            "fecha_nacimiento",
            "sexo",
            "telefono",
            "direccion",
            "sector_cesfam",
            "tramo_fonasa",
            "patologias_declaradas",
            "datos_sensibles_cifrados",
            "ficha_sensible_descifrada_aes256",
            "activo",
            "creado_en",
            "actualizado_en",
        ]
        read_only_fields = ["datos_sensibles_cifrados"]

    def get_ficha_sensible_descifrada_aes256(self, obj: Paciente) -> dict:
        return obj.obtener_datos_sensibles_descifrados()


class ProgramaSaludSerializer(SecureSanitizedModelSerializer):
    class Meta:
        model = ProgramaSalud
        fields = "__all__"


class CategoriaMedicamentoSerializer(SecureSanitizedModelSerializer):
    class Meta:
        model = CategoriaMedicamento
        fields = "__all__"


class LoteSerializer(SecureSanitizedModelSerializer):
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    codigo_cenabast = serializers.CharField(source="medicamento.codigo_cenabast", read_only=True)
    stock_total = serializers.ReadOnlyField()
    dias_para_vencer = serializers.ReadOnlyField()
    esta_vencido = serializers.ReadOnlyField()
    semaforo_vencimiento = serializers.ReadOnlyField()
    es_habil_fefo = serializers.ReadOnlyField()

    class Meta:
        model = Lote
        fields = [
            "id",
            "numero_lote",
            "medicamento",
            "medicamento_nombre",
            "codigo_cenabast",
            "fecha_fabricacion",
            "fecha_vencimiento",
            "fecha_recepcion",
            "stock_bodega",
            "stock_vitrina",
            "stock_total",
            "estado_lote",
            "dias_para_vencer",
            "esta_vencido",
            "semaforo_vencimiento",
            "es_habil_fefo",
            "guia_despacho_cenabast",
            "observaciones_qf",
        ]


class MedicamentoSerializer(SecureSanitizedModelSerializer):
    categoria_nombre = serializers.CharField(source="categoria.nombre", read_only=True)
    categoria_nombre_input = serializers.CharField(write_only=True, required=False, allow_blank=True)
    stock_bodega_inicial = serializers.IntegerField(write_only=True, required=False, min_value=0)
    stock_vitrina_inicial = serializers.IntegerField(write_only=True, required=False, min_value=0)
    dias_para_vencer_inicial = serializers.IntegerField(write_only=True, required=False, min_value=1)
    numero_lote_inicial = serializers.CharField(write_only=True, required=False, allow_blank=True)
    lotes = LoteSerializer(many=True, read_only=True)

    FORMA_MAP = {
        "COMPRIMIDO": Medicamento.FormaFarmaceutica.COMPRIMIDO,
        "COMPRIMIDO ORAL": Medicamento.FormaFarmaceutica.COMPRIMIDO,
        "CAPSULA": Medicamento.FormaFarmaceutica.CAPSULA,
        "CÁPSULA": Medicamento.FormaFarmaceutica.CAPSULA,
        "AMPOLLA": Medicamento.FormaFarmaceutica.SOLUCION_INYECTABLE,
        "SOLUCION_INYECTABLE": Medicamento.FormaFarmaceutica.SOLUCION_INYECTABLE,
        "FRASCO AMPOLLA": Medicamento.FormaFarmaceutica.SUSPENSION_INYECTABLE,
        "SUSPENSION_INYECTABLE": Medicamento.FormaFarmaceutica.SUSPENSION_INYECTABLE,
        "INHALADOR": Medicamento.FormaFarmaceutica.INHALADOR,
        "AEROSOL": Medicamento.FormaFarmaceutica.INHALADOR,
        "FRASCO": Medicamento.FormaFarmaceutica.INSUMO_CLINICO,
        "INSUMO_CLINICO": Medicamento.FormaFarmaceutica.INSUMO_CLINICO,
    }

    class Meta:
        model = Medicamento
        fields = [
            "id",
            "codigo_cenabast",
            "codigo_atc",
            "nombre_generico",
            "concentracion",
            "forma_farmaceutica",
            "unidad_medida",
            "categoria",
            "categoria_nombre",
            "categoria_nombre_input",
            "es_insumo_clinico",
            "es_controlado",
            "tipo_controlado",
            "requiere_receta_retenida",
            "requiere_cadena_frio",
            "esencial_carro_paro",
            "stock_minimo_alerta",
            "stock_critico_alerta",
            "stock_bodega_inicial",
            "stock_vitrina_inicial",
            "dias_para_vencer_inicial",
            "numero_lote_inicial",
            "activo",
            "lotes",
        ]
        extra_kwargs = {
            "categoria": {"required": False},
            "codigo_cenabast": {"required": False, "allow_blank": True},
        }

    def to_internal_value(self, data):
        mutable = dict(data) if isinstance(data, dict) else data.copy()
        forma_raw = str(mutable.get("forma_farmaceutica", "")).strip().upper()
        if forma_raw and forma_raw in self.FORMA_MAP:
            mutable["forma_farmaceutica"] = self.FORMA_MAP[forma_raw]
        elif forma_raw and forma_raw not in dict(Medicamento.FormaFarmaceutica.choices):
            mutable["forma_farmaceutica"] = Medicamento.FormaFarmaceutica.COMPRIMIDO

        if not mutable.get("categoria"):
            cat_name = str(
                mutable.get("categoria_nombre_input") or mutable.get("categoria_nombre") or "Arsenal Salón Universitario"
            ).strip()
            cat_obj = CategoriaMedicamento.objects.filter(nombre__iexact=cat_name).first()
            if not cat_obj:
                cod_base = "".join(ch for ch in cat_name.upper() if ch.isalnum())[:18] or "ARSENAL"
                cod_unico = f"CAT-{cod_base}-{uuid.uuid4().hex[:4].upper()}"[:30]
                cat_obj = CategoriaMedicamento.objects.create(
                    codigo=cod_unico,
                    nombre=cat_name[:100],
                    descripcion=f"Categoría farmacológica {cat_name}",
                )
            mutable["categoria"] = cat_obj.pk

        return super().to_internal_value(mutable)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        es_ctrl = attrs.get(
            "es_controlado",
            self.instance.es_controlado if self.instance else False,
        )
        tipo_ctrl = attrs.get(
            "tipo_controlado",
            self.instance.tipo_controlado if self.instance else Medicamento.TipoControlISP.NO_CONTROLADO,
        )
        if es_ctrl:
            if tipo_ctrl == Medicamento.TipoControlISP.NO_CONTROLADO:
                attrs["tipo_controlado"] = Medicamento.TipoControlISP.PSICOTROPICO
            attrs["requiere_receta_retenida"] = True
        else:
            attrs["tipo_controlado"] = Medicamento.TipoControlISP.NO_CONTROLADO
            attrs["requiere_receta_retenida"] = False

        critico = attrs.get(
            "stock_critico_alerta",
            self.instance.stock_critico_alerta if self.instance else 80,
        )
        minimo = attrs.get(
            "stock_minimo_alerta",
            self.instance.stock_minimo_alerta if self.instance else max(200, critico * 2),
        )
        if minimo < critico:
            attrs["stock_minimo_alerta"] = max(critico * 2, critico + 10)
        return attrs

    def create(self, validated_data):
        validated_data.pop("categoria_nombre_input", None)
        bod_ini = validated_data.pop("stock_bodega_inicial", None)
        vit_ini = validated_data.pop("stock_vitrina_inicial", None)
        dias_ini = validated_data.pop("dias_para_vencer_inicial", 365)
        num_lote_ini = validated_data.pop("numero_lote_inicial", "").strip()

        med = super().create(validated_data)
        if bod_ini is not None or vit_ini is not None:
            hoy = timezone.localdate()
            lote = Lote.objects.create(
                numero_lote=num_lote_ini or f"LOT-{med.codigo_cenabast[-4:]}-{uuid.uuid4().hex[:4].upper()}",
                medicamento=med,
                fecha_fabricacion=hoy - timedelta(days=90),
                fecha_vencimiento=hoy + timedelta(days=max(1, int(dias_ini or 365))),
                stock_bodega=max(0, int(bod_ini or 0)),
                stock_vitrina=max(0, int(vit_ini or 0)),
                guia_despacho_cenabast=f"GD-CEN-{hoy.strftime('%Y%m')}",
            )
            req = self.context.get("request")
            actor = req.user if (req and getattr(req, "user", None) and req.user.is_authenticated) else Usuario.objects.first()
            if actor and lote.stock_total > 0:
                MovimientoInventario.objects.create(
                    tipo_movimiento=MovimientoInventario.TipoMovimiento.INGRESO_CENABAST,
                    medicamento=med,
                    lote=lote,
                    cantidad=lote.stock_total,
                    ubicacion_origen="CENABAST",
                    ubicacion_destino="BODEGA_VITRINA",
                    stock_bodega_resultante=lote.stock_bodega,
                    stock_vitrina_resultante=lote.stock_vitrina,
                    usuario_responsable=actor,
                    referencia_operacion=lote.guia_despacho_cenabast,
                )
        return med

    def update(self, instance, validated_data):
        validated_data.pop("categoria_nombre_input", None)
        bod_ini = validated_data.pop("stock_bodega_inicial", None)
        vit_ini = validated_data.pop("stock_vitrina_inicial", None)
        dias_ini = validated_data.pop("dias_para_vencer_inicial", None)
        validated_data.pop("numero_lote_inicial", None)

        med = super().update(instance, validated_data)
        if bod_ini is not None or vit_ini is not None or dias_ini is not None:
            hoy = timezone.localdate()
            primer_lote = (
                med.lotes.filter(
                    fecha_vencimiento__gt=hoy,
                    estado_lote=Lote.EstadoLote.DISPONIBLE,
                )
                .order_by("fecha_vencimiento", "id")
                .first()
                or med.lotes.order_by("fecha_vencimiento", "id").first()
            )
            if primer_lote:
                if bod_ini is not None:
                    primer_lote.stock_bodega = max(0, int(bod_ini))
                if vit_ini is not None:
                    primer_lote.stock_vitrina = max(0, int(vit_ini))
                if dias_ini is not None:
                    nueva_venc = hoy + timedelta(days=max(1, int(dias_ini)))
                    if nueva_venc <= primer_lote.fecha_fabricacion:
                        primer_lote.fecha_fabricacion = hoy - timedelta(days=90)
                    primer_lote.fecha_vencimiento = nueva_venc
                if primer_lote.fecha_vencimiento > hoy and primer_lote.estado_lote == Lote.EstadoLote.VENCIDO:
                    primer_lote.estado_lote = Lote.EstadoLote.DISPONIBLE
                primer_lote.save()
            else:
                Lote.objects.create(
                    numero_lote=f"LOT-{med.codigo_cenabast[-4:]}-{uuid.uuid4().hex[:4].upper()}",
                    medicamento=med,
                    fecha_fabricacion=hoy - timedelta(days=90),
                    fecha_vencimiento=hoy + timedelta(days=max(1, int(dias_ini or 365))),
                    stock_bodega=max(0, int(bod_ini or 0)),
                    stock_vitrina=max(0, int(vit_ini or 0)),
                    estado_lote=Lote.EstadoLote.DISPONIBLE,
                    guia_despacho_cenabast=f"GD-CEN-{hoy.strftime('%Y%m')}",
                )
        return med


class InscripcionProgramaSaludSerializer(SecureSanitizedModelSerializer):
    paciente_nombre = serializers.CharField(source="paciente.nombre_completo", read_only=True)
    paciente_rut = serializers.CharField(source="paciente.rut", read_only=True)
    programa_nombre = serializers.CharField(source="programa.nombre", read_only=True)
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    cuotas_pendientes = serializers.ReadOnlyField()
    tiene_cuota_disponible = serializers.ReadOnlyField()

    class Meta:
        model = InscripcionProgramaSalud
        fields = [
            "id",
            "paciente",
            "paciente_nombre",
            "paciente_rut",
            "programa",
            "programa_nombre",
            "medicamento",
            "medicamento_nombre",
            "dosis_mensual_unidades",
            "cuotas_totales_autorizadas",
            "cuotas_consumidas",
            "cuotas_pendientes",
            "tiene_cuota_disponible",
            "fecha_inscripcion",
            "fecha_ultimo_retiro",
            "fecha_proximo_retiro",
            "fecha_vencimiento_cobertura",
            "estado",
        ]


class DetalleRecetaSerializer(SecureSanitizedModelSerializer):
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    medicamento_concentracion = serializers.CharField(source="medicamento.concentracion", read_only=True)
    medicamento_codigo_cenabast = serializers.CharField(source="medicamento.codigo_cenabast", read_only=True)
    medicamento_es_controlado = serializers.BooleanField(source="medicamento.es_controlado", read_only=True)
    medicamento_tipo_controlado = serializers.CharField(source="medicamento.tipo_controlado", read_only=True)
    medicamento_stock_vitrina = serializers.SerializerMethodField()
    medicamento_stock_bodega = serializers.SerializerMethodField()
    saldo_pendiente = serializers.ReadOnlyField()

    class Meta:
        model = DetalleReceta
        fields = [
            "id",
            "receta",
            "medicamento",
            "medicamento_nombre",
            "medicamento_concentracion",
            "medicamento_codigo_cenabast",
            "medicamento_es_controlado",
            "medicamento_tipo_controlado",
            "medicamento_stock_vitrina",
            "medicamento_stock_bodega",
            "posologia",
            "cantidad_prescrita",
            "cantidad_dispensada",
            "saldo_pendiente",
        ]

    def get_medicamento_stock_vitrina(self, obj) -> int:
        hoy = timezone.localdate()
        return sum(
            l.stock_vitrina
            for l in obj.medicamento.lotes.all()
            if l.estado_lote == Lote.EstadoLote.DISPONIBLE and l.fecha_vencimiento > hoy
        )

    def get_medicamento_stock_bodega(self, obj) -> int:
        hoy = timezone.localdate()
        return sum(
            l.stock_bodega
            for l in obj.medicamento.lotes.all()
            if l.estado_lote == Lote.EstadoLote.DISPONIBLE and l.fecha_vencimiento > hoy
        )


class RecetaMedicaSerializer(SecureSanitizedModelSerializer):
    paciente_nombre = serializers.CharField(source="paciente.nombre_completo", read_only=True)
    paciente_rut = serializers.CharField(source="paciente.rut", read_only=True)
    paciente_tramo = serializers.CharField(source="paciente.tramo_fonasa", read_only=True)
    paciente_edad = serializers.SerializerMethodField()
    programa_nombre = serializers.CharField(
        source="programa_salud.nombre", read_only=True, default=None
    )
    paciente_rut_input = serializers.CharField(write_only=True, required=False, allow_blank=True)
    paciente_nombre_input = serializers.CharField(write_only=True, required=False, allow_blank=True)
    paciente_tramo_input = serializers.CharField(write_only=True, required=False, allow_blank=True)
    programa_asistencial_texto = serializers.CharField(write_only=True, required=False, allow_blank=True)
    items_input = serializers.ListField(
        child=serializers.DictField(), write_only=True, required=False
    )
    esta_vigente = serializers.ReadOnlyField()
    tiene_controlados = serializers.SerializerMethodField()
    visada_qf = serializers.SerializerMethodField()
    detalles = DetalleRecetaSerializer(many=True, read_only=True)

    class Meta:
        model = RecetaMedica
        fields = [
            "id",
            "folio_receta",
            "paciente",
            "paciente_nombre",
            "paciente_rut",
            "paciente_tramo",
            "paciente_edad",
            "paciente_rut_input",
            "paciente_nombre_input",
            "paciente_tramo_input",
            "programa_salud",
            "programa_nombre",
            "programa_asistencial_texto",
            "tipo_receta",
            "medico_prescriptor_nombre",
            "medico_prescriptor_rut",
            "medico_registro_sis",
            "diagnostico_cie10",
            "fecha_emision",
            "fecha_vencimiento",
            "estado",
            "esta_vigente",
            "tiene_controlados",
            "visada_qf",
            "folio_archivo_retenida",
            "observaciones",
            "items_input",
            "detalles",
        ]
        extra_kwargs = {
            "paciente": {"required": False},
            "folio_receta": {"required": False},
            "fecha_vencimiento": {"required": False},
        }

    def get_paciente_edad(self, obj) -> int:
        fn = getattr(obj.paciente, "fecha_nacimiento", None)
        if not fn:
            return 0
        hoy = timezone.localdate()
        return hoy.year - fn.year - ((hoy.month, hoy.day) < (fn.month, fn.day))

    def get_tiene_controlados(self, obj) -> bool:
        return (
            obj.tipo_receta == RecetaMedica.TipoReceta.RETENIDA
            or any(d.medicamento.es_controlado for d in obj.detalles.all())
        )

    def get_visada_qf(self, obj) -> bool:
        return bool(obj.folio_archivo_retenida and "[VISADA_QF]" in (obj.observaciones or ""))

    def to_internal_value(self, data):
        mutable = dict(data) if isinstance(data, dict) else data.copy()
        hoy = timezone.localdate()
        if not mutable.get("folio_receta"):
            mutable["folio_receta"] = f"RX-{hoy.strftime('%Y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
        if not mutable.get("fecha_vencimiento"):
            mutable["fecha_vencimiento"] = (hoy + timedelta(days=30)).isoformat()
        if not mutable.get("programa_salud") and mutable.get("programa_asistencial_texto"):
            texto_prog = str(mutable.get("programa_asistencial_texto", "")).upper()
            prog = None
            if "GES" in texto_prog or "AUGE" in texto_prog:
                prog = ProgramaSalud.objects.filter(tipo_programa=ProgramaSalud.TipoPrograma.GES_AUGE).first()
            elif "CRON" in texto_prog or "CRÓN" in texto_prog:
                prog = ProgramaSalud.objects.filter(tipo_programa=ProgramaSalud.TipoPrograma.CRONICO).first()
            else:
                prog = ProgramaSalud.objects.filter(tipo_programa=ProgramaSalud.TipoPrograma.APS_MINISTERIAL).first()
            if prog:
                mutable["programa_salud"] = prog.pk
        if not mutable.get("paciente"):
            rut_in = str(
                mutable.get("paciente_rut_input") or mutable.get("paciente_rut") or ""
            ).strip()
            if rut_in:
                rut_norm = normalizar_rut_chileno(rut_in)
                nombre_in = str(
                    mutable.get("paciente_nombre_input") or "Beneficiario APS"
                ).strip()
                partes = nombre_in.split(" ", 1)
                tramo_in = str(mutable.get("paciente_tramo_input") or "B").upper()
                tramo_code = next((t for t in ("A", "B", "C", "D") if t in tramo_in), "B")
                pac, _ = Paciente.objects.get_or_create(
                    rut=rut_norm,
                    defaults={
                        "nombres": partes[0] or "Beneficiario",
                        "apellidos": partes[1] if len(partes) > 1 else "APS",
                        "fecha_nacimiento": hoy - timedelta(days=365 * 55),
                        "telefono": "+56900000000",
                        "direccion": "Jurisdicción CESFAM APS",
                        "tramo_fonasa": tramo_code,
                    },
                )
                mutable["paciente"] = pac.pk
        return super().to_internal_value(mutable)

    def create(self, validated_data):
        validated_data.pop("paciente_rut_input", None)
        validated_data.pop("paciente_nombre_input", None)
        validated_data.pop("paciente_tramo_input", None)
        validated_data.pop("programa_asistencial_texto", None)
        items_raw = validated_data.pop("items_input", [])
        receta = super().create(validated_data)
        for item in items_raw or []:
            med_id = item.get("medicamento_id") or item.get("medicamento")
            cod_cen = item.get("codigo_cenabast")
            med = None
            if med_id:
                med = Medicamento.objects.filter(pk=med_id).first()
            if not med and cod_cen:
                med = Medicamento.objects.filter(codigo_cenabast__iexact=str(cod_cen)).first()
            if not med and item.get("nombre_generico"):
                med = Medicamento.objects.filter(
                    nombre_generico__icontains=str(item["nombre_generico"]).split(" ")[0]
                ).first()
            if med:
                DetalleReceta.objects.create(
                    receta=receta,
                    medicamento=med,
                    posologia=str(item.get("posologia") or "Según prescripción médica APS")[:200],
                    cantidad_prescrita=max(1, int(item.get("cantidad_prescrita") or item.get("cantidad") or 1)),
                    cantidad_dispensada=0,
                )
        return receta


class DispensacionSerializer(SecureSanitizedModelSerializer):
    paciente_nombre = serializers.CharField(source="paciente.nombre_completo", read_only=True)
    paciente_rut = serializers.CharField(source="paciente.rut", read_only=True)
    paciente_tramo = serializers.CharField(source="paciente.tramo_fonasa", read_only=True)
    folio_receta = serializers.CharField(source="receta.folio_receta", read_only=True)
    medico_prescriptor = serializers.CharField(source="receta.medico_prescriptor_nombre", read_only=True)
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    medicamento_concentracion = serializers.CharField(source="medicamento.concentracion", read_only=True)
    medicamento_forma = serializers.CharField(source="medicamento.forma_farmaceutica", read_only=True)
    es_controlado = serializers.BooleanField(source="medicamento.es_controlado", read_only=True)
    tipo_controlado = serializers.CharField(source="medicamento.tipo_controlado", read_only=True)
    numero_lote_fefo = serializers.CharField(source="lote.numero_lote", read_only=True)
    dispensador_nombre = serializers.CharField(source="usuario_dispensador.nombre_completo", read_only=True)
    autorizador_qf_nombre = serializers.CharField(
        source="usuario_autorizador_qf.nombre_completo", read_only=True, default=None
    )

    class Meta:
        model = Dispensacion
        fields = "__all__"


class LibroControladoISPSerializer(serializers.ModelSerializer):
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    medicamento_concentracion = serializers.CharField(source="medicamento.concentracion", read_only=True)
    numero_lote = serializers.CharField(source="lote.numero_lote", read_only=True)
    qf_nombre = serializers.CharField(source="quimico_farmaceutico.nombre_completo", read_only=True)
    paciente_nombre = serializers.CharField(source="dispensacion.paciente.nombre_completo", read_only=True)
    folio_receta_retenida = serializers.SerializerMethodField()

    class Meta:
        model = LibroControladoISP
        fields = "__all__"

    def get_folio_receta_retenida(self, obj: LibroControladoISP) -> str:
        if obj.receta_retenida:
            return obj.receta_retenida.folio_archivo_retenida or obj.receta_retenida.folio_receta
        return obj.folio_libro_isp


class StockCarroClinicoSerializer(SecureSanitizedModelSerializer):
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    medicamento_concentracion = serializers.CharField(source="medicamento.concentracion", read_only=True)
    numero_lote = serializers.CharField(source="lote_asignado.numero_lote", read_only=True)
    fecha_vencimiento_lote = serializers.DateField(source="lote_asignado.fecha_vencimiento", read_only=True)
    dias_para_vencer_lote = serializers.ReadOnlyField(source="lote_asignado.dias_para_vencer")
    semaforo_lote = serializers.CharField(source="lote_asignado.semaforo_vencimiento", read_only=True)
    diferencia_faltante = serializers.ReadOnlyField()

    class Meta:
        model = StockCarroClinico
        fields = [
            "id",
            "carro",
            "medicamento",
            "medicamento_nombre",
            "medicamento_concentracion",
            "lote_asignado",
            "numero_lote",
            "fecha_vencimiento_lote",
            "dias_para_vencer_lote",
            "semaforo_lote",
            "cantidad_estandar",
            "cantidad_actual",
            "diferencia_faltante",
        ]


class CarroClinicoSerializer(SecureSanitizedModelSerializer):
    dotacion = StockCarroClinicoSerializer(many=True, read_only=True)
    responsable_qf_nombre = serializers.CharField(source="responsable_qf.get_full_name", read_only=True)

    class Meta:
        model = CarroClinico
        fields = [
            "id",
            "codigo_carro",
            "nombre",
            "tipo_carro",
            "ubicacion_clinica",
            "codigo_sello_seguridad",
            "estado",
            "responsable_qf",
            "responsable_qf_nombre",
            "ultima_revision",
            "activo",
            "dotacion",
        ]


class DetalleReposicionCarroSerializer(SecureSanitizedModelSerializer):
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    medicamento_concentracion = serializers.CharField(source="medicamento.concentracion", read_only=True)
    numero_lote_fefo = serializers.CharField(
        source="lote_origen_fefo.numero_lote", read_only=True, default=None
    )
    diferencia_stock = serializers.SerializerMethodField()

    class Meta:
        model = DetalleReposicionCarro
        fields = [
            "id",
            "reposicion",
            "medicamento",
            "medicamento_nombre",
            "medicamento_concentracion",
            "cantidad_consumida",
            "cantidad_solicitada",
            "cantidad_repuesta",
            "diferencia_stock",
            "lote_origen_fefo",
            "numero_lote_fefo",
        ]

    def get_diferencia_stock(self, obj: DetalleReposicionCarro) -> int:
        return int(obj.cantidad_solicitada) - int(obj.cantidad_repuesta)


class ReposicionCarroSerializer(SecureSanitizedModelSerializer):
    carro_codigo = serializers.CharField(source="carro.codigo_carro", read_only=True)
    carro_nombre = serializers.CharField(source="carro.nombre", read_only=True)
    tipo_carro = serializers.CharField(source="carro.tipo_carro", read_only=True)
    solicitado_por_nombre = serializers.CharField(source="solicitado_por.nombre_completo", read_only=True)
    solicitado_por_rut = serializers.CharField(source="solicitado_por.rut", read_only=True)
    aprobado_por_nombre = serializers.CharField(
        source="aprobado_por.nombre_completo", read_only=True, default=None
    )
    diferencia_total = serializers.SerializerMethodField()
    detalles = DetalleReposicionCarroSerializer(many=True, read_only=True)

    class Meta:
        model = ReposicionCarro
        fields = [
            "id",
            "codigo_solicitud",
            "carro",
            "carro_codigo",
            "carro_nombre",
            "tipo_carro",
            "solicitado_por",
            "solicitado_por_nombre",
            "solicitado_por_rut",
            "aprobado_por",
            "aprobado_por_nombre",
            "motivo_consumo",
            "estado",
            "nuevo_sello_seguridad",
            "fecha_solicitud",
            "fecha_ejecucion",
            "observaciones",
            "diferencia_total",
            "detalles",
        ]

    def get_diferencia_total(self, obj: ReposicionCarro) -> int:
        return sum(int(d.cantidad_solicitada) - int(d.cantidad_repuesta) for d in obj.detalles.all())


class MovimientoInventarioSerializer(serializers.ModelSerializer):
    medicamento_nombre = serializers.CharField(source="medicamento.nombre_generico", read_only=True)
    medicamento_concentracion = serializers.CharField(source="medicamento.concentracion", read_only=True)
    codigo_cenabast = serializers.CharField(source="medicamento.codigo_cenabast", read_only=True)
    numero_lote = serializers.CharField(source="lote.numero_lote", read_only=True)
    usuario_responsable_nombre = serializers.CharField(
        source="usuario_responsable.nombre_completo", read_only=True
    )
    usuario_responsable_rut = serializers.CharField(
        source="usuario_responsable.rut", read_only=True
    )

    class Meta:
        model = MovimientoInventario
        fields = "__all__"


class ImmutableAuditDAGSerializer(serializers.ModelSerializer):
    actor_email = serializers.SerializerMethodField()
    actor_nombre = serializers.SerializerMethodField()
    actor_username = serializers.SerializerMethodField()

    class Meta:
        model = ImmutableAuditDAG
        fields = [
            "id",
            "event_uuid",
            "timestamp",
            "action_type",
            "entity_type",
            "entity_id",
            "actor_user",
            "actor_rut",
            "actor_role",
            "actor_email",
            "actor_nombre",
            "actor_username",
            "ip_address",
            "payload_json",
            "previous_hash",
            "current_hash",
        ]

    def get_actor_email(self, obj: ImmutableAuditDAG) -> str:
        if obj.actor_user and obj.actor_user.email:
            return obj.actor_user.email
        return str((obj.payload_json or {}).get("email", ""))

    def get_actor_nombre(self, obj: ImmutableAuditDAG) -> str:
        if obj.actor_user:
            return obj.actor_user.nombre_completo or obj.actor_user.username
        return str((obj.payload_json or {}).get("nombre_completo") or (obj.payload_json or {}).get("username") or "Sistema")

    def get_actor_username(self, obj: ImmutableAuditDAG) -> str:
        if obj.actor_user:
            return obj.actor_user.username
        return str((obj.payload_json or {}).get("username", ""))


class HL7FHIRValidationLogSerializer(serializers.ModelSerializer):
    paciente_rut = serializers.CharField(source="paciente.rut", read_only=True)
    paciente_nombre = serializers.CharField(source="paciente.nombre_completo", read_only=True)

    class Meta:
        model = HL7FHIRValidationLog
        fields = "__all__"


class RegistroCadenaFrioSerializer(SecureSanitizedModelSerializer):
    temperatura_c = serializers.FloatField()

    class Meta:
        model = RegistroCadenaFrio
        fields = [
            "id",
            "codigo_registro",
            "fecha",
            "turno",
            "refrigerador",
            "temperatura_c",
            "en_rango_optimo",
            "responsable",
            "responsable_nombre",
            "observaciones",
            "fecha_registro",
        ]
        read_only_fields = ["id", "codigo_registro", "en_rango_optimo", "fecha_registro"]


class ActaMermaCuarentenaSerializer(SecureSanitizedModelSerializer):
    class Meta:
        model = ActaMermaCuarentena
        fields = [
            "id",
            "codigo_merma",
            "folio_acta",
            "medicamento",
            "medicamento_nombre",
            "lote",
            "numero_lote",
            "cantidad",
            "motivo",
            "estado",
            "responsable_qf",
            "responsable_nombre",
            "observaciones",
            "fecha_registro",
            "fecha_destruccion",
        ]
        read_only_fields = ["id", "codigo_merma", "folio_acta", "fecha_registro", "fecha_destruccion"]
