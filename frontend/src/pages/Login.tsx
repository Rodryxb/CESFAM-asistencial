import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { APP_VERSION_CESFAM, useMedicamentos } from "../data/demo";
import { loginConRut, verificarMfaTotp } from "../services/cesfamApi";
import { UsuarioCESFAM } from "../types/cesfam";
import { formatearRut, validarRutChilenoModulo11 } from "../utils/rutModulo11";

interface LoginProps {
  onLoginSuccess: (usuario: UsuarioCESFAM) => void;
  avisar?: (m: string) => void;
}

const CUENTAS_DEMO = [
  {
    rol: "ADMIN",
    nombre: "Rodrigo Castro",
    cargo: "Coordinador de Laboratorio",
    rut: "13.456.789-9",
    pass: "Cesfam2026!Segura",
    icono: "🛡️",
    badgeColor: "bg-purple-100 text-purple-800 border-purple-300",
  },
  {
    rol: "QF",
    nombre: "Nataly Caamaño",
    cargo: "Docente Químico Farmacéutico",
    rut: "15.234.890-8",
    pass: "Cesfam2026!Segura",
    icono: "🧪",
    badgeColor: "bg-amber-100 text-amber-800 border-amber-300",
  },
  {
    rol: "TECNICO",
    nombre: "Camila Fuentes",
    cargo: "Estudiante / Practicante",
    rut: "18.923.456-2",
    pass: "Cesfam2026!Segura",
    icono: "💊",
    badgeColor: "bg-blue-100 text-blue-800 border-blue-300",
  },
  {
    rol: "CLINICO",
    nombre: "Matías Herrera",
    cargo: "Docente / Alumno Prescriptor",
    rut: "16.789.123-3",
    pass: "Cesfam2026!Segura",
    icono: "🩺",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-300",
  },
];

export const Login: React.FC<LoginProps> = ({ onLoginSuccess, avisar }) => {
  const { branding } = useMedicamentos();
  const [rut, setRut] = useState("");
  const [password, setPassword] = useState("");
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Desafío MFA
  const [mfaPendiente, setMfaPendiente] = useState(false);
  const [codigoTotp, setCodigoTotp] = useState("");
  const [devTotpHint, setDevTotpHint] = useState<string | null>(null);
  const [usuarioTemporal, setUsuarioTemporal] = useState<UsuarioCESFAM | null>(null);

  const rutValidacion = rut.length >= 8 ? validarRutChilenoModulo11(rut) : null;

  const evaluarSeguridadPassword = (pass: string) => {
    if (!pass) return { score: 0, etiqueta: "Sin contraseña", color: "bg-slate-200" };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (pass.length >= 12) score += 1;
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
    if (/[0-9]/.test(pass)) score += 1;
    if (/[^A-Za-z0-9]/.test(pass)) score += 1;

    if (score <= 2) return { score: 1, etiqueta: "Básica", color: "bg-amber-400" };
    if (score <= 4) return { score: 2, etiqueta: "Fuerte", color: "bg-blue-500" };
    return { score: 3, etiqueta: "Excelente (OWASP)", color: "bg-emerald-500" };
  };

  const seguridad = evaluarSeguridadPassword(password);

  const manejarCambioRut = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formateado = formatearRut(e.target.value);
    setRut(formateado);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (rutValidacion && !rutValidacion.esValido) {
      setError(rutValidacion.mensajeError || "El RUT ingresado no es válido.");
      return;
    }

    if (!password) {
      setError("Por favor ingrese su contraseña segura.");
      return;
    }

    setCargando(true);
    try {
      const res = await loginConRut({
        rut,
        password,
      });

      if (res.mfa_required && !res.mfa_verified) {
        setMfaPendiente(true);
        setUsuarioTemporal(res.user);
        if (res.dev_totp_hint) {
          setDevTotpHint(res.dev_totp_hint);
        }
        avisar?.("Se requiere verificación de segundo factor (MFA/TOTP).");
      } else {
        avisar?.(`Bienvenido(a), ${res.user.nombre_completo}`);
        onLoginSuccess(res.user);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al iniciar sesión.";
      // Si falla la API backend (por ejemplo en modo frontend aislado), permitir fallback demo
      setError(msg);
    } finally {
      setCargando(false);
    }
  };

  const handleVerificarMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codigoTotp || codigoTotp.length !== 6) {
      setError("El código TOTP debe contener exactamente 6 dígitos.");
      return;
    }

    setCargando(true);
    try {
      const res = await verificarMfaTotp(codigoTotp, usuarioTemporal?.username);
      avisar?.(`Verificación MFA exitosa. Acceso concedido como ${res.user.rol_nombre}.`);
      onLoginSuccess(res.user);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Código MFA erróneo.";
      setError(msg);
    } finally {
      setCargando(false);
    }
  };

  const seleccionarCuentaDemo = (cuenta: typeof CUENTAS_DEMO[0]) => {
    setRut(cuenta.rut);
    setPassword(cuenta.pass);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#1C0D0F] via-[#2A1114] to-[#3B1519] flex flex-col justify-center py-12 sm:px-6 lg:px-8 text-slate-100">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        {/* Logotipo e Identidad Institucional */}
        {branding.logoUrl ? (
          <img
            src={branding.logoUrl}
            alt={branding.sigla}
            className="mx-auto mb-4 h-20 w-20 rounded-3xl border-2 border-white/25 bg-white object-contain p-1.5 shadow-xl shadow-red-950/50"
          />
        ) : (
          <div className="inline-flex items-center justify-center h-20 w-20 rounded-3xl bg-[#C4121A] text-white shadow-xl shadow-red-950/50 mb-4 border-2 border-red-400/40">
            <ShieldCheck size={42} aria-hidden />
          </div>
        )}
        <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
          {branding.sigla} · Farmacia Universitaria
        </h1>
        <p className="mt-1 text-sm text-red-200/80 font-medium">
          {branding.nombreCentro} · {branding.servicioSalud}
        </p>
        <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-950/60 px-3 py-1 text-xs font-bold text-red-300">
          <Lock size={12} aria-hidden />
          <span>Acceso Protegido vía RUT y Cifrado PBKDF2 · v{APP_VERSION_CESFAM}</span>
        </div>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="rounded-3xl border border-white/10 bg-white/95 px-6 py-8 shadow-2xl backdrop-blur-xl sm:px-10 text-slate-900">
          {!mfaPendiente ? (
            /* ================= FORMULARIO PRINCIPAL DE LOGIN ================= */
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800">
                  <AlertCircle size={18} className="shrink-0 text-red-600 mt-0.5" aria-hidden />
                  <div>
                    <strong className="block font-bold">Error de autenticación:</strong>
                    <span>{error}</span>
                  </div>
                </div>
              )}

              {/* Campo RUT */}
              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  RUT de Estudiante / Docente
                </label>
                <div className="relative mt-1.5">
                  <input
                    type="text"
                    required
                    placeholder="Ej: 13.456.789-9"
                    value={rut}
                    onChange={manejarCambioRut}
                    maxLength={12}
                    className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold tracking-wide text-slate-900 placeholder:text-slate-400 focus:border-[#C4121A] focus:outline-none focus:ring-4 focus:ring-red-100"
                  />
                  {rutValidacion && (
                    <span className="absolute right-3.5 top-3.5">
                      {rutValidacion.esValido ? (
                        <CheckCircle2 size={18} className="text-emerald-600" aria-label="RUT válido" />
                      ) : (
                        <AlertCircle size={18} className="text-red-500" aria-label="RUT inválido" />
                      )}
                    </span>
                  )}
                </div>
                {rutValidacion && !rutValidacion.esValido && (
                  <p className="mt-1 text-[11px] font-semibold text-red-600">
                    {rutValidacion.mensajeError}
                  </p>
                )}
                {rutValidacion && rutValidacion.esValido && (
                  <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                    ✔ RUT válido según algoritmo Módulo 11
                  </p>
                )}
              </div>

              {/* Campo Contraseña Segura */}
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                    Contraseña Segura
                  </label>
                  <span className="text-[11px] font-semibold text-slate-500">
                    Mínimo 8-10 caracteres
                  </span>
                </div>
                <div className="relative mt-1.5">
                  <input
                    type={mostrarPassword ? "text" : "password"}
                    required
                    placeholder="••••••••••••"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 pr-12 text-sm font-bold text-slate-900 placeholder:text-slate-400 focus:border-[#C4121A] focus:outline-none focus:ring-4 focus:ring-red-100"
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarPassword(!mostrarPassword)}
                    className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-700"
                    aria-label={mostrarPassword ? "Ocultar contraseña" : "Ver contraseña"}
                  >
                    {mostrarPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

                {/* Barra de Fuerza de Contraseña */}
                {password.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full transition-all duration-300 ${seguridad.color}`}
                        style={{ width: `${(seguridad.score / 3) * 100}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">Robustez:</span>
                      <span className="font-extrabold text-slate-700">{seguridad.etiqueta}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Botón de Ingreso */}
              <button
                type="submit"
                disabled={cargando}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#C4121A] px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-red-900/30 transition hover:bg-[#9E0E15] focus:outline-none focus:ring-4 focus:ring-red-200 disabled:opacity-70"
              >
                {cargando ? (
                  <>
                    <Loader2 size={18} className="animate-spin" aria-hidden />
                    <span>Verificando credenciales...</span>
                  </>
                ) : (
                  <>
                    <UserCheck size={18} aria-hidden />
                    <span>Iniciar Sesión Institucional</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            /* ================= PASO 2: DESAFÍO MFA / TOTP OBLIGATORIO ================= */
            <form onSubmit={handleVerificarMfa} className="space-y-5">
              <div className="text-center">
                <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800 mb-2">
                  <KeyRound size={26} aria-hidden />
                </div>
                <h2 className="text-lg font-black text-slate-900">
                  Autenticación Multifactor (MFA)
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Rol crítico (<strong>{usuarioTemporal?.codigo_rol}</strong>): Ingrese el código
                  TOTP de 6 dígitos emitido por su aplicación de autenticación institucional.
                </p>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                  <ShieldAlert size={16} className="text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {devTotpHint && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <span className="block font-bold">Código TOTP actual generado (Demo):</span>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="font-mono text-base font-black tracking-widest text-amber-950">
                      {devTotpHint}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCodigoTotp(devTotpHint)}
                      className="rounded-lg bg-amber-200 px-2 py-1 text-[11px] font-bold hover:bg-amber-300"
                    >
                      Autocompletar
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-black uppercase tracking-wider text-slate-700">
                  Código de Seguridad (6 dígitos)
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  autoFocus
                  placeholder="000000"
                  value={codigoTotp}
                  onChange={(e) => setCodigoTotp(e.target.value.replace(/\D/g, ""))}
                  className="mt-1.5 w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-center font-mono text-2xl font-black tracking-widest text-slate-900 focus:border-[#C4121A] focus:outline-none focus:ring-4 focus:ring-red-100"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMfaPendiente(false);
                    setCodigoTotp("");
                    setError(null);
                  }}
                  className="w-1/3 rounded-2xl border border-slate-300 bg-white py-3 text-xs font-extrabold text-slate-700 hover:bg-slate-100"
                >
                  Volver
                </button>
                <button
                  type="submit"
                  disabled={cargando || codigoTotp.length !== 6}
                  className="w-2/3 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#C4121A] py-3 text-sm font-black text-white hover:bg-[#9E0E15] disabled:opacity-60"
                >
                  {cargando ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
                  <span>Validar MFA</span>
                </button>
              </div>
            </form>
          )}

          {/* ================= ACCESO RÁPIDO PARA EVALUACIÓN / DEMO ================= */}
          <div className="mt-8 border-t border-slate-200 pt-6">
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 text-center mb-3">
              Credenciales rápidas para evaluación
            </p>
            <div className="grid grid-cols-2 gap-2">
              {CUENTAS_DEMO.map((c) => (
                <button
                  key={c.rol}
                  type="button"
                  onClick={() => seleccionarCuentaDemo(c)}
                  className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left transition hover:border-[#C4121A] hover:bg-red-50/50"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm">{c.icono}</span>
                    <span className="text-xs font-black text-slate-900">{c.nombre}</span>
                  </div>
                  <span className="text-[10px] text-slate-500 line-clamp-1">{c.cargo}</span>
                  <span className="mt-1 font-mono text-[10px] font-bold text-slate-600">
                    RUT: {c.rut}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-center text-[10px] text-slate-400">
              Contraseña única predeterminada: <code className="font-mono text-slate-600">Cesfam2026!Segura</code>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
