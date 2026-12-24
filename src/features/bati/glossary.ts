// Plain-language definitions of BATI score terms, shared by the in-app tooltips and the
// user guide glossary. Keep them in step with src/features/assessments/scoring.ts.

export const GLOSSARY = {
  final: {
    term: "Final BATI score",
    short: "The overall result out of 100: the raw score, limited by any gate cap.",
  },
  raw: {
    term: "Raw BATI score",
    short:
      "70% control effectiveness + 20% evidence assurance + 10% operational assurance, before any gate cap.",
  },
  ces: {
    term: "CES: control effectiveness",
    short:
      "How well the applicable controls work, from their 0–4 scores, weighted by each control's risk and your sector. 70% of the score.",
  },
  eas: {
    term: "EAS: evidence assurance",
    short:
      "How well the evidence proves those controls, from the 0–4 evidence scores, with the same weights. 20% of the score.",
  },
  oas: {
    term: "OAS: operational assurance",
    short:
      "How well AI is run day to day: model monitoring 30%, incident handling 25%, remediation 25%, management review 20%. 10% of the score.",
  },
  trustLevel: {
    term: "Trust level",
    short:
      "The band the final score falls in: Nascent below 40, Developing 40–59, Controlled 60–74, Managed 75–89, Advanced 90 and above.",
  },
  confidence: {
    term: "Assurance confidence",
    short:
      "How far the result can be relied on: evidence coverage 40%, independently assured evidence 25%, evidence reviewed in the last year 20%, testing reliability 15%. 75 or more is high confidence.",
  },
  trustGap: {
    term: "Trust gap",
    short:
      "Control effectiveness minus evidence assurance. A large gap means controls are scored higher than the evidence proves; above 15 is material.",
  },
  gateCap: {
    term: "Gate cap",
    short:
      "A ceiling on the final score caused by a critical weakness: 59 if a critical control scores 0, fails its test or is overdue, or a critical incident is past its containment deadline; 69 if two or more critical controls score 1. 100 means no cap.",
  },
  releaseGate: {
    term: "Release gate",
    short:
      "The seven conditions that must pass before reports can be issued: a current score, evidence coverage of at least 75%, no gate cap, and the four sign-offs.",
  },
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
