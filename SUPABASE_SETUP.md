# Supabase setup for the Bismoytori login gate (v3)

The public site shows only a login page. The app itself is locked behind
an email-code login: one email address only — the address set in
`VITE_ALLOWED_EMAIL`. The codes are sent by **Supabase Auth (email OTP)**
— free tier, built-in 6-digit codes, no custom SMTP, no code of ours
sends email.

Do this once. It takes about 10 minutes. **Do not expect the login to
work until this is done** — without the three values below, the site
shows only "Login is not set up yet." and nobody can get in. No
instructions appear on the login page itself; this file is the only
place the setup lives.

## 1. Create the free Supabase project

1. Go to https://supabase.com/dashboard and sign in (or create a free account).
2. **New project** → pick any name (e.g. `bismoytori`), set a database password
   (write it down somewhere safe — you will not need it for the app), pick a
   region close to you, and create it. Wait for it to finish provisioning
   (a minute or two).
3. Stay on the **Free** plan — do not add a card or upgrade. Email OTP is
   included in the free tier.

## 2. Enable email OTP

1. In the Supabase dashboard, go to **Authentication → Sign In / Providers**.
2. Make sure **Email** is enabled (it is on by default).
3. Confirm the provider settings: **Confirm email** can stay on; OTP is the
   default email flow used by `signInWithOtp` — no extra toggle is needed.
4. Optional but recommended: **Authentication → Rate Limits** — leave the
   defaults. They protect the login from code-guessing.
5. **Authentication → URL Configuration → Site URL** — set it to the
   GitHub Pages project-site address:
   `https://Nazrulix.github.io/bismoytori/`
   and add these redirect URLs:
   - `https://Nazrulix.github.io/bismoytori/`
   - `https://Nazrulix.github.io/bismoytori/**`
   (Email links are not used by the OTP code flow, but the magic-link
   sign-in in the same template is, so these must match the deployed
   address exactly.)
   > **Moving from the old root site:** if this Supabase project was
   > previously pointed at `https://Nazrulix.github.io/` (no path), update
   > the Site URL and redirect URLs to the `/bismoytori/` versions above
   > in the Supabase dashboard — the app code cannot change them for you.

**Do NOT disable "Allow new users to sign up"** — the OTP flow creates the
user on first sign-in. The app itself refuses every email except the one in
`VITE_ALLOWED_EMAIL` *before* any code is sent, so nobody else can create
a usable account even though sign-up is technically open. As a second
layer, the app signs out any session whose email is not the allowed one.

## 3. Copy the two Supabase values

1. Go to **Project Settings → API** (the gear icon → API).
2. Copy:
   - **Project URL** — looks like `https://abcdefghijklm.supabase.co`
   - **anon / public key** — a long `eyJ...` token labelled `anon public`
3. These two are all the app needs from Supabase. The **service_role key**
   on the same page must NEVER be used in this app — it bypasses all auth.
   Do not copy it anywhere near the repo.

## 4. Add the three values as GitHub Secrets (for GitHub Pages)

1. On GitHub, open the repo → **Settings → Secrets and variables → Actions
   → New repository secret**, and add each of these (exact names matter):
   - `VITE_SUPABASE_URL` — the Project URL from step 3
   - `VITE_SUPABASE_ANON_KEY` — the anon key from step 3
   - `VITE_ALLOWED_EMAIL` — the ONE email address allowed to sign in
     (your own email)
2. Push to `main` (or re-run the Pages workflow). The workflow builds the
   app with these values baked in at build time — changing a secret later
   needs another push / re-run to take effect.
3. Enable Pages once if you have not already: **Settings → Pages → Build
   and deployment → Source: GitHub Actions**.

**Never** put these values in a commit, in a `VITE_` variable in the repo,
or in a screenshot. The anon key is public-safe by design, but treat it
like a password anyway: if it ever leaks somewhere it should not be,
rotate it in **Project Settings → API → Rotate anon key** and redeploy.

### For local testing

```bash
cp .env.example .env
# edit .env:
VITE_SUPABASE_URL=https://abcdefghijklm.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...   # the anon key from step 3
VITE_ALLOWED_EMAIL=your-email@example.com
npm run dev
```

## 5. Test it

1. Open the site. It shows only the login page: an email field, a password
   field (leave it empty), and a **Sign in** button.
2. Enter the allowed email and click **Sign in**. The message shown is:
   "A code is sent to your email address." — no email address is shown
   in that message.
3. The code arrives by email (from Supabase, a few seconds to a minute).
   Check spam if it is not in the inbox.
4. Enter the 6-digit code and click **Sign in** — the studio opens.
5. Reload the page: you should stay signed in (session persists on that device).
6. Sign out from the header (log-out icon, top right). The login screen returns.
7. Try any other email: it must be refused, with no code sent.

## If the code never arrives

- Check spam / promotions. Supabase sends from its own mail service on
  the free tier; delivery is usually seconds, occasionally a minute.
- In Supabase: **Authentication → Logs** shows whether the OTP email was
  sent and whether it bounced.
- Free-tier email has a sending limit (a few per hour per project). If you
  request codes many times in a row while testing, wait an hour or check
  the logs before assuming it is broken.

## Forks

Anyone who forks this repo must set up **their own** Supabase project and
**their own** `VITE_ALLOWED_EMAIL` — the fork does not inherit the
deployer's login, Supabase project, or allowed email. A fork deployed
without the three secrets shows only "Login is not set up yet."

## What is NOT needed

- No custom SMTP, no email templates to design (Supabase's default
  template already contains the 6-digit code).
- No database tables, no Row Level Security rules — the app stores nothing
  in Supabase; it only uses Auth.
- No Supabase project was created by the assistant — there is no project
  URL or key in this repo. The values above are the only missing pieces.
