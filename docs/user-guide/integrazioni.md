# Integrazioni

Goodboy porta GitHub, Linear, GitLab e Sentry dentro l'app, come "studio" con un
inbox unico per stato. Niente più quattro finestre aperte per seguire una PR o
una issue.

## GitHub

**Prerequisito.** `gh` CLI autenticato o un personal access token, collegato in
**Settings → GitHub**.

**GitHub Studio** (footer → GitHub) mostra ogni PR in cui sei coinvolto in un
inbox unico, bucketed per stato: draft, in review, approved, merged, closed.
Apri una PR e in una sola vista hai:

- il **body** della PR;
- i **controlli di lifecycle** (ready for review, merge, close);
- i **check CI** e le **decisioni di review**;
- i **commenti non risolti**.

Puoi rispondere a un commento a mano, oppure **passarlo a un agent reviewer**:
l'agent consuma il commento nel contesto della sessione, lavora nel worktree
giusto e propone la fix. La card GitHub si auto-aggiorna quando un agent crea o
aggiorna una PR.

Vedi il [caso d'uso #3](./use-cases.md#3-lavorare-su-una-pr-github-esistente).

![GitHub Studio: inbox delle PR bucketed per stato, body e commenti in un'unica vista](images/09-github-studio.png)

## Linear

**Prerequisito.** Integrazione Linear connessa in **Settings → Linear**.

**Linear Studio** mostra le issue aperte assegnate a te, bucketed per stato
Linear. Aprine una e:

- il **goal è già scritto** a partire dalla issue;
- il **branch è già nominato** in modo coerente;
- la **PR collegata** (se esiste) è riconosciuta.

Scegli **Start fresh** per un branch nuovo, oppure **Continue on PR** se hai già
una PR per quella issue: Goodboy riporta in vita lo stesso branch pronto per il
prossimo round. Clicca launch e la sessione parte con la issue taggata nel rail
in alto.

Vedi il [caso d'uso #5](./use-cases.md#5-chiudere-una-issue-linear).

## GitLab

**Prerequisito.** Integrazione GitLab connessa in **Settings → GitLab**.

Le merge request e le issue di GitLab ricevono lo stesso trattamento delle PR
GitHub: inbox unico bucketed per stato, body, lifecycle e commenti nello stesso
studio. Apri una MR e puoi passare un commento di review a un agent come faresti
con GitHub.

## Sentry

**Prerequisito.** Integrazione Sentry connessa in **Settings → Sentry**.

**Sentry Studio** trasforma un errore in una sessione. Clicca un errore e
Goodboy crea la sessione con:

- lo **stack trace già scritto nel goal**;
- il **branch già nominato** in modo coerente all'errore.

L'agent (kind: debugger) parte già briefato: niente copia-incolla di trace.

Vedi il [caso d'uso #4](./use-cases.md#4-partire-da-un-errore-sentry).

> Le integrazioni non collegate non mostrano contenuti. Collega quelle che usi
> in **Settings** prima di aspettarti dati nei rispettivi studio.
