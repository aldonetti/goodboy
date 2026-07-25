# Sessioni e agent

Come si gestisce il lavoro dentro una sessione: lifecycle, spawnare agent,
kind, modello/effort, next-actions.

## Lifecycle di una sessione

Una sessione ha uno stato tra: `wip` (work in progress), `waiting`, `blocked`,
`done`. Lo stato è visibile sulla card in board e nell'overview della sessione.
Cambia stato in base a cosa succede (un agent ha finito, sta aspettando un tuo
input, ha colpito un blocco) e lo puoi forzare a mano quando serve.

## Creare e riprendere una sessione

- **Nuova sessione** — dalla board del workspace, **New session**: scrivi il
  goal, scegli provider e modello, conferma. Goodboy crea worktree/branch e
  auto-spawna il primo agent.
- **Riprendere** — clicca una sessione esistente dalla board o dalla sidebar. Il
  contesto condiviso è lì com'era; la chat dell'ultimo agent attivo è aperta.
- **Da un'integrazione** — GitHub PR, issue Linear, MR GitLab, errore Sentry
  possono creare una sessione pre-configurata. Vedi [Integrazioni](./integrazioni.md).

## Agent dentro una sessione

Alla creazione c'è un agent. Puoi aggiungerne altri quando vuoi: sono thread di
chat indipendenti. Cambi agent cliccando; li rinomini inline. Ogni agent ha il
suo provider, modello, effort e verbosity.

**Importante:** gli agent non condividono la cronologia chat. Condividono il
contesto della sessione (pannello destro). Vedi
[Concetti → contesto condiviso](./concetti.md#contesto-condiviso).

## Kind di agent

Otto etichette di ruolo. Ognuna porta default di modello, effort ed eventuale
system prompt:

| Kind            | Cosa fa                                     |
| --------------- | ------------------------------------------- |
| **scout**       | esplora il problema, mappa il territorio    |
| **planner**     | disegna la soluzione, emette plan           |
| **implementer** | scrive il codice                            |
| **debugger**    | indaga e risolve un bug                     |
| **tester**      | scrive/valida test                          |
| **reviewer**    | fa review di codice, risolve commenti di PR |
| **docs**        | scrive documentazione                       |
| **generic**     | generico, nessun default di ruolo           |

Il kind è **inferito automaticamente** dal nome dell'agent o dal primo
messaggio utente. Puoi sovrascriverlo a mano dal menu kind dell'agent.

## Modello, effort, verbosity

Per ogni agent:

- **Modello** — scelto alla creazione o cambiato dopo. La lista dipende dal
  provider (per OpenRouter include i preferiti + la lista curata + il catalogo
  completo dopo la connessione).
- **Effort level** — quanto "impegno" il modello ci mette (es. alto per
  pianificazione, basso per compiti meccanici).
- **Verbosity** — quanto output producono le risposte.

I workflow pre-spawnano agent con kind/modello/effort già configurati per il
ruolo dello step. Vedi [Workflow](./workflow.md).

## Next-actions

Dopo ogni turn, sotto la chat appaiono **chip cliccabili** con l'azione
suggerita dal summarizer: **scout**, **plan** o **implement**. Un clic spawnano
un agent pre-configurato (kind, modello, effort e prompt iniziali giusti) e
parte già briefato dal contesto condiviso.

![Chat di un agente: next-actions chip sotto la conversazione](images/05-chat-agent.png)

Usale per mantenere il momentum senza setup manuale. Vedi anche
[Concetti → next-actions](./concetti.md#next-actions).
