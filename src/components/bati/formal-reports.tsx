import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import {
  getReportPermissions,
  issueBatiReport,
  listIssuedReports,
  revokeBatiReport,
} from "@/features/reports/reports.functions";
import {
  REPORT_DESCRIPTIONS,
  REPORT_LABELS,
  REPORT_TYPES,
  reportFileName,
  verificationUrl,
  type IssuedReport,
  type ReportType,
} from "@/features/reports/model";
import { Empty, Panel } from "./primitives";

const issuedReportsKey = (scope: string) => ["bati-issued-reports", scope] as const;

export function useReportPermissions(organizationId: string | undefined) {
  const get = useServerFn(getReportPermissions);
  return (
    useQuery({
      queryKey: ["bati-report-permissions", organizationId],
      queryFn: () => get({ data: { organization_id: organizationId! } }),
      enabled: !!organizationId,
      staleTime: 60_000,
    }).data ?? { canIssue: false, canRevoke: false }
  );
}

/** Builds the PDF in the browser from the issued copy and starts the download. */
async function downloadReport(report: IssuedReport) {
  const { buildReportPdf } = await import("@/features/reports/pdf");
  const bytes = await buildReportPdf(report, window.location.origin);
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = reportFileName(report);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

function useIssuedReports(scope: string, assessmentId?: string) {
  const list = useServerFn(listIssuedReports);
  return useQuery({
    queryKey: issuedReportsKey(scope),
    queryFn: () => list({ data: assessmentId ? { assessment_id: assessmentId } : {} }),
  });
}

function StatusBadge({ report }: { report: IssuedReport }) {
  const expired =
    report.status === "ISSUED" && report.valid_until && new Date(report.valid_until) < new Date();
  const label = report.status === "REVOKED" ? "Revoked" : expired ? "Expired" : "Valid";
  const tone =
    label === "Valid"
      ? "bg-emerald-100 text-emerald-800"
      : label === "Expired"
        ? "bg-amber-100 text-amber-800"
        : "bg-red-100 text-red-800";
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${tone}`}>{label}</span>;
}

function DownloadButton({ report }: { report: IssuedReport }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <span className="inline-flex flex-col items-end">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await downloadReport(report);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Unable to build the PDF.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Preparing…" : "Download PDF"}
      </Button>
      {error && <span className="mt-1 text-xs text-destructive">{error}</span>}
    </span>
  );
}

/** Results page: issue and download the three formal reports once the release gate is READY. */
export function FormalReportsPanel({
  assessmentId,
  ready,
  completed,
  organizationId,
}: {
  assessmentId: string;
  ready: boolean;
  completed: boolean;
  organizationId: string;
}) {
  const { canIssue } = useReportPermissions(organizationId);
  const queryClient = useQueryClient();
  const issue = useServerFn(issueBatiReport);
  const { data: reports = [], isLoading } = useIssuedReports(assessmentId, assessmentId);
  const [busy, setBusy] = useState<ReportType | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const current = (type: ReportType) =>
    reports.find((r) => r.report_type === type && r.status === "ISSUED");
  const issuable = ready && completed;

  async function issueReport(type: ReportType) {
    setBusy(type);
    setError("");
    setMessage("");
    try {
      const result = await issue({ data: { assessment_id: assessmentId, report_type: type } });
      await queryClient.invalidateQueries({ queryKey: ["bati-issued-reports"] });
      setMessage(
        `${REPORT_LABELS[type]} ${result.already_issued ? "was already issued" : "issued"} · verification code ${result.verification_code}`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to issue the report.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      id="formal-reports"
      aria-label="Formal reports"
      className="space-y-4 rounded-lg border bg-card p-5"
    >
      <div>
        <h2 className="text-lg font-semibold">Formal reports</h2>
        <p className="text-sm text-muted-foreground">
          Issued reports are frozen copies of the signed result. Each carries a verification code
          that anyone can check on the public verification page.
        </p>
      </div>
      {!issuable && (
        <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          {!completed
            ? "Complete the assessment, rescore it and collect all four sign-offs to issue formal reports."
            : "The release gate must be READY, with all four sign-offs on the current result, before reports can be issued."}
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {message && <p className="text-sm text-emerald-700">{message}</p>}
      <div className="grid gap-3 md:grid-cols-3">
        {REPORT_TYPES.map((type) => {
          const report = current(type);
          return (
            <div key={type} className="flex flex-col justify-between gap-3 rounded-md border p-4">
              <div>
                <p className="font-medium">{REPORT_LABELS[type]}</p>
                <p className="mt-1 text-xs text-muted-foreground">{REPORT_DESCRIPTIONS[type]}</p>
                {report && (
                  <p className="mt-2 font-mono text-xs">
                    {report.verification_code} <StatusBadge report={report} />
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {report ? (
                  <>
                    <DownloadButton report={report} />
                    <Button size="sm" variant="ghost" asChild>
                      <a
                        href={verificationUrl(window.location.origin, report.verification_code)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Verify
                      </a>
                    </Button>
                  </>
                ) : canIssue ? (
                  <Button
                    size="sm"
                    disabled={!issuable || busy !== null || isLoading}
                    onClick={() => issueReport(type)}
                  >
                    {busy === type ? "Issuing…" : "Issue report"}
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">Not issued yet</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Reports & Certification section: every issued report for the selected organisation. */
export function IssuedReportsList({ organizationId }: { organizationId: string }) {
  const { canRevoke } = useReportPermissions(organizationId);
  const queryClient = useQueryClient();
  const revoke = useServerFn(revokeBatiReport);
  const { data = [], isLoading, error } = useIssuedReports("all");
  const reports = data.filter((r) => r.organization_id === organizationId);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState("");

  async function confirmRevoke(id: string) {
    setFeedback("");
    try {
      await revoke({ data: { report_id: id, reason: reason.trim() } });
      setRevoking(null);
      setReason("");
      await queryClient.invalidateQueries({ queryKey: ["bati-issued-reports"] });
      setFeedback("Report revoked. Its verification page now shows it as revoked.");
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Unable to revoke the report.");
    }
  }

  return (
    <Panel
      title="Issued formal reports"
      subtitle="Signed Board Reports, Assessment Reports and Trust Passports, with their public verification codes."
    >
      {feedback && <p className="mb-3 text-sm">{feedback}</p>}
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading issued reports…</p>
      ) : error ? (
        <p className="text-sm text-destructive">Issued reports could not be loaded.</p>
      ) : !reports.length ? (
        <Empty
          title="No formal reports issued"
          description="Formal reports are issued from an assessment's results page once its release gate is READY."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                {["Report", "Assessment", "Verification code", "Issued", "Status", ""].map((h) => (
                  <th className="p-3" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr className="border-b align-top" key={r.id}>
                  <td className="p-3 font-medium">{REPORT_LABELS[r.report_type]}</td>
                  <td className="p-3">{r.report_data.assessment.reference}</td>
                  <td className="p-3 font-mono text-xs">
                    <a
                      className="underline"
                      href={verificationUrl(window.location.origin, r.verification_code)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {r.verification_code}
                    </a>
                  </td>
                  <td className="p-3">{new Date(r.issued_at).toLocaleDateString()}</td>
                  <td className="p-3">
                    <StatusBadge report={r} />
                    {r.revocation_reason && (
                      <p className="mt-1 text-xs text-muted-foreground">{r.revocation_reason}</p>
                    )}
                  </td>
                  <td className="space-y-2 p-3 text-right">
                    <DownloadButton report={r} />
                    {canRevoke && r.status === "ISSUED" && revoking !== r.id && (
                      <div>
                        <Button size="sm" variant="ghost" onClick={() => setRevoking(r.id)}>
                          Revoke
                        </Button>
                      </div>
                    )}
                    {revoking === r.id && (
                      <div className="ml-auto max-w-xs space-y-2 text-left">
                        <label className="text-xs" htmlFor={`revoke-${r.id}`}>
                          Reason for revoking (shown on the verification record)
                        </label>
                        <textarea
                          id={`revoke-${r.id}`}
                          className="w-full rounded-md border p-2 text-sm"
                          rows={2}
                          value={reason}
                          onChange={(e) => setReason(e.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" onClick={() => setRevoking(null)}>
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={reason.trim().length < 10}
                            onClick={() => confirmRevoke(r.id)}
                          >
                            Revoke report
                          </Button>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
