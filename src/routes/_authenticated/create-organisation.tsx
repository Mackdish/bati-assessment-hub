import { useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { batiHead } from "@/features/bati/routing";
import { organisationInput } from "@/features/bati/onboarding";
import { SECTORS } from "@/features/bati/scoring-config";
import { createOrganisation } from "@/features/bati/onboarding.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/create-organisation")({
  head: () =>
    batiHead(
      "Create your organisation",
      "Set up your organisation’s private Backspace AI Trust™ assessment workspace.",
    ),
  component: CreateOrganisation,
});
function CreateOrganisation() {
  const navigate = useNavigate(),
    queryClient = useQueryClient(),
    create = useServerFn(createOrganisation);
  const [name, setName] = useState(""),
    [sector, setSector] = useState(""),
    [country, setCountry] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const requestId = useRef<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    requestId.current ??= crypto.randomUUID();
    const input = organisationInput.safeParse({
      requestId: requestId.current,
      name,
      sector,
      country,
    });
    if (!input.success) {
      setError(input.error.issues[0]?.message ?? "Check your organisation details");
      return;
    }
    setBusy(true);
    try {
      await create({ data: input.data });
      await queryClient.invalidateQueries({ queryKey: ["bati"] });
      await navigate({
        to: "/$role/$section",
        params: { role: "client", section: "organizations" },
      });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Organisation creation failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth" });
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
          <Building2 className="text-primary mb-4" size={28} />
          <h1>Create your organisation</h1>
          <p>Your organisation’s assessment workspace.</p>
          <form className="form-grid" onSubmit={submit}>
            <label className="field">
              Organisation name
              <input
                required
                minLength={2}
                maxLength={150}
                autoComplete="organization"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field">
              Sector
              <select required value={sector} onChange={(e) => setSector(e.target.value)}>
                <option value="">Choose a sector</option>
                {SECTORS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Country
              <input
                required
                minLength={2}
                maxLength={80}
                autoComplete="country-name"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Creating organisation…" : "Create organisation"}
              <ArrowRight />
            </Button>
          </form>
          <div className="auth-foot">
            <Button variant="link" onClick={signOut}>
              Sign out
            </Button>
            <Button variant="link" asChild>
              <Link to="/">Return to home</Link>
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
