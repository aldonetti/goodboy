import { useCallback, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { cn, Divider, SectionHeader } from '@goodboy/ui';
import {
  ArrowRight,
  Download,
  Loader2,
  LogIn,
  RotateCw,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { ProviderId, ProviderLifecycleAction } from '@goodboy/types';
import type { ProviderInfo } from '../../../../features/providers/providers';
import { useAppStore } from '../../../../store';
import { brandColor, PROVIDER_BRAND } from '../provider-brand';
import { ProviderCredentialsSection } from './ProviderCredentialsSection';
import { ProviderBindingsSection } from './ProviderBindingsSection';

type Props = {
  readonly info: ProviderInfo | null;
  readonly onConnect: (action: ProviderLifecycleAction) => void;
};

export const ProviderDetailPanel = ({ info, onConnect }: Props) => {
  if (!info) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-sm text-muted-foreground">
        Select a provider
      </div>
    );
  }
  return <Detail info={info} onConnect={onConnect} />;
};

function Detail({
  info,
  onConnect,
}: {
  readonly info: ProviderInfo;
  readonly onConnect: (action: ProviderLifecycleAction) => void;
}) {
  const id = info.id as ProviderId;
  const Icon: LucideIcon = PROVIDER_BRAND[id]?.icon ?? Sparkles;
  const color = brandColor(id);
  const lifecycle = useAppStore((s) => s.providerLifecycle[id]);
  const logoutProvider = useAppStore((s) => s.logoutProvider);
  const refreshProviders = useAppStore((s) => s.refreshProviders);

  const [refreshing, setRefreshing] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshProviders();
    } finally {
      setRefreshing(false);
    }
  }, [refreshProviders]);

  const inFlight =
    lifecycle.phase === 'installing' ||
    lifecycle.phase === 'connecting' ||
    lifecycle.phase === 'disconnecting';

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-8 py-4">
        <span
          className="flex size-11 items-center justify-center rounded-lg"
          style={{ backgroundColor: `color-mix(in oklch, ${color} 18%, transparent)`, color }}
        >
          <Icon size={22} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col">
          <span className="text-base font-semibold lowercase text-foreground">{info.label}</span>
          <span className="truncate text-2xs text-muted-foreground">
            {info.version ? `${info.binary} ${info.version}` : info.binary}
          </span>
        </div>
        <div className="flex-1" />
        <button
          type="button"
          aria-label="Re-detect CLIs"
          disabled={refreshing}
          onClick={() => void onRefresh()}
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          <RotateCw size={14} className={refreshing ? 'animate-spin' : undefined} aria-hidden />
        </button>
      </div>
      <Divider />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-8 py-6">
          <section className="flex flex-col gap-2">
            <SectionHeader label="Account" />
            {inFlight ? (
              <InFlightCard
                label={lifecycle.phase}
                onView={() => onConnect(lifecycle.action ?? 'install')}
              />
            ) : info.connection === 'error' ? (
              <ErrorCard
                message={info.error}
                onRetry={() => void onRefresh()}
                retrying={refreshing}
              />
            ) : id === 'openrouter' ? (
              <OpenRouterKeyInput
                onSaved={onRefresh}
                isConnected={info.connection === 'connected'}
                identity={info.identity}
                onDisconnect={async () => {
                  await invoke('secret_delete', { key: 'openrouter_api_key' });
                  void onRefresh();
                }}
              />
            ) : info.connection === 'missing' ? (
              <EmptyCard
                icon={Download}
                title={`${info.label} CLI not installed`}
                description="Install the CLI to connect an account from Goodboy."
                ctaLabel={`Install ${info.label}`}
                onCta={() => onConnect('install')}
              />
            ) : info.connection === 'connected' ? (
              <ConnectedAccount
                identity={info.identity}
                confirmDisconnect={confirmDisconnect}
                onReauth={() => onConnect('login')}
                onAskDisconnect={() => setConfirmDisconnect(true)}
                onCancelDisconnect={() => setConfirmDisconnect(false)}
                onConfirmDisconnect={() => {
                  setConfirmDisconnect(false);
                  void logoutProvider(id);
                }}
              />
            ) : (
              <EmptyCard
                icon={LogIn}
                title="No account connected"
                description="Sign in to connect an account. Every step runs in the embedded terminal."
                ctaLabel="Connect account"
                onCta={() => onConnect('login')}
              />
            )}
          </section>

          {info.connection !== 'missing' && (
            <>
              <ProviderCredentialsSection providerId={id} />
              <ProviderBindingsSection providerId={id} cliIdentity={info.identity} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function ConnectedAccount({
  identity,
  confirmDisconnect,
  onReauth,
  onAskDisconnect,
  onCancelDisconnect,
  onConfirmDisconnect,
}: {
  readonly identity: string | null;
  readonly confirmDisconnect: boolean;
  readonly onReauth: () => void;
  readonly onAskDisconnect: () => void;
  readonly onCancelDisconnect: () => void;
  readonly onConfirmDisconnect: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-border-soft bg-muted/20 p-4">
      <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium text-foreground">
          {identity ?? 'connected'}
        </span>
        <span className="text-2xs text-muted-foreground">connected</span>
      </div>
      <div className="flex-1" />
      <button
        type="button"
        onClick={onReauth}
        className="rounded-md border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        Re-authenticate
      </button>
      {confirmDisconnect ? (
        <>
          <button
            type="button"
            onClick={onConfirmDisconnect}
            className="rounded-md border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger/15"
          >
            Confirm
          </button>
          <button
            type="button"
            onClick={onCancelDisconnect}
            className="rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={onAskDisconnect}
          className="rounded-md border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-danger/40 hover:bg-danger/10 hover:text-danger"
        >
          Disconnect
        </button>
      )}
    </div>
  );
}

function EmptyCard({
  icon: Icon,
  title,
  description,
  ctaLabel,
  onCta,
}: {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description: string;
  readonly ctaLabel: string;
  readonly onCta: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border-soft bg-muted/10 px-6 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon size={18} aria-hidden />
      </span>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium text-foreground">{title}</span>
        <span className="max-w-xs text-2xs text-muted-foreground">{description}</span>
      </div>
      <button
        type="button"
        onClick={onCta}
        className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        {ctaLabel}
      </button>
    </div>
  );
}

function InFlightCard({ label, onView }: { readonly label: string; readonly onView: () => void }) {
  return (
    <button
      type="button"
      onClick={onView}
      className="flex w-full items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-left text-primary transition-colors hover:bg-primary/10"
    >
      <Loader2 size={14} aria-hidden className="animate-spin" />
      <span className="flex-1 text-sm font-medium capitalize">{label}</span>
      <span className="inline-flex items-center gap-1 text-xs">
        View progress <ArrowRight size={12} aria-hidden />
      </span>
    </button>
  );
}

function ErrorCard({
  message,
  onRetry,
  retrying,
}: {
  readonly message: string | null;
  readonly onRetry: () => void;
  readonly retrying: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-danger/30 bg-danger/5 p-4">
      <div className="flex items-center gap-2 text-danger">
        <TriangleAlert size={15} aria-hidden />
        <span className="text-sm font-medium">Detection failed</span>
      </div>
      {message ? <p className="text-2xs text-muted-foreground">{message}</p> : null}
      <button
        type="button"
        disabled={retrying}
        onClick={onRetry}
        className={cn(
          'inline-flex w-fit items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium',
          'text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50',
        )}
      >
        <RotateCw size={12} className={retrying ? 'animate-spin' : undefined} aria-hidden /> Retry
      </button>
    </div>
  );
}

function OpenRouterKeyInput({
  onSaved,
  isConnected,
  identity,
  onDisconnect,
}: {
  readonly onSaved: () => Promise<void>;
  readonly isConnected: boolean;
  readonly identity: string | null;
  readonly onDisconnect: () => Promise<void>;
}) {
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const loadOpenRouterModels = useAppStore((s) => s.loadOpenRouterModels);

  const handleSave = async () => {
    if (!key.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await invoke('secret_set', { key: 'openrouter_api_key', value: key.trim() });
      setKey('');
      await onSaved();
      await loadOpenRouterModels();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setError(null);
    try {
      await onDisconnect();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border-soft bg-muted/20 p-4">
      {isConnected ? (
        <div className="flex items-center gap-2">
          <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden />
          <span className="truncate text-sm font-medium text-foreground">
            {identity ?? 'connected'}
          </span>
          <span className="text-2xs text-muted-foreground">connected</span>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Paste your OpenRouter API key to connect.</p>
      )}
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="sk-or-..."
          aria-label="OpenRouter API key"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/50 focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/40"
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSave();
          }}
        />
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || !key.trim()}
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? 'Saving…' : isConnected ? 'Update key' : 'Save'}
        </button>
      </div>
      {isConnected ? (
        <button
          type="button"
          onClick={() => void handleDisconnect()}
          disabled={disconnecting}
          className="self-start rounded-md border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-danger/40 hover:bg-danger/10 hover:text-danger disabled:opacity-50"
        >
          {disconnecting ? 'Disconnecting…' : 'Disconnect'}
        </button>
      ) : null}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
