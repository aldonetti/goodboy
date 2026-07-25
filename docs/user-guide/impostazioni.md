# Impostazioni e troubleshooting

## Settings

Il pannello **Settings** (raggiungibile dal footer o dal menu) raccoglie:

- **Providers** — stato, connect/disconnect, identità, defaults e task models,
  modelli preferiti (OpenRouter). Vedi [Provider](./provider.md).
- **Integrazioni** — GitHub, Linear, GitLab, Sentry: collegamento e stato. Vedi
  [Integrazioni](./integrazioni.md).
- **Editor** — rilevamento automatico di VS Code e Cursor; quando entrambi sono
  disponibili, un dropdown ti fa scegliere quale aprire sui worktree.
- **Permissions** — modalità bypass (vedi sotto).

## Aggiornamenti

Quando esce una nuova release, un controllo **"Restart to update"** appare nella
status bar e accanto al logo nella sidebar. Un clic lo scarica e rilancia
Goodboy. Gli utenti Homebrew possono anche `brew upgrade --cask goodboy`.

## Bypass permissions mode

Di default gli agent operano in modalità sicura: l'LLM non può eseguire comandi
shell liberamente e deve usare tool di scrittura file (`write_file`,
`str_replace`) per mutare il codice.

In **bypass permissions mode** (Settings → Permissions) si sbloccano:

- il tool `bash` per OpenRouter (l'LLM può eseguire shell);
- il flag `--dangerously-bypass-approvals-and-sandbox` per Codex;
- `--dangerously-skip-permissions` per Antigravity.

È la modalità "manubrio senza mani": più veloce, meno sicura. Usala quando ti
fidi del task e del worktree (che è isolato dal tuo working tree, quindi il
rischio è contenuto al branch della sessione).

## Troubleshooting

Per i dettagli tecnici vedi la sezione Troubleshooting della
[guida provider tecnica](../providers.md#troubleshooting). Qui i casi utente più
comuni.

### Un CLI è installato ma Goodboy lo mostra come non rilevato

Goodboy rileva i binari via `$PATH`. Se il pannello provider dice "missing":

1. Trova il path di installazione: `which claude` o `npm root -g`.
2. Aggiungi la directory al tuo shell profile (`~/.zshrc`, `~/.bashrc`):
   ```bash
   export PATH="/path/to/bin:$PATH"
   ```
3. Riavvia la shell, poi rilancia Goodboy.

### L'OAuth non si apre o resta appeso

1. Lancia il comando di login a mano in un terminale (es. `claude /login`).
2. Completa il flusso lì.
3. Torna a Goodboy e clicca **refresh**.

### Rate limit dell'abbonamento

Goodboy usa il cap del tuo CLI. Quando il cap è raggiunto, il CLI restituisce un
errore e la sessione si ferma. Aspetta il reset del cap (tipicamente 5 ore per
Claude Max). Nota: il summarizer gira una volta per compaction di sessione, ogni
compaction conta contro il cap insieme al turn principale.

### Account sbagliato connesso

Se l'identità nel pannello non è l'account che vuoi: segui i passi di
[Provider → cambiare account](./provider.md#come-cambiare-account), poi conferma
l'identità aggiornata prima di iniziare o riprendere una sessione.

### OpenRouter: 401 Unauthorized in chat

La chiave API è invalida o scaduta. Clicca **Disconnect** nel pannello provider e
incolla una chiave nuova. Verifica che il provider risulti **Connected**.

### OpenRouter: nessun modello nel selettore

La lista curata è sempre disponibile. Il catalogo completo si carica solo dopo
aver salvato una chiave API valida. Se non vedi i tuoi modelli preferiti,
verifica chiave API e stato Connected, poi clicca refresh.

### L'antigravity dice "not logged in" dopo un login riuscito

`agy` non ha un `auth status` stabile: Goodboy legge `~/.gemini/antigravity-cli/`
direttamente. Dopo un login riuscito, clicca **refresh** nel pannello provider
per far ripartire il check dei file.
