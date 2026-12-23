import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const MIN_PASSWORD_LENGTH = 10;

/** Returns an error message, or "" when the new password is acceptable. */
export function passwordProblem(password: string, confirm: string): string {
  if (password.length < MIN_PASSWORD_LENGTH)
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password !== confirm) return "The two passwords do not match.";
  return "";
}

/** Sets the signed-in user's password (used after an invitation or a reset link). */
export function SetPasswordForm({
  submitLabel,
  onDone,
}: {
  submitLabel: string;
  onDone: () => void | Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = passwordProblem(password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    const result = await supabase.auth.updateUser({ password, data: { password_set: true } });
    if (result.error) {
      setBusy(false);
      setError(result.error.message);
      return;
    }
    await onDone();
    setBusy(false);
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <label className="field">
        New password
        <input
          required
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD_LENGTH}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <label className="field">
        Confirm new password
        <input
          required
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
      </label>
      <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters.</p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {busy ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
