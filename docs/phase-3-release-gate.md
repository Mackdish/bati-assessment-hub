# Phase 3 — Release gate and sign-offs

## Migration

Apply `docs/migrations/0016_release_gate_and_signoffs.sql` after migration 0015. Then run `docs/migrations/verify_0016_release_gate_and_signoffs.sql`.

The migration creates:
- Ordered sign-off records with signer, sign-off role, attestation text, timestamp, SHA-256 snapshot hash, immutable result snapshot, score-run reference and source revision.
- Release state and append-only release event history.
- Database functions for canonical result snapshots, release-gate evaluation and sign-off recording.
- An invalidation trigger on scoring revision changes and current-score clearing.
- Three organisation roles: Independent Reviewer, Management Attestor, and Board / Committee. The existing Assessor role supplies the first-stage permission. Organisation administrators with `manage_all` can administer the workflow.

## Four ordered sign-offs

| Order | Stage | Required organisation permission |
|---|---|---|
| 1 | Assessor | `assessment.update` |
| 2 | Independent Reviewer | `assessment.review` |
| 3 | Management Attestation | `assessment.attest` |
| 4 | Board/Committee | `assessment.board_signoff` |

The database enforces order. The independent reviewer must be a different user from the assessor. Attestation text must contain at least 20 characters. The authenticated user is always the signer; the client cannot supply a signer ID or timestamp.

The snapshot hash is SHA-256 over canonical JSONB containing the assessment ID, reference date, sector, methodology version, scoring input revision and persisted result fields (CES, EAS, OAS, raw/final score, gate details, trust/confidence, service/dimension scores, completeness, blockers and critical incidents). The full JSON snapshot is retained with each sign-off. A same-input recomputation that produces the same result retains the same hash.

## Seven release conditions

The gate displays PASS or BLOCK for exactly seven conditions:

1. Assessment scored — a current score run exists for the current scoring revision.
2. Evidence coverage ≥ 75% — applicable controls with a linked evidence record divided by all applicable controls.
3. No critical gate cap — the current score run has a gate cap of 100.
4. Assessor sign-off — current-snapshot assessor signature exists.
5. Independent Reviewer sign-off — current-snapshot independent signature exists and is from a different user.
6. Management Attestation — current-snapshot management signature exists.
7. Board/Committee sign-off — current-snapshot board/committee signature exists.

The release result is `READY` only when all seven conditions pass; otherwise it is `NOT READY FOR FORMAL ISSUE`. Each blocked condition links to its relevant assessment, evidence or sign-off action.

## Invalidation and audit

A change to `assessments.score_input_revision` or clearing a previously current score invalidates all currently signed stages, clears the release snapshot and returns the release state to `NOT READY FOR FORMAL ISSUE`. This includes changes propagated by the Phase 1/2 scoring-input and operational-register triggers.

Invalidated sign-off rows are retained, with invalidation timestamp, actor and reason. The release event log records the number of invalidated signatures and the old/new revision and score-run references. The audit log also records the invalidation reason. All four stages must be signed again against the new result snapshot.

## Tests and verification

`src/features/assessments/release.test.ts` covers:
- Independent reviewer distinct from assessor.
- Ordered sign-offs.
- Invalidation of all signed stages and retention of the reason.
- Blocking when evidence coverage is below 75% or a critical gate cap is active.
- READY only when all seven checks pass against the same snapshot.
- Rejection of signatures tied to an old snapshot hash.

The SQL RPCs independently enforce permission checks, order, signer separation, current-snapshot hashing and invalidation. The migration verification script checks the tables, RPCs, roles, RLS and trigger installation.

Database migration execution, authenticated Supabase integration tests, TypeScript build and live UI testing still need to be run against the target project. A successful static review or unit test alone does not establish production readiness.

### Authenticated database integration test

`src/test/phase3-release.integration.test.ts` is enabled when the following environment variables are present:

- `SUPABASE_URL`, `SUPABASE_ANON_KEY`
- `BATI_RELEASE_TEST_ASSESSMENT_ID` — a dedicated, disposable assessment with a current score, at least 75% evidence coverage, no scoring gate cap and no prior sign-off rows
- `BATI_RELEASE_ASSESSOR_EMAIL`, `BATI_RELEASE_ASSESSOR_PASSWORD` — this test user needs `assessment.update` and `assessment.review` so the same-person reviewer attempt reaches the identity-separation check
- `BATI_RELEASE_REVIEWER_EMAIL`, `BATI_RELEASE_REVIEWER_PASSWORD`
- `BATI_RELEASE_MANAGEMENT_EMAIL`, `BATI_RELEASE_MANAGEMENT_PASSWORD`
- `BATI_RELEASE_BOARD_EMAIL`, `BATI_RELEASE_BOARD_PASSWORD`

The integration test signs all four stages, confirms READY, changes the assessment reference date to trigger the real scoring-input revision trigger, and verifies that every signature is retained as INVALIDATED and release returns to NOT READY. It intentionally mutates the configured test assessment, so use a disposable fixture.
