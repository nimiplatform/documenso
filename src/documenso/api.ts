import type {
  DocumensoDocumentDetail,
  DocumensoDocumentSummary,
  DocumensoField,
  DocumensoLiveSnapshot,
  DocumensoRecipient,
  DocumensoTemplate,
} from './types';

export const DOCUMENSO_USER_CONFIRMED_HEADER = 'x-documenso-user-confirmed';
export const DOCUMENSO_CONFIRM_ACTION_HEADER = 'x-documenso-confirm-action';

export class DocumensoApiError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'DocumensoApiError';
    this.statusCode = statusCode;
  }
}

async function requestJson<T>(
  proxyBaseUrl: string,
  endpointPath: string,
  options: {
    readonly method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    readonly body?: unknown;
    readonly userConfirmed?: boolean;
    readonly confirmAction?: 'send' | 'resend' | 'delete';
    readonly signal?: AbortSignal;
    readonly fetchImpl?: typeof fetch;
  } = {},
): Promise<T> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.userConfirmed) headers[DOCUMENSO_USER_CONFIRMED_HEADER] = 'true';
  if (options.confirmAction) headers[DOCUMENSO_CONFIRM_ACTION_HEADER] = options.confirmAction;

  const base = proxyBaseUrl.replace(/\/+$/u, '');
  const res = await fetchImpl(`${base}${endpointPath}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: options.signal,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
    const message =
      typeof errBody?.error === 'string'
        ? errBody.error
        : typeof errBody?.message === 'string'
          ? errBody.message
          : `Documenso API returned HTTP ${res.status}`;
    throw new DocumensoApiError(message, res.status);
  }
  return (await res.json()) as T;
}

function parseRecipient(raw: Record<string, unknown>): DocumensoRecipient {
  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    documentId: typeof raw.documentId === 'number' ? raw.documentId : undefined,
    email: typeof raw.email === 'string' ? raw.email : '',
    name: typeof raw.name === 'string' ? raw.name : 'Recipient',
    role: typeof raw.role === 'string' ? raw.role : 'SIGNER',
    signingStatus: typeof raw.signingStatus === 'string' ? raw.signingStatus : 'NOT_SIGNED',
    sendStatus: typeof raw.sendStatus === 'string' ? raw.sendStatus : 'NOT_SENT',
    readStatus: typeof raw.readStatus === 'string' ? raw.readStatus : 'NOT_OPENED',
    signedAt: typeof raw.signedAt === 'string' ? raw.signedAt : null,
  };
}

function parseField(raw: Record<string, unknown>): DocumensoField {
  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    documentId: typeof raw.documentId === 'number' ? raw.documentId : undefined,
    recipientId: typeof raw.recipientId === 'number' ? raw.recipientId : 0,
    type: typeof raw.type === 'string' ? raw.type : 'SIGNATURE',
    page: typeof raw.page === 'number' ? raw.page : 1,
    inserted: typeof raw.inserted === 'boolean' ? raw.inserted : undefined,
  };
}

function parseDocumentSummary(raw: Record<string, unknown>): DocumensoDocumentSummary {
  const recipients = Array.isArray(raw.recipients)
    ? raw.recipients
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map(parseRecipient)
    : undefined;
  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    title: typeof raw.title === 'string' ? raw.title : 'Untitled Document',
    status: typeof raw.status === 'string' ? raw.status : 'DRAFT',
    externalId: typeof raw.externalId === 'string' ? raw.externalId : null,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : null,
    recipients,
  };
}

function parseTemplate(raw: Record<string, unknown>): DocumensoTemplate {
  const recipients = Array.isArray(raw.Recipient)
    ? raw.Recipient
    : Array.isArray(raw.recipients)
      ? raw.recipients
      : [];
  return {
    id: typeof raw.id === 'number' ? raw.id : 0,
    title: typeof raw.title === 'string' ? raw.title : 'Untitled Template',
    type: typeof raw.type === 'string' ? raw.type : 'PRIVATE',
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    recipients: recipients
      .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .map((r) => ({
        id: typeof r.id === 'number' ? r.id : 0,
        name: typeof r.name === 'string' ? r.name : '',
        email: typeof r.email === 'string' ? r.email : '',
        role: typeof r.role === 'string' ? r.role : 'SIGNER',
      })),
  };
}

export async function fetchDocumensoLiveSnapshot(
  proxyBaseUrl: string,
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<DocumensoLiveSnapshot> {
  const [docsRes, templatesRes] = await Promise.all([
    requestJson<{ documents?: unknown[] }>(proxyBaseUrl, '/api/v1/documents?page=1&perPage=50', options),
    requestJson<{ templates?: unknown[] }>(proxyBaseUrl, '/api/v1/templates?page=1&perPage=50', options).catch(
      () => ({ templates: [] }),
    ),
  ]);

  const documents = Array.isArray(docsRes.documents)
    ? docsRes.documents
        .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
        .map(parseDocumentSummary)
    : [];
  const templates = Array.isArray(templatesRes.templates)
    ? (templatesRes.templates as unknown[])
        .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
        .map(parseTemplate)
    : [];

  return {
    fetchedAt: new Date().toISOString(),
    documents,
    templates,
  };
}

export async function fetchDocumensoDocumentDetail(
  proxyBaseUrl: string,
  documentId: number,
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<DocumensoDocumentDetail> {
  const raw = await requestJson<Record<string, unknown>>(
    proxyBaseUrl,
    `/api/v1/documents/${documentId}`,
    options,
  );
  const summary = parseDocumentSummary(raw);
  const recipients = Array.isArray(raw.recipients)
    ? raw.recipients
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map(parseRecipient)
    : [];
  const fields = Array.isArray(raw.fields)
    ? raw.fields
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map(parseField)
    : [];
  return { ...summary, recipients, fields };
}

export async function createDraftDocument(
  proxyBaseUrl: string,
  input: {
    readonly title: string;
    readonly recipients: readonly { readonly name: string; readonly email: string; readonly role: string }[];
  },
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<{ readonly documentId: number; readonly uploadUrl?: string }> {
  const res = await requestJson<Record<string, unknown>>(proxyBaseUrl, '/api/v1/documents', {
    ...options,
    method: 'POST',
    userConfirmed: true,
    body: {
      title: input.title,
      recipients: input.recipients,
    },
  });
  return {
    documentId: typeof res.documentId === 'number' ? res.documentId : typeof res.id === 'number' ? res.id : 0,
    uploadUrl: typeof res.uploadUrl === 'string' ? res.uploadUrl : undefined,
  };
}

export async function addDraftRecipient(
  proxyBaseUrl: string,
  documentId: number,
  input: { readonly name: string; readonly email: string; readonly role: string },
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<DocumensoRecipient> {
  const res = await requestJson<Record<string, unknown>>(
    proxyBaseUrl,
    `/api/v1/documents/${documentId}/recipients`,
    {
      ...options,
      method: 'POST',
      userConfirmed: true,
      body: input,
    },
  );
  return parseRecipient(res);
}

export async function createDraftFromTemplate(
  proxyBaseUrl: string,
  templateId: number,
  input: {
    readonly title: string;
    readonly recipients: readonly { readonly id: number; readonly name: string; readonly email: string }[];
  },
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<{ readonly documentId: number }> {
  const res = await requestJson<Record<string, unknown>>(
    proxyBaseUrl,
    `/api/v1/templates/${templateId}/create-document`,
    {
      ...options,
      method: 'POST',
      userConfirmed: true,
      body: input,
    },
  );
  return {
    documentId: typeof res.documentId === 'number' ? res.documentId : typeof res.id === 'number' ? res.id : 0,
  };
}

export async function sendDocumentForSigning(
  proxyBaseUrl: string,
  documentId: number,
  input: { readonly sendEmail: boolean; readonly sendCompletionEmails?: boolean },
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>(proxyBaseUrl, `/api/v1/documents/${documentId}/send`, {
    ...options,
    method: 'POST',
    userConfirmed: true,
    confirmAction: 'send',
    body: input,
  });
}

export async function deleteRemoteDocument(
  proxyBaseUrl: string,
  documentId: number,
  options: { readonly signal?: AbortSignal; readonly fetchImpl?: typeof fetch } = {},
): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>(proxyBaseUrl, `/api/v1/documents/${documentId}`, {
    ...options,
    method: 'DELETE',
    userConfirmed: true,
    confirmAction: 'delete',
  });
}
