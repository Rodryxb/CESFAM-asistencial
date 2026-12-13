"""
Comando de administración Django `python manage.py backup_cesfam`:
Ejecuta el respaldo periódico automatizado de la base de datos híbrida del CESFAM
(RNF Disponibilidad: "Respaldo periódico de la información"), apto para ejecución
programada mediante Cron / Programador de Tareas de Windows.
"""
from django.core.management.base import BaseCommand
from core.services.backup_service import BackupAndConfigService


class Command(BaseCommand):
    help = (
        "Genera un respaldo periódico íntegro (con suma SHA-256 y registro en ImmutableAuditDAG) "
        "de la información operacional de la Farmacia Asistencial CESFAM."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--motivo",
            type=str,
            default="Respaldo periódico programado (Cron / RNF Disponibilidad)",
            help="Motivo o etiqueta descriptiva del respaldo.",
        )

    def handle(self, *args, **options):
        resultado = BackupAndConfigService.generar_respaldo_completo(
            motivo=options["motivo"],
            origen="CRON_AUTOMATICO_CLI",
            actor_user=None,
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"[OK] Respaldo CESFAM completado: {resultado['filename']} "
                f"({resultado['total_registros']} registros | {resultado['size_bytes']} bytes | "
                f"SHA-256: {resultado['sha256_checksum'][:16]}...)"
            )
        )
