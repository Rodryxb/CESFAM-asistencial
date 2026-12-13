/**
 * Validador Chileno de RUT mediante Algoritmo Módulo 11 (Frontend TypeScript).
 * Simétrico al validador de Django en `backend/core/validators.py`.
 */

export function calcularDVModulo11(cuerpoNumerico: string): string {
  const factores = [2, 3, 4, 5, 6, 7];
  let suma = 0;
  const reverso = cuerpoNumerico.split("").reverse();

  for (let i = 0; i < reverso.length; i++) {
    suma += parseInt(reverso[i], 10) * factores[i % factores.length];
  }

  const resto = 11 - (suma % 11);
  if (resto === 11) return "0";
  if (resto === 10) return "K";
  return String(resto);
}

export function validarRutChilenoModulo11(rut: string): {
  esValido: boolean;
  rutNormalizado: string;
  mensajeError?: string;
} {
  const limpio = rut.replace(/[^0-9kK]/g, "").toUpperCase();
  if (limpio.length < 7 || limpio.length > 10) {
    return {
      esValido: false,
      rutNormalizado: rut,
      mensajeError: "Longitud de RUT inválida (ej: 12345678-5).",
    };
  }

  const cuerpo = limpio.slice(0, -1);
  const dvIngresado = limpio.slice(-1);

  if (!/^\d+$/.test(cuerpo)) {
    return {
      esValido: false,
      rutNormalizado: rut,
      mensajeError: "El cuerpo del RUT debe ser numérico.",
    };
  }

  const dvEsperado = calcularDVModulo11(cuerpo);
  if (dvIngresado !== dvEsperado) {
    return {
      esValido: false,
      rutNormalizado: `${cuerpo}-${dvIngresado}`,
      mensajeError: `Dígito verificador inválido según Módulo 11 (esperado: -${dvEsperado}).`,
    };
  }

  return {
    esValido: true,
    rutNormalizado: `${parseInt(cuerpo, 10)}-${dvEsperado}`,
  };
}

export function formatearRut(rut: string): string {
  const limpio = rut.replace(/[^0-9kK]/g, "").toUpperCase();
  if (!limpio) return "";
  if (limpio.length === 1) return limpio;
  const cuerpo = limpio.slice(0, -1);
  const dv = limpio.slice(-1);
  const cuerpoFormateado = cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${cuerpoFormateado}-${dv}`;
}

/**
 * Extrae y valida el RUN/RUT chileno desde el contenido de un código QR de Cédula de Identidad
 * del Registro Civil e Identificación de Chile (SIDIV) o texto con RUT.
 * Ejemplo oficial SIDIV:
 * https://portal.sidiv.registrocivil.cl/docstatus?RUN=12345678-5&type=CEDULA&serial=123456789&mrz=...
 * También soporta lectores ópticos USB cuyo layout de teclado reemplaza '=' o '-' por otros signos.
 */
export function extraerDatosCedulaQR(rawText: string): {
  esValido: boolean;
  rutNormalizado?: string;
  serialDocumento?: string;
  esUrlRegistroCivil: boolean;
  mensajeError?: string;
} {
  const texto = (rawText || "").trim();
  if (!texto) {
    return {
      esValido: false,
      esUrlRegistroCivil: false,
      mensajeError: "El código QR leído está vacío.",
    };
  }

  const esUrlRegistroCivil = /registrocivil|sidiv|docstatus|CEDULA/i.test(texto);
  const serialMatch = texto.match(/serial[=0-9a-zA-Z_-]*?([A-Z0-9]{6,12})/i);
  const serialDocumento = serialMatch ? serialMatch[1] : undefined;

  // 1. Intentar capturar parámetro RUN=... o RUT=... (incluso con símbolos alterados por lector USB)
  const candidatos: string[] = [];
  const runParamMatches = texto.matchAll(/(?:RUN|RUT)[^0-9]{0,3}([0-9]{1,2}\.?[0-9]{3}\.?[0-9]{3}[^0-9a-zA-Z]?[0-9kK]|[0-9]{7,8}[^0-9a-zA-Z]?[0-9kK])/gi);
  for (const m of runParamMatches) {
    if (m[1]) candidatos.push(m[1]);
  }

  // 2. Buscar cualquier patrón de RUT chileno en el texto o URL
  const rutMatches = texto.matchAll(/\b([0-9]{1,2}\.[0-9]{3}\.[0-9]{3}[-']?[0-9kK]|[0-9]{7,8}[-']?[0-9kK]|[0-9]{8,9}[0-9kK])\b/g);
  for (const m of rutMatches) {
    if (m[1]) candidatos.push(m[1]);
  }

  // 3. Si el texto completo parece un RUT directo
  candidatos.push(texto);

  let ultimoError = "No se encontró un RUN/RUT chileno válido en el código QR escaneado.";
  for (const cand of candidatos) {
    const limpio = cand.replace(/[^0-9kK]/g, "").toUpperCase();
    if (limpio.length >= 7 && limpio.length <= 10) {
      const res = validarRutChilenoModulo11(limpio);
      if (res.esValido) {
        return {
          esValido: true,
          rutNormalizado: res.rutNormalizado,
          serialDocumento,
          esUrlRegistroCivil,
        };
      } else if (res.mensajeError) {
        ultimoError = res.mensajeError;
      }
    }
  }

  return {
    esValido: false,
    esUrlRegistroCivil,
    mensajeError: ultimoError,
  };
}
