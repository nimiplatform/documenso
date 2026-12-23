import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { NimiAppSessionSnapshot, NimiShellElement } from '@nimiplatform/app-shell';
import { App } from '../../App';
import { streamLegalReview } from '../legal-assistant';
import {
  advanceAccountEpoch,
  createPassiveNimiLifecycleController,
  getAccountEpoch,
} from '../runtime';

function createFakeShell(initial: NimiAppSessionSnapshot): {
  shell: NimiShellElement;
  emit: (next: NimiAppSessionSnapshot) => void;
} {
  const target = new EventTarget();
  let current = initial;
  const shell = {
    get snapshot() {
      return current;
    },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  } as unknown as NimiShellElement;
  return {
    shell,
    emit: (next) => {
      current = next;
      target.dispatchEvent(new Event('nimi:state-change'));
    },
  };
}

function makeSnapshot(overrides: Partial<NimiAppSessionSnapshot> = {}): NimiAppSessionSnapshot {
  return {
    identity: { status: 'signed-in', viewKey: 'view-legal-a' },
    revoked: false,
    view: { viewKey: 'view-legal-a', scope: { signal: new AbortController().signal } as never },
    ...overrides,
  } as unknown as NimiAppSessionSnapshot;
}

describe('Documenso App Shell 0.28.0 lifecycle & honest disconnected startup', () => {
  it('preserves state on transient disconnect (view === null) and clears + advances epoch on revocation/account switch', () => {
    const { shell, emit } = createFakeShell(makeSnapshot());
    const onTransientDisconnect = vi.fn();
    const onAccountSessionCleared = vi.fn();
    const epochBefore = getAccountEpoch();

    const controller = createPassiveNimiLifecycleController({
      shell,
      onTransientDisconnect,
      onAccountSessionCleared,
    });

    emit(makeSnapshot({ view: null, revoked: false }));
    expect(onTransientDisconnect).toHaveBeenCalledTimes(1);
    expect(onAccountSessionCleared).not.toHaveBeenCalled();
    expect(controller.isRevocationLatched()).toBe(false);
    expect(getAccountEpoch()).toBe(epochBefore);

    emit(
      makeSnapshot({
        identity: { status: 'signed-in', viewKey: 'view-legal-b' } as never,
        view: { viewKey: 'view-legal-b', scope: { signal: new AbortController().signal } as never },
      }),
    );
    expect(onAccountSessionCleared).toHaveBeenCalledWith('account-switch');
    expect(getAccountEpoch()).toBe(epochBefore + 1);

    emit(makeSnapshot({ revoked: true, view: null }));
    expect(onAccountSessionCleared).toHaveBeenCalledWith('revoked');
    expect(controller.isRevocationLatched()).toBe(true);
    expect(getAccountEpoch()).toBe(epochBefore + 2);
    controller.dispose();
  });

  it('guards AI Document Review async write-backs with monotonic accountEpoch', async () => {
    const res = await streamLegalReview({
      prompt: 'Audit clauses',
      snapshot: null,
      requireRuntimeFn: async () => {
        advanceAccountEpoch();
        return {
          ok: true,
          scope: {
            signal: new AbortController().signal,
            client: { ai: { text: { streamTurn: vi.fn() } } },
          },
        } as never;
      },
    });
    expect(res.status).toBe('canceled');
  });

  it('boots into an honest disconnected state with zero fake mock NDAs or SHA-256 seals', async () => {
    window.documensoNimiHost = {
      getConnection: vi.fn().mockResolvedValue(null),
      getReconnectHint: vi.fn().mockResolvedValue(null),
      getSafetyState: vi.fn().mockResolvedValue({ externalDispatchUnlocked: false }),
      setExternalDispatchUnlocked: vi.fn(),
      testConnection: vi.fn(),
      saveConnection: vi.fn(),
      downloadSignedPdf: vi.fn(),
      disconnect: vi.fn(),
    };
    render(<App />);
    expect(await screen.findByText(/Connect to Documenso Server/i)).toBeInTheDocument();
    expect(screen.queryByText(/Certificate of Completion/i)).not.toBeInTheDocument();
  });
});
