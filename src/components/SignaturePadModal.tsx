import { Check, Eraser, PenTool, RotateCcw, Type, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { deriveInitials, renderTypedSignatureSvgDataUrl } from '../documenso/engine';
import {
  SIGNATURE_FONTS,
  type FieldType,
  type Recipient,
  type SignatureFieldValue,
  type SignatureFontId,
  type SignatureMode,
} from '../documenso/types';

export interface SignaturePadModalProps {
  readonly open: boolean;
  readonly fieldType: Extract<FieldType, 'signature' | 'initials'>;
  readonly fieldLabel: string;
  readonly recipient: Recipient;
  readonly onClose: () => void;
  readonly onApply: (value: SignatureFieldValue, applyToAllRecipientSignatures: boolean) => void;
}

interface StrokePoint {
  readonly x: number;
  readonly y: number;
}

const INK_SWATCHES = [
  { id: 'obsidian', label: 'Obsidian Ink', hex: '#0F172A' },
  { id: 'navy', label: 'Executive Navy', hex: '#1E3A8A' },
  { id: 'emerald', label: 'Forest Emerald', hex: '#065F46' },
] as const;

function strokesToSvgPath(strokes: readonly (readonly StrokePoint[])[]): string {
  const parts: string[] = [];
  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    if (stroke.length === 1) {
      parts.push(`M${stroke[0].x.toFixed(1)},${stroke[0].y.toFixed(1)} l0.5,0.5`);
      continue;
    }
    let path = `M${stroke[0].x.toFixed(1)},${stroke[0].y.toFixed(1)}`;
    for (let i = 1; i < stroke.length - 1; i += 1) {
      const midX = (stroke[i].x + stroke[i + 1].x) / 2;
      const midY = (stroke[i].y + stroke[i + 1].y) / 2;
      path += ` Q${stroke[i].x.toFixed(1)},${stroke[i].y.toFixed(1)} ${midX.toFixed(1)},${midY.toFixed(1)}`;
    }
    const last = stroke[stroke.length - 1];
    path += ` L${last.x.toFixed(1)},${last.y.toFixed(1)}`;
    parts.push(path);
  }
  return parts.join(' ');
}

function strokesToSvgDataUrl(
  strokes: readonly (readonly StrokePoint[])[],
  width: number,
  height: number,
  inkColor: string,
): string {
  const path = strokesToSvgPath(strokes);
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<path d="${path}" fill="none" stroke="${inkColor}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,
    '</svg>',
  ].join('');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function SignaturePadModal({
  open,
  fieldType,
  fieldLabel,
  recipient,
  onClose,
  onApply,
}: SignaturePadModalProps) {
  const isInitials = fieldType === 'initials';
  const defaultTypedText = isInitials ? deriveInitials(recipient.name) : recipient.name;

  const [mode, setMode] = useState<SignatureMode>('type');
  const [typedText, setTypedText] = useState(defaultTypedText);
  const [fontId, setFontId] = useState<SignatureFontId>('caveat');
  const [inkColor, setInkColor] = useState<string>(INK_SWATCHES[0].hex);
  const [strokes, setStrokes] = useState<StrokePoint[][]>([]);
  const [applyToAll, setApplyToAll] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<boolean>(false);
  const currentStrokeRef = useRef<StrokePoint[]>([]);

  useEffect(() => {
    if (open) {
      setTypedText(isInitials ? deriveInitials(recipient.name) : recipient.name);
      setStrokes([]);
      setApplyToAll(false);
    }
  }, [open, isInitials, recipient.name]);

  const redrawCanvas = useCallback(
    (allStrokes: readonly (readonly StrokePoint[])[], color: string) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const stroke of allStrokes) {
        if (stroke.length === 0) continue;
        ctx.beginPath();
        ctx.moveTo(stroke[0].x, stroke[0].y);
        if (stroke.length === 1) {
          ctx.lineTo(stroke[0].x + 0.5, stroke[0].y + 0.5);
        } else {
          for (let i = 1; i < stroke.length - 1; i += 1) {
            const midX = (stroke[i].x + stroke[i + 1].x) / 2;
            const midY = (stroke[i].y + stroke[i + 1].y) / 2;
            ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, midX, midY);
          }
          const last = stroke[stroke.length - 1];
          ctx.lineTo(last.x, last.y);
        }
        ctx.stroke();
      }
    },
    [],
  );

  useEffect(() => {
    if (open && mode === 'draw') {
      redrawCanvas(strokes, inkColor);
    }
  }, [open, mode, strokes, inkColor, redrawCanvas]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const toCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawingRef.current = true;
    const pt = toCanvasPoint(event);
    currentStrokeRef.current = [pt];
    redrawCanvas([...strokes, currentStrokeRef.current], inkColor);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = toCanvasPoint(event);
    currentStrokeRef.current.push(pt);
    redrawCanvas([...strokes, currentStrokeRef.current], inkColor);
  };

  const finishStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (currentStrokeRef.current.length > 0) {
      const committed = [...currentStrokeRef.current];
      currentStrokeRef.current = [];
      setStrokes((prev) => [...prev, committed]);
    }
  };

  const canSubmit =
    mode === 'draw' ? strokes.length > 0 : typedText.trim().length > 0;

  const handleApplySignature = () => {
    const nowIso = new Date().toISOString();
    if (mode === 'draw') {
      if (strokes.length === 0) return;
      const canvas = canvasRef.current;
      let dataUrl = '';
      if (canvas) {
        try {
          dataUrl = canvas.toDataURL('image/png');
        } catch {
          dataUrl = '';
        }
      }
      if (!dataUrl || dataUrl === 'data:,') {
        dataUrl = strokesToSvgDataUrl(strokes, 520, 176, inkColor);
      }
      const svgPath = strokesToSvgPath(strokes);
      onApply(
        {
          mode: 'draw',
          text: defaultTypedText,
          dataUrl,
          svgPath,
          inkColor,
          signedAt: nowIso,
          signedByName: recipient.name,
          signedByEmail: recipient.email,
        },
        applyToAll,
      );
      return;
    }

    const cleanText = typedText.trim();
    if (!cleanText) return;
    const dataUrl = renderTypedSignatureSvgDataUrl(cleanText, fontId, inkColor);
    onApply(
      {
        mode: 'type',
        text: cleanText,
        dataUrl,
        fontId,
        inkColor,
        signedAt: nowIso,
        signedByName: recipient.name,
        signedByEmail: recipient.email,
      },
      applyToAll,
    );
  };

  const selectedFontMeta = SIGNATURE_FONTS.find((f) => f.id === fontId) ?? SIGNATURE_FONTS[0];

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sig-pad-modal-title"
        data-testid="documenso-signature-pad-modal"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--dm-border)] px-5 py-3.5">
          <div>
            <h2 id="sig-pad-modal-title" className="text-sm font-bold text-[var(--dm-text)]">
              {isInitials ? 'Adopt Your Initials' : 'Adopt Your Signature'}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--dm-muted)]">
              {fieldLabel} · Signing as <span className="font-semibold text-[var(--dm-text-secondary)]">{recipient.name}</span> ({recipient.email})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature pad"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Tabs & Ink Swatches */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] px-5 py-2.5">
          <div className="inline-flex rounded-lg border border-[var(--dm-border)] bg-[var(--dm-surface)] p-0.5">
            <button
              type="button"
              data-testid="documenso-sig-tab-type"
              onClick={() => setMode('type')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'type'
                  ? 'bg-[var(--dm-emerald)] text-white shadow-xs'
                  : 'text-[var(--dm-muted)] hover:text-[var(--dm-text)]'
              }`}
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Type Calligraphic</span>
            </button>
            <button
              type="button"
              data-testid="documenso-sig-tab-draw"
              onClick={() => setMode('draw')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                mode === 'draw'
                  ? 'bg-[var(--dm-emerald)] text-white shadow-xs'
                  : 'text-[var(--dm-muted)] hover:text-[var(--dm-text)]'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Draw Freehand</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-[var(--dm-muted)]">Ink</span>
            {INK_SWATCHES.map((swatch) => (
              <button
                key={swatch.id}
                type="button"
                aria-label={swatch.label}
                title={swatch.label}
                onClick={() => setInkColor(swatch.hex)}
                className={`h-5 w-5 rounded-full border-2 transition-transform ${
                  inkColor === swatch.hex
                    ? 'scale-110 border-[var(--dm-emerald)] ring-2 ring-[var(--dm-emerald-ring)]'
                    : 'border-white shadow-xs'
                }`}
                style={{ backgroundColor: swatch.hex }}
              />
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 p-5">
          {mode === 'type' ? (
            <>
              <div>
                <label
                  htmlFor="documenso-sig-type-input"
                  className="mb-1.5 block text-xs font-semibold text-[var(--dm-muted)]"
                >
                  {isInitials ? 'Type initials' : 'Type your full legal name'}
                </label>
                <input
                  id="documenso-sig-type-input"
                  data-testid="documenso-sig-type-input"
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder={isInitials ? 'e.g. DS' : 'e.g. Devon Sato'}
                  className="w-full rounded-xl border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3.5 py-2.5 text-sm font-medium text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                />
              </div>

              {/* 3 crisp calligraphic font cards */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {SIGNATURE_FONTS.map((font) => {
                  const selected = font.id === fontId;
                  return (
                    <button
                      key={font.id}
                      type="button"
                      data-testid={`documenso-sig-font-${font.id}`}
                      onClick={() => setFontId(font.id)}
                      className={`flex flex-col items-center justify-between rounded-xl border p-3 text-center transition-all ${
                        selected
                          ? 'border-[var(--dm-emerald)] bg-[var(--dm-emerald-soft)] ring-2 ring-[var(--dm-emerald-ring)]'
                          : 'border-[var(--dm-border)] bg-white hover:border-[var(--dm-border-strong)]'
                      }`}
                    >
                      <span
                        className="flex min-h-[52px] w-full items-center justify-center truncate px-1 text-2xl"
                        style={{
                          fontFamily: font.fontFamily,
                          fontStyle: font.fontStyle,
                          color: inkColor,
                        }}
                      >
                        {typedText.trim() || defaultTypedText}
                      </span>
                      <span className="mt-1.5 text-[11px] font-semibold text-slate-700">
                        {font.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Live Stamp Preview */}
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-5 text-center">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Signature Preview · {selectedFontMeta.label}
                </span>
                <div
                  className="mt-1 min-h-[60px] text-4xl leading-snug"
                  style={{
                    fontFamily: selectedFontMeta.fontFamily,
                    fontStyle: selectedFontMeta.fontStyle,
                    color: inkColor,
                  }}
                >
                  {typedText.trim() || 'Signature'}
                </div>
                <div className="mx-auto mt-1 h-px w-64 bg-slate-200" />
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white">
                <canvas
                  ref={canvasRef}
                  data-testid="documenso-sig-draw-canvas"
                  width={520}
                  height={176}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishStroke}
                  onPointerCancel={finishStroke}
                  className="block h-44 w-full cursor-crosshair touch-none"
                />
                {strokes.length === 0 && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400">
                    <PenTool className="mb-1.5 h-5 w-5 opacity-60" aria-hidden="true" />
                    <span className="text-xs font-medium">
                      Draw your {isInitials ? 'initials' : 'signature'} with mouse or touch
                    </span>
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-8 bottom-6 border-b border-slate-200" />
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--dm-muted)]">
                  {strokes.length === 0
                    ? 'No strokes drawn yet'
                    : `${strokes.length} stroke${strokes.length === 1 ? '' : 's'} captured`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--dm-border)] px-2.5 py-1 text-xs font-medium text-[var(--dm-text-secondary)] hover:bg-[var(--dm-surface-subtle)] disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    disabled={strokes.length === 0}
                    onClick={() => setStrokes([])}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--dm-border)] px-2.5 py-1 text-xs font-medium text-[var(--dm-text-secondary)] hover:bg-[var(--dm-surface-subtle)] disabled:opacity-40"
                  >
                    <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {!isInitials && (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs text-[var(--dm-text-secondary)]">
              <input
                type="checkbox"
                checked={applyToAll}
                onChange={(e) => setApplyToAll(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--dm-emerald)]"
              />
              <span>Also stamp any other unsigned Signature fields assigned to {recipient.name}</span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] px-5 py-3">
          <p className="text-[11px] text-[var(--dm-muted)]">
            Stamping records signer identity &amp; timestamp in the SHA-256 audit log.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dm-text-secondary)] hover:bg-[var(--dm-surface-subtle)]"
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid="documenso-sig-apply-btn"
              disabled={!canSubmit}
              onClick={handleApplySignature}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)] disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stamp {isInitials ? 'Initials' : 'Signature'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
