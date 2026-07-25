# Provider

Goodboy guida i CLI ufficiali dei provider localmente, sul tuo abbonamento
esistente. Non usa chiavi API metered (con una eccezione: OpenRouter). Questa
pagina è la prospettiva utente; per i dettagli tecnici di installazione e
troubleshooting vedi la [guida provider tecnica](../providers.md).

## Provider supportati

| Provider                 | Come si collega                                     | Cosa serve                          |
| ------------------------ | --------------------------------------------------- | ----------------------------------- |
| **Anthropic (Claude)**   | CLI `claude` + `claude /login`                      | Claude Max / Pro                    |
| **Cursor**               | CLI `cursor-agent` + `cursor-agent login`           | Cursor Pro                          |
| **OpenAI (Codex)**       | CLI `codex` + `codex login`                         | ChatGPT Plus / Pro / Business       |
| **Google (Antigravity)** | CLI `agy` + `agy login` (oppure `GEMINI_API_KEY`)   | Google AI Pro (o free con rate cap) |
| **OpenRouter**           | Chiave API in **Settings → Providers → OpenRouter** | Chiave API pay-per-token            |

## Collegare un provider dall'UI

1. Dal **footer** in basso a sinistra, apri **Providers**.
2. Clicca **Connect** sul provider che hai installato.
3. Per i CLI si apre un terminale esterno per l'OAuth: segui il flusso nel
   terminale e nel browser.
4. Torna a Goodboy e clicca **refresh**: l'identità (email o username)
   dell'account connesso appare accanto al provider.

![Pannello provider: stato di collegamento e identità di ogni provider](images/03-providers-panel.png)

Per **OpenRouter** non c'è OAuth: vai su **Settings → Providers → OpenRouter**,
incolla la chiave API, clicca **Save**. La chiave finisce nel keychain di sistema
via `secret_set`. In alternativa imposta la variabile d'ambiente
`OPENROUTER_API_KEY` prima di lanciare Goodboy: l'env var ha precedenza sulla
chiave nel keychain.

### Modelli preferiti (OpenRouter)

Dopo aver connesso OpenRouter, in **Settings → Providers → OpenRouter →
Favorite Models** puoi selezionare i tuoi modelli preferiti. Appaiono in cima al
selettore modelli nella chat, insieme alla lista curata predefinita. Clicca
l'icona a stella per aggiungerne uno. I preferiti si salvano automaticamente e
persistono tra riavvii.

## Multi-account

Una configurazione comune: Claude Pro su `personal@example.com` e Claude Team
su `work@example.com`. Ogni sessione Goodboy usa un'identità attiva per
provider.

**Provider Studio** (footer → Providers) mostra l'identità autenticata per ogni
CLI. Verificala prima di iniziare una sessione: è l'account fatturato per ogni
turn.

### Come cambiare account

1. Apri **Provider Studio** dal footer.
2. Clicca **disconnect** accanto al provider da cambiare.
3. Completa il logout nel terminale che si apre.
4. Clicca **connect** per lo stesso provider.
5. Fai login con l'account desiderato nel terminale / browser.
6. Clicca **refresh** nel pannello: l'identità si aggiorna.

## Defaults e task models

In **Provider Studio → Configuration** trovi i **Defaults** del workspace:

- **Default provider** — il provider su cui partono le nuove sessioni. Solo
  provider connessi sono selezionabili.
- **Task models** — quale provider e modello fanno le operazioni ausiliarie:
  summary, branch name, planning, titoli agent, draft PR/MR. Ogni riga defaulta
  a **Auto** (il modello più economico del provider predefinito); scegliere un
  provider + modello concreto pinna quell'operazione su quello. Le preferenze
  persistono per workspace.

I turn di chat non sono influenzati dai task models: continuano a seguire
l'override per-agent e il default di sessione.

## Routing e fallback

- Task rapido → modello cheap. Architettura complessa → miglior modello
  disponibile.
- Ogni step di un workflow sceglie il modello in automatico per ruolo, tier e
  costo; un pin esplicito sovrascrive la scelta automatica.
- Quando un provider hit 75% del budget → fallback al provider successivo nella
  priorità. Vedi [Costi](./costi.md) per i dettagli del budget.

## Disconnettere un provider

- **CLI**: clicca **Disconnect** nel pannello. Si apre il terminale con il
  comando di logout (es. `claude /logout`); completalo.
- **OpenRouter**: **Disconnect** rimuove la chiave dal keychain. Re-imposta
  l'env var per riattivare.
