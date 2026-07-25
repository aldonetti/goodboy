# Manuale d'uso di Goodboy

Goodboy è un'area di lavoro locale che orchestra i tuoi agenti AI di coding
(Claude, Cursor, Codex, Gemini/Antigravity, OpenRouter). Trattiene il goal, il
piano e il contesto una volta sola, e li passa all'agente che vuoi far girare
dopo. Stesso brief, stessa memoria, modello diverso. Tutto resta sul tuo Mac in
un SQLite locale: le tue chiavi, i tuoi dati, la tua banda.

Questa è la documentazione per **chi usa Goodboy**, non per chi contribuisce al
codice. Per la documentazione tecnica vedi la [docs map](../README.md).

## Come usare questo manuale

- **Hai appena installato Goodboy?** Parti dalla [Guida rapida](./quick-start.md).
- **Vuoi vedere a cosa serve nella pratica?** Salta ai [Casi d'uso comuni](./use-cases.md).
- **Vuoi capire a fondo una funzionalità?** Salta al [Riferimento completo](#riferimento-completo).

## Per iniziare

1. [Guida rapida](./quick-start.md) — installazione, primo avvio, primo task in 10 minuti.

## Casi d'uso comuni

1. [Casi d'uso pratici](./use-cases.md) — sei scenari reali end-to-end: refactor con workflow, switch di provider a metà task, PR GitHub, errore Sentry, issue Linear, controllo costi.

## Riferimento completo

Ogni file copre un'area in profondità. Leggili nell'ordine suggerito se vuoi il quadro intero, o salta a quello che ti serve.

1. [Concetti](./concetti.md) — workspace, session, agent, contesto condiviso, plan, next-actions.
2. [Provider](./provider.md) — collegare e gestire Claude, Cursor, Codex, Gemini, OpenRouter; multi-account.
3. [Sessioni e agent](./sessioni-agent.md) — lifecycle, kind di agent, modello/effort, next-actions.
4. [Workflow](./workflow.md) — sequenze di step, preset, run, trigger mode.
5. [Integrazioni](./integrazioni.md) — GitHub, Linear, GitLab, Sentry.
6. [Costi](./costi.md) — cost meter, budget, routing e fallback.
7. [Skill](./skills.md) — skill locali per-workspace, come crearle e invocarle.
8. [Impostazioni e troubleshooting](./impostazioni.md) — settings, aggiornamenti, risoluzione problemi.

## Buono a sapersi

- **Locale e basta.** Niente backend, niente telemetry, niente account. I tuoi dati fluiscono solo tra te e i provider che scegli.
- **Usa l'abbonamento che hai già.** Goodboy guida i CLI ufficiali localmente, sul tuo piano esistente. OpenRouter è l'unica eccezione: chiave API pay-per-token.
- **macOS only** per ora, Intel e Apple Silicon in un build universale firmato e notarizzato.
