# Costi

Goodboy misura ogni interazione e ti mostra la spesa in tempo reale. Tutto è
calcolato e salvato localmente: niente viene trasmesso.

## Cost meter

Ogni sessione mostra il costo mentre succede:

- **costo del turn corrente** — input/output token del turn e stima costo;
- **totale di sessione** — spesa accumulata della sessione;
- **breakdown per provider e per modello**.

![Cost meter: costo live del turn e totale di sessione nella barra in alto](images/10-cost-meter.png)

La barra in alto roll-uppa anche "cosa richiede la tua attenzione", "cosa sta
girando" e la spesa di oggi.

## Come si stimano i costi

- Per i **CLI** (Claude, Cursor, Codex, Gemini): Goodboy usa il cap del tuo
  abbonamento. I token vengono contati dove il CLI li espone; dove non sono
  disponibili in modalità headless, il costo è stimato dal pricing per-token del
  modello.
- Per **OpenRouter**: pay-per-token reale, con il pricing per-modello recuperato
  dal catalogo OpenRouter dopo la connessione.

## Budget

- **Per-provider, mensile** — un cap mensile per provider. Alert visivi prima di
  raggiungere il limite.
- **Per-session, soft cap** — un soft cap per sessione. Buono per evitare che
  una sessione esploda.

## Routing e fallback

- **Task rapido → modello cheap. Architettura complessa → miglior modello
  disponibile.** Il routing è automatico.
- **Ogni step di un workflow** sceglie il modello per ruolo, tier e costo; un
  pin esplicito sovrascrive.
- **Fallback al 75%:** quando un provider hit 75% del suo budget, Goodboy
  passa al provider successivo nella priorità. Non devi interrompere a mano.

## Task models (operazioni ausiliarie)

Le operazioni ausiliarie — summary, branch name, planning, titoli agent, draft
PR/MR — girano di default sul **modello cheap del provider predefinito**, non sul
modello che stai usando per la conversazione. È il "nudge" che ti evita di
bruciare Opus per generare un branch name. Puoi pinmare ogni operazione su un
provider + modello concreto in **Provider Studio → Configuration → Task
models**. Vedi [Provider → defaults](./provider.md#defaults-e-task-models).

## Telemetria e metriche

- **Token usage** per request, session, provider, modello.
- **Costo stimato** con totale di corsa per session.
- **Metriche di lifecycle** di session: start, reset, superamento soglia, switch
  provider, end.

Tutto calcolato e salvato localmente. Niente telemetry, niente analytics,
niente tracking.

Vedi il [caso d'uso #6](./use-cases.md#6-tenere-i-costi-sotto-controllo).
