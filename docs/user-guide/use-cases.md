# Casi d'uso comuni

Sei scenari pratici che mostrano Goodboy mentre fa il suo lavoro: orchestrazione
fra provider, contesto condiviso, workflow a step, integrazioni e controllo
costi. Ogni caso parte da una situazione reale e arriva a un risultato.

## 1. Refactor di un'area di codice con un workflow a step

**Situazione.** Devi rifattorizzare il modulo di autenticazione. È un lavoro
multi-step: prima capisci lo stato attuale, poi disegni la soluzione, poi
implementi, poi fai review, poi apri la PR. Vuoi usare modelli diversi per ogni
fase — non ha senso pagare Opus per fare un grep.

**Cosa fai in Goodboy.**

1. Crea una sessione con goal "Rifattorizza il dominio autenticazione".
2. Dalla sidebar, **attach a workflow**. Scegli un preset (es.
   _scout → planner → implementer → reviewer_) o assemblane uno custom nel
   builder. Alternativa: descrivi a parole cosa vuoi ("scout l'area, poi pianifica,
   poi implementa, poi review") e Goodboy bozza i passi; li editi prima di
   attaccare.
3. Attaccando il workflow, Goodboy pre-spawna un agent per ogni step, ognuno con
   il kind e il modello giusti per il ruolo: il scout usa un modello cheap, il
   planner il migliore disponibile, l'implementer un modello mid, il reviewer di
   nuovo cheap.
4. Avvia il run. Il primo step (scout) parte; quando finisce, avanzando lo step
   il planner eredita il contesto condiviso della sessione — non il transcript del
   scout, ma gli slot (goal, file toccati, decisioni, domande aperte, ultimo
   summary).
5. Procedi fino al reviewer. L'ultimo step apre la PR.

![Workflow attaccato a una sessione: gli step in sequenza, ognuno con il suo agente e modello](images/07-workflow.png)

**Risultato.** Hai pagato il modello smart solo sulla fase che lo richiedeva, e
ogni agente è partito già briefato dal contesto condiviso invece di ripartire da
zero. Per il dettaglio di trigger mode e run vedi [Workflow](./workflow.md).

## 2. Switch di provider a metà task senza perdere il contesto

**Situazione.** Hai iniziato una sessione con Claude ma hai esaurito il cap
dell'abbonamento per questa finestra. Vuoi continuare con Cursor senza perdere
quello che l'agente aveva già capito.

**Cosa fai in Goodboy.**

1. Nella sessione, apri la chat dell'agent Claude e guarda il **pannello contesto**
   a destra: dopo ogni turn il summarizer ha popolato gli slot — goal, file
   toccati, decisioni prese, domande aperte, ultimo summary.
2. Se uno slot è sbagliato o incompleto, editalo a mano: è il tuo strumento di
   correzione quando gli agenti ci sbagliano.
3. Spawna un nuovo agent, scegli **Cursor** come provider e un modello.
4. Scrivi al nuovo agent. Il suo primo turn non è "chi mi spiega cosa stiamo
   facendo": Goodboy ricostruisce il turn dal contesto condiviso, non dalla
   session blob del vendor. L'agent Cursor parte già sapendo goal, decisioni e
   stato.

![Pannello contesto condiviso: slot popolati dopo ogni turn, editabili a mano](images/06-context-panel.png)

**Risultato.** Cambiato provider a metà lavoro senza amnesia. È il layer che fa
collaborare agent indipendenti sullo stesso goal senza contaminarsi i thread.
Vedi [Concetti → contesto condiviso](./concetti.md#contesto-condiviso).

## 3. Lavorare su una PR GitHub esistente

**Situazione.** Hai una PR in review con tre commenti non risolti. Vuoi
risolverli senza aprire quattro finestre.

**Prerequisito.** `gh` CLI autenticato, o un personal access token, collegato in
**Settings → GitHub**.

**Cosa fai in Goodboy.**

1. Dal footer apri **GitHub Studio**. Ogni PR in cui sei coinvolto appare in un
   inbox unico, bucketed per stato: draft, in review, approved, merged.
2. Apri la PR. In una sola vista hai: body, controlli di lifecycle (ready for
   review, merge, close), check CI, decisioni di review e commenti non risolti.
3. Per un commento che vuoi gestire a mano: rispondi tu direttamente.
4. Per un commento che vuoi delegare: passalo a un agent reviewer. L'agent
   consuma il commento nel contesto della sessione, lavora nel worktree giusto
   e propone la fix.

![GitHub Studio: inbox delle PR bucketed per stato, body e commenti in un'unica vista](images/09-github-studio.png)

**Risultato.** Tutto il ciclo di vita della PR in un posto, con la possibilità di
passare il lavoro sporco a un agent. La card GitHub si auto-aggiorna quando un
agent crea o aggiorna una PR. Vedi [Integrazioni → GitHub](./integrazioni.md#github).

## 4. Partire da un errore Sentry

**Situazione.** Sentry ha segnalato un errore in produzione. Vuoi iniziare a
debuggarlo con il contesto giusto già pronto.

**Prerequisito.** Integrazione Sentry connessa in **Settings → Sentry**.

**Cosa fai in Goodboy.**

1. Apri **Sentry Studio** dal footer.
2. Trova l'errore; clicca per avviare una sessione.
3. Goodboy crea la sessione con lo **stack trace già scritto nel goal** e il
   **branch già nominato** in modo coerente all'errore.
4. L'agent (kind: debugger) parte già briefato: non devi incollare nulla.

**Risultato.** Da errore a sessione di debug in un clic, con il contesto tecnico
già nel posto giusto. Vedi [Integrazioni → Sentry](./integrazioni.md#sentry).

> Se Sentry non è connesso, il flusso non è disponibile. Collega l'integrazione
> in Settings prima di usare questo caso d'uso.

## 5. Chiudere una issue Linear

**Situazione.** Hai una issue Linear assegnata. Vuoi partire a lavorarci con il
minimo setup manuale.

**Prerequisito.** Integrazione Linear connessa in **Settings → Linear**.

**Cosa fai in Goodboy.**

1. Apri **Linear Studio**. Le issue aperte assegnate a te sono bucketed per stato
   Linear.
2. Aprine una: il **goal è già scritto** a partire dalla issue, il **branch è già
   nominato**, e la PR collegata (se esiste) è riconosciuta.
3. Scegli **Start fresh** per un branch nuovo, oppure **Continue on PR** se hai
   già spippato una PR per quella issue: Goodboy riporta in vita lo stesso branch
   pronto per il prossimo round.
4. Clicca launch: la sessione parte con la issue taggata nel rail in alto.

**Risultato.** Dalla issue alla sessione con zero copia-incolla di titolo o
descrizione. Vedi [Integrazioni → Linear](./integrazioni.md#linear).

> Se Linear non è connesso, questo caso d'uso non è disponibile.

## 6. Tenere i costi sotto controllo

**Situazione.** Stai facendo parecchi turn in una sessione e vuoi evitare di
bruciare Opus su un one-liner o di sforare il budget mensile.

**Cosa fai in Goodboy.**

1. Ogni sessione mostra il **cost meter** in tempo reale: costo del turn corrente
   e totale di sessione, per provider e per modello.
2. Goodboy **nudge** prima di spendere Opus su un task banale: le operazioni
   ausiliarie (summary, branch name, planning, titoli agent, draft PR) girano di
   default sul modello cheap del provider predefinito — non su quello che stai
   usando per la conversazione.
3. Quando un provider hit 75% del budget, Goodboy **fallback** automatico al
   provider successivo nella priorità. Non devi interrompere a mano.

![Cost meter: costo live del turn e totale di sessione nella barra in alto](images/10-cost-meter.png)

**Risultato.** Vedi la spesa mentre succede e ricevi allarmi prima dei limiti,
non a fine mese. Per budget per-provider e per-session vedi
[Costi](./costi.md).
