import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  FilePlus2,
  Scale,
  ShieldAlert,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SigningDocument } from '../documenso/types';
import {
  materializeContractDraft,
  SAMPLE_DEAL_TERMS_PROMPT,
  SLOT_LEGAL_ASSISTANT,
  streamDraftContract,
  streamReviewContractRisks,
  type GeneratedContractDraft,
} from '../nimi/legal-assistant';

export type AiLegalTab = 'draft' | 'review';

export interface AiLegalDrawerProps {
  readonly open: boolean;
  readonly initialTab?: AiLegalTab;
  readonly activeDocumentId?: string | null;
  readonly documents: readonly SigningDocument[];
  readonly onClose: () => void;
  readonly onCreateDraftDocument: (doc: SigningDocument) => void;
}

const CONTRACT_TYPE_HINTS = [
  'Auto-detect',
  'Confidentiality (NDA)',
  'Freelance Services Agreement',
  'Consulting Statement of Work',
  'Lease Addendum',
  'Commercial Agreement',
] as const;

export function AiLegalDrawer({
  open,
  initialTab = 'draft',
  activeDocumentId,
  documents,
  onClose,
  onCreateDraftDocument,
}: AiLegalDrawerProps) {
  const [tab, setTab] = useState<AiLegalTab>(initialTab);

  // Tab 1: Deal Terms -> Contract Draft
  const [dealTerms, setDealTerms] = useState('');
  const [contractTypeHint, setContractTypeHint] = useState<string>('Auto-detect');
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftRawStream, setDraftRawStream] = useState('');
  const [generatedDraft, setGeneratedDraft] = useState<GeneratedContractDraft | null>(null);

  // Tab 2: Plain-English Clause & Risk Reviewer
  const [reviewDocId, setReviewDocId] = useState<string>(
    activeDocumentId ?? documents[0]?.id ?? '',
  );
  const [perspectiveFocus, setPerspectiveFocus] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewOutput, setReviewOutput] = useState('');
  const [copied, setCopied] = useState(false);

  const [errorMessage, setErrorMessage] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const anyBusy = draftBusy || reviewBusy;

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setErrorMessage('');
      if (activeDocumentId && documents.some((d) => d.id === activeDocumentId)) {
        setReviewDocId(activeDocumentId);
      } else if (!documents.some((d) => d.id === reviewDocId)) {
        setReviewDocId(documents[0]?.id ?? '');
      }
    }
  }, [open, initialTab, activeDocumentId, documents, reviewDocId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement?.tagName.toUpperCase() === 'NIMI-SHELL') return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const stopActive = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const selectedReviewDoc = useMemo(
    () => documents.find((d) => d.id === reviewDocId) ?? documents[0] ?? null,
    [documents, reviewDocId],
  );

  if (!open) return null;

  const handleDraftContract = async () => {
    if (!dealTerms.trim()) {
      setErrorMessage('Please describe the parties, deliverables, fees, and key terms first.');
      return;
    }
    stopActive();
    const controller = new AbortController();
    abortRef.current = controller;
    setDraftBusy(true);
    setErrorMessage('');
    setDraftRawStream('');
    setGeneratedDraft(null);

    const outcome = await streamDraftContract({
      dealTerms,
      contractTypeHint,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => setDraftRawStream(accumulated),
    });

    if (abortRef.current === controller) abortRef.current = null;
    setDraftBusy(false);

    if (outcome.status === 'connection-required' || outcome.status === 'cancelled') {
      return;
    }
    if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
      return;
    }
    setGeneratedDraft(outcome.draft);
  };

  const handleCreateDraft = () => {
    if (!generatedDraft) return;
    const createdDoc = materializeContractDraft(generatedDraft);
    onCreateDraftDocument(createdDoc);
    setGeneratedDraft(null);
    setDealTerms('');
    onClose();
  };

  const handleRunRiskReview = async () => {
    if (!selectedReviewDoc) return;
    stopActive();
    const controller = new AbortController();
    abortRef.current = controller;
    setReviewBusy(true);
    setErrorMessage('');
    setReviewOutput('');
    setCopied(false);

    const outcome = await streamReviewContractRisks({
      doc: selectedReviewDoc,
      perspectiveFocus: perspectiveFocus.trim() || undefined,
      signal: controller.signal,
      onDelta: (_delta, accumulated) => setReviewOutput(accumulated),
    });

    if (abortRef.current === controller) abortRef.current = null;
    setReviewBusy(false);

    if (outcome.status === 'connection-required' || outcome.status === 'cancelled') {
      return;
    }
    if (outcome.status === 'failed') {
      setErrorMessage(outcome.message);
      return;
    }
    setReviewOutput(outcome.review);
  };

  const handleCopyReview = async () => {
    if (!reviewOutput) return;
    try {
      await navigator.clipboard.writeText(reviewOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable in restricted browser/test context
    }
  };

  return (
    <div className="no-print fixed inset-0 z-40 flex justify-end bg-slate-950/45 backdrop-blur-[1px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="documenso-ai-drawer-title"
        data-testid="documenso-ai-drawer"
        className="flex h-full w-full max-w-xl flex-col border-l border-[var(--dm-border-strong)] bg-[var(--dm-surface)] shadow-2xl"
      >
        {/* Header with the ONLY mounted <nimi-model-pill slot-id="legal_assistant"> */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--dm-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--dm-emerald)]" aria-hidden="true" />
            <h2 id="documenso-ai-drawer-title" className="text-sm font-bold text-[var(--dm-text)]">
              AI Contract Drafter &amp; Risk Reviewer
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <nimi-model-pill slot-id={SLOT_LEGAL_ASSISTANT} />
            <button
              type="button"
              data-testid="documenso-ai-close-btn"
              onClick={() => {
                stopActive();
                onClose();
              }}
              aria-label="Close AI Legal Assistant"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[var(--dm-border)] px-4 pt-2">
          <button
            type="button"
            data-testid="documenso-ai-tab-draft"
            onClick={() => {
              setErrorMessage('');
              setTab('draft');
            }}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
              tab === 'draft'
                ? 'border-[var(--dm-emerald)] text-[var(--dm-emerald)]'
                : 'border-transparent text-[var(--dm-muted)] hover:text-[var(--dm-text)]'
            }`}
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Deal Terms → Draft</span>
          </button>
          <button
            type="button"
            data-testid="documenso-ai-tab-review"
            onClick={() => {
              setErrorMessage('');
              setTab('review');
            }}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
              tab === 'review'
                ? 'border-[var(--dm-emerald)] text-[var(--dm-emerald)]'
                : 'border-transparent text-[var(--dm-muted)] hover:text-[var(--dm-text)]'
            }`}
          >
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clause &amp; Risk Reviewer</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
          {/* Mandatory Non-Legal-Advice Disclaimer */}
          <div
            data-testid="documenso-ai-disclaimer"
            className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-[var(--dm-amber-soft)] px-3.5 py-2.5 text-[11px] leading-relaxed text-[var(--dm-text-secondary)]"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--dm-amber)]"
              aria-hidden="true"
            />
            <div>
              <span className="font-bold text-[var(--dm-text)]">Not Legal Advice:</span>{' '}
              AI-generated contract drafts and clause risk reviews run on demand through your chosen Nimi Runtime model as informational drafting aids only. Consult qualified legal counsel before executing binding agreements.
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              data-testid="documenso-ai-error"
              className="rounded-xl border border-red-500/40 bg-[var(--dm-red-soft)] px-3.5 py-2.5 font-medium text-[var(--dm-red)]"
            >
              {errorMessage}
            </div>
          )}

          {tab === 'draft' && (
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="documenso-ai-deal-terms"
                    className="font-semibold text-[var(--dm-muted)]"
                  >
                    Describe parties, deliverables, fee, term &amp; confidentiality
                  </label>
                  <button
                    type="button"
                    data-testid="documenso-ai-sample-btn"
                    onClick={() => {
                      setDealTerms(SAMPLE_DEAL_TERMS_PROMPT);
                      setErrorMessage('');
                    }}
                    className="rounded-full border border-emerald-600/35 bg-[var(--dm-emerald-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--dm-emerald)] hover:opacity-90"
                  >
                    Load Sample Deal Terms
                  </button>
                </div>
                <textarea
                  id="documenso-ai-deal-terms"
                  data-testid="documenso-ai-input"
                  rows={5}
                  value={dealTerms}
                  onChange={(e) => setDealTerms(e.target.value)}
                  placeholder="Describe the contracting parties (names, emails, roles), deliverables or scope, fee/payment schedule, IP ownership, confidentiality duration, termination notice, and governing law..."
                  className="w-full rounded-xl border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] p-3 text-xs leading-relaxed text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="documenso-ai-category"
                  className="mb-1.5 block font-semibold text-[var(--dm-muted)]"
                >
                  Agreement Category
                </label>
                <select
                  id="documenso-ai-category"
                  value={contractTypeHint}
                  onChange={(e) => setContractTypeHint(e.target.value)}
                  className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                >
                  {CONTRACT_TYPE_HINTS.map((hint) => (
                    <option key={hint} value={hint}>
                      {hint}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="documenso-ai-draft-btn"
                  disabled={anyBusy}
                  onClick={handleDraftContract}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)] disabled:opacity-45"
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{draftBusy ? 'Drafting contract...' : 'Generate Contract Draft'}</span>
                </button>
                {draftBusy && (
                  <button
                    type="button"
                    onClick={stopActive}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--dm-red)] px-3 py-2 text-xs font-semibold text-white"
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                )}
              </div>

              {draftBusy && draftRawStream && (
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] p-3 font-mono text-[11px] text-[var(--dm-text-secondary)]">
                  {draftRawStream}
                </pre>
              )}

              {generatedDraft && (
                <div
                  data-testid="documenso-ai-draft-preview"
                  className="space-y-3 rounded-2xl border border-[var(--dm-emerald)]/40 bg-[var(--dm-surface-subtle)] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--dm-emerald)]">
                        Structured Draft · {generatedDraft.clauses.length} clauses · {generatedDraft.fields.length} signature fields
                      </span>
                      <h3 className="mt-0.5 text-sm font-bold text-[var(--dm-text)]">
                        {generatedDraft.title}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-[var(--dm-muted)]">
                        {generatedDraft.summary}
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="documenso-ai-create-btn"
                      onClick={handleCreateDraft}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-3.5 py-2 text-xs font-bold text-white hover:bg-[var(--dm-emerald-hover)]"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Create Draft Document</span>
                    </button>
                  </div>

                  {/* Recipients preview */}
                  <div className="flex flex-wrap gap-1.5">
                    {generatedDraft.recipients.map((r, i) => (
                      <span
                        key={`${r.email}-${i}`}
                        className="rounded-full border border-[var(--dm-border)] bg-[var(--dm-surface)] px-2.5 py-0.5 text-[11px] text-[var(--dm-text-secondary)]"
                      >
                        <strong className="text-[var(--dm-text)]">{r.role}:</strong> {r.name} ({r.email})
                      </span>
                    ))}
                  </div>

                  {/* Clauses preview */}
                  <ol className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {generatedDraft.clauses.map((clause) => (
                      <li
                        key={clause.id}
                        className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-2.5"
                      >
                        <div className="font-semibold text-[var(--dm-text)]">{clause.heading}</div>
                        <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-[var(--dm-muted)]">
                          {clause.body}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          )}

          {tab === 'review' && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="documenso-ai-review-doc"
                  className="mb-1.5 block font-semibold text-[var(--dm-muted)]"
                >
                  Document to Review
                </label>
                <select
                  id="documenso-ai-review-doc"
                  value={selectedReviewDoc?.id ?? ''}
                  onChange={(e) => setReviewDocId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--dm-text)]"
                >
                  {documents.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.title} ({doc.clauses.length} clauses · {doc.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="documenso-ai-review-focus"
                  className="mb-1.5 block font-semibold text-[var(--dm-muted)]"
                >
                  Optional review lens or party perspective
                </label>
                <input
                  id="documenso-ai-review-focus"
                  type="text"
                  value={perspectiveFocus}
                  onChange={(e) => setPerspectiveFocus(e.target.value)}
                  placeholder="e.g. Representing Independent Contractor — flag IP traps, payment terms & liability caps"
                  className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="documenso-ai-review-btn"
                  disabled={anyBusy || !selectedReviewDoc}
                  onClick={handleRunRiskReview}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)] disabled:opacity-45"
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{reviewBusy ? 'Reviewing clauses...' : 'Review Clauses & Risks'}</span>
                </button>
                {reviewBusy && (
                  <button
                    type="button"
                    onClick={stopActive}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--dm-red)] px-3 py-2 text-xs font-semibold text-white"
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>Stop</span>
                  </button>
                )}
              </div>

              {reviewOutput && (
                <div className="space-y-2 rounded-2xl border border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--dm-emerald)]">
                      Plain-English Clause &amp; Risk Review
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyReview}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--dm-border)] bg-[var(--dm-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dm-text-secondary)] hover:border-[var(--dm-emerald)]"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3 w-3 text-[var(--dm-emerald)]" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <ClipboardCopy className="h-3 w-3" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div
                    data-testid="documenso-ai-review-output"
                    className="max-h-[420px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-3.5 text-xs leading-relaxed text-[var(--dm-text)]"
                  >
                    {reviewOutput}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
