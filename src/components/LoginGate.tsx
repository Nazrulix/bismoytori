/**
 * Bismoytori Voice Studio — LOGIN GATE screen (v3)
 * Shown BEFORE any studio UI, music or generation control, until the
 * allowed email signs in with a 6-digit code. The page shows only the
 * login form itself: an email field, a password field (left empty — no
 * password is asked for, stored, or sent), and a Sign in button. After
 * Sign in, the message shown is "A code is sent to your email address."
 * with no email address in it. If the login values are not configured,
 * this screen shows only "Login is not set up yet." — no instructions
 * appear on the login page itself; setup instructions live in
 * SUPABASE_SETUP.md only.
 */
import { useState } from "react";
import {
  isAuthConfigured,
  requestLoginCode,
  verifyLoginCode,
} from "../utils/authGate";

interface LoginGateProps {
  onSignedIn: (email: string) => void;
}

export const LoginGate: React.FC<LoginGateProps> = ({ onSignedIn }) => {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  // The password field is present on the form but is never used: no
  // password is requested, read, stored, or sent anywhere.
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const configured = isAuthConfigured();

  const sendCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await requestLoginCode(email);
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const signedIn = await verifyLoginCode(email, code);
      onSignedIn(signedIn);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code didn't match.");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    setBusy(true);
    try {
      await requestLoginCode(email);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the code.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-screen w-screen overflow-auto flex items-center justify-center bg-[#0C0E12] text-[#F4F5F7] px-4">
      <div className="w-full max-w-md rounded-2xl border border-[#262C3A] bg-[#10131A] p-6 sm:p-8 space-y-5 shadow-2xl">
        <div className="text-center">
          <div className="text-2xl font-bold tracking-tight">
            <span className="text-[#F0AD54]">বিস্ময়তরী</span> <span className="text-[#F4F5F7]">Voice Studio</span>
          </div>
        </div>

        {!configured ? (
          <p className="text-center text-[13px] text-[#94A3B8]">Login is not set up yet.</p>
        ) : step === "email" ? (
          <form onSubmit={sendCode} className="space-y-4">
            <div>
              <label htmlFor="gate-email" className="block text-[11px] uppercase tracking-wider text-[#94A3B8] mb-1.5">
                Email
              </label>
              <input
                id="gate-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                className="w-full h-11 px-3 rounded-lg border border-[#262C3A] bg-[#161A24] text-[14px] text-[#F4F5F7] placeholder:text-[#5B6478] outline-none focus:border-[#34D399]"
              />
            </div>
            <div>
              <label htmlFor="gate-password" className="block text-[11px] uppercase tracking-wider text-[#94A3B8] mb-1.5">
                Password
              </label>
              <input
                id="gate-password"
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                className="w-full h-11 px-3 rounded-lg border border-[#262C3A] bg-[#161A24] text-[14px] text-[#F4F5F7] placeholder:text-[#5B6478] outline-none focus:border-[#34D399]"
              />
            </div>
            {error && <p className="text-[12px] text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={busy || !email.trim()}
              className="w-full h-11 rounded-lg bg-[#34D399] hover:bg-[#4ADE80] disabled:opacity-50 text-[#06281A] text-[13px] font-semibold"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        ) : (
          <form onSubmit={verify} className="space-y-4">
            <p className="text-[13px] leading-relaxed text-[#94A3B8]">
              A code is sent to your email address.
            </p>
            <div>
              <label htmlFor="gate-code" className="block text-[11px] uppercase tracking-wider text-[#94A3B8] mb-1.5">
                Code
              </label>
              <input
                id="gate-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="••••••"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                disabled={busy}
                className="w-full h-12 px-3 rounded-lg border border-[#262C3A] bg-[#161A24] text-center text-[20px] font-mono tracking-[0.5em] text-[#F4F5F7] placeholder:text-[#5B6478] outline-none focus:border-[#34D399]"
              />
            </div>
            {error && <p className="text-[12px] text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="w-full h-11 rounded-lg bg-[#34D399] hover:bg-[#4ADE80] disabled:opacity-50 text-[#06281A] text-[13px] font-semibold"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resend}
              className="w-full text-[12px] text-[#34D399] hover:underline disabled:opacity-50"
            >
              Resend code
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => { setStep("email"); setCode(""); setError(null); }}
              className="w-full text-[12px] text-[#94A3B8] hover:underline disabled:opacity-50"
            >
              Use a different email
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
