import {
  Download,
  FileText,
  FolderKanban,
  Moon,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AiLegalDrawer, type AiLegalTab } from './components/AiLegalDrawer';
import { DocumensoSealIcon } from './components/DocumensoLogo';
import { DocumentsDashboard } from './components/DocumentsDashboard';
import { SigningStudio } from './components/SigningStudio';
import { TemplatesView } from './components/TemplatesView';
import {
  cloneTemplateToDocument,
  createBlankDocument,
  createId,
  duplicateDocument,
} from './documenso/engine';
import {
  exportWorkspaceJson,
  loadWorkspace,
  parseWorkspaceBackupJson,
  saveWorkspace,
} from './documenso/storage';
import type {
  ContractTemplate,
  DocumensoWorkspace,
  SigningDocument,
  ThemePreference,
} from './documenso/types';
import { attachDocumensoProvider } from './nimi/documents-provider';
import { startPassiveNimiLifecycleObserver } from './nimi/runtime';

type ActiveRoute =
  | { readonly view: 'documents' }
  | { readonly view: 'templates' }
  | { readonly view: 'studio'; readonly documentId: string };

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function App() {
  const [workspace, setWorkspace] = useState<DocumensoWorkspace>(() => loadWorkspace());
  const [route, setRoute] = useState<ActiveRoute>({ view: 'documents' });
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiInitialTab, setAiInitialTab] = useState<AiLegalTab>('draft');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 3200);
  }, []);

  // Persist workspace locally whenever documents, templates, or theme change
  useEffect(() => {
    saveWorkspace(workspace);
  }, [workspace]);

  // Apply surface_tone: auto / light / dark
  useEffect(() => {
    const apply = () => {
      document.documentElement.setAttribute('data-theme', resolveTheme(workspace.theme));
    };
    apply();
    if (
      workspace.theme === 'auto' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => apply();
      media.addEventListener?.('change', onChange);
      return () => media.removeEventListener?.('change', onChange);
    }
    return undefined;
  }, [workspace.theme]);

  // Passive Nimi v2 lifecycle & integration provider attachment
  // NEVER clears local contracts/signatures on transient disconnect!
  useEffect(() => {
    const stopLifecycle = startPassiveNimiLifecycleObserver();
    const stopProvider = attachDocumensoProvider({
      readWorkspace: () => workspaceRef.current,
    });
    return () => {
      stopProvider();
      stopLifecycle();
    };
  }, []);

  const activeDocument =
    route.view === 'studio'
      ? (workspace.documents.find((d) => d.id === route.documentId) ?? null)
      : null;

  const updateDocument = useCallback((updated: SigningDocument) => {
    setWorkspace((prev) => ({
      ...prev,
      documents: prev.documents.map((d) => (d.id === updated.id ? updated : d)),
      updatedAt: updated.updatedAt,
    }));
  }, []);

  const handleCreateBlankDocument = useCallback(() => {
    const fresh = createBlankDocument();
    setWorkspace((prev) => ({
      ...prev,
      documents: [fresh, ...prev.documents],
      updatedAt: fresh.updatedAt,
    }));
    setRoute({ view: 'studio', documentId: fresh.id });
  }, []);

  const handleDuplicateDocument = useCallback((documentId: string) => {
    const source = workspaceRef.current.documents.find((d) => d.id === documentId);
    if (!source) return;
    const copy = duplicateDocument(source);
    setWorkspace((prev) => ({
      ...prev,
      documents: [copy, ...prev.documents],
      updatedAt: copy.updatedAt,
    }));
    showToast(`Duplicated "${source.title}".`);
  }, [showToast]);

  const handleDeleteDocument = useCallback(
    (documentId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        documents: prev.documents.filter((d) => d.id !== documentId),
        updatedAt: new Date().toISOString(),
      }));
      setRoute((prev) =>
        prev.view === 'studio' && prev.documentId === documentId
          ? { view: 'documents' }
          : prev,
      );
      showToast('Document removed from local workspace.');
    },
    [showToast],
  );

  const handleUseTemplate = useCallback(
    (templateId: string) => {
      const tpl = workspaceRef.current.templates.find((t) => t.id === templateId);
      if (!tpl) return;
      const draft = cloneTemplateToDocument(tpl);
      setWorkspace((prev) => ({
        ...prev,
        documents: [draft, ...prev.documents],
        updatedAt: draft.updatedAt,
      }));
      setRoute({ view: 'studio', documentId: draft.id });
      showToast(`Created draft from "${tpl.name}".`);
    },
    [showToast],
  );

  const handleSaveTemplate = useCallback(
    (template: ContractTemplate) => {
      setWorkspace((prev) => {
        const exists = prev.templates.some((t) => t.id === template.id);
        return {
          ...prev,
          templates: exists
            ? prev.templates.map((t) => (t.id === template.id ? template : t))
            : [template, ...prev.templates],
          updatedAt: new Date().toISOString(),
        };
      });
      showToast(`Saved template "${template.name}".`);
    },
    [showToast],
  );

  const handleDuplicateTemplate = useCallback(
    (templateId: string) => {
      const tpl = workspaceRef.current.templates.find((t) => t.id === templateId);
      if (!tpl) return;
      const now = new Date().toISOString();
      const copy: ContractTemplate = {
        ...tpl,
        id: createId('tpl'),
        name: `${tpl.name} (Copy)`,
        builtIn: false,
        clauses: tpl.clauses.map((c) => ({ ...c, id: createId('cls') })),
        createdAt: now,
        updatedAt: now,
      };
      setWorkspace((prev) => ({
        ...prev,
        templates: [copy, ...prev.templates],
        updatedAt: now,
      }));
      showToast(`Duplicated template "${tpl.name}".`);
    },
    [showToast],
  );

  const handleDeleteTemplate = useCallback(
    (templateId: string) => {
      setWorkspace((prev) => ({
        ...prev,
        templates: prev.templates.filter((t) => t.id !== templateId),
        updatedAt: new Date().toISOString(),
      }));
      showToast('Template deleted.');
    },
    [showToast],
  );

  const handleCreateAiDraftDocument = useCallback(
    (doc: SigningDocument) => {
      setWorkspace((prev) => ({
        ...prev,
        documents: [doc, ...prev.documents],
        updatedAt: doc.updatedAt,
      }));
      setRoute({ view: 'studio', documentId: doc.id });
      showToast(`Created AI draft "${doc.title}" in Signing Studio.`);
    },
    [showToast],
  );

  const handleExportBackup = () => {
    const json = exportWorkspaceJson(workspace);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `documenso-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('Exported workspace JSON backup.');
  };

  const handleImportBackupFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parseWorkspaceBackupJson(text);
    if (!parsed.ok) {
      showToast(parsed.error);
      return;
    }
    setWorkspace(parsed.workspace);
    setRoute({ view: 'documents' });
    showToast(
      `Restored ${parsed.workspace.documents.length} documents and ${parsed.workspace.templates.length} templates.`,
    );
  };

  const toggleTheme = () => {
    const resolved = resolveTheme(workspace.theme);
    const nextTheme: ThemePreference = resolved === 'dark' ? 'light' : 'dark';
    setWorkspace((prev) => ({ ...prev, theme: nextTheme }));
  };

  const resolvedTheme = resolveTheme(workspace.theme);

  return (
    <div className="min-h-screen bg-[var(--dm-bg)] text-[var(--dm-text)]">
      {/* Clean Documenso Top Navigation Bar (ZERO permanent Nimi status bars or login cards) */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--dm-border)] bg-[var(--dm-surface)]/95 px-4 backdrop-blur-xs sm:px-6">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setRoute({ view: 'documents' })}
            className="flex items-center gap-2 text-left"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#064E3B] text-[#A2E771] shadow-2xs">
              <DocumensoSealIcon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-base font-extrabold tracking-tight text-[var(--dm-text)]">
              documenso
            </span>
          </button>

          <nav aria-label="Primary navigation" className="flex items-center gap-1">
            <button
              type="button"
              data-testid="documenso-nav-documents"
              onClick={() => setRoute({ view: 'documents' })}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                route.view === 'documents' || route.view === 'studio'
                  ? 'bg-[var(--dm-emerald-soft)] text-[var(--dm-emerald)]'
                  : 'text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Documents</span>
              <span
                data-testid="documenso-doc-count"
                className="rounded-full bg-[var(--dm-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--dm-text-secondary)]"
              >
                {workspace.documents.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="documenso-nav-templates"
              onClick={() => setRoute({ view: 'templates' })}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                route.view === 'templates'
                  ? 'bg-[var(--dm-emerald-soft)] text-[var(--dm-emerald)]'
                  : 'text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]'
              }`}
            >
              <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Templates</span>
              <span className="rounded-full bg-[var(--dm-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--dm-text-secondary)]">
                {workspace.templates.length}
              </span>
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="documenso-open-ai-btn"
            onClick={() => {
              setAiInitialTab(route.view === 'studio' ? 'review' : 'draft');
              setAiDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/35 bg-[var(--dm-emerald-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--dm-emerald)] hover:opacity-90"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">AI Legal Assistant</span>
            <span className="sm:hidden">AI</span>
          </button>

          <button
            type="button"
            onClick={handleExportBackup}
            title="Export workspace JSON backup"
            aria-label="Export workspace JSON backup"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Restore workspace from JSON backup"
            aria-label="Restore workspace from JSON backup"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportBackupFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={toggleTheme}
            title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content View */}
      {route.view === 'documents' && (
        <DocumentsDashboard
          documents={workspace.documents}
          onOpenDocument={(documentId) => setRoute({ view: 'studio', documentId })}
          onCreateBlankDocument={handleCreateBlankDocument}
          onDuplicateDocument={handleDuplicateDocument}
          onDeleteDocument={handleDeleteDocument}
          onOpenTemplates={() => setRoute({ view: 'templates' })}
          onOpenAiDrafter={() => {
            setAiInitialTab('draft');
            setAiDrawerOpen(true);
          }}
        />
      )}

      {route.view === 'templates' && (
        <TemplatesView
          templates={workspace.templates}
          onUseTemplate={handleUseTemplate}
          onSaveTemplate={handleSaveTemplate}
          onDuplicateTemplate={handleDuplicateTemplate}
          onDeleteTemplate={handleDeleteTemplate}
        />
      )}

      {route.view === 'studio' && activeDocument && (
        <SigningStudio
          document={activeDocument}
          onUpdateDocument={updateDocument}
          onBackToDashboard={() => setRoute({ view: 'documents' })}
          onOpenAiRiskReview={() => {
            setAiInitialTab('review');
            setAiDrawerOpen(true);
          }}
        />
      )}

      {/* On-Demand AI Contract Drafter & Risk Reviewer Drawer */}
      <AiLegalDrawer
        open={aiDrawerOpen}
        initialTab={aiInitialTab}
        activeDocumentId={activeDocument?.id ?? null}
        documents={workspace.documents}
        onClose={() => setAiDrawerOpen(false)}
        onCreateDraftDocument={handleCreateAiDraftDocument}
      />

      {/* Non-intrusive local action toast */}
      {toastMessage && (
        <div
          role="status"
          className="no-print fixed right-5 bottom-5 z-50 rounded-xl border border-emerald-600/35 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
