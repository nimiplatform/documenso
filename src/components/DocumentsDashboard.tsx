import {
  CheckCircle2,
  Clock,
  Copy,
  FileEdit,
  FilePlus2,
  FileText,
  FolderOpen,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { computeFieldProgress } from '../documenso/engine';
import {
  RECIPIENT_COLOR_TOKENS,
  type DocumentStatus,
  type SigningDocument,
} from '../documenso/types';
import { DocumensoVerifiedIcon } from './DocumensoLogo';

export type DocumentFilterStatus = 'all' | DocumentStatus;

export interface DocumentsDashboardProps {
  readonly documents: readonly SigningDocument[];
  readonly onOpenDocument: (documentId: string) => void;
  readonly onCreateBlankDocument: () => void;
  readonly onDuplicateDocument: (documentId: string) => void;
  readonly onDeleteDocument: (documentId: string) => void;
  readonly onOpenTemplates: () => void;
  readonly onOpenAiDrafter: () => void;
}

const STATUS_BADGE: Readonly<
  Record<
    DocumentStatus,
    { readonly label: string; readonly bg: string; readonly text: string }
  >
> = {
  draft: {
    label: 'Draft',
    bg: 'bg-slate-500/12 border-slate-400/30',
    text: 'text-[var(--dm-text-secondary)]',
  },
  pending: {
    label: 'Pending',
    bg: 'bg-[var(--dm-amber-soft)] border-amber-500/30',
    text: 'text-[var(--dm-amber)]',
  },
  completed: {
    label: 'Completed',
    bg: 'bg-[var(--dm-emerald-soft)] border-emerald-500/35',
    text: 'text-[var(--dm-emerald)]',
  },
};

function formatShortDate(iso: string): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}

export function DocumentsDashboard({
  documents,
  onOpenDocument,
  onCreateBlankDocument,
  onDuplicateDocument,
  onDeleteDocument,
  onOpenTemplates,
  onOpenAiDrafter,
}: DocumentsDashboardProps) {
  const [statusFilter, setStatusFilter] = useState<DocumentFilterStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(
    () => ({
      all: documents.length,
      draft: documents.filter((d) => d.status === 'draft').length,
      pending: documents.filter((d) => d.status === 'pending').length,
      completed: documents.filter((d) => d.status === 'completed').length,
    }),
    [documents],
  );

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents
      .filter((doc) => {
        if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
        if (!q) return true;
        const haystack = [
          doc.title,
          doc.refCode,
          doc.category,
          doc.summary,
          ...doc.recipients.map((r) => `${r.name} ${r.email} ${r.company}`),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [documents, statusFilter, searchQuery]);

  return (
    <main
      data-testid="documenso-documents-dashboard"
      className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6"
    >
      {/* Hero Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--dm-text)]">Documents</h1>
          <p className="mt-1 text-sm text-[var(--dm-muted)]">
            Prepare agreements, collect freehand or calligraphic signatures, and seal tamper-evident SHA-256 certificates locally.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenTemplates}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dm-text-secondary)] hover:bg-[var(--dm-surface-subtle)]"
          >
            <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>From Template</span>
          </button>
          <button
            type="button"
            onClick={onOpenAiDrafter}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/35 bg-[var(--dm-emerald-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--dm-emerald)] hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Draft with AI</span>
          </button>
          <button
            type="button"
            data-testid="documenso-new-doc-btn"
            onClick={onCreateBlankDocument}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[var(--dm-emerald-hover)]"
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Document</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dm-muted)]">
            <span>All Documents</span>
            <FileText className="h-4 w-4 text-[var(--dm-muted)]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--dm-text)]">{counts.all}</div>
        </div>
        <div className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dm-muted)]">
            <span>Drafts</span>
            <FileEdit className="h-4 w-4 text-slate-400" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--dm-text)]">{counts.draft}</div>
        </div>
        <div className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dm-muted)]">
            <span>Pending Signatures</span>
            <Clock className="h-4 w-4 text-[var(--dm-amber)]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--dm-amber)]">{counts.pending}</div>
        </div>
        <div className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--dm-muted)]">
            <span>Completed &amp; Sealed</span>
            <ShieldCheck className="h-4 w-4 text-[var(--dm-emerald)]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[var(--dm-emerald)]">{counts.completed}</div>
        </div>
      </div>

      {/* Filter Bar + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter documents by status">
          {(
            [
              { id: 'all', label: 'All', count: counts.all },
              { id: 'draft', label: 'Draft', count: counts.draft },
              { id: 'pending', label: 'Pending', count: counts.pending },
              { id: 'completed', label: 'Completed', count: counts.completed },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`documenso-filter-${tab.id}`}
                onClick={() => setStatusFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--dm-emerald)] text-white shadow-xs'
                    : 'text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-[var(--dm-surface-subtle)] text-[var(--dm-muted)]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dm-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search documents, refs, or signers..."
            aria-label="Search documents"
            className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] py-1.5 pr-3 pl-8 text-xs text-[var(--dm-text)] placeholder:text-[var(--dm-muted)] focus:border-[var(--dm-emerald)] focus:outline-none"
          />
        </div>
      </div>

      {/* Documents List */}
      {filteredDocuments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-6 py-14 text-center">
          <FileText className="mx-auto h-9 w-9 text-[var(--dm-muted)] opacity-60" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-bold text-[var(--dm-text)]">No matching documents</h2>
          <p className="mt-1 text-xs text-[var(--dm-muted)]">
            Adjust your filter or start a new agreement from scratch, a template, or the AI Contract Drafter.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--dm-border)] bg-[var(--dm-surface)] shadow-xs">
          <div className="divide-y divide-[var(--dm-border)]">
            {filteredDocuments.map((doc) => {
              const progress = computeFieldProgress(doc);
              const badge = STATUS_BADGE[doc.status];
              return (
                <div
                  key={doc.id}
                  data-testid={`documenso-doc-row-${doc.id}`}
                  className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-[var(--dm-surface-subtle)]/50 lg:flex-row lg:items-center lg:justify-between"
                >
                  {/* Title & Meta */}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenDocument(doc.id)}
                        className="truncate text-left text-sm font-bold text-[var(--dm-text)] hover:text-[var(--dm-emerald)] hover:underline"
                      >
                        {doc.title}
                      </button>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.bg} ${badge.text}`}
                      >
                        {doc.status === 'completed' && (
                          <DocumensoVerifiedIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{badge.label}</span>
                      </span>
                      <span className="rounded bg-[var(--dm-surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--dm-muted)]">
                        {doc.refCode}
                      </span>
                    </div>

                    <p className="line-clamp-1 text-xs text-[var(--dm-muted)]">{doc.summary}</p>

                    {/* Recipients */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {doc.recipients.map((recipient) => {
                        const tokens = RECIPIENT_COLOR_TOKENS[recipient.color];
                        return (
                          <span
                            key={recipient.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--dm-border)] bg-[var(--dm-surface)] px-2.5 py-0.5 text-[11px] text-[var(--dm-text-secondary)]"
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: tokens.dot }}
                            />
                            <span className="font-medium">{recipient.name}</span>
                            {recipient.signedAt && (
                              <CheckCircle2
                                className="h-3 w-3 text-[var(--dm-emerald)]"
                                aria-label="Signed"
                              />
                            )}
                          </span>
                        );
                      })}
                      {doc.certificate && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--dm-emerald-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--dm-emerald)]">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          <span>SHA-256: {doc.certificate.sha256.slice(0, 12)}…</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Progress + Actions */}
                  <div className="flex flex-wrap items-center gap-4 lg:shrink-0">
                    <div className="w-36">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[var(--dm-muted)]">Fields Signed</span>
                        <span className="font-bold text-[var(--dm-text-secondary)]">
                          {progress.signed}/{progress.total}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--dm-surface-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--dm-emerald)] transition-all"
                          style={{ width: `${progress.percent}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[10px] text-[var(--dm-muted)]">
                        Updated {formatShortDate(doc.updatedAt)}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`documenso-open-doc-${doc.id}`}
                        onClick={() => onOpenDocument(doc.id)}
                        className="rounded-lg bg-[var(--dm-emerald)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)]"
                      >
                        {doc.status === 'completed'
                          ? 'Inspect & Verify'
                          : doc.status === 'pending'
                            ? 'Sign Studio'
                            : 'Open Studio'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${doc.title}`}
                        title="Duplicate document"
                        onClick={() => onDuplicateDocument(doc.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] bg-[var(--dm-surface)] text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${doc.title}`}
                        title="Delete document"
                        onClick={() => onDeleteDocument(doc.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] bg-[var(--dm-surface)] text-[var(--dm-muted)] hover:border-red-400/50 hover:bg-[var(--dm-red-soft)] hover:text-[var(--dm-red)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
}
