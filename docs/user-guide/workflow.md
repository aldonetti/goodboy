# Workflow

Un **workflow** è una sequenza riutilizzabile di step. Serve per i lavori
multi-step dove vuoi modelli diversi per fase: scout con un modello cheap,
planner con il migliore, implementer mid, reviewer cheap, e via.

## Preset vs custom

- **Preset** — dalla sidebar, **attach a workflow** e scegline uno predefinito
  (es. _scout → planner → implementer → reviewer_).
- **Custom builder** — assembla i tuoi step nel builder.
- **Draft natural-language** — descrivi a parole cosa vuoi ("scout l'area, poi
  pianifica, poi implementa, poi review") e Goodboy bozza i passi; li editi
  prima di attaccare.

I draft sopravvivono al cambio sessione: un workflow che stai costruendo
nell'editor resta mentre navighi tra sessioni, e viene cancellato solo quando lo
crei o lo scarti.

![Workflow attaccato a una sessione: gli step in sequenza, ognuno con il suo agente e modello](images/07-workflow.png)

## Run

Attaccare un workflow avvia una **run** — un'istanza. Lo stesso workflow può
essere re-run quante volte vuoi in una sessione; ogni run è indipendente.

Quando attacchi un workflow, Goodboy **pre-spawna un agent per ogni step** con
il kind e il modello giusti per quel ruolo. Quegli agent sono poi indipendenti e
vivono alongside qualunque free agent tu aggiunga dopo.

## Trigger mode

Un run decide quando partire:

- **run on attach** (default) — parte appena attacchi il workflow;
- **manuale** — aspetta che tu lo avvii a mano;
- **chain** — parte dopo che il run predecessore ha completato. Un run chained
  aspetta quello prima, poi procede per conto suo.

Utile per catene tipo: un run di scout+plan, e quando finisce parte in chain un
run di implement+review.

## Scelta del modello per step

Ogni step sceglie il modello in automatico in base a **ruolo, tier e costo**:
il planner prende il miglior modello disponibile, lo scout il più economico. Un
**pin esplicito** sovrascrive la scelta automatica se vuoi forzare un modello
specifico su uno step.

Vedi il [caso d'uso #1](./use-cases.md#1-refactor-di-unarea-di-codice-con-un-workflow-a-step)
per un esempio end-to-end.

## Plan come artefatto

Gli step planner emettono plan strutturati (`<<plan>>...<<plan>>`) che diventano
artefatti di prima classe della sessione, non messaggi che scrollano via. Hanno
lifecycle (active / consumed / superseded) e sono visibili nello studio dei
plan. Vedi [Concetti → plan](./concetti.md#plan).

![Studio dei plan: render ad albero dei plan di una sessione](images/08-plans-studio.png)
