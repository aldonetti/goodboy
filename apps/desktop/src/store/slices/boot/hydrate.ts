import type { SessionId, WorkspaceId } from '@goodboy/types';
import { getSetting, listWorkspaces } from '@goodboy/db';
import { runDbMigrations, tauriDatabase } from '../../../shared/lib/db';
import { migrateLsToDb } from '../../../shared/lib/ls-to-db-migration';
import { hydrateOnboardingFromDb } from '../../../features/onboarding/onboarding-store';
import {
  buildProviderList,
  checkProviderAuth,
  getCodexStatus,
  getCursorStatus,
  getGeminiStatus,
  getOpenRouterStatus,
  getProviderStatus,
  type ProviderAuthResults,
  type ProviderStatuses,
} from '../../../features/providers/providers';
import { setWindowTitle, targetWorkspaceFromHash } from '../../../features/workspace/window';
import { consumeReloadIntent } from '../../../features/workspace/windowView';
import {
  SETTING_EDITOR_BINARY,
  SETTING_LAST_SESSION_ID,
  SETTING_LAST_WORKSPACE_ID,
  SETTING_OPENROUTER_FAVORITES,
  SETTING_OPENROUTER_RPM_LIMIT,
  SETTING_REOPEN_LAST,
} from '../../../features/settings/settings';
import { formatError } from '../../../shared/lib/errors';
import { drainAuditRetryQueue } from './auditRetryQueue';
import type { GetFn, SetFn } from './types';

let hydratePromise: Promise<void> | null = null;

export const hydrate = (set: SetFn, get: GetFn) => {
  return async (): Promise<void> => {
    if (hydratePromise) {
      return hydratePromise;
    }
    hydratePromise = (async () => {
      try {
        set({ bootPhase: 'migrating', error: null });
        await runDbMigrations();
        await migrateLsToDb();
        await hydrateOnboardingFromDb();

        set({ bootPhase: 'loading-settings' });
        const [
          editorBinary,
          lastWorkspaceRaw,
          lastSessionRaw,
          reopenLastRaw,
          orFavoritesRaw,
          orRpmRaw,
        ] = await Promise.all([
          getSetting(tauriDatabase, SETTING_EDITOR_BINARY),
          getSetting(tauriDatabase, SETTING_LAST_WORKSPACE_ID),
          getSetting(tauriDatabase, SETTING_LAST_SESSION_ID),
          getSetting(tauriDatabase, SETTING_REOPEN_LAST),
          getSetting(tauriDatabase, SETTING_OPENROUTER_FAVORITES),
          getSetting(tauriDatabase, SETTING_OPENROUTER_RPM_LIMIT),
        ]);
        set((state) => {
          const next = { ...state.settings };
          if (editorBinary !== null) {
            next[SETTING_EDITOR_BINARY] = editorBinary;
          }
          if (lastWorkspaceRaw !== null) {
            next[SETTING_LAST_WORKSPACE_ID] = lastWorkspaceRaw;
          }
          if (lastSessionRaw !== null) {
            next[SETTING_LAST_SESSION_ID] = lastSessionRaw;
          }
          if (reopenLastRaw !== null) {
            next[SETTING_REOPEN_LAST] = reopenLastRaw;
          }
          return { settings: next };
        });
        if (orFavoritesRaw !== null) {
          try {
            const parsed = JSON.parse(orFavoritesRaw) as unknown;
            if (Array.isArray(parsed)) {
              set({ openrouterFavoriteModels: parsed as string[] });
            }
          } catch {
            // ignore malformed JSON
          }
        }

        if (orRpmRaw !== null) {
          const parsed = Number.parseInt(orRpmRaw, 10);
          if (!Number.isNaN(parsed) && parsed >= 0) {
            set({ openrouterRpmLimit: parsed });
          }
        }

        set({ bootPhase: 'detecting-cli' });
        const [providerStatus, cursorStatus, codexStatus, geminiStatus, openrouterStatus] =
          await Promise.all([
            getProviderStatus('anthropic'),
            getCursorStatus(),
            getCodexStatus(),
            getGeminiStatus(),
            getOpenRouterStatus(),
          ]);
        const statuses: ProviderStatuses = {
          anthropic: providerStatus,
          cursor: cursorStatus,
          codex: codexStatus,
          gemini: geminiStatus,
          openrouter: openrouterStatus,
        };
        set({
          providerStatus,
          cursorStatus,
          codexStatus,
          geminiStatus,
          openrouterStatus,
          providers: buildProviderList(statuses),
        });

        const [anthropicAuth, cursorAuth, codexAuth, geminiAuth, openrouterAuth] =
          await Promise.all([
            checkProviderAuth('anthropic'),
            checkProviderAuth('cursor'),
            checkProviderAuth('codex'),
            checkProviderAuth('gemini'),
            checkProviderAuth('openrouter'),
          ]);
        const authResults: ProviderAuthResults = {
          anthropic: anthropicAuth,
          cursor: cursorAuth,
          codex: codexAuth,
          gemini: geminiAuth,
          openrouter: openrouterAuth,
        };
        set({ authResults, providers: buildProviderList(statuses, authResults) });

        // Load OpenRouter model list on boot if already connected
        if (openrouterAuth?.state === 'connected') {
          void get().loadOpenRouterModels();
        }

        set({ bootPhase: 'loading-workspaces' });
        await get()
          .loadCredentials()
          .catch(() => {});
        const workspaces = await listWorkspaces(tauriDatabase);
        set({ workspaces });
        await Promise.all(
          workspaces.map((w) =>
            get()
              .loadIntegrations(w.id)
              .catch(() => {}),
          ),
        );

        set({ bootPhase: 'restoring-session' });
        const reloadIntent = consumeReloadIntent();
        if (reloadIntent?.mode === 'restore') {
          const snapWorkspace = workspaces.find((w) => w.id === reloadIntent.workspaceId) ?? null;
          if (snapWorkspace) {
            await get().setCurrentWorkspace(snapWorkspace.id);
            void setWindowTitle(snapWorkspace.name);
            const snapSessionId = reloadIntent.sessionId;
            if (snapSessionId && get().sessions.some((s) => s.id === snapSessionId)) {
              await get().setCurrentSession(snapSessionId);
              const snapAgentId = reloadIntent.agentId;
              if (
                snapAgentId &&
                (get().sessionPhaseRuns[snapSessionId] ?? []).some((r) => r.id === snapAgentId)
              ) {
                await get().selectAgent(snapSessionId, snapAgentId);
              }
            }
          }
        } else if (!reloadIntent) {
          const hashWorkspaceId = targetWorkspaceFromHash();
          const hashWorkspace = hashWorkspaceId
            ? (workspaces.find((w) => w.id === hashWorkspaceId) ?? null)
            : null;
          const reopenLast = reopenLastRaw === '1';
          if (hashWorkspace) {
            await get().setCurrentWorkspace(hashWorkspace.id);
            void setWindowTitle(hashWorkspace.name);
          } else if (reopenLast) {
            const lastWorkspaceId =
              lastWorkspaceRaw && lastWorkspaceRaw.length > 0
                ? (lastWorkspaceRaw as WorkspaceId)
                : null;
            const targetWorkspace = lastWorkspaceId
              ? (workspaces.find((w) => w.id === lastWorkspaceId) ?? null)
              : null;
            if (targetWorkspace) {
              await get().setCurrentWorkspace(targetWorkspace.id);
              const lastSessionId =
                lastSessionRaw && lastSessionRaw.length > 0 ? (lastSessionRaw as SessionId) : null;
              if (lastSessionId) {
                const sessions = get().sessions;
                if (sessions.some((s) => s.id === lastSessionId)) {
                  await get().setCurrentSession(lastSessionId);
                }
              }
            }
          }
        }

        set({ bootPhase: 'ready', hydrated: true });

        void drainAuditRetryQueue(set);

        void get().refreshGithubStatus();
      } catch (err) {
        set({
          bootPhase: 'error',
          error: formatError(err),
          hydrated: true,
        });
      }
    })();
    try {
      await hydratePromise;
    } finally {
      hydratePromise = null;
    }
  };
};
