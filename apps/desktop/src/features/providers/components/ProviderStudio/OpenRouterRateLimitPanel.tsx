import { useState } from 'react';
import { useAppStore } from '../../../../store';

export const OpenRouterRateLimitPanel = () => {
  const rpm = useAppStore((s) => s.openrouterRpmLimit);
  const setRpm = useAppStore((s) => s.setOpenRouterRpmLimit);
  const [draft, setDraft] = useState<string>(String(rpm));

  const commit = (value: string) => {
    const n = Number.parseInt(value, 10);
    if (Number.isNaN(n) || n < 0) {
      setDraft(String(rpm));
      return;
    }
    void setRpm(n);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <label htmlFor="or-rpm" className="text-sm font-medium text-foreground">
          Requests per minute
        </label>
        <input
          id="or-rpm"
          type="number"
          min={0}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          className="w-24 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/40"
        />
      </div>
      <p className="text-2xs text-muted-foreground">
        {rpm === 0
          ? 'Unlimited. OpenRouter requests are sent as fast as the agent runs.'
          : `Capped at ${rpm} requests per minute. Extra requests wait for a free slot.`}{' '}
        Set 0 to disable.
      </p>
    </div>
  );
};
