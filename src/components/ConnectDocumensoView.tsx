import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Link2, ShieldCheck } from 'lucide-react';
import type {
  DocumensoConnectionInfo,
  DocumensoConnectionTestResult,
  DocumensoReconnectHint,
} from '../documenso/types';
import { DocumensoSealIcon } from './DocumensoLogo';

interface ConnectDocumensoViewProps {
  readonly reconnectHint: DocumensoReconnectHint | null;
  readonly onConnected: (connection: DocumensoConnectionInfo) => void;
}

export function ConnectDocumensoView({ reconnectHint, onConnected }: ConnectDocumensoViewProps) {
  const [serverUrl, setServerUrl] = useState(reconnectHint?.serverUrl ?? 'https://app.documenso.com');
  const [apiToken, setApiToken] = useState('');
  const [label, setLabel] = useState(reconnectHint?.label ?? '');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testResult, setTestResult] = useState<DocumensoConnectionTestResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const host = window.documensoNimiHost;

  const handleTest = async () => {
    if (!host) {
      setError('Native Electron host bridge is unavailable.');
      return;
    }
    setError(null);
    setTestResult(null);
    setTesting(true);
    try {
      const res = await host.testConnection({ serverUrl: serverUrl.trim(), apiToken: apiToken.trim() });
      setTestResult(res);
      if (!res.ok) setError(res.error ?? 'Connection test failed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleConnect = async (event: FormEvent) => {
    event.preventDefault();
    if (!host) {
      setError('Native Electron host bridge is unavailable.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const verified = await host.testConnection({
        serverUrl: serverUrl.trim(),
        apiToken: apiToken.trim(),
      });
      setTestResult(verified);
      if (!verified.ok) {
        setError(verified.error ?? 'Unable to verify Documenso API token.');
        return;
      }
      const saved = await host.saveConnection({
        serverUrl: verified.serverUrl ?? serverUrl.trim(),
        apiToken: apiToken.trim(),
        label: label.trim() || verified.accountName || undefined,
      });
      setApiToken('');
      onConnected(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save connection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full flex items-center justify-center p-6">
      <div className="w-full max-w-xl rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-6 space-y-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-[var(--dm-emerald)] text-white flex items-center justify-center shrink-0">
            <DocumensoSealIcon className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold">Connect to Documenso Server</h1>
            <p className="text-sm text-[var(--dm-muted)]">
              Honest native REST API companion — zero local mock contracts or fake SHA-256 seals.
            </p>
          </div>
        </div>

        {reconnectHint && (
          <div className="rounded-lg border border-amber-300 bg-[var(--dm-amber-soft)] px-3.5 py-2.5 text-sm text-[var(--dm-amber)] flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Re-enter your Documenso API token for <strong>{reconnectHint.serverUrl}</strong> (
              {reconnectHint.reason}).
            </span>
          </div>
        )}

        <form onSubmit={handleConnect} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="dm-server-url" className="text-sm font-medium flex items-center gap-1.5">
              <Link2 className="h-4 w-4 text-[var(--dm-muted)]" />
              Documenso Server URL
            </label>
            <input
              id="dm-server-url"
              type="url"
              required
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://app.documenso.com or https://sign.example.com"
              className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3 py-2 text-sm"
            />
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setServerUrl('https://app.documenso.com')}
                className="text-xs px-2.5 py-1 rounded border border-[var(--dm-border)] hover:bg-[var(--dm-surface-subtle)]"
              >
                Documenso Cloud
              </button>
              <button
                type="button"
                onClick={() => setServerUrl('http://127.0.0.1:3000')}
                className="text-xs px-2.5 py-1 rounded border border-[var(--dm-border)] hover:bg-[var(--dm-surface-subtle)]"
              >
                Local Self-Hosted (:3000)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dm-api-token" className="text-sm font-medium flex items-center gap-1.5">
              <KeyRound className="h-4 w-4 text-[var(--dm-muted)]" />
              API Token (<code>api_...</code>)
            </label>
            <input
              id="dm-api-token"
              type="password"
              required
              autoComplete="off"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
              placeholder="Paste your Documenso API token"
              className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3 py-2 text-sm"
            />
            <p className="text-xs text-[var(--dm-muted)]">
              Create a token in Documenso under Settings → API Tokens. Stored encrypted via Electron{' '}
              <code>safeStorage</code> and never exposed to renderer storage.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="dm-label" className="text-sm font-medium">
              Workspace Label (optional)
            </label>
            <input
              id="dm-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Company Documenso"
              className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3 py-2 text-sm"
            />
          </div>

          {testResult?.ok && (
            <div className="rounded-lg border border-emerald-300 bg-[var(--dm-emerald-soft)] px-3.5 py-2.5 text-sm text-[var(--dm-emerald)] flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Connected to <code>{testResult.serverOrigin}</code>
                {testResult.accountName ? ` as ${testResult.accountName}` : ''}.
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-300 bg-[var(--dm-red-soft)] px-3.5 py-2.5 text-sm text-[var(--dm-red)]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || saving || !serverUrl.trim() || !apiToken.trim()}
              className="px-4 py-2 rounded-lg border border-[var(--dm-border-strong)] text-sm font-medium hover:bg-[var(--dm-surface-subtle)] disabled:opacity-50"
            >
              {testing ? 'Verifying...' : 'Test Connection'}
            </button>
            <button
              type="submit"
              disabled={saving || testing || !serverUrl.trim() || !apiToken.trim()}
              className="px-4 py-2 rounded-lg bg-[var(--dm-emerald)] text-white text-sm font-medium hover:bg-[var(--dm-emerald-hover)] disabled:opacity-50"
            >
              {saving ? 'Connecting...' : 'Verify & Connect'}
            </button>
          </div>
        </form>

        <div className="pt-3 border-t border-[var(--dm-border)] text-xs text-[var(--dm-muted)] flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-[var(--dm-emerald)]" />
          <span>
            Boots in fail-closed <strong>Read-Only & Draft Mode</strong>: external document sending and
            permanent deletion remain locked by the main-process proxy unless explicitly unlocked and confirmed.
          </span>
        </div>
      </div>
    </div>
  );
}
