# Phase 5 — History, trend and remediation simulator

## Organisation score history

The History & Simulator workspace builds an organisation timeline from assessments whose stored release state is `READY`, whose `latest_score_run_id` resolves to a score run, and whose score-run `source_revision` matches the assessment's current `score_input_revision`. A stale score or invalidated sign-off therefore cannot appear as an issued result.

The trend is historical movement only. It plots the final BATI score against the assessment reference date. The latest formally issued assessment is compared with the previous formally issued assessment by service and dimension using the persisted score-run breakdowns. Draft, in-progress, blocked, invalidated and stale results are excluded.

## Remediation simulator

The simulator uses the same pure `computeBati` function as live scoring. The selected control and evidence scores are applied to detached copies of the assessment controls, responses and evidence records. It displays the before/after final score, score uplift, cap change, and service/dimension movement.

The Phase 5 page uses a dedicated read-only data loader that reads stored release states directly; it does not call the release-gate RPC, which also evaluates and writes release state. The simulator module has no Supabase client, server function, mutation callback or persistence operation. It does not invoke the score persistence RPC, update control responses, create evidence records, append score runs, or change release state. Projected evidence for a control without a linked evidence row is represented by a simulation-only in-memory record.

Only currently applicable controls with an assessment response can be selected. All four effective OAS inputs must be available; operational-register-derived monitoring, incident and remediation values are resolved the same way as live scoring, while management OAS must be saved. OAS values and operational incidents are held constant during a control/evidence projection.

## Tests

- `src/features/assessments/phase5.test.ts` verifies that only READY releases with a current score run/revision enter history.
- `src/features/assessments/simulator.test.ts` verifies projected uplift, unchanged source inputs, operation against deeply frozen assessment data, synthetic evidence isolation, and validation of duplicate/out-of-range projections.

Run `bun run test -- src/features/assessments/phase5.test.ts src/features/assessments/simulator.test.ts` and `bun run build` before merging. No database migration is required for Phase 5.
