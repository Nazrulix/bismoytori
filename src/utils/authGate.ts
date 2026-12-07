/**
 * Bismoytori Voice Studio — LOGIN GATE (v3)
 * ==========================================
 * The public site is locked behind an email-code login. Only ONE email
 * address may sign in, and it is NOT in this repo: it comes from the
 * VITE_ALLOWED_EMAIL environment variable, set by the person deploying
 * the site (GitHub Secret / .env — never committed). Anyone else is
 * refused before any code is sent, and any signed-in session whose email
 * is not that address is signed out immediately.
 *
 * How it works: Supabase Auth email OTP (free tier, built-in 6-digit code,
 * no custom SMTP). The app reads the Supabase project URL + anon key from
 * Vite env vars (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) — see
 * SUPABASE_SETUP.md. No secret is hardcoded anywhere in this file or the
 * repo. The anon key is public-safe by design (Supabase enforces auth
 * server-side), and the in-app email check is a second layer, not the
 * only one.
 *
 * Until all three values are set, the gate shows a minimal "not set up"
 * state instead of a login form — it never pretends to work. See
 * SUPABASE_SETUP.md for the exact setup steps.
 *
 * Session: Supabase persists the session in this browser's local storage
 * (its default), so the owner is not asked for a code on every visit.
 * Sign out is available from the header (Export & Settings menu).
 */

/** The one email allowed to sign in, from env config — never hardcoded. */
export function getAllowedEmail(): string | null {
  const v = (import.meta.env.VITE_ALLOWED_EMAIL as string | undefined)
    ?.trim()
    .toLowerCase();
  return v && v.includes("@") ? v : null;
}

/** True when all three login values are present (and not placeholders). */
export function isAuthConfigured(): boolean {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  return Boolean(
    getAllowedEmail() &&
      url &&
      url.startsWith("https://") &&
      !url.includes("YOUR_") &&
      key &&
      key.length > 20 &&
      !key.includes("YOUR_")
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClient = any;
let clientPromise: Promise<SupabaseClient> | null = null;

async function getClient(): Promise<SupabaseClient> {
  if (!isAuthConfigured()) {
    throw new Error("Login is not set up yet.");
  }
  if (!clientPromise) {
    clientPromise = (async () => {
      const { createClient } = await import("@supabase/supabase-js");
      return createClient(
        import.meta.env.VITE_SUPABASE_URL as string,
        import.meta.env.VITE_SUPABASE_ANON_KEY as string
      );
    })();
  }
  return clientPromise;
}

/** Current signed-in email, or null. Anyone who is not the allowed email is signed out. */
export async function getAuthSessionEmail(): Promise<string | null> {
  if (!isAuthConfigured()) return null;
  const allowed = getAllowedEmail();
  if (!allowed) return null;
  try {
    const supabase = await getClient();
    const { data } = await supabase.auth.getSession();
    const email = data.session?.user?.email ?? null;
    if (email && email.toLowerCase() !== allowed) {
      await supabase.auth.signOut();
      return null;
    }
    return email;
  } catch {
    return null;
  }
}

/**
 * Step 1: send the 6-digit code. Refuses any email other than the allowed
 * one BEFORE contacting Supabase — no code is ever sent to anyone else.
 * The error is deliberately generic: it does not reveal which email is allowed.
 */
export async function requestLoginCode(email: string): Promise<void> {
  const allowed = getAllowedEmail();
  if (!allowed) {
    throw new Error("Login is not set up yet.");
  }
  const clean = email.trim().toLowerCase();
  if (clean !== allowed) {
    throw new Error("Could not send the code.");
  }
  const supabase = await getClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: clean,
    options: { shouldCreateUser: true },
  });
  if (error) throw new Error("Could not send the code.");
}

/** Step 2: verify the 6-digit code. Returns the signed-in email on success. */
export async function verifyLoginCode(email: string, token: string): Promise<string> {
  const allowed = getAllowedEmail();
  if (!allowed) {
    throw new Error("Login is not set up yet.");
  }
  const clean = email.trim().toLowerCase();
  if (clean !== allowed) {
    throw new Error("Could not send the code.");
  }
  const supabase = await getClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: clean,
    token: token.trim(),
    type: "email",
  });
  if (error || !data.user) {
    throw new Error("That code didn't match.");
  }
  const signedIn = data.user.email ?? clean;
  if (signedIn.toLowerCase() !== allowed) {
    await supabase.auth.signOut();
    throw new Error("Could not send the code.");
  }
  return signedIn;
}

export async function signOut(): Promise<void> {
  if (!isAuthConfigured()) return;
  try {
    const supabase = await getClient();
    await supabase.auth.signOut();
  } catch {
    // Already signed out / unreachable — the gate treats that as signed out.
  }
}
