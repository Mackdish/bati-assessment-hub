// "What needs my attention": the dashboard summary for each kind of user.
import { completion } from "./model";

export type FocusKind = "admin" | "assessor" | "org-admin" | "viewer";
export type FocusTarget =
  { to: "controls" | "results"; assessmentId: string } | { to: "section"; section: string };
export type FocusCard = { label: string; value: string | number; foot: string; alert?: boolean };
export type FocusItem = {
  title: string;
  detail: string;
  tone: "overdue" | "soon" | "action" | "info";
  target?: FocusTarget;
};
export type Focus = { kind: FocusKind; heading: string; cards: FocusCard[]; items: FocusItem[] };

type Data = {
  userId?: string;
  assessments: any[];
  organizations: any[];
  controls: any[];
  evaluations: any[];
  assignments: any[];
  scoreRuns: any[];
  evidenceRecords?: any[];
  remediations?: any[];
  incidents?: any[];
  releaseGates?: any[];
  myOrganizations?: { id: string; isAdmin: boolean; canUpdate: boolean }[];
};

const ACTIVE = ["Scheduled", "In Progress"];
const DONE_REMEDIATION = ["Closed", "Completed", "Cancelled"];
const DONE_INCIDENT = ["Closed", "Resolved"];
const MAX_ITEMS = 8;

function days(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
function when(date: string, today: string) {
  const d = days(today, date);
  if (d < 0) return `${-d} day${d === -1 ? "" : "s"} overdue`;
  if (d === 0) return "due today";
  return `due in ${d} day${d === 1 ? "" : "s"}`;
}
const toneFor = (date: string, today: string): FocusItem["tone"] =>
  days(today, date) < 0 ? "overdue" : "soon";

/** Which dashboard a user gets: platform admin, assessor, organisation admin or read-only viewer. */
export function focusKind(data: Data, role: "admin" | "assessor" | "client"): FocusKind {
  if (role === "admin") return "admin";
  if (role === "assessor") return "assessor";
  const mine = data.myOrganizations ?? [];
  if (mine.some((o) => o.isAdmin)) return "org-admin";
  // Members who score for their organisation see the assessor view.
  if (mine.some((o) => o.canUpdate)) return "assessor";
  return "viewer";
}

function progressOf(data: Data, a: any) {
  return completion(
    data.controls.filter((c) => c.methodology_version_id === a.methodology_version_id),
    data.evaluations.filter((e) => e.assessment_id === a.id),
  );
}
function orgName(data: Data, id: string) {
  return data.organizations.find((o) => o.id === id)?.name ?? "";
}
function label(data: Data, a: any) {
  const org = orgName(data, a.organization_id);
  return org ? `${a.reference} · ${org}` : a.reference;
}

/** Open remediation actions and evidence due for review or still requested, sorted by date. */
function registerItems(data: Data, today: string, orgIds: Set<string> | null, horizon = 30) {
  const inScope = (orgId: string) => !orgIds || orgIds.has(orgId);
  const items: (FocusItem & { date: string })[] = [];
  for (const r of data.remediations ?? []) {
    if (!inScope(r.organization_id) || DONE_REMEDIATION.includes(r.status) || !r.due_date) continue;
    if (days(today, r.due_date) > horizon) continue;
    items.push({
      date: r.due_date,
      title: `Remediation ${r.reference ?? ""} ${when(r.due_date, today)}`.replace("  ", " "),
      detail: [r.title, r.owner && `Owner: ${r.owner}`].filter(Boolean).join(" · "),
      tone: toneFor(r.due_date, today),
      target: { to: "section", section: "remediation" },
    });
  }
  for (const e of data.evidenceRecords ?? []) {
    if (!inScope(e.organization_id)) continue;
    const date = e.status === "Requested" ? e.due_date : e.review_date;
    if (!date || ["Rejected", "Expired"].includes(e.status) || days(today, date) > horizon)
      continue;
    items.push({
      date,
      title:
        e.status === "Requested"
          ? `Evidence ${e.reference ?? ""} requested, ${when(date, today)}`.replace("  ", " ")
          : `Evidence ${e.reference ?? ""} review ${when(date, today)}`.replace("  ", " "),
      detail: e.title ?? "",
      tone: toneFor(date, today),
      target: { to: "section", section: "evidence" },
    });
  }
  return items;
}
function openIncidents(data: Data, orgIds: Set<string> | null) {
  return (data.incidents ?? []).filter(
    (i) => (!orgIds || orgIds.has(i.organization_id)) && !DONE_INCIDENT.includes(i.status),
  );
}
function finish(items: (FocusItem & { date?: string })[]) {
  const rank = { overdue: 0, action: 1, soon: 2, info: 3 } as const;
  return items
    .sort((a, b) => rank[a.tone] - rank[b.tone] || String(a.date).localeCompare(String(b.date)))
    .slice(0, MAX_ITEMS)
    .map(({ date: _date, ...rest }: any) => rest as FocusItem);
}

export function buildFocus(
  data: Data,
  role: "admin" | "assessor" | "client",
  today = new Date().toISOString().slice(0, 10),
): Focus {
  const kind = focusKind(data, role);
  const live = data.assessments.filter((a) => !a.is_demo);

  if (kind === "assessor") {
    const mine = live.filter(
      (a) =>
        ACTIVE.includes(a.lifecycle_status) &&
        data.assignments.some((x) => x.assessment_id === a.id && x.assessor_id === data.userId),
    );
    const rows = mine.map((a) => {
      const p = progressOf(data, a);
      const toConfirm = data.evaluations.filter(
        (e) => e.assessment_id === a.id && e.needs_confirmation,
      ).length;
      return { a, p, toConfirm };
    });
    const items: (FocusItem & { date?: string })[] = rows.map(({ a, p, toConfirm }) => ({
      date: a.end_date,
      title: `${label(data, a)}: ${p.outstanding} control${p.outstanding === 1 ? "" : "s"} left`,
      detail: [
        `${p.percent}% done`,
        toConfirm ? `${toConfirm} copied answers to confirm` : null,
        a.lifecycle_status === "Scheduled" ? "Not started yet" : null,
        a.paused ? "Input paused" : null,
        a.end_date ? `ends ${a.end_date} (${when(a.end_date, today)})` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      tone:
        a.end_date && days(today, a.end_date) < 0
          ? "overdue"
          : p.outstanding || toConfirm
            ? "action"
            : "info",
      target: { to: "controls", assessmentId: a.id },
    }));
    const orgs = new Set(mine.map((a) => a.organization_id));
    items.push(...registerItems(data, today, orgs, 14));
    return {
      kind,
      heading: "Your assessments",
      cards: [
        { label: "Assigned to you", value: mine.length, foot: "Scheduled or in progress" },
        {
          label: "Controls left",
          value: rows.reduce((n, r) => n + r.p.outstanding, 0),
          foot: "Across your assessments",
        },
        {
          label: "To confirm",
          value: rows.reduce((n, r) => n + r.toConfirm, 0),
          foot: "Copied answers",
        },
        {
          label: "Past end date",
          value: mine.filter((a) => a.end_date && days(today, a.end_date) < 0).length,
          foot: "Need attention",
          alert: mine.some((a) => a.end_date && days(today, a.end_date) < 0),
        },
      ],
      items: finish(items),
    };
  }

  if (kind === "org-admin" || kind === "viewer") {
    const ids = new Set((data.myOrganizations ?? []).map((o) => o.id));
    const ours = live.filter((a) => ids.has(a.organization_id));
    // Viewers only see a score once the assessment is completed.
    const scored = ours
      .filter(
        (a) =>
          a.latest_score_run_id && (kind === "org-admin" || a.lifecycle_status === "Completed"),
      )
      .map((a) => ({ a, run: data.scoreRuns.find((r) => r.id === a.latest_score_run_id) }))
      .filter((x) => x.run?.final_score != null)
      .sort((x, y) => String(y.run.computed_at).localeCompare(String(x.run.computed_at)));
    const latest = scored[0];
    const active = ours.filter((a) => ACTIVE.includes(a.lifecycle_status));
    const reg = registerItems(data, today, ids);
    const remOpen = (data.remediations ?? []).filter(
      (r) => ids.has(r.organization_id) && !DONE_REMEDIATION.includes(r.status),
    );
    const remOverdue = remOpen.filter((r) => r.due_date && days(today, r.due_date) < 0);
    const incidents = openIncidents(data, ids);
    const cards: FocusCard[] = [
      {
        label: "Latest BATI score",
        value: latest ? Number(latest.run.final_score).toFixed(2) : "—",
        foot: latest ? `${latest.run.trust_level ?? ""} · ${latest.a.reference}` : "No result yet",
      },
      {
        label: "Open remediation",
        value: remOpen.length,
        foot: `${remOverdue.length} overdue`,
        alert: remOverdue.length > 0,
      },
      {
        label: "Evidence due",
        value: reg.filter((i) => i.target?.to === "section" && i.target.section === "evidence")
          .length,
        foot: "Requested or review in 30 days",
      },
      { label: "Open incidents", value: incidents.length, foot: "Not yet closed" },
    ];
    const items: (FocusItem & { date?: string })[] = [];
    if (kind === "org-admin") {
      for (const a of ours) {
        const lead = data.assignments.some((x) => x.assessment_id === a.id && x.is_lead);
        if (["Draft", "Scheduled"].includes(a.lifecycle_status))
          items.push({
            title: `${a.reference}: ${lead ? "ready to start" : "needs a lead assessor"}`,
            detail: lead
              ? "Set the status to In Progress so scoring can begin."
              : "Pick a person in the Lead assessor list, then set it to In Progress.",
            tone: "action",
            target: { to: "section", section: "assessments" },
          });
        else if (a.lifecycle_status === "In Progress") {
          const p = progressOf(data, a);
          items.push({
            date: a.end_date,
            title: `${a.reference}: ${p.percent}% scored`,
            detail: `${p.outstanding} controls left${a.end_date ? ` · ends ${a.end_date} (${when(a.end_date, today)})` : ""}`,
            tone: a.end_date && days(today, a.end_date) < 0 ? "overdue" : "info",
            target: { to: "controls", assessmentId: a.id },
          });
        }
        const gate = (data.releaseGates ?? []).find((g) => g?.assessment_id === a.id);
        if (a.lifecycle_status === "Completed" && gate?.can_sign_next)
          items.push({
            title: `${a.reference}: your sign-off is needed`,
            detail: "Review the results and sign off.",
            tone: "action",
            target: { to: "results", assessmentId: a.id },
          });
      }
      for (const i of incidents.filter((x) => x.risk_level === "Critical"))
        items.push({
          title: `Critical incident ${i.reference ?? ""} is open`.replace("  ", " "),
          detail: i.title ?? "",
          tone: "overdue",
          target: { to: "section", section: "incidents" },
        });
    } else if (latest) {
      items.push({
        title: `Latest result: ${latest.a.reference}`,
        detail: `BATI ${Number(latest.run.final_score).toFixed(2)} · ${latest.run.trust_level ?? ""}`,
        tone: "info",
        target: { to: "results", assessmentId: latest.a.id },
      });
    }
    if (active.length && kind === "viewer")
      items.push({
        title: `${active.length} assessment${active.length === 1 ? "" : "s"} in progress`,
        detail: "Results appear here once completed.",
        tone: "info",
      });
    items.push(...reg);
    return {
      kind,
      heading: kind === "viewer" ? "Organisation summary (read only)" : "What needs attention",
      cards,
      items: finish(items),
    };
  }

  // Platform administrators.
  const review = live.filter((a) => a.lifecycle_status === "Pending Review");
  const late = live.filter(
    (a) => ACTIVE.includes(a.lifecycle_status) && a.end_date && days(today, a.end_date) < 0,
  );
  const noLead = live.filter(
    (a) =>
      ["Draft", "Scheduled", "In Progress"].includes(a.lifecycle_status) &&
      !data.assignments.some((x) => x.assessment_id === a.id && x.is_lead),
  );
  const independent = live.filter(
    (a) => a.independent_requested && a.assurance_type !== "independent",
  );
  const items: (FocusItem & { date?: string })[] = [
    ...review.map((a) => ({
      title: `${label(data, a)} is awaiting review`,
      detail: "Pending Review: check the results and sign-offs.",
      tone: "action" as const,
      target: { to: "results" as const, assessmentId: a.id },
    })),
    ...late.map((a) => ({
      date: a.end_date,
      title: `${label(data, a)} is past its end date`,
      detail: `Ended ${a.end_date} · ${progressOf(data, a).percent}% scored`,
      tone: "overdue" as const,
      target: { to: "controls" as const, assessmentId: a.id },
    })),
    ...independent.map((a) => ({
      title: `${label(data, a)} requested an independent assessor`,
      detail: "Assign a Backspace assessor as lead.",
      tone: "action" as const,
      target: { to: "section" as const, section: "assessments" },
    })),
  ];
  return {
    kind,
    heading: "Needs your attention",
    cards: [
      { label: "Awaiting review", value: review.length, foot: "Pending Review" },
      { label: "Past end date", value: late.length, foot: "Still open", alert: late.length > 0 },
      { label: "No lead assessor", value: noLead.length, foot: "Draft to In Progress" },
      { label: "Independent requests", value: independent.length, foot: "Waiting for an assessor" },
    ],
    items: finish(items),
  };
}
