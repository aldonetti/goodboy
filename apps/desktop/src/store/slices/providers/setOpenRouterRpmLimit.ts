import { SETTING_OPENROUTER_RPM_LIMIT } from '../../../features/settings/settings';
import type { GetFn, SetFn } from './types';

export const setOpenRouterRpmLimit = (set: SetFn, get: GetFn) => {
  return async (rpm: number): Promise<void> => {
    const clamped = rpm < 0 ? 0 : Math.floor(rpm);
    set({ openrouterRpmLimit: clamped });
    try {
      await get().saveSetting(SETTING_OPENROUTER_RPM_LIMIT, String(clamped));
    } catch (err) {
      console.warn('[openrouter] Failed to persist rpm limit:', err);
    }
  };
};
