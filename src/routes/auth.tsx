import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { batiHead } from "@/features/bati/routing";
import { landingFor } from "@/features/bati/landing";

export const Route = createFileRoute("/auth")({
  head: () => batiHead("Sign in", "Sign in to your Backspace AI Trust™ assessment workspace."),
  component: SignIn,
});

/** Sends a signed-in user to their workspace, or to create an organisation if they have none. */
async function goToLanding(userId: string, navigate: ReturnType<typeof useNavigate>) {
  const [roles, memberships] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase
      .from("organization_members")
      .select("organization_id", { count: "exact", head: true })
      .eq("user_id", userId),
  ]);
  if (roles.error) throw roles.error;
  const landing = landingFor(
    (roles.data ?? []).map((row) => row.role),
    memberships.error ? 0 : (memberships.count ?? 0),
  );
  if (landing.kind === "create-organisation") await navigate({ to: "/create-organisation" });
  else
    await navigate({
      to: "/$role/$section",
      params: { role: landing.role, section: "dashboard" },
    });
}

function SignIn() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function resume() {
      const { data } = await supabase.auth.getUser();
      if (!data.user || !active) return;
      try {
        await goToLanding(data.user.id, navigate);
      } catch {
        /* Stay on the sign-in page if the workspace cannot be resolved. */
      }
    }
    void resume();
    return () => {
      active = false;
    };
  }, [navigate]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      const user = await supabase.auth.getUser();
      if (user.error || !user.data.user) throw new Error("Please sign in again.");
      await goToLanding(user.data.user.id, navigate);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <div className="w-full max-w-[420px]">
        <div className="auth-brand">
          <Brand />
        </div>
        <section className="auth-card">
          <h1>Sign in to your workspace</h1>
          <p>Enter your work email and password.</p>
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
            <label className="field">
              Password
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <div className="-mt-1 text-right text-sm">
              <Link to="/forgot-password" className="underline">
                Forgot password?
              </Link>
            </div>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>
          <div className="auth-foot">
            New to BATI?{" "}
            <Button asChild variant="link" className="px-1">
              <Link to="/signup">Create an account</Link>
            </Button>
            <div className="mt-3">
              <Link to="/">Return to home</Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
