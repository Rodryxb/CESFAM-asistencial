import React, { useEffect, useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";

interface FirmaPadProps {
  titulo?: string;
  firmante?: string;
  requerido?: boolean;
  altura?: number;
  value: string;
  onChange: (dataUrl: string) => void;
}

/**
 * Componente reutilizable de Firma Manuscrita en HTML5 Canvas (Mouse / Táctil).
 * Exporta imagen PNG Base64 lista para incrustar en comprobantes oficiales y actas Q.F.
 */
export const FirmaPad: React.FC<FirmaPadProps> = ({
  titulo = "Firma Manuscrita del Funcionario que Entrega",
  firmante,
  requerido = true,
  altura = 128,
  value,
  onChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dibujando, setDibujando] = useState(false);
  const [tieneTrazo, setTieneTrazo] = useState(Boolean(value));

  useEffect(() => {
    setTieneTrazo(Boolean(value));
  }, [value]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0) {
      canvas.width = Math.floor(rect.width * ratio);
      canvas.height = Math.floor(altura * ratio);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.scale(ratio, ratio);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = "#0f172a";
      }
    }
  }, [altura]);

  const obtenerPosicion = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const iniciarTrazo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = obtenerPosicion(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setDibujando(true);
  };

  const moverTrazo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = obtenerPosicion(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!tieneTrazo) setTieneTrazo(true);
  };

  const terminarTrazo = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setDibujando(false);
    setTieneTrazo(true);
    onChange(canvas.toDataURL("image/png"));
  };

  const limpiar = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setTieneTrazo(false);
    onChange("");
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          <PenLine className="w-3.5 h-3.5 text-red-700" />
          <span>{titulo}</span>
          {requerido && <span className="text-red-600">*</span>}
        </label>
        <button
          type="button"
          onClick={limpiar}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1 rounded-lg transition"
        >
          <Eraser className="w-3.5 h-3.5" />
          Limpiar
        </button>
      </div>

      <div className="relative rounded-xl border-2 border-dashed border-slate-300 bg-white overflow-hidden select-none">
        <canvas
          ref={canvasRef}
          onPointerDown={iniciarTrazo}
          onPointerMove={moverTrazo}
          onPointerUp={terminarTrazo}
          onPointerLeave={terminarTrazo}
          style={{ width: "100%", height: `${altura}px`, touchAction: "none" }}
          className="block cursor-crosshair"
        />
        {!tieneTrazo && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400 gap-1.5">
            <PenLine className="w-4 h-4" />
            <span>Dibuje su firma aquí con el mouse o pantalla táctil</span>
          </div>
        )}
        <div className="pointer-events-none absolute left-6 right-6 bottom-5 border-b border-slate-200" />
      </div>

      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>
          {firmante ? (
            <>
              Firmante: <strong className="text-slate-800">{firmante}</strong>
            </>
          ) : (
            "La firma quedará estampada en el comprobante oficial imprimible"
          )}
        </span>
        {tieneTrazo && (
          <span className="text-emerald-700 font-semibold">Firma capturada</span>
        )}
      </div>
    </div>
  );
};
