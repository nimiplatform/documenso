import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const DOCUMENSO_PROXY_PREFIX = '/_documenso_proxy';
export const DOCUMENSO_USER_CONFIRMED_HEADER = 'x-documenso-user-confirmed';
export const DOCUMENSO_CONFIRM_ACTION_HEADER = 'x-documenso-confirm-action';
export const DEFAULT_DOCUMENSO_URL = 'https://app.documenso.com';

const MAX_REDIRECT_HOPS = 3;
const MAX_PDF_BYTES = 32 * 1024 * 1024;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ALLOWED_METHODS = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'DELETE']);

const CREDENTIAL_REQUEST_HEADERS = ['authorization', 'cookie', 'x-api-key'] as const;
const METHOD_OVERRIDE_HEADERS = [
  'x-http-method-override',
  'x-http-method',
  'x-method-override',
] as const;
const METHOD_OVERRIDE_QUERY_KEYS = new Set(['_method', 'method']);

const FORWARDED_REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'cache-control',
  'content-type',
  'if-modified-since',
  'if-none-match',
] as const;

const CREDENTIAL_QUERY_KEYS = new Set([
  'access_token',
  'api_key',
  'apikey',
  'auth',
  'key',
  'password',
  'secret',
  'session',
  'token',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'clear-site-data',
  'connection',
  'content-security-policy',
  'content-security-policy-report-only',
  'keep-alive',
  'location',
  'proxy-authenticate',
  'proxy-authorization',
  'set-cookie',
  'set-cookie2',
  'strict-transport-security',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'x-frame-options',
]);

const BLOCKED_METADATA_HOSTS = new Set([
  '0.0.0.0',
  '100.100.100.200',
  '169.254.169.254',
  '169.254.170.2',
  '::',
  '[::]',
  '[::ffff:169.254.169.254]',
  '[::ffff:a9fe:a9fe]',
  '[::ffff:a9fe:aa02]',
  '[fd00:ec2::254]',
  'fd00:ec2::254',
  'instance-data',
  'metadata',
  'metadata.google.internal',
  'documenso.invalid',
]);

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  if (BLOCKED_METADATA_HOSTS.has(normalized)) return true;
  if (normalized.endsWith('.invalid')) return true;
  if (normalized.startsWith('169.254.')) return true;
  if (
    normalized.startsWith('[fe80:') ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('[::ffff:a9fe:')
  ) {
    return true;
  }
  return false;
}

async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { mode: 0o700, recursive: true });
  const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  const tempPath = `${filePath}.tmp-${suffix}`;
  try {
    await writeFile(tempPath, content, { encoding: 'utf8', mode: 0o600 });
    await rename(tempPath, filePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

export class DocumensoProxyValidationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'DocumensoProxyValidationError';
    this.statusCode = statusCode;
  }
}

export interface DocumensoSecretCipher {
  readonly isAvailable: () => boolean;
  readonly encrypt: (plaintext: string) => string;
  readonly decrypt: (ciphertext: string) => string;
}

export type DocumensoReconnectReason =
  | 'legacy-plaintext-purged'
  | 'encryption-unavailable'
  | 'session-only-reconnect';

export interface DocumensoReconnectHint {
  readonly serverUrl: string;
  readonly label: string;
  readonly reason: DocumensoReconnectReason;
}

export interface DocumensoConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly apiToken: string;
  readonly label: string;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface DocumensoPublicConnectionProfile {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly label: string;
  readonly hasApiToken: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
}

export interface DocumensoSafetyState {
  readonly externalDispatchUnlocked: boolean;
}

export interface DocumensoConnectionTestResult {
  readonly ok: boolean;
  readonly statusCode: number;
  readonly serverUrl?: string;
  readonly serverOrigin?: string;
  readonly accountName?: string | null;
  readonly documentCount?: number;
  readonly error?: string;
}

export interface ParsedDocumensoProxyTarget {
  readonly targetOrigin: string;
  readonly targetUrl: URL;
  readonly canonicalPathSegments: readonly string[];
  readonly canonicalPathname: string;
  readonly rawRestPathname: string;
}

export interface DocumensoProxyHandlerOptions {
  readonly allowlist: DocumensoOriginAllowlist;
  readonly activeServerUrl?: string | null;
  readonly getActiveAuthHeaders?: (origin: string) => Record<string, string> | null;
  readonly getActiveServerBasePath?: (origin: string) => string | null;
  /** Defaults strictly to `false` (fail-closed Read-Only & Draft-Only mode). */
  readonly isExternalDispatchUnlocked?: () => boolean;
  readonly fetchImpl?: typeof fetch;
  readonly rendererOrigin: string;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export function isDocumensoProxyPathname(pathname: string): boolean {
  return pathname === DOCUMENSO_PROXY_PREFIX || pathname.startsWith(`${DOCUMENSO_PROXY_PREFIX}/`);
}

export function parseCanonicalPathSegments(rawPathname: string): readonly string[] {
  if (typeof rawPathname !== 'string' || hasControlChars(rawPathname)) {
    throw new DocumensoProxyValidationError('Proxy target path contains control characters.', 400);
  }
  if (rawPathname.includes('\\')) {
    throw new DocumensoProxyValidationError('Proxy target path contains forbidden characters.', 400);
  }
  const trimmedStart = rawPathname.startsWith('/') ? rawPathname.slice(1) : rawPathname;
  if (trimmedStart === '') return [];
  const rawSegments = trimmedStart.split('/');
  const canonical: string[] = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    const rawSegment = rawSegments[i] ?? '';
    if (rawSegment === '') {
      if (i === rawSegments.length - 1) continue;
      throw new DocumensoProxyValidationError('Proxy target path contains empty segments.', 400);
    }
    if (/%2f|%5c|%00/iu.test(rawSegment)) {
      throw new DocumensoProxyValidationError(
        'Proxy target path contains encoded path separators or NUL bytes.',
        400,
      );
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSegment);
    } catch {
      throw new DocumensoProxyValidationError('Proxy target path has invalid percent-encoding.', 400);
    }
    if (
      decoded.includes('\0') ||
      hasControlChars(decoded) ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded === '.' ||
      decoded === '..' ||
      /%2f|%5c|%00|%2e/iu.test(decoded)
    ) {
      throw new DocumensoProxyValidationError('Proxy target path traversal or control sequence is forbidden.', 400);
    }
    canonical.push(decoded);
  }
  return canonical;
}

function buildCanonicalPathname(segments: readonly string[]): string {
  if (segments.length === 0) return '/';
  return `/${segments.map((s) => encodeURIComponent(s)).join('/')}`;
}

export function validateDocumensoServerOrigin(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    throw new DocumensoProxyValidationError('Documenso server URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048 || hasControlChars(trimmed)) {
    throw new DocumensoProxyValidationError('Documenso server URL is empty or invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new DocumensoProxyValidationError('Documenso server URL must be a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new DocumensoProxyValidationError('Only http:// and https:// Documenso URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new DocumensoProxyValidationError('Server URL must not embed credentials; enter your API token separately.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new DocumensoProxyValidationError(`Host "${parsed.hostname}" is blocked by security policy.`, 403);
  }
  if (isDocumensoProxyPathname(parsed.pathname)) {
    throw new DocumensoProxyValidationError('Server URL cannot target the local proxy path.');
  }
  return parsed.origin;
}

export function normalizeDocumensoServerUrl(rawUrl: string): string {
  const origin = validateDocumensoServerOrigin(rawUrl);
  const parsed = new URL(rawUrl.trim());
  if (parsed.search || parsed.hash) {
    throw new DocumensoProxyValidationError('Server URL must not contain query parameters or hash fragments.');
  }
  const canonicalSegments = parseCanonicalPathSegments(parsed.pathname);
  const subpath = canonicalSegments.length > 0 ? buildCanonicalPathname(canonicalSegments) : '';
  return `${origin}${subpath}`;
}

export function validateDocumensoApiToken(rawToken: unknown): string {
  if (typeof rawToken !== 'string') {
    throw new DocumensoProxyValidationError('Documenso API token is required.');
  }
  const trimmed = rawToken.trim();
  if (!trimmed || trimmed.length > 512 || hasControlChars(trimmed)) {
    throw new DocumensoProxyValidationError('Documenso API token must be non-empty and free of control characters.');
  }
  return trimmed;
}

export function toPublicConnectionProfile(
  profile: DocumensoConnectionProfile,
): DocumensoPublicConnectionProfile {
  return {
    serverUrl: profile.serverUrl,
    serverOrigin: profile.serverOrigin,
    label: profile.label,
    hasApiToken: true,
    updatedAt: profile.updatedAt,
    sessionOnly: profile.sessionOnly,
  };
}

export class DocumensoOriginAllowlist {
  private readonly origins = new Set<string>();
  private readonly storageFilePath: string | null;

  constructor(storageFilePath: string | null = null, initialUrls: readonly string[] = []) {
    this.storageFilePath = storageFilePath;
    for (const rawUrl of initialUrls) {
      try {
        this.origins.add(validateDocumensoServerOrigin(rawUrl));
      } catch {
        // Ignore invalid initial entries.
      }
    }
  }

  isAllowed(origin: string): boolean {
    try {
      return this.origins.has(validateDocumensoServerOrigin(origin));
    } catch {
      return false;
    }
  }

  list(): readonly string[] {
    return [...this.origins].sort();
  }

  async load(): Promise<void> {
    if (!this.storageFilePath) return;
    try {
      const raw = await readFile(this.storageFilePath, 'utf8');
      const parsed = JSON.parse(raw) as { origins?: unknown };
      this.origins.clear();
      if (Array.isArray(parsed?.origins)) {
        for (const item of parsed.origins) {
          if (typeof item === 'string') {
            try {
              this.origins.add(validateDocumensoServerOrigin(item));
            } catch {
              // Skip invalid entries.
            }
          }
        }
      }
    } catch {
      this.origins.clear();
    }
  }

  async syncOrigins(rawUrls: readonly string[]): Promise<readonly string[]> {
    const next = new Set<string>();
    for (const item of rawUrls) {
      if (typeof item === 'string' && item.trim()) {
        next.add(validateDocumensoServerOrigin(item));
      }
    }
    this.origins.clear();
    for (const origin of next) this.origins.add(origin);
    await this.persist();
    return this.list();
  }

  async clear(): Promise<void> {
    this.origins.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }

  private async persist(): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify({ origins: this.list() }, null, 2)}\n`);
  }
}

interface StoredConnectionFilePayload {
  readonly serverUrl?: unknown;
  readonly serverOrigin?: unknown;
  readonly label?: unknown;
  readonly apiToken?: unknown;
  readonly apiTokenEncrypted?: unknown;
  readonly updatedAt?: unknown;
}

export class DocumensoConnectionStore {
  private profile: DocumensoConnectionProfile | null = null;
  private reconnectHint: DocumensoReconnectHint | null = null;
  private readonly storageFilePath: string | null;
  private readonly allowlist: DocumensoOriginAllowlist;
  private readonly cipher?: DocumensoSecretCipher;

  constructor(
    storageFilePath: string | null,
    allowlist: DocumensoOriginAllowlist,
    cipher?: DocumensoSecretCipher,
  ) {
    this.storageFilePath = storageFilePath;
    this.allowlist = allowlist;
    this.cipher = cipher;
  }

  private async writeDiskPayload(payload: Record<string, unknown>): Promise<void> {
    if (!this.storageFilePath) return;
    await writeFileAtomic(this.storageFilePath, `${JSON.stringify(payload, null, 2)}\n`);
  }

  async load(): Promise<DocumensoConnectionProfile | null> {
    if (!this.storageFilePath) {
      await this.allowlist.syncOrigins(this.profile ? [this.profile.serverOrigin] : []);
      return this.profile;
    }

    let raw: string;
    try {
      raw = await readFile(this.storageFilePath, 'utf8');
    } catch {
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as StoredConnectionFilePayload | null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Invalid Documenso connection payload.');
      }
      const serverUrl = normalizeDocumensoServerUrl(typeof parsed.serverUrl === 'string' ? parsed.serverUrl : '');
      const serverOrigin = new URL(serverUrl).origin;
      const rawLabel = typeof parsed.label === 'string' ? parsed.label.trim() : '';
      const label = rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;
      const updatedAt =
        typeof parsed.updatedAt === 'string' && parsed.updatedAt.trim()
          ? parsed.updatedAt.trim()
          : new Date().toISOString();

      const hasLegacyPlaintext = typeof parsed.apiToken === 'string' && parsed.apiToken.trim().length > 0;
      const hasEncryptedField =
        typeof parsed.apiTokenEncrypted === 'string' && parsed.apiTokenEncrypted.trim().length > 0;

      let apiToken: string | null = null;
      if (hasEncryptedField && this.cipher?.isAvailable()) {
        try {
          apiToken = validateDocumensoApiToken(
            this.cipher.decrypt((parsed.apiTokenEncrypted as string).trim()),
          );
        } catch {
          apiToken = null;
        }
      }

      if (apiToken) {
        if (hasLegacyPlaintext || 'apiToken' in parsed) {
          await this.writeDiskPayload({
            serverUrl,
            serverOrigin,
            label,
            apiTokenEncrypted: (parsed.apiTokenEncrypted as string).trim(),
            updatedAt,
          });
        }
        this.profile = { serverUrl, serverOrigin, apiToken, label, updatedAt, sessionOnly: false };
        this.reconnectHint = null;
        await this.allowlist.syncOrigins([serverOrigin]);
        return this.profile;
      }

      this.profile = null;
      if (hasLegacyPlaintext || 'apiToken' in parsed) {
        await this.writeDiskPayload({ serverUrl, serverOrigin, label, updatedAt });
        this.reconnectHint = { serverUrl, label, reason: 'legacy-plaintext-purged' };
      } else if (hasEncryptedField) {
        this.reconnectHint = { serverUrl, label, reason: 'encryption-unavailable' };
      } else {
        this.reconnectHint = { serverUrl, label, reason: 'session-only-reconnect' };
      }
      await this.allowlist.syncOrigins([]);
      return null;
    } catch {
      if (raw.includes('apiToken')) {
        await rm(this.storageFilePath, { force: true }).catch(() => undefined);
      }
      this.profile = null;
      this.reconnectHint = null;
      await this.allowlist.syncOrigins([]);
      return null;
    }
  }

  get(): DocumensoConnectionProfile | null {
    return this.profile;
  }

  getPublicProfile(): DocumensoPublicConnectionProfile | null {
    return this.profile ? toPublicConnectionProfile(this.profile) : null;
  }

  getReconnectHint(): DocumensoReconnectHint | null {
    return this.reconnectHint;
  }

  getBasePathnameForOrigin(origin: string): string | null {
    if (!this.profile) return null;
    try {
      if (validateDocumensoServerOrigin(origin) !== this.profile.serverOrigin) return null;
      return new URL(this.profile.serverUrl).pathname;
    } catch {
      return null;
    }
  }

  getAuthHeadersForOrigin(origin: string): Record<string, string> | null {
    if (!this.profile) return null;
    try {
      if (validateDocumensoServerOrigin(origin) !== this.profile.serverOrigin) return null;
    } catch {
      return null;
    }
    return {
      authorization: `Bearer ${this.profile.apiToken}`,
    };
  }

  async save(input: {
    readonly serverUrl: string;
    readonly apiToken: string;
    readonly label?: string;
  }): Promise<DocumensoConnectionProfile> {
    const serverUrl = normalizeDocumensoServerUrl(input.serverUrl);
    const serverOrigin = new URL(serverUrl).origin;
    const apiToken = validateDocumensoApiToken(input.apiToken);
    const rawLabel = typeof input.label === 'string' ? input.label.trim() : '';
    const label = rawLabel && !hasControlChars(rawLabel) ? rawLabel.slice(0, 80) : new URL(serverUrl).host;

    let encryptedToken: string | null = null;
    if (this.cipher?.isAvailable()) {
      try {
        const candidate = this.cipher.encrypt(apiToken);
        if (typeof candidate === 'string' && candidate.trim()) {
          encryptedToken = candidate.trim();
        }
      } catch {
        encryptedToken = null;
      }
    }
    const sessionOnly = encryptedToken === null;

    const next: DocumensoConnectionProfile = {
      serverUrl,
      serverOrigin,
      apiToken,
      label,
      updatedAt: new Date().toISOString(),
      sessionOnly,
    };

    this.profile = next;
    this.reconnectHint = null;
    try {
      if (this.storageFilePath) {
        await this.writeDiskPayload({
          serverUrl: next.serverUrl,
          serverOrigin: next.serverOrigin,
          label: next.label,
          ...(encryptedToken ? { apiTokenEncrypted: encryptedToken } : {}),
          updatedAt: next.updatedAt,
        });
      }
      await this.allowlist.syncOrigins([serverOrigin]);
    } catch (error) {
      this.profile = null;
      await this.allowlist.clear().catch(() => undefined);
      throw error;
    }
    return next;
  }

  async clear(): Promise<void> {
    this.profile = null;
    this.reconnectHint = null;
    await this.allowlist.clear();
    if (this.storageFilePath) {
      await rm(this.storageFilePath, { force: true }).catch(() => undefined);
    }
  }
}

export function encodeDocumensoProxyBaseUrl(rawServerUrl: string, proxyOrigin: string): string {
  const trimmed = rawServerUrl.trim();
  const normalizedProxyOrigin = new URL(proxyOrigin).origin;
  const existingPrefix = `${normalizedProxyOrigin}${DOCUMENSO_PROXY_PREFIX}/`;
  if (trimmed.startsWith(existingPrefix)) return trimmed.replace(/\/+$/u, '');

  const normalizedServerUrl = normalizeDocumensoServerUrl(trimmed);
  const parsed = new URL(normalizedServerUrl);
  const scheme = parsed.protocol === 'https:' ? 'https' : 'http';
  const hostSegment = parsed.hostname.includes(':') ? encodeURIComponent(parsed.host) : parsed.host;
  const cleanSubpath = parsed.pathname.replace(/\/+$/u, '');
  const subpath = cleanSubpath === '/' ? '' : cleanSubpath;
  return `${normalizedProxyOrigin}${DOCUMENSO_PROXY_PREFIX}/${scheme}/${hostSegment}${subpath}`;
}

export function parseDocumensoProxyRequestUrl(
  requestUrl: URL,
  activeServerUrl?: string | null,
): ParsedDocumensoProxyTarget {
  if (hasControlChars(requestUrl.href)) {
    throw new DocumensoProxyValidationError('Proxy request URL contains control characters.');
  }
  const prefixWithSlash = `${DOCUMENSO_PROXY_PREFIX}/`;
  if (!requestUrl.pathname.startsWith(prefixWithSlash)) {
    throw new DocumensoProxyValidationError('Invalid Documenso proxy path prefix.');
  }
  const remainder = requestUrl.pathname.slice(prefixWithSlash.length);

  if (remainder.startsWith('api/')) {
    if (!activeServerUrl) {
      throw new DocumensoProxyValidationError('No Documenso server is currently configured.', 403);
    }
    const normalizedBase = normalizeDocumensoServerUrl(activeServerUrl);
    const baseParsed = new URL(normalizedBase);
    const baseSegments = parseCanonicalPathSegments(baseParsed.pathname);
    const rawRestPathname = `/${remainder}`;
    const restSegments = parseCanonicalPathSegments(rawRestPathname);
    const canonicalPathSegments = [...baseSegments, ...restSegments];
    const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
    const targetUrl = new URL(baseParsed.origin);
    targetUrl.pathname = canonicalPathname;
    targetUrl.search = requestUrl.search;
    return {
      targetOrigin: baseParsed.origin,
      targetUrl,
      canonicalPathSegments,
      canonicalPathname,
      rawRestPathname:
        baseSegments.length > 0 ? `${buildCanonicalPathname(baseSegments)}${rawRestPathname}` : rawRestPathname,
    };
  }

  const segments = remainder.split('/');
  const schemeSegment = segments[0] ?? '';
  const rawHostSegment = segments[1] ?? '';
  if (schemeSegment !== 'http' && schemeSegment !== 'https') {
    throw new DocumensoProxyValidationError('Proxy scheme segment must be http or https.');
  }
  if (!rawHostSegment) {
    throw new DocumensoProxyValidationError('Proxy host segment is missing.');
  }
  let decodedHost: string;
  try {
    decodedHost = decodeURIComponent(rawHostSegment);
  } catch {
    throw new DocumensoProxyValidationError('Proxy host segment has invalid percent-encoding.');
  }
  if (!decodedHost || hasControlChars(decodedHost) || /[\\/?#@\s]/u.test(decodedHost)) {
    throw new DocumensoProxyValidationError('Proxy host segment contains forbidden characters.');
  }
  let candidateBase: URL;
  try {
    candidateBase = new URL(`${schemeSegment}://${decodedHost}`);
  } catch {
    throw new DocumensoProxyValidationError('Proxy host is not a valid origin.');
  }
  if (candidateBase.host.toLowerCase() !== decodedHost.toLowerCase() || candidateBase.pathname !== '/') {
    throw new DocumensoProxyValidationError('Proxy host failed canonical verification.');
  }

  const targetOrigin = validateDocumensoServerOrigin(candidateBase.origin);
  const restSegments = segments.slice(2);
  const rawRestPathname = restSegments.length > 0 ? `/${restSegments.join('/')}` : '/';
  const canonicalPathSegments = parseCanonicalPathSegments(rawRestPathname);
  const canonicalPathname = buildCanonicalPathname(canonicalPathSegments);
  const targetUrl = new URL(targetOrigin);
  targetUrl.pathname = canonicalPathname;
  targetUrl.search = requestUrl.search;
  if (targetUrl.origin !== targetOrigin) {
    throw new DocumensoProxyValidationError('Resolved target URL escaped target origin.', 403);
  }
  return { targetOrigin, targetUrl, canonicalPathSegments, canonicalPathname, rawRestPathname };
}

function assertNoMethodOverrideSmuggling(headers: Headers, url: URL): void {
  for (const headerName of METHOD_OVERRIDE_HEADERS) {
    if (headers.has(headerName)) {
      throw new DocumensoProxyValidationError(
        `HTTP method override header "${headerName}" is forbidden by Documenso safety policy.`,
        403,
      );
    }
  }
  for (const key of url.searchParams.keys()) {
    if (METHOD_OVERRIDE_QUERY_KEYS.has(key.trim().toLowerCase())) {
      throw new DocumensoProxyValidationError(
        `HTTP method override query parameter "${key}" is forbidden by Documenso safety policy.`,
        403,
      );
    }
  }
}

/**
 * Enforces Documenso Companion's fail-closed legal & external-dispatch safety policy:
 * - Always permits read-only inspection (`GET /api/v1/me`, `/api/v1/documents`, `/api/v1/documents/:id`,
 *   `/api/v1/documents/:id/download`, `/api/v1/templates`, `/api/v1/templates/:id`, `/api/v2/document/*`, `/api/v2/envelope/*`).
 * - Permits safe DRAFT preparation (`POST /api/v1/documents`, `POST /api/v1/documents/:id/recipients`,
 *   `PATCH /api/v1/documents/:id/recipients/:rid`, `POST /api/v1/templates/:tid/create-document`) when explicitly user-confirmed.
 * - **FAIL-CLOSED IRREVERSIBLE GUARD**: Unconditionally blocks `POST /api/v1/documents/:id/send`,
 *   `POST /api/v1/documents/:id/resend`, `DELETE /api/v1/documents/:id`, and any v2 `distribute`/`sign`/`delete`
 *   endpoint with HTTP 403 unless BOTH `externalDispatchUnlocked === true` AND explicit headers
 *   (`x-documenso-user-confirmed: true` + `x-documenso-confirm-action: send|resend|delete`) are present!
 */
export function enforceDocumensoSafetyPolicy(
  method: string,
  rawOrCanonicalPathname: string,
  headers: Headers,
  options: {
    readonly configuredBasePathname?: string;
    readonly externalDispatchUnlocked: boolean;
  },
): void {
  const normalizedMethod = method.toUpperCase();
  const segments = parseCanonicalPathSegments(rawOrCanonicalPathname);
  const baseSegments = parseCanonicalPathSegments(options.configuredBasePathname ?? '/');

  const matchesBase =
    segments.length >= baseSegments.length && baseSegments.every((seg, i) => segments[i] === seg);
  if (!matchesBase) {
    throw new DocumensoProxyValidationError('Request path is outside the configured Documenso server base path.', 403);
  }

  const rel = segments.slice(baseSegments.length);
  const [s0, s1, s2, s3, s4] = rel;
  const relLower = rel.map((s) => s.toLowerCase());

  if (s0 !== 'api' || (s1 !== 'v1' && s1 !== 'v2')) {
    throw new DocumensoProxyValidationError(
      `Only Documenso /api/v1/* and /api/v2/* routes are permitted; blocked "${buildCanonicalPathname(rel)}".`,
      403,
    );
  }

  // Always block local/remote automated signing endpoints through companion proxy
  if (relLower.some((seg) => seg === 'sign' || seg === 'sign-field' || seg === 'complete')) {
    throw new DocumensoProxyValidationError(
      'Cryptographic document signing must be completed interactively on the Documenso signing page, not via companion proxy.',
      403,
    );
  }

  if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') {
    if (s1 === 'v1') {
      const isMe = rel.length === 3 && s2 === 'me';
      const isDocumentsList = rel.length === 3 && s2 === 'documents';
      const isDocumentGet = rel.length === 4 && s2 === 'documents' && Boolean(s3);
      const isDocumentDownload = rel.length === 5 && s2 === 'documents' && Boolean(s3) && s4 === 'download';
      const isTemplatesList = rel.length === 3 && s2 === 'templates';
      const isTemplateGet = rel.length === 4 && s2 === 'templates' && Boolean(s3);

      if (isMe || isDocumentsList || isDocumentGet || isDocumentDownload || isTemplatesList || isTemplateGet) {
        return;
      }
    }
    if (s1 === 'v2' && (s2 === 'document' || s2 === 'envelope' || s2 === 'template')) {
      return;
    }
    throw new DocumensoProxyValidationError(
      `Documenso GET "${buildCanonicalPathname(rel)}" is not permitted by companion security policy.`,
      403,
    );
  }

  // Classify irreversible external dispatch & deletion actions
  const isV1Send =
    normalizedMethod === 'POST' && rel.length === 5 && s1 === 'v1' && s2 === 'documents' && Boolean(s3) && s4 === 'send';
  const isV1Resend =
    normalizedMethod === 'POST' && rel.length === 5 && s1 === 'v1' && s2 === 'documents' && Boolean(s3) && s4 === 'resend';
  const isV1DeleteDoc =
    normalizedMethod === 'DELETE' && rel.length === 4 && s1 === 'v1' && s2 === 'documents' && Boolean(s3);
  const isV2Distribute =
    s1 === 'v2' && relLower.some((seg) => seg === 'distribute' || seg === 'send' || seg === 'resend');
  const isV2Delete = s1 === 'v2' && (normalizedMethod === 'DELETE' || relLower.some((seg) => seg === 'delete'));

  if (isV1Send || isV1Resend || isV1DeleteDoc || isV2Distribute || isV2Delete) {
    if (!options.externalDispatchUnlocked) {
      throw new DocumensoProxyValidationError(
        'Blocked by fail-closed Documenso safety guard: irreversible external sending and deletion are locked in Read-Only & Draft Mode.',
        403,
      );
    }

    const expectedAction = isV1Send || isV2Distribute ? 'send' : isV1Resend ? 'resend' : 'delete';
    if (
      headers.get(DOCUMENSO_USER_CONFIRMED_HEADER) !== 'true' ||
      headers.get(DOCUMENSO_CONFIRM_ACTION_HEADER) !== expectedAction
    ) {
      throw new DocumensoProxyValidationError(
        `Irreversible Documenso "${expectedAction}" action requires explicit user confirmation headers.`,
        403,
      );
    }

    // Only allow v1 send, resend, delete document when explicitly unlocked + double-confirmed
    if (isV1Send || isV1Resend || isV1DeleteDoc) {
      return;
    }
    throw new DocumensoProxyValidationError(
      `Documenso ${normalizedMethod} "${buildCanonicalPathname(rel)}" is blocked by safety policy.`,
      403,
    );
  }

  // Safe Draft Preparation endpoints (still require explicit user confirmation header)
  const isCreateDraftDocV1 = normalizedMethod === 'POST' && rel.length === 3 && s1 === 'v1' && s2 === 'documents';
  const isCreateDraftDocV2 =
    normalizedMethod === 'POST' && rel.length === 4 && s1 === 'v2' && s2 === 'document' && s3 === 'create';
  const isAddDraftRecipient =
    normalizedMethod === 'POST' && rel.length === 5 && s1 === 'v1' && s2 === 'documents' && Boolean(s3) && s4 === 'recipients';
  const isUpdateDraftRecipient =
    normalizedMethod === 'PATCH' && rel.length === 6 && s1 === 'v1' && s2 === 'documents' && Boolean(s3) && s4 === 'recipients';
  const isCreateDraftFromTemplate =
    normalizedMethod === 'POST' &&
    rel.length === 5 &&
    s1 === 'v1' &&
    s2 === 'templates' &&
    Boolean(s3) &&
    (s4 === 'create-document' || s4 === 'generate-document');

  if (
    isCreateDraftDocV1 ||
    isCreateDraftDocV2 ||
    isAddDraftRecipient ||
    isUpdateDraftRecipient ||
    isCreateDraftFromTemplate
  ) {
    if (headers.get(DOCUMENSO_USER_CONFIRMED_HEADER) !== 'true') {
      throw new DocumensoProxyValidationError('Draft preparation mutation requires explicit user confirmation.', 403);
    }
    return;
  }

  throw new DocumensoProxyValidationError(
    `Documenso ${normalizedMethod} "${buildCanonicalPathname(rel)}" is forbidden by companion safety policy.`,
    403,
  );
}

function stripCrossOriginQueryCredentials(
  sourceUrl: URL,
  targetUrl: URL,
  activeSecrets: readonly string[],
): void {
  const keysToDelete = new Set<string>();
  for (const [key, value] of targetUrl.searchParams.entries()) {
    const lower = key.toLowerCase();
    const isKnown = CREDENTIAL_QUERY_KEYS.has(lower);
    const leaksSecret = activeSecrets.some((secret) => secret.length > 0 && value.includes(secret));
    const echoed = CREDENTIAL_QUERY_KEYS.has(lower) && sourceUrl.searchParams.getAll(key).includes(value);
    if (isKnown || leaksSecret || echoed) {
      keysToDelete.add(key);
    }
  }
  for (const key of keysToDelete) targetUrl.searchParams.delete(key);
}

export async function handleDocumensoProxyRequest(
  request: Request,
  options: DocumensoProxyHandlerOptions,
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const secFetchSite = request.headers.get('sec-fetch-site');
  const requestOrigin = request.headers.get('origin');
  if (secFetchSite === 'cross-site' || (requestOrigin !== null && requestOrigin !== options.rendererOrigin)) {
    return Response.json({ error: 'Cross-origin access to Documenso proxy is forbidden.' }, { status: 403 });
  }

  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 204 });
  if (!ALLOWED_METHODS.has(method)) {
    return Response.json({ error: `Unsupported HTTP method: ${method}` }, { status: 405 });
  }

  const requestUrl = new URL(request.url);
  try {
    assertNoMethodOverrideSmuggling(request.headers, requestUrl);
  } catch (error) {
    const status = error instanceof DocumensoProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Forbidden request.' }, { status });
  }

  let parsedTarget: ParsedDocumensoProxyTarget;
  try {
    parsedTarget = parseDocumensoProxyRequestUrl(requestUrl, options.activeServerUrl);
  } catch (error) {
    const status = error instanceof DocumensoProxyValidationError ? error.statusCode : 400;
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid proxy URL.' }, { status });
  }

  if (!options.allowlist.isAllowed(parsedTarget.targetOrigin)) {
    return Response.json({ error: 'Target Documenso host origin is not authorized.' }, { status: 403 });
  }

  let configuredBasePathname = '/';
  if (options.activeServerUrl !== undefined) {
    if (!options.activeServerUrl) {
      return Response.json({ error: 'No Documenso server is currently connected.' }, { status: 403 });
    }
    const parsedActive = new URL(normalizeDocumensoServerUrl(options.activeServerUrl));
    if (parsedActive.origin !== parsedTarget.targetOrigin) {
      return Response.json({ error: 'Target origin does not match active Documenso server.' }, { status: 403 });
    }
    configuredBasePathname = parsedActive.pathname;
  } else if (options.getActiveServerBasePath) {
    const bp = options.getActiveServerBasePath(parsedTarget.targetOrigin);
    if (bp === null) {
      return Response.json({ error: 'Target origin does not match active Documenso server.' }, { status: 403 });
    }
    configuredBasePathname = bp;
  }

  const mainProcessAuthHeaders = options.getActiveAuthHeaders?.(parsedTarget.targetOrigin) ?? null;
  if (!mainProcessAuthHeaders) {
    return Response.json(
      { error: 'No active Documenso API token available for this origin. Connect first.' },
      { status: 401 },
    );
  }

  const externalDispatchUnlocked = options.isExternalDispatchUnlocked?.() === true;
  try {
    enforceDocumensoSafetyPolicy(method, parsedTarget.rawRestPathname, request.headers, {
      configuredBasePathname,
      externalDispatchUnlocked,
    });
  } catch (error) {
    const status = error instanceof DocumensoProxyValidationError ? error.statusCode : 403;
    return Response.json({ error: error instanceof Error ? error.message : 'Blocked by safety policy.' }, { status });
  }

  const forwardedHeaders = new Headers();
  for (const headerName of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(headerName);
    if (value && !hasControlChars(value)) forwardedHeaders.set(headerName, value);
  }
  forwardedHeaders.set('accept-encoding', 'identity');

  const activeSecrets: string[] = [];
  for (const [key, value] of Object.entries(mainProcessAuthHeaders)) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed && !hasControlChars(trimmed)) {
      forwardedHeaders.set(key, trimmed);
      activeSecrets.push(trimmed.replace(/^Bearer\s+/iu, ''));
    }
  }

  const hasBody = method !== 'GET' && method !== 'HEAD';
  const bufferedBody = hasBody && request.body ? await request.arrayBuffer() : undefined;

  const signals: AbortSignal[] = [request.signal];
  if (options.signal) signals.push(options.signal);
  if (options.timeoutMs && options.timeoutMs > 0) signals.push(AbortSignal.timeout(options.timeoutMs));
  const combinedSignal = signals.length === 1 ? signals[0] : AbortSignal.any(signals);

  let currentUrl = parsedTarget.targetUrl;
  let currentMethod = method;
  let currentBody = bufferedBody;
  let upstream: Response | undefined;

  try {
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
      upstream = await fetchImpl(currentUrl, {
        headers: forwardedHeaders,
        method: currentMethod,
        ...(currentBody !== undefined && currentMethod !== 'GET' && currentMethod !== 'HEAD'
          ? { body: currentBody }
          : {}),
        redirect: 'manual',
        signal: combinedSignal,
      });

      if (!REDIRECT_STATUSES.has(upstream.status)) break;

      const locationHeader = upstream.headers.get('location');
      void upstream.body?.cancel().catch(() => undefined);
      if (!locationHeader || hop === MAX_REDIRECT_HOPS) {
        return Response.json({ error: 'Upstream server returned an invalid or excessive redirect.' }, { status: 502 });
      }

      let nextUrl: URL;
      let rawNextPathname: string;
      try {
        nextUrl = new URL(locationHeader, currentUrl);
        validateDocumensoServerOrigin(nextUrl.origin);
        rawNextPathname = nextUrl.pathname;
        nextUrl.pathname = buildCanonicalPathname(parseCanonicalPathSegments(rawNextPathname));
      } catch (error) {
        const status = error instanceof DocumensoProxyValidationError ? error.statusCode : 403;
        return Response.json({ error: 'Upstream redirect target blocked by security policy.' }, { status });
      }

      if (!options.allowlist.isAllowed(nextUrl.origin)) {
        return Response.json({ error: 'Upstream redirect to an unconfigured origin is forbidden.' }, { status: 403 });
      }

      if (
        upstream.status === 303 ||
        ((upstream.status === 301 || upstream.status === 302) && currentMethod === 'POST')
      ) {
        currentMethod = 'GET';
        currentBody = undefined;
        forwardedHeaders.delete('content-type');
      }

      if (nextUrl.origin !== currentUrl.origin) {
        if (currentBody !== undefined || (currentMethod !== 'GET' && currentMethod !== 'HEAD')) {
          return Response.json({ error: 'Cross-origin redirect with body is forbidden.' }, { status: 403 });
        }
        for (const headerName of CREDENTIAL_REQUEST_HEADERS) forwardedHeaders.delete(headerName);
        stripCrossOriginQueryCredentials(currentUrl, nextUrl, activeSecrets);
      }

      try {
        assertNoMethodOverrideSmuggling(new Headers(), nextUrl);
        enforceDocumensoSafetyPolicy(currentMethod, rawNextPathname, request.headers, {
          configuredBasePathname: nextUrl.origin === parsedTarget.targetOrigin ? configuredBasePathname : '/',
          externalDispatchUnlocked,
        });
      } catch (error) {
        const status = error instanceof DocumensoProxyValidationError ? error.statusCode : 403;
        return Response.json(
          { error: error instanceof Error ? error.message : 'Redirect target blocked by policy.' },
          { status },
        );
      }
      currentUrl = nextUrl;
    }
  } catch (error) {
    if (combinedSignal?.aborted) return new Response(null, { status: 499 });
    return Response.json(
      { error: error instanceof Error ? `Unable to reach Documenso host: ${error.message}` : 'Host unreachable.' },
      { status: 502 },
    );
  }

  if (!upstream) {
    return Response.json({ error: 'No response from Documenso host.' }, { status: 502 });
  }

  const hadContentEncoding = upstream.headers.has('content-encoding');
  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIPPED_RESPONSE_HEADERS.has(lower) || lower.startsWith('access-control-')) return;
    if (hadContentEncoding && (lower === 'content-encoding' || lower === 'content-length')) return;
    responseHeaders.set(key, value);
  });
  responseHeaders.set('x-content-type-options', 'nosniff');
  responseHeaders.set('content-security-policy', "sandbox; default-src 'none'");

  const statusWithoutBody = upstream.status === 204 || upstream.status === 205 || upstream.status === 304;
  return new Response(statusWithoutBody ? null : upstream.body, {
    headers: responseHeaders,
    status: upstream.status,
  });
}

/**
 * Safely downloads a server PDF for a Documenso document via `/api/v2/document/:id/download`
 * (works on both default self-hosted PostgreSQL database storage and S3 storage).
 * If Documenso returns `{ downloadUrl }` pointing to external object storage (S3/R2), fetches the PDF
 * WITHOUT sending Documenso `Authorization` or `Cookie` headers, validates host security, and enforces size limits.
 */
export async function downloadSignedDocumensoPdf(input: {
  readonly documentId: number;
  readonly downloadOriginal?: boolean;
  readonly store: DocumensoConnectionStore;
  readonly allowlist: DocumensoOriginAllowlist;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
}): Promise<{ readonly ok: true; readonly base64Pdf: string; readonly byteLength: number } | { readonly ok: false; readonly error: string }> {
  const profile = input.store.get();
  if (!profile) return { ok: false, error: 'No Documenso server is connected.' };
  if (!Number.isSafeInteger(input.documentId) || input.documentId < 1) {
    return { ok: false, error: 'Invalid document ID.' };
  }

  const fetchImpl = input.fetchImpl ?? globalThis.fetch;
  const rendererOrigin = 'https://documenso.invalid';
  const proxyBase = encodeDocumensoProxyBaseUrl(profile.serverUrl, rendererOrigin);
  const query = input.downloadOriginal ? '?version=original' : '';

  const apiRes = await handleDocumensoProxyRequest(
    new Request(`${proxyBase}/api/v2/document/${input.documentId}/download${query}`, {
      method: 'GET',
      headers: { accept: 'application/pdf, application/json', origin: rendererOrigin },
    }),
    {
      allowlist: input.allowlist,
      activeServerUrl: profile.serverUrl,
      getActiveAuthHeaders: (origin) => input.store.getAuthHeadersForOrigin(origin),
      getActiveServerBasePath: (origin) => input.store.getBasePathnameForOrigin(origin),
      isExternalDispatchUnlocked: () => false,
      fetchImpl,
      rendererOrigin,
      timeoutMs: input.timeoutMs ?? 15_000,
    },
  );

  if (!apiRes.ok) {
    const errBody = (await apiRes.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
    return {
      ok: false,
      error:
        typeof errBody?.error === 'string'
          ? errBody.error
          : typeof errBody?.message === 'string'
            ? errBody.message
            : `Documenso download failed (HTTP ${apiRes.status}).`,
    };
  }

  const contentType = (apiRes.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('application/pdf')) {
    const bytes = new Uint8Array(await apiRes.arrayBuffer());
    if (bytes.byteLength > MAX_PDF_BYTES) return { ok: false, error: 'Downloaded PDF exceeds 32 MiB limit.' };
    return { ok: true, base64Pdf: Buffer.from(bytes).toString('base64'), byteLength: bytes.byteLength };
  }

  const json = (await apiRes.json().catch(() => null)) as { downloadUrl?: unknown } | null;
  if (typeof json?.downloadUrl !== 'string' || !json.downloadUrl.trim()) {
    return { ok: false, error: 'Documenso did not return a PDF stream or downloadUrl.' };
  }

  let downloadUrl: URL;
  try {
    downloadUrl = new URL(json.downloadUrl);
    validateDocumensoServerOrigin(downloadUrl.origin);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Blocked downloadUrl target.' };
  }

  // Strictly NO Documenso Authorization / Cookie headers on presigned storage fetch!
  const fileRes = await fetchImpl(downloadUrl, {
    method: 'GET',
    headers: { accept: 'application/pdf, application/octet-stream' },
    redirect: 'manual',
    signal: AbortSignal.timeout(input.timeoutMs ?? 15_000),
  });

  if (!fileRes.ok) {
    return { ok: false, error: `Signed PDF download failed (HTTP ${fileRes.status}).` };
  }
  const bytes = new Uint8Array(await fileRes.arrayBuffer());
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_PDF_BYTES) {
    return { ok: false, error: 'Downloaded PDF is empty or exceeds 32 MiB limit.' };
  }
  return { ok: true, base64Pdf: Buffer.from(bytes).toString('base64'), byteLength: bytes.byteLength };
}

export async function testDocumensoConnection(input: {
  readonly serverUrl: string;
  readonly apiToken: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}): Promise<DocumensoConnectionTestResult> {
  let normalizedServerUrl: string;
  let apiToken: string;
  try {
    normalizedServerUrl = normalizeDocumensoServerUrl(input.serverUrl || DEFAULT_DOCUMENSO_URL);
    apiToken = validateDocumensoApiToken(input.apiToken);
  } catch (error) {
    return {
      ok: false,
      statusCode: error instanceof DocumensoProxyValidationError ? error.statusCode : 400,
      error: error instanceof Error ? error.message : 'Invalid Documenso connection settings.',
    };
  }

  const serverOrigin = new URL(normalizedServerUrl).origin;
  const rendererOrigin = 'https://documenso.invalid';
  const tempAllowlist = new DocumensoOriginAllowlist(null, [serverOrigin]);
  const proxyBase = encodeDocumensoProxyBaseUrl(normalizedServerUrl, rendererOrigin);
  const proxyOptions: DocumensoProxyHandlerOptions = {
    allowlist: tempAllowlist,
    activeServerUrl: normalizedServerUrl,
    getActiveAuthHeaders: (origin) =>
      origin === serverOrigin ? { authorization: `Bearer ${apiToken}` } : null,
    isExternalDispatchUnlocked: () => false,
    fetchImpl: input.fetchImpl,
    rendererOrigin,
    signal: input.signal,
    timeoutMs: input.timeoutMs ?? 8000,
  };

  const docsRes = await handleDocumensoProxyRequest(
    new Request(`${proxyBase}/api/v1/documents?page=1&perPage=1`, {
      method: 'GET',
      headers: { accept: 'application/json', origin: rendererOrigin },
    }),
    proxyOptions,
  );

  if (docsRes.status === 401 || docsRes.status === 403) {
    return {
      ok: false,
      statusCode: docsRes.status,
      error: `Documenso rejected the API token (HTTP ${docsRes.status}). Check Settings → API Tokens.`,
    };
  }
  if (!docsRes.ok) {
    const errPayload = (await docsRes.json().catch(() => null)) as { error?: unknown; message?: unknown } | null;
    return {
      ok: false,
      statusCode: docsRes.status,
      error:
        typeof errPayload?.error === 'string'
          ? errPayload.error
          : typeof errPayload?.message === 'string'
            ? errPayload.message
            : `Unable to reach Documenso /api/v1/documents (HTTP ${docsRes.status}).`,
    };
  }

  const docsJson = (await docsRes.json().catch(() => null)) as {
    documents?: unknown[];
    totalPages?: number;
  } | null;
  if (!docsJson || !Array.isArray(docsJson.documents)) {
    return {
      ok: false,
      statusCode: 502,
      error: 'Host responded to /api/v1/documents, but did not return Documenso documents JSON.',
    };
  }

  let accountName: string | null = null;
  const meRes = await handleDocumensoProxyRequest(
    new Request(`${proxyBase}/api/v1/me`, {
      method: 'GET',
      headers: { accept: 'application/json', origin: rendererOrigin },
    }),
    proxyOptions,
  );
  if (meRes.ok) {
    const meJson = (await meRes.json().catch(() => null)) as { name?: unknown } | null;
    if (typeof meJson?.name === 'string' && meJson.name.trim()) {
      accountName = meJson.name.trim();
    }
  }

  return {
    ok: true,
    statusCode: 200,
    serverUrl: normalizedServerUrl,
    serverOrigin,
    accountName,
    documentCount: docsJson.documents.length,
  };
}
