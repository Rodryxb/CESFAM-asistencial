"""
Servicio de Respaldo Periódico de Información (RNF Disponibilidad) y Configuración Institucional
del Sistema Web de Gestión para Farmacia Asistencial CESFAM.

Cumple con:
- RNF Disponibilidad: "Respaldo periódico de la información" con verificación criptográfica SHA-256,
  rotación automática de copias y registro inmutable en `ImmutableAuditDAG` (ALCOA+ ISP).
- Funciones del Actor Administrador: "Configuración del sistema" persistida en servidor.
"""
import hashlib
import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from django.conf import settings
from django.core import serializers as dj_serializers
from django.utils import timezone

from ..models import (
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
    ReposicionCarro,
    RolRBAC,
    StockCarroClinico,
    Usuario,
)
from .audit_dag_service import AuditDAGService


BACKUP_DIR = Path(settings.BASE_DIR) / "backups"
CONFIG_FILE = BACKUP_DIR / "cesfam_system_config.json"

DEFAULT_SYSTEM_CONFIG: Dict[str, Any] = {
    "sigla": "FARMA-U",
    "establecimiento_nombre": settings.CESFAM_CONFIG.get(
        "ESTABLECIMIENTO_NOMBRE", "Farmacia Asistencial Universitaria · Salón de Práctica"
    ),
    "codigo_deis_minsal": settings.CESFAM_CONFIG.get("CODIGO_DEIS_MINSAL", "LAB-FARMA-01"),
    "servicio_salud": settings.CESFAM_CONFIG.get(
        "SERVICIO_SALUD", "Facultad de Salud · Laboratorio de Simulación Clínica"
    ),
    "horario_asistencial": "Lunes a Viernes 08:30 - 19:00 hrs · Talleres y Simulación de Entrega",
    "umbral_vencimiento_critico_dias": int(
        settings.CESFAM_CONFIG.get("UMBRAL_VENCIMIENTO_CRITICO_DIAS", 30)
    ),
    "umbral_vencimiento_alerta_dias": int(
        settings.CESFAM_CONFIG.get("UMBRAL_VENCIMIENTO_ALERTA_DIAS", 90)
    ),
    "horizonte_prediccion_dias": int(
        settings.CESFAM_CONFIG.get("HORIZONTE_PREDICCION_DIAS", 90)
    ),
    "factor_seguridad_cenabast": float(
        settings.CESFAM_CONFIG.get("FACTOR_SEGURIDAD_CENABAST", 0.15)
    ),
    "respaldo_automatico_habilitado": True,
    "frecuencia_respaldo_horas": 24,
    "max_respaldos_retenidos": 15,
    "logo_url": "",
}


class BackupAndConfigService:
    """Gestiona la configuración global del CESFAM y los respaldos periódicos auditables."""

    @classmethod
    def asegurar_directorio(cls) -> Path:
        BACKUP_DIR.mkdir(parents=True, exist_ok=True)
        return BACKUP_DIR

    @classmethod
    def obtener_configuracion(cls) -> Dict[str, Any]:
        cls.asegurar_directorio()
        cfg = dict(DEFAULT_SYSTEM_CONFIG)
        if CONFIG_FILE.exists():
            try:
                saved = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
                if isinstance(saved, dict):
                    cfg.update(saved)
            except Exception:
                pass
        return cfg

    @classmethod
    def actualizar_configuracion(
        cls,
        nuevos_datos: Dict[str, Any],
        actor_user: Optional[Usuario] = None,
        ip_address: str = "127.0.0.1",
    ) -> Dict[str, Any]:
        actual = cls.obtener_configuracion()
        campos_permitidos = set(DEFAULT_SYSTEM_CONFIG.keys())
        cambios = {}
        for k, v in nuevos_datos.items():
            if k in campos_permitidos and v is not None:
                cambios[k] = v

        actualizado = {**actual, **cambios, "actualizado_en": timezone.now().isoformat()}
        cls.asegurar_directorio()
        CONFIG_FILE.write_text(
            json.dumps(actualizado, indent=2, ensure_ascii=False), encoding="utf-8"
        )

        AuditDAGService.registrar_evento(
            action_type="ACTUALIZACION_CONFIGURACION_SISTEMA",
            entity_type="ConfiguracionSistema",
            entity_id=str(actualizado.get("codigo_deis_minsal", "CESFAM")),
            actor_user=actor_user,
            ip_address=ip_address,
            payload={"campos_modificados": list(cambios.keys()), "valores": cambios},
        )
        return actualizado

    @classmethod
    def generar_respaldo_completo(
        cls,
        *,
        motivo: str = "Respaldo periódico institucional RNF-Disponibilidad",
        origen: str = "MANUAL_ADMIN",
        actor_user: Optional[Usuario] = None,
        ip_address: str = "127.0.0.1",
    ) -> Dict[str, Any]:
        """
        Genera un snapshot completo, consistente y firmado con SHA-256 de las tablas
        relacionales y no estructuradas del CESFAM, aplicando política de retención.
        """
        cls.asegurar_directorio()
        cfg = cls.obtener_configuracion()
        ahora = timezone.now()
        stamp = ahora.strftime("%Y%m%d_%H%M%S")
        backup_id = f"BKP-CESFAM-{stamp}"
        filename = f"respaldo_cesfam_{stamp}.json"
        filepath = BACKUP_DIR / filename

        modelos_respaldados = [
            ("roles_rbac", RolRBAC.objects.all()),
            ("pacientes", Paciente.objects.all()),
            ("programas_salud", ProgramaSalud.objects.all()),
            ("inscripciones_programas", InscripcionProgramaSalud.objects.all()),
            ("categorias_medicamentos", CategoriaMedicamento.objects.all()),
            ("medicamentos", Medicamento.objects.all()),
            ("lotes_fefo", Lote.objects.all()),
            ("recetas_medicas", RecetaMedica.objects.all()),
            ("detalles_recetas", DetalleReceta.objects.all()),
            ("dispensaciones", Dispensacion.objects.all()),
            ("libro_controlados_isp", LibroControladoISP.objects.all()),
            ("carros_clinicos", CarroClinico.objects.all()),
            ("dotacion_carros", StockCarroClinico.objects.all()),
            ("reposiciones_carros", ReposicionCarro.objects.all()),
            ("detalles_reposiciones_carros", DetalleReposicionCarro.objects.all()),
            ("movimientos_inventario", MovimientoInventario.objects.all()),
            ("auditoria_dag_nodos", ImmutableAuditDAG.objects.all()),
            ("logs_hl7_fhir", HL7FHIRValidationLog.objects.all()),
        ]

        tablas_data: Dict[str, Any] = {}
        conteo_por_tabla: Dict[str, int] = {}
        total_registros = 0

        # Usuarios sin exponer hashes de contraseña por seguridad Ley 19.628 / OWASP
        usuarios_seguros = list(
            Usuario.objects.values(
                "id",
                "username",
                "rut",
                "first_name",
                "last_name",
                "email",
                "telefono",
                "rol_id",
                "registro_superintendencia_salud",
                "mfa_habilitado",
                "establecimiento",
                "is_active",
            )
        )
        tablas_data["usuarios_institucionales"] = usuarios_seguros
        conteo_por_tabla["usuarios_institucionales"] = len(usuarios_seguros)
        total_registros += len(usuarios_seguros)

        for nombre_tabla, qs in modelos_respaldados:
            serializado = json.loads(dj_serializers.serialize("json", qs))
            tablas_data[nombre_tabla] = serializado
            conteo_por_tabla[nombre_tabla] = len(serializado)
            total_registros += len(serializado)

        verif_dag = AuditDAGService.verificar_integridad_cadena()

        payload_respaldo = {
            "metadata": {
                "backup_id": backup_id,
                "establecimiento": cfg.get("establecimiento_nombre"),
                "codigo_deis": cfg.get("codigo_deis_minsal"),
                "fecha_generacion_iso": ahora.isoformat(),
                "origen": origen,
                "motivo": motivo,
                "ejecutado_por": actor_user.rut if actor_user else "SISTEMA_CRON_AUTOMATICO",
                "total_registros_respaldados": total_registros,
                "conteo_por_tabla": conteo_por_tabla,
                "cadena_dag_integra_al_respaldar": verif_dag["cadena_integra"],
                "ultimo_hash_dag": verif_dag["ultimo_hash_verificado"],
            },
            "configuracion_sistema": cfg,
            "datos": tablas_data,
        }

        contenido_json = json.dumps(payload_respaldo, indent=2, ensure_ascii=False, default=str)
        sha256_checksum = hashlib.sha256(contenido_json.encode("utf-8")).hexdigest()
        payload_respaldo["metadata"]["sha256_checksum"] = sha256_checksum

        contenido_final = json.dumps(payload_respaldo, indent=2, ensure_ascii=False, default=str)
        filepath.write_text(contenido_final, encoding="utf-8")
        size_bytes = filepath.stat().st_size

        # Rotación automática de respaldos antiguos según max_respaldos_retenidos
        max_ret = max(3, int(cfg.get("max_respaldos_retenidos", 15)))
        archivos = sorted(
            BACKUP_DIR.glob("respaldo_cesfam_*.json"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for antiguo in archivos[max_ret:]:
            try:
                antiguo.unlink()
            except OSError:
                pass

        AuditDAGService.registrar_evento(
            action_type="RESPALDO_PERIODICO_BD_CESFAM",
            entity_type="BackupSistema",
            entity_id=backup_id,
            actor_user=actor_user,
            ip_address=ip_address,
            payload={
                "backup_id": backup_id,
                "filename": filename,
                "size_bytes": size_bytes,
                "total_registros": total_registros,
                "sha256_checksum": sha256_checksum,
                "origen": origen,
                "motivo": motivo,
            },
        )

        return {
            "backup_id": backup_id,
            "filename": filename,
            "fecha_generacion": ahora.isoformat(),
            "size_bytes": size_bytes,
            "total_registros": total_registros,
            "sha256_checksum": sha256_checksum,
            "origen": origen,
            "motivo": motivo,
            "cadena_dag_integra": verif_dag["cadena_integra"],
        }

    @classmethod
    def listar_respaldos(cls) -> List[Dict[str, Any]]:
        cls.asegurar_directorio()
        archivos = sorted(
            BACKUP_DIR.glob("respaldo_cesfam_*.json"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        resultado: List[Dict[str, Any]] = []
        for path in archivos:
            try:
                stat = path.stat()
                raw = json.loads(path.read_text(encoding="utf-8"))
                meta = raw.get("metadata", {})
                resultado.append(
                    {
                        "backup_id": meta.get("backup_id", path.stem),
                        "filename": path.name,
                        "fecha_generacion": meta.get(
                            "fecha_generacion_iso",
                            datetime.fromtimestamp(stat.st_mtime).isoformat(),
                        ),
                        "size_bytes": stat.st_size,
                        "total_registros": meta.get("total_registros_respaldados", 0),
                        "sha256_checksum": meta.get("sha256_checksum", ""),
                        "origen": meta.get("origen", "AUTOMATICO"),
                        "motivo": meta.get("motivo", "Respaldo institucional"),
                        "ejecutado_por": meta.get("ejecutado_por", "SISTEMA"),
                    }
                )
            except Exception:
                continue
        return resultado

    @classmethod
    def obtener_ruta_respaldo_segura(cls, filename: str) -> Optional[Path]:
        cls.asegurar_directorio()
        limpio = Path(filename).name
        if not limpio.startswith("respaldo_cesfam_") or not limpio.endswith(".json"):
            return None
        candidato = (BACKUP_DIR / limpio).resolve()
        if candidato.parent != BACKUP_DIR.resolve() or not candidato.exists():
            return None
        return candidato
