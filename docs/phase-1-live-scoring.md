# Phase 1 — Live scoring

## Methodology source

The scoring engine is based on the uploaded **Backspace AI Trust BATI Assessment Platform v1.2 (2026)** workbook and the repository's versioned 120-control catalogue.

- Raw BATI = 70% CES + 20% EAS + 10% OAS.
- Final BATI = min(raw BATI, gate cap).
- CES and EAS are risk-weighted by control risk weight and sector multiplier, divided by the denominator of all applicable controls.
- Service scores use the workbook's ten service weights and the same risk/sector weighting.
- Five trust dimensions group services as defined in the workbook's BATI Service Scores sheet.
- Confidence = 40% evidence coverage + 25% independent assurance coverage + 20% evidence freshness + 15% testing reliability. Phase 1 uses the new evidence record review date for freshness; the workbook's template uses a control due-date proxy.
- Trust gap = CES − EAS.
- OAS = 30% monitoring + 25% incident performance + 25% remediation performance + 20% management assurance.

## Database migration

Apply `docs/migrations/0014_live_scoring.sql` after migration 0013. It adds evidence scoring and review dates, converts the control evidence reference to a UUID foreign key, enforces same-assessment/same-organisation evidence linkage, stores justified OAS inputs and testing reliability, and adds immutable score-run history.

## Scoring regression fixture

The workbook is a methodology template and does not contain a named or populated golden-scenario worksheet. A deterministic 120-control regression fixture is therefore included in `src/features/assessments/scoring.test.ts`:

- Sector: Enterprise; reference date: 2026-11-30; lifecycle status: Completed for the authenticated persistence integration test.
- For each control in methodology position order, control score = 2 + ((position − 1) mod 3).
- Evidence score = (position − 1) mod 5; evidence review date = 2026-11-30.
- All controls applicable; all tests pass; control due dates = 2026-12-31.
- OAS: monitoring 80, incident 70, remediation 60, management 90.
- Testing reliability: 0.80.

Expected regression outputs: CES 73.62, EAS 48.62, OAS 74.50, raw/final 68.71, gate cap 100, trust level Controlled, confidence 73 (Moderate), trust gap 25.00. The test also asserts all ten service and five dimension combined scores.

The workbook template pre-fills OAS component values at 75, but Phase 1 does not silently assume those values: all four components must be explicitly entered with a justification before a score is produced. Create a fresh assessment in the target organisation, then run `docs/migrations/seed_phase1_golden_scenario.sql` in the Supabase SQL Editor after replacing `ASSESSMENT_UUID_HERE` and `ASSESSOR_EMAIL_HERE`. The script verifies the assessor permission and BATI v1.2 methodology, inserts the deterministic 120-control fixture, and marks the assessment Completed. The authenticated database integration test in `src/test/phase1-scoring.integration.test.ts` uses that assessment ID through `BATI_SCORING_GOLDEN_ASSESSMENT_ID`. Set `BATI_SCORING_ASSESSOR_EMAIL`, `BATI_SCORING_ASSESSOR_PASSWORD`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` before running `npm test`. Optionally set `BATI_SCORING_UNSCORED_ASSESSMENT_ID` for the not-yet-scored integration case. The integration test is skipped when these credentials and fixture IDs are not configured; a skipped test is not a pass.

## Workbook gate-rule discrepancy

The workbook's Configuration sheet says that a materially overdue critical control belongs to the 69-point gate, but the executable Executive Dashboard formula applies a 59-point cap for any overdue critical control. The implementation follows the executable dashboard formula (59). The Configuration sheet also describes an open critical AI incident gate at 59, but the dashboard formula does not implement it and does not define a containment/escalation time threshold; that additional gate is not inferred by the code.
