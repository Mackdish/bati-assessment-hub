import { useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/bati/primitives";
import { batiHead } from "@/features/bati/routing";
import { REPORT_LABELS, type VerificationResult } from "@/features/reports/model";
import { verifyBatiReport } from "@/features/reports/reports.functions";
import { normaliseVerificationCode } from "@/features/reports/verification";

type Lookup =
  | { state: "idle" }
  | { state: "invalid" }
  | { state: "not-found"; code: string }
  | { state: "error" }
  | { state: "found"; report: VerificationResult };

export const Route = createFileRoute("/verify")({
  validateSearch: (search: Record<string, unknown>): { code?: string } =>
    typeof search["code"] === "string" && search["code"]
      ? { code: search["code"].slice(0, 64) }
      : {},
  loaderDeps: ({ search }) => ({ code: search.code }),
  loader: async ({ deps }): Promise<Lookup> => {
    if (!deps.code) return { state: "idle" };
    const code = normaliseVerificationCode(deps.code);
    if (!code) return { state: "invalid" };
    try {
      const result = await verifyBatiReport({ data: { code } });
      if (result.found) return { state: "found", report: result.report };
      return result.invalid ? { state: "invalid" } : { state: "not-found", code };
    } catch {
      return { state: "error" };
    }
  },
  head: () =>
    batiHead(
      "Verify a BATI report",
      "Check that a BATI Board Report, Assessment Report or Trust Passport is genuine and current.",
    ),
  component: VerifyPage,
});

const STATUS_TEXT: Record<
  VerificationResult["status"],
  { title: string; body: string; tone: string }
> = {
  VALID: {
    title: "Genuine and valid",
    body: "This report was formally issued on the BATI platform and is currently valid.",
    tone: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  EXPIRED: {
    title: "Genuine but expired",
    body: "This report was formally issued on the BATI platform, but its validity period has ended.",
    tone: "border-amber-300 bg-amber-50 text-amber-900",
  },
  REVOKED: {
    title: "Revoked",
    body: "This report was issued on the BATI platform but has since been revoked by the organisation. Do not rely on it.",
    tone: "border-red-300 bg-red-50 text-red-900",
  },
};

const day = (value: string | null) => (value ? new Date(value).toISOString().slice(0, 10) : "—");

function VerifyPage() {
  const lookup = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/verify" });
  const [input, setInput] = useState(search.code ?? "");
  const [formError, setFormError] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = normaliseVerificationCode(input);
    if (!code) {
      setFormError("Enter the code printed on the report, for example BATI-1A2B-3C4D-5E6F-7A8B.");
      return;
    }
    setFormError("");
    void navigate({ search: { code } });
  }

  return (
    <main className="auth-page">
      <section className="auth-card w-full max-w-[640px]">
        <Link to="/">
          <Brand />
        </Link>
        <h1 className="mt-8">Verify a BATI report</h1>
        <p className="text-sm text-muted-foreground">
          Enter the verification code printed on a Board Report, Assessment Report or Trust
          Passport.
        </p>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="verification-code" className="sr-only">
            Verification code
          </label>
          <input
            id="verification-code"
            className="flex-1 rounded-md border px-3 py-2 font-mono text-sm uppercase"
            placeholder="BATI-XXXX-XXXX-XXXX-XXXX"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit">Verify</Button>
        </form>
        {formError && (
          <p role="alert" className="form-error mt-2">
            {formError}
          </p>
        )}
        <div className="mt-6" aria-live="polite">
          {lookup.state === "invalid" && (
            <p role="alert" className="form-error">
              That is not a valid BATI verification code. Check the code on the report and try
              again.
            </p>
          )}
          {lookup.state === "error" && (
            <p role="alert" className="form-error">
              Verification is temporarily unavailable. Please try again shortly.
            </p>
          )}
          {lookup.state === "not-found" && (
            <div className="rounded-md border border-red-300 bg-red-50 p-4 text-red-900">
              <p className="font-semibold">No report found</p>
              <p className="mt-1 text-sm">
                No BATI report was issued with the code {lookup.code}. The document may not be
                genuine.
              </p>
            </div>
          )}
          {lookup.state === "found" && <Result report={lookup.report} />}
        </div>
      </section>
    </main>
  );
}

function Result({ report }: { report: VerificationResult }) {
  const status = STATUS_TEXT[report.status];
  const rows: [string, string][] = [
    ["Report", REPORT_LABELS[report.report_type] ?? report.report_type],
    [
      "Assessment type",
      report.assurance_type === "self"
        ? "Self-assessment (scored by the organisation's own assessors)"
        : "Independent assessment (scored by a Backspace AI Trust assessor)",
    ],
    ["Organisation", report.organization_name],
    ["Assessment", `${report.assessment_reference} · ${report.assessment_period}`],
    ["Reference date", day(report.reference_date)],
    ["Methodology", report.methodology],
    ["BATI score", `${Number(report.final_score).toFixed(1)} / 100`],
    ["Trust level", report.trust_level],
    ["Assurance confidence", report.confidence_level],
    ["Issued", day(report.issued_at)],
    ...(report.valid_until
      ? ([["Valid until", day(report.valid_until)]] as [string, string][])
      : []),
    ...(report.revoked_at ? ([["Revoked", day(report.revoked_at)]] as [string, string][]) : []),
  ];
  return (
    <div className="space-y-4">
      <div className={`rounded-md border p-4 ${status.tone}`}>
        <p className="font-semibold">{status.title}</p>
        <p className="mt-1 text-sm">{status.body}</p>
        <p className="mt-2 font-mono text-xs">{report.verification_code}</p>
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-[180px_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <div>
        <p className="text-sm font-medium">Sign-off chain</p>
        <ol className="mt-1 list-decimal pl-5 text-sm">
          {report.signoffs.map((s) => (
            <li key={`${s.signer_role}-${s.signed_at}`}>
              {s.signer_role} · {day(s.signed_at)}
            </li>
          ))}
        </ol>
      </div>
      <p className="break-all text-xs text-muted-foreground">
        Result snapshot SHA-256: {report.snapshot_hash}
      </p>
      <p className="text-xs text-muted-foreground">
        A BATI report states an assessment result at its reference date. It is not a regulatory
        licence or certification.
      </p>
    </div>
  );
}
