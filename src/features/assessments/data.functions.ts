import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assessmentSchema, evaluationSchema } from "./model";
import { sectorSchema } from "@/features/bati/scoring-config";
import { computeBati } from "./scoring";
import { deriveOperationalOas } from "./operational";
import { z } from "zod";
import {
  DB_CONCURRENCY,
  MAX_HISTORY_ROWS,
  MAX_RECOMPUTES_PER_REQUEST,
  MAX_RELEASE_EVENTS,
  MAX_SCORE_RUN_HISTORY,
  RECOMPUTE_TIME_BUDGET_MS,
  SCORE_RUN_SUMMARY_COLUMNS,
  chunk,
  drainWithinBudget,
  mapWithConcurrency,
  mergeScoreRuns,
  readPages,
} from "./loading";
async function computeBatiForContext(context: any, assessmentId: string) {
  const db = context.supabase as any;
  const { data: assessment, error: assessmentError } = await db
    .from("assessments")
    .select(
      "id,organization_id,methodology_version_id,sector,reference_date,testing_reliability,score_input_revision",
    )
    .eq("id", assessmentId)
    .maybeSingle();
  if (assessmentError || !assessment)
    throw new Error(assessmentError?.message ?? "Assessment not found");
  const permission = await db.rpc("has_org_permission", {
    _org: assessment.organization_id,
    _permission: "assessment.update",
  });
  if (permission.error || !permission.data)
    throw new Error("Assessment update permission required");
  const [
    controlsResult,
    evaluationsResult,
    evidenceResult,
    oasResult,
    incidentsResult,
    remediationsResult,
    modelsResult,
    registerLinksResult,
  ] = await Promise.all([
    db
      .from("controls")
      .select("id,control_id,service_id,risk_class,risk_weight,critical,applicable_status")
      .eq("methodology_version_id", assessment.methodology_version_id)
      .order("position"),
    db
      .from("control_assessments")
      .select("control_id,applicability,score,test_result,finding_severity,due_date,evidence_id")
      .eq("assessment_id", assessment.id),
    db
      .from("evidence_records")
      .select("id,evidence_score,review_date,control_id")
      .eq("organization_id", assessment.organization_id)
      .eq("assessment_id", assessment.id),
    db
      .from("assessment_oas_inputs")
      .select(
        "component,score,justification,set_by,suggested_score,suggestion_derivation,is_override,override_justification",
      )
      .eq("assessment_id", assessment.id),
    db
      .from("incidents")
      .select("id,reference,risk_level,status,containment_deadline,ai_system_id,due_date,closed_at")
      .eq("organization_id", assessment.organization_id),
    db
      .from("remediation_actions")
      .select("id,reference,status,due_date,closed_at,closure_evidence,control_id")
      .eq("organization_id", assessment.organization_id),
    db
      .from("model_registry")
      .select("id,reference,status,monitoring_status,risk_level,ai_system_id")
      .eq("organization_id", assessment.organization_id),
    db
      .from("assessment_control_register_links")
      .select("control_id,entity_type,entity_id")
      .eq("assessment_id", assessment.id),
  ]);
  for (const result of [
    controlsResult,
    evaluationsResult,
    evidenceResult,
    oasResult,
    incidentsResult,
    remediationsResult,
    modelsResult,
    registerLinksResult,
  ])
    if (result.error) throw new Error(result.error.message);
  const asOf = assessment.reference_date;
  if (!asOf) throw new Error("Set the assessment reference date before scoring");
  const incidentRows = (incidentsResult.data ?? []).map((incident: any) => ({
    ...incident,
    control_ids: (registerLinksResult.data ?? [])
      .filter(
        (link: any) =>
          (link.entity_type === "incident" && link.entity_id === incident.id) ||
          (link.entity_type === "ai_system" && link.entity_id === incident.ai_system_id),
      )
      .map((link: any) => link.control_id),
  }));
  const liveOasSuggestions = deriveOperationalOas({
    models: modelsResult.data ?? [],
    incidents: incidentsResult.data ?? [],
    remediations: remediationsResult.data ?? [],
  });
  const persistedOasInputs = oasResult.data ?? [];
  const effectiveOasInputs = ["monitoring", "incident", "remediation", "management"].flatMap(
    (component: any) => {
      const row = persistedOasInputs.find((item: any) => item.component === component);
      if (component === "management") return row ? [row] : [];
      if (row?.is_override) return [row];
      const suggestion = liveOasSuggestions[component as "monitoring" | "incident" | "remediation"];
      if (suggestion.score !== null)
        return [
          {
            component,
            score: suggestion.score,
            justification: row?.justification ?? "Derived from current operational registers.",
            set_by: row?.set_by ?? "register-derived",
          },
        ];
      return row ? [row] : [];
    },
  );
  const score = computeBati({
    assessment,
    controls: controlsResult.data ?? [],
    evaluations: evaluationsResult.data ?? [],
    evidence: evidenceResult.data ?? [],
    oasInputs: effectiveOasInputs,
    incidents: incidentRows,
    testingReliability: assessment.testing_reliability,
    asOf,
  });
  if (!score) {
    const cleared = await db.rpc("clear_bati_current_score", {
      _assessment_id: assessment.id,
      _source_revision: assessment.score_input_revision,
    });
    if (cleared.error) throw new Error(cleared.error.message);
    return { status: "not_yet_scored" as const, score: null };
  }
  const payload = {
    ...score,
    raw: score.raw,
    final: score.final,
    gate_cap: score.gateCap,
    gate_reason: score.gateReason,
    gate_controls: score.gateControls,
    critical_incidents: score.criticalIncidentGate.incidents,
    trust_level: score.trustLevel,
    confidence: score.confidence,
    confidence_level: score.confidenceLevel,
    trust_gap: score.trustGap,
    service_scores: score.services,
    dimension_scores: score.dimensions,
    methodology_version_id: assessment.methodology_version_id,
    source_revision: assessment.score_input_revision,
  };
  const persisted = await db.rpc("persist_bati_score_run", {
    _assessment_id: assessment.id,
    _payload: payload,
  });
  if (persisted.error) throw new Error(persisted.error.message);
  return { status: "scored" as const, score, runId: persisted.data };
}
/** The caller's organisations with what they may do there (self-service tenants). */
async function loadMyOrganizations(db: any, userId: string) {
  const result = await db
    .from("organization_members")
    .select("organization_id,organization_roles(permissions,is_active)")
    .eq("user_id", userId);
  if (result.error) return [] as { id: string; isAdmin: boolean; canUpdate: boolean }[];
  return (result.data ?? []).map((m: any) => {
    const perms: string[] =
      m.organization_roles?.is_active === false ? [] : (m.organization_roles?.permissions ?? []);
    const isAdmin = perms.includes("manage_all");
    return {
      id: m.organization_id as string,
      isAdmin,
      canUpdate: isAdmin || perms.includes("assessment.update"),
    };
  });
}

/** Full rows (with service and dimension breakdowns) for each assessment's current score run. */
async function loadCurrentScoreRuns(db: any, assessments: any[]): Promise<any[]> {
  const ids = [
    ...new Set(assessments.map((a: any) => a.latest_score_run_id).filter(Boolean)),
  ] as string[];
  const pages = await mapWithConcurrency(chunk(ids, 100), DB_CONCURRENCY, async (batch) => {
    const result = await db.from("assessment_score_runs").select("*").in("id", batch);
    if (result.error) throw new Error(result.error.message);
    return (result.data ?? []) as any[];
  });
  return pages.flat();
}

export const getAssessmentWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const all = readPages;
    const pending = await context.supabase.rpc("list_due_bati_score_recomputes" as any, {});
    if (!pending.error) {
      // Bounded so a large backlog cannot stall the page; the rest runs on later loads.
      await drainWithinBudget(
        (pending.data ?? []) as Array<{ assessment_id: string }>,
        (item) => computeBatiForContext(context, item.assessment_id),
        { maxItems: MAX_RECOMPUTES_PER_REQUEST, budgetMs: RECOMPUTE_TIME_BUDGET_MS },
      );
    }
    const [
      assessments,
      organizations,
      services,
      controls,
      evaluations,
      assignments,
      profiles,
      roles,
      history,
      oasInputs,
      scoreRunSummaries,
      evidenceRecords,
      incidents,
      remediations,
      aiSystems,
      models,
      registerLinks,
    ] = await Promise.all([
      all((from, to) =>
        context.supabase
          .from("assessments")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
      all((from, to) =>
        context.supabase
          .from("organizations")
          .select("*")
          .order("name")
          .order("id")
          .range(from, to),
      ),
      all((from, to) =>
        context.supabase
          .from("assessment_services")
          .select("*")
          .order("position")
          .order("id")
          .range(from, to),
      ),
      all((from, to) =>
        context.supabase.from("controls").select("*").order("position").order("id").range(from, to),
      ),
      all((from, to) =>
        context.supabase.from("control_assessments").select("*").order("id").range(from, to),
      ),
      all((from, to) =>
        context.supabase.from("assessment_assignments").select("*").order("id").range(from, to),
      ),
      all((from, to) => context.supabase.from("profiles").select("*").order("id").range(from, to)),
      all((from, to) =>
        context.supabase.from("user_roles").select("*").order("id").range(from, to),
      ),
      all(
        (from, to) =>
          context.supabase
            .from("assessment_history")
            .select("*")
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to),
        MAX_HISTORY_ROWS,
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("assessment_oas_inputs")
          .select("*")
          .order("assessment_id")
          .order("component")
          .range(from, to),
      ),
      all(
        (from, to) =>
          (context.supabase as any)
            .from("assessment_score_runs")
            .select(SCORE_RUN_SUMMARY_COLUMNS)
            .order("computed_at", { ascending: false })
            .order("id")
            .range(from, to),
        MAX_SCORE_RUN_HISTORY,
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("evidence_records")
          .select(
            "id,organization_id,assessment_id,control_id,reference,title,evidence_score,review_date",
          )
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("incidents")
          .select("*")
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("remediation_actions")
          .select("*")
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("ai_systems")
          .select("*")
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("model_registry")
          .select("*")
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("assessment_control_register_links")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, to),
      ),
    ]);
    const oasSuggestions = assessments.map((assessment: any) => ({
      assessment_id: assessment.id,
      ...deriveOperationalOas({
        models: models.filter((row: any) => row.organization_id === assessment.organization_id),
        incidents: incidents.filter(
          (row: any) => row.organization_id === assessment.organization_id,
        ),
        remediations: remediations.filter(
          (row: any) => row.organization_id === assessment.organization_id,
        ),
      }),
    }));
    const scoreRuns = mergeScoreRuns(
      scoreRunSummaries,
      await loadCurrentScoreRuns(context.supabase, assessments),
    );
    // Limited concurrency: one call per assessment must not exhaust the connection pool.
    const releaseGates = await mapWithConcurrency(
      assessments,
      DB_CONCURRENCY,
      async (assessment: any) => {
        const result = await (context.supabase as any).rpc("get_bati_assessment_release_gate", {
          _assessment_id: assessment.id,
        });
        if (result.error) throw new Error(result.error.message);
        return result.data;
      },
    );
    const releaseEvents = await all(
      (from, to) =>
        (context.supabase as any)
          .from("assessment_release_events")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, to),
      MAX_RELEASE_EVENTS,
    );
    return {
      assessments,
      organizations,
      services,
      controls,
      evaluations,
      assignments,
      profiles,
      roles,
      history,
      oasInputs,
      scoreRuns,
      evidenceRecords,
      incidents,
      remediations,
      aiSystems,
      models,
      registerLinks,
      oasSuggestions,
      releaseGates,
      releaseEvents,
      myOrganizations: await loadMyOrganizations(context.supabase, context.userId),
      userId: context.userId,
    };
  });
export const manageAssessment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(assessmentSchema)
  .handler(async ({ data, context }) => {
    // The database decides: platform super administrators, or administrators of
    // the assessment's own organisation (self-service tenants).
    const result = await context.supabase.rpc("manage_bati_assessment", { payload: data as any });
    if (result.error) throw new Error(result.error.message);
    return { id: result.data };
  });
/** Permanently deletes an assessment. Organisation administrators (own, self-run) or super administrators; the database checks. */
export const deleteAssessment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({ assessment_id: z.uuid(), confirmation: z.string().trim().min(1).max(80) }),
  )
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as any).rpc("delete_bati_assessment", {
      _assessment_id: data.assessment_id,
      _confirmation: data.confirmation,
    });
    if (result.error) throw new Error(result.error.message);
    return result.data as {
      reference: string;
      evaluations: number;
      evidence_records: number;
      score_runs: number;
      reports: number;
    };
  });
/** Organisation administrators request a Draft assessment; super admins assign and schedule it. */
export const requestAssessment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z
      .object({
        organization_id: z.uuid(),
        period: z.string().trim().min(1).max(80),
        scope: z.string().trim().min(1).max(10000),
        sector: sectorSchema,
        reference_date: z.iso.date(),
        start_date: z.iso.date(),
        end_date: z.iso.date(),
        priority: z.enum(["Low", "Normal", "High", "Critical"]),
      })
      .refine((v) => v.end_date >= v.start_date, {
        message: "The end date must be on or after the start date",
        path: ["end_date"],
      }),
  )
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as any).rpc("request_bati_assessment", {
      _organization_id: data.organization_id,
      _period: data.period,
      _scope: data.scope,
      _sector: data.sector,
      _reference_date: data.reference_date,
      _start_date: data.start_date,
      _end_date: data.end_date,
      _priority: data.priority,
    });
    if (result.error) throw new Error(result.error.message);
    return { id: result.data as string };
  });
export const saveEvaluation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(evaluationSchema)
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("save_bati_evaluation", {
      payload: { ...data, evidence_id: data.evidence_id || null },
    });
    if (result.error) throw new Error(result.error.message);
    try {
      await computeBatiForContext(context, data.assessment_id);
    } catch {
      /* The database queue preserves the pending recomputation if scoring is temporarily unavailable. */
    }
    return result.data;
  });

const importRowSchema = evaluationSchema
  .omit({ assessment_id: true })
  .extend({ code: z.string().trim().min(1).max(40) });

/** Saves spreadsheet rows in one transaction, then recalculates the score. */
export const importEvaluations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z
      .object({
        assessment_id: z.uuid(),
        rows: z.array(importRowSchema).max(500),
        links: z
          .array(
            z.object({
              code: z.string().trim().min(1).max(40),
              control_id: z.uuid(),
              entity_type: z.enum(["ai_system", "model"]),
              entity_id: z.uuid(),
            }),
          )
          .max(1000)
          .optional(),
      })
      .refine((d) => d.rows.length > 0 || (d.links?.length ?? 0) > 0, "There is nothing to import"),
  )
  .handler(async ({ data, context }) => {
    const result = data.links?.length
      ? await (context.supabase as any).rpc("import_bati_evaluations", {
          _assessment_id: data.assessment_id,
          _rows: data.rows,
          _links: data.links,
        })
      : await (context.supabase as any).rpc("import_bati_evaluations", {
          _assessment_id: data.assessment_id,
          _rows: data.rows,
        });
    if (result.error) throw new Error(result.error.message);
    try {
      await computeBatiForContext(context, data.assessment_id);
    } catch {
      /* The recompute queue keeps the recalculation if scoring is temporarily unavailable. */
    }
    return result.data as { saved: number; linked?: number };
  });

export const computeBatiAssessment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ assessment_id: z.uuid() }))
  .handler(async ({ data, context }) => computeBatiForContext(context, data.assessment_id));

export const saveBatiScoringInputs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z
      .object({
        assessment_id: z.uuid(),
        testing_reliability: z.number().min(0).max(1),
        components: z
          .array(
            z.object({
              component: z.enum(["monitoring", "incident", "remediation", "management"]),
              score: z.number().min(0).max(100),
              justification: z.string().trim().min(10).max(5000),
              suggested_score: z.number().min(0).max(100).nullable(),
              suggestion_derivation: z.record(z.string(), z.unknown()),
              is_override: z.boolean(),
              override_justification: z.string().max(5000),
            }),
          )
          .length(4),
      })
      .refine((v) => new Set(v.components.map((x) => x.component)).size === 4, {
        message: "Provide each OAS component exactly once",
      }),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase as any;
    const saved = await db.rpc("save_bati_operational_scoring_inputs", {
      _assessment_id: data.assessment_id,
      _testing_reliability: data.testing_reliability,
      _components: data.components,
    });
    if (saved.error) throw new Error(saved.error.message);
    return computeBatiForContext(context, data.assessment_id);
  });
export const linkAssessmentControlRegisterRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      assessment_id: z.uuid(),
      control_id: z.uuid(),
      entity_type: z.enum(["evidence", "remediation", "ai_system", "model", "incident"]),
      entity_id: z.uuid(),
    }),
  )
  .handler(async ({ data, context }) => {
    const result = await context.supabase.rpc("link_bati_register_record_to_control" as any, {
      _assessment_id: data.assessment_id,
      _control_id: data.control_id,
      _entity_type: data.entity_type,
      _entity_id: data.entity_id,
    });
    if (result.error) throw new Error(result.error.message);
    return { success: true };
  });

export const signBatiAssessmentRelease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      assessment_id: z.uuid(),
      signoff_type: z.enum([
        "assessor",
        "independent_reviewer",
        "management_attestation",
        "board_committee",
      ]),
      attestation_text: z.string().trim().min(20).max(5000),
    }),
  )
  .handler(async ({ data, context }) => {
    const result = await (context.supabase as any).rpc("sign_bati_assessment_release", {
      _assessment_id: data.assessment_id,
      _signoff_type: data.signoff_type,
      _attestation_text: data.attestation_text,
    });
    if (result.error) throw new Error(result.error.message);
    return { signoff_id: result.data };
  });

/**
 * Read-only Phase 5 data loader. Unlike the assessment workspace loader, this
 * deliberately does not drain the scoring recompute queue or persist scores.
 * History and simulation must never cause live assessment writes.
 */
export const getPhase5Workspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const all = readPages;
    const [
      assessments,
      organizations,
      controls,
      evaluations,
      oasInputs,
      evidenceRecords,
      incidents,
      remediations,
      models,
      registerLinks,
    ] = await Promise.all([
      all((from, to) =>
        (context.supabase as any)
          .from("assessments")
          .select("*")
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      ),
      all((from, to) =>
        context.supabase
          .from("organizations")
          .select("*")
          .order("name")
          .order("id")
          .range(from, to),
      ),
      all((from, to) =>
        context.supabase.from("controls").select("*").order("position").order("id").range(from, to),
      ),
      all((from, to) =>
        context.supabase.from("control_assessments").select("*").order("id").range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("assessment_oas_inputs")
          .select("*")
          .order("assessment_id")
          .order("component")
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("evidence_records")
          .select(
            "id,organization_id,assessment_id,control_id,reference,title,evidence_score,review_date",
          )
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("incidents")
          .select("*")
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("remediation_actions")
          .select("*")
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("model_registry")
          .select("*")
          .order("updated_at", { ascending: false })
          .range(from, to),
      ),
      all((from, to) =>
        (context.supabase as any)
          .from("assessment_control_register_links")
          .select("*")
          .order("created_at", { ascending: false })
          .range(from, to),
      ),
    ]);
    // History and comparison use only each assessment's current run.
    const scoreRuns = await loadCurrentScoreRuns(context.supabase, assessments);
    const releaseStates = await all((from, to) =>
      (context.supabase as any)
        .from("assessment_release_states")
        .select("assessment_id,release_status,snapshot_hash")
        .order("assessment_id")
        .range(from, to),
    );
    const oasSuggestions = assessments.map((assessment: any) => ({
      assessment_id: assessment.id,
      ...deriveOperationalOas({
        models: models.filter((row: any) => row.organization_id === assessment.organization_id),
        incidents: incidents.filter(
          (row: any) => row.organization_id === assessment.organization_id,
        ),
        remediations: remediations.filter(
          (row: any) => row.organization_id === assessment.organization_id,
        ),
      }),
    }));
    return {
      assessments,
      organizations,
      controls,
      evaluations,
      oasInputs,
      scoreRuns,
      evidenceRecords,
      incidents,
      remediations,
      models,
      registerLinks,
      releaseStates,
      oasSuggestions,
    };
  });
