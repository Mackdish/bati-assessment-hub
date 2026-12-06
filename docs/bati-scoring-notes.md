# BATI scoring engine: notes, findings and deviations

Source of truth: `Backspace_BATI_Assessment_Platform_v1_2_Client_Assessment_Certification_2026.xlsx`
(methodology `BATI v1.2 · 2026`, sha256 `15bdc033…dc846`, which matches the file imported into `methodology.json`).

## What was added

| File | Purpose |
|---|---|
| `src/features/bati/scoring-config.ts` | Methodology constants: weights, risk weights, 7 sector × 10 service multipliers, service→dimension map, gate caps, bands. |
| `src/features/bati/scoring.ts` | Pure `computeBati(controls, responses, ctx)`: CES, EAS, OAS, raw, gate cap, final, trust level, trust gap, confidence index, service and dimension roll-ups, completeness. No I/O or clock. |
| `src/features/bati/scoring-methodology.ts` | Builds the 120-control roster from `methodology.json`. |
| `src/features/bati/scoring.test.ts` | 50 tests: constants, roster parity, 17 workbook-parity scenarios, deviations, gates, validation. |
| `src/features/bati/__fixtures__/parity-golden.json` | Golden outputs recorded from the workbook (see below). |
| `scripts/bati-parity/generate_fixtures.py` | Regenerates the fixtures: fills the workbook with scenario inputs, recalculates in LibreOffice, records results. |

Existing `batiScore()` and `trustLevel()` in `model.ts` are unchanged; `scoring.ts` reuses `trustLevel`.
Nothing is wired into the UI or database yet, and `drizzle/` was not touched.

## How parity was established

The workbook's headline cells do not compute (F1), so the oracle is assembled from the cells that do: Control Engine
(R, S, T, U, V), Service Scores (F–H, dimension rows), Evidence QA (B6–B15, C25) and the gate cap in Executive
Dashboard `B20`. Final = `min(0.7·CES + 0.2·EAS + 0.1·OAS, B20)`. Tolerance 1e-9. Scenarios cover all 7 sectors,
all-4s, mixed assessments, N/A controls, partial scoring, and every cap path with the cap actually binding.

Regenerate: `python3 scripts/bati-parity/generate_fixtures.py <workbook.xlsx> <out_dir>` (about 2 minutes), then merge into
`parity-golden.json`.

## Findings in the workbook (v1.2)

- **F1. The headline BATI does not compute.** Executive Dashboard `B18 =SUM(D12:D14)` now sums text labels
  ("Critical Findings", …) because the Board Attention table overwrote the Contribution column, so Raw BATI is 0.
  `C12` (CES) returns `#VALUE!` because it contains `'BATI Service Scores'!B4*0` and B4 is a service name. `J7`
  (Trust Gap) therefore also errors, and `A17` (a text label starting with `=`) shows `#NAME?`. The Board Report,
  Assessment Report, Trust Passport and History sheets read these cells.
- **F2. `trust_dimension` in `methodology.json` holds the service code**, not one of the five dimensions. The mapping
  now lives in `scoring-config.ts`.
- **F3. Service weights (12/12/14/…) and dimension weights are display-only.** No score formula uses them; overall CES
  and EAS pool all controls by risk weight × sector multiplier.
- **F4. Dimension weights disagree with service weights** for two dimensions: Governance 0.20 vs 0.12 + 0.06 = 0.18;
  Responsible & Ethical AI 0.18 vs 0.12 + 0.08 = 0.20.
- **F5. Overdue critical cap: 59 in the formula, 69 in the Configuration sheet.** Ported as 59 (the formula) and exposed
  as `gates.overdueCriticalCap`. **Decision needed.**
- **F6. Open critical incident gate** (cap 59) is declared in Configuration but not implemented in any formula.
- **F7. Gate precedence is a nested IF**: with two or more REVIEW controls and an overdue critical control the cap is
  69, although overdue alone gives 59. Ported as-is. Moot if F5 is resolved to 69.
- **F8. An overdue flag ignores whether the control is satisfied**: a critical control scored 4 with a past due date caps
  the score at 59. Ported as-is. **Decision needed** (should only unresolved findings count?).
- **F9. Empty-input behaviour is broken.** Blank cells read as 0, so an empty workbook shows "Controls Assessed 120",
  25 gate flags and a cap of 59; blank due dates read as overdue; a blank N/A critical control still gates; an unknown
  sector silently uses multiplier 1.0; evidence on N/A controls inflates coverage.

Correction to my earlier summary: **Trust Gap is CES − EAS** (`J7 = C12 − C13`), not score versus confidence.

## Deliberate deviations from the workbook (each has a test)

| # | Workbook | This engine | Why |
|---|---|---|---|
| D1 | Unscored control reads as score 0, gates if critical, final shows 0 | Unscored = not assessed: contributes 0 and stays in the denominator, no gate, final is `null` until something is scored, `completeness` reports what is missing | Matches the intended "—" empty state; completeness belongs in the release gate, not the cap |
| D2 | Gate and REVIEW flags ignore applicability | Only applicable controls gate or count as overdue | An N/A critical control should not cap the score |
| D3 | Blank due date counts as overdue | Missing due date is not overdue (and not fresh) | F9 |
| D4 | Evidence on N/A controls counts toward coverage | Only applicable controls count | F9 |
| D5 | Unknown sector → multiplier 1.0 | Throws `UnknownSectorError` | `assessments.sector` is free text today; a silent 1.0 gives a wrong score. The UI should offer `SECTORS` only |
| D6 | No incident gate | Optional `openCriticalIncidentBeyondWindow` input caps at 59 | Declared methodology (F6); off by default |

## Not done yet

Evidence-score capture and OAS inputs in the database; reading real assessments into `computeBati`; writing
`ces/eas/oas` back; the release gate and sign-offs; report and passport outputs; history and the simulator.
Two methodology decisions (F5, F8) should be settled before scores are shown to clients.
