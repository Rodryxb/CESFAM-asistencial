"""
Servicio de Negocio Crítico 1: Motor Automático FEFO (First Expired, First Out).

Responsabilidades:
1. Bloquear automáticamente cualquier lote cuya fecha de vencimiento haya expirado (`fecha_vencimiento <= hoy`).
2. Seleccionar siempre el lote hábil (`DISPONIBLE` y vigente `fecha_vencimiento > hoy`) más próximo a vencer
   (`ORDER BY fecha_vencimiento ASC, id ASC`).
3. Ejecutar dispensaciones a pacientes (incluyendo control de cuotas GES/Crónicos, trazabilidad de retiro
   por tercero autorizado con validación Módulo 11, y Libro Digital ISP para Estupefacientes/Psicotrópicos).
4. Ejecutar reposiciones de Carros Clínicos (Carro de Paro y Carro Unidosis) desde Bodega aplicando FEFO.
5. Registrar cada transición de inventario en `MovimientoInventario` y en el grafo inmutable `ImmutableAuditDAG`.
"""
import hashlib
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Dict, List, Optional, Tuple

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from ..models import (
    CarroClinico,
    DetalleReceta,
    DetalleReposicionCarro,
    Dispensacion,
    InscripcionProgramaSalud,
    LibroControladoISP,
    Lote,
    Medicamento,
    MovimientoInventario,
    Paciente,
    RecetaMedica,
    ReposicionCarro,
    StockCarroClinico,
    Usuario,
)
from ..validators import normalizar_rut_chileno, validar_rut_chileno
from .audit_dag_service import AuditDAGService


@dataclass
class AsignacionLoteFEFO:
    """Representa una asignación parcial o total de unidades desde un lote seleccionado por FEFO."""

    lote: Lote
    cantidad_asignada: int
    dias_para_vencer: int
    semaforo: str


class FEFOService:
    """Motor algorítmico FEFO (First Expired, First Out) para Farmacia Asistencial CESFAM."""

    @classmethod
    @transaction.atomic
    def sincronizar_y_bloquear_lotes_vencidos(
        cls,
        actor_user: Optional[Usuario] = None,
    ) -> List[Lote]:
        """
        Escanea el inventario y bloquea automáticamente todos los lotes cuya fecha de vencimiento
        sea menor o igual a la fecha actual (`fecha_vencimiento <= hoy`), cambiando su estado
        a `VENCIDO` y dejando constancia inmutable en `ImmutableAuditDAG`.
        """
        hoy = timezone.localdate()
        lotes_expirados = list(
            Lote.objects.select_for_update()
            .filter(fecha_vencimiento__lte=hoy)
            .exclude(estado_lote=Lote.EstadoLote.VENCIDO)
        )

        for lote in lotes_expirados:
            estado_anterior = lote.estado_lote
            lote.estado_lote = Lote.EstadoLote.VENCIDO
            lote.observaciones_qf = (
                f"{lote.observaciones_qf} | [BLOQUEO AUTOMÁTICO FEFO {hoy.isoformat()}: Lote vencido]"
            ).strip(" |")
            lote.save()

            AuditDAGService.registrar_evento(
                action_type="BLOQUEO_AUTOMATICO_LOTE_VENCIDO_FEFO",
                entity_type="Lote",
                entity_id=lote.numero_lote,
                actor_user=actor_user,
                payload={
                    "numero_lote": lote.numero_lote,
                    "medicamento": lote.medicamento.nombre_generico,
                    "codigo_cenabast": lote.medicamento.codigo_cenabast,
                    "fecha_vencimiento": lote.fecha_vencimiento.isoformat(),
                    "estado_anterior": estado_anterior,
                    "estado_nuevo": Lote.EstadoLote.VENCIDO,
                    "stock_bodega_inmovilizado": lote.stock_bodega,
                    "stock_vitrina_inmovilizado": lote.stock_vitrina,
                },
            )

        return lotes_expirados

    @classmethod
    def obtener_lotes_habiles_fefo(
        cls,
        medicamento: Medicamento,
        origen: str = "VITRINA",
        lock_for_update: bool = False,
    ) -> List[Lote]:
        """
        Retorna la lista de lotes hábiles para un medicamento ordenados estrictamente por FEFO
        (`fecha_vencimiento ASC, id ASC`), excluyendo lotes vencidos o bloqueados.
        """
        hoy = timezone.localdate()
        qs = Lote.objects.filter(
            medicamento=medicamento,
            estado_lote=Lote.EstadoLote.DISPONIBLE,
            fecha_vencimiento__gt=hoy,
        )
        if lock_for_update:
            qs = qs.select_for_update()

        if origen == "VITRINA":
            qs = qs.filter(stock_vitrina__gt=0)
        elif origen == "BODEGA":
            qs = qs.filter(stock_bodega__gt=0)
        else:
            qs = qs.filter(stock_bodega__gt=0) | qs.filter(stock_vitrina__gt=0)

        return list(qs.order_by("fecha_vencimiento", "id"))

    @classmethod
    def seleccionar_lotes_fefo(
        cls,
        *,
        medicamento: Medicamento,
        cantidad_requerida: int,
        origen: str = "VITRINA",
        lock_for_update: bool = False,
    ) -> List[AsignacionLoteFEFO]:
        """
        Algoritmo central FEFO:
        1. Sincroniza y bloquea cualquier lote vencido.
        2. Obtiene únicamente lotes con `estado_lote == 'DISPONIBLE'` y `fecha_vencimiento > hoy`.
        3. Ordena ascendentemente por `fecha_vencimiento` (el que vence antes sale primero).
        4. Asigna las unidades requeridas comenzando por el lote más próximo a vencer.
        5. Si el stock hábil total no cubre `cantidad_requerida`, lanza `ValidationError`
           impidiendo usar lotes vencidos.
        """
        if cantidad_requerida <= 0:
            raise ValidationError("La cantidad requerida para selección FEFO debe ser mayor a cero.")

        cls.sincronizar_y_bloquear_lotes_vencidos()

        lotes_habiles = cls.obtener_lotes_habiles_fefo(
            medicamento=medicamento,
            origen=origen,
            lock_for_update=lock_for_update,
        )

        asignaciones: List[AsignacionLoteFEFO] = []
        restante = cantidad_requerida

        for lote in lotes_habiles:
            disponible = lote.stock_vitrina if origen == "VITRINA" else lote.stock_bodega
            if disponible <= 0:
                continue

            tomar = min(restante, disponible)
            asignaciones.append(
                AsignacionLoteFEFO(
                    lote=lote,
                    cantidad_asignada=tomar,
                    dias_para_vencer=lote.dias_para_vencer,
                    semaforo=lote.semaforo_vencimiento,
                )
            )
            restante -= tomar
            if restante == 0:
                break

        if restante > 0:
            stock_habil_total = cantidad_requerida - restante
            lotes_vencidos_count = Lote.objects.filter(
                medicamento=medicamento,
                fecha_vencimiento__lte=timezone.localdate(),
            ).count()
            raise ValidationError(
                f"Stock hábil FEFO insuficiente en {origen} para '{medicamento.nombre_generico}': "
                f"se solicitaron {cantidad_requerida} unidades, pero solo existen {stock_habil_total} "
                f"unidades vigentes disponibles (Lotes vencidos bloqueados por FEFO: {lotes_vencidos_count})."
            )

        return asignaciones

    @classmethod
    @transaction.atomic
    def traspasar_bodega_a_vitrina_fefo(
        cls,
        *,
        medicamento: Medicamento,
        cantidad: int,
        usuario_responsable: Usuario,
        referencia: str = "TRASPASO-FEFO-INTERNO",
    ) -> List[MovimientoInventario]:
        """
        Abastece la Vitrina de Dispensación desde la Bodega Central seleccionando
        automáticamente el lote hábil más próximo a vencer (FEFO).
        """
        asignaciones = cls.seleccionar_lotes_fefo(
            medicamento=medicamento,
            cantidad_requerida=cantidad,
            origen="BODEGA",
            lock_for_update=True,
        )

        movimientos = []
        for item in asignaciones:
            lote = item.lote
            lote.stock_bodega -= item.cantidad_asignada
            lote.stock_vitrina += item.cantidad_asignada
            lote.save()

            mov = MovimientoInventario.objects.create(
                tipo_movimiento=MovimientoInventario.TipoMovimiento.TRASPASO_BODEGA_VITRINA,
                medicamento=medicamento,
                lote=lote,
                cantidad=item.cantidad_asignada,
                ubicacion_origen="BODEGA",
                ubicacion_destino="VITRINA",
                stock_bodega_resultante=lote.stock_bodega,
                stock_vitrina_resultante=lote.stock_vitrina,
                usuario_responsable=usuario_responsable,
                referencia_operacion=referencia,
            )
            movimientos.append(mov)

            AuditDAGService.registrar_evento(
                action_type="TRASPASO_BODEGA_VITRINA_FEFO",
                entity_type="Lote",
                entity_id=lote.numero_lote,
                actor_user=usuario_responsable,
                payload={
                    "medicamento": medicamento.nombre_generico,
                    "numero_lote": lote.numero_lote,
                    "fecha_vencimiento": lote.fecha_vencimiento.isoformat(),
                    "cantidad_traspasada": item.cantidad_asignada,
                    "stock_bodega_resultante": lote.stock_bodega,
                    "stock_vitrina_resultante": lote.stock_vitrina,
                },
            )
        return movimientos

    @classmethod
    @transaction.atomic
    def dispensar_medicamento_fefo(
        cls,
        *,
        receta: RecetaMedica,
        medicamento: Medicamento,
        cantidad_a_dispensar: int,
        usuario_dispensador: Usuario,
        usuario_autorizador_qf: Optional[Usuario] = None,
        inscripcion_programa: Optional[InscripcionProgramaSalud] = None,
        es_retiro_tercero: bool = False,
        tercero_nombre: str = "",
        tercero_rut: str = "",
        tercero_parentesco: str = "",
        tercero_telefono: str = "",
        tercero_documento: str = "",
        autorizacion_excepcional_qf: bool = False,
        motivo_autorizacion_qf: str = "",
        permitir_respaldo_bodega: bool = False,
        observaciones: str = "",
        ip_address: str = "127.0.0.1",
    ) -> List[Dispensacion]:
        """
        Ejecuta una dispensación asistencial aplicando el motor FEFO y todas las reglas
        sanitarias de salud pública con bloqueo transaccional de filas (`select_for_update`):
        - Bloquea `RecetaMedica` y valida vigencia / saldo para impedir doble despacho concurrente.
        - Si el fármaco es controlado (Estupefaciente/Psicotrópico), exige receta RETENIDA
          y autorización de un Químico Farmacéutico (QF), generando asiento en `LibroControladoISP`.
        - Si es retiro por tercero autorizado (RF-11 / Ley N° 20.584), valida RUT Módulo 11 del tercero.
        - Si corresponde a programa GES/AUGE o Crónicos (RF-10), valida cuota o exige
          `autorizacion_excepcional_qf=True` firmada por Q.F. para Retiro Anticipado.
        - Selecciona automáticamente el(los) lote(s) hábil(es) más próximo(s) a vencer (FEFO).
        - Registra cada evento en `ImmutableAuditDAG` (ALCOA+).
        """
        if cantidad_a_dispensar <= 0:
            raise ValidationError("La cantidad a dispensar debe ser mayor a cero.")

        receta = RecetaMedica.objects.select_for_update(of=("self",)).select_related(
            "paciente", "programa_salud"
        ).get(pk=receta.pk)

        if not receta.esta_vigente:
            raise ValidationError(
                f"La receta '{receta.folio_receta}' no se encuentra vigente o ya fue dispensada en su totalidad."
            )

        # Validación de rol del dispensador (solo Técnico en Farmacia, Químico Farmacéutico o Admin)
        if usuario_dispensador.codigo_rol not in ("TECNICO", "QF", "ADMIN"):
            raise ValidationError(
                f"El usuario '{usuario_dispensador.username}' con rol '{usuario_dispensador.codigo_rol}' "
                "no posee atribuciones para dispensar medicamentos."
            )

        # Validación estricta de Medicamento Controlado (Decreto 404/405 ISP)
        if medicamento.es_controlado:
            if receta.tipo_receta != RecetaMedica.TipoReceta.RETENIDA:
                raise ValidationError(
                    f"El medicamento controlado '{medicamento.nombre_generico}' ({medicamento.tipo_controlado}) "
                    "exige obligatoriamente una Receta Retenida."
                )
            if not usuario_autorizador_qf and usuario_dispensador.codigo_rol == "QF":
                usuario_autorizador_qf = usuario_dispensador
            if not usuario_autorizador_qf or usuario_autorizador_qf.codigo_rol != "QF":
                raise ValidationError(
                    f"La dispensación de '{medicamento.nombre_generico}' ({medicamento.tipo_controlado}) "
                    "requiere autorización explícita de un Químico Farmacéutico (QF)."
                )

        # Validación de Retiro por Tercero Autorizado (RF-11 / Ley N° 20.584)
        if es_retiro_tercero:
            if not tercero_nombre.strip() or not tercero_rut.strip() or not tercero_parentesco.strip():
                raise ValidationError(
                    "Para retiro por tercero autorizado es obligatorio indicar nombre, RUT y parentesco."
                )
            validar_rut_chileno(tercero_rut)
            tercero_rut = normalizar_rut_chileno(tercero_rut)

        # Validación y bloqueo de detalle de receta si existe
        detalle = DetalleReceta.objects.select_for_update().filter(
            receta=receta,
            medicamento=medicamento,
        ).first()
        if detalle and cantidad_a_dispensar > detalle.saldo_pendiente:
            raise ValidationError(
                f"La cantidad solicitada ({cantidad_a_dispensar}) excede el saldo pendiente de la receta "
                f"({detalle.saldo_pendiente} unidades)."
            )

        # Validación y descuento de cuota en Programa de Salud (GES/AUGE o Crónicos - RF-10)
        hoy = timezone.localdate()
        numero_cuota_aplicada = None
        if inscripcion_programa:
            inscripcion_programa = InscripcionProgramaSalud.objects.select_for_update(of=("self",)).select_related(
                "programa"
            ).get(pk=inscripcion_programa.pk)
        elif receta.programa_salud:
            inscripcion_programa = (
                InscripcionProgramaSalud.objects.select_for_update(of=("self",))
                .select_related("programa")
                .filter(
                    paciente=receta.paciente,
                    programa=receta.programa_salud,
                    medicamento=medicamento,
                    estado=InscripcionProgramaSalud.EstadoInscripcion.ACTIVA,
                )
                .first()
            )

        es_retiro_anticipado = False
        if inscripcion_programa:
            # Ventana asistencial APS MINSAL: hasta 7 días antes del vencimiento de cuota es retiro oportuno;
            # solicitar con más de 7 días de anticipación constituye Retiro Anticipado y exige visación Q.F.
            retiro_antes_de_fecha = bool(
                inscripcion_programa.fecha_ultimo_retiro
                and (inscripcion_programa.fecha_proximo_retiro - hoy).days > 7
            )
            sin_cuota_vigente = not inscripcion_programa.tiene_cuota_disponible

            if sin_cuota_vigente or retiro_antes_de_fecha:
                if not autorizacion_excepcional_qf:
                    motivo_bloqueo = (
                        f"El paciente {receta.paciente.nombre_completo} ya retiró su cuota mensual "
                        f"(próximo retiro programado: {inscripcion_programa.fecha_proximo_retiro.isoformat()})."
                        if retiro_antes_de_fecha and not sin_cuota_vigente
                        else f"El paciente {receta.paciente.nombre_completo} no posee cuotas disponibles "
                        f"en el programa '{inscripcion_programa.programa.nombre}'."
                    )
                    raise ValidationError(
                        f"{motivo_bloqueo} Requiere Autorización Excepcional del Químico Farmacéutico (Q.F.)."
                    )

                qf_excepcional = usuario_autorizador_qf or (
                    usuario_dispensador if usuario_dispensador.codigo_rol == "QF" else None
                )
                if not qf_excepcional or qf_excepcional.codigo_rol != "QF":
                    raise ValidationError(
                        "La Autorización Excepcional por Retiro Anticipado exige firma de un Químico Farmacéutico (QF)."
                    )
                usuario_autorizador_qf = qf_excepcional
                es_retiro_anticipado = True

                if not sin_cuota_vigente:
                    inscripcion_programa.cuotas_consumidas += 1
                    numero_cuota_aplicada = inscripcion_programa.cuotas_consumidas
                    inscripcion_programa.fecha_ultimo_retiro = hoy
                    inscripcion_programa.fecha_proximo_retiro = hoy + timedelta(
                        days=inscripcion_programa.programa.periodicidad_retiro_dias
                    )
                    if inscripcion_programa.cuotas_pendientes == 0:
                        inscripcion_programa.estado = InscripcionProgramaSalud.EstadoInscripcion.FINALIZADA
                    inscripcion_programa.save()

                AuditDAGService.registrar_evento(
                    action_type="AUTORIZACION_EXCEPCIONAL_RETIRO_ANTICIPADO_QF",
                    entity_type="RecetaMedica",
                    entity_id=receta.folio_receta,
                    actor_user=qf_excepcional,
                    ip_address=ip_address,
                    payload={
                        "folio_receta": receta.folio_receta,
                        "paciente_rut": receta.paciente.rut,
                        "paciente_nombre": receta.paciente.nombre_completo,
                        "medicamento": medicamento.nombre_generico,
                        "cantidad_autorizada": cantidad_a_dispensar,
                        "qf_autorizador_rut": qf_excepcional.rut,
                        "qf_autorizador_nombre": qf_excepcional.nombre_completo,
                        "motivo_autorizacion_qf": motivo_autorizacion_qf or "Contingencia clínica justificada por Q.F.",
                    },
                )
            else:
                inscripcion_programa.cuotas_consumidas += 1
                numero_cuota_aplicada = inscripcion_programa.cuotas_consumidas
                inscripcion_programa.fecha_ultimo_retiro = hoy
                inscripcion_programa.fecha_proximo_retiro = hoy + timedelta(
                    days=inscripcion_programa.programa.periodicidad_retiro_dias
                )
                if inscripcion_programa.cuotas_pendientes == 0:
                    inscripcion_programa.estado = InscripcionProgramaSalud.EstadoInscripcion.FINALIZADA
                inscripcion_programa.save()
        elif autorizacion_excepcional_qf:
            qf_excepcional = usuario_autorizador_qf or (
                usuario_dispensador if usuario_dispensador.codigo_rol == "QF" else None
            )
            if qf_excepcional:
                es_retiro_anticipado = True
                AuditDAGService.registrar_evento(
                    action_type="AUTORIZACION_EXCEPCIONAL_RETIRO_ANTICIPADO_QF",
                    entity_type="RecetaMedica",
                    entity_id=receta.folio_receta,
                    actor_user=qf_excepcional,
                    ip_address=ip_address,
                    payload={
                        "folio_receta": receta.folio_receta,
                        "paciente_rut": receta.paciente.rut,
                        "medicamento": medicamento.nombre_generico,
                        "cantidad_autorizada": cantidad_a_dispensar,
                        "motivo_autorizacion_qf": motivo_autorizacion_qf or "Retiro anticipado visado por Q.F.",
                    },
                )

        # Si se habilita respaldo automático desde Bodega y la Vitrina no alcanza, traspasar bajo FEFO primero
        if permitir_respaldo_bodega:
            cls.sincronizar_y_bloquear_lotes_vencidos(actor_user=usuario_dispensador)
            lotes_vit = cls.obtener_lotes_habiles_fefo(medicamento=medicamento, origen="VITRINA", lock_for_update=True)
            stock_vit_actual = sum(l.stock_vitrina for l in lotes_vit)
            if stock_vit_actual < cantidad_a_dispensar:
                faltante_vit = cantidad_a_dispensar - stock_vit_actual
                cls.traspasar_bodega_a_vitrina_fefo(
                    medicamento=medicamento,
                    cantidad=faltante_vit,
                    usuario_responsable=usuario_dispensador,
                    referencia=f"ABAST-AUTO-VIT-{receta.folio_receta}"[:60],
                )

        # Selección automática de lote(s) mediante motor FEFO desde Vitrina con bloqueo de fila
        asignaciones = cls.seleccionar_lotes_fefo(
            medicamento=medicamento,
            cantidad_requerida=cantidad_a_dispensar,
            origen="VITRINA",
            lock_for_update=True,
        )

        dispensaciones_creadas: List[Dispensacion] = []
        timestamp_str = timezone.now().strftime("%Y%m%d%H%M%S")
        sufijo_unico = uuid.uuid4().hex[:4].upper()

        for idx, item in enumerate(asignaciones, start=1):
            lote = item.lote
            if lote.stock_vitrina < item.cantidad_asignada:
                raise ValidationError(
                    f"Conflicto de concurrencia: stock insuficiente en lote {lote.numero_lote}."
                )
            saldo_anterior_lote = lote.stock_total
            lote.stock_vitrina -= item.cantidad_asignada
            lote.save()
            saldo_posterior_lote = lote.stock_total

            codigo_disp = f"DISP-{timestamp_str}-{receta.id}-{idx}-{sufijo_unico}"[:40]
            dispensacion = Dispensacion.objects.create(
                codigo_dispensacion=codigo_disp,
                receta=receta,
                detalle_receta=detalle,
                paciente=receta.paciente,
                medicamento=medicamento,
                lote=lote,
                inscripcion_programa=inscripcion_programa,
                usuario_dispensador=usuario_dispensador,
                usuario_autorizador_qf=usuario_autorizador_qf,
                cantidad_dispensada=item.cantidad_asignada,
                numero_cuota_aplicada=numero_cuota_aplicada,
                es_retiro_tercero=es_retiro_tercero,
                tercero_nombre=tercero_nombre,
                tercero_rut=tercero_rut,
                tercero_parentesco=tercero_parentesco,
                tercero_telefono=tercero_telefono,
                tercero_documento=tercero_documento,
                autorizacion_excepcional_qf=es_retiro_anticipado or autorizacion_excepcional_qf,
                motivo_autorizacion_qf=motivo_autorizacion_qf if (es_retiro_anticipado or autorizacion_excepcional_qf) else "",
                observaciones=observaciones,
            )
            dispensaciones_creadas.append(dispensacion)

            # Registro en MovimientoInventario (RF-17)
            MovimientoInventario.objects.create(
                tipo_movimiento=MovimientoInventario.TipoMovimiento.DISPENSACION_PACIENTE,
                medicamento=medicamento,
                lote=lote,
                cantidad=item.cantidad_asignada,
                ubicacion_origen="VITRINA",
                ubicacion_destino=f"PACIENTE:{receta.paciente.rut}",
                stock_bodega_resultante=lote.stock_bodega,
                stock_vitrina_resultante=lote.stock_vitrina,
                usuario_responsable=usuario_dispensador,
                referencia_operacion=codigo_disp,
            )

            # Si es medicamento controlado (Estupefaciente / Psicotrópico), registrar en Libro Digital ISP
            folio_isp_creado = None
            if medicamento.es_controlado and usuario_autorizador_qf:
                folio_isp_creado = f"ISP-{medicamento.tipo_controlado[:4]}-{timestamp_str}-{idx}-{sufijo_unico}"[:40]
                firma_qf = hashlib.sha256(
                    f"{folio_isp_creado}|{usuario_autorizador_qf.rut}|{lote.numero_lote}|{item.cantidad_asignada}".encode(
                        "utf-8"
                    )
                ).hexdigest()
                LibroControladoISP.objects.create(
                    folio_libro_isp=folio_isp_creado,
                    dispensacion=dispensacion,
                    medicamento=medicamento,
                    lote=lote,
                    receta_retenida=receta,
                    quimico_farmaceutico=usuario_autorizador_qf,
                    tipo_controlado=medicamento.tipo_controlado,
                    saldo_anterior_lote=saldo_anterior_lote,
                    cantidad_egresada=item.cantidad_asignada,
                    saldo_posterior_lote=saldo_posterior_lote,
                    paciente_rut=receta.paciente.rut,
                    medico_prescriptor_rut=receta.medico_prescriptor_rut,
                    firma_electronica_qf_sha256=firma_qf,
                )

            # Registro Inmutable en el DAG de Auditoría ALCOA+ (Criterio 2.1.4.9)
            AuditDAGService.registrar_evento(
                action_type=(
                    "DISPENSACION_CONTROLADO_ISP_FEFO"
                    if medicamento.es_controlado
                    else (
                        "DISPENSACION_TERCERO_AUTORIZADO_FEFO"
                        if es_retiro_tercero
                        else "DISPENSACION_ASISTENCIAL_FEFO"
                    )
                ),
                entity_type="Dispensacion",
                entity_id=codigo_disp,
                actor_user=usuario_dispensador,
                ip_address=ip_address,
                payload={
                    "codigo_dispensacion": codigo_disp,
                    "folio_receta": receta.folio_receta,
                    "folio_archivo_retenida": receta.folio_archivo_retenida or None,
                    "folio_libro_isp": folio_isp_creado,
                    "tipo_receta": receta.tipo_receta,
                    "paciente_rut": receta.paciente.rut,
                    "paciente_nombre": receta.paciente.nombre_completo,
                    "tramo_fonasa": receta.paciente.tramo_fonasa,
                    "medicamento_codigo_cenabast": medicamento.codigo_cenabast,
                    "medicamento_nombre": medicamento.nombre_generico,
                    "es_controlado_isp": medicamento.es_controlado,
                    "tipo_controlado": medicamento.tipo_controlado,
                    "lote_seleccionado_fefo": lote.numero_lote,
                    "lote_fecha_vencimiento": lote.fecha_vencimiento.isoformat(),
                    "lote_semaforo": item.semaforo,
                    "cantidad_dispensada": item.cantidad_asignada,
                    "stock_vitrina_antes": lote.stock_vitrina + item.cantidad_asignada,
                    "stock_vitrina_despues": lote.stock_vitrina,
                    "programa_salud": (
                        inscripcion_programa.programa.codigo_minsal if inscripcion_programa else None
                    ),
                    "numero_cuota_aplicada": numero_cuota_aplicada,
                    "autorizacion_excepcional_qf": es_retiro_anticipado or autorizacion_excepcional_qf,
                    "motivo_autorizacion_qf": motivo_autorizacion_qf if (es_retiro_anticipado or autorizacion_excepcional_qf) else None,
                    "retiro_tercero": {
                        "es_retiro_tercero": es_retiro_tercero,
                        "tercero_rut": tercero_rut if es_retiro_tercero else None,
                        "tercero_nombre": tercero_nombre if es_retiro_tercero else None,
                        "tercero_parentesco": tercero_parentesco if es_retiro_tercero else None,
                        "tercero_documento": tercero_documento if es_retiro_tercero else None,
                    },
                    "autorizador_qf_rut": (
                        usuario_autorizador_qf.rut if usuario_autorizador_qf else None
                    ),
                },
            )

        if detalle:
            detalle.cantidad_dispensada += cantidad_a_dispensar
            detalle.save()
            # Actualizar estado general de la receta
            todos_los_detalles = list(receta.detalles.all())
            if all(d.saldo_pendiente == 0 for d in todos_los_detalles):
                receta.estado = RecetaMedica.EstadoReceta.DISPENSADA_TOTAL
            else:
                receta.estado = RecetaMedica.EstadoReceta.DISPENSADA_PARCIAL
            receta.save()

        return dispensaciones_creadas

    @classmethod
    @transaction.atomic
    def registrar_consumo_carro_clinico(
        cls,
        *,
        carro: CarroClinico,
        usuario_operador: Usuario,
        items_consumidos: List[Dict[str, int]],
        motivo_consumo: str = "Consumo clínico en urgencia / turno",
        ip_address: str = "127.0.0.1",
    ) -> ReposicionCarro:
        """
        Registra de forma atómica el consumo clínico en urgencia o turno sobre Carro de Paro (RF-12)
        o Carro Unidosis (RF-13):
        - Bloquea `CarroClinico` y `StockCarroClinico` con `select_for_update()`.
        - Impide stock negativo en el carro.
        - Descuenta unidades físicas del carro, cambia el sello a `ABIERTO-URGENCIA` y estado a `PENDIENTE_REPOSICION`.
        - Genera automáticamente la orden `ReposicionCarro` (`SOLICITADA`) para Farmacia.
        - Registra trazabilidad inmutable en `ImmutableAuditDAG` (ALCOA+).
        """
        if usuario_operador.codigo_rol not in ("CLINICO", "TECNICO", "QF", "ADMIN"):
            raise ValidationError("No posee permisos para registrar consumos en carros clínicos.")

        if not items_consumidos:
            raise ValidationError("Debe indicar al menos un medicamento consumido del carro clínico.")

        carro = CarroClinico.objects.select_for_update().get(pk=carro.pk)
        sufijo = uuid.uuid4().hex[:4].upper()
        codigo_sol = f"REP-{carro.codigo_carro}-{timezone.now().strftime('%Y%m%d%H%M%S')}-{sufijo}"[:40]

        reposicion = ReposicionCarro.objects.create(
            codigo_solicitud=codigo_sol,
            carro=carro,
            solicitado_por=usuario_operador,
            motivo_consumo=motivo_consumo,
            estado=ReposicionCarro.EstadoReposicion.SOLICITADA,
        )

        resumen_consumos = []
        for item in items_consumidos:
            med_id = item.get("medicamento_id")
            cantidad = int(item.get("cantidad_consumida") or item.get("cantidad") or 0)
            if cantidad <= 0:
                raise ValidationError("La cantidad consumida en el carro debe ser mayor a cero.")

            medicamento = Medicamento.objects.get(pk=med_id)
            dotacion = (
                StockCarroClinico.objects.select_for_update()
                .filter(carro=carro, medicamento=medicamento)
                .first()
            )
            if not dotacion:
                raise ValidationError(
                    f"El medicamento '{medicamento.nombre_generico}' no forma parte de la dotación del carro '{carro.codigo_carro}'."
                )
            if dotacion.cantidad_actual < cantidad:
                raise ValidationError(
                    f"Stock insuficiente en el carro '{carro.codigo_carro}' para '{medicamento.nombre_generico}': "
                    f"disponible {dotacion.cantidad_actual}, solicitado descontar {cantidad}."
                )

            stock_antes = dotacion.cantidad_actual
            dotacion.cantidad_actual -= cantidad
            dotacion.save()

            cantidad_a_reponer = max(cantidad, dotacion.diferencia_faltante)
            DetalleReposicionCarro.objects.create(
                reposicion=reposicion,
                medicamento=medicamento,
                cantidad_consumida=cantidad,
                cantidad_solicitada=cantidad_a_reponer,
            )
            resumen_consumos.append(
                {
                    "medicamento_id": medicamento.id,
                    "medicamento": medicamento.nombre_generico,
                    "cantidad_consumida": cantidad,
                    "stock_carro_antes": stock_antes,
                    "stock_carro_despues": dotacion.cantidad_actual,
                    "cantidad_solicitada_reponer": cantidad_a_reponer,
                }
            )

        carro.estado = CarroClinico.EstadoCarro.PENDIENTE_REPOSICION
        carro.codigo_sello_seguridad = "ABIERTO-URGENCIA"
        carro.ultima_revision = timezone.now()
        carro.save()

        AuditDAGService.registrar_evento(
            action_type="CONSUMO_URGENCIA_CARRO_CLINICO",
            entity_type="CarroClinico",
            entity_id=carro.codigo_carro,
            actor_user=usuario_operador,
            ip_address=ip_address,
            payload={
                "carro_codigo": carro.codigo_carro,
                "tipo_carro": carro.tipo_carro,
                "codigo_solicitud_generada": codigo_sol,
                "motivo_consumo": motivo_consumo,
                "items_consumidos": resumen_consumos,
            },
        )
        return reposicion

    @classmethod
    @transaction.atomic
    def aprobar_y_ejecutar_reposicion_carro_fefo(
        cls,
        *,
        reposicion: ReposicionCarro,
        usuario_ejecutor: Usuario,
        nuevo_sello_seguridad: str,
        cantidades_autorizadas: Optional[Dict[int, int]] = None,
        observaciones_aprobacion: str = "",
        ip_address: str = "127.0.0.1",
    ) -> ReposicionCarro:
        """
        Ejecuta la aprobación de una solicitud de reposición de Carro Clínico (Carro de Paro
        o Carro Unidosis - Historia de Usuario 2 / RF-14), bloqueando la solicitud con `select_for_update`
        para impedir doble aprobación concurrente, permitiendo controlar diferencias de stock
        entre lo solicitado y lo efectivamente autorizado/repuesto, descontando desde Bodega el lote
        hábil más próximo a vencer (FEFO) y actualizando el stock del carro.
        """
        reposicion = ReposicionCarro.objects.select_for_update(of=("self",)).select_related(
            "solicitado_por"
        ).get(pk=reposicion.pk)

        if reposicion.estado != ReposicionCarro.EstadoReposicion.SOLICITADA:
            raise ValidationError(
                f"La solicitud de reposición '{reposicion.codigo_solicitud}' ya fue procesada ({reposicion.estado})."
            )

        if usuario_ejecutor.codigo_rol not in ("TECNICO", "QF", "ADMIN"):
            raise ValidationError(
                "Solo un Técnico en Farmacia o Químico Farmacéutico puede aprobar y ejecutar reposiciones de carros."
            )

        carro = CarroClinico.objects.select_for_update().get(pk=reposicion.carro_id)
        mapa_autorizadas = cantidades_autorizadas or {}

        for detalle in reposicion.detalles.select_for_update(of=("self",)).select_related("medicamento").all():
            override_val = mapa_autorizadas.get(
                detalle.medicamento_id,
                mapa_autorizadas.get(str(detalle.medicamento_id), detalle.cantidad_solicitada),
            )
            cantidad_efectiva = max(0, int(override_val))
            if cantidad_efectiva == 0:
                detalle.cantidad_repuesta = 0
                detalle.save()
                continue

            asignaciones = cls.seleccionar_lotes_fefo(
                medicamento=detalle.medicamento,
                cantidad_requerida=cantidad_efectiva,
                origen="BODEGA",
                lock_for_update=True,
            )

            lote_principal = asignaciones[0].lote
            for item in asignaciones:
                lote = item.lote
                if lote.stock_bodega < item.cantidad_asignada:
                    raise ValidationError(
                        f"Conflicto de concurrencia en Bodega para lote '{lote.numero_lote}'."
                    )
                lote.stock_bodega -= item.cantidad_asignada
                lote.save()

                MovimientoInventario.objects.create(
                    tipo_movimiento=MovimientoInventario.TipoMovimiento.REPOSICION_CARRO,
                    medicamento=detalle.medicamento,
                    lote=lote,
                    cantidad=item.cantidad_asignada,
                    ubicacion_origen="BODEGA",
                    ubicacion_destino=f"CARRO:{carro.codigo_carro}",
                    stock_bodega_resultante=lote.stock_bodega,
                    stock_vitrina_resultante=lote.stock_vitrina,
                    usuario_responsable=usuario_ejecutor,
                    referencia_operacion=reposicion.codigo_solicitud,
                )

            detalle.cantidad_repuesta = cantidad_efectiva
            detalle.lote_origen_fefo = lote_principal
            detalle.save()

            dotacion, _ = StockCarroClinico.objects.select_for_update().get_or_create(
                carro=carro,
                medicamento=detalle.medicamento,
                defaults={
                    "lote_asignado": lote_principal,
                    "cantidad_estandar": detalle.cantidad_solicitada,
                    "cantidad_actual": 0,
                },
            )
            dotacion.lote_asignado = lote_principal
            dotacion.cantidad_actual += detalle.cantidad_repuesta
            dotacion.save()

        reposicion.aprobado_por = usuario_ejecutor
        reposicion.estado = ReposicionCarro.EstadoReposicion.APROBADA_EJECUTADA
        reposicion.nuevo_sello_seguridad = nuevo_sello_seguridad
        reposicion.fecha_ejecucion = timezone.now()
        if observaciones_aprobacion:
            reposicion.observaciones = observaciones_aprobacion
        reposicion.save()

        carro.codigo_sello_seguridad = nuevo_sello_seguridad
        carro.estado = CarroClinico.EstadoCarro.SELLADO_OPERATIVO
        carro.ultima_revision = timezone.now()
        carro.save()

        AuditDAGService.registrar_evento(
            action_type="REPOSICION_CARRO_CLINICO_FEFO",
            entity_type="ReposicionCarro",
            entity_id=reposicion.codigo_solicitud,
            actor_user=usuario_ejecutor,
            ip_address=ip_address,
            payload={
                "codigo_solicitud": reposicion.codigo_solicitud,
                "carro_codigo": carro.codigo_carro,
                "tipo_carro": carro.tipo_carro,
                "solicitado_por_rut": reposicion.solicitado_por.rut,
                "aprobado_por_rut": usuario_ejecutor.rut,
                "nuevo_sello_seguridad": nuevo_sello_seguridad,
                "observaciones": reposicion.observaciones or None,
                "items_repuestos": [
                    {
                        "medicamento": d.medicamento.nombre_generico,
                        "cantidad_solicitada": d.cantidad_solicitada,
                        "cantidad_repuesta": d.cantidad_repuesta,
                        "diferencia_stock": d.cantidad_solicitada - d.cantidad_repuesta,
                        "lote_fefo_asignado": (
                            d.lote_origen_fefo.numero_lote if d.lote_origen_fefo else None
                        ),
                    }
                    for d in reposicion.detalles.select_related("medicamento", "lote_origen_fefo")
                ],
            },
        )
        return reposicion

    @classmethod
    @transaction.atomic
    def registrar_baja_o_devolucion_lote(
        cls,
        *,
        lote: Lote,
        usuario_responsable: Usuario,
        tipo_accion: str = "BAJA_VENCIMIENTO",
        observacion: str = "",
        ip_address: str = "127.0.0.1",
    ) -> Dict[str, object]:
        """
        Ejecuta de forma atómica (`select_for_update`) la baja sanitaria por vencimiento/cuarentena
        o la devolución/canje a CENABAST de un lote (RF-05 / RF-07 / HU-3):
        - Impide procesar lotes sin existencias o duplicar bajas.
        - Inmoviliza y descuenta a cero `stock_bodega` y `stock_vitrina`.
        - Genera el asiento en `MovimientoInventario` (`BAJA_O_DEVOLUCION`) y nodo `ImmutableAuditDAG`.
        """
        if usuario_responsable.codigo_rol not in ("QF", "TECNICO", "ADMIN"):
            raise ValidationError(
                "Solo personal de Farmacia (Q.F., Técnico o Admin) puede registrar bajas o devoluciones de lotes."
            )

        lote_locked = Lote.objects.select_for_update(of=("self",)).select_related("medicamento").get(pk=lote.pk)
        if lote_locked.stock_total <= 0:
            raise ValidationError(
                f"El lote '{lote_locked.numero_lote}' ya no posee unidades físicas disponibles para dar de baja."
            )

        accion_norm = tipo_accion.upper().strip()
        if accion_norm in ("DEVOLUCION_PROVEEDOR", "EN_DEVOLUCION"):
            nuevo_estado = Lote.EstadoLote.EN_DEVOLUCION
            prefijo_folio = "DEV-CEN"
            destino = "CENABAST_DEVOLUCION"
            dag_action = "DEVOLUCION_CENABAST_LOTE_FEFO"
        elif accion_norm == "PARA_DONACION":
            nuevo_estado = Lote.EstadoLote.PARA_DONACION
            prefijo_folio = "DON-APS"
            destino = "RED_APS_DONACION"
            dag_action = "DONACION_RED_APS_LOTE_FEFO"
        else:
            nuevo_estado = Lote.EstadoLote.VENCIDO if lote_locked.esta_vencido else Lote.EstadoLote.CUARENTENA
            prefijo_folio = "ACTA-ISP"
            destino = "CUARENTENA_MERMA_ISP"
            dag_action = "BAJA_SANITARIA_LOTE_ISP"

        stock_bod_antes = lote_locked.stock_bodega
        stock_vit_antes = lote_locked.stock_vitrina
        unidades_retiradas = lote_locked.stock_total
        estado_anterior = lote_locked.estado_lote

        sufijo = uuid.uuid4().hex[:4].upper()
        folio_acta = f"{prefijo_folio}-{timezone.now().strftime('%Y%m%d%H%M%S')}-{sufijo}"[:40]

        detalle_obs = observacion.strip() or (
            "Devolución preventiva a CENABAST"
            if nuevo_estado == Lote.EstadoLote.EN_DEVOLUCION
            else "Baja sanitaria / envío a cuarentena ISP"
        )
        lote_locked.stock_bodega = 0
        lote_locked.stock_vitrina = 0
        lote_locked.estado_lote = nuevo_estado
        lote_locked.observaciones_qf = (
            f"{lote_locked.observaciones_qf} | [{folio_acta}: {detalle_obs}]"
        ).strip(" |")
        lote_locked.save()

        movimiento = MovimientoInventario.objects.create(
            tipo_movimiento=MovimientoInventario.TipoMovimiento.BAJA_O_DEVOLUCION,
            medicamento=lote_locked.medicamento,
            lote=lote_locked,
            cantidad=unidades_retiradas,
            ubicacion_origen="BODEGA_VITRINA",
            ubicacion_destino=destino,
            stock_bodega_resultante=0,
            stock_vitrina_resultante=0,
            usuario_responsable=usuario_responsable,
            referencia_operacion=folio_acta,
        )

        AuditDAGService.registrar_evento(
            action_type=dag_action,
            entity_type="Lote",
            entity_id=lote_locked.numero_lote,
            actor_user=usuario_responsable,
            ip_address=ip_address,
            payload={
                "folio_acta": folio_acta,
                "numero_lote": lote_locked.numero_lote,
                "medicamento": lote_locked.medicamento.nombre_generico,
                "codigo_cenabast": lote_locked.medicamento.codigo_cenabast,
                "fecha_vencimiento": lote_locked.fecha_vencimiento.isoformat(),
                "estado_anterior": estado_anterior,
                "estado_nuevo": nuevo_estado,
                "stock_bodega_retirado": stock_bod_antes,
                "stock_vitrina_retirado": stock_vit_antes,
                "unidades_totales_retiradas": unidades_retiradas,
                "observacion": detalle_obs,
            },
        )

        return {
            "folio_acta": folio_acta,
            "unidades_retiradas": unidades_retiradas,
            "lote": lote_locked,
            "movimiento": movimiento,
        }
