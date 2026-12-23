import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { SetPasswordForm } from "@/components/bati/set-password-form";
import { batiHead } from "@/features/bati/routing";

export const Route = createFileRoute("/reset-password")({
  head: () => batiHead("Choose a new password", "Set a new password for your BATI account."),
  component: ResetPassword,
});

type State = "checking" | "ready" | "invalid" | "done";

/** Reads an error Supabase appends to the redirect, e.g. #error_code=otp_expired. */
function linkError(): string {
  const params = new URLSearchParams(
    `${window.location.hash.replace(/^#/, "")}&${window.location.search.replace(/^\?/, "")}`,
  );
  return params.get("error_description") || params.get("error") || "";
}

function ResetPassword() {
  const navigate = useNavigate();
  const [state, setState] = useState<State>("checking");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const problem = linkError();
    if (problem) {
      setMessage(problem.replace(/\+/g, " "));
      setState("invalid");
      return;
    }
    // The reset link signs the user in; the client picks the session up from the URL.
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN")) setState("ready");
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session) setState("ready");
      else
        setTimeout(() => {
          if (active) setState((current) => (current === "checking" ? "invalid" : current));
        }, 2500);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return (
    <main className="auth-page">
      <div className="w-full max-w-[420px]">
        <div className="auth-brand">
          <Brand />
        </div>
        <section className="auth-card">
          <h1>Choose a new password</h1>
          {state === "checking" && <p role="status">Checking your reset link…</p>}
          {state === "ready" && (
            <SetPasswordForm
              submitLabel="Save new password"
              onDone={async () => {
                setState("done");
                await navigate({ to: "/auth", replace: true });
              }}
            />
          )}
          {state === "done" && <p role="status">Password saved. Opening your workspace…</p>}
          {state === "invalid" && (
            <>
              <p role="alert" className="form-error">
                {message
                  ? `This reset link cannot be used: ${message}.`
                  : "This reset link is invalid or has expired."}
              </p>
              <Button asChild className="mt-4 w-full">
                <Link to="/forgot-password">Send a new link</Link>
              </Button>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
