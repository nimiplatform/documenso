import {
  FIELD_TYPE_MAP,
  RECIPIENT_COLORS,
  SIGNATURE_FONTS,
  type AuditEvent,
  type ContractTemplate,
  type DocumentStatus,
  type FieldType,
  type Recipient,
  type SignatureField,
  type SignatureFieldValue,
  type SignatureFontId,
  type SigningDocument,
} from './types';

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36).slice(-4);
  return `${prefix}_${time}${rand}`;
}

export function generateRefCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `DM-${year}-${suffix}`;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export interface FieldProgress {
  readonly total: number;
  readonly signed: number;
  readonly requiredTotal: number;
  readonly requiredSigned: number;
  readonly percent: number;
  readonly allRequiredSigned: boolean;
}

export function computeFieldProgress(doc: SigningDocument): FieldProgress {
  const total = doc.fields.length;
  const signed = doc.fields.filter((f) => f.value !== null).length;
  const requiredFields = doc.fields.filter((f) => f.required);
  const requiredTotal = requiredFields.length;
  const requiredSigned = requiredFields.filter((f) => f.value !== null).length;
  const denominator = requiredTotal > 0 ? requiredTotal : total;
  const numerator = requiredTotal > 0 ? requiredSigned : signed;
  const percent = denominator === 0 ? 0 : Math.round((numerator / denominator) * 100);
  const allRequiredSigned = requiredTotal > 0 ? requiredSigned === requiredTotal : signed > 0;

  return {
    total,
    signed,
    requiredTotal,
    requiredSigned,
    percent,
    allRequiredSigned,
  };
}

export function createAuditEvent(
  action: AuditEvent['action'],
  actor: string,
  detail: string,
  timestamp: string = new Date().toISOString(),
): AuditEvent {
  return {
    id: createId('aud'),
    timestamp,
    actor,
    action,
    detail,
  };
}

export function cloneTemplateToDocument(
  template: ContractTemplate,
  options: {
    readonly title?: string;
    readonly actor?: string;
    readonly nowIso?: string;
  } = {},
): SigningDocument {
  const now = options.nowIso ?? new Date().toISOString();
  const actor = options.actor ?? 'Workspace Owner';

  const recipients: Recipient[] = template.defaultRecipients.map((spec, idx) => ({
    id: createId('rcp'),
    name: spec.defaultName,
    email: spec.defaultEmail,
    role: spec.role,
    title: spec.defaultTitle,
    company: spec.defaultCompany,
    color: spec.color ?? RECIPIENT_COLORS[idx % RECIPIENT_COLORS.length],
    signedAt: null,
  }));

  const fields: SignatureField[] = template.defaultFields.map((spec) => {
    const recipient = recipients[spec.recipientIndex] ?? recipients[0];
    return {
      id: createId('fld'),
      type: spec.type,
      label: spec.label,
      recipientId: recipient ? recipient.id : '',
      required: spec.required,
      x: spec.x,
      y: spec.y,
      value: null,
    };
  });

  const clauses = template.clauses.map((c) => ({
    id: createId('cls'),
    heading: c.heading,
    body: c.body,
  }));

  return {
    id: createId('doc'),
    refCode: generateRefCode(),
    title: options.title?.trim() || `${template.name}`,
    summary: template.description,
    category: template.category,
    status: 'draft',
    effectiveDate: now.slice(0, 10),
    governingLaw: template.governingLaw,
    clauses,
    recipients,
    fields,
    auditLog: [
      createAuditEvent(
        'template_cloned',
        actor,
        `Created draft document from template "${template.name}".`,
        now,
      ),
    ],
    certificate: null,
    templateId: template.id,
    createdAt: now,
    updatedAt: now,
  };
}

export function createBlankDocument(
  title = 'Untitled Agreement',
  nowIso: string = new Date().toISOString(),
): SigningDocument {
  const recipientA: Recipient = {
    id: createId('rcp'),
    name: 'Alex Morgan',
    email: 'alex.morgan@studio.example',
    role: 'Party A',
    title: 'Managing Director',
    company: 'Northstar Studio LLC',
    color: 'emerald',
    signedAt: null,
  };
  const recipientB: Recipient = {
    id: createId('rcp'),
    name: 'Jordan Chen',
    email: 'jordan.chen@partner.example',
    role: 'Party B',
    title: 'Operations Lead',
    company: 'Meridian Partners Inc.',
    color: 'blue',
    signedAt: null,
  };

  return {
    id: createId('doc'),
    refCode: generateRefCode(),
    title,
    summary: 'Custom local-first agreement ready for clauses and signature fields.',
    category: 'General Agreement',
    status: 'draft',
    effectiveDate: nowIso.slice(0, 10),
    governingLaw: 'State of Delaware, United States',
    clauses: [
      {
        id: createId('cls'),
        heading: '1. Purpose & Scope',
        body: 'This Agreement sets forth the mutual rights, deliverables, and responsibilities of Party A and Party B as of the Effective Date stated above.',
      },
      {
        id: createId('cls'),
        heading: '2. Confidentiality & Execution',
        body: 'Each party agrees to keep non-public commercial terms confidential and affirms that electronic signatures executed herein carry full binding effect.',
      },
    ],
    recipients: [recipientA, recipientB],
    fields: [
      {
        id: createId('fld'),
        type: 'signature',
        label: 'Party A Signature',
        recipientId: recipientA.id,
        required: true,
        x: 4,
        y: 12,
        value: null,
      },
      {
        id: createId('fld'),
        type: 'date',
        label: 'Date Signed',
        recipientId: recipientA.id,
        required: true,
        x: 4,
        y: 62,
        value: null,
      },
      {
        id: createId('fld'),
        type: 'signature',
        label: 'Party B Signature',
        recipientId: recipientB.id,
        required: true,
        x: 54,
        y: 12,
        value: null,
      },
      {
        id: createId('fld'),
        type: 'date',
        label: 'Date Signed',
        recipientId: recipientB.id,
        required: true,
        x: 54,
        y: 62,
        value: null,
      },
    ],
    auditLog: [
      createAuditEvent('document_created', 'Workspace Owner', `Created new draft "${title}".`, nowIso),
    ],
    certificate: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function duplicateDocument(
  source: SigningDocument,
  nowIso: string = new Date().toISOString(),
): SigningDocument {
  const recipientIdMap = new Map<string, string>();
  const recipients: Recipient[] = source.recipients.map((r) => {
    const nextId = createId('rcp');
    recipientIdMap.set(r.id, nextId);
    return {
      ...r,
      id: nextId,
      signedAt: null,
    };
  });

  const fields: SignatureField[] = source.fields.map((f) => ({
    ...f,
    id: createId('fld'),
    recipientId: recipientIdMap.get(f.recipientId) ?? recipients[0]?.id ?? '',
    value: null,
  }));

  const clauses = source.clauses.map((c) => ({
    ...c,
    id: createId('cls'),
  }));

  return {
    ...source,
    id: createId('doc'),
    refCode: generateRefCode(),
    title: `${source.title} (Copy)`,
    status: 'draft',
    clauses,
    recipients,
    fields,
    certificate: null,
    auditLog: [
      createAuditEvent(
        'document_created',
        'Workspace Owner',
        `Duplicated from "${source.title}" (${source.refCode}).`,
        nowIso,
      ),
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function transitionDocumentStatus(
  doc: SigningDocument,
  nextStatus: DocumentStatus,
  actor = 'Workspace Owner',
  nowIso: string = new Date().toISOString(),
): SigningDocument {
  if (doc.status === nextStatus) return doc;
  const resetCertificate = nextStatus !== 'completed';
  const detail =
    nextStatus === 'pending'
      ? 'Prepared for signing — status transitioned to Pending.'
      : nextStatus === 'draft'
        ? 'Returned to Draft for editing (previous seal cleared).'
        : 'Marked Completed.';

  return {
    ...doc,
    status: nextStatus,
    certificate: resetCertificate ? null : doc.certificate,
    auditLog: [...doc.auditLog, createAuditEvent('status_changed', actor, detail, nowIso)],
    updatedAt: nowIso,
  };
}

export function placeNewField(
  doc: SigningDocument,
  type: FieldType,
  recipientId: string,
  nowIso: string = new Date().toISOString(),
): { readonly doc: SigningDocument; readonly field: SignatureField } {
  const meta = FIELD_TYPE_MAP[type];
  const recipient = doc.recipients.find((r) => r.id === recipientId) ?? doc.recipients[0];
  const sameSideCount = doc.fields.filter((f) => f.recipientId === recipient?.id).length;
  const recipientIndex = Math.max(
    0,
    doc.recipients.findIndex((r) => r.id === recipient?.id),
  );

  const baseX = recipientIndex % 2 === 0 ? 4 : 52;
  const x = Math.min(72, baseX + ((sameSideCount * 3) % 12));
  const y = Math.min(82, 8 + sameSideCount * 22);

  const field: SignatureField = {
    id: createId('fld'),
    type,
    label: `${recipient ? recipient.role : 'Signer'} ${meta.label}`,
    recipientId: recipient?.id ?? '',
    required: true,
    x,
    y,
    value: null,
  };

  const nextDoc: SigningDocument = {
    ...doc,
    status: doc.status === 'completed' ? 'pending' : doc.status,
    certificate: doc.status === 'completed' ? null : doc.certificate,
    fields: [...doc.fields, field],
    auditLog: [
      ...doc.auditLog,
      createAuditEvent(
        'field_placed',
        'Workspace Owner',
        `Placed ${meta.label} field for ${recipient?.name ?? 'Signer'}.`,
        nowIso,
      ),
    ],
    updatedAt: nowIso,
  };

  return { doc: nextDoc, field };
}

export function moveFieldPosition(
  doc: SigningDocument,
  fieldId: string,
  rawX: number,
  rawY: number,
): SigningDocument {
  const x = Math.round(Math.max(1, Math.min(74, rawX)) * 10) / 10;
  const y = Math.round(Math.max(2, Math.min(86, rawY)) * 10) / 10;

  return {
    ...doc,
    fields: doc.fields.map((f) => (f.id === fieldId ? { ...f, x, y } : f)),
  };
}

export function applyFieldValue(
  doc: SigningDocument,
  fieldId: string,
  value: SignatureFieldValue,
  nowIso: string = new Date().toISOString(),
): SigningDocument {
  const target = doc.fields.find((f) => f.id === fieldId);
  if (!target) return doc;

  const nextFields = doc.fields.map((f) => (f.id === fieldId ? { ...f, value } : f));

  const nextRecipients = doc.recipients.map((recipient) => {
    if (recipient.id !== target.recipientId) return recipient;
    const recipientFields = nextFields.filter((f) => f.recipientId === recipient.id);
    const allSigned =
      recipientFields.length > 0 && recipientFields.every((f) => !f.required || f.value !== null);
    return {
      ...recipient,
      signedAt: allSigned ? nowIso : recipient.signedAt,
    };
  });

  const nextStatus: DocumentStatus = doc.status === 'draft' ? 'pending' : doc.status;

  return {
    ...doc,
    status: nextStatus === 'completed' ? 'pending' : nextStatus,
    certificate: doc.status === 'completed' ? null : doc.certificate,
    fields: nextFields,
    recipients: nextRecipients,
    auditLog: [
      ...doc.auditLog,
      createAuditEvent(
        'field_signed',
        value.signedByName,
        `Signed ${FIELD_TYPE_MAP[target.type].label} field ("${target.label}") via ${value.mode}.`,
        nowIso,
      ),
    ],
    updatedAt: nowIso,
  };
}

export function clearFieldValue(
  doc: SigningDocument,
  fieldId: string,
  actor = 'Workspace Owner',
  nowIso: string = new Date().toISOString(),
): SigningDocument {
  const target = doc.fields.find((f) => f.id === fieldId);
  if (!target || !target.value) return doc;

  const nextFields = doc.fields.map((f) => (f.id === fieldId ? { ...f, value: null } : f));
  const nextRecipients = doc.recipients.map((r) =>
    r.id === target.recipientId ? { ...r, signedAt: null } : r,
  );

  return {
    ...doc,
    status: doc.status === 'completed' ? 'pending' : doc.status,
    certificate: null,
    fields: nextFields,
    recipients: nextRecipients,
    auditLog: [
      ...doc.auditLog,
      createAuditEvent(
        'field_cleared',
        actor,
        `Cleared signature value on "${target.label}".`,
        nowIso,
      ),
    ],
    updatedAt: nowIso,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates a crisp offline SVG data URL for a typed calligraphic signature.
 */
export function renderTypedSignatureSvgDataUrl(
  text: string,
  fontId: SignatureFontId = 'caveat',
  inkColor = '#0F172A',
): string {
  const font = SIGNATURE_FONTS.find((f) => f.id === fontId) ?? SIGNATURE_FONTS[0];
  const safeText = escapeXml(text.trim() || 'Signature');
  const fontSize = text.length > 22 ? 32 : text.length > 14 ? 40 : 48;
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="120" viewBox="0 0 420 120">',
    `<text x="210" y="76" text-anchor="middle" fill="${escapeXml(inkColor)}" `,
    `font-family="${escapeXml(font.fontFamily)}" font-style="${font.fontStyle}" `,
    `font-size="${fontSize}" letter-spacing="0.5">${safeText}</text>`,
    '</svg>',
  ].join('');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Computes initials from a full name (e.g. "Elena Vance" -> "EV").
 */
export function deriveInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'DM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
