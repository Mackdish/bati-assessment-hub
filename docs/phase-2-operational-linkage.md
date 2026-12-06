# Phase 2 — Operational inputs and control linkage

## Scope

This phase extends live BATI scoring with register-derived OAS recommendations, the critical-incident containment gate, and an assessment-scoped linkage monitor.

Apply `docs/migrations/0015_operational_inputs_and_linkage.sql` after `0014_live_scoring.sql`.

## OAS recommendations

The recommendation is calculated from the current organisation registers when the assessment workspace loads. The assessor sees the method, counts and status breakdown before saving. Management assurance remains an assessor-entered value because the requested register-derived sources do not include management attestations.

| OAS component | Register source | Calculation |
|---|---|---|
| Monitoring (30%) | Model Register | Effective = 100; Partial = 50; Not Monitored, Overdue and unassessed = 0. Not Applicable models are excluded. Average over the remaining model records. |
| Incident performance (25%) | Incident Register | Incidents resolved/closed on or before their target resolution date ÷ all incidents × 100. Open, late, or missing-date incidents do not count as on-time closures. |
| Remediation performance (25%) | Remediation Register | Completed actions closed on or before their due date with non-empty closure evidence ÷ all remediation actions × 100. |
| Management assurance (20%) | Assessor input | No register-derived suggestion; assessor enters the score and justification. |

A register with no records produces no suggestion rather than a fabricated zero. Current register-derived recommendations feed the scoring engine automatically unless an assessor has explicitly overridden that component. Management assurance still requires an assessor-entered value. When a component has no live recommendation, a previously entered manual value is retained; otherwise that component remains unavailable until entered.

The OAS input form pre-fills available recommendations and shows their derivation. If the entered value differs from a recommendation, the form requires a separate override justification. The database RPC independently recalculates the recommendation from live register rows and rejects a stale/forged recommendation, an unmarked override, or an override without a 10-character justification. The ordinary assessor justification remains required for every OAS component.

## Critical incident gate

The Incident Register now has an approved `containment_deadline` date and a `closed_at` date. A critical incident triggers the BATI 59 cap when:

- `risk_level = Critical`;
- status is not Resolved or Closed; and
- `containment_deadline` is earlier than the assessment reference date.

The incident reference is persisted in the immutable score run and included in the gate reason/blockers. Any control explicitly linked to that incident is also listed among the gate controls. An open critical incident without a deadline is flagged as a blocker and the register form requires a deadline for new or edited open critical incidents. Incident changes enqueue recomputation for the organisation's assessments.

## Control linkage monitor

For each methodology control in the selected assessment, the monitor displays:

- Evidence records (including the existing direct evidence links);
- Remediation actions (including the existing `remediation_actions.control_id` relationship);
- AI systems;
- Models; and
- Incidents.

Models and incidents associated to a linked AI system are also shown through their existing `ai_system_id` relationship. The control editor can create assessment-scoped links to evidence, remediation actions, AI systems, models and incidents. Link ownership is checked by a database trigger: evidence must belong to the same assessment and organisation; other operational records must belong to the same organisation.

Missing-link rules are deliberately visible:
- Evidence is flagged missing for every applicable control without linked evidence.
- Remediation is flagged missing when the control has a finding severity or a numeric score below 4 and no remediation action is linked.
- AI system, model and incident relationships are each flagged when no direct or inferable related record exists.

### Workbook priority index

The monitor computes:

[
(4-S)\times W\times M + F + (T\times1.5) + I
]

Where:
- (S) is the control score (0–4);
- (W) is the control risk weight;
- (M) is the sector multiplier;
- (F) is finding severity weight (Critical = 4, High = 2, Medium = 1, otherwise 0);
- (T) is the linked AI risk tier (Tier 1 / Low = 1, Tier 2 / Moderate = 2, Tier 3 / High = 3, Tier 4 / Critical = 4); and
- (I) is the number of incidents linked directly or through the linked AI system.

The workbook's cell formula multiplies the AI risk-tier cell by 1.5 even though its data validation values are text labels. The application maps the workbook's Tier 1–4 labels to their numeric tier values so the intended index is executable and deterministic. A non-applicable or unscored control has priority index 0.

## Verification

Unit tests cover:
- monitoring, incident and remediation recommendation derivations;
- empty registers returning no recommendation;
- workbook priority index calculation and missing-link flags;
- the 59-point gate for a critical incident beyond its containment deadline; and
- no gate before the deadline or after incident closure.

The migration, Vitest suite, TypeScript build, authenticated Supabase integration and live UI still need to be run against the target Supabase project. Do not treat this phase as production-verified until those checks pass.
