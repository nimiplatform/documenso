import { useRef, useState } from 'react';
import { Send, Sparkles, Square, X } from 'lucide-react';
import type { DocumensoDocumentDetail, DocumensoLiveSnapshot } from '../documenso/types';
import {
  LEGAL_ASSISTANT_SAFETY_NOTICE,
  LEGAL_QUICK_PROMPTS,
  streamLegalReview,
} from '../nimi/legal-assistant';

interface AiLegalDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly snapshot: DocumensoLiveSnapshot | null;
  readonly selectedDocument: DocumensoDocumentDetail | null;
  readonly serverOrigin: string | null;
}

export function AiLegalDrawer({
  open,
  onClose,
  snapshot,
  selectedDocument,
  serverOrigin,
}: AiLegalDrawerProps) {
  const [prompt, setPrompt] = useState('');
  const [pastedClauseText, setPastedClauseText] = useState('');
  const [output, setOutput] = useState('');
  const [status, setStatus] = useState<'idle' | 'streaming' | 'error' | 'connection-required'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!open) return null;

  const runPrompt = async (text: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setOutput('');
    setErrorMessage(null);
    setStatus('streaming');

    const result = await streamLegalReview({
      prompt: text,
      pastedClauseText,
      snapshot,
      selectedDocument,
      serverOrigin,
      signal: controller.signal,
      onDelta: (_chunk, fullText) => setOutput(fullText),
    });

    if (result.status === 'completed') {
      setOutput(result.text);
      setStatus('idle');
    } else if (result.status === 'canceled') {
      setStatus('idle');
    } else if (result.status === 'connection-required') {
      setStatus('connection-required');
    } else {
      setErrorMessage(result.message);
      setStatus('error');
    }
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-[var(--dm-surface)] border-l border-[var(--dm-border)] shadow-xl flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--dm-border)]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--dm-emerald)]" />
          <h2 className="font-semibold text-sm">AI Document Review Assistant</h2>
        </div>
        <div className="flex items-center gap-2">
          <nimi-model-pill slot-id="legal_assistant" />
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Close AI Document Review"
            className="p-1 rounded hover:bg-[var(--dm-surface-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="px-4 py-2.5 bg-[var(--dm-surface-subtle)] border-b border-[var(--dm-border)] text-xs text-[var(--dm-muted)]">
        {LEGAL_ASSISTANT_SAFETY_NOTICE}
      </div>

      <div className="p-4 flex-1 overflow-y-auto space-y-3">
        <div className="flex flex-wrap gap-2">
          {LEGAL_QUICK_PROMPTS.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={status === 'streaming'}
              onClick={() => {
                setPrompt(item.prompt);
                void runPrompt(item.prompt);
              }}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-[var(--dm-border-strong)] hover:bg-[var(--dm-surface-subtle)]"
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-[var(--dm-muted)]">
            Optional agreement excerpt to review
          </label>
          <textarea
            rows={4}
            value={pastedClauseText}
            onChange={(e) => setPastedClauseText(e.target.value)}
            placeholder="Paste clause text here for plain-English risk review..."
            className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3 py-2 text-xs"
          />
        </div>

        {status === 'connection-required' && (
          <div className="rounded-lg border border-amber-300 bg-[var(--dm-amber-soft)] p-3 text-xs text-[var(--dm-amber)]">
            Connect to Nimi PC in the model pill above to run the on-demand AI Document Review Assistant.
          </div>
        )}

        {errorMessage && (
          <div className="rounded-lg border border-red-300 bg-[var(--dm-red-soft)] p-3 text-xs text-[var(--dm-red)]">
            {errorMessage}
          </div>
        )}

        {output && (
          <div className="rounded-lg border border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] p-3.5 text-sm whitespace-pre-wrap leading-relaxed">
            {output}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (prompt.trim()) void runPrompt(prompt);
        }}
        className="p-3 border-t border-[var(--dm-border)] flex items-end gap-2"
      >
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask about clauses, recipients, or signing readiness..."
          className="flex-1 rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3 py-2 text-sm resize-none"
        />
        {status === 'streaming' ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="p-2.5 rounded-lg bg-[var(--dm-red)] text-white"
            aria-label="Stop generation"
          >
            <Square className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!prompt.trim()}
            className="p-2.5 rounded-lg bg-[var(--dm-emerald)] text-white disabled:opacity-50"
            aria-label="Send prompt"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </aside>
  );
}
