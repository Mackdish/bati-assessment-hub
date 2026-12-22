import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { acceptOrganisationInvitation } from "@/features/bati/access.functions";
import { batiHead } from "@/features/bati/routing";

export const Route = createFileRoute("/accept-invitation")({
  head: () =>
    batiHead(
      "Accept organisation invitation",
      "Join your organisation workspace on Backspace AI Trust.",
    ),
  component: AcceptInvitation,
});

function AcceptInvitation() {
  const accept = useServerFn(acceptOrganisationInvitation),
    navigate = useNavigate();
  const [status, setStatus] = useState("Checking your invitation…"),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const invitationId = new URLSearchParams(window.location.search).get("invitation");
    if (!invitationId) {
      setError(
        "This invitation link is incomplete. Ask your organisation administrator to send a new invitation.",
      );
      return;
    }
    accept({ data: { invitationId } })
      .then(async (result) => {
        if (!active) return;
        setStatus("Invitation accepted. Opening your organisation workspace…");
        await navigate({
          to: "/$role/$section",
          params: { role: "client", section: "dashboard" },
          replace: true,
        });
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Unable to accept this invitation.");
        setStatus("");
      });
    return () => {
      active = false;
    };
  }, [accept, navigate]);
  return (
    <main className="auth-page">
      <section className="auth-card w-full max-w-[440px]">
        <Link to="/">
          <Brand />
        </Link>
        <h1 className="mt-8">Organisation invitation</h1>
        {status && <p role="status">{status}</p>}
        {error && (
          <div>
            <p role="alert" className="form-error">
              {error}
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              Make sure you are signed in with the email address that received the invitation.
            </p>
            <Button asChild className="mt-4 w-full">
              <Link to="/auth">Sign in</Link>
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
