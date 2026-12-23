import { useState } from 'react';
import {
  Download,
  FileText,
  Layers,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  addDraftRecipient,
  createDraftDocument,
  deleteRemoteDocument,
  sendDocumentForSigning,
} from '../documenso/api';
import type {
  DocumensoConnectionInfo,
  DocumensoDocumentDetail,
  DocumensoLiveSnapshot,
} from '../documenso/types';
import { DocumensoSealIcon } from './DocumensoLogo';

interface DocumensoDashboardProps {
  readonly connection: DocumensoConnectionInfo;
  readonly snapshot: DocumensoLiveSnapshot | null;
  readonly selectedDocument: DocumensoDocumentDetail | null;
  readonly externalDispatchUnlocked: boolean;
  readonly loading: boolean;
  readonly error: string | null;
  readonly onSelectDocument: (id: number) => Promise<void>;
  readonly onToggleSafetyMode: (unlock: boolean) => Promise<void>;
  readonly onRefresh: () => Promise<void>;
  readonly onDisconnect: () => Promise<void>;
  readonly onOpenAi: () => void;
}

export function DocumensoDashboard({
  connection,
  snapshot,
  selectedDocument,
  externalDispatchUnlocked,
  loading,
  error,
  onSelectDocument,
  onToggleSafetyMode,
  onRefresh,
  onDisconnect,
  onOpenAi,
}: DocumensoDashboardProps) {
  const [tab, setTab] = useState<'documents' | 'templates'>('documents');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionInfo, setActionInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Unlock safety modal
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  // Confirmed irreversible action modal
  const [pendingIrreversible, setPendingIrreversible] = useState<
    { readonly kind: 'send' | 'delete'; readonly docId: number; readonly title: string } | null
  >(null);
  // Create Draft modal
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftSignerName, setDraftSignerName] = useState('');
  const [draftSignerEmail, setDraftSignerEmail] = useState('');
  const [draftPdfFile, setDraftPdfFile] = useState<File | null>(null);
  // Add Recipient modal
  const [showRecipientModal, setShowRecipientModal] = useState(false);
  const [recName, setRecName] = useState('');
  const [recEmail, setRecEmail] = useState('');

  const filteredDocs = (snapshot?.documents ?? []).filter(
    (d) => statusFilter === 'ALL' || d.status.toUpperCase() === statusFilter,
  );

  const handleDownloadPdf = async (documentId: number, title: string) => {
    const host = window.documensoNimiHost;
    if (!host) return;
    setActionError(null);
    setActionInfo(null);
    setBusy(true);
    try {
      const res = await host.downloadSignedPdf({ documentId });
      if (!res.ok || !res.base64Pdf) {
        setActionError(res.error ?? 'Unable to download PDF.');
        return;
      }
      const binary = atob(res.base64Pdf);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48)}-${documentId}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setActionInfo(`Downloaded server PDF (${res.byteLength ?? bytes.byteLength} bytes).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDraft = async () => {
    setBusy(true);
    setActionError(null);
    try {
      const recipients =
        draftSignerName.trim() && draftSignerEmail.trim()
          ? [{ name: draftSignerName.trim(), email: draftSignerEmail.trim(), role: 'SIGNER' }]
          : [];
      const created = await createDraftDocument(connection.proxyBaseUrl, {
        title: draftTitle.trim(),
        recipients,
        ...(draftPdfFile ? { pdfFile: draftPdfFile, fileName: draftPdfFile.name } : {}),
      });
      setShowDraftModal(false);
      setDraftTitle('');
      setDraftSignerName('');
      setDraftSignerEmail('');
      setDraftPdfFile(null);
      setActionInfo(`Created server DRAFT document #${created.documentId} (not sent).`);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Draft creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRecipient = async () => {
    if (!selectedDocument) return;
    setBusy(true);
    setActionError(null);
    try {
      await addDraftRecipient(connection.proxyBaseUrl, selectedDocument.id, {
        name: recName.trim(),
        email: recEmail.trim(),
        role: 'SIGNER',
      });
      setShowRecipientModal(false);
      setRecName('');
      setRecEmail('');
      await onSelectDocument(selectedDocument.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to add recipient.');
    } finally {
      setBusy(false);
    }
  };

  const executeIrreversibleAction = async () => {
    if (!pendingIrreversible) return;
    setBusy(true);
    setActionError(null);
    try {
      if (pendingIrreversible.kind === 'send') {
        await sendDocumentForSigning(connection.proxyBaseUrl, pendingIrreversible.docId, {
          sendEmail: true,
        });
        setActionInfo(`Dispatched document #${pendingIrreversible.docId} for external signing.`);
      } else {
        await deleteRemoteDocument(connection.proxyBaseUrl, pendingIrreversible.docId);
        setActionInfo(`Deleted document #${pendingIrreversible.docId} on server.`);
      }
      setPendingIrreversible(null);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action blocked or failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col">
      <header className="bg-[var(--dm-surface)] border-b border-[var(--dm-border)] px-5 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-[var(--dm-emerald)] text-white flex items-center justify-center shrink-0">
            <DocumensoSealIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-sm truncate">{connection.label} · Documenso API</div>
            <div className="text-xs text-[var(--dm-muted)] truncate">
              {connection.serverOrigin}
              {connection.sessionOnly ? ' · Session-only token' : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--dm-border-strong)] text-xs font-medium hover:bg-[var(--dm-surface-subtle)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onOpenAi}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--dm-emerald)] text-white text-xs font-medium hover:bg-[var(--dm-emerald-hover)]"
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Clause Review
          </button>
          <button
            type="button"
            onClick={() => void onDisconnect()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--dm-border-strong)] text-xs font-medium hover:bg-[var(--dm-surface-subtle)]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Disconnect
          </button>
        </div>
      </header>

      <div
        className={`px-5 py-2 border-b text-xs flex flex-wrap items-center justify-between gap-2 ${
          externalDispatchUnlocked
            ? 'bg-[var(--dm-amber-soft)] border-amber-300 text-[var(--dm-amber)]'
            : 'bg-[var(--dm-emerald-soft)] border-emerald-200 text-[var(--dm-emerald)]'
        }`}
      >
        <div className="flex items-center gap-2 font-medium">
          {externalDispatchUnlocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
          {externalDispatchUnlocked
            ? 'External Send & Delete Unlocked (explicit per-action confirmation still enforced by proxy)'
            : 'Fail-Closed Read-Only & Draft Mode: irreversible sending, signing, and deletion are locked at proxy'}
        </div>
        {externalDispatchUnlocked ? (
          <button
            type="button"
            onClick={() => void onToggleSafetyMode(false)}
            className="px-2.5 py-1 rounded border border-amber-500 font-medium"
          >
            Re-Lock Read-Only/Draft Mode
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowUnlockModal(true)}
            className="px-2.5 py-1 rounded border border-emerald-600 font-medium"
          >
            Unlock Confirmed Send/Delete
          </button>
        )}
      </div>

      <nav className="bg-[var(--dm-surface)] border-b border-[var(--dm-border)] px-5 flex items-center gap-4 text-sm">
        <button
          type="button"
          onClick={() => setTab('documents')}
          className={`py-2.5 inline-flex items-center gap-2 border-b-2 font-medium ${
            tab === 'documents'
              ? 'border-[var(--dm-emerald)] text-[var(--dm-text)]'
              : 'border-transparent text-[var(--dm-muted)]'
          }`}
        >
          <FileText className="h-4 w-4" />
          Documents ({snapshot?.documents.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('templates')}
          className={`py-2.5 inline-flex items-center gap-2 border-b-2 font-medium ${
            tab === 'templates'
              ? 'border-[var(--dm-emerald)] text-[var(--dm-text)]'
              : 'border-transparent text-[var(--dm-muted)]'
          }`}
        >
          <Layers className="h-4 w-4" />
          Templates ({snapshot?.templates.length ?? 0})
        </button>
      </nav>

      <main className="flex-1 p-5 max-w-6xl w-full mx-auto space-y-4">
        {(error || actionError) && (
          <div className="rounded-lg border border-red-300 bg-[var(--dm-red-soft)] px-4 py-2.5 text-sm text-[var(--dm-red)]">
            {error || actionError}
          </div>
        )}
        {actionInfo && (
          <div className="rounded-lg border border-emerald-300 bg-[var(--dm-emerald-soft)] px-4 py-2.5 text-sm text-[var(--dm-emerald)]">
            {actionInfo}
          </div>
        )}

        {tab === 'documents' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5 text-xs">
                  {['ALL', 'DRAFT', 'PENDING', 'COMPLETED'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-lg border ${
                        statusFilter === st
                          ? 'bg-[var(--dm-emerald)] text-white border-[var(--dm-emerald)]'
                          : 'border-[var(--dm-border)] bg-[var(--dm-surface)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowDraftModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--dm-emerald)] text-white text-xs font-medium"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Prepare Draft
                </button>
              </div>

              {filteredDocs.length === 0 ? (
                <div className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-8 text-center text-sm text-[var(--dm-muted)]">
                  {loading ? 'Loading documents from Documenso...' : 'No documents matched this filter.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredDocs.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => void onSelectDocument(doc.id)}
                      className={`w-full text-left rounded-xl border p-4 bg-[var(--dm-surface)] transition ${
                        selectedDocument?.id === doc.id
                          ? 'border-[var(--dm-emerald)] ring-2 ring-[var(--dm-emerald-ring)]'
                          : 'border-[var(--dm-border)] hover:border-[var(--dm-border-strong)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-sm truncate">{doc.title}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--dm-surface-subtle)] font-medium">
                          {doc.status}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--dm-muted)] mt-1">
                        Document #{doc.id} · Updated {doc.updatedAt || doc.createdAt}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="lg:col-span-5">
              {selectedDocument ? (
                <div className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-5 space-y-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-semibold text-base">{selectedDocument.title}</h2>
                      <span className="text-xs px-2 py-0.5 rounded bg-[var(--dm-surface-subtle)]">
                        {selectedDocument.status}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--dm-muted)] mt-1">
                      Server Envelope #{selectedDocument.id} · {selectedDocument.fields.length} signature fields
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--dm-muted)] flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5" />
                        Recipients ({selectedDocument.recipients.length})
                      </span>
                      {selectedDocument.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => setShowRecipientModal(true)}
                          className="text-xs text-[var(--dm-emerald)] font-medium"
                        >
                          + Add Recipient
                        </button>
                      )}
                    </div>
                    {selectedDocument.recipients.length === 0 ? (
                      <p className="text-xs text-[var(--dm-muted)]">No recipients attached yet.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {selectedDocument.recipients.map((rec) => (
                          <div
                            key={rec.id}
                            className="rounded-lg border border-[var(--dm-border)] px-3 py-2 text-xs space-y-0.5"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-medium">{rec.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[var(--dm-surface-subtle)]">
                                {rec.signingStatus}
                              </span>
                            </div>
                            <div className="text-[var(--dm-muted)]">
                              {rec.email} · {rec.role} · {rec.sendStatus}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--dm-border)]">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDownloadPdf(selectedDocument.id, selectedDocument.title)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--dm-border-strong)] text-xs font-medium hover:bg-[var(--dm-surface-subtle)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Server PDF
                    </button>

                    {selectedDocument.status === 'DRAFT' && (
                      <button
                        type="button"
                        disabled={!externalDispatchUnlocked || busy}
                        onClick={() =>
                          setPendingIrreversible({
                            kind: 'send',
                            docId: selectedDocument.id,
                            title: selectedDocument.title,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-medium disabled:opacity-40"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send for Signing
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!externalDispatchUnlocked || busy}
                      onClick={() =>
                        setPendingIrreversible({
                          kind: 'delete',
                          docId: selectedDocument.id,
                          title: selectedDocument.title,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-400 text-[var(--dm-red)] text-xs font-medium disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-8 text-center text-sm text-[var(--dm-muted)]">
                  Select a document to inspect real recipients, fields, and download server-signed PDFs.
                </div>
              )}
            </section>
          </div>
        ) : (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(snapshot?.templates ?? []).map((tpl) => (
              <div key={tpl.id} className="rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-4">
                <div className="font-medium text-sm">{tpl.title}</div>
                <div className="text-xs text-[var(--dm-muted)] mt-1">
                  Template #{tpl.id} · {tpl.type} · {tpl.recipients?.length ?? 0} preset recipients
                </div>
              </div>
            ))}
          </section>
        )}
      </main>

      {showUnlockModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="rounded-xl bg-[var(--dm-surface)] border border-[var(--dm-border)] max-w-md w-full p-5 space-y-4">
            <div className="flex items-center gap-2 text-[var(--dm-amber)] font-semibold">
              <ShieldAlert className="h-5 w-5" />
              Unlock Irreversible External Actions?
            </div>
            <p className="text-xs text-[var(--dm-muted)] leading-relaxed">
              Unlocking enables explicitly confirmed <strong>Send for Signing</strong> (which emails external
              signers) and <strong>Delete Document</strong> calls to <strong>{connection.serverOrigin}</strong>.
              Each action still requires individual confirmation and automatically re-locks on disconnect.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUnlockModal(false)}
                className="px-3 py-1.5 rounded border border-[var(--dm-border-strong)] text-xs"
              >
                Keep Locked
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onToggleSafetyMode(true);
                  setShowUnlockModal(false);
                }}
                className="px-3 py-1.5 rounded bg-amber-600 text-white text-xs font-medium"
              >
                Unlock Confirmed Actions
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingIrreversible && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="rounded-xl bg-[var(--dm-surface)] border border-[var(--dm-border)] max-w-md w-full p-5 space-y-4">
            <h3 className="font-semibold text-base">
              Confirm Irreversible {pendingIrreversible.kind === 'send' ? 'External Send' : 'Deletion'}
            </h3>
            <p className="text-xs text-[var(--dm-muted)]">
              {pendingIrreversible.kind === 'send'
                ? `Dispatch "${pendingIrreversible.title}" (#${pendingIrreversible.docId}) to external recipients via Documenso? This cannot be undone.`
                : `Permanently delete "${pendingIrreversible.title}" (#${pendingIrreversible.docId}) from ${connection.serverOrigin}?`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingIrreversible(null)}
                className="px-3 py-1.5 rounded border border-[var(--dm-border-strong)] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executeIrreversibleAction()}
                className="px-3 py-1.5 rounded bg-red-600 text-white text-xs font-medium"
              >
                {busy ? 'Executing...' : `Confirm ${pendingIrreversible.kind}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDraftModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="rounded-xl bg-[var(--dm-surface)] border border-[var(--dm-border)] max-w-md w-full p-5 space-y-3">
            <h3 className="font-semibold text-base">Prepare Server Draft Document</h3>
            <p className="text-xs text-[var(--dm-muted)]">
              Creates a DRAFT record on Documenso without sending any signing invitations.
            </p>
            <input
              type="text"
              placeholder="Document title"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              className="w-full rounded border border-[var(--dm-border-strong)] px-3 py-1.5 text-sm"
            />
            <input
              type="text"
              placeholder="First signer name (optional)"
              value={draftSignerName}
              onChange={(e) => setDraftSignerName(e.target.value)}
              className="w-full rounded border border-[var(--dm-border-strong)] px-3 py-1.5 text-sm"
            />
            <input
              type="email"
              placeholder="First signer email (optional)"
              value={draftSignerEmail}
              onChange={(e) => setDraftSignerEmail(e.target.value)}
              className="w-full rounded border border-[var(--dm-border-strong)] px-3 py-1.5 text-sm"
            />
            <label className="block text-xs text-[var(--dm-muted)]">
              PDF file (optional; defaults to blank draft placeholder PDF)
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setDraftPdfFile(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-xs"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDraftModal(false)}
                className="px-3 py-1.5 rounded border border-[var(--dm-border-strong)] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !draftTitle.trim()}
                onClick={() => void handleCreateDraft()}
                className="px-3 py-1.5 rounded bg-[var(--dm-emerald)] text-white text-xs font-medium disabled:opacity-50"
              >
                {busy ? 'Creating...' : 'Create Draft'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showRecipientModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="rounded-xl bg-[var(--dm-surface)] border border-[var(--dm-border)] max-w-md w-full p-5 space-y-3">
            <h3 className="font-semibold text-base">Add Draft Recipient</h3>
            <input
              type="text"
              placeholder="Signer name"
              value={recName}
              onChange={(e) => setRecName(e.target.value)}
              className="w-full rounded border border-[var(--dm-border-strong)] px-3 py-1.5 text-sm"
            />
            <input
              type="email"
              placeholder="Signer email"
              value={recEmail}
              onChange={(e) => setRecEmail(e.target.value)}
              className="w-full rounded border border-[var(--dm-border-strong)] px-3 py-1.5 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRecipientModal(false)}
                className="px-3 py-1.5 rounded border border-[var(--dm-border-strong)] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !recName.trim() || !recEmail.trim()}
                onClick={() => void handleAddRecipient()}
                className="px-3 py-1.5 rounded bg-[var(--dm-emerald)] text-white text-xs font-medium disabled:opacity-50"
              >
                Add Recipient
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
