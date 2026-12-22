// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { computeBati } from "../features/assessments/scoring";

const env = {
  url: process.env["SUPABASE_URL"],
  anon: process.env["SUPABASE_ANON_KEY"],
  email: process.env["BATI_SCORING_ASSESSOR_EMAIL"],
  password: process.env["BATI_SCORING_ASSESSOR_PASSWORD"],
  goldenId: process.env["BATI_SCORING_GOLDEN_ASSESSMENT_ID"],
  unscoredId: process.env["BATI_SCORING_UNSCORED_ASSESSMENT_ID"],
};
const configured = Boolean(env.url && env.anon && env.email && env.password && env.goldenId);
const integration = describe.skipIf(!configured);
let client: SupabaseClient | null = null;
const db = () => {
  if (!client) throw new Error("Scoring integration client was not initialised");
  return client;
};
beforeAll(async () => {
  if (!configured) return;
  client = createClient(env.url!, env.anon!, { auth: { persistSession: false } });
  const signedIn = await client.auth.signInWithPassword({
    email: env.email!,
    password: env.password!,
  });
  expect(signedIn.error).toBeNull();
});
integration("authenticated BATI v1.2 scoring integration", () => {
  it("reproduces the seeded 120-control golden regression scenario and persists an immutable run", async () => {
    const { data: assessment, error: assessmentError } = await (db() as any)
      .from("assessments")
      .select(
        "id,organization_id,methodology_version_id,sector,reference_date,testing_reliability,lifecycle_status,score_input_revision",
      )
      .eq("id", env.goldenId)
      .single();
    expect(assessmentError).toBeNull();
    expect(assessment.sector).toBe("Enterprise");
    expect(assessment.methodology_version_id).toBe("b46e12b8-fed6-56fd-b19e-95af9fc1428c");
    expect(assessment.reference_date).toBe("2026-11-30");
    expect(assessment.lifecycle_status).toBe("Completed");
    const [controls, evaluations, evidence, oas] = await Promise.all([
      (client as any)
        .from("controls")
        .select("id,control_id,service_id,risk_class,risk_weight,critical,applicable_status")
        .eq("methodology_version_id", assessment.methodology_version_id)
        .order("position"),
      (client as any)
        .from("control_assessments")
        .select("control_id,applicability,score,test_result,finding_severity,due_date,evidence_id")
        .eq("assessment_id", assessment.id),
      (client as any)
        .from("evidence_records")
        .select("id,evidence_score,review_date")
        .eq("organization_id", assessment.organization_id)
        .eq("assessment_id", assessment.id),
      (client as any)
        .from("assessment_oas_inputs")
        .select("component,score,justification,set_by")
        .eq("assessment_id", assessment.id),
    ]);
    for (const result of [controls, evaluations, evidence, oas]) expect(result.error).toBeNull();
    expect(controls.data).toHaveLength(120);
    const score = computeBati({
      assessment,
      controls: controls.data,
      evaluations: evaluations.data,
      evidence: evidence.data,
      oasInputs: oas.data,
      testingReliability: assessment.testing_reliability,
      asOf: assessment.reference_date,
    });
    expect(score).not.toBeNull();
    expect(score).toMatchObject({
      ces: 73.62,
      eas: 48.62,
      oas: 74.5,
      raw: 68.71,
      final: 68.71,
      gateCap: 100,
      trustLevel: "Controlled",
      confidence: 73,
      confidenceLevel: "Moderate",
      trustGap: 25,
    });
    expect(score!.services.map((s) => s.combined)).toEqual([
      60, 61.96, 60, 61.83, 63.17, 60.71, 61.83, 60.17, 59.67, 63.75,
    ]);
    expect(score!.dimensions.map((d) => d.combined)).toEqual([62.79, 60, 61.29, 62.5, 59.92]);
    const payload = {
      ...score,
      raw: score!.raw,
      final: score!.final,
      gate_cap: score!.gateCap,
      gate_reason: score!.gateReason,
      gate_controls: score!.gateControls,
      trust_level: score!.trustLevel,
      confidence: score!.confidence,
      confidence_level: score!.confidenceLevel,
      trust_gap: score!.trustGap,
      service_scores: score!.services,
      dimension_scores: score!.dimensions,
      methodology_version_id: assessment.methodology_version_id,
      source_revision: assessment.score_input_revision,
    };
    const persisted = await db().rpc("persist_bati_score_run", {
      _assessment_id: assessment.id,
      _payload: payload,
    } as any);
    expect(persisted.error).toBeNull();
    const [run, updated] = await Promise.all([
      (client as any).from("assessment_score_runs").select("*").eq("id", persisted.data).single(),
      (client as any).from("assessments").select("ces,eas,oas").eq("id", assessment.id).single(),
    ]);
    expect(run.error).toBeNull();
    expect(run.data).toMatchObject({
      ces: 73.62,
      eas: 48.62,
      oas: 74.5,
      raw_score: 68.71,
      final_score: 68.71,
      gate_cap: 100,
      trust_level: "Controlled",
      confidence: 73,
      confidence_level: "Moderate",
      trust_gap: 25,
    });
    expect(updated.error).toBeNull();
    expect(updated.data).toEqual({ ces: 73.62, eas: 48.62, oas: 74.5 });
    const immutable = await (client as any)
      .from("assessment_score_runs")
      .update({ final_score: 0 })
      .eq("id", persisted.data);
    expect(immutable.error).not.toBeNull();
  });
  it.skipIf(!env.unscoredId)(
    "returns not yet scored for an assessment with no numeric control evaluations",
    async () => {
      const { data: assessment, error } = await (client as any)
        .from("assessments")
        .select(
          "id,organization_id,methodology_version_id,sector,reference_date,testing_reliability,score_input_revision",
        )
        .eq("id", env.unscoredId)
        .single();
      expect(error).toBeNull();
      const [controls, evaluations, evidence, oas] = await Promise.all([
        (client as any)
          .from("controls")
          .select("id,control_id,service_id,risk_class,risk_weight,critical,applicable_status")
          .eq("methodology_version_id", assessment.methodology_version_id),
        (client as any)
          .from("control_assessments")
          .select(
            "control_id,applicability,score,test_result,finding_severity,due_date,evidence_id",
          )
          .eq("assessment_id", assessment.id),
        (client as any)
          .from("evidence_records")
          .select("id,evidence_score,review_date")
          .eq("assessment_id", assessment.id),
        (client as any)
          .from("assessment_oas_inputs")
          .select("component,score,justification,set_by")
          .eq("assessment_id", assessment.id),
      ]);
      expect(
        computeBati({
          assessment,
          controls: controls.data ?? [],
          evaluations: evaluations.data ?? [],
          evidence: evidence.data ?? [],
          oasInputs: oas.data ?? [],
          testingReliability: assessment.testing_reliability,
          asOf: assessment.reference_date,
        }),
      ).toBeNull();
      const cleared = await db().rpc("clear_bati_current_score", {
        _assessment_id: assessment.id,
        _source_revision: assessment.score_input_revision,
      } as any);
      expect(cleared.error).toBeNull();
      const summary = await (client as any)
        .from("assessments")
        .select("ces,eas,oas,latest_score_run_id")
        .eq("id", assessment.id)
        .single();
      expect(summary.error).toBeNull();
      expect(summary.data).toEqual({ ces: null, eas: null, oas: null, latest_score_run_id: null });
    },
  );
});
