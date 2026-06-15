import { describe, expect, it, vi } from 'vitest';
import type { IsoDateTime, ProviderRunId } from '@goodboy/types';
import { parseOpenRouterLine, type ParseContext } from './parser';

const at = '2026-06-16T00:00:00.000Z' as IsoDateTime;

describe('parseOpenRouterLine', () => {
  it('returns empty for blank lines', () => {
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
    };
    expect(parseOpenRouterLine('', ctx)).toEqual([]);
    expect(parseOpenRouterLine('   ', ctx)).toEqual([]);
  });

  it('returns empty for malformed JSON', () => {
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
    };
    expect(parseOpenRouterLine('{bad json', ctx)).toEqual([]);
  });

  it('passes through a well-formed TurnEvent JSON', () => {
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
    };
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
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
    };
    const ev = { kind: 'done', runId: 'run_test', at };
    const result = parseOpenRouterLine(JSON.stringify(ev), ctx);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(ev);
  });

  it('rejects JSON that is not an object (e.g. number)', () => {
    const onUnknown = vi.fn();
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
      onUnknown,
    };
    const result = parseOpenRouterLine('42', ctx);
    expect(result).toEqual([]);
    expect(onUnknown).toHaveBeenCalledWith('invalid_turn_event', 42);
  });

  it('rejects JSON that is null', () => {
    const onUnknown = vi.fn();
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
      onUnknown,
    };
    const result = parseOpenRouterLine('null', ctx);
    expect(result).toEqual([]);
    expect(onUnknown).toHaveBeenCalledWith('invalid_turn_event', null);
  });

  it('rejects JSON that is an object without a kind property', () => {
    const onUnknown = vi.fn();
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
      onUnknown,
    };
    const payload = { data: 'test' };
    const result = parseOpenRouterLine(JSON.stringify(payload), ctx);
    expect(result).toEqual([]);
    expect(onUnknown).toHaveBeenCalledWith('invalid_turn_event', payload);
  });

  it('rejects JSON where kind is not a string', () => {
    const onUnknown = vi.fn();
    const ctx: ParseContext = {
      runId: 'run_test' as ProviderRunId,
      now: () => at,
      onUnknown,
    };
    const payload = { kind: 42 };
    const result = parseOpenRouterLine(JSON.stringify(payload), ctx);
    expect(result).toEqual([]);
    expect(onUnknown).toHaveBeenCalledWith('invalid_turn_event', payload);
  });
});
