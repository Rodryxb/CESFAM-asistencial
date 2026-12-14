"""
Servicio de Generación y Exportación de Reportes Institucionales en PDF y Excel (RF-16).
Genera documentos PDF nativos multipágina (`%PDF-1.4`) y planillas compatibles con Microsoft Excel
(CSV UTF-8 con BOM / `.xlsx` OpenXML) con datos dinámicos reales por cada tipo de reporte:
1. `inventario_fefo`: Inventario Bodega/Vitrina y Semáforo de Lotes FEFO.
2. `dispensaciones`: Historial de Dispensaciones GES/AUGE, Crónicos y Terceros Autorizados.
3. `libro_isp`: Libro Digital Oficial de Estupefacientes y Psicotrópicos (D.S. 404/405 ISP).
4. `prediccion_cenabast`: Sugerencias de Abastecimiento CENABAST (Predicción a 90 días).
5. `movimientos_kardex`: Historial completo de Movimientos de Inventario (RF-17).
6. `programas_salud`: Inscripciones y Cuotas GES/AUGE y Pacientes Crónicos (RF-10).
7. `indicadores_categorias`: Indicadores consolidados por Categoría y Producto (Alcance Reportes).
"""
import csv
import io
import zipfile
from typing import List, Tuple
from xml.sax.saxutils import escape as xml_escape

from django.db.models import Sum
from django.utils import timezone

from ..models import (
    CategoriaMedicamento,
    DetalleReposicionCarro,
    Dispensacion,
    InscripcionProgramaSalud,
    LibroControladoISP,
    Lote,
    Medicamento,
    MovimientoInventario,
    StockCarroClinico,
)
from .demand_prediction_service import DemandPredictionService


class ReportExportService:
    """Generador institucional de reportes exportables en PDF y Excel para el CESFAM."""

    TITULOS_REPORTE = {
        "inventario_fefo": "INVENTARIO BODEGA/VITRINA Y SEMAFORO DE LOTES FEFO",
        "dispensaciones": "HISTORIAL DE DISPENSACIONES Y RETIROS ASISTENCIALES",
        "libro_isp": "LIBRO DIGITAL OFICIAL DE ESTUPEFACIENTES Y PSICOTROPICOS (ISP)",
        "prediccion_cenabast": "PREDICCION DE DEMANDA A 90 DIAS Y ABASTECIMIENTO CENABAST",
        "movimientos_kardex": "HISTORIAL KARDEX DE MOVIMIENTOS DE INVENTARIO (RF-17)",
        "programas_salud": "CONTROL DE CUOTAS PROGRAMAS GES/AUGE Y PACIENTES CRONICOS",
        "indicadores_categorias": "INDICADORES DE GESTION POR CATEGORIA Y PRODUCTO",
        "carros_clinicos": "ESTADO, FALTANTES, VENCIMIENTOS Y CONSUMO DE CARROS CLINICOS",
    }

    @classmethod
    def construir_tabla_reporte(cls, tipo_reporte: str = "inventario_fefo") -> Tuple[str, List[str], List[List[str]]]:
        """Construye título, cabeceras y filas reales desde la base de datos según `tipo_reporte`."""
        tipo = (tipo_reporte or "inventario_fefo").lower().strip()
        titulo = cls.TITULOS_REPORTE.get(tipo, cls.TITULOS_REPORTE["inventario_fefo"])

        if tipo == "dispensaciones":
            headers = [
                "Folio Dispensacion",
                "Fecha",
                "Paciente RUT",
                "Paciente Nombre",
                "Tramo FONASA",
                "Medicamento",
                "Lote FEFO",
                "Cantidad",
                "Retiro Tercero",
                "Tercero RUT / Doc",
            ]
            rows = [
                [
                    d.codigo_dispensacion,
                    timezone.localtime(d.fecha_dispensacion).strftime("%Y-%m-%d %H:%M"),
                    d.paciente.rut,
                    d.paciente.nombre_completo,
                    f"FONASA {d.paciente.tramo_fonasa}",
                    f"{d.medicamento.nombre_generico} {d.medicamento.concentracion}",
                    d.lote.numero_lote,
                    str(d.cantidad_dispensada),
                    "SI" if d.es_retiro_tercero else "NO",
                    f"{d.tercero_rut} ({d.tercero_documento})" if d.es_retiro_tercero else "Titular",
                ]
                for d in Dispensacion.objects.select_related("paciente", "medicamento", "lote").all()
            ]
            return titulo, headers, rows

        if tipo == "libro_isp":
            headers = [
                "Folio Libro ISP",
                "Tipo Controlado",
                "Medicamento",
                "Lote",
                "Saldo Anterior",
                "Egreso",
                "Saldo Posterior",
                "Paciente RUT",
                "Q.F. Autorizador",
                "Firma SHA-256",
            ]
            rows = [
                [
                    reg.folio_libro_isp,
                    reg.tipo_controlado,
                    f"{reg.medicamento.nombre_generico} {reg.medicamento.concentracion}",
                    reg.lote.numero_lote,
                    str(reg.saldo_anterior_lote),
                    str(reg.cantidad_egresada),
                    str(reg.saldo_posterior_lote),
                    reg.paciente_rut,
                    f"{reg.quimico_farmaceutico.nombre_completo} ({reg.quimico_farmaceutico.rut})",
                    f"{reg.firma_electronica_qf_sha256[:16]}...",
                ]
                for reg in LibroControladoISP.objects.select_related(
                    "medicamento", "lote", "quimico_farmaceutico"
                ).all()
            ]
            return titulo, headers, rows

        if tipo == "prediccion_cenabast":
            reporte = DemandPredictionService.generar_reporte_prediccion_global(horizonte_dias=90)
            headers = [
                "Codigo CENABAST",
                "Medicamento",
                "Stock Habil Actual",
                "Demanda 90 Dias",
                "Autonomia (Dias)",
                "Nivel Riesgo",
                "Sugerencia Compra CENABAST",
            ]
            rows = [
                [
                    item["codigo_cenabast"],
                    f"{item['nombre_generico']} {item['concentracion']}",
                    str(item["inventario_actual"]["stock_util_total"]),
                    str(item["proyeccion_demanda_90_dias"]["demanda_total_proyectada_90_dias"]),
                    str(item["indicadores_riesgo_y_abastecimiento"]["dias_autonomia_estimados"]),
                    item["indicadores_riesgo_y_abastecimiento"]["nivel_riesgo_quiebre"],
                    str(
                        item["indicadores_riesgo_y_abastecimiento"][
                            "sugerencia_abastecimiento_cenabast_unidades"
                        ]
                    ),
                ]
                for item in reporte["predicciones_por_medicamento"]
            ]
            return titulo, headers, rows

        if tipo == "movimientos_kardex":
            headers = [
                "Fecha Movimiento",
                "Tipo Operacion",
                "Medicamento",
                "Lote",
                "Cantidad",
                "Origen",
                "Destino",
                "Saldo Bodega",
                "Saldo Vitrina",
                "Responsable",
                "Referencia",
            ]
            rows = [
                [
                    timezone.localtime(m.fecha_movimiento).strftime("%Y-%m-%d %H:%M"),
                    m.tipo_movimiento,
                    f"{m.medicamento.nombre_generico} {m.medicamento.concentracion}",
                    m.lote.numero_lote,
                    str(m.cantidad),
                    m.ubicacion_origen,
                    m.ubicacion_destino,
                    str(m.stock_bodega_resultante),
                    str(m.stock_vitrina_resultante),
                    m.usuario_responsable.nombre_completo,
                    m.referencia_operacion,
                ]
                for m in MovimientoInventario.objects.select_related(
                    "medicamento", "lote", "usuario_responsable"
                ).all()
            ]
            return titulo, headers, rows

        if tipo == "carros_clinicos":
            headers = [
                "Codigo Carro",
                "Tipo Carro",
                "Ubicacion",
                "Medicamento / Insumo",
                "Dotacion Estandar",
                "Stock Actual",
                "Faltante",
                "Lote Asignado",
                "Vencimiento (Dias)",
                "Consumo Acumulado",
                "Estado Alerta",
            ]
            consumos_qs = (
                DetalleReposicionCarro.objects.values("reposicion__carro_id", "medicamento_id")
                .annotate(total_consumido=Sum("cantidad_consumida"))
            )
            mapa_consumo = {
                (c["reposicion__carro_id"], c["medicamento_id"]): c["total_consumido"] or 0
                for c in consumos_qs
            }
            rows = []
            for st in StockCarroClinico.objects.select_related(
                "carro", "medicamento", "lote_asignado"
            ).filter(carro__activo=True):
                dias = st.lote_asignado.dias_para_vencer
                consumido = mapa_consumo.get((st.carro_id, st.medicamento_id), 0)
                alertas = []
                if st.diferencia_faltante > 0:
                    alertas.append(f"FALTANTE({st.diferencia_faltante})")
                if dias <= 0:
                    alertas.append("VENCIDO")
                elif dias <= 60:
                    alertas.append(f"POR_VENCER({dias}d)")
                estado_alerta = " + ".join(alertas) if alertas else "OK"
                rows.append(
                    [
                        st.carro.codigo_carro,
                        st.carro.tipo_carro,
                        st.carro.ubicacion_clinica,
                        f"{st.medicamento.nombre_generico} {st.medicamento.concentracion}",
                        str(st.cantidad_estandar),
                        str(st.cantidad_actual),
                        str(st.diferencia_faltante),
                        st.lote_asignado.numero_lote,
                        f"{st.lote_asignado.fecha_vencimiento.isoformat()} ({dias}d)",
                        str(consumido),
                        estado_alerta,
                    ]
                )
            return titulo, headers, rows

        if tipo == "programas_salud":
            headers = [
                "Paciente RUT",
                "Paciente Nombre",
                "Tramo",
                "Programa MINSAL",
                "Tipo",
                "Medicamento",
                "Dosis Mensual",
                "Cuotas Consumidas",
                "Cuotas Pendientes",
                "Proximo Retiro",
                "Estado",
            ]
            rows = [
                [
                    ins.paciente.rut,
                    ins.paciente.nombre_completo,
                    f"FONASA {ins.paciente.tramo_fonasa}",
                    ins.programa.nombre,
                    ins.programa.tipo_programa,
                    f"{ins.medicamento.nombre_generico} {ins.medicamento.concentracion}",
                    str(ins.dosis_mensual_unidades),
                    f"{ins.cuotas_consumidas}/{ins.cuotas_totales_autorizadas}",
                    str(ins.cuotas_pendientes),
                    ins.fecha_proximo_retiro.isoformat(),
                    ins.estado,
                ]
                for ins in InscripcionProgramaSalud.objects.select_related(
                    "paciente", "programa", "medicamento"
                ).all()
            ]
            return titulo, headers, rows

        if tipo == "indicadores_categorias":
            headers = [
                "Categoria Farmacologica",
                "Productos Activos",
                "Stock Bodega",
                "Stock Vitrina",
                "Stock Total",
                "Lotes por Vencer (<90d)",
                "Unidades Dispensadas",
            ]
            rows = []
            for cat in CategoriaMedicamento.objects.prefetch_related("medicamentos__lotes").all():
                meds_cat = list(cat.medicamentos.filter(activo=True))
                bod = sum(l.stock_bodega for med in meds_cat for l in med.lotes.all() if not l.esta_vencido)
                vit = sum(l.stock_vitrina for med in meds_cat for l in med.lotes.all() if not l.esta_vencido)
                por_vencer = sum(
                    1
                    for med in meds_cat
                    for l in med.lotes.all()
                    if 0 < l.dias_para_vencer <= 90 and l.stock_total > 0
                )
                disp = (
                    Dispensacion.objects.filter(medicamento__categoria=cat).aggregate(
                        total=Sum("cantidad_dispensada")
                    )["total"]
                    or 0
                )
                rows.append(
                    [
                        cat.nombre,
                        str(len(meds_cat)),
                        str(bod),
                        str(vit),
                        str(bod + vit),
                        str(por_vencer),
                        str(disp),
                    ]
                )
            # Anexar detalle por producto
            for med in Medicamento.objects.select_related("categoria").prefetch_related("lotes").filter(activo=True):
                bod = sum(l.stock_bodega for l in med.lotes.all() if not l.esta_vencido)
                vit = sum(l.stock_vitrina for l in med.lotes.all() if not l.esta_vencido)
                por_vencer = sum(1 for l in med.lotes.all() if 0 < l.dias_para_vencer <= 90 and l.stock_total > 0)
                disp = (
                    Dispensacion.objects.filter(medicamento=med).aggregate(
                        total=Sum("cantidad_dispensada")
                    )["total"]
                    or 0
                )
                rows.append(
                    [
                        f"[PRODUCTO] {med.nombre_generico} {med.concentracion} ({med.categoria.nombre})",
                        "1",
                        str(bod),
                        str(vit),
                        str(bod + vit),
                        str(por_vencer),
                        str(disp),
                    ]
                )
            return titulo, headers, rows

        # Default: inventario_fefo
        headers = [
            "Codigo CENABAST",
            "Medicamento",
            "Categoria",
            "Numero Lote",
            "Fecha Vencimiento",
            "Dias para Vencer",
            "Semaforo FEFO",
            "Estado Lote",
            "Stock Bodega",
            "Stock Vitrina",
            "Stock Total",
        ]
        rows = [
            [
                lote.medicamento.codigo_cenabast,
                f"{lote.medicamento.nombre_generico} {lote.medicamento.concentracion}",
                lote.medicamento.categoria.nombre,
                lote.numero_lote,
                lote.fecha_vencimiento.isoformat(),
                str(lote.dias_para_vencer),
                lote.semaforo_vencimiento,
                lote.estado_lote,
                str(lote.stock_bodega),
                str(lote.stock_vitrina),
                str(lote.stock_total),
            ]
            for lote in Lote.objects.select_related("medicamento", "medicamento__categoria").all()
        ]
        return titulo, headers, rows

    @classmethod
    def generar_excel_csv_bytes(cls, tipo_reporte: str = "inventario_fefo") -> bytes:
        """
        Genera una planilla estructurada compatible con Microsoft Excel (UTF-8 con BOM `\\ufeff`).
        """
        titulo, headers, rows = cls.construir_tabla_reporte(tipo_reporte)
        buffer = io.StringIO()
        buffer.write("\ufeff")
        writer = csv.writer(buffer, delimiter=";")

        ahora_str = timezone.localtime(timezone.now()).strftime("%Y-%m-%d %H:%M:%S")
        writer.writerow(["SISTEMA WEB DE GESTION - FARMACIA ASISTENCIAL UNIVERSITARIA (SALON DE PRACTICA)"])
        writer.writerow(["Reporte Oficial", titulo, "Fecha Generacion", ahora_str])
        writer.writerow(["Total Registros", len(rows), "Alcance", "Farmacia Docente y Simulador de Entrega"])
        writer.writerow([])
        writer.writerow(headers)
        for r in rows:
            writer.writerow(r)

        return buffer.getvalue().encode("utf-8")

    @classmethod
    def generar_xlsx_bytes(cls, tipo_reporte: str = "inventario_fefo") -> bytes:
        """
        Construye un libro nativo OpenXML `.xlsx` válido (sin librerías externas) para Microsoft Excel.
        """
        titulo, headers, rows = cls.construir_tabla_reporte(tipo_reporte)
        ahora_str = timezone.localtime(timezone.now()).strftime("%Y-%m-%d %H:%M:%S")

        todas_filas: List[List[str]] = [
            ["SISTEMA WEB DE GESTION - FARMACIA ASISTENCIAL UNIVERSITARIA (SALON DE PRACTICA)"],
            [f"REPORTE: {titulo}", f"EMISION: {ahora_str}", f"REGISTROS: {len(rows)}"],
            [],
            headers,
            *rows,
        ]

        def col_letter(idx: int) -> str:
            res = ""
            n = idx + 1
            while n > 0:
                n, rem = divmod(n - 1, 26)
                res = chr(65 + rem) + res
            return res

        sheet_rows_xml = []
        for r_idx, fila in enumerate(todas_filas, start=1):
            celdas = []
            for c_idx, val in enumerate(fila):
                ref = f"{col_letter(c_idx)}{r_idx}"
                txt = xml_escape(str(val))
                if str(val).isdigit() and r_idx > 4:
                    celdas.append(f'<c r="{ref}"><v>{txt}</v></c>')
                else:
                    celdas.append(f'<c r="{ref}" t="inlineStr"><is><t>{txt}</t></is></c>')
            sheet_rows_xml.append(f'<row r="{r_idx}">{"".join(celdas)}</row>')

        sheet_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f'<sheetData>{"".join(sheet_rows_xml)}</sheetData>'
            "</worksheet>"
        )
        workbook_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="Reporte Farmacia U" sheetId="1" r:id="rId1"/></sheets>'
            "</workbook>"
        )
        rels_root = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>"
        )
        rels_wb = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            "</Relationships>"
        )
        content_types = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
            '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            "</Types>"
        )

        mem = io.BytesIO()
        with zipfile.ZipFile(mem, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("[Content_Types].xml", content_types)
            zf.writestr("_rels/.rels", rels_root)
            zf.writestr("xl/workbook.xml", workbook_xml)
            zf.writestr("xl/_rels/workbook.xml.rels", rels_wb)
            zf.writestr("xl/worksheets/sheet1.xml", sheet_xml)
        return mem.getvalue()

    @classmethod
    def generar_pdf_bytes(cls, tipo_reporte: str = "inventario_fefo") -> bytes:
        """
        Construye un documento binario PDF 1.4 multipágina estándar (`%PDF-1.4`) renderizando
        específicamente las columnas y registros reales correspondientes a `tipo_reporte`.
        """
        titulo, headers, rows = cls.construir_tabla_reporte(tipo_reporte)
        ahora_str = timezone.localtime(timezone.now()).strftime("%Y-%m-%d %H:%M")

        encabezado_pagina = [
            "FARMACIA ASISTENCIAL UNIVERSITARIA - SALON DE PRACTICA CLINICA",
            "SISTEMA DE GESTION DE INVENTARIO Y SIMULADOR DE ENTREGA DE MEDICAMENTOS",
            f"REPORTE OFICIAL: {titulo}",
            f"EMISION: {ahora_str} | TOTAL REGISTROS AUDITADOS: {len(rows)}",
            "=" * 94,
            " | ".join(h[:16] for h in headers[:6]),
            "-" * 94,
        ]

        lineas_datos: List[str] = []
        if not rows:
            lineas_datos.append("Sin registros disponibles para el criterio consultado.")
        else:
            for idx, r in enumerate(rows, start=1):
                resumen_celdas = " | ".join(str(celda)[:20] for celda in r[:6])
                lineas_datos.append(f"{idx:03d}. {resumen_celdas}"[:105])

        lineas_datos.append("-" * 94)
        lineas_datos.append("Emitido bajo Norma Sanitaria ALCOA+ ISP y D.S. 404/405 - Laboratorio Docente.")

        filas_por_pagina = 40
        bloques_paginas = [
            lineas_datos[i : i + filas_por_pagina]
            for i in range(0, max(1, len(lineas_datos)), filas_por_pagina)
        ]

        # Objeto 1: Catalog, Objeto 2: Pages, Objeto 3: Font
        total_paginas = len(bloques_paginas)
        font_obj_id = 3
        next_obj_id = 4
        page_obj_ids: List[int] = []
        page_And_stream_objs: List[Tuple[int, bytes]] = []

        for num_pag, bloque in enumerate(bloques_paginas, start=1):
            page_id = next_obj_id
            content_id = next_obj_id + 1
            next_obj_id += 2
            page_obj_ids.append(page_id)

            lineas_pag = [
                *encabezado_pagina,
                *bloque,
                f"Pagina {num_pag} de {total_paginas}",
            ]
            contenido_stream = ["BT", "/F1 8.5 Tf", "32 760 Td", "13 TL"]
            for linea in lineas_pag:
                segura = (
                    linea.encode("ascii", "replace")
                    .decode("ascii")
                    .replace("\\", "\\\\")
                    .replace("(", "\\(")
                    .replace(")", "\\)")
                )
                contenido_stream.append(f"({segura}) Tj T*")
            contenido_stream.append("ET")
            stream_bytes = "\n".join(contenido_stream).encode("ascii")

            page_dict = (
                f"{page_id} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                f"/Contents {content_id} 0 R /Resources << /Font << /F1 {font_obj_id} 0 R >> >> >> endobj\n"
            ).encode("ascii")
            stream_obj = (
                f"{content_id} 0 obj << /Length {len(stream_bytes)} >> stream\n".encode("ascii")
                + stream_bytes
                + b"\nendstream endobj\n"
            )
            page_And_stream_objs.append((page_id, page_dict))
            page_And_stream_objs.append((content_id, stream_obj))

        kids_refs = " ".join(f"{pid} 0 R" for pid in page_obj_ids)
        objetos_ordenados: List[bytes] = [
            b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
            f"2 0 obj << /Type /Pages /Kids [{kids_refs}] /Count {total_paginas} >> endobj\n".encode("ascii"),
            b"3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Courier >> endobj\n",
            *[raw_bytes for _, raw_bytes in page_And_stream_objs],
        ]

        pdf = bytearray(b"%PDF-1.4\n")
        offsets = []
        for obj in objetos_ordenados:
            offsets.append(len(pdf))
            pdf.extend(obj)

        xref_pos = len(pdf)
        pdf.extend(f"xref\n0 {len(objetos_ordenados) + 1}\n0000000000 65535 f \n".encode("ascii"))
        for off in offsets:
            pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))

        pdf.extend(
            f"trailer << /Size {len(objetos_ordenados) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
                "ascii"
            )
        )
        return bytes(pdf)
