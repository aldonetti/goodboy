# Guida rapida

In 10 minuti: installi Goodboy, colleghi un provider, crei la prima sessione e
scrivi al primo agente.

## Requisiti

- **macOS** Intel o Apple Silicon.
- Un provider AI tra questi, già installato e autenticato sul tuo Mac:
  - **Anthropic (Claude)** — `npm i -g @anthropic-ai/claude-code` + `claude /login`
  - **Cursor** — `curl https://cursor.com/install -fsS | bash` + `cursor-agent login`
  - **OpenAI (Codex)** — `npm i -g @openai/codex` + `codex login`
  - **Google (Antigravity)** — `curl -fsSL https://antigravity.google/cli/install.sh | bash` + `agy login`
- Oppure una **chiave API OpenRouter** (pay-per-token, niente CLI da installare).

Per i dettagli di installazione di ogni CLI vedi la
[guida provider tecnica](../providers.md). Basta **un** provider per iniziare.

## 1. Installa Goodboy

**Homebrew (consigliato):**

```bash
brew install --cask akhayam99/tap/goodboy
```

**Oppure** scarica il `.dmg` dall'[ultima release](https://github.com/akhayam99/goodboy/releases/latest)
e trascina Goodboy in Applicazioni. Il build è firmato e notarizzato da Apple,
quindi si apre senza l'avviso "sviluppatore non identificato".

## 2. Primo avvio

Apri Goodboy da Applicazioni. La prima schermata è la **board**: la home che
mostra tutte le tue sessioni in colonna, raggruppate per stato (needs you,
running, in review, building, done).

![La board di Goodboy: tutte le sessioni del workspace in colonna, raggruppate per stato](images/01-home-board.png)

All'avvio la board è vuota — non hai ancora sessioni. In alto a sinistra trovi
il logo e i controlli globali; in basso a sinistra il footer con l'accesso a
**Providers** e integrazioni.

## 3. Aggiungi un workspace

Un **workspace** è un repository git registrato. Le sessioni vivono dentro un
workspace.

1. Clicca **Add workspace** (o segui il prompt di onboarding al primo avvio).
2. Scegli la cartella del tuo repo git sul disco.
3. Goodboy la registra e la mostra nella sidebar.

![Onboarding: scelta del percorso del repo da registrare come workspace](images/02-onboarding-workspace.png)

Puoi registrare più workspace e passare dall'uno all'altro dalla sidebar.

## 4. Collega un provider

1. Dal **footer** in basso a sinistra, apri **Providers**.
2. Trova il provider che hai installato al passo Requisiti.
3. Clicca **Connect**. Per i CLI si apre un terminale esterno per l'OAuth; segui
   il flusso e torna a Goodboy.
4. Clicca **refresh** nel pannello: l'identità (email/username) dell'account
   connesso appare accanto al provider.

![Pannello provider: stato di collegamento e identità di ogni provider](images/03-providers-panel.png)

Per OpenRouter niente OAuth: vai su **Settings → Providers → OpenRouter**,
incolla la chiave API e clicca **Save**. Lo stato passa a **Connected**.

Verifica sempre l'identità mostrata prima di iniziare una sessione: è l'account
che viene fatturato per ogni turn. Per cambiare account vedi
[Provider → multi-account](./provider.md#multi-account).

## 5. Crea la prima sessione

Una **session** è un contenitore per un goal: ha il suo worktree git, il suo
branch, il suo budget e il suo contesto condiviso. "Aggiungi validazione alla
form di login" è una sessione.

1. Dalla board del workspace, clicca **New session**.
2. Scrivi il goal in linguaggio naturale.
3. Scegli il provider (default: quello connesso) e il modello.
4. Conferma. Goodboy crea un worktree/branch dedicato e apre la sessione.

![Overview di una sessione: cosa richiede la tua attenzione, attività, artefatti](images/04-session-overview.png)

Alla creazione, Goodboy auto-spawna un primo **agent** (un thread di chat)
dentro la sessione. Puoi aggiungerne altri quando vuoi.

## 6. Scrivi all'agente

La sessione si apre sulla vista **overview**; naviga su **Chat** per parlare
con l'agente.

1. Scrivi il messaggio in basso e premi invio.
2. L'agente lavora nel worktree della sessione, può leggere e modificare file,
   aprire il tuo editor, creare commit.
3. Il pannello a destra è il **contesto condiviso** della sessione: goal, file
   toccati, decisioni, domande aperte, ultimo summary. Si popola da solo dopo
   ogni turn e lo puoi editare a mano.

![Chat di un agente: la conversazione al centro, il contesto condiviso a destra](images/05-chat-agent.png)

Il costo del turn appare in tempo reale nella barra in alto. Per approfondire il
pannello contesto e perché esiste, vedi [Concetti](./concetti.md).

## 7. Prossimi passi

- Vuoi scenari reali end-to-end? → [Casi d'uso comuni](./use-cases.md).
- Vuoi capire workspace/session/agent/context a fondo? → [Concetti](./concetti.md).
- Vuoi configurare un secondo provider o cambiare account? → [Provider](./provider.md).
