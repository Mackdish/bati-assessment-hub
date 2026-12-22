import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export type AiSystem = Database["public"]["Tables"]["ai_systems"]["Row"];
export type ModelRecord = Database["public"]["Tables"]["model_registry"]["Row"];
export type Vendor = Database["public"]["Tables"]["vendors"]["Row"];
export type Incident = Database["public"]["Tables"]["incidents"]["Row"];
export type RemediationAction = Database["public"]["Tables"]["remediation_actions"]["Row"];
export type RegulatoryMapping = Database["public"]["Tables"]["regulatory_mappings"]["Row"];
export type EvidenceRecord = Database["public"]["Tables"]["evidence_records"]["Row"];
export type Organization = Database["public"]["Tables"]["organizations"]["Row"];
export type AuditLog = Database["public"]["Tables"]["audit_logs"]["Row"];

export const governanceModules = [
  "ai-inventory",
  "model-register",
  "vendors",
  "incidents",
  "remediation",
  "regulations",
] as const;
export type GovernanceModule = (typeof governanceModules)[number];
const dateField = z.iso
  .date()
  .or(z.literal(""))
  .transform((value) => value || null);
const linkField = z
  .uuid()
  .or(z.literal(""))
  .transform((value) => value || null);
const base = {
  id: z.uuid().optional(),
  expected_revision: z.number().int().min(0),
  organization_id: z.uuid(),
  reference: z.string().trim().min(2).max(80),
  title: z.string().trim().min(2).max(200),
  owner: z.string().trim().max(200),
  due_date: dateField,
};
const aiSchema = z.object({
  ...base,
  module: z.literal("ai-inventory"),
  description: z.string().max(10000),
  status: z.enum(["Draft", "Active", "Paused", "Retired"]),
  risk_level: z.enum(["Not assessed", "Low", "Medium", "High", "Critical"]),
  business_unit: z.string().max(160),
  ai_type: z.string().max(120),
  lifecycle_stage: z.enum(["Idea", "Development", "Testing", "Production", "Retired"]),
});
const modelSchema = z.object({
  ...base,
  module: z.literal("model-register"),
  ai_system_id: linkField,
  provider: z.string().max(160),
  version: z.string().max(80),
  model_type: z.string().max(120),
  validation_notes: z.string().max(10000),
  status: z.enum(["Draft", "Validation", "Approved", "Deployed", "Retired"]),
  risk_level: z.enum(["Not assessed", "Low", "Medium", "High", "Critical"]),
});
const vendorSchema = z.object({
  ...base,
  module: z.literal("vendors"),
  service_description: z.string().max(10000),
  contact_email: z
    .string()
    .trim()
    .max(254)
    .refine((value) => !value || z.email().safeParse(value).success, "Enter a valid contact email"),
  contract_end_date: dateField,
  status: z.enum(["Draft", "Due diligence", "Approved", "Monitoring", "Offboarded"]),
  risk_level: z.enum(["Not assessed", "Low", "Medium", "High", "Critical"]),
});
const incidentSchema = z.object({
  ...base,
  module: z.literal("incidents"),
  ai_system_id: linkField,
  description: z.string().max(10000),
  occurred_at: dateField,
  resolution: z.string().max(10000),
  status: z.enum(["Open", "Investigating", "Contained", "Resolved", "Closed"]),
  risk_level: z.enum(["Low", "Medium", "High", "Critical"]),
});
const remediationSchema = z.object({ ...base, module炸: z.literal("remediation") });
