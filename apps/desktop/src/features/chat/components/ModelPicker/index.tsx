import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { cn } from '@goodboy/ui';
import type { ProviderId } from '@goodboy/types';
import type { OpenRouterModelInfo } from '../../../providers/providers';
import {
  VERBOSITY_LEVELS,
  VERBOSITY_LABEL,
  type VerbosityLevel,
} from '../../../../features/settings/verbosity';
import {
  PROVIDER_LABEL,
  PROVIDER_TEXT,
  type EffortLevel,
  EFFORT_LABEL,
  EFFORT_DOT,
  EFFORT_TEXT,
  FAMILY_SECTION_LABEL,
  type ModelFamily,
  TIER_TEXT,
  VERBOSITY_TEXT,
  modelLabel,
  modelTier,
  modelWeight,
  modelEffortLevels,
  parseModelId,
  subfamilyLabel,
  subfamilyTier,
} from '../../utils/chat-constants';

const CHIP_ROW = 'flex flex-wrap gap-1 px-2.5 pb-2' as const;
const CHIP_INACTIVE = 'text-muted-foreground hover:bg-muted hover:text-foreground' as const;

export type Props = {
  readonly providers: ReadonlyArray<ProviderId>;
  readonly models: ReadonlyArray<string>;
  readonly provider: ProviderId;
  readonly model: string;
  readonly effort: EffortLevel;
  readonly verbosity: VerbosityLevel;
  readonly connectedProviders: ReadonlyArray<ProviderId>;
  readonly disabled: boolean;
  readonly disabledTitle?: string;
  readonly defaultProvider: ProviderId;
  readonly defaultModel: string;
  readonly onSelectProvider: (id: ProviderId) => void;
  readonly onSelectModel: (id: string) => void;
  readonly onSelectEffort: (level: EffortLevel) => void;
  readonly onSelectVerbosity: (level: VerbosityLevel) => void;
  readonly onResetToDefault: () => void;
  readonly openrouterModels?: ReadonlyArray<OpenRouterModelInfo> | null;
  readonly openrouterFavoriteModels?: ReadonlyArray<string> | null;
};

export const ModelPicker = ({
  providers,
  models,
  provider,
  model,
  effort,
  verbosity,
  connectedProviders,
  disabled,
  disabledTitle,
  defaultProvider,
  defaultModel,
  onSelectProvider,
  onSelectModel,
  onSelectEffort,
  onSelectVerbosity,
  onResetToDefault,
  openrouterModels,
  openrouterFavoriteModels,
}: Props) => {
  const [open, setOpen] = useState(false);
  const [orSearch, setOrSearch] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const isOverride = provider !== defaultProvider || model !== defaultModel;

  useEffect(() => {
    if (!open) {
      return;
    }
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  useEffect(() => {
    const handler = () => {
      if (!disabled) {
        setOpen(true);
      }
    };
    window.addEventListener('goodboy:open-model-picker', handler);
    return () => window.removeEventListener('goodboy:open-model-picker', handler);
  }, [disabled]);

  const effortLevels = modelEffortLevels(model);
  const showEffort = effortLevels !== null;
  const tier = modelTier(model);

  const groupedModels = useMemo(() => {
    const sorted = [...models].sort((a, b) => modelWeight(a) - modelWeight(b));
    const byFamily = new Map<ModelFamily, Map<string | null, string[]>>();
    for (const id of sorted) {
      const parsed = parseModelId(id);
      let subMap = byFamily.get(parsed.family);
      if (!subMap) {
        subMap = new Map();
        byFamily.set(parsed.family, subMap);
      }
      const key = parsed.subfamily;
      const arr = subMap.get(key) ?? [];
      arr.push(id);
      subMap.set(key, arr);
    }
    return byFamily;
  }, [models]);

  const orSearchResults = useMemo(() => {
    if (provider !== 'openrouter' || !openrouterModels || !orSearch.trim()) return null;
    const q = orSearch.toLowerCase();
    return openrouterModels.filter(
      (m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q),
    );
  }, [provider, openrouterModels, orSearch]);

  return (
    <div className="relative flex items-center gap-1" ref={ref}>
      {isOverride && !disabled ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onResetToDefault();
          }}
          title={`reset to session default (${PROVIDER_LABEL[defaultProvider]} · ${modelLabel(defaultModel)})`}
          aria-label="reset model override"
          className="shrink-0 rounded-full p-1 text-muted-foreground/70 transition-colors hover:bg-muted hover:text-foreground"
        >
          <RotateCcw size={10} aria-hidden />
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => !disabled && setOpen((v) => !v)}
        disabled={disabled}
        title={
          disabled
            ? disabledTitle
            : isOverride
              ? `Override: ${PROVIDER_LABEL[provider]} · ${modelLabel(model)}${showEffort ? ` · ${EFFORT_LABEL[effort]} effort` : ''} · ${VERBOSITY_LABEL[verbosity]} replies. Click to change. Session default: ${PROVIDER_LABEL[defaultProvider]} · ${modelLabel(defaultModel)}.`
              : `Sending to ${PROVIDER_LABEL[provider]} · ${modelLabel(model)}${showEffort ? ` · ${EFFORT_LABEL[effort]} effort` : ''} · ${VERBOSITY_LABEL[verbosity]} replies. Click to change.`
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs transition-colors',
          disabled
            ? 'cursor-not-allowed bg-subtle opacity-60'
            : isOverride
              ? 'bg-warning/15 ring-1 ring-warning/30 hover:bg-warning/25'
              : 'bg-subtle hover:bg-muted',
        )}
      >
        <span className={cn('font-medium', PROVIDER_TEXT[provider])}>
          {PROVIDER_LABEL[provider]}
        </span>
        <span aria-hidden className="text-muted-foreground/70">
          ·
        </span>
        <span className={cn('font-medium', TIER_TEXT[tier])}>{modelLabel(model)}</span>
        {showEffort ? (
          <>
            <span aria-hidden className="text-muted-foreground/70">
              ·
            </span>
            <span className={EFFORT_TEXT[effort]}>{EFFORT_LABEL[effort]}</span>
          </>
        ) : null}
        <span aria-hidden className="text-muted-foreground/70">
          ·
        </span>
        <span
          className={VERBOSITY_TEXT[verbosity]}
          title={`verbosity: ${VERBOSITY_LABEL[verbosity]}`}
        >
          {VERBOSITY_LABEL[verbosity]}
        </span>
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="model picker"
          className="absolute bottom-full right-0 z-30 mb-1.5 w-64 overflow-hidden rounded-lg bg-subtle py-2 text-xs shadow-lg ring-1 ring-border-soft"
        >
          <div
            className={cn(
              'mx-2 mb-1 flex items-start gap-1.5 rounded px-2 py-1 text-[10px] leading-relaxed',
              isOverride ? 'bg-warning/10 text-warning' : 'bg-muted/40 text-muted-foreground',
            )}
          >
            <span className="font-semibold uppercase tracking-wide">
              {isOverride ? 'override' : 'session default'}
            </span>
            <span className="flex-1">
              {isOverride
                ? `next turn uses ${PROVIDER_LABEL[provider]} · ${modelLabel(model)}`
                : `${PROVIDER_LABEL[defaultProvider]} · ${modelLabel(defaultModel)}`}
            </span>
            {isOverride ? (
              <button
                type="button"
                onClick={onResetToDefault}
                className="font-medium underline-offset-2 hover:underline"
              >
                reset
              </button>
            ) : null}
          </div>

          <PickerSection label="Provider" hint="Which CLI agent runs your turns">
            <div className={CHIP_ROW}>
              {providers.map((id) => {
                const isConnected = connectedProviders.includes(id);
                const active = provider === id;
                const chipTone = (() => {
                  if (active) {
                    return cn('bg-muted font-semibold', PROVIDER_TEXT[id]);
                  }
                  if (isConnected) {
                    return CHIP_INACTIVE;
                  }
                  return 'text-muted-foreground/35 hover:bg-muted/50';
                })();
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectProvider(id)}
                    title={isConnected ? undefined : 'not connected'}
                    className={cn('rounded-full px-2.5 py-0.5 transition-colors', chipTone)}
                  >
                    {PROVIDER_LABEL[id]}
                    {!isConnected && <span className="ml-0.5 text-[9px] text-warning">↗</span>}
                  </button>
                );
              })}
            </div>
          </PickerSection>
          <PickerDivider />

          {provider === 'openrouter' && openrouterModels ? (
            <OpenRouterModelSection
              models={models}
              selectedModel={model}
              searchQuery={orSearch}
              searchResults={orSearchResults}
              totalCount={openrouterModels.length}
              favoriteIds={openrouterFavoriteModels}
              onSelectModel={(id) => {
                onSelectModel(id);
                setOrSearch('');
              }}
              onSearchChange={setOrSearch}
            />
          ) : (
            [...groupedModels.entries()].map(([fam, subMap]) => {
              const subKeys = [...subMap.keys()];
              const onlyFlat = subKeys.length === 1 && subKeys[0] === null;
              const sectionLabel = FAMILY_SECTION_LABEL[fam] ?? fam;

              if (onlyFlat) {
                const ids = subMap.get(null) ?? [];
                return (
                  <PickerSection key={fam} label={sectionLabel}>
                    <FlatVariantRow
                      family={fam}
                      ids={ids}
                      selectedModel={model}
                      onSelect={onSelectModel}
                    />
                  </PickerSection>
                );
              }

              return (
                <PickerSection key={fam} label={sectionLabel}>
                  {[...subMap.entries()].map(([sub, ids]) => {
                    if (sub === null) {
                      return (
                        <FlatVariantRow
                          key="_flat"
                          family={fam}
                          ids={ids}
                          selectedModel={model}
                          onSelect={onSelectModel}
                        />
                      );
                    }
                    return (
                      <SubfamilyVariantRow
                        key={sub}
                        family={fam}
                        subfamily={sub}
                        ids={ids}
                        selectedModel={model}
                        onSelect={onSelectModel}
                      />
                    );
                  })}
                </PickerSection>
              );
            })
          )}
          <PickerDivider />

          <PickerSection label="Effort" hint="How hard the model thinks before answering">
            {showEffort && effortLevels ? (
              <div className={CHIP_ROW}>
                {effortLevels.map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => onSelectEffort(level)}
                    className={cn(
                      'rounded px-2 py-0.5 transition-colors',
                      effort === level
                        ? cn('bg-muted font-semibold', EFFORT_TEXT[level])
                        : CHIP_INACTIVE,
                    )}
                  >
                    {EFFORT_LABEL[level]}
                  </button>
                ))}
              </div>
            ) : (
              <p className="px-2.5 pb-2 text-2xs italic text-muted-foreground/50">
                not available for this model
              </p>
            )}
          </PickerSection>
          <PickerDivider />

          <PickerSection label="Verbosity" hint="How detailed the replies should be">
            <div className={CHIP_ROW}>
              {VERBOSITY_LEVELS.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => onSelectVerbosity(level)}
                  className={cn(
                    'rounded px-2 py-0.5 transition-colors',
                    verbosity === level
                      ? cn('bg-muted font-semibold', VERBOSITY_TEXT[level])
                      : CHIP_INACTIVE,
                  )}
                >
                  {VERBOSITY_LABEL[level]}
                </button>
              ))}
            </div>
          </PickerSection>
        </div>
      ) : null}
    </div>
  );
};

function OpenRouterModelSection({
  models,
  selectedModel,
  searchQuery,
  searchResults,
  totalCount,
  favoriteIds,
  onSelectModel,
  onSearchChange,
}: {
  models: ReadonlyArray<string>;
  selectedModel: string;
  searchQuery: string;
  searchResults: ReadonlyArray<OpenRouterModelInfo> | null;
  totalCount: number;
  favoriteIds?: ReadonlyArray<string> | null;
  onSelectModel: (id: string) => void;
  onSearchChange: (q: string) => void;
}) {
  const favSet = useMemo(() => new Set(favoriteIds ?? []), [favoriteIds]);

  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-0.5 px-2.5 pb-1 pt-1.5">
        <span className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground/80">
          Model
        </span>
      </div>

      {/* Curated / favorites chips when no search active */}
      {!searchQuery && (
        <div className={CHIP_ROW}>
          {[...models]
            .sort((a, b) => {
              const aFav = favSet.has(a);
              const bFav = favSet.has(b);
              if (aFav && !bFav) return -1;
              if (!aFav && bFav) return 1;
              return modelWeight(a) - modelWeight(b);
            })
            .map((id) => {
              const selected = selectedModel === id;
              const t = modelTier(id);
              const chip = parseModelId(id).variantLabel;
              const isFav = favSet.has(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectModel(id)}
                  title={id}
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-xs transition-colors',
                    selected ? cn('bg-muted font-semibold', TIER_TEXT[t]) : CHIP_INACTIVE,
                    isFav && 'ring-1 ring-warning/30',
                  )}
                >
                  {isFav && <span className="mr-0.5 text-[9px]">★</span>}
                  {chip}
                </button>
              );
            })}
        </div>
      )}

      {/* Search input */}
      <div className="mx-2.5 mb-2 flex items-center gap-1.5 rounded border border-border bg-background px-2 py-1">
        <Search size={11} className="shrink-0 text-muted-foreground/50" aria-hidden />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={`Search ${totalCount} models…`}
          className="min-w-0 flex-1 bg-transparent text-[11px] text-foreground outline-none placeholder:text-muted-foreground/40"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="text-[9px] text-muted-foreground/50 hover:text-foreground"
          >
            ✕
          </button>
        )}
      </div>

      {/* Search results */}
      {searchResults !== null && (
        <div className="mx-2 mb-1 max-h-40 overflow-y-auto rounded border border-border-soft">
          {searchResults.length === 0 ? (
            <p className="px-3 py-2 text-[11px] text-muted-foreground/60">No models found</p>
          ) : (
            searchResults.slice(0, 50).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectModel(m.id)}
                title={m.id}
                className={cn(
                  'flex w-full items-baseline gap-2 px-3 py-1.5 text-left text-[11px] transition-colors hover:bg-muted/60',
                  selectedModel === m.id
                    ? 'bg-muted font-semibold text-foreground'
                    : 'text-foreground/80',
                )}
              >
                <span className="flex-1 truncate">{m.name}</span>
                <span className="shrink-0 text-[9px] text-muted-foreground/50 font-mono">
                  {m.id.split('/')[0]}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function PickerSection({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex flex-col gap-0.5 px-2.5 pb-1 pt-1.5">
        <span className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground/80">
          {label}
        </span>
        {hint ? (
          <span className="text-[10px] leading-tight text-muted-foreground/60">{hint}</span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

function PickerDivider() {
  return <div className="my-1 h-px bg-border-soft" aria-hidden />;
}

function SubfamilyVariantRow({
  family,
  subfamily,
  ids,
  selectedModel,
  onSelect,
}: {
  family: ModelFamily;
  subfamily: string;
  ids: string[];
  selectedModel: string;
  onSelect: (id: string) => void;
}) {
  const tier = subfamilyTier(family, subfamily);
  return (
    <div className="flex items-center px-2.5 py-1.5 hover:bg-muted/60">
      <span className={cn('flex-1 text-xs', TIER_TEXT[tier])}>
        {subfamilyLabel(family, subfamily)}
      </span>
      <div className="flex flex-wrap gap-1">
        {ids.map((id) => {
          const selected = selectedModel === id;
          const t = modelTier(id);
          const chip = parseModelId(id).variantLabel;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              title={id}
              className={cn(
                'rounded px-1.5 py-0.5 font-mono text-[10px] transition-colors',
                selected ? cn('bg-muted font-semibold', TIER_TEXT[t]) : CHIP_INACTIVE,
              )}
            >
              {chip}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FlatVariantRow({
  family: _family,
  ids,
  selectedModel,
  onSelect,
}: {
  family: ModelFamily;
  ids: string[];
  selectedModel: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className={CHIP_ROW}>
      {ids.map((id) => {
        const selected = selectedModel === id;
        const t = modelTier(id);
        const chip = parseModelId(id).variantLabel;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            title={id}
            className={cn(
              'rounded-full px-2.5 py-0.5 text-xs transition-colors',
              selected ? cn('bg-muted font-semibold', TIER_TEXT[t]) : CHIP_INACTIVE,
            )}
          >
            {chip}
          </button>
        );
      })}
    </div>
  );
}
