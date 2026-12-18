import { NIMI_CONNECTION_REQUIRED_REASON_CODE } from '@nimiplatform/app-shell';
import { describe, expect, it, vi } from 'vitest';
import { createStarterWorkspace } from '../../documenso/starterData';
import {
  buildClauseRiskReviewMessages,
  materializeContractDraft,
  parseContractDraftResponse,
  SLOT_LEGAL_ASSISTANT,
  streamDraftContract,
  streamReviewContractRisks,
} from '../legal-assistant';
import type { RequireRuntimeFn } from '../runtime';

describe('Documenso AI Contract Drafter & Clause Risk Reviewer (slot: legal_assistant)', () => {
  it('parses fenced JSON contract drafts into validated recipients, numbered clauses, and field placements', () => {
    const rawModelOutput = [
      '```json',
      JSON.stringify({
        title: 'Harborline × Cobalt Firmware Consulting Agreement',
        summary: '8-week Rust telemetry SDK & firmware audit engagement.',
        category: 'Independent Contractor',
        effectiveDate: '2026-07-01',
        governingLaw: 'State of Delaware',
        recipients: [
          {
            name: 'Maya Patel',
            email: 'maya@harborline.example',
            role: 'Client',
            title: 'CTO',
            company: 'Harborline Robotics Inc.',
          },
          {
            name: 'Liam Torres',
            email: 'liam@cobaltsystems.example',
            role: 'Consultant',
            title: 'Lead Engineer',
            company: 'Cobalt Systems Studio',
          },
        ],
        clauses: [
          { heading: 'Scope & Deliverables', body: 'Deliver firmware audit and Rust SDK wrapper in 8 weeks.' },
          { heading: '2. Compensation', body: 'Fixed fee of $18,000 USD paid 50% upfront and 50% on acceptance.' },
        ],
        fields: [
          { type: 'esignature', label: 'Client Signature', recipientIndex: 0, x: 4, y: 12 },
          { type: 'datesigned', label: 'Client Date', recipientIndex: 0, x: 26, y: 52 },
          { type: 'signature', label: 'Consultant Signature', recipientIndex: 1, x: 52, y: 12 },
          { type: 'title_company', label: 'Consultant Title', recipientIndex: 1, x: 52, y: 52 },
        ],
      }),
      '```',
    ].join('\n');

    const draft = parseContractDraftResponse(rawModelOutput);
    expect(draft.title).toBe('Harborline × Cobalt Firmware Consulting Agreement');
    expect(draft.recipients).toHaveLength(2);
    expect(draft.clauses).toHaveLength(2);
    expect(draft.clauses[0].heading).toBe('1. Scope & Deliverables');
    expect(draft.clauses[1].heading).toBe('2. Compensation');
    expect(draft.fields.map((f) => f.type)).toEqual(['signature', 'date', 'signature', 'title']);

    const doc = materializeContractDraft(draft, '2026-07-01T10:00:00.000Z');
    expect(doc.status).toBe('draft');
    expect(doc.auditLog[0]?.action).toBe('ai_draft_created');
    expect(doc.recipients).toHaveLength(2);
    expect(doc.fields).toHaveLength(4);
    expect(doc.fields[0].recipientId).toBe(doc.recipients[0].id);
    expect(doc.fields[2].recipientId).toBe(doc.recipients[1].id);
  });

  it('falls back cleanly to a structured draft when model output is non-JSON prose', () => {
    const draft = parseContractDraftResponse(
      'Here is an informal summary of your Mutual NDA terms.',
      'Mutual NDA between Alpha Corp and Beta Labs for 2 years',
    );
    expect(draft.category).toBe('Confidentiality');
    expect(draft.recipients.length).toBeGreaterThanOrEqual(2);
    expect(draft.clauses.length).toBeGreaterThanOrEqual(4);
    expect(draft.fields.length).toBeGreaterThanOrEqual(4);
  });

  it('requests slot legal_assistant with action: ai and streams contract JSON cleanly', async () => {
    const jsonChunk = JSON.stringify({
      title: 'Pilot Mutual NDA',
      summary: 'Bilateral NDA for AI pilot.',
      category: 'Confidentiality',
      recipients: [
        { name: 'Ada Lin', email: 'ada@alpha.example', role: 'Party A', title: 'CEO', company: 'Alpha' },
      ],
      clauses: [{ heading: '1. Confidentiality', body: 'Keep pilot data confidential for 3 years.' }],
      fields: [{ type: 'signature', label: 'Party A Signature', recipientIndex: 0, x: 4, y: 12 }],
    });

    const streamTurn = vi.fn(async () => ({
      cancel: vi.fn(),
      async *[Symbol.asyncIterator]() {
        yield { type: 'delta' as const, text: jsonChunk.slice(0, 40) };
        yield { type: 'delta' as const, text: jsonChunk.slice(40) };
        yield { type: 'completed' as const };
      },
    }));

    const requireRuntimeFn: RequireRuntimeFn = vi.fn(async () => ({
      ok: true as const,
      scope: {
        client: { ai: { text: { streamTurn } } } as never,
        features: {} as never,
        signal: new AbortController().signal,
        viewKey: 'vk-1',
      },
    }));

    const deltas: string[] = [];
    const outcome = await streamDraftContract({
      dealTerms: 'Mutual NDA for a 3-year AI pilot',
      requireRuntimeFn,
      onDelta: (d) => deltas.push(d),
    });

    expect(requireRuntimeFn).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ai',
        slotId: SLOT_LEGAL_ASSISTANT,
      }),
    );
    expect(outcome.status).toBe('completed');
    if (outcome.status === 'completed') {
      expect(outcome.draft.title).toBe('Pilot Mutual NDA');
      expect(deltas.join('')).toBe(jsonChunk);
    }
  });

  it('cancels gracefully without throwing when runtime returns NIMI_CONNECTION_REQUIRED', async () => {
    const requireRuntimeFn: RequireRuntimeFn = vi.fn(async () => ({
      ok: false as const,
      reason: 'disconnected' as const,
      reasonCode: NIMI_CONNECTION_REQUIRED_REASON_CODE,
      prompted: true,
      slotId: SLOT_LEGAL_ASSISTANT,
    }));

    const outcome = await streamDraftContract({
      dealTerms: 'Services agreement for design sprint',
      requireRuntimeFn,
    });
    expect(outcome).toEqual({ status: 'connection-required' });
  });

  it('builds grounded clause review prompts and streams risk analysis for active documents', async () => {
    const ws = createStarterWorkspace();
    const doc = ws.documents[0];
    const messages = buildClauseRiskReviewMessages({
      doc,
      perspectiveFocus: 'Representing Independent Contractor',
    });

    expect(messages[1].text).toContain(doc.title);
    expect(messages[1].text).toContain('Representing Independent Contractor');
    expect(messages[1].text).toContain(doc.clauses[0].heading);

    const streamTurn = vi.fn(async () => ({
      cancel: vi.fn(),
      async *[Symbol.asyncIterator]() {
        yield { type: 'delta' as const, text: '1. Key Obligations: Net-15 payment.' };
        yield { type: 'completed' as const };
      },
    }));

    const outcome = await streamReviewContractRisks({
      doc,
      requireRuntimeFn: async () => ({
        ok: true as const,
        scope: {
          client: { ai: { text: { streamTurn } } } as never,
          features: {} as never,
          signal: new AbortController().signal,
          viewKey: 'vk-2',
        },
      }),
    });

    expect(outcome).toEqual({
      status: 'completed',
      review: '1. Key Obligations: Net-15 payment.',
    });
  });
});
