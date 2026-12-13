import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bot,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  menorDiasMed,
  PERMISOS_VISTA,
  stockBodegaMed,
  stockTotalMed,
  stockVitrinaMed,
  useMedicamentos,
  Vista,
} from "../data/demo";
import { consultarAsistenteIAAPI } from "../services/cesfamApi";
import { CodigoRolRBAC, MedicamentoArsenal, UsuarioCESFAM } from "../types/cesfam";

interface MensajeChat {
  id: string;
  rol: "usuario" | "asistente";
  texto: string;
  hora: string;
  motor?: string;
  accion?: { vista: Vista; label: string } | null;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const PREGUNTAS_RAPIDAS = [
  "¿Qué medicamentos están en stock crítico?",
  "¿Qué lotes vencen pronto (FEFO)?",
  "¿Cuánto stock hay de Metformina?",
  "¿Cómo repongo el Carro de Paro?",
  "Normativa controlados D.S. 404/405 ISP",
];

function responderLocalmenteFrontend(
  mensaje: string,
  meds: MedicamentoArsenal[]
): { texto: string; accion: { vista: Vista; label: string } | null } {
  const q = mensaje.toLowerCase();

  let accion: { vista: Vista; label: string } | null = null;
  if (/(carro|paro|unidosis|reponer|solicitar|bodega)/.test(q)) {
    accion = { vista: "carros", label: "Ir a Solicitud de Stock" };
  } else if (/(pdf|excel|reporte)/.test(q)) {
    accion = { vista: "reportes_stock", label: "Ir a Reporte y Solicitud de Stock" };
  } else if (/(vencer|vencimiento|fefo|caduc|dashboard)/.test(q)) {
    accion = { vista: "dashboard", label: "Ir a Reportes y Dashboard" };
  } else if (/(dispens|entregar|receta|tercero)/.test(q)) {
    accion = { vista: "dispensacion", label: "Ir a Entrega de Medicamentos" };
  } else if (/(ges|crónico|cronico|fonasa|cuota)/.test(q)) {
    accion = { vista: "programas", label: "Ir a Programas GES y Crónicos" };
  } else if (/(controlado|404|405|isp|baja)/.test(q)) {
    accion = { vista: "qf", label: "Ir a Panel Químico Farmacéutico" };
  } else if (/(stock|catálogo|catalogo|inventario|cuánto|cuanto)/.test(q)) {
    accion = { vista: "inventario", label: "Ir a Consulta de Stock" };
  }

  const coincidencias = meds.filter(
    (m) =>
      (m.nombre_generico.length >= 4 &&
        q.includes(m.nombre_generico.toLowerCase().split(" ")[0])) ||
      q.includes(m.codigo_cenabast.toLowerCase())
  );

  if (coincidencias.length > 0) {
    const m = coincidencias[0];
    const esDefinicion = /(qué es|que es|para qué sirve|para que sirve|qué hace|que hace|indicación|indicacion|uso de)/.test(q);
    const esLotes = /(lote|lotes|vence|vencen|vencimiento|caduc|este año|este ano|este mes|fefo)/.test(q);

    if (esDefinicion) {
      const tot = stockTotalMed(m);
      const bod = stockBodegaMed(m);
      const vit = stockVitrinaMed(m);
      const desc =
        m.descripcion ||
        `${m.nombre_generico} (${m.concentracion} · ${m.forma_farmaceutica}) pertenece a la categoría ${m.categoria_nombre} del arsenal APS MINSAL.`;
      const notas: string[] = [];
      if (m.es_controlado) notas.push(`Controlado ${m.tipo_controlado} (D.S. 404/405 ISP)`);
      if (m.requiere_cadena_frio) notas.push("Requiere Cadena de Frío (2°C a 8°C)");
      const notaTxt = notas.length ? `\n• Clasificación sanitaria: ${notas.join(" · ")}.` : "";
      return {
        texto: `💊 ${m.nombre_generico} ${m.concentracion} (${m.forma_farmaceutica})\n\n${desc}${notaTxt}\n\n📦 Stock actual en este CESFAM: ${tot} u. (Bodega: ${bod} u. · Vitrina: ${vit} u. · ${m.lotes.length} lote(s)).`,
        accion: { vista: "inventario", label: "Ver ficha en Consulta de Stock" },
      };
    }

    if (esLotes) {
      const anioActual = new Date().getFullYear();
      const matchAnio = q.match(/\b(20\d{2})\b/);
      let anioObj: number | null = matchAnio ? Number(matchAnio[1]) : null;
      if (/(este año|este ano)/.test(q)) anioObj = anioActual;
      else if (/(próximo año|proximo año|proximo ano)/.test(q)) anioObj = anioActual + 1;

      if (anioObj !== null) {
        const filtrados = m.lotes.filter((l) => Number(l.fecha_vencimiento.slice(0, 4)) === anioObj);
        if (filtrados.length === 0) {
          const otros = m.lotes
            .map((l) => `• Lote ${l.numero_lote}: vence ${l.fecha_vencimiento} (${l.stock_total} u.)`)
            .join("\n");
          return {
            texto: `📅 0 lotes de ${m.nombre_generico} ${m.concentracion} vencen en el año ${anioObj}.\n\nLotes actuales (${m.lotes.length}):\n${otros || "• Sin lotes."}`,
            accion: { vista: "inventario", label: "Ver lotes en Consulta de Stock" },
          };
        }
        const detalle = filtrados
          .map(
            (l) =>
              `• Lote ${l.numero_lote}: vence ${l.fecha_vencimiento} (${l.dias_para_vencer <= 0 ? "VENCIDO" : `en ${l.dias_para_vencer} días`}) · ${l.stock_total} u.`
          )
          .join("\n");
        return {
          texto: `📅 Hay ${filtrados.length} lote(s) de ${m.nombre_generico} ${m.concentracion} que vencen en ${anioObj}:\n\n${detalle}`,
          accion: { vista: "dashboard", label: "Ver alertas FEFO en Dashboard" },
        };
      }

      const detalle = m.lotes
        .map(
          (l) =>
            `• Lote ${l.numero_lote}: vence ${l.fecha_vencimiento} (${l.dias_para_vencer <= 0 ? "VENCIDO" : `en ${l.dias_para_vencer}d`}) · ${l.stock_total} u.`
        )
        .join("\n");
      return {
        texto: `📦 ${m.nombre_generico} ${m.concentracion} tiene ${m.lotes.length} lote(s) registrados (FEFO):\n\n${detalle}`,
        accion: { vista: "inventario", label: "Ver en Consulta de Stock" },
      };
    }

    const lineas = coincidencias.slice(0, 5).map((item) => {
      const tot = stockTotalMed(item);
      const bod = stockBodegaMed(item);
      const vit = stockVitrinaMed(item);
      const dias = menorDiasMed(item);
      return `• ${item.nombre_generico} ${item.concentracion} (${item.codigo_cenabast}): ${tot} u. totales (Bodega: ${bod} u. · Vitrina: ${vit} u. · Próx. vence en ${dias}d)`;
    });
    return {
      texto: `Encontré los siguientes medicamentos en el arsenal del CESFAM:\n\n${lineas.join("\n")}`,
      accion: accion ?? { vista: "inventario", label: "Ver en Consulta de Stock" },
    };
  }

  if (/(crítico|critico|quiebre|bajo stock|faltante)/.test(q)) {
    const criticos = meds.filter((m) => stockTotalMed(m) <= m.stock_critico_alerta);
    if (criticos.length === 0) {
      return {
        texto: "No hay medicamentos en umbral de stock crítico en este momento.",
        accion: { vista: "inventario", label: "Ir a Consulta de Stock" },
      };
    }
    const lista = criticos
      .slice(0, 7)
      .map(
        (m) =>
          `• ${m.nombre_generico} ${m.concentracion}: ${stockTotalMed(m)} u. (umbral crítico ≤ ${m.stock_critico_alerta} u.)`
      )
      .join("\n");
    return {
      texto: `Actualmente hay ${criticos.length} medicamento(s) en stock crítico:\n\n${lista}`,
      accion: { vista: "carros", label: "Solicitar Reposición" },
    };
  }

  if (/(vencer|vencimiento|fefo|caduc)/.test(q)) {
    const prox = meds.filter((m) => {
      const d = menorDiasMed(m);
      return d > 0 && d <= 90;
    });
    if (prox.length === 0) {
      return {
        texto: "No hay lotes próximos a vencer dentro de los próximos 90 días bajo regla FEFO.",
        accion: { vista: "dashboard", label: "Ver Dashboard FEFO" },
      };
    }
    const lista = prox
      .slice(0, 7)
      .map((m) => `• ${m.nombre_generico} ${m.concentracion} (vence en ${menorDiasMed(m)} días)`)
      .join("\n");
    return {
      texto: `Bajo regla FEFO, estos ${prox.length} medicamento(s) tienen lotes por vencer (<90 días):\n\n${lista}`,
      accion: { vista: "dashboard", label: "Ver Alertas en Dashboard" },
    };
  }

  if (/(controlado|404|405|isp|psicotrópico|psicotropico)/.test(q)) {
    const ctrl = meds.filter((m) => m.es_controlado);
    const lista = ctrl
      .map((m) => `• ${m.nombre_generico} ${m.concentracion} (${stockTotalMed(m)} u.)`)
      .join("\n");
    return {
      texto:
        "Los psicotrópicos y estupefacientes (D.S. 404/405 ISP) requieren Receta Retenida, Folio de Retención y visación de Químico Farmacéutico.\n\nControlados en arsenal:\n" +
        (lista || "• Sin registros activos."),
      accion: { vista: "qf", label: "Ir a Panel Químico Farmacéutico" },
    };
  }

  if (/(carro|paro|unidosis|precinto)/.test(q)) {
    return {
      texto:
        "En Solicitud de Stock puedes operar:\n• Bodega Central (validación RUT + Contraseña + MFA).\n• Carro de Paro (56 insumos en 4 gavetas con carrito editable y confirmación RUT + Contraseña).\n• Carro Unidosis (armado 24h por paciente/camilla con devolución de sobrantes).",
      accion: { vista: "carros", label: "Ir a Solicitud de Stock" },
    };
  }

  if (/^(hola|buenos d[ií]as|buenas tardes|buenas noches|hey|saludos)[\s!¡.,?¿]*$/.test(q)) {
    return {
      texto: `¡Hola! Soy el Asistente IA de Farmacia Asistencial CESFAM. Monitoreamos ${meds.length} medicamentos en el arsenal APS.\n\nPuedes preguntarme qué es un medicamento, cuántos lotes vencen este año, alertas de stock crítico o preguntas generales de salud.`,
      accion: null,
    };
  }

  return {
    texto: `Soy el Asistente IA de Farmacia Asistencial CESFAM. Actualmente monitoreamos ${meds.length} medicamentos del arsenal APS.\n\nPuedes preguntarme:\n• "¿Qué es Diazepam?" o "¿Para qué sirve la Metformina?"\n• "¿Cuántos lotes de Diazepam vencen este año?"\n• Alertas de stock crítico, FEFO, carros clínicos o preguntas generales.`,
    accion,
  };
}

interface Props {
  rol: CodigoRolRBAC;
  setVista: (v: Vista) => void;
  usuarioAutenticado?: UsuarioCESFAM | null;
}

export const AsistenteIACesfam: React.FC<Props> = ({ rol, setVista, usuarioAutenticado }) => {
  const { meds } = useMedicamentos();
  const permitidas = PERMISOS_VISTA[rol] ?? [];

  const [abierto, setAbierto] = useState(false);
  const [input, setInput] = useState("");
  const [cargando, setCargando] = useState(false);
  const [escuchandoVoz, setEscuchandoVoz] = useState(false);
  const [vozActiva, setVozActiva] = useState(false);
  const [motorActual, setMotorActual] = useState<string>("IA CESFAM en vivo");

  const primerNombre = (usuarioAutenticado?.nombre_completo || "Funcionario").split(" ")[0];
  const CHAT_STORAGE_KEY = "cesfam_asistente_ia_mensajes_v1";

  const crearMensajeBienvenida = (): MensajeChat => ({
    id: "bienvenida",
    rol: "asistente",
    texto: `¡Hola ${primerNombre}! Soy el Asistente IA de Farmacia Asistencial CESFAM. Puedes escribirme o usar el micrófono para consultar stock en vivo, alertas FEFO, carros clínicos o normativas MINSAL/ISP.`,
    hora: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }),
    motor: "IA CESFAM",
  });

  const [mensajes, setMensajes] = useState<MensajeChat[]>(() => {
    try {
      if (typeof window !== "undefined") {
        const guardado = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
        if (guardado) {
          const parsed = JSON.parse(guardado);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {
      // ignore
    }
    return [crearMensajeBienvenida()];
  });

  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(mensajes.slice(-30)));
      }
    } catch {
      // ignore
    }
  }, [mensajes]);

  const limpiarConversacion = () => {
    const inicial = [crearMensajeBienvenida()];
    setMensajes(inicial);
    try {
      window.sessionStorage.removeItem(CHAT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const finChatRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (abierto) {
      finChatRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [mensajes, abierto]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
    };
  }, []);

  const leerEnVozAlta = (texto: string) => {
    try {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const limpio = texto.replace(/[•*#]/g, " ");
      const utter = new SpeechSynthesisUtterance(limpio);
      utter.lang = "es-CL";
      utter.rate = 1.03;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore
    }
  };

  const enviarConsulta = async (textoDirecto?: string) => {
    const pregunta = (textoDirecto ?? input).trim();
    if (!pregunta || cargando) return;

    const hora = new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
    const msgUsuario: MensajeChat = {
      id: `u-${Date.now()}`,
      rol: "usuario",
      texto: pregunta,
      hora,
    };

    const historialPrevio = mensajes.slice(-6).map((m) => ({ rol: m.rol, texto: m.texto }));
    setMensajes((prev) => [...prev, msgUsuario]);
    if (!textoDirecto) setInput("");
    setCargando(true);

    try {
      const resp = await consultarAsistenteIAAPI(pregunta, historialPrevio);
      const motorLabel =
        resp.motor === "gemini-2.5-flash" ? "Gemini 2.5 Flash" : "Asistente IA CESFAM";
      setMotorActual(motorLabel);

      const accionValida =
        resp.accion_sugerida && permitidas.includes(resp.accion_sugerida.vista as Vista)
          ? { vista: resp.accion_sugerida.vista as Vista, label: resp.accion_sugerida.label }
          : null;

      const msgBot: MensajeChat = {
        id: `a-${Date.now()}`,
        rol: "asistente",
        texto: resp.respuesta,
        hora: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }),
        motor: motorLabel,
        accion: accionValida,
      };
      setMensajes((prev) => [...prev, msgBot]);
      if (vozActiva) leerEnVozAlta(resp.respuesta);
    } catch {
      // Fallback local con datos reales del store si el backend está apagado
      const local = responderLocalmenteFrontend(pregunta, meds);
      const accionValida =
        local.accion && permitidas.includes(local.accion.vista) ? local.accion : null;
      const msgBot: MensajeChat = {
        id: `a-${Date.now()}`,
        rol: "asistente",
        texto: local.texto,
        hora: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }),
        motor: "Asistente IA Local",
        accion: accionValida,
      };
      setMensajes((prev) => [...prev, msgBot]);
      if (vozActiva) leerEnVozAlta(local.texto);
    } finally {
      setCargando(false);
    }
  };

  const alternarMicrofono = () => {
    if (escuchandoVoz) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setEscuchandoVoz(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMensajes((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          rol: "asistente",
          texto:
            "Tu navegador no soporta reconocimiento de voz directo. Puedes escribir tu consulta en el cuadro de texto.",
          hora: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = "es-CL";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput(transcript);
          enviarConsulta(transcript);
        }
      };
      recognition.onerror = () => setEscuchandoVoz(false);
      recognition.onend = () => setEscuchandoVoz(false);
      recognitionRef.current = recognition;
      setEscuchandoVoz(true);
      recognition.start();
    } catch {
      setEscuchandoVoz(false);
    }
  };

  return (
    <>
      {/* Banner compacto en Inicio para invitar a conversar con la IA */}
      <section
        aria-label="Asistente IA de Farmacia CESFAM"
        className="asistente-ia-banner flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-red-200 bg-gradient-to-r from-red-50/70 via-white to-amber-50/50 p-4 sm:p-5 shadow-xs"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="inicio-modulo-icon flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#C4121A] text-white shadow-sm">
            <Bot size={24} aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-black text-[#1C0D0F]">
                Asistente IA Farmacéutico CESFAM
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-extrabold text-[#C4121A]">
                <Sparkles size={13} aria-hidden /> Voz y Texto en Vivo
              </span>
            </div>
            <p className="mt-0.5 text-sm font-medium text-slate-600">
              Pregunta o habla por micrófono sobre stock disponible, alertas FEFO, carros clínicos o normativa MINSAL/ISP.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="btn-accion-principal inline-flex items-center gap-2 rounded-xl bg-[#C4121A] px-5 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-[#9E0E15] cursor-pointer"
        >
          <MessageSquare size={18} aria-hidden />
          <span>Abrir Chat IA</span>
        </button>
      </section>

      {/* Botón flotante inferior derecho */}
      {!abierto && (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          aria-label="Abrir Asistente IA CESFAM"
          className="btn-accion-principal fixed bottom-6 right-6 z-40 flex items-center gap-2.5 rounded-full bg-[#C4121A] px-5 py-3.5 text-sm font-black text-white shadow-xl ring-4 ring-red-200/70 transition hover:scale-105 hover:bg-[#9E0E15] cursor-pointer"
        >
          <Bot size={21} aria-hidden />
          <span className="hidden sm:inline">Asistente IA</span>
        </button>
      )}

      {/* Ventana de Chat IA desplegable */}
      {abierto && (
        <aside
          role="dialog"
          aria-label="Chat Asistente IA Farmacia CESFAM"
          className="asistente-ia-modal fixed bottom-4 right-4 z-50 flex h-[600px] max-h-[82vh] w-[calc(100vw-2rem)] max-w-md flex-col overflow-hidden rounded-3xl border-2 border-[#C4121A]/40 bg-white shadow-2xl"
        >
          {/* Cabecera del Chat */}
          <div className="flex items-center justify-between gap-2 bg-[#1A0B0E] px-5 py-4 text-white">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#C4121A] text-white shadow-sm">
                <Bot size={21} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-black text-white">Asistente IA CESFAM</p>
                <p className="truncate text-xs font-semibold text-emerald-300">
                  ● En línea · {motorActual}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={limpiarConversacion}
                title="Limpiar conversación de esta sesión"
                aria-label="Limpiar conversación"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-slate-200 transition hover:bg-white/20 hover:text-white cursor-pointer"
              >
                <Trash2 size={16} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => {
                  const nuevo = !vozActiva;
                  setVozActiva(nuevo);
                  if (!nuevo && "speechSynthesis" in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                title={vozActiva ? "Silenciar lectura automática" : "Activar lectura por voz"}
                aria-label={vozActiva ? "Silenciar voz" : "Activar voz"}
                className={`rounded-xl p-2 transition cursor-pointer ${
                  vozActiva
                    ? "bg-[#C4121A] text-white"
                    : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                {vozActiva ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
              <button
                type="button"
                onClick={() => setAbierto(false)}
                aria-label="Cerrar chat IA"
                className="rounded-xl bg-white/10 p-2 text-slate-200 transition hover:bg-white/20 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Chips de Preguntas Rápidas */}
          <div className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
            {PREGUNTAS_RAPIDAS.map((preg) => (
              <button
                key={preg}
                type="button"
                onClick={() => enviarConsulta(preg)}
                disabled={cargando}
                className="asistente-ia-chip shrink-0 rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-bold text-[#9E0E15] transition hover:bg-red-50 disabled:opacity-50 cursor-pointer"
              >
                {preg}
              </button>
            ))}
          </div>

          {/* Historial de Mensajes */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4 bg-[#FCF9F9]">
            {mensajes.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.rol === "usuario" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs whitespace-pre-line ${
                    m.rol === "usuario"
                      ? "asistente-ia-msg-user rounded-br-sm bg-[#C4121A] font-semibold text-white"
                      : "asistente-ia-msg-bot rounded-bl-sm border border-slate-200 bg-white font-medium text-slate-800"
                  }`}
                >
                  <p>{m.texto}</p>

                  {m.accion && (
                    <button
                      type="button"
                      onClick={() => {
                        setAbierto(false);
                        setVista(m.accion!.vista);
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-black text-[#C4121A] transition hover:bg-[#C4121A] hover:text-white cursor-pointer"
                    >
                      <span>{m.accion.label}</span>
                      <ArrowRight size={14} aria-hidden />
                    </button>
                  )}
                </div>

                <div className="mt-1 flex items-center gap-2 px-1 text-xs text-slate-400">
                  <span>{m.hora}</span>
                  {m.rol === "asistente" && (
                    <button
                      type="button"
                      onClick={() => leerEnVozAlta(m.texto)}
                      title="Escuchar respuesta"
                      className="inline-flex items-center gap-1 font-bold text-slate-500 hover:text-[#C4121A] cursor-pointer"
                    >
                      <Volume2 size={13} /> Escuchar
                    </button>
                  )}
                </div>
              </div>
            ))}

            {cargando && (
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                <Loader2 size={15} className="animate-spin text-[#C4121A]" />
                <span>Consultando inventario y asistente IA...</span>
              </div>
            )}
            <div ref={finChatRef} />
          </div>

          {/* Barra de Entrada (Texto + Micrófono + Enviar) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              enviarConsulta();
            }}
            className="flex items-center gap-2 border-t border-slate-200 bg-white p-3"
          >
            <button
              type="button"
              onClick={alternarMicrofono}
              title={escuchandoVoz ? "Detener micrófono" : "Hablar pregunta por micrófono"}
              aria-label={escuchandoVoz ? "Detener micrófono" : "Dictar por voz"}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition cursor-pointer ${
                escuchandoVoz
                  ? "animate-pulse border-[#C4121A] bg-[#C4121A] text-white"
                  : "border-slate-300 bg-slate-50 text-slate-700 hover:border-[#C4121A] hover:text-[#C4121A]"
              }`}
            >
              {escuchandoVoz ? <MicOff size={18} /> : <Mic size={18} />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                escuchandoVoz ? "Escuchando tu voz..." : "Escribe o habla tu pregunta..."
              }
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#C4121A] focus:outline-none"
            />

            <button
              type="submit"
              disabled={!input.trim() || cargando}
              aria-label="Enviar consulta"
              className="btn-accion-principal flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#C4121A] text-white shadow-sm transition hover:bg-[#9E0E15] disabled:opacity-40 cursor-pointer"
            >
              <Send size={17} aria-hidden />
            </button>
          </form>
        </aside>
      )}
    </>
  );
};
