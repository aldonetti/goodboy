import type { IsoDateTime, ProviderRunId, TurnEvent } from '@goodboy/types';
import { devWarn } from '../../dev-log';

export type ParseContext = {
  readonly runId: ProviderRunId;
  readonly now: () => IsoDateTime;
  readonly onUnknown?: (type: string, payload: unknown) => void;
};

export const parseOpenRouterLine = (line: string, ctx: ParseContext): ReadonlyArray<TurnEvent> => {
  // OpenRouter provides `at` timestamp directly in the payload; Rust adapter owns the timestamp.
  const trimmed = line.trim();
  if (!trimmed) return [];
  try {
    const parsed = JSON.parse(trimmed);

    // Guard against blind cast: validate that parsed is a TurnEvent-like object
    if (typeof parsed !== 'object' || parsed === null) {
      ctx.onUnknown?.('invalid_turn_event', parsed);
      return [];
    }

    const record = parsed as Record<string, unknown>;
    if (typeof record.kind !== 'string') {
      ctx.onUnknown?.('invalid_turn_event', parsed);
      return [];
    }

    return [parsed as TurnEvent];
  } catch {
    devWarn('[openrouter-adapter] malformed JSON in stream');
    return [];
  }
};
