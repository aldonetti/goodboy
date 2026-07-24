import { describe, expect, it, vi } from 'vitest';
import { SETTING_OPENROUTER_RPM_LIMIT } from '../../../features/settings/settings';
import { setOpenRouterRpmLimit } from './setOpenRouterRpmLimit';
import type { GetFn, SetFn } from './types';

describe('SETTING_OPENROUTER_RPM_LIMIT', () => {
  it('has the openrouter rpm_limit key', () => {
    expect(SETTING_OPENROUTER_RPM_LIMIT).toBe('openrouter.rpm_limit');
  });
});

const makeStore = () => {
  const saved: Record<string, string> = {};
  const set = vi.fn() as unknown as SetFn;
  const get = vi.fn(() => ({
    saveSetting: vi.fn(async (key: string, value: string) => {
      saved[key] = value;
    }),
  })) as unknown as GetFn;
  return { set, get, saved };
};

describe('setOpenRouterRpmLimit', () => {
  it('persists the limit via saveSetting and sets store state', async () => {
    const { set, get, saved } = makeStore();
    const action = setOpenRouterRpmLimit(set, get);
    await action(30);
    expect(saved[SETTING_OPENROUTER_RPM_LIMIT]).toBe('30');
    expect(set).toHaveBeenCalled();
  });

  it('clamps negative values to zero', async () => {
    const { set, get, saved } = makeStore();
    const action = setOpenRouterRpmLimit(set, get);
    await action(-5);
    expect(saved[SETTING_OPENROUTER_RPM_LIMIT]).toBe('0');
  });
});
