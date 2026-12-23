import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export interface DocumensoTestServerHandle {
  readonly baseUrl: string;
  readonly s3BaseUrl: string;
  readonly apiToken: string;
  readonly requests: Array<{
    readonly method: string;
    readonly url: string;
    readonly authorization: string | undefined;
    readonly body: unknown;
  }>;
  readonly s3Requests: Array<{
    readonly url: string;
    readonly authorization: string | undefined;
    readonly cookie: string | undefined;
  }>;
  readonly close: () => Promise<void>;
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function startDocumensoTestServer(options: {
  readonly apiToken?: string;
} = {}): Promise<DocumensoTestServerHandle> {
  const apiToken = options.apiToken ?? 'api_test_documenso_secret_42';
  const requests: DocumensoTestServerHandle['requests'] = [];
  const s3Requests: DocumensoTestServerHandle['s3Requests'] = [];

  // Separate presigned object-storage server to verify ZERO credential leak on PDF download
  const s3Server: Server = createServer((req, res) => {
    s3Requests.push({
      url: req.url ?? '/',
      authorization: req.headers.authorization,
      cookie: req.headers.cookie,
    });
    const fakePdf = Buffer.from('%PDF-1.7\n% Documenso Signed Test PDF\n%%EOF\n', 'utf8');
    res.writeHead(200, { 'content-type': 'application/pdf' });
    res.end(fakePdf);
  });
  await new Promise<void>((resolve) => s3Server.listen(0, '127.0.0.1', () => resolve()));
  const s3Addr = s3Server.address();
  if (!s3Addr || typeof s3Addr === 'string') throw new Error('Failed to bind S3 test server.');
  const s3BaseUrl = `http://127.0.0.1:${s3Addr.port}`;

  const documents: Array<Record<string, unknown>> = [
    {
      id: 77,
      title: 'Mutual NDA — Acme & Northwind',
      status: 'DRAFT',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-22T12:00:00.000Z',
      completedAt: null,
      recipients: [
        {
          id: 501,
          documentId: 77,
          name: 'Alex Counterparty',
          email: 'alex@acme.example',
          role: 'SIGNER',
          signingStatus: 'NOT_SIGNED',
          sendStatus: 'NOT_SENT',
          readStatus: 'NOT_OPENED',
          signedAt: null,
        },
      ],
      fields: [
        { id: 901, documentId: 77, recipientId: 501, type: 'SIGNATURE', page: 2, inserted: false },
      ],
    },
  ];

  const templates = [
    {
      id: 12,
      title: 'Standard Mutual NDA',
      type: 'PRIVATE',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
      Recipient: [{ id: 1, name: 'Counterparty', email: '', role: 'SIGNER' }],
    },
  ];

  const sendJson = (res: ServerResponse, status: number, payload: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  };

  const server: Server = createServer(async (req, res) => {
    const method = (req.method ?? 'GET').toUpperCase();
    const urlStr = req.url ?? '/';
    const parsed = new URL(urlStr, 'http://127.0.0.1');
    const body = method !== 'GET' && method !== 'HEAD' ? await readJsonBody(req) : undefined;
    const authorization = req.headers.authorization;
    requests.push({ method, url: urlStr, authorization, body });

    if (authorization !== `Bearer ${apiToken}`) {
      sendJson(res, 401, { message: 'Unauthorized' });
      return;
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/me') {
      sendJson(res, 200, { name: 'Legal Ops Team' });
      return;
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/documents') {
      sendJson(res, 200, { documents, totalPages: 1 });
      return;
    }

    if (method === 'POST' && parsed.pathname === '/api/v2/document/create') {
      const id = 78 + documents.length;
      const rawText = typeof body === 'string' ? body : '';
      const payloadMatch = rawText.match(/"title"\s*:\s*"([^"]+)"/);
      const created = {
        id,
        title: payloadMatch?.[1] ?? 'Draft',
        status: 'DRAFT',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        completedAt: null,
        recipients: [],
        fields: [],
      };
      documents.push(created);
      sendJson(res, 200, { envelopeId: `envelope_test_${id}`, id });
      return;
    }

    const docGet = parsed.pathname.match(/^\/api\/v1\/documents\/(\d+)$/);
    if (method === 'GET' && docGet) {
      const target = documents.find((d) => d.id === Number(docGet[1]));
      if (!target) return sendJson(res, 404, { message: 'Not found' });
      return sendJson(res, 200, target);
    }

    if (method === 'DELETE' && docGet) {
      const idx = documents.findIndex((d) => d.id === Number(docGet[1]));
      if (idx < 0) return sendJson(res, 404, { message: 'Not found' });
      const [removed] = documents.splice(idx, 1);
      return sendJson(res, 200, removed);
    }

    const docDl = parsed.pathname.match(/^\/api\/v2\/document\/(\d+)\/download$/);
    if (method === 'GET' && docDl) {
      if (parsed.searchParams.get('version') === 'original') {
        res.writeHead(200, { 'content-type': 'application/pdf' });
        res.end(Buffer.from('%PDF-1.4\n% Direct Documenso v2 Database PDF\n%%EOF\n', 'utf8'));
        return;
      }
      return sendJson(res, 200, { downloadUrl: `${s3BaseUrl}/signed-${docDl[1]}.pdf?sig=ok` });
    }

    const docSend = parsed.pathname.match(/^\/api\/v1\/documents\/(\d+)\/send$/);
    if (method === 'POST' && docSend) {
      const target = documents.find((d) => d.id === Number(docSend[1]));
      if (!target) return sendJson(res, 404, { message: 'Not found' });
      target.status = 'PENDING';
      return sendJson(res, 200, { documentId: target.id, status: 'PENDING' });
    }

    const docRecip = parsed.pathname.match(/^\/api\/v1\/documents\/(\d+)\/recipients$/);
    if (method === 'POST' && docRecip) {
      const target = documents.find((d) => d.id === Number(docRecip[1]));
      if (!target) return sendJson(res, 404, { message: 'Not found' });
      const rec = (body ?? {}) as Record<string, unknown>;
      const added = {
        id: 502,
        documentId: target.id,
        name: String(rec.name ?? 'Signer'),
        email: String(rec.email ?? ''),
        role: String(rec.role ?? 'SIGNER'),
        signingStatus: 'NOT_SIGNED',
        sendStatus: 'NOT_SENT',
        readStatus: 'NOT_OPENED',
      };
      (target.recipients as unknown[]).push(added);
      return sendJson(res, 200, added);
    }

    if (method === 'GET' && parsed.pathname === '/api/v1/templates') {
      return sendJson(res, 200, { templates, totalPages: 1 });
    }

    sendJson(res, 404, { message: `Unhandled ${method} ${parsed.pathname}` });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Failed to bind Documenso test server.');

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    s3BaseUrl,
    apiToken,
    requests,
    s3Requests,
    close: async () => {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      await new Promise<void>((resolve, reject) => s3Server.close((err) => (err ? reject(err) : resolve())));
    },
  };
}
