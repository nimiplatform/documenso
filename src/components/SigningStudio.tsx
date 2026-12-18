import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  GripVertical,
  PenLine,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Type,
  Unlock,
  User,
  UserPlus,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  sealDocumentWithCertificate,
  verifyDocumentCertificate,
  type CertificateVerificationResult,
} from '../documenso/crypto';
import {
  applyFieldValue,
  clearFieldValue,
  computeFieldProgress,
  createAuditEvent,
  createId,
  deriveInitials,
  moveFieldPosition,
  placeNewField,
  renderTypedSignatureSvgDataUrl,
  todayIsoDate,
  transitionDocumentStatus,
} from '../documenso/engine';
import {
  FIELD_TYPE_CATALOG,
  RECIPIENT_COLOR_TOKENS,
  RECIPIENT_COLORS,
  type FieldType,
  type Recipient,
  type SignatureField,
  type SignatureFieldValue,
  type SigningDocument,
} from '../documenso/types';
import {
  DocumensoSealIcon,
  DocumensoSignatureIcon,
  DocumensoVerifiedIcon,
} from './DocumensoLogo';
import { SignaturePadModal } from './SignaturePadModal';

export interface SigningStudioProps {
  readonly document: SigningDocument;
  readonly onUpdateDocument: (next: SigningDocument) => void;
  readonly onBackToDashboard: () => void;
  readonly onOpenAiRiskReview: () => void;
}

type StudioMode = 'sign' | 'prepare';

function FieldGlyph({ type, className }: { readonly type: FieldType; readonly className?: string }) {
  switch (type) {
    case 'signature':
      return <DocumensoSignatureIcon className={className} aria-hidden="true" />;
    case 'initials':
      return <PenLine className={className} aria-hidden="true" />;
    case 'name':
      return <User className={className} aria-hidden="true" />;
    case 'date':
      return <Calendar className={className} aria-hidden="true" />;
    case 'title':
      return <Briefcase className={className} aria-hidden="true" />;
  }
}

export function SigningStudio({
  document: doc,
  onUpdateDocument,
  onBackToDashboard,
  onOpenAiRiskReview,
}: SigningStudioProps) {
  const [studioMode, setStudioMode] = useState<StudioMode>(
    doc.status === 'draft' ? 'prepare' : 'sign',
  );
  const [activeRecipientId, setActiveRecipientId] = useState<string>(doc.recipients[0]?.id ?? '');
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(doc.fields[0]?.id ?? null);
  const [sigPadFieldId, setSigPadFieldId] = useState<string | null>(null);
  const [sealing, setSealing] = useState(false);
  const [hashCopied, setHashCopied] = useState(false);
  const [verification, setVerification] = useState<CertificateVerificationResult | null>(null);
  const [editingRecipientId, setEditingRecipientId] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<{
    fieldId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    if (!doc.recipients.some((r) => r.id === activeRecipientId)) {
      setActiveRecipientId(doc.recipients[0]?.id ?? '');
    }
  }, [doc.recipients, activeRecipientId]);

  useEffect(() => {
    setVerification(null);
  }, [doc.id, doc.certificate?.sha256, doc.updatedAt]);

  const progress = computeFieldProgress(doc);
  const activeRecipient =
    doc.recipients.find((r) => r.id === activeRecipientId) ?? doc.recipients[0] ?? null;
  const selectedField = doc.fields.find((f) => f.id === selectedFieldId) ?? null;
  const sigPadField = doc.fields.find((f) => f.id === sigPadFieldId) ?? null;
  const sigPadRecipient = sigPadField
    ? (doc.recipients.find((r) => r.id === sigPadField.recipientId) ?? doc.recipients[0] ?? null)
    : null;

  const isSealed = doc.status === 'completed' && doc.certificate !== null;

  const handleFieldInteraction = (field: SignatureField) => {
    setSelectedFieldId(field.id);
    if (isSealed) return;

    const recipient =
      doc.recipients.find((r) => r.id === field.recipientId) ?? activeRecipient ?? doc.recipients[0];
    if (!recipient) return;

    if (field.type === 'signature' || field.type === 'initials') {
      setSigPadFieldId(field.id);
      return;
    }

    // Quick-stamp Name, Date Signed, or Title/Company from recipient metadata
    const nowIso = new Date().toISOString();
    const autoText =
      field.type === 'name'
        ? recipient.name
        : field.type === 'date'
          ? todayIsoDate()
          : [recipient.title, recipient.company].filter(Boolean).join(', ') || recipient.role;

    const nextDoc = applyFieldValue(
      doc,
      field.id,
      {
        mode: 'text',
        text: autoText,
        signedAt: nowIso,
        signedByName: recipient.name,
        signedByEmail: recipient.email,
      },
      nowIso,
    );
    onUpdateDocument(nextDoc);
  };

  const handleApplySignatureModal = (
    value: SignatureFieldValue,
    applyToAllRecipientSignatures: boolean,
  ) => {
    if (!sigPadField) return;
    let nextDoc = applyFieldValue(doc, sigPadField.id, value, value.signedAt);

    if (applyToAllRecipientSignatures && sigPadField.type === 'signature') {
      for (const other of nextDoc.fields) {
        if (
          other.id !== sigPadField.id &&
          other.type === 'signature' &&
          other.recipientId === sigPadField.recipientId &&
          other.value === null
        ) {
          nextDoc = applyFieldValue(nextDoc, other.id, value, value.signedAt);
        }
      }
    }

    onUpdateDocument(nextDoc);
    setSigPadFieldId(null);
  };

  const handleSignAndSeal = async () => {
    if (sealing) return;
    setSealing(true);
    try {
      const nowIso = new Date().toISOString();
      let workingDoc = doc;

      // Stamp any remaining unsigned required fields with the assigned signer's calligraphic details
      for (const field of workingDoc.fields) {
        if (field.value !== null) continue;
        const recipient =
          workingDoc.recipients.find((r) => r.id === field.recipientId) ??
          workingDoc.recipients[0];
        if (!recipient) continue;

        if (field.type === 'signature' || field.type === 'initials') {
          const text =
            field.type === 'initials' ? deriveInitials(recipient.name) : recipient.name;
          const dataUrl = renderTypedSignatureSvgDataUrl(text, 'caveat', '#065F46');
          workingDoc = applyFieldValue(
            workingDoc,
            field.id,
            {
              mode: 'type',
              text,
              dataUrl,
              fontId: 'caveat',
              inkColor: '#065F46',
              signedAt: nowIso,
              signedByName: recipient.name,
              signedByEmail: recipient.email,
            },
            nowIso,
          );
        } else {
          const text =
            field.type === 'name'
              ? recipient.name
              : field.type === 'date'
                ? nowIso.slice(0, 10)
                : [recipient.title, recipient.company].filter(Boolean).join(', ') || recipient.role;
          workingDoc = applyFieldValue(
            workingDoc,
            field.id,
            {
              mode: 'text',
              text,
              signedAt: nowIso,
              signedByName: recipient.name,
              signedByEmail: recipient.email,
            },
            nowIso,
          );
        }
      }

      const actor = activeRecipient?.name ?? workingDoc.recipients[0]?.name ?? 'Workspace Owner';
      const sealed = await sealDocumentWithCertificate(workingDoc, actor, nowIso);
      onUpdateDocument(sealed);
      setStudioMode('sign');
      const verified = await verifyDocumentCertificate(sealed);
      setVerification(verified);
    } finally {
      setSealing(false);
    }
  };

  const handleVerifyIntegrity = async () => {
    const result = await verifyDocumentCertificate(doc);
    setVerification(result);
  };

  const handleCopyHash = async () => {
    if (!doc.certificate?.sha256) return;
    try {
      await navigator.clipboard.writeText(doc.certificate.sha256);
      setHashCopied(true);
      window.setTimeout(() => setHashCopied(false), 2000);
    } catch {
      // Clipboard unavailable in test/restricted context
    }
  };

  const handlePlaceField = (type: FieldType) => {
    const targetRecipientId = activeRecipient?.id ?? doc.recipients[0]?.id ?? '';
    const { doc: nextDoc, field } = placeNewField(doc, type, targetRecipientId);
    onUpdateDocument(nextDoc);
    setSelectedFieldId(field.id);
    setStudioMode('prepare');
  };

  const handleFieldPointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
    field: SignatureField,
  ) => {
    if (studioMode !== 'prepare' || isSealed) return;
    if ((event.target as HTMLElement).closest('button[data-field-action]')) return;

    event.currentTarget.setPointerCapture?.(event.pointerId);
    draggingRef.current = {
      fieldId: field.id,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originX: field.x,
      originY: field.y,
      moved: false,
    };
    setSelectedFieldId(field.id);
  };

  const handleFieldPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPx = event.clientX - drag.startClientX;
    const dyPx = event.clientY - drag.startClientY;
    if (Math.abs(dxPx) > 3 || Math.abs(dyPx) > 3) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const nextX = drag.originX + (dxPx / rect.width) * 100;
    const nextY = drag.originY + (dyPx / rect.height) * 100;
    onUpdateDocument(moveFieldPosition(doc, drag.fieldId, nextX, nextY));
  };

  const handleFieldPointerUp = (field: SignatureField) => {
    const drag = draggingRef.current;
    draggingRef.current = null;
    if (!drag || !drag.moved) {
      handleFieldInteraction(field);
    }
  };

  const handleAddRecipient = () => {
    const idx = doc.recipients.length;
    const nextRecipient: Recipient = {
      id: createId('rcp'),
      name: `Signatory ${idx + 1}`,
      email: `signer${idx + 1}@example.com`,
      role: `Party ${String.fromCharCode(65 + idx)}`,
      title: 'Authorized Representative',
      company: '',
      color: RECIPIENT_COLORS[idx % RECIPIENT_COLORS.length],
      signedAt: null,
    };
    onUpdateDocument({
      ...doc,
      recipients: [...doc.recipients, nextRecipient],
      updatedAt: new Date().toISOString(),
    });
    setActiveRecipientId(nextRecipient.id);
    setEditingRecipientId(nextRecipient.id);
  };

  const handleUpdateRecipient = (recipientId: string, patch: Partial<Recipient>) => {
    onUpdateDocument({
      ...doc,
      recipients: doc.recipients.map((r) => (r.id === recipientId ? { ...r, ...patch } : r)),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRemoveRecipient = (recipientId: string) => {
    if (doc.recipients.length <= 1) return;
    const remaining = doc.recipients.filter((r) => r.id !== recipientId);
    const fallbackId = remaining[0].id;
    onUpdateDocument({
      ...doc,
      recipients: remaining,
      fields: doc.fields.map((f) =>
        f.recipientId === recipientId ? { ...f, recipientId: fallbackId } : f,
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleUpdateClause = (clauseId: string, patch: { heading?: string; body?: string }) => {
    onUpdateDocument({
      ...doc,
      status: isSealed ? 'pending' : doc.status,
      certificate: isSealed ? null : doc.certificate,
      clauses: doc.clauses.map((c) => (c.id === clauseId ? { ...c, ...patch } : c)),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddClause = () => {
    const nextNum = doc.clauses.length + 1;
    onUpdateDocument({
      ...doc,
      clauses: [
        ...doc.clauses,
        {
          id: createId('cls'),
          heading: `${nextNum}. Additional Provision`,
          body: 'Specify additional terms, milestones, or special conditions here.',
        },
      ],
      auditLog: [
        ...doc.auditLog,
        createAuditEvent('clause_updated', 'Workspace Owner', `Added Clause ${nextNum}.`),
      ],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleMoveClause = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= doc.clauses.length) return;
    const copy = [...doc.clauses];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    onUpdateDocument({
      ...doc,
      clauses: copy,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteClause = (clauseId: string) => {
    onUpdateDocument({
      ...doc,
      clauses: doc.clauses.filter((c) => c.id !== clauseId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteField = (fieldId: string) => {
    onUpdateDocument({
      ...doc,
      fields: doc.fields.filter((f) => f.id !== fieldId),
      updatedAt: new Date().toISOString(),
    });
    if (selectedFieldId === fieldId) setSelectedFieldId(null);
  };

  return (
    <div data-testid="documenso-signing-studio" className="flex min-h-[calc(100vh-56px)] flex-col">
      {/* Studio Action Bar */}
      <div className="no-print sticky top-14 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--dm-border)] bg-[var(--dm-surface)] px-4 py-2.5 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            data-testid="documenso-studio-back-btn"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--dm-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dm-text-secondary)] hover:bg-[var(--dm-surface-subtle)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Documents</span>
          </button>

          <input
            type="text"
            aria-label="Document title"
            value={doc.title}
            disabled={isSealed}
            onChange={(e) =>
              onUpdateDocument({
                ...doc,
                title: e.target.value,
                updatedAt: new Date().toISOString(),
              })
            }
            className="min-w-[180px] max-w-md truncate rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-bold text-[var(--dm-text)] hover:border-[var(--dm-border)] focus:border-[var(--dm-emerald)] focus:bg-[var(--dm-surface-subtle)] focus:outline-none disabled:opacity-90"
          />

          <span
            data-testid="documenso-studio-status"
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
              doc.status === 'completed'
                ? 'border-emerald-500/35 bg-[var(--dm-emerald-soft)] text-[var(--dm-emerald)]'
                : doc.status === 'pending'
                  ? 'border-amber-500/30 bg-[var(--dm-amber-soft)] text-[var(--dm-amber)]'
                  : 'border-slate-400/30 bg-slate-500/12 text-[var(--dm-text-secondary)]'
            }`}
          >
            {doc.status === 'completed' && (
              <DocumensoVerifiedIcon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="capitalize">{doc.status}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switch */}
          {!isSealed && (
            <div className="inline-flex rounded-lg border border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] p-0.5">
              <button
                type="button"
                data-testid="documenso-mode-prepare"
                onClick={() => setStudioMode('prepare')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                  studioMode === 'prepare'
                    ? 'bg-[var(--dm-surface)] text-[var(--dm-text)] shadow-2xs'
                    : 'text-[var(--dm-muted)] hover:text-[var(--dm-text)]'
                }`}
              >
                <Edit3 className="h-3 w-3" aria-hidden="true" />
                <span>Prepare &amp; Fields</span>
              </button>
              <button
                type="button"
                data-testid="documenso-mode-sign"
                onClick={() => setStudioMode('sign')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                  studioMode === 'sign'
                    ? 'bg-[var(--dm-surface)] text-[var(--dm-text)] shadow-2xs'
                    : 'text-[var(--dm-muted)] hover:text-[var(--dm-text)]'
                }`}
              >
                <PenLine className="h-3 w-3" aria-hidden="true" />
                <span>Sign Mode</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenAiRiskReview}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/35 bg-[var(--dm-emerald-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dm-emerald)] hover:opacity-90"
          >
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            <span>AI Risk Review</span>
          </button>

          <button
            type="button"
            data-testid="documenso-print-btn"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dm-text-secondary)] hover:bg-[var(--dm-surface-subtle)]"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print / PDF</span>
          </button>

          {doc.status === 'draft' && (
            <button
              type="button"
              data-testid="documenso-mark-pending-btn"
              onClick={() => {
                onUpdateDocument(transitionDocumentStatus(doc, 'pending'));
                setStudioMode('sign');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-[var(--dm-amber-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dm-amber)] hover:opacity-90"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Mark Ready to Sign</span>
            </button>
          )}

          {isSealed ? (
            <button
              type="button"
              onClick={() => {
                onUpdateDocument(transitionDocumentStatus(doc, 'draft'));
                setStudioMode('prepare');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--dm-text-secondary)] hover:bg-[var(--dm-surface-subtle)]"
            >
              <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reopen Draft</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="documenso-sign-btn"
              disabled={sealing}
              onClick={handleSignAndSeal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-4 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[var(--dm-emerald-hover)] disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {sealing
                  ? 'Computing SHA-256...'
                  : progress.allRequiredSigned
                    ? 'Complete & Seal SHA-256'
                    : 'Sign & Seal Document'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main 3-Column Studio Body */}
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)_290px]">
        {/* LEFT PANEL: Recipients & Field Palette */}
        <aside className="no-print space-y-5 border-b border-[var(--dm-border)] bg-[var(--dm-surface)] p-4 lg:border-r lg:border-b-0">
          {/* Recipients */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dm-muted)]">
                Recipients ({doc.recipients.length})
              </h2>
              {!isSealed && (
                <button
                  type="button"
                  onClick={handleAddRecipient}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-[var(--dm-emerald)] hover:bg-[var(--dm-emerald-soft)]"
                >
                  <UserPlus className="h-3 w-3" aria-hidden="true" />
                  <span>Add</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {doc.recipients.map((recipient) => {
                const tokens = RECIPIENT_COLOR_TOKENS[recipient.color];
                const isActive = recipient.id === activeRecipient?.id;
                const isEditingRec = editingRecipientId === recipient.id && !isSealed;

                return (
                  <div
                    key={recipient.id}
                    className={`rounded-xl border p-2.5 transition-all ${
                      isActive
                        ? 'border-[var(--dm-emerald)] bg-[var(--dm-emerald-soft)]/50'
                        : 'border-[var(--dm-border)] bg-[var(--dm-surface-subtle)]/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveRecipientId(recipient.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: tokens.dot }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1 truncate text-xs font-bold text-[var(--dm-text)]">
                            <span className="truncate">{recipient.name}</span>
                            {recipient.signedAt && (
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0 text-[var(--dm-emerald)]"
                                aria-label="Signed"
                              />
                            )}
                          </div>
                          <div className="truncate text-[11px] text-[var(--dm-muted)]">
                            {recipient.role} · {recipient.email}
                          </div>
                        </div>
                      </button>

                      {!isSealed && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingRecipientId(isEditingRec ? null : recipient.id)
                          }
                          aria-label={`Edit ${recipient.name}`}
                          className="rounded p-1 text-[var(--dm-muted)] hover:bg-[var(--dm-surface)] hover:text-[var(--dm-text)]"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {isEditingRec && (
                      <div className="mt-2.5 space-y-1.5 border-t border-[var(--dm-border)] pt-2 text-[11px]">
                        <input
                          type="text"
                          value={recipient.name}
                          onChange={(e) =>
                            handleUpdateRecipient(recipient.id, { name: e.target.value })
                          }
                          placeholder="Full name"
                          className="w-full rounded border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-2 py-1 text-[var(--dm-text)]"
                        />
                        <input
                          type="email"
                          value={recipient.email}
                          onChange={(e) =>
                            handleUpdateRecipient(recipient.id, { email: e.target.value })
                          }
                          placeholder="Email"
                          className="w-full rounded border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-2 py-1 text-[var(--dm-text)]"
                        />
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="text"
                            value={recipient.role}
                            onChange={(e) =>
                              handleUpdateRecipient(recipient.id, { role: e.target.value })
                            }
                            placeholder="Role"
                            className="w-full rounded border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-2 py-1 text-[var(--dm-text)]"
                          />
                          <input
                            type="text"
                            value={recipient.title}
                            onChange={(e) =>
                              handleUpdateRecipient(recipient.id, { title: e.target.value })
                            }
                            placeholder="Title"
                            className="w-full rounded border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-2 py-1 text-[var(--dm-text)]"
                          />
                        </div>
                        <input
                          type="text"
                          value={recipient.company}
                          onChange={(e) =>
                            handleUpdateRecipient(recipient.id, { company: e.target.value })
                          }
                          placeholder="Company"
                          className="w-full rounded border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-2 py-1 text-[var(--dm-text)]"
                        />
                        {doc.recipients.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRecipient(recipient.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--dm-red)] hover:underline"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                            <span>Remove recipient</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Field Palette */}
          {!isSealed && (
            <section className="space-y-2.5 border-t border-[var(--dm-border)] pt-4">
              <div>
                <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dm-muted)]">
                  Place Signature Fields
                </h2>
                <p className="mt-0.5 text-[11px] text-[var(--dm-muted)]">
                  Click to add for <strong className="text-[var(--dm-text-secondary)]">{activeRecipient?.name ?? 'Signer'}</strong>, then drag fields on the canvas.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {FIELD_TYPE_CATALOG.map((meta) => (
                  <button
                    key={meta.type}
                    type="button"
                    data-testid={`documenso-add-field-${meta.type}`}
                    onClick={() => handlePlaceField(meta.type)}
                    className="flex items-center justify-between rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--dm-text)] transition-colors hover:border-[var(--dm-emerald)] hover:bg-[var(--dm-emerald-soft)] hover:text-[var(--dm-emerald)]"
                  >
                    <span className="flex items-center gap-2">
                      <FieldGlyph type={meta.type} className="h-4 w-4" />
                      <span>{meta.label}</span>
                    </span>
                    <Plus className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Document Metadata */}
          <section className="space-y-2.5 border-t border-[var(--dm-border)] pt-4 text-xs">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dm-muted)]">
              Agreement Details
            </h2>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--dm-muted)]">
                Effective Date
              </label>
              <input
                type="date"
                disabled={isSealed}
                value={doc.effectiveDate}
                onChange={(e) =>
                  onUpdateDocument({
                    ...doc,
                    effectiveDate: e.target.value,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--dm-text)] disabled:opacity-70"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--dm-muted)]">
                Governing Law
              </label>
              <input
                type="text"
                disabled={isSealed}
                value={doc.governingLaw}
                onChange={(e) =>
                  onUpdateDocument({
                    ...doc,
                    governingLaw: e.target.value,
                    updatedAt: new Date().toISOString(),
                  })
                }
                className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--dm-text)] disabled:opacity-70"
              />
            </div>
          </section>
        </aside>

        {/* CENTER PANEL: Printable A4 Document Page Canvas */}
        <section className="overflow-y-auto bg-[var(--dm-bg)] p-4 sm:p-7">
          <article className="print-only-full documenso-paper-shadow mx-auto max-w-[820px] rounded-xl border border-slate-200 bg-white px-7 py-8 text-slate-900 sm:px-12 sm:py-11">
            {/* Document Sheet Header */}
            <header className="border-b-2 border-slate-900 pb-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#064E3B] text-[#A2E771]">
                    <DocumensoSealIcon className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-800">
                      {doc.category}
                    </div>
                    <h1 className="text-xl font-extrabold tracking-tight text-slate-950">
                      {doc.title}
                    </h1>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-600">
                  <div className="font-mono font-bold text-slate-900">{doc.refCode}</div>
                  <div>Effective: {doc.effectiveDate}</div>
                  <div>{doc.governingLaw}</div>
                </div>
              </div>

              {/* Contracting Parties Strip */}
              <div className="mt-4 grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                {doc.recipients.map((r) => (
                  <div key={r.id} className="text-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {r.role}
                    </span>
                    <div className="font-semibold text-slate-900">
                      {r.name}
                      {r.company ? ` — ${r.company}` : ''}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {r.title ? `${r.title} · ` : ''}
                      {r.email}
                    </div>
                  </div>
                ))}
              </div>
            </header>

            {/* Structured Contract Clauses */}
            <div className="mt-7 space-y-5">
              {doc.clauses.map((clause, idx) => (
                <div
                  key={clause.id}
                  className={`rounded-lg ${
                    studioMode === 'prepare' && !isSealed
                      ? 'border border-slate-200 bg-slate-50/70 p-3.5'
                      : ''
                  }`}
                >
                  {studioMode === 'prepare' && !isSealed ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={clause.heading}
                          onChange={(e) =>
                            handleUpdateClause(clause.id, { heading: e.target.value })
                          }
                          className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 focus:border-emerald-700 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveClause(idx, -1)}
                          aria-label="Move clause up"
                          className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-900 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === doc.clauses.length - 1}
                          onClick={() => handleMoveClause(idx, 1)}
                          aria-label="Move clause down"
                          className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-900 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClause(clause.id)}
                          aria-label="Delete clause"
                          className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={clause.body}
                        onChange={(e) =>
                          handleUpdateClause(clause.id, { body: e.target.value })
                        }
                        className="w-full rounded border border-slate-300 bg-white p-2.5 text-xs leading-relaxed text-slate-800 focus:border-emerald-700 focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{clause.heading}</h3>
                      <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-slate-700">
                        {clause.body}
                      </p>
                    </div>
                  )}
                </div>
              ))}

              {studioMode === 'prepare' && !isSealed && (
                <button
                  type="button"
                  onClick={handleAddClause}
                  className="no-print inline-flex items-center gap-1.5 rounded-lg border border-dashed border-emerald-700/40 bg-emerald-50/70 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100/70"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Contract Clause</span>
                </button>
              )}
            </div>

            {/* Interactive Signature & Execution Field Canvas */}
            <section className="mt-9 border-t border-slate-200 pt-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                    IN WITNESS WHEREOF — Execution &amp; Signature Block
                  </h2>
                  <p className="no-print mt-0.5 text-[11px] text-slate-500">
                    {isSealed
                      ? 'All fields are cryptographically locked inside the SHA-256 Certificate of Completion.'
                      : studioMode === 'prepare'
                        ? 'Drag fields to reposition or click any field to sign.'
                        : 'Click any highlighted field below to draw/type a signature or fill signer details.'}
                  </p>
                </div>
                <span className="no-print rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {progress.signed}/{progress.total} signed
                </span>
              </div>

              <div
                ref={stageRef}
                data-testid="documenso-signature-canvas"
                className="signature-stage-grid relative min-h-[300px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50/40 p-3"
              >
                {doc.fields.length === 0 ? (
                  <div className="flex h-64 flex-col items-center justify-center text-center text-xs text-slate-400">
                    <Type className="mb-2 h-6 w-6 opacity-60" aria-hidden="true" />
                    <p>No signature fields placed yet. Choose a field from the left palette.</p>
                  </div>
                ) : (
                  doc.fields.map((field) => {
                    const recipient =
                      doc.recipients.find((r) => r.id === field.recipientId) ?? doc.recipients[0];
                    const tokens = RECIPIENT_COLOR_TOKENS[recipient?.color ?? 'emerald'];
                    const isSelected = field.id === selectedFieldId;
                    const isSigned = field.value !== null;

                    return (
                      <div
                        key={field.id}
                        data-testid={`documenso-field-${field.id}`}
                        onPointerDown={(e) => handleFieldPointerDown(e, field)}
                        onPointerMove={handleFieldPointerMove}
                        onPointerUp={() => handleFieldPointerUp(field)}
                        onClick={() => {
                          if (studioMode === 'sign' || isSealed) {
                            handleFieldInteraction(field);
                          }
                        }}
                        style={{
                          left: `${field.x}%`,
                          top: `${field.y}%`,
                          borderColor: isSigned ? '#059669' : tokens.border,
                          backgroundColor: isSigned ? '#ffffff' : tokens.bg,
                        }}
                        className={`absolute flex flex-col justify-between rounded-lg border-2 px-2.5 py-1.5 transition-shadow select-none ${
                          field.type === 'signature'
                            ? 'min-h-[72px] w-[205px]'
                            : field.type === 'initials'
                              ? 'min-h-[56px] w-[112px]'
                              : 'min-h-[48px] w-[178px]'
                        } ${
                          !isSealed
                            ? studioMode === 'prepare'
                              ? 'cursor-grab active:cursor-grabbing'
                              : 'cursor-pointer hover:shadow-md'
                            : 'cursor-default'
                        } ${isSelected ? 'z-10 ring-2 ring-emerald-500/40' : 'z-0'}`}
                      >
                        {/* Field micro header */}
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="flex items-center gap-1 truncate text-[10px] font-bold uppercase tracking-wide"
                            style={{ color: isSigned ? '#065F46' : tokens.text }}
                          >
                            {studioMode === 'prepare' && !isSealed && (
                              <GripVertical className="no-print h-3 w-3 shrink-0 opacity-60" />
                            )}
                            <FieldGlyph type={field.type} className="h-3 w-3 shrink-0" />
                            <span className="truncate">{field.label}</span>
                          </span>
                          {studioMode === 'prepare' && !isSealed && (
                            <button
                              type="button"
                              data-field-action="delete"
                              aria-label={`Remove ${field.label}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteField(field.id);
                              }}
                              className="no-print rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        {/* Field content */}
                        {isSigned && field.value ? (
                          <div className="mt-1">
                            {field.value.dataUrl &&
                            (field.type === 'signature' || field.type === 'initials') ? (
                              <img
                                src={field.value.dataUrl}
                                alt={`${field.label} by ${field.value.signedByName}`}
                                className="h-10 max-w-full object-contain"
                              />
                            ) : (
                              <div className="truncate text-xs font-semibold text-slate-900">
                                {field.value.text}
                              </div>
                            )}
                            <div className="mt-0.5 truncate text-[9px] text-slate-500">
                              {field.value.signedByName} · {field.value.signedAt.slice(0, 10)}
                            </div>
                          </div>
                        ) : (
                          <div
                            className="mt-1 flex items-center justify-between text-[11px] font-semibold"
                            style={{ color: tokens.text }}
                          >
                            <span>
                              {field.type === 'signature'
                                ? 'Click to Sign'
                                : field.type === 'initials'
                                  ? 'Initials'
                                  : `Fill ${field.type}`}
                            </span>
                            {field.required && <span className="text-red-600">*</span>}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Official Documenso Certificate of Completion (SHA-256 Tamper-Evident) */}
            {doc.certificate && (
              <section
                data-testid="documenso-certificate"
                className="print-page-break mt-10 rounded-2xl border-2 border-emerald-700/35 bg-emerald-50/40 p-6 text-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-emerald-800/15 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#064E3B] text-[#A2E771]">
                      <DocumensoVerifiedIcon className="h-7 w-7" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-emerald-800">
                        Documenso Tamper-Evident Audit Record
                      </div>
                      <h2 className="text-lg font-extrabold text-slate-950">
                        Certificate of Completion
                      </h2>
                    </div>
                  </div>
                  <div className="text-right font-mono text-[11px] text-slate-700">
                    <div className="font-bold text-emerald-900">
                      {doc.certificate.certificateId}
                    </div>
                    <div>Completed: {doc.certificate.completedAt}</div>
                    <div>Payload: {doc.certificate.canonicalPayloadBytes} bytes</div>
                  </div>
                </div>

                {/* SHA-256 Digest Block */}
                <div className="mt-4 rounded-xl border border-emerald-800/20 bg-white p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                      Client-Side Web Crypto SHA-256 Digest
                    </span>
                    <div className="no-print flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="documenso-verify-hash-btn"
                        onClick={handleVerifyIntegrity}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-700/30 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>Verify Integrity</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyHash}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {hashCopied ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="h-3 w-3" aria-hidden="true" />
                            <span>Copy Hash</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <code
                    data-testid="documenso-audit-hash"
                    className="mt-2 block break-all rounded-lg bg-slate-900 px-3 py-2 font-mono text-xs font-semibold tracking-wide text-[#A2E771]"
                  >
                    {doc.certificate.sha256}
                  </code>

                  {verification && (
                    <div
                      data-testid="documenso-verify-result"
                      className={`mt-2.5 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${
                        verification.valid
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'bg-red-100 text-red-900'
                      }`}
                    >
                      {verification.valid ? (
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{verification.reason}</span>
                    </div>
                  )}
                </div>

                {/* Signers Verification Table */}
                <div className="mt-4">
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Executed Signers
                  </h3>
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Signer</th>
                          <th className="px-3 py-2">Role</th>
                          <th className="px-3 py-2">Signature</th>
                          <th className="px-3 py-2">Timestamp (UTC)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {doc.certificate.signers.map((signer) => (
                          <tr key={signer.recipientId}>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900">{signer.name}</div>
                              <div className="text-[11px] text-slate-500">{signer.email}</div>
                            </td>
                            <td className="px-3 py-2 text-slate-700">{signer.role}</td>
                            <td className="px-3 py-2">
                              {signer.signatureDataUrl ? (
                                <img
                                  src={signer.signatureDataUrl}
                                  alt={`Signature of ${signer.name}`}
                                  className="h-8 max-w-[140px] object-contain"
                                />
                              ) : (
                                <span className="font-medium text-slate-700">
                                  {signer.signatureText ?? 'Verified'}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                              {signer.signedAt}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Sealed Audit Trail */}
                <div className="mt-4">
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Sealed Chronological Audit Trail ({doc.auditLog.length} events)
                  </h3>
                  <ol className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 text-[11px]">
                    {doc.auditLog.map((evt) => (
                      <li key={evt.id} className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-slate-800">
                          <strong className="font-semibold text-slate-950">{evt.actor}</strong> — {evt.detail}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {evt.timestamp}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            )}
          </article>
        </section>

        {/* RIGHT PANEL: Progress, Selected Field Inspector & Live Audit Log */}
        <aside className="no-print space-y-5 border-t border-[var(--dm-border)] bg-[var(--dm-surface)] p-4 lg:border-t-0 lg:border-l">
          {/* Completion Checklist */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dm-muted)]">
                Signing Progress
              </h2>
              <span className="text-xs font-bold text-[var(--dm-emerald)]">
                {progress.percent}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--dm-surface-subtle)]">
              <div
                className="h-full rounded-full bg-[var(--dm-emerald)] transition-all"
                style={{ width: `${progress.percent}%` }}
              />
            </div>

            <div className="max-h-48 space-y-1.5 overflow-y-auto pt-1">
              {doc.fields.map((field) => {
                const recipient = doc.recipients.find((r) => r.id === field.recipientId);
                return (
                  <button
                    key={field.id}
                    type="button"
                    onClick={() => handleFieldInteraction(field)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                      field.id === selectedFieldId
                        ? 'border-[var(--dm-emerald)] bg-[var(--dm-emerald-soft)]/50'
                        : 'border-[var(--dm-border)] bg-[var(--dm-surface-subtle)]/40 hover:bg-[var(--dm-surface-subtle)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[var(--dm-text)]">
                        {field.label}
                      </div>
                      <div className="truncate text-[10px] text-[var(--dm-muted)]">
                        {recipient?.name ?? 'Signer'}
                      </div>
                    </div>
                    {field.value ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--dm-emerald)]" />
                    ) : (
                      <span className="shrink-0 rounded bg-[var(--dm-amber-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--dm-amber)]">
                        Sign
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Selected Field Inspector */}
          {selectedField && !isSealed && (
            <section className="space-y-2.5 border-t border-[var(--dm-border)] pt-4 text-xs">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dm-muted)]">
                Field Inspector
              </h2>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--dm-muted)]">
                  Field Label
                </label>
                <input
                  type="text"
                  value={selectedField.label}
                  onChange={(e) =>
                    onUpdateDocument({
                      ...doc,
                      fields: doc.fields.map((f) =>
                        f.id === selectedField.id ? { ...f, label: e.target.value } : f,
                      ),
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--dm-text)]"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--dm-muted)]">
                  Assigned Recipient
                </label>
                <select
                  value={selectedField.recipientId}
                  onChange={(e) =>
                    onUpdateDocument({
                      ...doc,
                      fields: doc.fields.map((f) =>
                        f.id === selectedField.id ? { ...f, recipientId: e.target.value } : f,
                      ),
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--dm-text)]"
                >
                  {doc.recipients.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.role})
                    </option>
                  ))}
                </select>
              </div>

              {(selectedField.type === 'name' ||
                selectedField.type === 'date' ||
                selectedField.type === 'title') && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--dm-muted)]">
                    Field Value
                  </label>
                  <input
                    type={selectedField.type === 'date' ? 'date' : 'text'}
                    value={selectedField.value?.text ?? ''}
                    onChange={(e) => {
                      const rec =
                        doc.recipients.find((r) => r.id === selectedField.recipientId) ??
                        doc.recipients[0];
                      if (!rec) return;
                      const val = e.target.value;
                      if (!val.trim()) {
                        onUpdateDocument(clearFieldValue(doc, selectedField.id));
                      } else {
                        onUpdateDocument(
                          applyFieldValue(doc, selectedField.id, {
                            mode: 'text',
                            text: val,
                            signedAt: new Date().toISOString(),
                            signedByName: rec.name,
                            signedByEmail: rec.email,
                          }),
                        );
                      }
                    }}
                    placeholder={`Enter ${selectedField.type}...`}
                    className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-2.5 py-1.5 text-xs text-[var(--dm-text)]"
                  />
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleFieldInteraction(selectedField)}
                  className="flex-1 rounded-lg bg-[var(--dm-emerald)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)]"
                >
                  {selectedField.value ? 'Update Signature' : 'Sign Field'}
                </button>
                {selectedField.value && (
                  <button
                    type="button"
                    onClick={() => onUpdateDocument(clearFieldValue(doc, selectedField.id))}
                    className="rounded-lg border border-[var(--dm-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dm-muted)] hover:text-[var(--dm-text)]"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Delete selected field"
                  onClick={() => handleDeleteField(selectedField.id)}
                  className="rounded-lg border border-[var(--dm-border)] p-1.5 text-[var(--dm-muted)] hover:border-red-400/50 hover:text-[var(--dm-red)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {/* Chronological Audit Trail */}
          <section className="space-y-2 border-t border-[var(--dm-border)] pt-4">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-[var(--dm-muted)]">
              Audit Trail ({doc.auditLog.length})
            </h2>
            <ol className="max-h-64 space-y-2 overflow-y-auto pr-1 text-[11px]">
              {[...doc.auditLog].reverse().map((evt) => (
                <li
                  key={evt.id}
                  className="rounded-lg border border-[var(--dm-border)] bg-[var(--dm-surface-subtle)]/50 p-2"
                >
                  <div className="font-semibold text-[var(--dm-text)]">{evt.actor}</div>
                  <div className="mt-0.5 text-[var(--dm-muted)]">{evt.detail}</div>
                  <div className="mt-1 font-mono text-[10px] text-[var(--dm-muted)]">
                    {evt.timestamp.replace('T', ' ').slice(0, 19)} UTC
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      {/* Interactive Signature Pad Modal */}
      {sigPadField &&
        sigPadRecipient &&
        (sigPadField.type === 'signature' || sigPadField.type === 'initials') && (
          <SignaturePadModal
            open={true}
            fieldType={sigPadField.type}
            fieldLabel={sigPadField.label}
            recipient={sigPadRecipient}
            onClose={() => setSigPadFieldId(null)}
            onApply={handleApplySignatureModal}
          />
        )}
    </div>
  );
}
