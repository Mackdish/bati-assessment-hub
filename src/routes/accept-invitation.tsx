import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { SetPasswordForm } from "@/components/bati/set-password-form";
import { supabase } from "@/integrations/supabase/client";
import type { DashboardRole } from "@/features/bati/model";
import {
  acceptOrganisationInvitation,
  acceptPlatformInvitation,
} from "@/features/bati/access.functions";
import {
  batiHead,
  dashboardRoleForPlatformRole,
  parseInvitationLink,
} from "@/features/bati/routing";

export const Route = createFileRoute("/accept-invitation")({
  head: () => batiHead("Accept invitation", "Join your workspace on Backspace AI Trust."),
  component: AcceptInvitation,
});

function AcceptInvitation() {
  const acceptOrganisation = useServerFn(acceptOrganisationInvitation),
    acceptPlatform = useServerFn(acceptPlatformInvitation),
    navigate = useNavigate();
  const [status, setStatus] = useState("Checking your invitation…"),
    [error, setError] = useState(""),
    // Set when an invited user has never chosen a password and must create one to sign in again.
    [passwordFor, setPasswordFor] = useState<DashboardRole | null>(null);
  const openWorkspace = (role: DashboardRole) =>
    navigate({ to: "/$role/$section", params: { role, section: "dashboard" }, replace: true });
  useEffect(() => {
    let active = true;
    const link = parseInvitationLink(window.location.search);
    if (link.kind === "invalid") {
      setError(
        "This invitation link is incomplete. Ask your administrator to send a new invitation.",
      );
      setStatus("");
      return;
    }
    const accepted =
      link.kind === "platform"
        ? acceptPlatform({ data: { invitationId: link.invitationId } }).then((result) =>
            dashboardRoleForPlatformRole(result.role),
          )
        : acceptOrganisation({ data: { invitationId: link.invitationId } }).then(
            () => "client" as const,
          );
    accepted
      .then(async (role) => {
        if (!active) return;
        const { data } = await supabase.auth.getUser();
        const user = data.user;
        if (user?.invited_at && !user.user_metadata?.["password_set"]) {
          setStatus("Invitation accepted. Create a password so you can sign in next time.");
          setPasswordFor(role);
          return;
        }
        setStatus("Invitation accepted. Opening your workspace…");
        await openWorkspace(role);
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Unable to accept this invitation.");
        setStatus("");
      });
    return () => {
      active = false;
    };
  }, [acceptOrganisation, acceptPlatform, navigate]);
  return (
    <main className="auth-page">
      <section className="auth-card w-full max-w-[440px]">
        <Link to="/">
          <Brand />
        </Link>
        <h1 className="mt-8">Accept invitation</h1>
        {status && <p role="status">{status}</p>}
        {passwordFor && (
          <div className="mt-4">
            <SetPasswordForm
              submitLabel="Save password and continue"
              onDone={async () => {
                setStatus("Password saved. Opening your workspace…");
                const role = passwordFor;
                setPasswordFor(null);
                await openWorkspace(role);
              }}
            />
            <Button
              variant="link"
              className="mt-2 px-0 text-sm"
              onClick={() => void openWorkspace(passwordFor)}
            >
              Skip for now (use “Forgot password” on the sign-in page later)
            </Button>
          </div>
        )}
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
