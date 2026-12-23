import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Panel } from "./primitives";

/** Personal account settings for assessors and organisation members. */
export function AccountSettings() {
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [nameStatus, setNameStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordStatus, setPasswordStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"name" | "password" | null>(null);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [prefStatus, setPrefStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      if (!active || !data.user) return;
      setUserId(data.user.id);
      setEmail(data.user.email ?? "");
      const profile = await (supabase as any)
        .from("profiles")
        .select("display_name,email_notifications")
        .eq("id", data.user.id)
        .maybeSingle();
      if (!active) return;
      setDisplayName(profile.data?.display_name ?? "");
      setEmailNotifications(profile.data?.email_notifications !== false);
    })();
    return () => {
      active = false;
    };
  }, []);

  async function saveEmailPreference(enabled: boolean) {
    if (!userId) return;
    setEmailNotifications(enabled);
    setPrefStatus(null);
    const result = await (supabase as any)
      .from("profiles")
      .update({ email_notifications: enabled })
      .eq("id", userId);
    if (result.error) {
      setEmailNotifications(!enabled);
      setPrefStatus({ ok: false, text: result.error.message });
    } else
      setPrefStatus({
        ok: true,
        text: enabled ? "Email notifications turned on." : "Email notifications turned off.",
      });
  }

  async function saveName(event: React.FormEvent) {
    event.preventDefault();
    if (!userId) return;
    const name = displayName.trim();
    if (name.length < 2 || name.length > 120) {
      setNameStatus({ ok: false, text: "Enter a name between 2 and 120 characters." });
      return;
    }
    setBusy("name");
    const result = await supabase.from("profiles").update({ display_name: name }).eq("id", userId);
    setBusy(null);
    if (result.error) setNameStatus({ ok: false, text: result.error.message });
    else {
      setNameStatus({ ok: true, text: "Display name saved." });
      await queryClient.invalidateQueries({ queryKey: ["bati"] });
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 10) {
      setPasswordStatus({ ok: false, text: "Use at least 10 characters." });
      return;
    }
    if (password !== confirm) {
      setPasswordStatus({ ok: false, text: "The two passwords do not match." });
      return;
    }
    setBusy("password");
    const result = await supabase.auth.updateUser({ password, data: { password_set: true } });
    setBusy(null);
    if (result.error) setPasswordStatus({ ok: false, text: result.error.message });
    else {
      setPassword("");
      setConfirm("");
      setPasswordStatus({ ok: true, text: "Password updated." });
    }
  }

  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <h1>Account settings</h1>
          <p>
            Manage your own name and password. Organisation access is managed by your administrator.
          </p>
        </div>
      </div>
      <Panel title="Notifications">
        <div className="grid max-w-md gap-2">
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={emailNotifications}
              disabled={!userId}
              onChange={(event) => void saveEmailPreference(event.target.checked)}
            />
            <span>
              <span className="block font-medium">Email me about my notifications</span>
              <span className="block text-muted-foreground">
                Assignments, sign-offs due, completed assessments and issued reports. Notifications
                always appear under the bell in the platform.
              </span>
            </span>
          </label>
          {prefStatus && (
            <p
              role={prefStatus.ok ? "status" : "alert"}
              className={prefStatus.ok ? "text-sm text-emerald-700" : "form-error"}
            >
              {prefStatus.text}
            </p>
          )}
        </div>
      </Panel>
      <Panel title="Profile">
        <form className="grid max-w-md gap-3" onSubmit={saveName}>
          <div className="grid gap-1">
            <Label htmlFor="account-email">Email</Label>
            <Input id="account-email" value={email} disabled readOnly />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="account-name">Display name</Label>
            <Input
              id="account-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={120}
            />
          </div>
          {nameStatus && (
            <p
              role={nameStatus.ok ? "status" : "alert"}
              className={
                nameStatus.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"
              }
            >
              {nameStatus.text}
            </p>
          )}
          <Button type="submit" disabled={busy !== null || !userId} className="w-fit">
            {busy === "name" ? "Saving…" : "Save name"}
          </Button>
        </form>
      </Panel>
      <Panel title="Change password">
        <form className="grid max-w-md gap-3" onSubmit={savePassword}>
          <div className="grid gap-1">
            <Label htmlFor="account-password">New password</Label>
            <Input
              id="account-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="account-password-confirm">Confirm new password</Label>
            <Input
              id="account-password-confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {passwordStatus && (
            <p
              role={passwordStatus.ok ? "status" : "alert"}
              className={
                passwordStatus.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"
              }
            >
              {passwordStatus.text}
            </p>
          )}
          <Button type="submit" disabled={busy !== null} className="w-fit">
            {busy === "password" ? "Updating…" : "Update password"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
