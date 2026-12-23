import { useCallback, useEffect, useRef, useState } from 'react';
import { AiLegalDrawer } from './components/AiLegalDrawer';
import { ConnectDocumensoView } from './components/ConnectDocumensoView';
import { DocumensoDashboard } from './components/DocumensoDashboard';
import { fetchDocumensoDocumentDetail, fetchDocumensoLiveSnapshot } from './documenso/api';
import type {
  DocumensoConnectionInfo,
  DocumensoDocumentDetail,
  DocumensoLiveSnapshot,
  DocumensoReconnectHint,
} from './documenso/types';
import { createPassiveNimiLifecycleController, getAccountEpoch } from './nimi/runtime';

export function App() {
  const [connection, setConnection] = useState<DocumensoConnectionInfo | null>(null);
  const [reconnectHint, setReconnectHint] = useState<DocumensoReconnectHint | null>(null);
  const [snapshot, setSnapshot] = useState<DocumensoLiveSnapshot | null>(null);
  const [selectedDocument, setSelectedDocument] = useState<DocumensoDocumentDetail | null>(null);
  const [externalDispatchUnlocked, setExternalDispatchUnlocked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(true);
  const fetchAbortRef = useRef<AbortController | null>(null);

  const loadSnapshot = useCallback(async (conn: DocumensoConnectionInfo) => {
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const startEpoch = getAccountEpoch();
    setLoading(true);
    setError(null);
    try {
      const next = await fetchDocumensoLiveSnapshot(conn.proxyBaseUrl, { signal: controller.signal });
      if (controller.signal.aborted || startEpoch !== getAccountEpoch()) return;
      setSnapshot(next);
    } catch (err) {
      if (controller.signal.aborted || startEpoch !== getAccountEpoch()) return;
      setError(err instanceof Error ? err.message : 'Failed to load Documenso workspace.');
    } finally {
      if (!controller.signal.aborted && startEpoch === getAccountEpoch()) {
        setLoading(false);
      }
    }
  }, []);

  const handleSelectDocument = useCallback(
    async (id: number) => {
      if (!connection) return;
      const startEpoch = getAccountEpoch();
      try {
        const detail = await fetchDocumensoDocumentDetail(connection.proxyBaseUrl, id);
        if (startEpoch !== getAccountEpoch()) return;
        setSelectedDocument(detail);
      } catch (err) {
        if (startEpoch !== getAccountEpoch()) return;
        setError(err instanceof Error ? err.message : 'Failed to inspect document details.');
      }
    },
    [connection],
  );

  useEffect(() => {
    const lifecycle = createPassiveNimiLifecycleController({
      onAbortInFlightWork: () => {
        fetchAbortRef.current?.abort();
      },
      onAccountSessionCleared: () => {
        fetchAbortRef.current?.abort();
        setSnapshot(null);
        setSelectedDocument(null);
        setConnection(null);
        setExternalDispatchUnlocked(false);
        setAiOpen(false);
        void window.documensoNimiHost?.disconnect().catch(() => undefined);
      },
    });
    return () => {
      lifecycle.dispose();
      fetchAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const host = window.documensoNimiHost;
        if (!host) return;
        const [conn, hint, safety] = await Promise.all([
          host.getConnection(),
          host.getReconnectHint(),
          host.getSafetyState(),
        ]);
        if (!active) return;
        setReconnectHint(hint);
        setExternalDispatchUnlocked(safety.externalDispatchUnlocked);
        if (conn) {
          setConnection(conn);
          await loadSnapshot(conn);
        }
      } finally {
        if (active) setBootstrapping(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadSnapshot]);

  const handleConnected = (conn: DocumensoConnectionInfo) => {
    setReconnectHint(null);
    setSelectedDocument(null);
    setExternalDispatchUnlocked(false);
    setConnection(conn);
    void loadSnapshot(conn);
  };

  const handleToggleSafetyMode = async (unlock: boolean) => {
    const host = window.documensoNimiHost;
    if (!host) return;
    const state = await host.setExternalDispatchUnlocked(unlock);
    setExternalDispatchUnlocked(state.externalDispatchUnlocked);
  };

  const handleDisconnect = async () => {
    fetchAbortRef.current?.abort();
    setSnapshot(null);
    setSelectedDocument(null);
    setConnection(null);
    setExternalDispatchUnlocked(false);
    setAiOpen(false);
    await window.documensoNimiHost?.disconnect();
  };

  if (bootstrapping) {
    return (
      <div className="min-h-full flex items-center justify-center text-sm text-[var(--dm-muted)]">
        Initializing Documenso Companion...
      </div>
    );
  }

  return (
    <>
      {!connection ? (
        <ConnectDocumensoView reconnectHint={reconnectHint} onConnected={handleConnected} />
      ) : (
        <DocumensoDashboard
          connection={connection}
          snapshot={snapshot}
          selectedDocument={selectedDocument}
          externalDispatchUnlocked={externalDispatchUnlocked}
          loading={loading}
          error={error}
          onSelectDocument={handleSelectDocument}
          onToggleSafetyMode={handleToggleSafetyMode}
          onRefresh={() => loadSnapshot(connection)}
          onDisconnect={handleDisconnect}
          onOpenAi={() => setAiOpen(true)}
        />
      )}

      <AiLegalDrawer
        open={aiOpen}
        onClose={() => setAiOpen(false)}
        snapshot={snapshot}
        selectedDocument={selectedDocument}
        serverOrigin={connection?.serverOrigin ?? null}
      />
    </>
  );
}

export default App;
