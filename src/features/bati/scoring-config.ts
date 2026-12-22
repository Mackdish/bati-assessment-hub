/**
 * BATI scoring parameters, ported from the "BATI Configuration" and
 * "BATI Service Scores" sheets of Backspace_BATI_Assessment_Platform v1.2 (2026).
 *
 * These are methodology constants. Changing any value changes scores, so every
 * change must ship with a new methodology version. They are kept separate from
 * the arithmetic in scoring.ts so they can later move into versioned tables.
 */

import { z } from "zod";

export const SERVICE_CODES = [
  "AI-REG",
  "AI-GOV",
  "AI-MRM",
  "RAI",
  "AI-CYB",
  "GEN",
  "AGT",
  "VEND",
  "INC",
  "CMD",
] as const;
export type ServiceCode = (typeof SERVICE_CODES)[number];

export const RISK_CLASSES = ["Critical", "High", "Standard", "Low"] as const;
export type RiskClass = (typeof RISK_CLASSES)[number];

export const SECTORS = [
  "Banking",
  "PSP",
  "DCP / Digital Lending",
  "MFI",
  "InsurTech",
  "FinTech",
  "Enterprise",
] as const;
export type Sector = (typeof SECTORS)[number];
export const sectorSchema = z.enum(SECTORS);

export const DIMENSION_NAMES = [
  "Governance & Accountability",
  "AI Risk & Regulatory Compliance",
  "Responsible & Ethical AI",
  "AI Security & Resilience",
  "Assurance & Operational Control",
] as const;
export type DimensionName = (typeof DIMENSION_NAMES)[number];

export interface ServiceDefinition {
  code: ServiceCode;
  name: string;
  /** Display weight from the workbook. Not used in the BATI formula (see docs/bati-scoring-notes.md, F3). */
  weight: number;
  dimension: DimensionName;
}

export interface BatiConfig {
  methodologyVersion: string;
  /** BATI_raw = ces*CES + eas*EAS + oas*OAS */
  formulaWeights: { ces: number; eas: number; oas: number };
  riskWeights: Record<RiskClass, number>;
  sectorMultipliers: Record<Sector, Record<ServiceCode, number>>;
  services: readonly ServiceDefinition[];
  /** Display weights from the workbook. Not used in the BATI formula (F3, F4). */
  dimensionWeights: Record<DimensionName, number>;
  oasWeights: { monitoring: number; incident: number; remediation: number; management: number };
  confidenceWeights: { coverage: number; independent: number; freshness: number; testing: number };
  /** Highest `min` first. */
  confidenceBands: readonly {
    min: number;
    label: "Very High" | "High" | "Moderate" | "Limited" | "Low";
  }[];
  gates: {
    /** Critical control scored 0 or failed its required test. */
    criticalGateCap: number;
    /** `reviewThreshold` or more critical controls scored 1. */
    reviewCap: number;
    reviewThreshold: number;
    /**
     * Applicable critical control past its due date. The live workbook formula
     * applies 59; the Configuration sheet text says 69. Decision pending (F5).
     */
    overdueCriticalCap: number;
    /** Critical AI incident open beyond its approved window. Declared in the Configuration sheet, not implemented in the workbook (F6). */
    openCriticalIncidentCap: number;
    /** Evidence freshness window, in days before the assessment date. */
    freshnessWindowDays: number;
  };
}

const m = (...v: number[]): Record<ServiceCode, number> =>
  Object.fromEntries(SERVICE_CODES.map((c, i) => [c, v[i]!])) as Record<ServiceCode, number>;

export const BATI_CONFIG: BatiConfig = {
  methodologyVersion: "BATI v1.2 · 2026",
  formulaWeights: { ces: 0.7, eas: 0.2, oas: 0.1 },
  riskWeights: { Critical: 2, High: 1.5, Standard: 1, Low: 0.75 },
  sectorMultipliers: {
    Banking: m(1.25, 1.15, 1.35, 1.25, 1.25, 1.1, 1.2, 1.2, 1.15, 1.1),
    PSP: m(1.3, 1.15, 1.2, 1.25, 1.35, 1.1, 1.25, 1.3, 1.2, 1.15),
    "DCP / Digital Lending": m(1.3, 1.15, 1.4, 1.4, 1.25, 1.1, 1.15, 1.2, 1.25, 1.15),
    MFI: m(1.2, 1.1, 1.25, 1.3, 1.2, 1.05, 1.1, 1.15, 1.15, 1.1),
    InsurTech: m(1.2, 1.15, 1.35, 1.35, 1.25, 1.1, 1.15, 1.2, 1.2, 1.1),
    FinTech: m(1.15, 1.1, 1.2, 1.2, 1.25, 1.1, 1.15, 1.2, 1.15, 1.1),
    Enterprise: m(1, 1, 1, 1, 1, 1, 1, 1, 1, 1),
  },
  services: [
    {
      code: "AI-REG",
      name: "AI Regulatory Readiness Assessment™",
      weight: 0.12,
      dimension: "AI Risk & Regulatory Compliance",
    },
    {
      code: "AI-GOV",
      name: "AI Governance Framework™",
      weight: 0.12,
      dimension: "Governance & Accountability",
    },
    {
      code: "AI-MRM",
      name: "AI & Model Risk Management™",
      weight: 0.14,
      dimension: "AI Risk & Regulatory Compliance",
    },
    {
      code: "RAI",
      name: "Responsible AI & Consumer Protection™",
      weight: 0.12,
      dimension: "Responsible & Ethical AI",
    },
    {
      code: "AI-CYB",
      name: "AI Cybersecurity™",
      weight: 0.12,
      dimension: "AI Security & Resilience",
    },
    { code: "GEN", name: "GenAI Governance™", weight: 0.08, dimension: "Responsible & Ethical AI" },
    {
      code: "AGT",
      name: "Agentic AI Control Framework™",
      weight: 0.1,
      dimension: "AI Security & Resilience",
    },
    {
      code: "VEND",
      name: "AI Vendor & Third-Party Assurance™",
      weight: 0.08,
      dimension: "Assurance & Operational Control",
    },
    {
      code: "INC",
      name: "AI Incident Response™",
      weight: 0.06,
      dimension: "Assurance & Operational Control",
    },
    {
      code: "CMD",
      name: "AI Compliance Command Centre™",
      weight: 0.06,
      dimension: "Governance & Accountability",
    },
  ],
  dimensionWeights: {
    "Governance & Accountability": 0.2,
    "AI Risk & Regulatory Compliance": 0.26,
    "Responsible & Ethical AI": 0.18,
    "AI Security & Resilience": 0.22,
    "Assurance & Operational Control": 0.14,
  },
  oasWeights: { monitoring: 0.3, incident: 0.25, remediation: 0.25, management: 0.2 },
  confidenceWeights: { coverage: 0.4, independent: 0.25, freshness: 0.2, testing: 0.15 },
  confidenceBands: [
    { min: 90, label: "Very High" },
    { min: 75, label: "High" },
    { min: 60, label: "Moderate" },
    { min: 40, label: "Limited" },
    { min: 0, label: "Low" },
  ],
  gates: {
    criticalGateCap: 59,
    reviewCap: 69,
    reviewThreshold: 2,
    overdueCriticalCap: 59,
    openCriticalIncidentCap: 59,
    freshnessWindowDays: 365,
  },
};
