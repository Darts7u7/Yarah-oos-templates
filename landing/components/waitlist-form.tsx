'use client';

import { Loader2 } from 'lucide-react';
import { useActionState, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { submitWaitlist, type WaitlistState } from '@/app/actions/waitlist';

const initial: WaitlistState = { ok: false };

export function WaitlistForm({
  source = 'hero',
  placeholder = 'you@company.com',
  buttonLabel = 'Request access',
}: {
  source?: 'hero' | 'footer' | 'cta-section' | 'other';
  placeholder?: string;
  buttonLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(submitWaitlist, initial);
  const [email, setEmail] = useState('');
  const id = useId();
  const message = state.ok ? state.message : state.error;

  useEffect(() => {
    if (state.ok) setEmail('');
  }, [state]);

  return (
    <form
      action={formAction}
      onReset={(event) => event.preventDefault()}
      className="w-full max-w-md space-y-2"
    >
      <input type="hidden" name="source" value={source} />
      <label htmlFor={`${id}-email`} className="block text-left text-sm font-medium">
        Email address
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          placeholder={placeholder}
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          readOnly={pending}
          aria-describedby={message ? `${id}-message` : undefined}
          className="flex-1"
        />
        <Button type="submit" disabled={pending}>
          {pending ? <><Loader2 aria-hidden="true" className="size-4 animate-spin" /> Submitting…</> : buttonLabel}
        </Button>
      </div>
      <p
        id={`${id}-message`}
        role={state.ok ? 'status' : 'alert'}
        className="text-left text-sm text-muted-foreground"
      >
        {message}
      </p>
    </form>
  );
}
