import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OpenRouterRateLimitPanel } from './OpenRouterRateLimitPanel';

let currentLimit = 30;
const setLimit = vi.fn(async () => {});

vi.mock('../../../../store', () => ({
  useAppStore: (
    selector: (s: {
      openrouterRpmLimit: number;
      setOpenRouterRpmLimit: (n: number) => Promise<void>;
    }) => unknown,
  ) => selector({ openrouterRpmLimit: currentLimit, setOpenRouterRpmLimit: setLimit }),
}));

describe('OpenRouterRateLimitPanel', () => {
  it('renders the current rpm limit', () => {
    currentLimit = 30;
    render(<OpenRouterRateLimitPanel />);
    const input = screen.getByLabelText('Requests per minute') as HTMLInputElement;
    expect(input.value).toBe('30');
  });

  it('shows the unlimited hint when value is zero', () => {
    currentLimit = 0;
    render(<OpenRouterRateLimitPanel />);
    expect(screen.getByText(/unlimited/i)).toBeDefined();
  });
});
