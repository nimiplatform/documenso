import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
} from '@nimiplatform/sdk/app';
import { createAuditEvent, createId, generateRefCode, todayIsoDate } from '../documenso/engine';
import {
  RECIPIENT_COLORS,
  type ContractClause,
  type FieldType,
  type Recipient,
  type SignatureField,
  type SigningDocument,
} from '../documenso/types';
import {
  guardNimiRuntime,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  type RequireRuntimeFn,
} from './runtime';

export const SLOT_LEGAL_ASSISTANT = 'legal_assistant';

export interface GeneratedContractRecipient {
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly title: string;
  readonly company: string;
}

export interface GeneratedContractFieldPlacement {
  readonly type: FieldType;
  readonly label: string;
  readonly recipientIndex: number;
  readonly required: boolean;
  readonly x: number;
  readonly y: number;
}

export interface GeneratedContractDraft {
  readonly title: string;
  readonly summary: string;
  readonly category: string;
  readonly effectiveDate: string;
  readonly governingLaw: string;
  readonly recipients: readonly GeneratedContractRecipient[];
  readonly clauses: readonly ContractClause[];
  readonly fields: readonly GeneratedContractFieldPlacement[];
}

export type StreamContractDraftOutcome =
  | { readonly status: 'completed'; readonly draft: GeneratedContractDraft; readonly rawText: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string };

export type StreamClauseReviewOutcome =
  | { readonly status: 'completed'; readonly review: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string };

export const SAMPLE_DEAL_TERMS_PROMPT =
  'Mutual software consulting agreement between Harborline Robotics Inc. (Client, CTO Maya Patel, maya@harborline.example) and Cobalt Systems Studio (Consultant, Lead Engineer Liam Torres, liam@cobaltsystems.example). Deliverables: embedded telemetry firmware audit, Rust SDK wrapper, and integration guide over 8 weeks. Fixed fee $18,000 paid 50% upfront and 50% on acceptance (Net-15). Mutual 3-year confidentiality, IP transfers to Client on full payment, 14-day termination notice, liability capped at fees paid. Governing law: State of Delaware.';

function normalizeFieldType(raw: unknown): FieldType {
  if (typeof raw !== 'string') return 'signature';
  const cleaned = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (cleaned === 'signature' || cleaned === 'sign' || cleaned === 'esignature') return 'signature';
  if (cleaned === 'initials' || cleaned === 'initial') return 'initials';
  if (cleaned === 'name' || cleaned === 'fullname' || cleaned === 'signername') return 'name';
  if (cleaned === 'date' || cleaned === 'datesigned' || cleaned === 'signingdate') return 'date';
  if (cleaned === 'title' || cleaned === 'company' || cleaned === 'titlecompany' || cleaned === 'role') {
    return 'title';
  }
  return 'signature';
}

function extractJsonPayload(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as unknown;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as unknown;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function defaultFieldsForRecipients(
  recipients: readonly GeneratedContractRecipient[],
): readonly GeneratedContractFieldPlacement[] {
  const count = Math.max(1, recipients.length);
  const placements: GeneratedContractFieldPlacement[] = [];
  for (let idx = 0; idx < count; idx += 1) {
    const col = idx % 2;
    const rowGroup = Math.floor(idx / 2);
    const baseX = col === 0 ? 4 : 52;
    const baseY = 10 + rowGroup * 44;
    const role = recipients[idx]?.role || `Party ${idx + 1}`;
    placements.push(
      {
        type: 'signature',
        label: `${role} Signature`,
        recipientIndex: idx,
        required: true,
        x: baseX,
        y: Math.min(72, baseY),
      },
      {
        type: 'name',
        label: `${role} Full Name`,
        recipientIndex: idx,
        required: true,
        x: baseX,
        y: Math.min(82, baseY + 38),
      },
      {
        type: 'date',
        label: `${role} Date Signed`,
        recipientIndex: idx,
        required: true,
        x: Math.min(74, baseX + 23),
        y: Math.min(82, baseY + 38),
      },
    );
  }
  return placements;
}

function buildFallbackContractDraft(prompt: string): GeneratedContractDraft {
  const cleaned = prompt.trim();
  const titleBase =
    cleaned.length > 56 ? `${cleaned.slice(0, 53).trim()}...` : cleaned || 'Custom Commercial Agreement';

  const recipients: GeneratedContractRecipient[] = [
    {
      name: 'Party A Representative',
      email: 'partya@company.example',
      role: 'Client / Party A',
      title: 'Authorized Signatory',
      company: 'Party A Organization',
    },
    {
      name: 'Party B Representative',
      email: 'partyb@partner.example',
      role: 'Provider / Party B',
      title: 'Authorized Signatory',
      company: 'Party B Organization',
    },
  ];

  return {
    title: /agreement|nda|sow|contract|lease/i.test(titleBase)
      ? titleBase
      : `${titleBase} — Draft Agreement`,
    summary: `Structured draft generated from deal terms: ${cleaned.slice(0, 180)}`,
    category: /nda|non-disclosure|confidential/i.test(cleaned)
      ? 'Confidentiality'
      : /sow|statement of work|consult/i.test(cleaned)
        ? 'Statement of Work'
        : /lease|rent|landlord|tenant/i.test(cleaned)
          ? 'Real Estate'
          : 'Commercial Agreement',
    effectiveDate: todayIsoDate(),
    governingLaw: 'State of Delaware, United States',
    recipients,
    clauses: [
      {
        id: createId('cls'),
        heading: '1. Scope & Commercial Terms',
        body: cleaned || 'The parties agree to perform the deliverables and obligations set out in this Agreement.',
      },
      {
        id: createId('cls'),
        heading: '2. Compensation & Payment Terms',
        body: 'All undisputed fees and milestone invoices are payable within fifteen (15) days of receipt unless another payment schedule is specified above.',
      },
      {
        id: createId('cls'),
        heading: '3. Confidentiality & Intellectual Property',
        body: 'Both parties shall maintain confidentiality of non-public technical and commercial information for three (3) years. Custom deliverables transfer upon full payment.',
      },
      {
        id: createId('cls'),
        heading: '4. Term, Termination & Liability Cap',
        body: 'Either party may terminate upon fourteen (14) days’ written notice with accrued fees settled pro rata. Aggregate liability is limited to fees paid under this Agreement.',
      },
    ],
    fields: defaultFieldsForRecipients(recipients),
  };
}

/**
 * Parses model output (strict or fenced JSON) into a validated `GeneratedContractDraft`.
 * Guarantees valid recipients, numbered clauses, and canvas-bounded signature fields.
 */
export function parseContractDraftResponse(
  rawText: string,
  originalPrompt = '',
): GeneratedContractDraft {
  const parsed = extractJsonPayload(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return buildFallbackContractDraft(originalPrompt || rawText);
  }

  const obj = parsed as Record<string, unknown>;

  // Parse recipients
  const rawRecipients = Array.isArray(obj.recipients)
    ? obj.recipients
    : Array.isArray(obj.parties)
      ? obj.parties
      : [];

  const recipients: GeneratedContractRecipient[] = [];
  for (let i = 0; i < rawRecipients.length && recipients.length < 4; i += 1) {
    const item = rawRecipients[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name =
      typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim()
        : `Signatory ${i + 1}`;
    const role =
      typeof rec.role === 'string' && rec.role.trim()
        ? rec.role.trim()
        : i === 0
          ? 'Party A'
          : 'Party B';
    const email =
      typeof rec.email === 'string' && rec.email.includes('@')
        ? rec.email.trim()
        : `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.com`;
    const title = typeof rec.title === 'string' && rec.title.trim() ? rec.title.trim() : role;
    const company =
      typeof rec.company === 'string' && rec.company.trim() ? rec.company.trim() : '';

    recipients.push({ name, email, role, title, company });
  }

  if (recipients.length === 0) {
    recipients.push(
      {
        name: 'Authorized Signatory A',
        email: 'partya@company.example',
        role: 'Client',
        title: 'Authorized Signatory',
        company: 'Client Organization',
      },
      {
        name: 'Authorized Signatory B',
        email: 'partyb@partner.example',
        role: 'Provider',
        title: 'Authorized Signatory',
        company: 'Provider Studio',
      },
    );
  }

  // Parse clauses
  const rawClauses = Array.isArray(obj.clauses)
    ? obj.clauses
    : Array.isArray(obj.sections)
      ? obj.sections
      : [];

  const clauses: ContractClause[] = [];
  for (let i = 0; i < rawClauses.length && clauses.length < 16; i += 1) {
    const item = rawClauses[i];
    if (!item || typeof item !== 'object') continue;
    const cls = item as Record<string, unknown>;
    const rawHeading =
      typeof cls.heading === 'string' && cls.heading.trim()
        ? cls.heading.trim()
        : typeof cls.title === 'string' && cls.title.trim()
          ? cls.title.trim()
          : '';
    const body =
      typeof cls.body === 'string' && cls.body.trim()
        ? cls.body.trim()
        : typeof cls.text === 'string' && cls.text.trim()
          ? cls.text.trim()
          : typeof cls.content === 'string' && cls.content.trim()
            ? cls.content.trim()
            : '';
    if (!body) continue;

    const numberedHeading = rawHeading
      ? /^\d+\./.test(rawHeading)
        ? rawHeading
        : `${clauses.length + 1}. ${rawHeading}`
      : `${clauses.length + 1}. Clause`;

    clauses.push({
      id: createId('cls'),
      heading: numberedHeading,
      body,
    });
  }

  if (clauses.length === 0) {
    return buildFallbackContractDraft(originalPrompt || rawText);
  }

  // Parse signature field placements
  const rawFields = Array.isArray(obj.fields)
    ? obj.fields
    : Array.isArray(obj.signatureFields)
      ? obj.signatureFields
      : [];

  const fields: GeneratedContractFieldPlacement[] = [];
  for (let i = 0; i < rawFields.length && fields.length < 16; i += 1) {
    const item = rawFields[i];
    if (!item || typeof item !== 'object') continue;
    const fld = item as Record<string, unknown>;
    const type = normalizeFieldType(fld.type ?? fld.kind);
    let recipientIndex = 0;
    if (typeof fld.recipientIndex === 'number' && Number.isFinite(fld.recipientIndex)) {
      recipientIndex = Math.max(0, Math.min(recipients.length - 1, Math.floor(fld.recipientIndex)));
    } else if (typeof fld.recipientRole === 'string') {
      const idx = recipients.findIndex((r) =>
        r.role.toLowerCase().includes((fld.recipientRole as string).toLowerCase()),
      );
      recipientIndex = idx >= 0 ? idx : 0;
    }

    const col = recipientIndex % 2;
    const defaultX = col === 0 ? 4 : 52;
    const defaultY = Math.min(78, 10 + (fields.filter((f) => f.recipientIndex === recipientIndex).length) * 26);
    const x =
      typeof fld.x === 'number' && Number.isFinite(fld.x)
        ? Math.max(2, Math.min(74, Math.round(fld.x)))
        : defaultX;
    const y =
      typeof fld.y === 'number' && Number.isFinite(fld.y)
        ? Math.max(4, Math.min(84, Math.round(fld.y)))
        : defaultY;

    const label =
      typeof fld.label === 'string' && fld.label.trim()
        ? fld.label.trim()
        : `${recipients[recipientIndex].role} ${type.charAt(0).toUpperCase() + type.slice(1)}`;

    fields.push({
      type,
      label,
      recipientIndex,
      required: typeof fld.required === 'boolean' ? fld.required : true,
      x,
      y,
    });
  }

  const effectiveDate =
    typeof obj.effectiveDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.effectiveDate.trim())
      ? obj.effectiveDate.trim()
      : todayIsoDate();

  return {
    title:
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : originalPrompt.trim().slice(0, 64) || 'AI Drafted Agreement',
    summary:
      typeof obj.summary === 'string' && obj.summary.trim()
        ? obj.summary.trim()
        : 'Contract draft generated via Documenso AI Legal Assistant.',
    category:
      typeof obj.category === 'string' && obj.category.trim()
        ? obj.category.trim()
        : 'Commercial Agreement',
    effectiveDate,
    governingLaw:
      typeof obj.governingLaw === 'string' && obj.governingLaw.trim()
        ? obj.governingLaw.trim()
        : 'State of Delaware, United States',
    recipients,
    clauses,
    fields: fields.length > 0 ? fields : defaultFieldsForRecipients(recipients),
  };
}

export function materializeContractDraft(
  draft: GeneratedContractDraft,
  nowIso: string = new Date().toISOString(),
): SigningDocument {
  const recipients: Recipient[] = draft.recipients.map((spec, idx) => ({
    id: createId('rcp'),
    name: spec.name,
    email: spec.email,
    role: spec.role,
    title: spec.title,
    company: spec.company,
    color: RECIPIENT_COLORS[idx % RECIPIENT_COLORS.length],
    signedAt: null,
  }));

  const fields: SignatureField[] = draft.fields.map((spec) => {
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

  return {
    id: createId('doc'),
    refCode: generateRefCode(),
    title: draft.title,
    summary: draft.summary,
    category: draft.category,
    status: 'draft',
    effectiveDate: draft.effectiveDate,
    governingLaw: draft.governingLaw,
    clauses: draft.clauses.map((c) => ({
      id: createId('cls'),
      heading: c.heading,
      body: c.body,
    })),
    recipients,
    fields,
    auditLog: [
      createAuditEvent(
        'ai_draft_created',
        'AI Legal Assistant',
        `Generated structured draft "${draft.title}" with ${draft.clauses.length} clauses and ${fields.length} signature fields.`,
        nowIso,
      ),
    ],
    certificate: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function buildContractDraftMessages(
  dealTerms: string,
  contractTypeHint = 'Auto-detect',
): readonly NimiLocalAppTextMessage[] {
  return [
    {
      role: 'system',
      text:
        'You are Documenso AI Contract Drafter. Convert the user’s deal terms into a well-structured, balanced commercial contract draft and output ONLY a valid JSON object (no prose outside JSON). ' +
        'Required JSON schema:\n' +
        '{\n' +
        '  "title": "Concise Agreement Title",\n' +
        '  "summary": "1-sentence deal overview",\n' +
        '  "category": "Confidentiality | Independent Contractor | Statement of Work | Real Estate | Commercial Agreement",\n' +
        '  "effectiveDate": "YYYY-MM-DD",\n' +
        '  "governingLaw": "Jurisdiction",\n' +
        '  "recipients": [\n' +
        '    { "name": "Full Name", "email": "email@domain.com", "role": "Client", "title": "Title", "company": "Company" }\n' +
        '  ],\n' +
        '  "clauses": [\n' +
        '    { "heading": "1. Scope & Deliverables", "body": "Clear, enforceable plain-English clause text." }\n' +
        '  ],\n' +
        '  "fields": [\n' +
        '    { "type": "signature | initials | name | date | title", "label": "Client Signature", "recipientIndex": 0, "required": true, "x": 4, "y": 12 }\n' +
        '  ]\n' +
        '}\n' +
        'Produce 5–8 numbered clauses covering scope, fees/payment, IP, confidentiality, term/termination, liability cap, and governing law, plus balanced signature/name/date fields placed cleanly across left (x=4..28) and right (x=52..74) columns (y=10..76).',
    },
    {
      role: 'user',
      text:
        (contractTypeHint !== 'Auto-detect' ? `Contract category preference: ${contractTypeHint}\n` : '') +
        `Deal terms:\n${dealTerms.trim()}`,
    },
  ];
}

export function buildClauseRiskReviewMessages(options: {
  readonly doc: SigningDocument;
  readonly perspectiveFocus?: string;
}): readonly NimiLocalAppTextMessage[] {
  const clauseText = options.doc.clauses
    .map((c, idx) => `${c.heading || `${idx + 1}. Clause`}\n${c.body}`)
    .join('\n\n');

  const partiesText = options.doc.recipients
    .map((r) => `- ${r.role}: ${r.name} (${r.title}${r.company ? `, ${r.company}` : ''}) <${r.email}>`)
    .join('\n');

  return [
    {
      role: 'system',
      text:
        'You are Documenso AI Clause & Risk Reviewer. Provide a clear, structured plain-English review of the provided agreement. Organize your response with these exact sections:\n' +
        '1. **Plain-English Summary & Key Obligations**\n' +
        '2. **Renewal, Notice & Termination Traps**\n' +
        '3. **Liability Caps, Indemnities & IP Ownership**\n' +
        '4. **Missing Protections or Ambiguous Terms**\n' +
        '5. **Suggested Redlines** (concrete Clause # + proposed revised wording)\n' +
        'Base every observation strictly on the provided contract clauses. Include a brief closing reminder that this review is informational only and not legal advice.',
    },
    {
      role: 'user',
      text:
        `Document: ${options.doc.title} (${options.doc.refCode})\n` +
        `Category: ${options.doc.category} | Effective Date: ${options.doc.effectiveDate} | Governing Law: ${options.doc.governingLaw}\n` +
        (options.perspectiveFocus?.trim()
          ? `Review lens / party perspective: ${options.perspectiveFocus.trim()}\n`
          : '') +
        `\nParties:\n${partiesText}\n\nContract Clauses:\n${clauseText}`,
    },
  ];
}

async function streamLegalAssistantTurn(options: {
  readonly feature: string;
  readonly messages: readonly NimiLocalAppTextMessage[];
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'cancelled' }
  | { readonly status: 'failed'; readonly message: string }
> {
  const guardFn = options.requireRuntimeFn ?? guardNimiRuntime;
  const runtime = await guardFn({
    feature: options.feature,
    action: 'ai',
    slotId: SLOT_LEGAL_ASSISTANT,
    signal: options.signal,
  });

  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) {
    return { status: 'connection-required' };
  }

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) {
    return { status: 'cancelled' };
  }

  let fullText = '';
  let aborted = false;

  const stream = await scope.client.ai.text.streamTurn({
    selection: { slotId: SLOT_LEGAL_ASSISTANT },
    messages: options.messages,
  });

  const cancelStream = () => {
    aborted = true;
    void Promise.resolve(stream.cancel()).catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || options.signal?.aborted || scope.signal.aborted) {
        return { status: 'cancelled' };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI drafting failed'}${hint}`,
        };
      } else if (event.type === 'completed') {
        return { status: 'completed', text: fullText };
      }
    }
    return aborted ? { status: 'cancelled' } : { status: 'completed', text: fullText };
  } catch (error) {
    if (aborted || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'cancelled' };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}

export async function streamDraftContract(options: {
  readonly dealTerms: string;
  readonly contractTypeHint?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<StreamContractDraftOutcome> {
  if (!options.dealTerms.trim()) {
    return {
      status: 'failed',
      message: 'Please enter the deal terms, parties, deliverables, or key obligations first.',
    };
  }

  const messages = buildContractDraftMessages(options.dealTerms, options.contractTypeHint);
  const result = await streamLegalAssistantTurn({
    feature: 'Draft Contract from Deal Terms',
    messages,
    signal: options.signal,
    onDelta: options.onDelta,
    requireRuntimeFn: options.requireRuntimeFn,
  });

  if (result.status !== 'completed') {
    return result;
  }

  const draft = parseContractDraftResponse(result.text, options.dealTerms);
  return { status: 'completed', draft, rawText: result.text };
}

export async function streamReviewContractRisks(options: {
  readonly doc: SigningDocument;
  readonly perspectiveFocus?: string;
  readonly signal?: AbortSignal;
  readonly onDelta?: (delta: string, accumulated: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}): Promise<StreamClauseReviewOutcome> {
  if (options.doc.clauses.length === 0) {
    return {
      status: 'failed',
      message: 'This document has no contract clauses to review yet.',
    };
  }

  const messages = buildClauseRiskReviewMessages({
    doc: options.doc,
    perspectiveFocus: options.perspectiveFocus,
  });

  const result = await streamLegalAssistantTurn({
    feature: 'Review Contract Clauses & Risks',
    messages,
    signal: options.signal,
    onDelta: options.onDelta,
    requireRuntimeFn: options.requireRuntimeFn,
  });

  if (result.status !== 'completed') {
    return result;
  }

  return { status: 'completed', review: result.text.trim() };
}
