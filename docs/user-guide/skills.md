# Skill

Le **skill** sono file Markdown con frontmatter che vivono nel workspace e
automatizzano i task ripetibili. Sono per-workspace (non globali) e agnostiche
rispetto al provider: funzionano con qualunque CLI collegato.

> Se l'hai fatto due volte, fanne una skill.

## Dove vivono

Goodboy scopre le skill da:

- `<workspace>/.kay/skills/*.md` — file singoli;
- `<workspace>/.claude/skills/<name>/SKILL.md` — skill in cartella.

Non sono globalhe: ogni workspace ha le sue.

## Come si invocano

In chat, digita `/skill-name`. La skill viene parseata dal skill registry ed
eseguita attraverso qualunque provider connesso. Non sei bloccato nell'ecosistema
di un singolo provider AI.

## Creare una skill

Esempio pratico: una skill che genera un branch name coerente dal goal della
sessione.

1. Crea la cartella della skill nel workspace:

```bash
mkdir -p .claude/skills/branch-naming
```

2. Scrivi `.claude/skills/branch-naming/SKILL.md`:

```markdown
---
name: branch-naming
description: Genera un nome di branch kebab-case dal goal corrente della sessione
---

Leggi il goal dalla sessione e proponi un nome di branch nel formato
`<tipo>/<breve-descrizione>` dove tipo è feat, fix, refactor, docs o chore.
Restituisci solo il nome del branch, nient'altro.
```

3. In chat in Goodboy: `/branch-naming`. L'agent esegue la skill sul contesto
   della sessione e restituisce il nome del branch.

## Quando vale la pena

- task che ripeti spesso (branch naming, generazione di commit message, summary
  di review, boilerplate di file);
- istruzioni che vuoi dare sempre uguali senza riscriverle;
- convenzioni di team che vuoi rendere replicabili.

Per la filosofia "automate the repeatable" vedi [VISION](../../VISION.md).
