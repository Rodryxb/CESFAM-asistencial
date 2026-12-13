import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, "../src");

async function importTypeScriptModule(relPath) {
  const fullPath = path.join(SRC_DIR, relPath);
  const tsCode = fs.readFileSync(fullPath, "utf8");
  const { outputText } = ts.transpileModule(tsCode, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const dataUrl = `data:text/javascript;base64,${Buffer.from(outputText, "utf8").toString("base64")}`;
  return import(dataUrl);
}

test("Generador OpenXML (.xlsx) produce contenedor ZIP ECMA-376 válido (firma PK\\x03\\x04)", async () => {
  const { generarArchivoXlsxBytes } = await importTypeScriptModule("utils/xlsxGenerator.ts");

  const bytes = generarArchivoXlsxBytes({
    titulo: "REPORTE Y SOLICITUD DE STOCK - FARMACIA ASISTENCIAL CESFAM",
    subtitulo: "Red Pública MINSAL · Sin cobros comerciales",
    nombreHoja: "Solicitudes Stock",
    columnas: ["Folio", "Origen", "Medicamento", "Unidades"],
    filas: [
      ["ORD-SOL-2026-001", "Bodega Central", "Paracetamol 500mg & Jarabe", 120],
      ["DEV-UNI-2026-002", "Carro Unidosis", "Losartán 50mg", 15],
    ],
  });

  assert.ok(bytes instanceof Uint8Array, "Debe retornar un Uint8Array binario");
  assert.ok(bytes.length > 500, "El contenedor .xlsx debe contener todas las partes XML");

  // Firma ZIP Local File Header: PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  // Firma ZIP End of Central Directory al final: PK\x05\x06
  const eocdOffset = bytes.length - 22;
  assert.equal(bytes[eocdOffset], 0x50);
  assert.equal(bytes[eocdOffset + 1], 0x4b);
  assert.equal(bytes[eocdOffset + 2], 0x05);
  assert.equal(bytes[eocdOffset + 3], 0x06);

  const texto = new TextDecoder("utf-8").decode(bytes);
  assert.ok(texto.includes("[Content_Types].xml"));
  assert.ok(texto.includes("xl/workbook.xml"));
  assert.ok(texto.includes("xl/worksheets/sheet1.xml"));
  assert.ok(texto.includes("xl/styles.xml"));
  assert.ok(texto.includes("ORD-SOL-2026-001"));
  assert.ok(texto.includes("Paracetamol 500mg &amp; Jarabe"), "Debe escapar caracteres XML especiales");
});

test("Matriz RBAC PERMISOS_VISTA cumple menor privilegio (Criterio 2.1.5.10) e incluye Inicio", () => {
  const demoSrc = fs.readFileSync(path.join(SRC_DIR, "data/demo.ts"), "utf8");
  const match = demoSrc.match(/export const PERMISOS_VISTA[\s\S]*?=\s*(\{[\s\S]*?\n\});/);
  assert.ok(match, "PERMISOS_VISTA debe estar definido en src/data/demo.ts");

  const permisos = Function(`"use strict"; return (${match[1]});`)();
  const roles = Object.keys(permisos).sort();
  assert.deepEqual(roles, ["ADMIN", "CLINICO", "QF", "TECNICO"]);

  for (const rol of roles) {
    assert.ok(permisos[rol].includes("inicio"), `El rol ${rol} debe tener acceso a la vista post-login 'inicio'`);
    assert.ok(permisos[rol].includes("reportes_stock"), `El rol ${rol} debe incluir 'reportes_stock'`);
  }

  // Menor privilegio: solo QF accede a Panel QF; solo ADMIN accede a Admin; ADMIN no dispensa ni visa recetas
  assert.ok(permisos.QF.includes("qf"));
  assert.ok(!permisos.TECNICO.includes("qf"));
  assert.ok(!permisos.CLINICO.includes("qf"));
  assert.ok(!permisos.ADMIN.includes("qf"));
  assert.ok(!permisos.ADMIN.includes("dispensacion"));
  assert.ok(!permisos.ADMIN.includes("programas"));
  assert.ok(permisos.ADMIN.includes("admin"));
  assert.ok(!permisos.QF.includes("admin"));
});

test("Code splitting con React.lazy y eliminación de bloqueo por inactividad de 5 minutos", () => {
  const appSrc = fs.readFileSync(path.join(SRC_DIR, "App.tsx"), "utf8");
  assert.ok(appSrc.includes("lazy(") && appSrc.includes("<Suspense"), "App.tsx debe usar React.lazy + Suspense");

  const layoutSrc = fs.readFileSync(path.join(SRC_DIR, "components/Layout.tsx"), "utf8");
  assert.ok(!layoutSrc.includes("300000"), "Layout.tsx no debe contener timer de auto-bloqueo de 5 min");
  assert.ok(layoutSrc.includes('"inicio"'), "Layout.tsx debe incluir navegación superior a 'Inicio'");
});

test("Descargas Rápidas en Inicio cubre los 9 registros con privilegios RBAC diferenciados y botones PDF/Excel", () => {
  const descargasSrc = fs.readFileSync(path.join(SRC_DIR, "utils/descargasRapidasInicio.ts"), "utf8");
  const inicioSrc = fs.readFileSync(path.join(SRC_DIR, "pages/Inicio.tsx"), "utf8");

  for (const id of [
    "dispensaciones_recetas",
    "recetas_vigentes",
    "stock_medicamentos",
    "lotes_por_vencer",
    "carro_paro",
    "carro_unidosis",
    "solicitudes_stock",
    "libro_controlados_bajas",
    "kardex_auditoria",
  ]) {
    assert.ok(descargasSrc.includes(`id: "${id}"`), `Debe existir la tarjeta de descarga rápida '${id}'`);
  }

  assert.ok(inicioSrc.includes("Descarga Rápida de Registros Oficiales"));
  assert.ok(inicioSrc.includes("handleDescargarPDF") && inicioSrc.includes("handleDescargarExcel"));
});

test("Paquete ZIP consolidado, Buscador Global Ctrl+K con RBAC y memoria de sesión del Asistente IA", async () => {
  const { crearZipSinCompresion } = await importTypeScriptModule("utils/xlsxGenerator.ts");
  const enc = new TextEncoder();
  const zipBytes = crearZipSinCompresion([
    { nombre: "reporte1.xlsx", contenido: enc.encode("DEMO1") },
    { nombre: "RESUMEN_AUDITORIA_CESFAM.txt", contenido: enc.encode("ALCOA+") },
  ]);
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);

  const buscadorSrc = fs.readFileSync(path.join(SRC_DIR, "components/BuscadorGlobalCesfam.tsx"), "utf8");
  assert.ok(buscadorSrc.includes('e.key.toLowerCase() === "k"'));
  assert.ok(buscadorSrc.includes("PERMISOS_VISTA[rol]"));

  const iaSrc = fs.readFileSync(path.join(SRC_DIR, "components/AsistenteIACesfam.tsx"), "utf8");
  assert.ok(iaSrc.includes("sessionStorage") && iaSrc.includes("limpiarConversacion"));

  const inicioSrc = fs.readFileSync(path.join(SRC_DIR, "pages/Inicio.tsx"), "utf8");
  assert.ok(inicioSrc.includes("handleDescargarPaqueteZip") && inicioSrc.includes("badgesPorModulo"));
});

test("Paquete de 6 mejoras UX: pre-filtro global, preferencias persistidas, campana 4 alertas, miga de pan, Toast semántico y ventanilla Alt+N", () => {
  const demoSrc = fs.readFileSync(path.join(SRC_DIR, "data/demo.ts"), "utf8");
  assert.ok(demoSrc.includes("programarFiltroNavegacion") && demoSrc.includes("consumirFiltroNavegacion"));

  const uiSrc = fs.readFileSync(path.join(SRC_DIR, "components/ui.tsx"), "utf8");
  assert.ok(uiSrc.includes("cesfam_pref_help_banner_abierto"));
  assert.ok(uiSrc.includes("Volver a Inicio") && uiSrc.includes("setInterval"));
  assert.ok(uiSrc.includes("ModuleSkeleton") && uiSrc.includes("detectarTonoToast"));

  const layoutSrc = fs.readFileSync(path.join(SRC_DIR, "components/Layout.tsx"), "utf8");
  assert.ok(layoutSrc.includes("cesfam_pref_alto_contraste") && layoutSrc.includes("cesfam_pref_letra_grande"));
  assert.ok(layoutSrc.includes("Centro de Alertas Clínicas") && layoutSrc.includes("alertasSanitariasQF"));

  const dispSrc = fs.readFileSync(path.join(SRC_DIR, "pages/Dispensacion.tsx"), "utf8");
  assert.ok(dispSrc.includes("atenderSiguientePaciente") && dispSrc.includes("Alt+N"));
});

test("Personalización directa de Logo Institucional y actualización a Versión 2.1.0", () => {
  const demoSrc = fs.readFileSync(path.join(SRC_DIR, "data/demo.ts"), "utf8");
  assert.ok(demoSrc.includes('APP_VERSION_CESFAM = "2.1.0"'));
  assert.ok(demoSrc.includes("procesarArchivoLogoImagen") && demoSrc.includes("LOGOS_INSTITUCIONALES_PRESET"));

  const layoutSrc = fs.readFileSync(path.join(SRC_DIR, "components/Layout.tsx"), "utf8");
  assert.ok(layoutSrc.includes("manejarCambioLogoDirectoSidebar") && layoutSrc.includes("modalVersionAbierto"));

  const adminSrc = fs.readFileSync(path.join(SRC_DIR, "pages/Administracion.tsx"), "utf8");
  assert.ok(adminSrc.includes("cesfam_abrir_tab_identidad") && adminSrc.includes("aplicarArchivoLogo"));
});

test("Bloqueo estricto de dispensación de productos sin stock o con existencias insuficientes en vitrina", () => {
  const demoSrc = fs.readFileSync(path.join(SRC_DIR, "data/demo.ts"), "utf8");
  assert.ok(demoSrc.includes("esLoteHabilDispensacion"), "demo.ts debe validar lotes hábiles vigentes");
  assert.ok(demoSrc.includes("stockVitrinaHabilMed") && demoSrc.includes("stockTotalHabilMed"));
  assert.ok(
    demoSrc.includes("if (stockDisponible < pendiente)") && demoSrc.includes("return false;"),
    "descontarStockDispensacionFEFO debe abortar y retornar false cuando no hay stock suficiente"
  );

  const dispSrc = fs.readFileSync(path.join(SRC_DIR, "pages/Dispensacion.tsx"), "utf8");
  assert.ok(dispSrc.includes("Sin stock disponible para"), "Dispensacion.tsx debe bloquear productos agotados");
  assert.ok(dispSrc.includes("Sin stock en Vitrina para"), "Dispensacion.tsx debe bloquear productos con 0 u. en vitrina");
  assert.ok(dispSrc.includes("Stock insuficiente en Vitrina para"), "Dispensacion.tsx debe bloquear exceso sobre stock en vitrina");
  assert.ok(
    dispSrc.includes("disabled={stockVit <= 0 || cantidad >= stockVit}"),
    "El botón (+) de cantidad debe deshabilitarse al alcanzar el stock disponible en vitrina"
  );
});
