# OpenRouter Favorites — Modalità Augment Implementation Plan

> **Per agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correggere il sistema "Favorite Models" di OpenRouter affinché i preferiti arricchiscano la lista curata invece di sostituirla, aggiungere error handling mancante, e aggiornare la documentazione in italiano.

**Architecture:** Tre modifiche puntuali su file esistenti — nessun nuovo file, nessuna nuova dipendenza. La logica di merge avviene in ChatInput, la persistenza in setOpenRouterFavoriteModels, la documentazione in providers.md.

**Tech Stack:** TypeScript, React, Zustand, Markdown

## Global Constraints

- Commenti e documentazione in italiano
- Seguire i pattern esistenti del codebase (store slice, hook pattern)
- Nessuna nuova dipendenza

---

### Task 1: ChatInput — Unione preferiti + lista curata

**Files:**

- Modify: `apps/desktop/src/features/chat/components/ChatInput/index.tsx:220-237`

**Interfaces:**

- Consumes: `PROVIDER_CAPABILITIES`, `openrouterModels`, `openrouterFavoriteModels` dallo store
- Produces: `providerModels` array con preferiti preposti alla lista curata, deduplicati per ID

- [ ] **Step 1: Modificare la logica di providerModels**

Sostituire il blocco `effectiveProvider === 'openrouter' && openrouterFavoriteModels?.length ? ... : baseCaps` con la versione che fa augment:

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

- [ ] **Step 2: Typecheck**

```bash
pnpm typecheck
```

- [ ] **Step 3: Commit**

```bash
git add apps/desktop/src/features/chat/components/ChatInput/index.tsx
git commit -m "fix(ui): openrouter favorites augmentano la lista curata invece di sostituirla"
```

---

### Task 2: setOpenRouterFavoriteModels — Gestione errori

**Files:**

- Modify: `apps/desktop/src/store/slices/providers/setOpenRouterFavoriteModels.ts`

**Interfaces:**

- Consumes: `SetFn`, `GetFn` dai tipi dello slice, `SETTING_OPENROUTER_FAVORITES`
- Produces: azione store con try/catch attorno a `saveSetting`

- [ ] **Step 1: Aggiungere try/catch**

```ts
import type { SetFn, GetFn } from './types';
import { SETTING_OPENROUTER_FAVORITES } from '../../../features/settings/settings';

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

- [ ] **Step 2: Typecheck**

```bash
pnpm typecheck
```

- [ ] **Step 3: Commit**

```bash
git add apps/desktop/src/store/slices/providers/setOpenRouterFavoriteModels.ts
git commit -m "fix(store): aggiungi error handling a setOpenRouterFavoriteModels"
```

---

### Task 3: Documentazione — providers.md

**Files:**

- Modify: `docs/providers.md:226-242`

**Interfaces:**

- Nessuna dipendenza da codice

- [ ] **Step 1: Aggiungere sezione "Modelli preferiti" dopo la riga 226**

Dopo la riga:

```
A curated selection of recommended models is always available. After connecting, Goodboy fetches the full model catalog from OpenRouter (~300 models) with per-token pricing.
```

Aggiungere:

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

- [ ] **Step 2: Aggiornare troubleshooting "No models in the picker" (riga 242)**

Sostituire la riga:

```
- **No models in the picker**: Confirm the API key is set (env var or keychain) and the openrouter provider shows as Connected. The curated list is always available; the full catalog only loads after a successful key save.
```

Con:

```
- **No models in the picker**: Conferma che la chiave API sia impostata (env var o keychain)
  e che il provider OpenRouter risulti Connesso. La lista curata è sempre disponibile;
  il catalogo completo viene caricato solo dopo aver salvato una chiave API valida.
  Se non vedi i tuoi modelli preferiti, verifica che la chiave API sia valida e che il
  provider risulti Connesso.
```

- [ ] **Step 3: Commit**

```bash
git add docs/providers.md
git commit -m "docs: aggiungi sezione modelli preferiti OpenRouter in italiano"
```
