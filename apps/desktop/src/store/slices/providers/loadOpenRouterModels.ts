import { invoke } from '@tauri-apps/api/core';
import type { SetFn } from './types';
import type { OpenRouterModelInfo } from '../../../features/providers/providers';

export const loadOpenRouterModels = (set: SetFn) => {
  return async (): Promise<void> => {
    try {
      const models = await invoke<OpenRouterModelInfo[]>('list_openrouter_models');
      const pricing: Record<string, { prompt: number; completion: number }> = {};
      for (const m of models) {
        pricing[m.id] = {
          prompt: m.promptPricePerToken,
          completion: m.completionPricePerToken,
        };
      }
      set({ openrouterModels: models, openrouterPricing: pricing });
    } catch (err) {
      // Curated list remains as the fallback; no-op on failure
      console.warn('[openrouter] loadOpenRouterModels failed:', err);
    }
  };
};
