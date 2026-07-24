import { describe, expect, it } from 'vitest';
import { SETTING_OPENROUTER_RPM_LIMIT } from '../../../features/settings/settings';

describe('SETTING_OPENROUTER_RPM_LIMIT', () => {
  it('has the openrouter rpm_limit key', () => {
    expect(SETTING_OPENROUTER_RPM_LIMIT).toBe('openrouter.rpm_limit');
  });
});
