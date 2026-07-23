import type { SetFn, GetFn } from './types';
import { SETTING_OPENROUTER_FAVORITES } from '../../../features/settings/settings';

export const setOpenRouterFavoriteModels = (set: SetFn, get: GetFn) => {
  return async (ids: ReadonlyArray<string>): Promise<void> => {
    set({ openrouterFavoriteModels: ids });
    try {
      await get().saveSetting(SETTING_OPENROUTER_FAVORITES, JSON.stringify(ids));
    } catch (err) {
      console.warn('[openrouter] Failed to persist favorite models:', err);
    }
  };
};
