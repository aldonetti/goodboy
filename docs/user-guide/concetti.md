# Concetti

Le cinque idee su cui poggia Goodboy. Capite queste, il resto del manuale è
diretto.

Per il "perché" di lungo rasso di questi concetti vedi [VISION](../../VISION.md).
Qui si parla di cosa sono e dove li trovi nell'UI.

## Workspace

Un **workspace** è un repository git che hai registrato in Goodboy. È il
contenitore più esterno: le sessioni vivono dentro un workspace. Puoi registrare
più repo e passare dall'uno all'altro dalla sidebar.

Dove lo trovi: sidebar a sinistra, selettore workspace in alto.

## Session

Una **session** è un contenitore per un **goal**. È l'unità di lavoro di
Goodboy. "Rifattorizza il dominio autenticazione" è una session. Ogni session ha:

- il suo **worktree git** e il suo **branch** (non lavora sul tuo working tree);
- il suo **budget**;
- il suo **contesto condiviso** (vedi sotto);
- un **lifecycle status**: `wip` (work in progress), `waiting`, `blocked`,
  `done`.

Una session ha sempre almeno un agent (auto-spawnato alla creazione). La board
mostra tutte le sessioni di un workspace raggruppate per stato.

![Overview di una sessione: cosa richiede la tua attenzione, attività, artefatti](images/04-session-overview.png)

Dove la trovi: la board del workspace, o cliccando una session nella sidebar.

## Agent

Un **agent** è un thread di chat indipendente dentro una session. Puoi spawnarne
quanti vuoi, cambiare tra loro cliccando, rinominarli inline. Ogni agent ha:

- un **provider** (Claude, Cursor, Codex, Gemini, OpenRouter);
- un **modello**;
- un **effort level** e una **verbosity**;
- un **kind** (etichetta di ruolo: vedi sotto).

Gli agent nella stessa session **non condividono la cronologia della chat**.
Condividono il contesto della sessione (pannello destro). È questo che li fa
collaborare senza contaminarsi i thread.

![Chat di un agente: la conversazione al centro, il contesto condiviso a destra](images/05-chat-agent.png)

### Agent kind

Otto etichette di ruolo che danno a un agent default di modello, effort ed
eventuale system prompt: **scout**, **planner**, **implementer**, **debugger**,
**tester**, **reviewer**, **docs**, **generic**. Il kind è inferito
automaticamente dal nome dell'agent o dal primo messaggio utente, oppure lo
imposti a mano dal menu kind. Per i dettagli vedi
[Sessioni e agent](./sessioni-agent.md#kind-di-agent).

## Contesto condiviso

Il **pannello di destra** di una sessione è il suo contesto condiviso. Non
appartiene a un agent, appartiene alla sessione. È fatto di **slot**:

- **goal** — cosa stiamo facendo;
- **file toccati** — su cui la sessione sta lavorando;
- **decisioni** — prese durante il lavoro;
- **domande aperte** — ancora irrisolte;
- **ultimo summary** — sinteso aggiornato dopo ogni turn.

Gli slot sono **synthetic**: il summarizer li popola da solo dopo ogni turn. Ma
sono anche **editabili a mano**: quando gli agenti ci sbagliano, correggi tu. Il
prossimo agent che entra nella sessione parte già briefato da questi slot.

Gli slot sono collassabili, renderizzati come markdown, e mantengono uno storico.

![Pannello contesto condiviso: slot popolati dopo ogni turn, editabili a mano](images/06-context-panel.png)

**Perché esiste.** È il layer che fa collaborare agent indipendenti sullo stesso
goal. Switch di provider a metà task, workflow a step con agent diversi: tutto
passa di qui. Vedi il [caso d'uso #2](./use-cases.md#2-switch-di-provider-a-metà-task-senza-perdere-il-contesto).

> Il contesto è una risorsa, non un dump. Meno slot rilevanti tieni, meglio
> lavorano gli agent.

## Plan

Un **plan** è un artefatto strutturato che un agent planner emette, avvolto in
marker `<<plan>>...<<plan>>`. Non resta sepolto nel transcript: diventa un
artefatto di prima classe della sessione, con un suo **lifecycle**:

- **active** — il plan è corrente;
- **consumed** — un agent lo ha usato per implementare;
- **superseded** — sostituito da un plan più recente.

La consumazione è tracciata. I plan si vedono in uno studio dedicato che li
renderizza come albero. Vedi [Workflow](./workflow.md) per come si incastrano con
i run, e il [caso d'uso #1](./use-cases.md#1-refactor-di-unarea-di-codice-con-un-workflow-a-step).

![Studio dei plan: render ad albero dei plan di una sessione](images/08-plans-studio.png)

## Next-actions

Dopo ogni turn di un agent, il summarizer inferisce cosa dovrebbe succedere dopo:
**scout** (esplora il problema), **plan** (disegna la soluzione), **implement**
(scrivi il codice). Queste appaiono come **chip cliccabili** sotto la chat. Un
clic spawnano un agent pre-configurato con il kind, il modello, l'effort e il
prompt iniziali giusti — mantenendo il momentum senza setup manuale.

![La board di Goodboy: tutte le sessioni del workspace in colonna](images/01-home-board.png)
