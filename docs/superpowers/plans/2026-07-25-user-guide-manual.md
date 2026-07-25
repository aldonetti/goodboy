# Manuale d'uso Goodboy — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Creare una cartella `docs/user-guide/` con un manuale d'uso in italiano per l'utente finale di Goodboy: prima una guida rapida con casi d'uso pratici (Phase 1, deliverable prioritario), poi un manuale completo di riferimento (Phase 2).

**Architecture:** Documentazione Markdown pura sotto `docs/user-guide/`, con sottocartella `images/` per gli screenshot reali catturati avviando l'app in dev mode (`pnpm tauri:dev`). Ogni file ha una responsabilità singola e si collega agli altri tramite un indice `README.md`. Il manuale si appoggia ai fatti già documentati nei contributor-doc (`docs/providers.md`, `VISION.md`) con collegamenti invece di duplicarli, ma è scritto per l'utente finale (non per il contributor): niente jargon di codice, focus su "cosa clicco e perché".

**Tech Stack:** Markdown, screenshot PNG via `screencapture` (macOS), anteprima Markdown renderer di VS Code/GitHub, link-check con `markdown-link-check` o grep manuale.

## Global Constraints

- **Lingua: italiano** per tutto il manuale (titoli, corpo, didascalie). I nomi dei pulsanti/menu dell'app restano in inglese così come appaiono nell'UI (es. "Connect", "Provider Studio").
- **Audience: utente finale**, non contributor. Niente riferimenti a codice, tipi, nomi di file o cartelle interne a meno che non serva per un troubleshooting avanzato.
- **Posizione: `docs/user-guide/`** con sottocartella `images/`.
- **Screenshot reali** catturati dall'app in dev mode. Nome file kebab-case, formato PNG, salvati in `docs/user-guide/images/`. Ogni screenshot ha una didascalia che dice cosa mostrare.
- **Single source of truth:** non duplicare fatti già in `docs/providers.md` o `VISION.md` — collega. Il manuale possiede solo la prospettiva "come si usa".
- **Tono:** allineato a `docs/tone-of-voice.md` — diretto, concreto, niente marketing.
- **Niente dati sensibili** negli screenshot (nascondere API key, email reali, token). Per gli account usare `personal@example.com` / `work@example.com`.
- **Commits frequenti** al termine di ogni task, messaggio in inglese con scope `docs(user-guide):`.

## File Structure

```
docs/user-guide/
├── README.md              # Indice del manuale + come usarlo
├── quick-start.md         # Phase 1: installazione, primo avvio, primo task
├── use-cases.md           # Phase 1: casi d'uso pratici end-to-end
├── concetti.md            # Phase 2: workspace/session/agent/context/plan
├── provider.md            # Phase 2: configurazione provider e multi-account
├── sessioni-agent.md      # Phase 2: lifecycle, next-actions, agent kind
├── workflow.md            # Phase 2: workflow e run
├── integrazioni.md        # Phase 2: GitHub/Linear/GitLab/Sentry studio
├── costi.md               # Phase 2: cost meter, budget, routing
├── skills.md              # Phase 2: skill locali
├── impostazioni.md        # Phase 2: settings + troubleshooting
└── images/
    ├── 01-home-board.png
    ├── 02-onboarding-workspace.png
    ├── 03-providers-panel.png
    ├── 04-session-overview.png
    ├── 05-chat-agent.png
    ├── 06-context-panel.png
    ├── 07-workflow.png
    ├── 08-plans-studio.png
    ├── 09-github-studio.png
    ├── 10-cost-meter.png
    └── ... (altri per casi d'uso)
```

Ogni file è autonomo: può essere letto senza gli altri. L'indice li mette in ordine di lettura suggerito.

---

# Phase 1 — Guida rapida + casi d'uso (priorità)

### Task 1: Scaffold cartella + indice

**Files:**

- Create: `docs/user-guide/README.md`
- Create: `docs/user-guide/images/.gitkeep`

**Interfaces:**

- Produces: `docs/user-guide/README.md` (indice a cui i file successivi si agganciano; le sezioni Phase 2 sono elencate ma segnate "prossimamente" fino al Task 14).

- [ ] **Step 1: Creare la struttura**

```bash
mkdir -p docs/user-guide/images
touch docs/user-guide/images/.gitkeep
```

- [ ] **Step 2: Scrivere l'indice `README.md`**

Contenuto minimo: titolo "Manuale d'uso di Goodboy", una riga di intro ("Goodboy è un'area di lavoro locale che orchestrena i tuoi agenti AI di coding…"), sezione "Per iniziare" con link a `quick-start.md`, sezione "Casi d'uso comuni" con link a `use-cases.md`, sezione "Riferimento completo" con i link della Phase 2 (`concetti.md`, `provider.md`, `sessioni-agent.md`, `workflow.md`, `integrazioni.md`, `costi.md`, `skills.md`, `impostazioni.md`) — i file Phase 2 vengono creati dopo, per ora il link punta al file (anche se ancora non esiste; si completano in Phase 2). Nota in cima: "La guida rapida e i casi d'uso sono pronti; il riferimento completo è in costruzione."

- [ ] **Step 3: Verificare che il markdown renderizzi senza errori**

```bash
# link interni puntano a file che esistano o che saranno creati in Phase 2;
# per ora verify solo che README.md esista e sia markdown valido
test -f docs/user-guide/README.md && echo OK
```

- [ ] **Step 4: Commit**

```bash
git add docs/user-guide/README.md docs/user-guide/images/.gitkeep
git commit -m "docs(user-guide): scaffold user guide folder and index"
```

---

### Task 2: Avviare l'app e catturare gli screenshot di base

**Files:**

- Create: `docs/user-guide/images/01-home-board.png`
- Create: `docs/user-guide/images/02-onboarding-workspace.png`
- Create: `docs/user-guide/images/03-providers-panel.png`
- Create: `docs/user-guide/images/04-session-overview.png`
- Create: `docs/user-guide/images/05-chat-agent.png`
- Create: `docs/user-guide/images/06-context-panel.png`
- Create: `docs/user-guide/images/10-cost-meter.png`

**Interfaces:**

- Produces: l'insieme di PNG che i task successivi (quick-start, use-cases, manuale) referenziano con `![didascalia](images/NN-nome.png)`.

**Prerequisiti verificati:** Node 22, pnpm 10, cargo 1.96 presenti; `node_modules` installato; build Rust già esistente in `apps/desktop/src-tauri/target`.

- [ ] **Step 1: Avviare l'app in dev mode (background)**

```bash
. "$HOME/.cargo/env"
pnpm tauri:dev > /tmp/goodboy-dev.log 2>&1 &
```

Verificare che la finestra si apra: cercare "Running" o "VITE ready" nel log. Prima compilazione se il target è cambiato: qualche minuto. Attendere fino a vedere la finestra di Goodboy.

- [ ] **Step 2: Registrare un workspace demo per popolare la board**

Nell'app: seguire l'onboarding per aggiungere il repo Goodboy stesso come workspace (permette di mostrare board, sessioni, ecc. con dati reali). Catturare `02-onboarding-workspace.png` nel momento della scelta del percorso repo.

```bash
screencapture -i docs/user-guide/images/02-onboarding-workspace.png
# -i: selezione finestra; cliccare la finestra di Goodboy
```

- [ ] **Step 3: Catturare la home board**

Con il workspace registrato e nessuna sessione, catturare la board vuota/parziale.

```bash
# porta Goodboy in primo piano e cattura la sua finestra
osascript -e 'tell application "System Events" to set frontmost of first process whose name contains "goodboy" to true'
screencapture -i docs/user-guide/images/01-home-board.png
```

- [ ] **Step 4: Catturare il pannello provider**

Nell'app: footer → Providers. Catturare `03-providers-panel.png`. Se nessun provider è connesso, va bene lo stesso (mostra gli stati "not connected"). Nascondere eventuali email reali.

```bash
screencapture -i docs/user-guide/images/03-providers-panel.png
```

- [ ] **Step 5: Catturare overview session, chat, context, cost meter**

Creare una sessione di esempio ("Aggiungi validazione form di login") per avere contenuti visibili. Dentro la sessione catturare:

- `04-session-overview.png` — vista overview della sessione
- `05-chat-agent.png` — vista chat di un agent
- `06-context-panel.png` — pannello di destra con gli slot di context
- `10-cost-meter.png` — barra costi in alto / stato sessione

```bash
screencapture -i docs/user-guide/images/04-session-overview.png
screencapture -i docs/user-guide/images/05-chat-agent.png
screencapture -i docs/user-guide/images/06-context-panel.png
screencapture -i docs/user-guide/images/10-cost-meter.png
```

- [ ] **Step 6: Verificare gli screenshot**

```bash
ls -la docs/user-guide/images/*.png
# ogni file > 10KB; nessun file vuoto
```

- [ ] **Step 7: Commit**

```bash
git add docs/user-guide/images/
git commit -m "docs(user-guide): capture base screenshots from dev app"
```

**Nota:** se la cattura di una specifica schermata richiede dati non disponibili (es. PR reale, errore Sentry), lasciare un segnaposto e catturarlo nel task del caso d'uso corrispondente (Task 4) o in Phase 2. Non bloccare il resto.

---

### Task 3: Guida rapida (`quick-start.md`)

**Files:**

- Create: `docs/user-guide/quick-start.md`

**Interfaces:**

- Consumes: screenshot `01-home-board.png`, `02-onboarding-workspace.png`, `03-providers-panel.png`, `04-session-overview.png`, `05-chat-agent.png` da Task 2.
- Produces: `quick-start.md` linkato dall'indice (Task 1).

- [ ] **Step 1: Scrivere la guida rapida**

Struttura (in italiano):

1. **Requisiti** — macOS (Intel/Apple Silicon), uno dei CLI tra Claude/Cursor/Codex/Antigravity installato, oppure una chiave OpenRouter. Link a `docs/providers.md` per i dettagli di installazione dei CLI.
2. **Installazione di Goodboy** — Homebrew (`brew install --cask akhayam99/tap/goodboy`) o DMG dal release. Screenshot non necessario qui.
3. **Primo avvio** — cosa appare. Screenshot `01-home-board.png` con didascalia "La home di Goodboy: la board delle sessioni".
4. **Aggiungi un workspace** — passi per registrare un repo git. Screenshot `02-onboarding-workspace.png`.
5. **Collega un provider** — footer → Providers → Connect su un CLI installato. Screenshot `03-providers-panel.png`. Nota: basta un provider per iniziare.
6. **Crea la prima sessione** — "New session", dai un goal, scegli provider/modello. Screenshot `04-session-overview.png`.
7. **Scrivi all'agent** — la chat, invia il primo messaggio. Screenshot `05-chat-agent.png`. Menzione breve del pannello context a destra (link a `concetti.md` per approfondimento).
8. **Prossimi passi** — link a `use-cases.md` per scenari reali.

- [ ] **Step 2: Verificare link e immagini**

```bash
# ogni path immagini referenziato deve esistere
grep -oE 'images/[0-9A-Za-z_-]+\.png' docs/user-guide/quick-start.md | while read p; do test -f "docs/user-guide/$p" || echo "MISSING $p"; done
```

Expected: nessun MISSING.

- [ ] **Step 3: Commit**

```bash
git add docs/user-guide/quick-start.md
git commit -m "docs(user-guide): add quick start guide"
```

---

### Task 4: Casi d'uso pratici (`use-cases.md`)

**Files:**

- Create: `docs/user-guide/use-cases.md`
- Create (se non già catturati): `docs/user-guide/images/07-workflow.png`, `docs/user-guide/images/08-plans-studio.png`, `docs/user-guide/images/09-github-studio.png`

**Interfaces:**

- Consumes: screenshot di base da Task 2 + screenshot aggiuntivi catturati in Step 1.
- Produces: `use-cases.md` con 6 scenari end-to-end linkato dall'indice.

- [ ] **Step 1: Catturare gli screenshot aggiuntivi necessari**

L'app è ancora in dev (Task 2). Per ogni schermata non ancora catturata, navigare e catturare:

- `07-workflow.png` — sidebar → attach workflow, vista builder/preset
- `08-plans-studio.png` — studio dei plan (se una sessione ha prodotto un plan; altrimenti catturare il vuoto con didascalia)
- `09-github-studio.png` — footer → GitHub (richiede `gh` autenticato; se non disponibile, catturare la vista di collegamento e notarlo)

```bash
screencapture -i docs/user-guide/images/07-workflow.png
screencapture -i docs/user-guide/images/08-plans-studio.png
screencapture -i docs/user-guide/images/09-github-studio.png
```

- [ ] **Step 2: Scrivere i casi d'uso**

Sei scenari plausibili, ognuno con: situazione iniziale, passi in Goodboy, risultato atteso. Ogni caso linka lo screenshot pertinente.

1. **Refactor di un'area di codice con workflow a step** — attacca un workflow "scout → planner → implementer → reviewer", vedi gli agent pre-spawnati, avanza gli step. Screenshot `07-workflow.png`. Mostra come ogni step usa un modello diverso (cheap per scout, smart per planner).
2. **Switch di provider a metà task senza perdere contesto** — inizia con Claude, il contesto condiviso si popola, passa a Cursor/Codex, l'agent nuovo parte già briefato. Evidenziare il pannello context (`06-context-panel.png`).
3. **Lavorare su una PR GitHub esistente** — GitHub Studio, apri una PR in review, leggi commenti non risolti, passa un commento a un agent reviewer per risolverlo. Screenshot `09-github-studio.png`.
4. **Partire da un errore Sentry** — Sentry Studio: un errore diventa sessione con stack trace già nel goal e branch nominato. (Se Sentry non connesso, descrivere il flusso e notare il prerequisito.)
5. **Chiudere una issue Linear** — Linear Studio: issue assegnata → goal già scritto, branch nominato, "Continue on PR" se esiste già una PR. (Prerequisito: integrazione Linear connessa.)
6. **Tenere i costi sotto controllo** — cost meter durante una sessione, nudge prima di bruciare Opus su un task banale, fallback provider al 75% del budget. Screenshot `10-cost-meter.png`. Link a `costi.md` per dettagli.

- [ ] **Step 3: Verificare link e immagini**

```bash
grep -oE 'images/[0-9A-Za-z_-]+\.png' docs/user-guide/use-cases.md | while read p; do test -f "docs/user-guide/$p" || echo "MISSING $p"; done
```

Expected: nessun MISSING (o solo file esplicitamente segnaposto, notati nel testo).

- [ ] **Step 4: Commit**

```bash
git add docs/user-guide/use-cases.md docs/user-guide/images/
git commit -m "docs(user-guide): add practical use cases"
```

---

### Task 5: Verifica Phase 1 + arresto app + aggiornamento indice

**Files:**

- Modify: `docs/user-guide/README.md` (rimuovere nota "in costruzione" per la parte Phase 1; tenere per Phase 2)

- [ ] **Step 1: Arrestare l'app dev**

```bash
pkill -f "tauri:dev" || true
pkill -f "cargo" || true
```

- [ ] **Step 2: Verificare coerenza indice ↔ file esistenti**

```bash
for f in quick-start.md use-cases.md; do test -f "docs/user-guide/$f" && echo "OK $f" || echo "MISSING $f"; done
ls docs/user-guide/images/*.png | wc -l
```

- [ ] **Step 3: Aggiornare l'indice**

In `docs/user-guide/README.md`: confermare che "Per iniziare" → `quick-start.md` e "Casi d'uso comuni" → `use-cases.md` sono pronti. La sezione "Riferimento completo" resta elencata con nota "in arrivo".

- [ ] **Step 4: Commit**

```bash
git add docs/user-guide/README.md
git commit -m "docs(user-guide): finalize phase 1 index"
```

---

# Phase 2 — Manuale completo di riferimento

> Eseguire dopo aver completato la Phase 1. L'app dev può essere riavviata al bisogno per catturare screenshot aggiuntivi.

### Task 6: Concetti (`concetti.md`)

**Files:**

- Create: `docs/user-guide/concetti.md`

**Interfaces:**

- Consumes: `VISION.md` (fonte dei concetti; collega, non duplicare), screenshot `01`, `04`, `06`.

- [ ] **Step 1: Scrivere la panoramica concetti**

Sezioni: workspace (repo registrato), session (contenitore di un goal con worktree/branch/budget proprio), agent (thread di chat indipendente con kind/modello/effort), shared context (pannello destro con slot: goal, file toccati, decisioni, domande aperte, ultimo summary — popolati automaticamente ed editabili), plan (artefatto strutturato con lifecycle active/consumed/superseded), next-actions (chip cliccabili dopo ogni turn). Per ognuno: cos'è, dove lo trovi nell'UI, cosa ci fai. Screenshot `01-home-board.png`, `04-session-overview.png`, `06-context-panel.png`. Link a `VISION.md` per "il perché".

- [ ] **Step 2: Verifica immagini + commit**

```bash
grep -oE 'images/[0-9A-Za-z_-]+\.png' docs/user-guide/concetti.md | while read p; do test -f "docs/user-guide/$p" || echo "MISSING $p"; done
git add docs/user-guide/concetti.md
git commit -m "docs(user-guide): add concepts reference"
```

---

### Task 7: Provider (`provider.md`)

**Files:**

- Create: `docs/user-guide/provider.md`

- [ ] **Step 1: Scrivere la guida provider per l'utente**

Non duplicare `docs/providers.md` (che è la fonte tecnica). Prospettiva utente: come si collega ogni provider dall'UI (Settings → Providers → Connect), cosa serve (abbonamento/CLI/API key per OpenRouter), multi-account (come cambiare account: disconnect → login → refresh), defaults (provider predefinito e task models in Configuration). Tabella sintetica dei provider con requisito abbonamento. Screenshot `03-providers-panel.png`. Link a `docs/providers.md` per troubleshooting avanzato e dettagli CLI.

- [ ] **Step 2: Verifica + commit**

```bash
grep -oE '\]\([^)]+\)' docs/user-guide/provider.md  # controlla link a docs/providers.md
git add docs/user-guide/provider.md
git commit -m "docs(user-guide): add provider setup reference"
```

---

### Task 8: Sessioni e agent (`sessioni-agent.md`)

**Files:**

- Create: `docs/user-guide/sessioni-agent.md`

- [ ] **Step 1: Scrivere riferimento sessioni/agent**

Sezioni: lifecycle session (wip/waiting/blocked/done), creare/riprendere/chiudere una sessione, spawnare agent aggiuntivi, kind di agent (scout/planner/implementer/debugger/tester/reviewer/docs/generic — cosa fa ognuno e quando usarlo), modello/effort/verbosity per agent, next-actions chip, rinominare agent. Screenshot `05-chat-agent.png`, `04-session-overview.png`.

- [ ] **Step 2: Verifica + commit**

```bash
test -f docs/user-guide/sessioni-agent.md && echo OK
git add docs/user-guide/sessioni-agent.md
git commit -m "docs(user-guide): add sessions and agents reference"
```

---

### Task 9: Workflow (`workflow.md`)

**Files:**

- Create: `docs/user-guide/workflow.md`

- [ ] **Step 1: Scrivere riferimento workflow**

Cosa sono, preset vs builder custom, run come istanze, trigger mode (run on attach / manuale / chain), draft natural-language, come ogni step sceglie modello per ruolo/tier/costo, pin esplicito. Screenshot `07-workflow.png`. Caso d'uso breve inline (link al caso d'uso #1 di `use-cases.md` per il full scenario).

- [ ] **Step 2: Verifica + commit**

```bash
test -f docs/user-guide/workflow.md && echo OK
git add docs/user-guide/workflow.md
git commit -m "docs(user-guide): add workflow reference"
```

---

### Task 10: Integrazioni (`integrazioni.md`)

**Files:**

- Create: `docs/user-guide/integrazioni.md`
- Create (se necessario): screenshot aggiuntivi per Linear/GitLab/Sentry se catturabili

- [ ] **Step 1: Scrivere riferimento integrazioni**

GitHub Studio, Linear Studio, GitLab MR/issue, Sentry error → session. Per ognuno: come si collega (token/CLI), cosa si vede, azioni disponibili (aprire PR, passare un commento a un agent, "Continue on PR"). Screenshot `09-github-studio.png`. Notare prerequisiti (es. `gh` autenticato, token Linear). Link ai casi d'uso #3/#4/#5 di `use-cases.md`.

- [ ] **Step 2: Verifica + commit**

```bash
test -f docs/user-guide/integrazioni.md && echo OK
git add docs/user-guide/integrazioni.md
git commit -m "docs(user-guide): add integrations reference"
```

---

### Task 11: Costi (`costi.md`)

**Files:**

- Create: `docs/user-guide/costi.md`

- [ ] **Step 1: Scrivere riferimento costi**

Cost meter (cosa mostra, dove), routing e fallback al 75% del budget, budget per-provider mensile e per-session soft cap, allarmi visivi, task models (operazioni ausiliarie su modello cheap). Screenshot `10-cost-meter.png`. Nota: tutto calcolato localmente, niente telemetria.

- [ ] **Step 2: Verifica + commit**

```bash
test -f docs/user-guide/costi.md && echo OK
git add docs/user-guide/costi.md
git commit -m "docs(user-guide): add cost and budget reference"
```

---

### Task 12: Skills (`skills.md`)

**Files:**

- Create: `docs/user-guide/skills.md`

- [ ] **Step 1: Scrivere riferimento skill**

Cosa sono, dove vivono (`<workspace>/.kay/skills/*.md` o `<workspace>/.claude/skills/<name>/SKILL.md`), come si invocano in chat (`/skill-name`), per-workspace non globali, agnostiche rispetto al provider. Esempio pratico: creare una skill "branch-naming" markdown e invocarla.

- [ ] **Step 2: Verifica + commit**

```bash
test -f docs/user-guide/skills.md && echo OK
git add docs/user-guide/skills.md
git commit -m "docs(user-guide): add skills reference"
```

---

### Task 13: Impostazioni + troubleshooting (`impostazioni.md`)

**Files:**

- Create: `docs/user-guide/impostazioni.md`

- [ ] **Step 1: Scrivere impostazioni + troubleshooting**

Sezioni: pannello Settings (cosa si configura), aggiornamenti automatici ("Restart to update"), bypass permissions mode (cosa significa, quando serve — usato da OpenRouter `bash` tool e codex `--dangerously-bypass-approvals`), troubleshooting utente (CLI non rilevato → PATH; OAuth non si apre → login manuale nel terminale; rate limit abbonamento → attesa reset; account sbagliato → switch; key OpenRouter non valida → disconnect + nuova key). Per i dettagli tecnici link a `docs/providers.md` sezione Troubleshooting.

- [ ] **Step 2: Verifica + commit**

```bash
test -f docs/user-guide/impostazioni.md && echo OK
git add docs/user-guide/impostazioni.md
git commit -m "docs(user-guide): add settings and troubleshooting reference"
```

---

### Task 14: Finalizzare indice + registry docs

**Files:**

- Modify: `docs/user-guide/README.md` (rimuovere nota "in arrivo", ordinare sezione riferimento)
- Modify: `docs/README.md` (aggiungere la cartella user-guide al registry, sezione dedicata "User guide")

- [ ] **Step 1: Completare l'indice user-guide**

In `docs/user-guide/README.md`: rimuovere ogni nota "in costruzione"/"in arrivo", elencare tutti i file con una riga di descrizione ciascuno, in ordine di lettura suggerito (quick-start → casi d'uso → concetti → provider → sessioni-agent → workflow → integrazioni → costi → skills → impostazioni).

- [ ] **Step 2: Registrare la user-guide nel docs hub**

In `docs/README.md` aggiungere una sezione "User guide (end-user)" con link a `user-guide/README.md` e una riga di scopo. Nota: la user-guide è orientata all'utente finale, non entra nel role-matrix dei contributor ma va registrata come documento.

- [ ] **Step 3: Verifica finale di tutti i link**

```bash
# ogni link interno a file .md del manuale deve puntare a un file esistente
for f in docs/user-guide/*.md; do
  grep -oE '\]\(([A-Za-z0-9_./-]+\.md)\)' "$f" | grep -v '^](http' | sed -E 's/\]\(//; s/\)//' | while read l; do
    base=$(dirname "$f")
    test -f "$base/$l" || echo "BROKEN $f -> $l"
  done
done
# nessun BROKEN
```

- [ ] **Step 4: Commit finale**

```bash
git add docs/user-guide/README.md docs/README.md
git commit -m "docs(user-guide): finalize full user manual and register in docs hub"
```

---

## Self-Review

**Spec coverage:**

- "crea una cartella di documentazione" → Task 1 (scaffold) ✓
- "manuale d'uso che spieghi come usare il software" → quick-start (Task 3) + manuale completo Phase 2 (Task 6–13) ✓
- "se riesci aggiungi screenshot" → Task 2 + Step 1 di Task 4, cattura reale da app dev ✓
- "analizza cosa fa il codice / controlla .md con descrizioni" → fatto in fase di analisi; i fatti sono riportati nei file e linkati alle fonte esistenti senza duplicare ✓
- "casi d'uso pratici/plausibili" → Task 4, sei scenari end-to-end ✓
- "fai tutte le domande all'inizio" → fatto prima di scrivere il piano ✓
- "guida rapida con casi d'uso prima e manuale completo poi" → Phase 1 (Task 1–5) prima, Phase 2 (Task 6–14) dopo ✓

**Placeholder scan:** nessun "TBD"/"TODO"/"add appropriate" nei task. Le uniche note "segnaposto" riguardano screenshot che richiedono dati reali non disponibili (Sentry/Linear/GitLab senza integrazione connessa) — ogni occorrenza è gestita con un'istruzione esplicita (notare il prerequisito nel testo) e non blocca il resto.

**Type consistency:** i nomi dei file screenshot (`01-home-board.png` … `10-cost-meter.png`) e dei file markdown sono coerenti tra Task 1, 2, 3, 4, 6–14. I link dell'indice (Task 1/14) matchano i file creati nei Task 3, 4, 6–13.

**Rischi residui:**

- La cattura screenshot dipende dall'app dev che si avvia correttamente e dai dati disponibili (workspace, provider, integrazioni). Task 2 Step 7 e Task 4 gestiscono i casi in cui uno screenshot non è catturabile con segnaposto esplicito.
- `screencapture -i` richiede interazione (selezione finestra). In esecuzione subagent potrebbe non funzionare; per i task di cattura conviene l'esecuzione inline (me che navigo l'app) o la cooperazione con l'utente.
