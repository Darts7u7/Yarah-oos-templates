'use server';

import { getYarahServerClient } from '@/lib/yarah';

export type WaitlistState =
  | { ok: false; error?: string; email?: string }
  | { ok: true; message?: string };

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ALLOWED_SOURCES = new Set(['hero', 'footer', 'cta-section', 'other']);

export async function submitWaitlist(
  _prev: WaitlistState,
  formData: FormData,
): Promise<WaitlistState> {
  const email = String(formData.get('email') ?? '').trim();
  const rawSource = String(formData.get('source') ?? 'hero');
  const source = ALLOWED_SOURCES.has(rawSource) ? rawSource : 'other';

  if (!email || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'Enter a valid email.', email };
  }

  try {
    const yarah = getYarahServerClient();
    const { error } = await yarah.database.from('waitlist').insert([{ email, source }]);

    if (error?.code === '23505') {
      return { ok: true, message: "You're already on the list." };
    }
    if (!error) {
      return { ok: true, message: "You're in — we'll be in touch soon." };
    }
  } catch {
    // Configuration and transport failures must leave the form usable.
  }

  return { ok: false, error: 'Something went wrong. Please try again.', email };
}
