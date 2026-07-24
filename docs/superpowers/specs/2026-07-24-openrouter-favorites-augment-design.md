# OpenRouter Favorites — Modalità Augment

**Data**: 2026-07-24
**Branch**: `feature/AddOpenRouterProvider`
**Stato**: Design approvato

## Scopo

Correggere il sistema di "Favorite Models" di OpenRouter affinché i modelli preferiti **arricchiscano** (augment) la lista curata predefinita invece di sostituirla. Aggiungere gestione errori mancante e aggiornare la documentazione.

## Modifiche

### 1. ChatInput: Unione preferiti + lista curata

**File**: `apps/desktop/src/features/chat/components/ChatInput/index.tsx` (righe ~220-237)

**Comportamento attuale**: Se `openrouterFavoriteModels` ha elementi, sostituisce completamente `baseCaps` (la lista curata da `PROVIDER_CAPABILITIES`).

**Comportamento nuovo**: La lista curata è sempre presente. I preferiti che non sono già nella lista curata vengono preposti. Deduplica per ID.

```ts
const baseCaps = PROVIDER_CAPABILITIES[effectiveProvider].models;
const providerModels =
  effectiveProvider === 'openrouter' && openrouterFavoriteModels?.length
    ? [
        ...openrouterFavoriteModels
          .filter((id) => !baseCaps.some((m) => m.id === id))
          .map((id) => {
            const m = openrouterModels?.find((x) => x.id === id);
            return {
              id,
              tier: 'turn' as const,
              contextWindow: m?.contextLength ?? 200_000,
              family: 'other' as const,
              subfamily: null,
              label: m?.name ?? id,
              variantLabel: m?.name ?? id.split('/').pop() ?? id,
              costTier: 'mid' as const,
              weight: 10,
              effort: null,
            };
          }),
        ...baseCaps,
      ]
    : baseCaps;
```

### 2. setOpenRouterFavoriteModels: Gestione errori

**File**: `apps/desktop/src/store/slices/providers/setOpenRouterFavoriteModels.ts`

**Comportamento attuale**: `saveSetting` chiamato senza try/catch — un errore DB non viene gestito.

**Comportamento nuovo**: L'aggiornamento dello store resta ottimistico (UI reattiva), ma gli errori di persistenza vengono loggati con `console.warn`.

```ts
export const setOpenRouterFavoriteModels = (set: SetFn, get: GetFn) => {
  return async (ids: ReadonlyArray<string>): Promise<void> => {
    set({ openrouterFavoriteModels: ids });
    try {
      await get().saveSetting(SETTING_OPENROUTER_FAVORITES, JSON.stringify(ids));
    } catch (err) {
      console.warn('[openrouter] Failed to persist favorite models:', err);
    }
  };
};
```

### 3. ModelPicker chips: Nessuna modifica necessaria

La `OpenRouterModelSection` riceve già `models` come prop. Dopo la modifica #1, `models` contiene sia i preferiti che la lista curata, quindi i chips mostrano automaticamente tutto.

### 4. Documentazione

**File**: `docs/providers.md`

Aggiungere una sottosezione "Modelli preferiti" dopo la riga 226, in italiano:

```markdown
### Modelli preferiti

Dopo aver connesso OpenRouter, puoi selezionare i tuoi modelli preferiti dal pannello
**Settings → Providers → OpenRouter → Favorite Models**. I modelli preferiti appaiono
in cima al selettore modelli nella chat, insieme alla lista curata predefinita.

Per aggiungere un modello ai preferiti:

1. Vai su **Settings → Providers → OpenRouter**.
2. Nella sezione **Favorite Models**, cerca il modello desiderato.
3. Clicca l'icona a stella per aggiungerlo ai preferiti.

I preferiti vengono salvati automaticamente e persistono tra un riavvio e l'altro.
```

Aggiornare anche il troubleshooting "No models in the picker" (riga 242) con una nota in italiano:

```
- **No models in the picker**: Conferma che la chiave API sia impostata (env var o keychain)
  e che il provider OpenRouter risulti Connesso. La lista curata è sempre disponibile;
  il catalogo completo viene caricato solo dopo aver salvato una chiave API valida.
  Se non vedi i tuoi modelli preferiti, verifica che la chiave API sia valida e che il
  provider risulti Connesso.
```

## Non incluso (fuori scope)

- Validazione dei preferiti in fase di hydrate (ID non più esistenti nell'API)
- Ricaricamento automatico dei modelli all'hydrate
- Badge del tier nei risultati di ricerca
