import { useCallback, useEffect, useMemo, useState } from "react";
import { EVIDENCE_SCALE } from "@/features/assessments/scales";
import { nextReference } from "@/features/governance/references";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { assessmentWorkspaceQuery } from "@/features/assessments/queries";
import { computeBatiAssessment } from "@/features/assessments/data.functions";
import { Download, ExternalLink, Plus, RefreshCw, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Empty, Panel } from "./primitives";
import { IncidentControlMapper } from "./incident-control-mapper";
import { IssuedReportsList } from "./formal-reports";
import { BATI_REGULATORY_LIBRARY } from "@/features/governance/regulatory-library";

type Org = { id: string; name: string };
type Field = {
  key: string;
  label: string;
  type?: "date" | "email" | "url" | "textarea" | "select";
  /** Fixed choices for a select. Without them a select lists linked records. */
  options?: string[];
  /** Display text for fixed options, where it differs from the stored value. */
  optionLabels?: Record<string, string>;
  /** A select of the methodology's controls instead of the linked records. */
  source?: "controls";
  /** Suggested values for a free-text field (from the BATI workbook lists). */
  suggestions?: string[];
  required?: boolean;
  /** Fields from the BATI workbook register are grouped under this heading. */
  group?: string;
};
const WB = "BATI workbook register details";
const YES_NO = ["Yes", "No", "Partial", "N/A"];
// Workbook dropdown lists (BATI v1.2 register sheets).
const EVIDENCE_STATUSES = ["Requested", "Received", "Validated", "Rejected", "Expired"];
const AI_STATUSES = ["Proposed", "Development", "Testing", "Approved", "Production", "Retired"];
const VENDOR_STATUSES = ["Proposed", "Due Diligence", "Approved", "Restricted", "Exited"];
const REMEDIATION_STATUSES = ["Open", "In Progress", "Blocked", "Pending Validation", "Closed"];
/** Reference series per register, used to suggest the next ID. */
const REFERENCE_PREFIX: Record<string, string> = {
  evidence: "EV",
  "ai-inventory": "AI",
  "model-register": "MOD",
  vendors: "VEN",
  incidents: "INC",
  remediation: "REM",
  regulations: "RM",
};
const RISK_TIERS = [
  "Not assessed",
  "Tier 1 - Low",
  "Tier 2 - Moderate",
  "Tier 3 - High",
  "Tier 4 - Critical",
];
type Config = {
  table: string;
  title: string;
  description: string;
  statuses: string[];
  fields: Field[];
  risk?: boolean;
};
const configs: Record<string, Config> = {
  evidence: {
    table: "evidence_records",
    title: "Evidence management",
    description: "Collect and securely review evidence linked to BATI assessments and controls.",
    statuses: EVIDENCE_STATUSES,
    fields: [
      { key: "reference", label: "Evidence reference", required: true },
      { key: "title", label: "Evidence title", required: true },
      { key: "assessment_id", label: "Linked assessment", type: "select" },
      { key: "control_id", label: "Control", type: "select", source: "controls" },
      { key: "description", label: "Description", type: "textarea" },
      { key: "owner", label: "Owner" },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: EVIDENCE_STATUSES,
      },
      {
        key: "evidence_score",
        label: "Evidence score (0–4)",
        type: "select",
        options: ["0", "1", "2", "3", "4"],
        optionLabels: Object.fromEntries(
          EVIDENCE_SCALE.map((v) => [String(v.score), `${v.score} · ${v.label}`]),
        ),
      },
      { key: "review_date", label: "Expiry / review date", type: "date" },
      { key: "due_date", label: "Due date", type: "date" },
      { key: "document_link", label: "Document / link", type: "url", group: WB },
      { key: "period", label: "Period covered", group: WB },
      { key: "version", label: "Version", group: WB },
      { key: "tested_by", label: "Tested by", group: WB },
      { key: "test_date", label: "Test date", type: "date", group: WB },
      { key: "notes", label: "Notes", type: "textarea", group: WB },
    ],
  },
  "ai-inventory": {
    table: "ai_systems",
    title: "AI inventory",
    description:
      "Maintain an organisation-wide inventory of AI systems, owners and lifecycle risks.",
    statuses: AI_STATUSES,
    risk: true,
    fields: [
      { key: "reference", label: "AI ID", required: true },
      { key: "title", label: "System name", required: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "owner", label: "Business owner" },
      { key: "business_unit", label: "Business unit" },
      {
        key: "ai_type",
        label: "AI type",
        suggestions: ["ML", "GenAI", "Agentic AI", "Rules + AI", "Other"],
      },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: AI_STATUSES,
      },
      {
        key: "risk_level",
        label: "Risk tier",
        type: "select",
        options: RISK_TIERS,
      },
      { key: "due_date", label: "Next review date", type: "date" },
      { key: "purpose", label: "Purpose", type: "textarea", group: WB },
      {
        key: "decision_impact",
        label: "Decision impact",
        suggestions: [
          "Advisory",
          "Human-in-the-loop decision",
          "Automated decision",
          "Customer-facing",
        ],
        group: WB,
      },
      {
        key: "data_sensitivity",
        label: "Data sensitivity",
        suggestions: [
          "Public",
          "Internal",
          "Confidential",
          "Personal data",
          "Sensitive personal data",
        ],
        group: WB,
      },
      {
        key: "autonomy",
        label: "Autonomy",
        suggestions: ["Assistive", "Human-in-the-loop", "Human-on-the-loop", "Fully autonomous"],
        group: WB,
      },
      { key: "vendor_model", label: "Vendor / model", group: WB },
      { key: "approval_date", label: "Approval date", type: "date", group: WB },
      { key: "regulatory_relevance", label: "Regulatory relevance", type: "textarea", group: WB },
      { key: "customer_impact", label: "Customer impact", type: "textarea", group: WB },
      { key: "notes", label: "Notes", type: "textarea", group: WB },
    ],
  },
  "model-register": {
    table: "model_registry",
    title: "Model register",
    description: "Track model providers, versions, validation and linked AI systems.",
    statuses: AI_STATUSES,
    risk: true,
    fields: [
      { key: "reference", label: "Model reference", required: true },
      { key: "title", label: "Model name", required: true },
      { key: "provider", label: "Provider" },
      { key: "version", label: "Version" },
      { key: "model_type", label: "Model type" },
      { key: "owner", label: "Owner" },
      { key: "ai_system_id", label: "Linked AI system (AI ID)", type: "select" },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: AI_STATUSES,
      },
      {
        key: "risk_level",
        label: "Risk tier",
        type: "select",
        options: RISK_TIERS,
      },
      { key: "due_date", label: "Next validation", type: "date" },
      {
        key: "monitoring_status",
        label: "Model monitoring status",
        type: "select",
        options: ["Effective", "Partial", "Not Monitored", "Overdue", "Not Applicable"],
      },
      { key: "validation_notes", label: "Validation notes", type: "textarea" },
      { key: "purpose", label: "Purpose", type: "textarea", group: WB },
      { key: "developer", label: "Developer", group: WB },
      { key: "validation_owner", label: "Validation owner", group: WB },
      { key: "last_validation_date", label: "Last validation", type: "date", group: WB },
      {
        key: "fairness_tested",
        label: "Fairness tested?",
        type: "select",
        options: YES_NO,
        group: WB,
      },
      {
        key: "explainability",
        label: "Explainability?",
        type: "select",
        options: YES_NO,
        group: WB,
      },
      { key: "training_data", label: "Training data", type: "textarea", group: WB },
      { key: "performance_metric", label: "Performance metric", type: "textarea", group: WB },
    ],
  },
  vendors: {
    table: "vendors",
    title: "Vendor management",
    description: "Manage AI suppliers, due diligence, contracts and third-party risk.",
    statuses: VENDOR_STATUSES,
    risk: true,
    fields: [
      { key: "reference", label: "Vendor reference", required: true },
      { key: "title", label: "Vendor name", required: true },
      { key: "service_description", label: "Service description", type: "textarea" },
      { key: "contact_email", label: "Contact email", type: "email" },
      { key: "owner", label: "Internal owner" },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: VENDOR_STATUSES,
      },
      {
        key: "risk_level",
        label: "Risk tier",
        type: "select",
        options: RISK_TIERS,
      },
      { key: "due_date", label: "Review date", type: "date" },
      { key: "contract_end_date", label: "Contract end date", type: "date" },
      { key: "ai_service", label: "AI service", group: WB },
      { key: "data_type", label: "Data type", group: WB },
      { key: "contract_status", label: "Contract", group: WB },
      {
        key: "audit_rights",
        label: "Audit rights",
        suggestions: ["Yes", "No", "Partial"],
        group: WB,
      },
      { key: "incident_sla", label: "Incident notification SLA", group: WB },
      {
        key: "concentration_risk",
        label: "Concentration risk",
        suggestions: ["Low", "Medium", "High"],
        group: WB,
      },
      { key: "subprocessors", label: "Subprocessors", type: "textarea", group: WB },
      { key: "security_assurance", label: "Security assurance", type: "textarea", group: WB },
      { key: "exit_plan", label: "Exit plan", type: "textarea", group: WB },
      { key: "notes", label: "Notes", type: "textarea", group: WB },
    ],
  },
  incidents: {
    table: "incidents",
    title: "Incident management",
    description: "Record AI-related incidents, assess severity and track resolution.",
    statuses: ["Open", "Investigating", "Contained", "Resolved", "Closed"],
    risk: true,
    fields: [
      { key: "reference", label: "Incident reference", required: true },
      { key: "title", label: "Incident title", required: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "ai_system_id", label: "Affected AI system", type: "select" },
      { key: "owner", label: "Incident owner" },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: ["Open", "Investigating", "Contained", "Resolved", "Closed"],
      },
      {
        key: "risk_level",
        label: "Severity",
        type: "select",
        options: ["Low", "Medium", "High", "Critical"],
        optionLabels: {
          Critical: "P1 Critical",
          High: "P2 High",
          Medium: "P3 Moderate",
          Low: "P4 Low",
        },
      },
      { key: "occurred_at", label: "Date occurred", type: "date" },
      { key: "due_date", label: "Target resolution date", type: "date" },
      { key: "containment_deadline", label: "Approved containment deadline", type: "date" },
      { key: "closed_at", label: "Closure date", type: "date" },
      { key: "resolution", label: "Resolution", type: "textarea" },
      {
        key: "category",
        label: "Category",
        suggestions: [
          "Model performance",
          "Bias / fairness",
          "Data protection",
          "Security",
          "GenAI output",
          "Agentic action",
          "Third-party",
          "Other",
        ],
        group: WB,
      },
      { key: "customer_impact", label: "Customer impact", type: "textarea", group: WB },
      { key: "financial_impact", label: "Financial impact", type: "textarea", group: WB },
      { key: "regulatory_impact", label: "Regulatory impact", type: "textarea", group: WB },
      { key: "containment", label: "Containment", type: "textarea", group: WB },
      { key: "regulatory_assessment", label: "Regulatory assessment", type: "textarea", group: WB },
      {
        key: "notification",
        label: "Notification (regulators, customers)",
        type: "textarea",
        group: WB,
      },
      {
        key: "root_cause_analysis",
        label: "Root cause analysis (RCA)",
        type: "textarea",
        group: WB,
      },
      { key: "lessons_learned", label: "Lessons learned", type: "textarea", group: WB },
    ],
  },
  remediation: {
    table: "remediation_actions",
    title: "Remediation",
    description: "Assign corrective actions, track due dates and document closure.",
    statuses: REMEDIATION_STATUSES,
    risk: true,
    fields: [
      { key: "reference", label: "Action reference", required: true },
      { key: "title", label: "Action title", required: true },
      { key: "description", label: "Description", type: "textarea" },
      { key: "owner", label: "Action owner" },
      { key: "control_id", label: "Control", type: "select", source: "controls" },
      { key: "incident_id", label: "Related incident", type: "select" },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: REMEDIATION_STATUSES,
      },
      {
        key: "risk_level",
        label: "Priority",
        type: "select",
        options: ["Low", "Medium", "High", "Critical"],
      },
      { key: "due_date", label: "Target date", type: "date" },
      { key: "closed_at", label: "Closure date", type: "date" },
      { key: "closure_evidence", label: "Closure evidence", type: "textarea" },
      { key: "resolution_notes", label: "Progress and resolution notes", type: "textarea" },
      { key: "finding", label: "Finding", type: "textarea", group: WB },
      {
        key: "severity",
        label: "Finding severity",
        type: "select",
        options: ["Critical", "High", "Medium", "Low"],
        group: WB,
      },
      { key: "root_cause", label: "Root cause", type: "textarea", group: WB },
      { key: "notes", label: "Notes", type: "textarea", group: WB },
    ],
  },
  regulations: {
    table: "regulatory_mappings",
    title: "Regulatory mapping",
    description: "Map regulatory obligations and monitor compliance coverage.",
    statuses: [
      "Not Assessed",
      "In Progress",
      "Compliant",
      "Partially Compliant",
      "Non-Compliant",
      "Not Applicable",
    ],
    risk: true,
    fields: [
      { key: "reference", label: "Mapping ID", required: true },
      { key: "title", label: "Requirement / topic", required: true },
      {
        key: "regulatory_domain",
        label: "Regulatory domain",
        suggestions: ["CBK — Banking", "CBK — PSP", "CBK — DCP", "ODPC", "ISO"],
      },
      { key: "source_instrument", label: "Source / instrument" },
      { key: "control_id", label: "Control", type: "select", source: "controls" },
      { key: "jurisdiction", label: "Jurisdiction" },
      { key: "obligation", label: "Obligation", type: "textarea" },
      { key: "owner", label: "Responsible owner" },
      {
        key: "status",
        label: "Coverage status",
        type: "select",
        options: [
          "Not Assessed",
          "In Progress",
          "Compliant",
          "Partially Compliant",
          "Non-Compliant",
          "Not Applicable",
        ],
      },
      {
        key: "risk_level",
        label: "Risk level",
        type: "select",
        options: ["Not assessed", "Low", "Medium", "High", "Critical"],
      },
      { key: "due_date", label: "Due date", type: "date" },
      { key: "notes", label: "Notes", type: "textarea" },
      { key: "applicability", label: "Applicability", group: WB },
      { key: "obligation_type", label: "Obligation type", group: WB },
      { key: "effective_status", label: "Effective / status", group: WB },
      { key: "gap", label: "Gap?", type: "select", options: ["Yes", "No", "Pending"], group: WB },
      { key: "evidence_required", label: "Evidence required", type: "textarea", group: WB },
    ],
  },
};
// New records start with the first status and risk option, which the database requires.
const emptyForm = (fields: Field[]) =>
  Object.fromEntries(
    fields.map((f) => [
      f.key,
      (f.key === "status" || f.key === "risk_level") && f.options?.length ? f.options[0]! : "",
    ]),
  ) as Record<string, string>;
const dateToday = () => new Date().toISOString().slice(0, 10);

export function OperationalWorkspace({
  section,
  organizations,
  role,
}: {
  section: string;
  organizations: Org[];
  role: string;
}) {
  const cfg = (configs[section] ?? configs["evidence"])!,
    [orgId, setOrgId] = useState(organizations[0]?.id ?? ""),
    [rows, setRows] = useState<any[]>([]),
    [links, setLinks] = useState<any[]>([]),
    [controlOptions, setControlOptions] = useState<{ id: string; label: string }[]>([]),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("All statuses"),
    [editing, setEditing] = useState<any | null>(null),
    [form, setForm] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [file, setFile] = useState<File | null>(null);
  const [reports, setReports] = useState<any[]>([]),
    [certs, setCerts] = useState<any[]>([]);
  const recompute = useServerFn(computeBatiAssessment),
    queryClient = useQueryClient();
  useEffect(() => {
    if (!organizations.some((o) => o.id === orgId)) setOrgId(organizations[0]?.id ?? "");
  }, [organizations, orgId]);
  const load = useCallback(async () => {
    if (!orgId) {
      setRows([]);
      return;
    }
    setError("");
    const r = await supabase
      .from(cfg?.table as any)
      .select("*")
      .eq("organization_id", orgId)
      .order("updated_at", { ascending: false });
    if (r.error) {
      setError(r.error.message);
      return;
    }
    setRows(r.data ?? []);
    const relation =
      section === "model-register" || section === "incidents"
        ? "ai_systems"
        : section === "remediation"
          ? "incidents"
          : section === "evidence"
            ? "assessments"
            : null;
    if (relation) {
      const select = section === "evidence" ? "id,reference,period" : "id,reference,title";
      const q = await supabase
        .from(relation as any)
        .select(select)
        .eq("organization_id", orgId)
        .order("id");
      if (q.error) setError(q.error.message);
      else
        setLinks(
          (q.data ?? []).map((item: any) =>
            section === "evidence" ? { ...item, title: item.period } : item,
          ),
        );
    }
  }, [orgId, cfg?.table, section]);
  const needsControls = cfg.fields.some((f) => f.source === "controls");
  useEffect(() => {
    if (!needsControls || controlOptions.length) return;
    void (async () => {
      const version = await supabase
        .from("methodology_versions" as any)
        .select("id")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const versionId = (version.data as { id?: string } | null)?.id;
      if (!versionId) return;
      const q = await supabase
        .from("controls" as any)
        .select("id,control_id,requirement")
        .eq("methodology_version_id", versionId)
        .order("position");
      if (!q.error)
        setControlOptions(
          (q.data ?? []).map((c: any) => ({
            id: c.id,
            label: `${c.control_id} · ${String(c.requirement ?? "").slice(0, 70)}`,
          })),
        );
    })();
  }, [needsControls, controlOptions.length]);
  const loadReports = useCallback(async () => {
    if (!orgId) return;
    const [r, c] = await Promise.all([
      supabase
        .from("bati_report_snapshots" as any)
        .select("*")
        .eq("organization_id", orgId)
        .order("generated_at", { ascending: false }),
      supabase
        .from("bati_certifications" as any)
        .select("*")
        .eq("organization_id", orgId)
        .order("updated_at", { ascending: false }),
    ]);
    if (r.error || c.error) {
      setError(r.error?.message ?? c.error?.message ?? "Unable to load reports");
      return;
    }
    setReports(r.data ?? []);
    setCerts(c.data ?? []);
  }, [orgId]);
  useEffect(() => {
    if (section === "reports") void loadReports();
    else void load();
  }, [section, load, loadReports]);
  const newRecord = () => {
    setEditing({});
    setForm(
      section === "reports"
        ? {
            reference: "",
            title: "",
            framework: "",
            scope: "",
            status: "Planning",
            issue_date: "",
            expiry_date: "",
            certificate_reference: "",
            notes: "",
          }
        : emptyForm(cfg.fields),
    );
    setFile(null);
    setMessage("");
  };
  // Inline edits in the list: one field at a time, saved straight away.
  const [cellBusy, setCellBusy] = useState<string | null>(null);
  const saveCell = async (row: any, key: string, value: string) => {
    if ((row[key] ?? "") === value) return;
    setCellBusy(`${row.id}:${key}`);
    setError("");
    setMessage("");
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Your session has expired. Sign in again.");
      const optional = key === "due_date" || key === "risk_level";
      const result = await supabase
        .from(cfg.table as any)
        .update({ [key]: value === "" && optional ? null : value, updated_by: u.user.id })
        .eq("id", row.id)
        .eq("organization_id", orgId);
      if (result.error)
        throw new Error(
          section === "incidents" && key === "risk_level" && value === "Critical"
            ? "A critical open incident needs a containment deadline: open Edit to add it."
            : result.error.message,
        );
      setRows((list) => list.map((r) => (r.id === row.id ? { ...r, [key]: value } : r)));
      if (
        ["evidence", "incidents", "remediation", "model-register", "ai-inventory"].includes(section)
      )
        void queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
    } catch (e: any) {
      setError(`${row.reference}: ${e.message ?? "the change was not saved"}`);
    } finally {
      setCellBusy(null);
    }
  };
  // Quick add: a reference and a title create the record; the rest is filled in later.
  const [quick, setQuick] = useState({ reference: "", title: "" });
  const suggestedReference = nextReference(
    REFERENCE_PREFIX[section] ?? "REC",
    rows.map((r) => r.reference),
  );
  const quickAdd = async () => {
    const reference = (quick.reference || suggestedReference).trim();
    const title = quick.title.trim();
    if (!title) return setError("Enter a title for the new record.");
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Your session has expired. Sign in again.");
      const defaults = emptyForm(cfg.fields);
      const payload: any = {
        reference,
        title,
        organization_id: orgId,
        created_by: u.user.id,
        updated_by: u.user.id,
      };
      for (const k of ["status", "risk_level"]) if (defaults[k]) payload[k] = defaults[k];
      const result = await supabase.from(cfg.table as any).insert(payload);
      if (result.error)
        throw new Error(
          result.error.code === "23505"
            ? `${reference} already exists. Choose another reference.`
            : result.error.message,
        );
      setQuick({ reference: "", title: "" });
      setMessage(`${reference} added. Use Edit to fill in the remaining fields.`);
      await load();
    } catch (e: any) {
      setError(e.message ?? "Unable to add the record");
    } finally {
      setBusy(false);
    }
  };
  const canQuickAdd = !!orgId && section !== "reports";
  const editRecord = (row: any) => {
    setEditing(row);
    const keys =
      section === "reports"
        ? [
            "reference",
            "title",
            "framework",
            "scope",
            "status",
            "issue_date",
            "expiry_date",
            "certificate_reference",
            "notes",
          ]
        : cfg.fields.map((f) => f.key);
    setForm(Object.fromEntries(keys.map((k) => [k, row[k] ?? ""])));
    setFile(null);
    setMessage("");
  };
  const save = async () => {
    if (
      section === "incidents" &&
      form["risk_level"] === "Critical" &&
      !["Resolved", "Closed"].includes(form["status"] ?? "") &&
      !form["containment_deadline"]
    ) {
      setError("A critical open incident needs an approved containment deadline.");
      return;
    }
    const fields =
      section === "reports"
        ? [
            { key: "reference", required: true },
            { key: "title", required: true },
          ]
        : cfg.fields;
    if (fields.some((f) => f.required && !form[f.key]?.trim())) {
      setError("Complete all required fields.");
      return;
    }
    const badLink = cfg.fields.find(
      (f) => f.type === "url" && form[f.key] && !/^https?:\/\/\S+$/i.test(form[f.key]!.trim()),
    );
    if (section !== "reports" && badLink) {
      setError(`${badLink.label} must be a web address starting with http:// or https://.`);
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError || !u.user) throw new Error("Your session has expired. Sign in again.");
      const table = section === "reports" ? "bati_certifications" : cfg.table,
        payload: any = { ...form, organization_id: orgId, updated_by: u.user.id };
      if (section === "evidence") {
        payload.assessment_id = payload.assessment_id || null;
        payload.evidence_score =
          payload.evidence_score === "" ? null : Number(payload.evidence_score);
        payload.review_date = payload.review_date || null;
      }
      if (!editing?.id) payload.created_by = u.user.id;
      // Empty values become null only where the column is optional (dates, links, scores
      // and the workbook fields); required text columns store an empty string.
      Object.keys(payload).forEach((k) => {
        if (payload[k] !== "") return;
        const field = cfg.fields.find((f) => f.key === k);
        const optional =
          section === "reports"
            ? k.endsWith("_date")
            : !!field &&
              (field.type === "date" ||
                field.key.endsWith("_id") ||
                field.key === "evidence_score" ||
                !!field.group);
        if (optional) payload[k] = null;
      });
      payload.organization_id = orgId;
      const result: any = editing?.id
        ? await supabase
            .from(table as any)
            .update(payload)
            .eq("id", editing.id)
            .eq("organization_id", orgId)
            .select()
            .single()
        : await supabase
            .from(table as any)
            .insert(payload)
            .select()
            .single();
      if (result.error) throw result.error;
      if (section === "evidence" && file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_"),
          path = `${orgId}/${result.data.id}/${Date.now()}-${safe}`;
        const upload = await supabase.storage.from("bati-evidence").upload(path, file, {
          upsert: false,
          contentType: file.type || "application/octet-stream",
        });
        if (upload.error) throw upload.error;
        const upd = await supabase
          .from("evidence_records")
          .update({
            file_name: file.name,
            file_path: path,
            file_size: file.size,
            mime_type: file.type || "",
          })
          .eq("id", result.data.id)
          .eq("organization_id", orgId);
        if (upd.error) throw upd.error;
      }
      setEditing(null);
      setMessage("Record saved successfully.");
      if (section === "reports") await loadReports();
      else await load();
      if (
        ["evidence", "incidents", "remediation", "model-register", "ai-inventory"].includes(section)
      ) {
        if (section === "evidence" && payload.assessment_id) {
          try {
            await recompute({ data: { assessment_id: payload.assessment_id } });
          } catch {
            /* The database recompute queue remains available for retry. */
          }
        }
        void queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      }
    } catch (e: any) {
      setError(e.message ?? "Unable to save record");
    } finally {
      setBusy(false);
    }
  };
  // Adds the workbook's pre-loaded Kenyan and ISO mappings; existing references are kept.
  const loadLibrary = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data: u, error: authError } = await supabase.auth.getUser();
      if (authError || !u.user) throw new Error("Your session has expired. Sign in again.");
      const version = await supabase
        .from("methodology_versions" as any)
        .select("id")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const versionId = (version.data as { id?: string } | null)?.id;
      const controls = versionId
        ? await supabase
            .from("controls" as any)
            .select("id,control_id")
            .eq("methodology_version_id", versionId)
        : { data: [] as any[] };
      const byCode = new Map((controls.data ?? []).map((c: any) => [c.control_id, c.id]));
      const existing = new Set(rows.map((r) => r.reference));
      const payload = BATI_REGULATORY_LIBRARY.filter((e) => !existing.has(e.reference)).map(
        ({ control_code, ...entry }) => ({
          ...entry,
          control_id: byCode.get(control_code) ?? null,
          obligation: "",
          notes: "",
          status: "Not Assessed",
          risk_level: "Not assessed",
          gap: "Pending",
          organization_id: orgId,
          created_by: u.user.id,
          updated_by: u.user.id,
        }),
      );
      if (!payload.length) {
        setMessage("The BATI regulatory library is already loaded for this organisation.");
        return;
      }
      const result = await supabase
        .from("regulatory_mappings" as any)
        .upsert(payload, { onConflict: "organization_id,reference", ignoreDuplicates: true });
      if (result.error) throw result.error;
      setMessage(
        `Added ${payload.length} BATI regulatory mapping${payload.length === 1 ? "" : "s"}. Check each instrument against its current published version.`,
      );
      await load();
    } catch (e: any) {
      setError(e.message ?? "Unable to load the regulatory library");
    } finally {
      setBusy(false);
    }
  };
  const generateReport = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Sign in again.");
      const names = [
        "ai_systems",
        "model_registry",
        "vendors",
        "incidents",
        "remediation_actions",
        "regulatory_mappings",
        "evidence_records",
        "assessments",
      ];
      const entries = await Promise.all(
        names.map(async (n) => {
          const r = await supabase
            .from(n as any)
            .select("*")
            .eq("organization_id", orgId);
          if (r.error) throw r.error;
          return [n, r.data ?? []] as const;
        }),
      );
      const snapshot = Object.fromEntries(entries),
        total = entries.reduce((sum, [, items]) => sum + items.length, 0);
      const r = await supabase.from("bati_report_snapshots" as any).insert({
        organization_id: orgId,
        reference: `RPT-${Date.now()}`,
        title: `BATI governance report ${dateToday()}`,
        report_type: "Governance overview",
        period_start: dateToday(),
        period_end: dateToday(),
        generated_at: new Date().toISOString(),
        status: "Generated",
        summary: `Snapshot of ${total} organisation records.`,
        snapshot,
        created_by: u.user.id,
        updated_by: u.user.id,
      });
      if (r.error) throw r.error;
      setMessage("Report snapshot generated from current organisation records.");
      await loadReports();
    } catch (e: any) {
      setError(e.message ?? "Unable to generate report");
    } finally {
      setBusy(false);
    }
  };
  const exportCsv = (report: any) => {
    const data = Object.entries(report.snapshot ?? {}).flatMap(([module, items]: [string, any]) =>
        (items ?? []).map((v: any) => ({ module, ...v })),
      ),
      keys = Array.from(new Set(data.flatMap((r) => Object.keys(r))));
    const csv = [
        keys.join(","),
        ...data.map((r) => keys.map((k) => JSON.stringify(r[k] ?? "")).join(",")),
      ].join("\n"),
      url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })),
      a = document.createElement("a");
    a.href = url;
    a.download = `${report.reference}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const openFile = async (row: any) => {
    const r = await supabase.storage.from("bati-evidence").createSignedUrl(row.file_path, 300);
    if (r.error) setError(r.error.message);
    else if (r.data?.signedUrl) window.open(r.data.signedUrl, "_blank", "noopener,noreferrer");
  };
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (status === "All statuses" || r.status === status) &&
          [r.reference, r.title, r.owner, r.description].some((v) =>
            String(v ?? "")
              .toLowerCase()
              .includes(search.toLowerCase()),
          ),
      ),
    [rows, status, search],
  );
  if (!organizations.length)
    return (
      <Panel title={cfg?.title ?? "Reports and certification"}>
        <Empty
          title="No organisation available"
          description="Join or create an organisation before managing governance records."
        />
      </Panel>
    );
  if (section === "reports")
    return (
      <div data-role={role} className="space-y-6">
        <div className="page-heading">
          <div>
            <h1>Reports and certification</h1>
            <p>Generate point-in-time reports and track external certification status.</p>
          </div>
          <Button onClick={generateReport} disabled={busy}>
            Generate report
          </Button>
        </div>
        <OrgPicker organizations={organizations} orgId={orgId} onChange={setOrgId} />
        {orgId && <IssuedReportsList organizationId={orgId} />}
        <Feedback error={error} message={message} />
        <Panel
          title="Report snapshots"
          subtitle="Snapshots contain the organisation records available when generated."
        >
          {reports.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    {["Reference", "Report", "Generated", "Status", "Records", ""].map((h) => (
                      <th className="p-3" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr className="border-b" key={r.id}>
                      <td className="p-3 font-medium">{r.reference}</td>
                      <td className="p-3">{r.title}</td>
                      <td className="p-3">{new Date(r.generated_at).toLocaleString()}</td>
                      <td className="p-3">{r.status}</td>
                      <td className="p-3">
                        {
                          Object.values(r.snapshot ?? {}).reduce(
                            (n: number, v: any) => n + (Array.isArray(v) ? v.length : 0),
                            0,
                          ) as number
                        }
                      </td>
                      <td className="p-3">
                        <Button size="sm" variant="outline" onClick={() => exportCsv(r)}>
                          <Download className="mr-1 h-4 w-4" />
                          CSV
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="No reports generated"
              description="Generate a snapshot to create an exportable governance report."
            />
          )}
        </Panel>
        <Panel
          title="Certification register"
          subtitle="Track certificates issued by external certification bodies. BATI does not issue or verify certifications."
          action={
            <Button size="sm" onClick={newRecord}>
              <Plus className="mr-1 h-4 w-4" />
              Add certification
            </Button>
          }
        >
          {certs.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    {["Reference", "Framework", "Scope", "Status", "Expiry", ""].map((h) => (
                      <th className="p-3" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {certs.map((c) => (
                    <tr className="border-b" key={c.id}>
                      <td className="p-3">{c.certificate_reference || c.reference}</td>
                      <td className="p-3">{c.framework}</td>
                      <td className="p-3">{c.scope}</td>
                      <td className="p-3">{c.status}</td>
                      <td className="p-3">{c.expiry_date || "—"}</td>
                      <td className="p-3">
                        <Button size="sm" variant="outline" onClick={() => editRecord(c)}>
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              title="No certification records"
              description="Add an existing certificate or record a planned certification."
            />
          )}
        </Panel>
        {editing !== null && (
          <Panel title={editing.id ? "Edit certification" : "New certification"}>
            <div className="grid gap-3 md:grid-cols-2">
              {[
                { key: "reference", label: "Record reference" },
                { key: "title", label: "Certificate title" },
                { key: "framework", label: "Framework / standard" },
                { key: "scope", label: "Certification scope" },
                { key: "status", label: "Status" },
                { key: "issue_date", label: "Issue date", type: "date" },
                { key: "expiry_date", label: "Expiry date", type: "date" },
                { key: "certificate_reference", label: "Certificate reference" },
              ].map((f) => (
                <label key={f.key} className="text-sm">
                  {f.label}
                  <Input
                    className="mt-1"
                    type={(f as any).type ?? "text"}
                    value={form[f.key] ?? ""}
                    onChange={(e) => setForm((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                </label>
              ))}
            </div>
            <label className="mt-3 block text-sm">
              Notes
              <Textarea
                className="mt-1"
                value={form["notes"] ?? ""}
                onChange={(e) => setForm((v) => ({ ...v, notes: e.target.value }))}
              />
            </label>
            <FormActions busy={busy} save={save} cancel={() => setEditing(null)} />
          </Panel>
        )}
      </div>
    );
  const counts = {
    total: rows.length,
    open: rows.filter(
      (r) => !["Completed", "Closed", "Resolved", "Accepted", "Retired"].includes(r.status),
    ).length,
    high: rows.filter((r) => ["High", "Critical"].includes(r.risk_level)).length,
    overdue: rows.filter(
      (r) =>
        r.due_date &&
        r.due_date < dateToday() &&
        !["Completed", "Closed", "Resolved", "Accepted"].includes(r.status),
    ).length,
  };
  return (
    <div data-role={role} className="space-y-6">
      <div className="page-heading">
        <div>
          <h1>{cfg.title}</h1>
          <p>{cfg.description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {section === "regulations" && (
            <Button variant="outline" disabled={busy || !orgId} onClick={loadLibrary}>
              <Download className="mr-2 h-4 w-4" />
              Load BATI regulatory library
            </Button>
          )}
          <Button onClick={newRecord}>
            <Plus className="mr-2 h-4 w-4" />
            Add record
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <OrgPicker organizations={organizations} orgId={orgId} onChange={setOrgId} />
        <label className="block text-sm">
          Search
          <div className="mt-1 flex items-center gap-2 rounded-md border px-3">
            <Search size={15} />
            <input
              className="h-9 bg-transparent outline-none"
              placeholder="Reference, title, owner…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </label>
        <label className="block text-sm">
          Status
          <select
            className="mt-1 block rounded-md border bg-background p-2"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option>All statuses</option>
            {/* Workbook statuses, plus any older status still used by a record. */}
            {[...new Set([...cfg.statuses, ...rows.map((r) => r.status).filter(Boolean)])].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </label>
        <Button variant="outline" onClick={() => void load()}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>
      <Feedback error={error} message={message} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Total records", counts.total],
          ["Open / in progress", counts.open],
          ["High / critical risk", counts.high],
          ["Overdue", counts.overdue],
        ].map(([k, v]) => (
          <div className="rounded-lg border bg-card p-4" key={String(k)}>
            <p className="text-sm text-muted-foreground">{k}</p>
            <p className="mt-2 text-2xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      {section === "incidents" && (role === "assessor" || role === "admin") && (
        <IncidentControlMapper />
      )}
      <Panel title={cfg.title} subtitle={`${filtered.length} of ${rows.length} records`}>
        {filtered.length || canQuickAdd ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  {[
                    "Reference",
                    "Title",
                    "Owner",
                    "Status",
                    ...(cfg.risk ? ["Risk"] : []),
                    "Due date",
                    "",
                  ].map((h) => (
                    <th className="p-3" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {canQuickAdd && (
                  <tr className="border-b bg-secondary/40">
                    <td className="p-2">
                      <input
                        aria-label="New record reference"
                        className="w-28 rounded border bg-background px-2 py-1"
                        placeholder={suggestedReference}
                        value={quick.reference}
                        onChange={(e) => setQuick((q) => ({ ...q, reference: e.target.value }))}
                      />
                    </td>
                    <td className="p-2" colSpan={2}>
                      <input
                        aria-label="New record title"
                        className="w-full rounded border bg-background px-2 py-1"
                        placeholder={`Quick add: type a title and press Enter`}
                        value={quick.title}
                        onChange={(e) => setQuick((q) => ({ ...q, title: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void quickAdd();
                          }
                        }}
                      />
                    </td>
                    <td className="p-2" colSpan={cfg.risk ? 4 : 3}>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void quickAdd()}
                      >
                        <Plus className="mr-1 h-4 w-4" />
                        Add
                      </Button>
                    </td>
                  </tr>
                )}
                {filtered.map((r) => (
                  <tr className="border-b" key={r.id}>
                    <td className="p-3 font-medium">{r.reference}</td>
                    <td className="p-3">{r.title}</td>
                    <td className="p-2">
                      <input
                        aria-label={`${r.reference} owner`}
                        className="register-cell"
                        defaultValue={r.owner ?? ""}
                        maxLength={200}
                        disabled={cellBusy === `${r.id}:owner`}
                        onBlur={(e) => void saveCell(r, "owner", e.target.value.trim())}
                        onKeyDown={(e) =>
                          e.key === "Enter" && (e.target as HTMLInputElement).blur()
                        }
                      />
                    </td>
                    <td className="p-2">
                      <InlineSelect
                        label={`${r.reference} status`}
                        value={r.status ?? ""}
                        field={cfg.fields.find((f) => f.key === "status")}
                        busy={cellBusy === `${r.id}:status`}
                        save={(v) => void saveCell(r, "status", v)}
                      />
                    </td>
                    {cfg.risk && (
                      <td className="p-2">
                        <InlineSelect
                          label={`${r.reference} risk`}
                          value={r.risk_level ?? ""}
                          field={cfg.fields.find((f) => f.key === "risk_level")}
                          busy={cellBusy === `${r.id}:risk_level`}
                          save={(v) => void saveCell(r, "risk_level", v)}
                        />
                      </td>
                    )}
                    <td className="p-2">
                      <input
                        type="date"
                        aria-label={`${r.reference} due date`}
                        className="register-cell"
                        defaultValue={r.due_date ?? ""}
                        disabled={cellBusy === `${r.id}:due_date`}
                        onBlur={(e) => void saveCell(r, "due_date", e.target.value)}
                      />
                    </td>
                    <td className="p-3 flex gap-1">
                      <Button size="sm" variant="outline" onClick={() => editRecord(r)}>
                        Edit
                      </Button>
                      {section === "evidence" && r.file_path && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void openFile(r)}
                          aria-label="Open evidence file"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No records found"
            description="Create a record or adjust the search and status filters."
          />
        )}
      </Panel>
      {editing !== null && (
        <Panel title={editing.id ? "Edit record" : `New ${cfg.title.toLowerCase()} record`}>
          {(() => {
            const renderField = (f: Field) => {
              const options: { value: string; label: string }[] = f.options
                ? f.options.map((o) => ({ value: o, label: f.optionLabels?.[o] ?? o }))
                : f.source === "controls"
                  ? controlOptions.map((c) => ({ value: c.id, label: c.label }))
                  : links.map((x) => ({ value: x.id, label: `${x.reference} · ${x.title}` }));
              const current = form[f.key] ?? "";
              if (f.type === "select" && current && !options.some((o) => o.value === current))
                options.push({ value: current, label: current });
              return (
                <label
                  key={f.key}
                  className={`block text-sm ${f.type === "textarea" ? "md:col-span-2" : ""}`}
                >
                  {f.label}
                  {f.required ? <span aria-hidden> *</span> : null}
                  {f.type === "textarea" ? (
                    <Textarea
                      className="mt-1"
                      value={current}
                      onChange={(e) => setForm((v) => ({ ...v, [f.key]: e.target.value }))}
                    />
                  ) : f.type === "select" ? (
                    <select
                      className="mt-1 block w-full rounded-md border bg-background p-2"
                      value={current}
                      onChange={(e) => setForm((v) => ({ ...v, [f.key]: e.target.value }))}
                    >
                      <option value="">Select…</option>
                      {options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <Input
                        className="mt-1"
                        type={f.type ?? "text"}
                        required={f.required}
                        value={current}
                        list={f.suggestions ? `${section}-${f.key}-options` : undefined}
                        onChange={(e) => setForm((v) => ({ ...v, [f.key]: e.target.value }))}
                      />
                      {f.suggestions && (
                        <datalist id={`${section}-${f.key}-options`}>
                          {f.suggestions.map((o) => (
                            <option key={o} value={o} />
                          ))}
                        </datalist>
                      )}
                    </>
                  )}
                </label>
              );
            };
            const main = cfg.fields.filter((f) => !f.group);
            const groups = [...new Set(cfg.fields.map((f) => f.group).filter(Boolean))] as string[];
            return (
              <>
                <div className="grid gap-3 md:grid-cols-2">{main.map(renderField)}</div>
                {groups.map((group) => {
                  const fields = cfg.fields.filter((f) => f.group === group);
                  const filled = fields.filter((f) => (form[f.key] ?? "") !== "").length;
                  return (
                    <details
                      key={`${group}-${editing?.id ?? "new"}`}
                      className="mt-4 rounded-md border p-3"
                      open={filled > 0}
                    >
                      <summary className="cursor-pointer text-sm font-semibold">
                        {group}
                        <span className="ml-2 font-normal text-muted-foreground">
                          Optional · {fields.length} fields
                          {filled ? ` · ${filled} filled in` : ""}
                        </span>
                      </summary>
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        {fields.map(renderField)}
                      </div>
                    </details>
                  );
                })}
              </>
            );
          })()}
          {section === "evidence" && (
            <label className="mt-4 block text-sm">
              Evidence file (private bucket)
              <input
                type="file"
                className="mt-1 block w-full text-sm"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          )}
          <FormActions busy={busy} save={save} cancel={() => setEditing(null)} />
        </Panel>
      )}
    </div>
  );
}
function OrgPicker({
  organizations,
  orgId,
  onChange,
}: {
  organizations: Org[];
  orgId: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-sm font-medium">
      Organisation
      <select
        className="mt-1 block min-w-56 rounded-md border bg-background p-2"
        value={orgId}
        onChange={(e) => onChange(e.target.value)}
      >
        {organizations.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
function Feedback({ error, message }: { error: string; message: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {message && <p className="text-sm text-green-700">{message}</p>}
    </>
  );
}
function FormActions({
  busy,
  save,
  cancel,
}: {
  busy: boolean;
  save: () => void;
  cancel: () => void;
}) {
  return (
    <div className="mt-4 flex gap-2">
      <Button onClick={save} disabled={busy}>
        {busy ? "Saving…" : "Save record"}
      </Button>
      <Button variant="outline" onClick={cancel}>
        Cancel
      </Button>
    </div>
  );
}

/** A status or risk dropdown in the register list, saved as soon as it changes. */
function InlineSelect({
  label,
  value,
  field,
  busy,
  save,
}: {
  label: string;
  value: string;
  field: Field | undefined;
  busy: boolean;
  save: (value: string) => void;
}) {
  const options = field?.options ?? [];
  const all = value && !options.includes(value) ? [...options, value] : options;
  return (
    <select
      aria-label={label}
      className="register-cell"
      value={value}
      disabled={busy}
      onChange={(e) => save(e.target.value)}
    >
      {!value && <option value="">–</option>}
      {all.map((o) => (
        <option key={o} value={o}>
          {field?.optionLabels?.[o] ?? o}
        </option>
      ))}
    </select>
  );
}
