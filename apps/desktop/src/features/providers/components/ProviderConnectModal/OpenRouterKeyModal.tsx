import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Button, Dialog } from '@goodboy/ui';
import { useAppStore } from '../../../../store';
import { brandColor, PROVIDER_BRAND } from '../provider-brand';

type Status = 'idle' | 'testing' | 'success' | 'error';

type Props = {
  readonly open: boolean;
  readonly onClose: () => void;
};

export function OpenRouterKeyModal({ open, onClose }: Props) {
  const [key, setKey] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modelCount, setModelCount] = useState<number | null>(null);
  const refreshProviders = useAppStore((s) => s.refreshProviders);
  const loadOpenRouterModels = useAppStore((s) => s.loadOpenRouterModels);

  const Icon = PROVIDER_BRAND['openrouter'].icon;
  const color = brandColor('openrouter');

  const handleTest = async () => {
    const trimmed = key.trim();
    if (!trimmed) return;
    setStatus('testing');
    setErrorMsg(null);
    setModelCount(null);
    try {
      await invoke('secret_set', { key: 'openrouter_api_key', value: trimmed });
      const models = await invoke<{ id: string }[]>('list_openrouter_models');
      setModelCount(models.length);
      setStatus('success');
      await refreshProviders();
      await loadOpenRouterModels();
    } catch (e) {
      try {
        await invoke('secret_delete', { key: 'openrouter_api_key' });
      } catch {
        // ignore cleanup error
      }
      setErrorMsg(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  };

  const handleClose = () => {
    setKey('');
    setStatus('idle');
    setErrorMsg(null);
    setModelCount(null);
    onClose();
  };

  const canTest = key.trim().length > 0 && status !== 'testing';

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      size="sm"
      title={
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden
            className="flex size-7 items-center justify-center rounded-full"
            style={{
              backgroundColor: `color-mix(in oklch, ${color} 18%, transparent)`,
              color,
            }}
          >
            <Icon size={14} strokeWidth={2} />
          </span>
          <span className="lowercase">openrouter</span>
        </span>
      }
      description="Paste your API key to connect. Goodboy stores it securely in the system keychain."
      footer={
        <>
          {status !== 'success' && (
            <Button variant="ghost" size="sm" onClick={handleClose}>
              Cancel
            </Button>
          )}
          {status === 'success' ? (
            <Button variant="primary" size="sm" onClick={handleClose}>
              Done
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleTest()}
              disabled={!canTest}
            >
              {status === 'testing' ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 size={13} className="animate-spin" aria-hidden />
                  Testing…
                </span>
              ) : (
                'Test & Save'
              )}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="or-api-key" className="text-xs font-medium text-muted-foreground">
            API Key
          </label>
          <input
            id="or-api-key"
            type="password"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              if (status !== 'idle') setStatus('idle');
            }}
            placeholder="sk-or-v1-…"
            autoComplete="off"
            autoFocus
            disabled={status === 'testing' || status === 'success'}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && canTest) void handleTest();
            }}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/40 disabled:opacity-60"
          />
        </div>

        {status === 'success' && (
          <div className="flex items-start gap-2 rounded-md border border-success/30 bg-success/8 px-3 py-2.5 text-sm text-success">
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              Connected.{' '}
              {modelCount !== null && modelCount > 0
                ? `${modelCount} models available.`
                : 'Key saved.'}
            </span>
          </div>
        )}

        {status === 'error' && errorMsg && (
          <div className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger/8 px-3 py-2.5 text-sm text-danger">
            <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden />
            <span className="break-all">{errorMsg}</span>
          </div>
        )}

        <p className="text-2xs text-muted-foreground">
          Get your key at{' '}
          <a
            href="https://openrouter.ai/keys"
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-foreground"
          >
            openrouter.ai/keys
          </a>
          . The key is stored in the system keychain and never sent anywhere except OpenRouter.
        </p>
      </div>
    </Dialog>
  );
}
