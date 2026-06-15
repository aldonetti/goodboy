import type {
  DetectResult,
  ProviderAdapter,
  ProviderCapabilities,
  ProviderUsage,
  TurnEvent,
  TurnRequest,
} from '@goodboy/types';
import { OPENROUTER_DEFAULT_MODEL, OPENROUTER_MODELS } from './constants';

const CAPABILITIES: ProviderCapabilities = {
  streaming: true,
  toolUse: true,
  fileEdits: true,
  contextWindow: 1_000_000,
  defaultModel: OPENROUTER_DEFAULT_MODEL,
  availableModels: OPENROUTER_MODELS.map((m) => m.id),
};

export class OpenRouterAdapter implements ProviderAdapter {
  readonly id = 'openrouter' as const;
  readonly capabilities = CAPABILITIES;

  async detect(): Promise<DetectResult> {
    return { kind: 'missing', binary: '', reason: 'openrouter is an HTTP provider; no binary' };
  }

  cost(_usage: ProviderUsage, _model: string): number {
    return 0;
  }

  spawn(_request: TurnRequest): AsyncIterable<TurnEvent> {
    throw new Error('OpenRouterAdapter.spawn is not used at runtime');
  }
}
