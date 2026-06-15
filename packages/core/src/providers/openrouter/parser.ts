import type { IsoDateTime, ProviderRunId, TurnEvent } from '@goodboy/types';

export type ParseContext = {
  readonly runId: ProviderRunId;
  readonly now: () => IsoDateTime;
  readonly onUnknown?: (type: string, payload: unknown) => void;
};

export const parseOpenRouterLine = (line: string, _ctx: ParseContext): ReadonlyArray<TurnEvent> => {
  const trimmed = line.trim();
  if (!trimmed) return [];
  try {
    const ev = JSON.parse(trimmed) as TurnEvent;
    return [ev];
  } catch {
    return [];
  }
};
