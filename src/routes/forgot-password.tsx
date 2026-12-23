import { useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { batiHead } from "@/features/bati/routing";

export const Route = createFileRoute("/forgot-password")({
  head: () => batiHead("Reset your password", "Get a link to reset your BATI password."),
  component: ForgotPassword,
});

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    // Rate limits are worth reporting; otherwise never reveal whether an account exists.
    if (result.error && /rate|too many|seconds/i.test(result.error.message)) {
      setError("Too many requests. Please wait a minute and try again.");
      return;
    }
    setSent(true);
  }

  return (
    <main className="auth-page">
      <div className="w-full max-w-[420px]">
        <div className="auth-brand">
          <Brand />
        </div>
        <section className="auth-card">
          <h1>Reset your password</h1>
          {sent ? (
            <>
              <p role="status">
                If an account exists for {email.trim()}, we have sent it a link to reset the
                password. Check your spam folder if it does not arrive within a few minutes.
              </p>
              <Button asChild className="mt-4 w-full">
                <Link to="/auth">Back to sign in</Link>
              </Button>
            </>
          ) : (
            <>
              <p>Enter the email address you use for BATI and we will send you a reset link.</p>
              <form className="form-grid" onSubmit={submit}>
                <label className="field">
                  Email address
                  <input
                    required
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                {error && (
                  <p role="alert" className="form-error">
                    {error}
                  </p>
                )}
                <Button type="submit" disabled={busy}>
                  {busy ? "Sending…" : "Send reset link"}
                </Button>
              </form>
              <div className="auth-foot">
                <Link to="/auth">Back to sign in</Link>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
