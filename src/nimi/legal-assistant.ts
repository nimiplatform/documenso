import type {
  NimiLocalAppTextMessage,
  NimiLocalAppTextTurnEvent,
  NimiLocalAppTextTurnInput,
} from '@nimiplatform/sdk/app';
import type { DocumensoDocumentDetail, DocumensoLiveSnapshot } from '../documenso/types';
import {
  DOCUMENSO_AI_MAX_TOKENS,
  getAccountEpoch,
  getRequireRuntimeFn,
  isNimiConnectionRequiredResult,
  registerActiveNimiOperation,
  SLOT_LEGAL_ASSISTANT,
  type RequireRuntimeFn,
} from './runtime';

export const LEGAL_ASSISTANT_SAFETY_NOTICE =
  'Advisory only — AI Document Review is not legal advice, never signs PDFs, never generates PKI certificates, and never sends or deletes Documenso documents.';

export const LEGAL_QUICK_PROMPTS = [
  {
    id: 'envelope-audit',
    label: 'Audit envelope readiness',
    prompt:
      'Review the selected document recipients, roles, and signature fields to flag missing fields or unsigned parties before sending.',
  },
  {
    id: 'clause-risks',
    label: 'Summarize clause risks',
    prompt:
      'Review the pasted contract text in plain English, highlighting indemnity, auto-renewal, IP assignment, and termination clauses.',
  },
  {
    id: 'status-summary',
    label: 'Pending signatures brief',
    prompt:
      'Summarize all pending vs completed documents in my Documenso workspace and identify stalled envelopes.',
  },
] as const;

export type LegalStreamResult =
  | { readonly status: 'completed'; readonly text: string }
  | { readonly status: 'canceled'; readonly text: string }
  | { readonly status: 'connection-required' }
  | { readonly status: 'failed'; readonly message: string; readonly text: string };

export interface StreamLegalReviewOptions {
  readonly prompt: string;
  readonly pastedClauseText?: string;
  readonly snapshot: DocumensoLiveSnapshot | null;
  readonly selectedDocument?: DocumensoDocumentDetail | null;
  readonly serverOrigin?: string | null;
  readonly signal?: AbortSignal;
  readonly onDelta?: (chunk: string, fullText: string) => void;
  readonly requireRuntimeFn?: RequireRuntimeFn;
}

export function buildLegalReviewMessages(
  options: Pick<
    StreamLegalReviewOptions,
    'prompt' | 'pastedClauseText' | 'snapshot' | 'selectedDocument' | 'serverOrigin'
  >,
): readonly NimiLocalAppTextMessage[] {
  const context = {
    connected: Boolean(options.snapshot),
    serverOrigin: options.serverOrigin ?? null,
    selectedDocument: options.selectedDocument
      ? {
          id: options.selectedDocument.id,
          title: options.selectedDocument.title,
          status: options.selectedDocument.status,
          recipients: options.selectedDocument.recipients.map((r) => ({
            name: r.name,
            role: r.role,
            signingStatus: r.signingStatus,
            sendStatus: r.sendStatus,
            readStatus: r.readStatus,
          })),
          fieldCount: options.selectedDocument.fields.length,
          fieldTypes: options.selectedDocument.fields.map((f) => ({
            type: f.type,
            page: f.page,
            inserted: f.inserted ?? false,
          })),
        }
      : null,
    documentsOverview: (options.snapshot?.documents ?? []).slice(0, 20).map((d) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      updatedAt: d.updatedAt,
    })),
  };

  const userParts = [
    `Request: ${options.prompt.trim() || 'Review the selected Documenso envelope and clauses.'}`,
    '',
    'Live Documenso Metadata Context (API token & recipient emails redacted):',
    JSON.stringify(context, null, 2),
  ];

  if (options.pastedClauseText?.trim()) {
    userParts.push('', 'User-Provided Agreement Excerpt:', options.pastedClauseText.trim().slice(0, 12_000));
  }

  return [
    {
      role: 'system',
      text: [
        'You are the Documenso AI Document Review & Clause Assistant.',
        'STRICT BOUNDARY: Provide clear, plain-language clause summaries and envelope completeness checks ONLY.',
        'Always note that you are not providing formal legal counsel, and NEVER claim to sign, seal, certify, or send a document.',
      ].join('\n'),
    },
    { role: 'user', text: userParts.join('\n') },
  ];
}

export async function streamLegalReview(
  options: StreamLegalReviewOptions,
): Promise<LegalStreamResult> {
  const startEpoch = getAccountEpoch();
  const requireFn = getRequireRuntimeFn(options.requireRuntimeFn);
  const runtime = await requireFn({
    feature: 'AI Document Review & Clause Assistant',
    action: 'ai',
    slotId: SLOT_LEGAL_ASSISTANT,
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (startEpoch !== getAccountEpoch()) return { status: 'canceled', text: '' };
  if (isNimiConnectionRequiredResult(runtime) || !runtime.ok) return { status: 'connection-required' };

  const { scope } = runtime;
  if (options.signal?.aborted || scope.signal.aborted) return { status: 'canceled', text: '' };

  const turnInput: NimiLocalAppTextTurnInput = {
    selection: { slotId: SLOT_LEGAL_ASSISTANT },
    messages: buildLegalReviewMessages(options),
    maxTokens: DOCUMENSO_AI_MAX_TOKENS,
    temperature: 0.25,
  };

  let fullText = '';
  let aborted = false;
  let cancelStreamFn: (() => Promise<void>) | null = null;

  const cancelStream = () => {
    if (aborted) return;
    aborted = true;
    void cancelStreamFn?.().catch(() => undefined);
  };

  const unregister = registerActiveNimiOperation(cancelStream);
  options.signal?.addEventListener('abort', cancelStream, { once: true });
  scope.signal.addEventListener('abort', cancelStream, { once: true });

  try {
    const stream = await scope.client.ai.text.streamTurn(turnInput);
    cancelStreamFn = () => Promise.resolve(stream.cancel());

    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      await Promise.resolve(stream.cancel()).catch(() => undefined);
      return { status: 'canceled', text: fullText };
    }

    for await (const event of stream as AsyncIterable<NimiLocalAppTextTurnEvent>) {
      if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
        await Promise.resolve(stream.cancel()).catch(() => undefined);
        return { status: 'canceled', text: fullText };
      }
      if (event.type === 'delta' && event.text) {
        fullText += event.text;
        options.onDelta?.(event.text, fullText);
      } else if (event.type === 'failed') {
        const hint = event.actionHint ? ` (${event.actionHint})` : '';
        return {
          status: 'failed',
          message: `${event.reasonCode || 'AI Document Review failed'}${hint}`,
          text: fullText,
        };
      } else if (event.type === 'completed') {
        return startEpoch !== getAccountEpoch()
          ? { status: 'canceled', text: '' }
          : { status: 'completed', text: fullText };
      }
    }
    return aborted || startEpoch !== getAccountEpoch()
      ? { status: 'canceled', text: '' }
      : { status: 'completed', text: fullText };
  } catch (error) {
    if (aborted || startEpoch !== getAccountEpoch() || options.signal?.aborted || scope.signal.aborted) {
      return { status: 'canceled', text: fullText };
    }
    return {
      status: 'failed',
      message: error instanceof Error ? error.message : String(error),
      text: fullText,
    };
  } finally {
    unregister();
    options.signal?.removeEventListener('abort', cancelStream);
    scope.signal.removeEventListener('abort', cancelStream);
  }
}
