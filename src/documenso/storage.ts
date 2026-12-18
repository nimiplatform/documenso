import { createStarterWorkspace } from './starterData';
import type { DocumensoWorkspace } from './types';

export const DOCUMENSO_STORAGE_KEY = 'documenso.nimi.workspace.v1';

function isValidWorkspaceShape(candidate: unknown): candidate is DocumensoWorkspace {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  if (obj.version !== 1) return false;
  if (!Array.isArray(obj.documents) || !Array.isArray(obj.templates)) return false;
  return true;
}

export function loadWorkspace(): DocumensoWorkspace {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createStarterWorkspace();
  }
  try {
    const raw = window.localStorage.getItem(DOCUMENSO_STORAGE_KEY);
    if (!raw) {
      const starter = createStarterWorkspace();
      saveWorkspace(starter);
      return starter;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidWorkspaceShape(parsed)) {
      return createStarterWorkspace();
    }
    return {
      ...parsed,
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'auto'
          ? parsed.theme
          : 'auto',
    };
  } catch {
    return createStarterWorkspace();
  }
}

export function saveWorkspace(workspace: DocumensoWorkspace): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DOCUMENSO_STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota exceptions gracefully in constrained environments.
  }
}

export function exportWorkspaceJson(workspace: DocumensoWorkspace): string {
  return JSON.stringify(
    {
      format: 'documenso-nimi-backup',
      exportedAt: new Date().toISOString(),
      workspace,
    },
    null,
    2,
  );
}

export function parseWorkspaceBackupJson(
  rawText: string,
): { readonly ok: true; readonly workspace: DocumensoWorkspace } | { readonly ok: false; readonly error: string } {
  try {
    const parsed: unknown = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Backup file must be a JSON object.' };
    }
    const obj = parsed as Record<string, unknown>;
    const candidate = obj.workspace ?? obj;
    if (!isValidWorkspaceShape(candidate)) {
      return {
        ok: false,
        error: 'Invalid Documenso backup format: expected version 1 workspace with documents and templates.',
      };
    }
    return {
      ok: true,
      workspace: {
        ...candidate,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch {
    return { ok: false, error: 'Unable to parse JSON backup file.' };
  }
}
