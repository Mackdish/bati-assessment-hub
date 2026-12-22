import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { IssuedReport, VerificationResult } from "./model";
import { normaliseVerificationCode } from "./verification";

const reportType = z.enum(["board_report", "assessment_report", "trust_passport"]);

const REPORT_COLUMNS =
  "id,assessment_id,organization_id,report_type,verification_code,snapshot_hash,report_data,report_data_hash,issued_at,valid_until,status,revoked_at,revocation_reason";

/** Issues (or returns the already-issued) formal report for a READY, fully signed assessment. */
export const issueBatiReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ assessment_id: z.uuid(), report_type: reportType }))
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as any).rpc("issue_bati_report", {
      _assessment_id: data.assessment_id,
      _report_type: data.report_type,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data as { id: string; verification_code: string; already_issued: boolean };
  });

/** Issued reports the caller can read (row-level security limits this to their organisations). */
export const listIssuedReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ assessment_id: z.uuid().optional() }))
  .handler(async ({ data, context }) => {
    let query = (context.supabase as any)
      .from("bati_issued_reports")
      .select(REPORT_COLUMNS)
      .order("issued_at", { ascending: false })
      .limit(200);
    if (data.assessment_id) query = query.eq("assessment_id", data.assessment_id);
    const result = await query;
    if (result.error) throw new Error(result.error.message);
    return (result.data ?? []) as IssuedReport[];
  });

export const revokeBatiReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ report_id: z.uuid(), reason: z.string().trim().min(10).max(1000) }))
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as any).rpc("revoke_bati_report", {
      _report_id: data.report_id,
      _reason: data.reason,
    });
    if (result.error) throw new Error(result.error.message);
    return { success: true };
  });

/** Public: anyone holding a verification code can confirm a report is genuine. */
export const verifyBatiReport = createServerFn({ method: "GET" })
  .inputValidator(z.object({ code: z.string().max(64) }))
  .handler(async ({ data }) => {
    const code = normaliseVerificationCode(data.code);
    if (!code) return { found: false as const, invalid: true as const };
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Verification is temporarily unavailable.");
    const anon = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const result = await (anon as any).rpc("verify_bati_report", { _code: code });
    if (result.error) throw new Error("Verification is temporarily unavailable.");
    if (!result.data) return { found: false as const, invalid: false as const };
    return { found: true as const, report: result.data as VerificationResult };
  });

/** What the caller may do with formal reports for one organisation (enforced again in the database). */
export const getReportPermissions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ organization_id: z.uuid() }))
  .handler(async ({ data, context }) => {
    const sb = context.supabase as any;
    const [update, admin] = await Promise.all([
      sb.rpc("has_org_permission", {
        _org: data.organization_id,
        _permission: "assessment.update",
        _user: context.userId,
      }),
      sb.rpc("is_org_admin", { _org: data.organization_id, _user: context.userId }),
    ]);
    return { canIssue: update.data === true, canRevoke: admin.data === true };
  });
