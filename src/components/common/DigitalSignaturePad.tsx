import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenTool } from 'lucide-react';

interface DigitalSignaturePadProps {
  value?: string;
  onChange: (dataUrl: string) => void;
  signerHint?: string;
  disabled?: boolean;
  height?: number;
}

export const DigitalSignaturePad: React.FC<DigitalSignaturePadProps> = ({
  value = '',
  onChange,
  signerHint = 'Tanda tangan di dalam kotak menggunakan jari atau kursor',
  disabled = false,
  height = 150,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const hasStrokeRef = useRef(Boolean(value));
  const [hasStroke, setHasStroke] = useState(Boolean(value));

  const syncCanvasBackgroundAndValue = React.useCallback(
    (imgSrc?: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const logicalW = canvas.clientWidth || 420;
      const logicalH = height;

      if (canvas.width !== Math.round(logicalW * dpr) || canvas.height !== Math.round(logicalH * dpr)) {
        canvas.width = Math.round(logicalW * dpr);
        canvas.height = Math.round(logicalH * dpr);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (imgSrc) {
        const img = new Image();
        img.onload = () => {
          const drawCtx = canvas.getContext('2d');
          if (!drawCtx) return;
          drawCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawCtx.drawImage(img, 0, 0, logicalW, logicalH);
        };
        img.src = imgSrc;
        hasStrokeRef.current = true;
        setHasStroke(true);
      }
    },
    [height]
  );

  useEffect(() => {
    syncCanvasBackgroundAndValue(value || undefined);
  }, [value, syncCanvasBackgroundAndValue]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * (canvas.clientWidth || rect.width),
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const logicalW = canvas.clientWidth || 420;
    if (canvas.width !== Math.round(logicalW * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(height * dpr);
    }

    canvas.setPointerCapture(e.pointerId);
    const pt = getPoint(e);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#0F2942';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawingRef.current = true;
    if (!hasStrokeRef.current) {
      hasStrokeRef.current = true;
      setHasStroke(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const finishStroke = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (e && canvas && canvas.hasPointerCapture(e.pointerId)) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    if (canvas && hasStrokeRef.current) {
      onChange(canvas.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    hasStrokeRef.current = false;
    setHasStroke(false);
    onChange('');
  };

  return (
    <div className="space-y-2">
      <div
        className={`relative rounded-xl border-2 border-dashed bg-white overflow-hidden transition-colors ${
          disabled
            ? 'border-slate-200 bg-slate-50 cursor-not-allowed'
            : hasStroke
            ? 'border-[#1677FF]/60'
            : 'border-slate-300 hover:border-[#1677FF]'
        }`}
      >
        <canvas
          ref={canvasRef}
          style={{ height: `${height}px` }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="w-full block touch-none cursor-crosshair select-none"
        />
        {!hasStroke && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400 px-4 text-center">
            <PenTool className="w-4 h-4 opacity-70" />
            <span className="text-[11px]">{signerHint}</span>
          </div>
        )}
      </div>

      {!disabled && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            {hasStroke ? 'Tanda tangan digital siap disimpan' : 'Belum ada coretan tanda tangan'}
          </span>
          <button
            type="button"
            onClick={handleClear}
            disabled={!hasStroke}
            className="h-7 px-2.5 rounded-lg border border-[#E6EBF1] bg-white hover:bg-slate-50 text-slate-600 disabled:opacity-40 text-[11px] font-medium inline-flex items-center gap-1"
          >
            <Eraser className="w-3 h-3" />
            <span>Bersihkan</span>
          </button>
        </div>
      )}
    </div>
  );
};
