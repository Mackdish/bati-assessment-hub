import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { MailCheck, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { supabase } from "@/integrations/supabase/client";
import { batiHead } from "@/features/bati/routing";
import { signupInput } from "@/features/bati/onboarding";

export const Route = createFileRoute("/signup")({
  head: () =>
    batiHead(
      "Create your BATI account",
      "Create a Backspace AI Trust™ account, confirm your email and set up your organisation’s assessment workspace.",
    ),
  component: SignUp,
});
function SignUp() {
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [sent, setSent] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const input = signupInput.safeParse({
      displayName,
      email: email.trim(),
      password,
      confirmPassword,
    });
    if (!input.success) {
      setError(input.error.issues[0]?.message ?? "Check your details");
      return;
    }
    setBusy(true);
    try {
      const { data, error: failure } = await supabase.auth.signUp({
        email: input.data.email,
        password: input.data.password,
        options: {
          data: { display_name: input.data.displayName },
          emailRedirectTo: `${window.location.origin}/auth`,
        },
      });
      if (failure) throw failure;
      setPassword("");
      setConfirmPassword("");
      if (data.session) {
        await navigate({ to: "/create-organisation" });
        return;
      }
      setSent(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Account creation failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <div className="w-full max-w-[420px]">
        <div className="auth-brand">
          <Link to="/">
            <Brand />
          </Link>
        </div>
        <section className="auth-card">
          {sent ? (
            <>
              <MailCheck className="text-primary mb-4" size={32} />
              <h1>Check your email</h1>
              <p>
                We’ve requested a confirmation link for <strong>{email}</strong>. Open it to confirm
                your account, then create your organisation. If you already have an account, sign in
                instead.
              </p>
              <Button asChild className="w-full">
                <Link to="/auth">
                  Continue to sign in <ArrowRight />
                </Link>
              </Button>
              <div className="auth-foot">
                <Button variant="link" onClick={() => setSent(false)}>
                  Use another email
                </Button>
              </div>
            </>
          ) : (
            <>
              <h1>Create your account</h1>
              <p>Join Backspace AI Trust™.</p>
              <form className="form-grid" onSubmit={submit}>
                <label className="field">
                  Full name
                  <input
                    required
                    autoComplete="name"
                    maxLength={150}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </label>
                <label className="field">
                  Email address
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <label className="field">
                  Password
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    minLength={10}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <small className="text-muted-foreground">At least 10 characters</small>
                </label>
                <label className="field">
                  Confirm password
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </label>
                {error && (
                  <p role="alert" className="form-error">
                    {error}
                  </p>
                )}
                <Button disabled={busy} type="submit">
                  {busy ? "Creating account…" : "Create account"}
                  <ArrowRight />
                </Button>
              </form>
              <div className="auth-foot">
                Already have an account?{" "}
                <Button asChild variant="link" className="px-1">
                  <Link to="/auth">Sign in</Link>
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
