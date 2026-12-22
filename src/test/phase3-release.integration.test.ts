// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const env = {
  url: process.env["SUPABASE_URL"],
  anon: process.env["SUPABASE_ANON_KEY"],
  assessmentId: process.env["BATI_RELEASE_TEST_ASSESSMENT_ID"],
  assessorEmail: process.env["BATI_RELEASE_ASSESSOR_EMAIL"],
  assessorPassword: process.env["BATI_RELEASE_ASSESSOR_PASSWORD"],
  reviewerEmail: process.env["BATI_RELEASE_REVIEWER_EMAIL"],
  reviewerPassword: process.env["BATI_RELEASE_REVIEWER_PASSWORD"],
  managementEmail: process.env["BATI_RELEASE_MANAGEMENT_EMAIL"],
  managementPassword: process.env["BATI_RELEASE_MANAGEMENT_PASSWORD"],
  boardEmail: process.env["BATI_RELEASE_BOARD_EMAIL"],
  boardPassword: process.env["BATI_RELEASE_BOARD_PASSWORD"],
};
const configured = Object.values(env).every(Boolean);
const integration = describe.skipIf(!configured);
const clients: Record<string, SupabaseClient> = {};
async function signIn(key: string, email: string, password: string) {
  const client = createClient(env.url!, env.anon!, { auth: { persistSession: false } });
  const result = await client.auth.signInWithPassword({ email, password });
  expect(result.error).toBeNull();
  clients[key] = client;
}
const db = (key: string) => clients[key]!;
async function sign(
  key: string,
  type: "assessor" | "independent_reviewer" | "management_attestation" | "board_committee",
) {
  return (db(key) as any).rpc("sign_bati_assessment_release", {
    _assessment_id: env.assessmentId,
    _signoff_type: type,
    _attestation_text: `I attest to the BATI result snapshot as the authorised ${type.replaceAll("_", " ")} signer.`,
  });
}
async function gate(key = "assessor") {
  return (db(key) as any).rpc("get_bati_assessment_release_gate", {
    _assessment_id: env.assessmentId,
  });
}
beforeAll(async () => {
  if (!configured) return;
  await Promise.all([
    signIn("assessor", env.assessorEmail!, env.assessorPassword!),
    signIn("reviewer", env.reviewerEmail!, env.reviewerPassword!),
    signIn("management", env.managementEmail!, env.managementPassword!),
    signIn("board", env.boardEmail!, env.boardPassword!),
  ]);
});
integration("authenticated BATI Phase 3 release workflow", () => {
  it("enforces ordered independent sign-offs, then invalidates all signatures after an input change", async () => {
    const initial = await gate();
    expect(initial.error).toBeNull();
    expect(initial.data.release_status).toBe("NOT READY FOR FORMAL ISSUE");
    expect(initial.data.snapshot_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(initial.data.evidence_coverage).toBeGreaterThanOrEqual(75);
    expect(
      initial.data.checks.find((item: any) => item.key === "no_critical_gate_cap")?.status,
    ).toBe("PASS");
    expect(initial.data.signoffs.filter((item: any) => item.status === "SIGNED")).toHaveLength(0);

    const outOfOrder = await sign("management", "management_attestation");
    expect(outOfOrder.error?.message).toMatch(/completed in order/);

    const assessorSignoff = await sign("assessor", "assessor");
    expect(assessorSignoff.error).toBeNull();

    // The assessor fixture user is deliberately also granted assessment.review,
    // so this proves the database's identity-separation rule, not just RBAC denial.
    const samePersonReviewer = await sign("assessor", "independent_reviewer");
    expect(samePersonReviewer.error?.message).toMatch(/different person/);

    const reviewerSignoff = await sign("reviewer", "independent_reviewer");
    expect(reviewerSignoff.error).toBeNull();
    const managementSignoff = await sign("management", "management_attestation");
    expect(managementSignoff.error).toBeNull();
    const boardSignoff = await sign("board", "board_committee");
    expect(boardSignoff.error).toBeNull();

    const ready = await gate();
    expect(ready.error).toBeNull();
    expect(ready.data.checks).toHaveLength(7);
    expect(ready.data.checks.every((item: any) => item.status === "PASS")).toBe(true);
    expect(ready.data.release_status).toBe("READY");

    const { data: assessment, error: readError } = await db("assessor")
      .from("assessments")
      .select("reference_date")
      .eq("id", env.assessmentId)
      .single();
    expect(readError).toBeNull();
    const nextDate = new Date(
      new Date(assessment!.reference_date + "T00:00:00Z").getTime() + 86400000,
    )
      .toISOString()
      .slice(0, 10);
    const changed = await db("assessor")
      .from("assessments")
      .update({ reference_date: nextDate })
      .eq("id", env.assessmentId);
    expect(changed.error).toBeNull();

    const invalidated = await gate();
    expect(invalidated.error).toBeNull();
    expect(invalidated.data.release_status).toBe("NOT READY FOR FORMAL ISSUE");
    expect(invalidated.data.signoffs).toHaveLength(4);
    expect(invalidated.data.signoffs.every((item: any) => item.status === "INVALIDATED")).toBe(
      true,
    );
    expect(
      invalidated.data.signoffs.every((item: any) =>
        item.invalidation_reason?.includes("Scoring inputs changed"),
      ),
    ).toBe(true);
  });
});
