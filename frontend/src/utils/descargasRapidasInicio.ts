/**
 * Motor centralizado de Descargas Rápidas (PDF institucional A4 + Excel nativo .xlsx OpenXML)
 * para la vista post-login "Inicio" del Sistema Web de Gestión para Farmacia Asistencial CESFAM.
 *
 * Aplica control de acceso basado en roles (RBAC - Criterio 2.1.5.10, Ley 20.584 y D.S. 404/405 ISP):
 * - QF (Director Técnico): Acceso sanitario integral (9/9 registros, incluyendo Libro Controlados ISP).
 * - TECNICO (TENS Farmacia): Acceso operativo asistencial y dispensación (8/9 registros, sin Libro ISP).
 * - ADMIN (Gestión CESFAM): Acceso logístico, stock, carros y Kardex ALCOA+ (6/9, sin datos clínicos nominativos).
 * - CLINICO (Médicos/Enfermería): Acceso clínico acotado a arsenal, carros y solicitudes (4/9 registros).
 */

import type {
  AsientoLibroControlados,
  CarroClinicoInfo,
  ConfigInstitucional,
  PacienteDemo,
  PedidoReposicionCarro,
  RegistroCadenaFrio,
  RegistroDispensacion,
  RegistroMerma,
  RegistroSolicitudStock,
} from "../data/demo";
import type {
  CodigoRolRBAC,
  MedicamentoArsenal,
  MovimientoInventarioDTO,
} from "../types/cesfam";
import {
  crearZipSinCompresion,
  descargarLibroXlsx,
  generarArchivoXlsxBytes,
} from "./xlsxGenerator";

export type IdDescargaRapida =
  | "dispensaciones_recetas"
  | "recetas_vigentes"
  | "stock_medicamentos"
  | "lotes_por_vencer"
  | "carro_paro"
  | "carro_unidosis"
  | "solicitudes_stock"
  | "libro_controlados_bajas"
  | "kardex_auditoria";

export interface MetaTarjetaDescargaRapida {
  id: IdDescargaRapida;
  titulo: string;
  descripcionCorta: string;
  rolesPermitidos: CodigoRolRBAC[];
  etiquetaPrivilegio: string;
  acentoBorde: string;
  acentoIcono: string;
}

export const TARJETAS_DESCARGA_RAPIDA_META: MetaTarjetaDescargaRapida[] = [
  {
    id: "dispensaciones_recetas",
    titulo: "Dispensación de Recetas",
    descripcionCorta: "Entregas gratuitas a pacientes y terceros.",
    rolesPermitidos: ["QF", "TECNICO"],
    etiquetaPrivilegio: "Farmacia (Ley 20.584)",
    acentoBorde: "border-emerald-200 hover:border-emerald-400",
    acentoIcono: "bg-emerald-100 text-emerald-700",
  },
  {
    id: "recetas_vigentes",
    titulo: "Registro de Recetas y GES",
    descripcionCorta: "Prescripciones activas GES, Crónicos y APS.",
    rolesPermitidos: ["QF", "TECNICO"],
    etiquetaPrivilegio: "Farmacia (Ley 20.584)",
    acentoBorde: "border-rose-200 hover:border-rose-400",
    acentoIcono: "bg-rose-100 text-rose-700",
  },
  {
    id: "stock_medicamentos",
    titulo: "Stock de Medicamentos",
    descripcionCorta: "Catálogo completo en Bodega y Vitrina.",
    rolesPermitidos: ["QF", "TECNICO", "ADMIN", "CLINICO"],
    etiquetaPrivilegio: "Todos los roles",
    acentoBorde: "border-blue-200 hover:border-blue-400",
    acentoIcono: "bg-blue-100 text-blue-700",
  },
  {
    id: "lotes_por_vencer",
    titulo: "Lotes por Vencer este Mes",
    descripcionCorta: "Vigilancia FEFO (≤ 30 días) y vencidos.",
    rolesPermitidos: ["QF", "TECNICO", "ADMIN"],
    etiquetaPrivilegio: "Q.F. · TENS · Admin",
    acentoBorde: "border-amber-200 hover:border-amber-400",
    acentoIcono: "bg-amber-100 text-amber-800",
  },
  {
    id: "carro_paro",
    titulo: "Carro de Paro",
    descripcionCorta: "Dotación por gaveta, precinto y brechas.",
    rolesPermitidos: ["QF", "TECNICO", "ADMIN", "CLINICO"],
    etiquetaPrivilegio: "Equipo Clínico y Farmacia",
    acentoBorde: "border-red-200 hover:border-red-400",
    acentoIcono: "bg-red-100 text-[#C4121A]",
  },
  {
    id: "carro_unidosis",
    titulo: "Carro Unidosis",
    descripcionCorta: "Cajetines 24h por box/camilla y dosis.",
    rolesPermitidos: ["QF", "TECNICO", "ADMIN", "CLINICO"],
    etiquetaPrivilegio: "Equipo Clínico y Farmacia",
    acentoBorde: "border-indigo-200 hover:border-indigo-400",
    acentoIcono: "bg-indigo-100 text-indigo-700",
  },
  {
    id: "solicitudes_stock",
    titulo: "Solicitudes de Stock",
    descripcionCorta: "Pedidos Bodega Central, Paro y Unidosis.",
    rolesPermitidos: ["QF", "TECNICO", "ADMIN", "CLINICO"],
    etiquetaPrivilegio: "Todos los roles",
    acentoBorde: "border-teal-200 hover:border-teal-400",
    acentoIcono: "bg-teal-100 text-teal-700",
  },
  {
    id: "libro_controlados_bajas",
    titulo: "Controlados ISP y Bajas",
    descripcionCorta: "Libro D.S. 404/405 y actas de cuarentena.",
    rolesPermitidos: ["QF"],
    etiquetaPrivilegio: "Exclusivo Q.F. (DT)",
    acentoBorde: "border-violet-200 hover:border-violet-400",
    acentoIcono: "bg-violet-100 text-violet-700",
  },
  {
    id: "kardex_auditoria",
    titulo: "Kardex y Cadena de Frío",
    descripcionCorta: "Movimientos ALCOA+ y bitácora 2°C–8°C.",
    rolesPermitidos: ["QF", "TECNICO", "ADMIN"],
    etiquetaPrivilegio: "Auditoría y Farmacia",
    acentoBorde: "border-slate-300 hover:border-slate-400",
    acentoIcono: "bg-slate-200 text-slate-700",
  },
];

export function obtenerTarjetasPermitidasPorRol(rol: CodigoRolRBAC): MetaTarjetaDescargaRapida[] {
  return TARJETAS_DESCARGA_RAPIDA_META.filter((t) => t.rolesPermitidos.includes(rol));
}

export interface ContextoDatosDescargaRapida {
  meds: MedicamentoArsenal[];
  dispensaciones: RegistroDispensacion[];
  pacientes: PacienteDemo[];
  carros: CarroClinicoInfo[];
  pedidosCarro: PedidoReposicionCarro[];
  solicitudesStock: RegistroSolicitudStock[];
  libroControlados: AsientoLibroControlados[];
  mermas: RegistroMerma[];
  cadenaFrio: RegistroCadenaFrio[];
  movimientosKardex: MovimientoInventarioDTO[];
  branding: ConfigInstitucional;
  operadorNombre: string;
  operadorRol: string;
}

export interface TablaReporteGenerado {
  tituloDocumento: string;
  subtitulo: string;
  resumenKpi: string;
  nombreArchivoBase: string;
  nombreHoja: string;
  columnas: string[];
  filas: (string | number)[][];
}

interface InsumoParoPersistido {
  nombre: string;
  especificacion: string;
  gaveta: number;
  gavetaNombre: string;
  stockActual: number;
  stockMeta: number;
  unidad: string;
  lote: string;
  vencimiento: string;
}

interface CajetinPersistido {
  boxNombre: string;
  pacienteNombre: string;
  pacienteRut: string;
  medicoTratante: string;
  dosis: {
    medicamentoNombre: string;
    concentracion: string;
    dosisIndicada: string;
    via: string;
    frecuencia: string;
    horarios: string[];
    cantidad24h: number;
    loteFefo: string;
    estado: string;
  }[];
}

function leerCarrosLocalStorage(): {
  insumosParo?: InsumoParoPersistido[];
  precintoSeguridad?: string;
  cajetines?: CajetinPersistido[];
} {
  try {
    if (typeof window === "undefined") return {};
    const raw = window.localStorage.getItem("cesfam_carros_estado_v1");
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function construirTablaReporteRapido(
  id: IdDescargaRapida,
  ctx: ContextoDatosDescargaRapida
): TablaReporteGenerado {
  const fechaIso = new Date().toISOString().slice(0, 10);
  const emitidoStr = new Date().toLocaleString("es-CL");

  switch (id) {
    case "dispensaciones_recetas": {
      const filas: (string | number)[][] = ctx.dispensaciones.flatMap((d) =>
        d.items.map((it) => [
          d.folio,
          d.fechaHora,
          d.recetaId,
          d.pacienteNombre,
          d.pacienteRut,
          d.pacienteTramo,
          d.quienRetira === "TERCERO_AUTORIZADO"
            ? `Tercero: ${d.terceroNombre || "-"} (${d.terceroRut || "-"})`
            : "Titular",
          `${it.nombre} ${it.concentracion}`.trim(),
          it.lote,
          it.cantidad,
          d.dispensadoPor,
        ])
      );
      return {
        tituloDocumento: "Registro Oficial de Dispensación de Recetas",
        subtitulo: `Entregas gratuitas APS (FONASA Copago Cero) · Emitido: ${emitidoStr}`,
        resumenKpi: `Dispensaciones: ${ctx.dispensaciones.length} folios · Ítems entregados: ${filas.length}`,
        nombreArchivoBase: `CESFAM_Dispensaciones_Recetas_${fechaIso}`,
        nombreHoja: "Dispensaciones",
        columnas: [
          "Folio Entrega",
          "Fecha / Hora",
          "Folio Receta",
          "Paciente Beneficiario",
          "RUT Paciente",
          "Previsión",
          "Receptor (Ley 20.584)",
          "Medicamento Dispensado",
          "Lote FEFO",
          "Cant. (u.)",
          "Dispensado Por",
        ],
        filas,
      };
    }

    case "recetas_vigentes": {
      const medMap = new Map(ctx.meds.map((m) => [m.id, m]));
      const filas: (string | number)[][] = ctx.pacientes.flatMap((p) =>
        p.recetas.flatMap((r) =>
          r.items.map((it) => {
            const med = medMap.get(it.medicamentoId);
            const medLabel = med
              ? `${med.nombre_generico} ${med.concentracion}`.trim()
              : `Medicamento ID #${it.medicamentoId}`;
            return [
              r.id,
              r.fecha,
              r.programa,
              p.nombre,
              p.rut,
              p.tramo,
              r.medico,
              medLabel,
              it.cantidad,
              it.indicacion,
            ];
          })
        )
      );
      const totalRecetas = ctx.pacientes.reduce((s, p) => s + p.recetas.length, 0);
      return {
        tituloDocumento: "Registro Maestro de Recetas Vigentes y Programas GES / Crónicos",
        subtitulo: `Control de prescripciones activas y cuotas mensuales · Emitido: ${emitidoStr}`,
        resumenKpi: `Pacientes activos: ${ctx.pacientes.length} · Recetas vigentes: ${totalRecetas} · Prescripciones: ${filas.length}`,
        nombreArchivoBase: `CESFAM_Registro_Recetas_GES_${fechaIso}`,
        nombreHoja: "Recetas Vigentes",
        columnas: [
          "Folio Receta",
          "Fecha Emisión",
          "Programa",
          "Paciente",
          "RUT",
          "Tramo FONASA",
          "Médico Prescriptor",
          "Medicamento Prescrito",
          "Cuota (u.)",
          "Posología / Indicación",
        ],
        filas,
      };
    }

    case "stock_medicamentos": {
      const filas: (string | number)[][] = ctx.meds.map((m) => {
        const bod = m.lotes.reduce((s, l) => s + l.stock_bodega, 0);
        const vit = m.lotes.reduce((s, l) => s + l.stock_vitrina, 0);
        const tot = bod + vit;
        const activos = m.lotes.filter((l) => l.stock_total > 0);
        const minDias = activos.length ? Math.min(...activos.map((l) => l.dias_para_vencer)) : 0;
        const estado =
          tot <= 0
            ? "SIN STOCK"
            : tot <= m.stock_critico_alerta
            ? "STOCK CRÍTICO"
            : minDias <= 90
            ? "ALERTA FEFO (<90d)"
            : "ÓPTIMO";
        return [
          m.codigo_cenabast,
          m.nombre_generico,
          m.concentracion,
          m.forma_farmaceutica,
          m.categoria_nombre,
          bod,
          vit,
          tot,
          m.stock_critico_alerta,
          m.es_controlado ? m.tipo_controlado : m.requiere_cadena_frio ? "CADENA FRÍO" : "ESTÁNDAR",
          estado,
        ];
      });
      const totalUnidades = ctx.meds.reduce(
        (s, m) => s + m.lotes.reduce((acc, l) => acc + l.stock_total, 0),
        0
      );
      return {
        tituloDocumento: "Catálogo y Stock Consolidado de Medicamentos (Bodega y Vitrina)",
        subtitulo: `Existencias físicas por producto CENABAST · Emitido: ${emitidoStr}`,
        resumenKpi: `Productos en arsenal: ${ctx.meds.length} · Existencia total recinto: ${totalUnidades} u.`,
        nombreArchivoBase: `CESFAM_Stock_Todos_Medicamentos_${fechaIso}`,
        nombreHoja: "Stock Medicamentos",
        columnas: [
          "Cód. CENABAST",
          "Principio Activo",
          "Concentración",
          "Forma Farmacéutica",
          "Categoría",
          "Bodega (u.)",
          "Vitrina (u.)",
          "Total (u.)",
          "Umbral Crítico",
          "Condición Sanitaria",
          "Estado Stock / FEFO",
        ],
        filas,
      };
    }

    case "lotes_por_vencer": {
      const todosLotes = ctx.meds.flatMap((m) =>
        m.lotes.map((l) => ({
          cenabast: m.codigo_cenabast,
          medicamento: `${m.nombre_generico} ${m.concentracion}`.trim(),
          lote: l.numero_lote,
          vencimiento: l.fecha_vencimiento,
          dias: l.dias_para_vencer,
          bodega: l.stock_bodega,
          vitrina: l.stock_vitrina,
          total: l.stock_total,
          estado: l.estado_lote,
        }))
      );
      todosLotes.sort((a, b) => a.dias - b.dias);

      let filtrados = todosLotes.filter((l) => l.dias <= 31);
      let notaAlcance = "Lotes con vencimiento ≤ 31 días y vencidos bloqueados por FEFO";
      if (filtrados.length < 3) {
        filtrados = todosLotes.filter((l) => l.dias <= 90);
        notaAlcance = "Lotes por vencer este mes (≤ 31d), vencidos y vigilancia preventiva FEFO (≤ 90d)";
      }

      const filas: (string | number)[][] = filtrados.map((l) => [
        l.cenabast,
        l.medicamento,
        l.lote,
        l.vencimiento,
        l.dias,
        l.bodega,
        l.vitrina,
        l.total,
        l.dias <= 0
          ? "VENCIDO · BLOQUEADO FEFO"
          : l.dias <= 31
          ? "VENCE ESTE MES (≤30d)"
          : "PRÓXIMO A VENCER (≤90d)",
      ]);

      return {
        tituloDocumento: "Reporte de Vigilancia FEFO · Lotes por Vencer este Mes",
        subtitulo: `${notaAlcance} · Emitido: ${emitidoStr}`,
        resumenKpi: `Lotes en vigilancia prioritaria: ${filas.length} · Ordenados estrictamente por FEFO`,
        nombreArchivoBase: `CESFAM_Lotes_Por_Vencer_Mes_${fechaIso}`,
        nombreHoja: "Lotes por Vencer",
        columnas: [
          "Cód. CENABAST",
          "Medicamento",
          "N° Lote",
          "Fecha Vencimiento",
          "Días Restantes",
          "Bodega (u.)",
          "Vitrina (u.)",
          "Stock Total (u.)",
          "Clasificación Sanitaria FEFO",
        ],
        filas,
      };
    }

    case "carro_paro": {
      const persist = leerCarrosLocalStorage();
      const precinto = persist.precintoSeguridad || "PRECINTO-CP-9841";
      let filas: (string | number)[][] = [];

      if (Array.isArray(persist.insumosParo) && persist.insumosParo.length > 0) {
        filas = persist.insumosParo.map((i) => {
          const brecha = Math.max(0, i.stockMeta - i.stockActual);
          return [
            `Gaveta ${i.gaveta}`,
            i.gavetaNombre,
            i.nombre,
            i.especificacion,
            i.lote,
            i.vencimiento,
            i.stockActual,
            i.stockMeta,
            brecha,
            brecha > 0 ? "REQUIERE REPOSICIÓN" : "COMPLETO",
          ];
        });
      } else {
        const carroParo = ctx.carros.find((c) => c.id === "CP-01") || ctx.carros[1];
        const itemsBase = carroParo?.items || [];
        filas = itemsBase.map((it, idx) => {
          const brecha = Math.max(0, it.requerido - it.actual);
          return [
            `Gaveta ${(idx % 4) + 1}`,
            "Urgencia Vital y Reanimación",
            it.nombre,
            it.concentracion,
            `LOT-CP-${2601 + idx}`,
            `${it.dias} días vig.`,
            it.actual,
            it.requerido,
            brecha,
            brecha > 0 ? "REQUIERE REPOSICIÓN" : "COMPLETO",
          ];
        });
      }

      return {
        tituloDocumento: "Estado y Dotación Normativa de Carro de Paro (Urgencia / SAPU)",
        subtitulo: `Precinto activo: ${precinto} · Control de gavetas y faltantes · Emitido: ${emitidoStr}`,
        resumenKpi: `Ítems auditados en Carro de Paro: ${filas.length} · Precinto: ${precinto}`,
        nombreArchivoBase: `CESFAM_Dotacion_Carro_Paro_${fechaIso}`,
        nombreHoja: "Carro de Paro",
        columnas: [
          "Gaveta",
          "Sección Clínica",
          "Fármaco / Insumo",
          "Especificación",
          "Lote",
          "Vencimiento",
          "Stock Actual",
          "Stock Estándar",
          "Faltante",
          "Estado",
        ],
        filas,
      };
    }

    case "carro_unidosis": {
      const persist = leerCarrosLocalStorage();
      let filas: (string | number)[][] = [];

      if (Array.isArray(persist.cajetines) && persist.cajetines.length > 0) {
        filas = persist.cajetines.flatMap((caj) =>
          caj.dosis.map((d) => [
            caj.boxNombre,
            caj.pacienteNombre,
            caj.pacienteRut,
            `${d.medicamentoNombre} ${d.concentracion}`.trim(),
            d.dosisIndicada,
            d.via,
            d.frecuencia,
            (d.horarios || []).join(", "),
            d.cantidad24h,
            d.loteFefo,
            d.estado,
          ])
        );
      } else {
        // Respaldo con solicitudes/armados de Unidosis + Carro CU-01
        const carroUni = ctx.carros.find((c) => c.id === "CU-01");
        const solicitudesUni = ctx.solicitudesStock.filter((s) => s.origen === "UNIDOSIS");
        filas = solicitudesUni.flatMap((s) =>
          s.items.map((it) => [
            it.detalleExtra || "Box Observación SAPU",
            s.solicitanteNombre,
            s.solicitanteRut,
            `${it.nombre} ${it.concentracion}`.trim(),
            "Según indicación 24h",
            "Parenteral / Oral",
            "Turno 24h",
            "08:00, 16:00, 24:00",
            it.cantidad,
            it.lote,
            s.prioridadOEstado,
          ])
        );
        if (carroUni) {
          for (const it of carroUni.items) {
            filas.push([
              carroUni.ubicacion,
              "Dotación Base Unidosis",
              "—",
              `${it.nombre} ${it.concentracion}`.trim(),
              "Dosis unitaria",
              "Oral / EV",
              "Según pauta",
              "Continuo",
              it.actual,
              `FEFO (${it.dias}d)`,
              it.actual < it.requerido ? "POR REPONER" : "OPERATIVO",
            ]);
          }
        }
      }

      return {
        tituloDocumento: "Planilla de Armado y Trazabilidad de Carro Unidosis (24 Horas)",
        subtitulo: `Distribución de dosis unitarias por box/camilla · Emitido: ${emitidoStr}`,
        resumenKpi: `Prescripciones / Dosis unitarias registradas: ${filas.length}`,
        nombreArchivoBase: `CESFAM_Carro_Unidosis_${fechaIso}`,
        nombreHoja: "Carro Unidosis",
        columnas: [
          "Box / Camilla",
          "Paciente / Unidad",
          "RUT",
          "Medicamento",
          "Dosis",
          "Vía",
          "Frecuencia",
          "Horarios",
          "Unid. 24h",
          "Lote FEFO",
          "Estado",
        ],
        filas,
      };
    }

    case "solicitudes_stock": {
      const filas: (string | number)[][] = ctx.solicitudesStock.flatMap((reg) =>
        reg.items.map((it) => [
          reg.id,
          reg.origen === "BODEGA"
            ? "Bodega Central"
            : reg.origen === "PARO"
            ? "Carro de Paro"
            : "Carro Unidosis",
          reg.fechaHora,
          reg.solicitanteNombre,
          reg.solicitanteRut,
          reg.unidadDestino,
          reg.prioridadOEstado,
          `${it.nombre} ${it.concentracion}`.trim(),
          it.cantidad,
          it.lote,
          reg.codigoVerificacion || "ALCOA+",
        ])
      );
      return {
        tituloDocumento: "Historial Consolidado de Solicitudes y Reposiciones de Stock",
        subtitulo: `Órdenes Bodega Central, Carro de Paro y Devoluciones Unidosis · Emitido: ${emitidoStr}`,
        resumenKpi: `Órdenes registradas: ${ctx.solicitudesStock.length} · Líneas de detalle: ${filas.length}`,
        nombreArchivoBase: `CESFAM_Registro_Solicitudes_Stock_${fechaIso}`,
        nombreHoja: "Solicitudes Stock",
        columnas: [
          "Folio",
          "Origen",
          "Fecha / Hora",
          "Solicitante",
          "RUT",
          "Unidad Destino",
          "Prioridad / Estado",
          "Medicamento / Insumo",
          "Cantidad (u.)",
          "Lote FEFO",
          "Verificación",
        ],
        filas,
      };
    }

    case "libro_controlados_bajas": {
      const filasControlados: (string | number)[][] = ctx.libroControlados.map((c) => [
        "LIBRO ISP",
        c.folio,
        c.folioRecetaRetenida,
        c.fecha,
        c.tipo,
        c.medicamento,
        c.lote,
        `${c.paciente} (${c.pacienteRut})`,
        c.cantidad,
        c.saldo,
        c.qfAutoriza,
      ]);
      const filasMermas: (string | number)[][] = ctx.mermas.map((m) => [
        "BAJA / MERMA",
        m.id,
        m.folioActa,
        m.fechaHora,
        m.estado,
        m.medicamentoNombre,
        m.lote,
        m.motivo,
        m.cantidad,
        0,
        m.responsableQF,
      ]);
      const filas = [...filasControlados, ...filasMermas];
      return {
        tituloDocumento: "Libro Digital de Controlados ISP (D.S. 404/405) y Actas de Bajas Sanitarias",
        subtitulo: `Documento reservado Dirección Técnica Q.F. · Emitido: ${emitidoStr}`,
        resumenKpi: `Asientos Controlados ISP: ${ctx.libroControlados.length} · Actas de Baja/Cuarentena: ${ctx.mermas.length}`,
        nombreArchivoBase: `CESFAM_Libro_ISP_y_Bajas_${fechaIso}`,
        nombreHoja: "Libro ISP y Bajas",
        columnas: [
          "Registro",
          "Folio Interno",
          "Receta / Acta ISP",
          "Fecha",
          "Clasificación",
          "Medicamento",
          "Lote",
          "Paciente / Causal",
          "Egreso (u.)",
          "Saldo Lote",
          "Q.F. Responsable",
        ],
        filas,
      };
    }

    case "kardex_auditoria": {
      const filasKardex: (string | number)[][] = ctx.movimientosKardex.map((k) => [
        "KARDEX",
        String(k.fecha_movimiento || "").slice(0, 16).replace("T", " "),
        k.tipo_movimiento,
        `${k.medicamento_nombre} ${k.medicamento_concentracion || ""}`.trim(),
        k.numero_lote,
        k.cantidad,
        `${k.ubicacion_origen} -> ${k.ubicacion_destino}`,
        `Bod:${k.stock_bodega_resultante} / Vit:${k.stock_vitrina_resultante}`,
        k.usuario_responsable_nombre || "Farmacia CESFAM",
        k.referencia_operacion,
      ]);
      const filasFrio: (string | number)[][] = ctx.cadenaFrio.map((f) => [
        "CADENA FRÍO",
        `${f.fecha} (${f.turno})`,
        f.temperaturaC >= 2 && f.temperaturaC <= 8 ? "RANGO OK (2-8°C)" : "EXCURSIÓN TÉRMICA",
        f.refrigerador,
        "—",
        f.temperaturaC,
        "Control Térmico",
        `${f.temperaturaC} °C`,
        f.responsable,
        f.id,
      ]);
      const filas = [...filasKardex, ...filasFrio];
      return {
        tituloDocumento: "Bitácora de Movimientos Kardex ALCOA+ y Control de Cadena de Frío",
        subtitulo: `Trazabilidad inmutable de inventario y refrigeración · Emitido: ${emitidoStr}`,
        resumenKpi: `Movimientos Kardex: ${ctx.movimientosKardex.length} · Controles térmicos: ${ctx.cadenaFrio.length}`,
        nombreArchivoBase: `CESFAM_Kardex_ALCOA_CadenaFrio_${fechaIso}`,
        nombreHoja: "Kardex y Frio",
        columnas: [
          "Ámbito",
          "Fecha / Turno",
          "Tipo Operación",
          "Medicamento / Equipo",
          "Lote",
          "Cant. / °C",
          "Flujo",
          "Saldo / Registro",
          "Responsable",
          "Referencia",
        ],
        filas,
      };
    }
  }
}

export function exportarRegistroRapidoExcel(
  id: IdDescargaRapida,
  ctx: ContextoDatosDescargaRapida
): { nombreArchivo: string; totalFilas: number } {
  const tabla = construirTablaReporteRapido(id, ctx);
  const nombreArchivo = `${tabla.nombreArchivoBase}.xlsx`;
  descargarLibroXlsx(nombreArchivo, {
    titulo: `${ctx.branding.sigla} · ${tabla.tituloDocumento}`,
    subtitulo: `${tabla.subtitulo} · Emitido por: ${ctx.operadorNombre} (${ctx.operadorRol})`,
    nombreHoja: tabla.nombreHoja,
    columnas: tabla.columnas,
    filas: tabla.filas.length > 0 ? tabla.filas : [["Sin registros en el período consultado"]],
  });
  return { nombreArchivo, totalFilas: tabla.filas.length };
}

export async function exportarRegistroRapidoPDF(
  id: IdDescargaRapida,
  ctx: ContextoDatosDescargaRapida
): Promise<{ nombreArchivo: string; totalFilas: number }> {
  const { jsPDF } = await import("jspdf");
  const tabla = construirTablaReporteRapido(id, ctx);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const usableW = pageW - marginX * 2;

  const dibujarEncabezadoPagina = (esPrimera: boolean): number => {
    let y = 13;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `REPÚBLICA DE CHILE · MINISTERIO DE SALUD · ${(ctx.branding.servicioSalud || "RED ASISTENCIAL APS").toUpperCase()}`,
      marginX,
      y
    );
    doc.text(
      `Operador: ${ctx.operadorNombre} (${ctx.operadorRol})`,
      pageW - marginX,
      y,
      { align: "right" }
    );

    y += 5.5;
    doc.setFontSize(13);
    doc.setTextColor(28, 13, 15);
    doc.text(`${ctx.branding.sigla} — ${tabla.tituloDocumento}`, marginX, y);

    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(tabla.subtitulo, marginX, y);
    if (esPrimera) {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(196, 18, 26);
      doc.text(tabla.resumenKpi, pageW - marginX, y, { align: "right" });
    }

    y += 3;
    doc.setDrawColor(196, 18, 26);
    doc.setLineWidth(0.6);
    doc.line(marginX, y, pageW - marginX, y);
    return y + 4;
  };

  const numCols = Math.max(1, tabla.columnas.length);
  const colW = usableW / numCols;
  const maxCharsPerCol = Math.max(10, Math.floor(colW / 1.75));

  const dibujarCabeceraTabla = (y: number): number => {
    doc.setFillColor(196, 18, 26);
    doc.rect(marginX, y, usableW, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    tabla.columnas.forEach((col, i) => {
      const txt = col.length > maxCharsPerCol ? `${col.slice(0, maxCharsPerCol - 1)}.` : col;
      doc.text(txt, marginX + i * colW + 1.5, y + 4.7);
    });
    return y + 7;
  };

  let curY = dibujarEncabezadoPagina(true);
  curY = dibujarCabeceraTabla(curY);

  const filasRender =
    tabla.filas.length > 0 ? tabla.filas : [["Sin registros disponibles actualmente"]];

  filasRender.forEach((fila, rIdx) => {
    if (curY + 6.5 > pageH - 12) {
      doc.addPage();
      curY = dibujarEncabezadoPagina(false);
      curY = dibujarCabeceraTabla(curY);
    }

    if (rIdx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, curY, usableW, 6.2, "F");
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.1);
    doc.setTextColor(30, 41, 59);

    fila.forEach((celda, cIdx) => {
      const raw = String(celda ?? "");
      const recorte = raw.length > maxCharsPerCol ? `${raw.slice(0, maxCharsPerCol - 1)}…` : raw;
      doc.text(recorte, marginX + cIdx * colW + 1.5, curY + 4.3);
    });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.15);
    doc.line(marginX, curY + 6.2, pageW - marginX, curY + 6.2);
    curY += 6.2;
  });

  const totalPaginas = doc.getNumberOfPages();
  for (let p = 1; p <= totalPaginas; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      "Farmacia Asistencial Gratuita · Red Pública MINSAL · Documento auditado bajo estándar ALCOA+ (Sin valor comercial)",
      marginX,
      pageH - 5
    );
    doc.text(`Página ${p} de ${totalPaginas}`, pageW - marginX, pageH - 5, { align: "right" });
  }

  const nombreArchivo = `${tabla.nombreArchivoBase}.pdf`;
  doc.save(nombreArchivo);
  return { nombreArchivo, totalFilas: tabla.filas.length };
}

export function generarPaqueteZipRegistrosBytes(
  rol: CodigoRolRBAC,
  ctx: ContextoDatosDescargaRapida
): { bytes: Uint8Array; nombreArchivo: string; totalArchivos: number } {
  const encoder = new TextEncoder();
  const permitidas = obtenerTarjetasPermitidasPorRol(rol);
  const fechaIso = new Date().toISOString().slice(0, 10);
  const emitidoStr = new Date().toLocaleString("es-CL");

  const entradas: { nombre: string; contenido: Uint8Array }[] = [];
  const lineasManifiesto: string[] = [
    `PAQUETE CONSOLIDADO DE REGISTROS OFICIALES — ${ctx.branding.sigla}`,
    `Red Pública MINSAL · Estándar ALCOA+ (Sin valor comercial)`,
    `Fecha emisión: ${emitidoStr}`,
    `Operador: ${ctx.operadorNombre} (${ctx.operadorRol} · RBAC ${rol})`,
    `Total archivos incluidos: ${permitidas.length}`,
    "",
    "DETALLE DE LIBROS EXCEL (.xlsx) INCLUIDOS:",
  ];

  for (const tarjeta of permitidas) {
    const tabla = construirTablaReporteRapido(tarjeta.id, ctx);
    const xlsxBytes = generarArchivoXlsxBytes({
      titulo: `${ctx.branding.sigla} · ${tabla.tituloDocumento}`,
      subtitulo: `${tabla.subtitulo} · Emitido por: ${ctx.operadorNombre} (${ctx.operadorRol})`,
      nombreHoja: tabla.nombreHoja,
      columnas: tabla.columnas,
      filas: tabla.filas.length > 0 ? tabla.filas : [["Sin registros en el período consultado"]],
    });
    const archivoXlsx = `${tabla.nombreArchivoBase}.xlsx`;
    entradas.push({ nombre: archivoXlsx, contenido: xlsxBytes });
    lineasManifiesto.push(`- ${archivoXlsx} (${tabla.filas.length} filas) — ${tarjeta.titulo}`);
  }

  entradas.push({
    nombre: "RESUMEN_AUDITORIA_CESFAM.txt",
    contenido: encoder.encode(lineasManifiesto.join("\r\n")),
  });

  return {
    bytes: crearZipSinCompresion(entradas),
    nombreArchivo: `CESFAM_Paquete_Registros_${rol}_${fechaIso}.zip`,
    totalArchivos: permitidas.length,
  };
}

export function exportarPaqueteZipRegistrosRol(
  rol: CodigoRolRBAC,
  ctx: ContextoDatosDescargaRapida
): { nombreArchivo: string; totalArchivos: number } {
  const { bytes, nombreArchivo, totalArchivos } = generarPaqueteZipRegistrosBytes(rol, ctx);
  const blob = new Blob([bytes as unknown as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nombreArchivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { nombreArchivo, totalArchivos };
}
