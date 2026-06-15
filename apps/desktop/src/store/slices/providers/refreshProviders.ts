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
import type { SetFn } from './types';

export const refreshProviders = (set: SetFn) => {
  return async () => {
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
    const [anthropicAuth, cursorAuth, codexAuth, geminiAuth, openrouterAuth] = await Promise.all([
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
    set({
      providerStatus,
      cursorStatus,
      codexStatus,
      geminiStatus,
      openrouterStatus,
      authResults,
      providers: buildProviderList(statuses, authResults),
    });
  };
};
