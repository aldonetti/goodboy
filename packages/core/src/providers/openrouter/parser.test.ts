import { describe, expect, it } from 'vitest';
import type { IsoDateTime, ProviderRunId } from '@goodboy/types';
import { parseOpenRouterLine, type ParseContext } from './parser';

const at = '2026-06-16T00:00:00.000Z' as IsoDateTime;
const ctx: ParseContext = {
  runId: 'run_test' as ProviderRunId,
  now: () => at,
};

describe('parseOpenRouterLine', () => {
  it('returns empty for blank lines', () => {
    expect(parseOpenRouterLine('', ctx)).toEqual([]);
    expect(parseOpenRouterLine('   ', ctx)).toEqual([]);
  });

  it('returns empty for malformed JSON', () => {
    expect(parseOpenRouterLine('{bad json', ctx)).toEqual([]);
  });

  it('passes through a well-formed TurnEvent JSON', () => {
    const ev = {
      kind: 'assistant_text',
      runId: 'run_test',
      delta: 'hello',
      at,
    };
    const result = parseOpenRouterLine(JSON.stringify(ev), ctx);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(ev);
  });

  it('passes through a done event', () => {
    const ev = { kind: 'done', runId: 'run_test', at };
    const result = parseOpenRouterLine(JSON.stringify(ev), ctx);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(ev);
  });
});
