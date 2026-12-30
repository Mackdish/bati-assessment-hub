import type { ReactNode } from "react";
import { GLOSSARY } from "@/features/bati/glossary";

// The BATI user guide. Keep this in step with the product: when a workflow,
// permission or scoring rule changes, update the matching section here.

export const guideSections = [
  { id: "overview", title: "How the platform works" },
  { id: "scoring", title: "How the BATI score is calculated" },
  { id: "roles", title: "Roles and workspaces" },
  { id: "getting-started", title: "Getting started" },
  { id: "org-admins", title: "Guide for organisation administrators" },
  { id: "platform-admins", title: "Guide for platform administrators" },
  { id: "assessors", title: "Guide for assessors" },
  { id: "signers", title: "Guide for reviewers, attestors and the board" },
  { id: "viewers", title: "Guide for viewers" },
  { id: "modules", title: "Module reference" },
  { id: "release", title: "Release gate, sign-offs and formal reports" },
  { id: "troubleshooting", title: "Troubleshooting" },
  { id: "glossary", title: "Glossary" },
  { id: "references", title: "Reference sources" },
] as const;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="guide-section scroll-mt-6 space-y-3 border-t pt-8">
      <h2 className="text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function H3({ children }: { children: ReactNode }) {
  return <h3 className="pt-2 text-lg font-semibold">{children}</h3>;
}

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-6">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ol>
  );
}

function Bullets({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-6">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50">
          <tr>
            {head.map((h) => (
              <th key={h} className="p-2.5 text-left font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t align-top">
              {row.map((cell, j) => (
                <td key={j} className="p-2.5">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="rounded-md border-l-4 border-primary bg-muted/40 p-3 text-sm">{children}</p>;
}

const journey = [
  ["Set up", "The organisation is created and members are invited with their roles."],
  ["Plan", "A platform administrator creates the assessment and assigns a lead assessor."],
  ["Assess", "Assessors score the 120 controls and attach evidence."],
  ["Operate", "Registers (models, incidents, remediation…) feed the operational score."],
  ["Score", "The engine calculates CES, EAS, OAS, gate caps and the final BATI score."],
  ["Sign", "Four people sign off, in order, against a fingerprint of the result."],
  ["Issue", "Formal reports are issued, each with a public verification code."],
  ["Improve", "History tracks progress; the simulator tests remediation plans."],
];

export function UserGuideContent() {
  return (
    <div className="space-y-10 leading-relaxed">
      <Section id="overview" title="How the platform works">
        <p>
          The Backspace AI Trust Index (BATI) measures how well an organisation governs, secures and
          operates its artificial intelligence. Every assessment uses the BATI v1.2 methodology: 120
          controls grouped into ten services (for example AI Governance Framework, AI Cybersecurity,
          GenAI Governance and AI Incident Response) and five trust dimensions. The result is a
          score out of 100, a trust level, a confidence rating and a set of signed, verifiable
          reports.
        </p>
        <p>An assessment moves through eight stages:</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {journey.map(([title, text], i) => (
            <div key={title} className="rounded-md border bg-card p-3">
              <p className="text-xs font-semibold text-primary">Step {i + 1}</p>
              <p className="font-semibold">{title}</p>
              <p className="text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
        <H3>Assessment lifecycle</H3>
        <Table
          head={["Status", "Meaning"]}
          rows={[
            ["Draft", "Created but not yet planned. A lead assessor is optional."],
            ["Scheduled", "Planned. A lead assessor must be assigned."],
            ["In Progress", "Assessors are scoring controls and collecting evidence."],
            ["Pending Review", "Every applicable control is scored; the work is under review."],
            [
              "Completed",
              "The assessment is finished. Client organisations can now see the results.",
            ],
            ["Closed", "Archived and read-only. Nothing can be changed."],
          ]}
        />
        <p>
          An assessment can only move to Pending Review or Completed when its progress is 100% —
          that is, every applicable control has a score.
        </p>
      </Section>

      <Section id="scoring" title="How the BATI score is calculated">
        <p>The final score combines three components:</p>
        <Table
          head={["Component", "Weight", "What it measures"]}
          rows={[
            [
              "Control Effectiveness Score (CES)",
              "70%",
              "How well each control works, scored 0–4 by the assessor.",
            ],
            [
              "Evidence Assurance Score (EAS)",
              "20%",
              "How strong the evidence behind each control is, scored 0–4.",
            ],
            [
              "Operational Assurance Score (OAS)",
              "10%",
              "How AI is run day to day: model monitoring (30%), incident handling (25%), remediation (25%) and management assurance (20%).",
            ],
          ]}
        />
        <Bullets
          items={[
            <>
              <strong>Weighting.</strong> Each control counts according to its risk class (Critical
              ×2, High ×1.5, Standard ×1, Low ×0.75) and a multiplier for the organisation's sector
              (Banking, PSP, DCP / Digital Lending, MFI, InsurTech, FinTech or Enterprise).
            </>,
            <>
              <strong>Evidence.</strong> A control's evidence is the record attached to its
              evaluation; if none is attached, the best-scored evidence record linked to that
              control is used.
            </>,
            <>
              <strong>Operational score.</strong> Monitoring, incident and remediation scores are
              suggested automatically from the registers. Management assurance is entered by the
              assessor. A register with no records gives no suggestion rather than a zero.
            </>,
            <>
              <strong>Gate caps.</strong> Serious weaknesses cap the final score however good the
              rest is. It is capped at 59 if any critical control scores 0 or fails its test, if a
              critical control is overdue, or if a critical incident is still open after its
              containment deadline. It is capped at 69 if two or more critical controls score 1.
            </>,
          ]}
        />
        <H3>Trust levels</H3>
        <Table
          head={["Final score", "Trust level"]}
          rows={[
            ["90–100", "Advanced"],
            ["75–89.9", "Managed"],
            ["60–74.9", "Controlled"],
            ["40–59.9", "Developing"],
            ["0–39.9", "Nascent"],
          ]}
        />
        <H3>Assurance confidence</H3>
        <p>
          Confidence shows how much the score can be relied on. It rises with evidence coverage
          (40%), independently assured evidence scored 4 (25%), evidence reviewed in the last 12
          months (20%) and testing reliability (15%). Bands: Very High (90+), High (75+), Moderate
          (60+), Limited (40+), Low (below 40). Below 75 the results page lists it as an open item.
        </p>
        <p>
          The trust gap is the distance between the final score and 100. The results page also
          breaks the score down by service and by trust dimension, and lists the blockers that hold
          it back.
        </p>
        <p>
          Below it, the <strong>service readiness heatmap</strong> (the workbook&apos;s Service
          Maturity Heatmap) shows each service&apos;s readiness: the sum of its applicable control
          scores divided by 4 × its applicable controls, coloured from red through amber to green,
          with its maturity band (Initial below 40%, Developing 40–59%, Controlled 60–74%, Managed
          75–89%, Advanced 90% and above), controls assessed, critical findings, open remediation
          and evidence coverage. It is a management view: unlike the BATI score it is not weighted
          by risk or sector.
        </p>
      </Section>

      <Section id="roles" title="Roles and workspaces">
        <p>
          There are two kinds of role. <strong>Platform roles</strong> are held by Backspace staff
          and work across every organisation. <strong>Organisation roles</strong> apply inside one
          organisation only; a person can hold a different role in each organisation they belong to.
        </p>
        <Table
          head={["Role", "Kind", "Workspace", "What they do"]}
          rows={[
            [
              "Super administrator",
              "Platform",
              "Administrator",
              "Supports all organisations: assigns independent Backspace assessors when one is requested, manages platform users, settings and audit logs.",
            ],
            [
              "Backspace assessor",
              "Platform",
              "Assessor",
              "Runs independent assessments for organisations that request one: scores controls, records evidence and operational inputs, gives the first sign-off and issues reports.",
            ],
            [
              "Organisation administrator",
              "Organisation",
              "Client",
              "Runs the organisation: members, roles, registers and evidence. Creates and manages its assessments, assigns its own assessors, and can revoke issued reports.",
            ],
            [
              "Assessor",
              "Organisation",
              "Client",
              "Scores controls, records evidence and operational inputs for the organisation's assessments they are assigned to, gives the first sign-off and issues reports.",
            ],
            [
              "Independent reviewer",
              "Organisation",
              "Client",
              "Gives the second sign-off. Must be a different person from the assessor.",
            ],
            ["Management attestor", "Organisation", "Client", "Gives the third sign-off."],
            ["Board / committee", "Organisation", "Client", "Gives the fourth and final sign-off."],
            ["Viewer", "Organisation", "Client", "Reads results and reports. Cannot change data."],
            [
              "Custom roles",
              "Organisation",
              "Client",
              "Created by the organisation administrator with a chosen set of permissions.",
            ],
          ]}
        />
        <p>
          After signing in you are taken to the workspace that matches your highest role. The left
          menu only shows the pages your role can use.
        </p>
      </Section>

      <Section id="getting-started" title="Getting started">
        <H3>Create an account</H3>
        <Steps
          items={[
            "Open the platform and choose Create your organisation (or go to the sign-up page).",
            "Enter your full name, email address and a password (twice), then submit.",
            "Open the confirmation email and click the link. You must confirm your email before you can join an organisation.",
            "Sign in.",
          ]}
        />
        <H3>Join an organisation from an invitation</H3>
        <Steps
          items={[
            "Open the invitation email and click its link.",
            "Sign in (or create an account) with the same email address the invitation was sent to.",
            "The invitation is accepted automatically. If you are new to BATI, create a password when asked so you can sign in again later.",
            "You are taken to your workspace with the role you were given.",
          ]}
        />
        <Note>
          Invitations are tied to one email address and expire. If the link says the invitation is
          incomplete or not found, ask your administrator to send a new one.
        </Note>
        <H3>Create your own organisation</H3>
        <Steps
          items={[
            "From the Organisations page choose Create organisation.",
            "Enter the organisation name and choose its sector. The sector changes how controls are weighted, so pick the closest match.",
            "Submit. You become the organisation's first administrator, and the six standard roles are created for you.",
          ]}
        />
        <H3>Forgotten password</H3>
        <p>
          On the sign-in page choose <strong>Forgot password?</strong>, enter your email and open
          the link we send you to choose a new password.
        </p>
        <H3>Notifications</H3>
        <p>
          The bell at the top of every page shows your notifications, with the number of unread
          ones. You are notified when you are assigned to an assessment, when an assessment you
          belong to is completed, when it is your turn to sign off, when all sign-offs are done,
          when your sign-off is cleared because the result changed, and when reports are issued or
          revoked. Select a notification to open the page it refers to. The same notifications are
          emailed to you; turn the emails off under <strong>Settings</strong>.
        </p>
        <H3>Your account settings</H3>
        <p>
          Open <strong>Settings</strong> in the left menu to change your display name, your password
          (at least 10 characters) or whether notifications are emailed to you.
        </p>
        <Note>
          Prefer a dark screen? Use the moon icon in the top bar (or on the public pages) to switch
          to the dark theme, and the sun icon to switch back. Your choice is remembered on this
          browser; until you choose, the platform follows your device&apos;s setting.
        </Note>
      </Section>

      <Section id="org-admins" title="Guide for organisation administrators">
        <H3>Invite members and assign roles</H3>
        <Steps
          items={[
            "Open User management.",
            "Enter the person's email, choose a role and send the invitation.",
            "Once they accept, they appear in the members list. Change a member's role or remove them from the same page.",
          ]}
        />
        <p>
          For a formal release you need four different sign-offs, so make sure someone holds each of
          the Independent reviewer, Management attestor and Board / committee roles. An organisation
          must always keep at least one administrator: hand over administrator access before
          removing or demoting yourself.
        </p>
        <H3>Follow the setup checklist</H3>
        <p>
          When you sign in as an organisation administrator, the dashboard shows a{" "}
          <strong>Get started</strong> checklist: complete your client profile, invite your team,
          load the regulatory library, register your AI systems, create an assessment, score the
          controls, collect the four sign-offs and issue your reports. Each step ticks itself off
          when it is done and has a button that takes you there. You can hide the checklist with the
          close button.
        </p>
        <H3>Enter scores in the table</H3>
        <p>
          The controls page opens with <strong>a table</strong> laid out like the BATI
          workbook&apos;s Assessment Input Form: one row per control, grouped by service, with
          Applicable, Score (0–4), Evidence ID, Test result, Finding severity, Owner, Due date,
          Primary AI ID, Primary Model ID and Assessor notes. Each row saves on its own a moment
          after you change it; the line above the table says when everything is saved, and a row
          that could not be saved turns red. Tab moves across a row and Enter moves down a column.
          The score cell unlocks once a control is marked applicable, and marking a control not
          applicable clears its score.
        </p>
        <p>
          To add evidence while scoring, select <strong>+</strong> in a row&apos;s Evidence ID cell
          (or <strong>Add new evidence for this control</strong> in the one-at-a-time form). Enter
          the evidence ID (the next EV number is suggested), description, status, evidence score,
          review date and a link or file; saving creates the evidence record, uploads the file and
          links it to that control.
        </p>
        <p>
          Tick rows (or the box in the header to select every row shown) to set applicability, owner
          or due date, or link one evidence record, for all of them at once. Choose{" "}
          <strong>One control at a time</strong> for the detailed form with the full requirement,
          minimum evidence and register links, or <strong>Guided questions</strong> to answer one
          control at a time in plain language: whether it applies, how well it is in place (with the
          workbook&apos;s meaning for each score, from 0 &quot;Absent / failed&quot; to 4
          &quot;Optimised / continuously improved&quot;), which evidence shows it, and any notes.
          The page remembers your choice.
        </p>
        <H3>Your dashboard</H3>
        <p>
          The dashboard shows what needs your attention, with the most urgent items first.
          <strong> Assessors</strong> see their assigned assessments, controls left, copied answers
          to confirm and assessments past their end date.{" "}
          <strong>Organisation administrators</strong> see the latest BATI score, open and overdue
          remediation, evidence due, open incidents, assessments that need a lead or are ready to
          start, and sign-offs waiting for them. <strong>Viewers</strong> get a read-only summary:
          the latest completed result and what is in progress. Platform administrators see
          assessments awaiting review, past their end date, without a lead assessor, or asking for
          an independent assessor. Click an item to go straight to it.
        </p>
        <H3>Reminders</H3>
        <p>
          Every morning (about 07:45 Nairobi time) the platform checks open remediation actions,
          requested evidence, evidence review dates and assessment end dates. Organisation
          administrators, and the assessors assigned to an assessment, get{" "}
          <strong>one reminder a day at most</strong>, listing everything due within 7 days or
          overdue. It is sent when something is due in 7, 3 or 1 days, due today or has just become
          overdue, and every Monday while anything is overdue. Reminders appear under notifications
          and are emailed when email is set up; turn emails off under Settings.
        </p>
        <H3>Start from the previous assessment</H3>
        <p>
          When you create a periodic assessment or reassessment and your organisation has a
          completed one, the form offers to <strong>copy its answers</strong>: applicability,
          scores, risk class, findings, test results, owners, notes and AI system and model links.
          Evidence is not copied, because each assessment keeps its own evidence. Every copied
          answer is marked <strong>To confirm</strong>. Changing a row confirms it, the ✓ beside the
          marker confirms it as it is, and you can confirm selected rows (or all shown) at once. Use
          the Show filter to list only the answers still to confirm. The assessment cannot go to
          review or be completed until every copied answer is confirmed.
        </p>
        <H3>Set the risk class for this assessment</H3>
        <p>
          As in the workbook&apos;s Control Engine, you can confirm or change each control&apos;s
          risk class for this assessment in the Risk class column: Critical (weight 2), High (1.5),
          Standard (1) or Low (0.75). The methodology&apos;s class is shown as the default. The
          weight affects the BATI score and the Board Report priorities. Whether a control counts as
          critical for the gate caps does not change.
        </p>
        <H3>Score controls quickly</H3>
        <p>
          The controls page opens on the first control still to score. Use{" "}
          <strong>Next unscored</strong> (or press <kbd>U</kbd>) to jump to the next one. While you
          are not typing in a field, press <kbd>0</kbd>–<kbd>4</kbd> to score the control,{" "}
          <kbd>X</kbd> to mark it not applicable, <kbd>←</kbd> and <kbd>→</kbd> to move between
          controls, and <kbd>Ctrl</kbd>+<kbd>S</kbd> (<kbd>⌘</kbd>+<kbd>S</kbd> on a Mac) to save
          now; changes also save automatically. The <strong>Show</strong> filter lists outstanding
          controls, applicable controls missing evidence, critical controls, or controls with high
          or critical findings.
        </p>
        <H3>The scoring bar</H3>
        <p>
          A bar stays at the top of the controls page while you scroll. It shows how many controls
          are resolved, the current <strong>BATI score</strong> and how much your last answers moved
          it, and a chip for each service with its progress (a tick when every control in it is
          resolved). Select a chip to show only that service&apos;s controls, or{" "}
          <strong>All</strong> to show everything. <strong>Next unscored</strong> in the bar works
          in every layout: in the table it scrolls to the next open row and puts the cursor in it.
          The score is recalculated by the scoring engine about two seconds after you stop changing
          answers; &ldquo;updating&hellip;&rdquo; shows while it runs.
        </p>
        <H3>Understand the score terms</H3>
        <p>
          On the results page, each score has a small information icon. Select it for a
          plain-language explanation of that figure, for example what the trust gap or a gate cap
          means and how it is calculated. The same definitions are in the{" "}
          <a href="#glossary">glossary</a>.
        </p>
        <H3>See what happens next</H3>
        <p>
          Every assessment shows its <strong>next step</strong> and who owns it, on the dashboard
          and at the top of its controls and results pages: for example &quot;42 controls left to
          score: Jane (lead assessor)&quot;, &quot;Fix before sign-off: Evidence coverage ≥
          75%&quot;, &quot;Waiting for the management attestation sign-off&quot; or &quot;Your board
          or committee sign-off is needed&quot;. The button beside it opens the right page.
        </p>
        <H3>Complete your client profile</H3>
        <p>
          On <strong>Organisations</strong>, fill in the <strong>Client profile</strong>: legal and
          trading name, country, whether you are a regulated entity, your regulators or licensing
          bodies, and head office. It appears on the Assessment Report and Trust Passport issued
          after you save it.
        </p>
        <H3>Set your AI governance RACI</H3>
        <p>
          Also on <strong>Organisations</strong>, the <strong>AI governance RACI</strong> shows who
          is responsible (R), accountable (A), consulted (C) and informed (I) for 13 activities,
          from approving the AI strategy to independent assurance, across the board, executive AI
          committee, business owner, risk and compliance, model risk, CISO, DPO, procurement and
          internal audit. It starts from the BATI workbook defaults; administrators can change any
          cell and save. A warning shows if an activity has no single accountable role or no
          responsible role.
        </p>
        <H3>Run an assessment yourself</H3>
        <p>
          Every organisation can run its own assessments without waiting for Backspace AI Trust.
        </p>
        <Steps
          items={[
            <>
              Invite the people who will score controls with the <strong>Assessor</strong> role
              under User management (administrators can also be assessors).
            </>,
            <>
              Open <strong>Assessments</strong> and choose <strong>New assessment</strong>. The form
              fills in what BATI already knows: the organisation&apos;s sector, and the scope, scope
              check and team names of its last assessment (Periodic when it has a completed one).
              Dates start today and run 30 days. Check them and change anything you need.
            </>,
            "Under Assessment governance, choose the assessment type (Initial, Periodic, Reassessment or Post-Remediation), the prior assessment and its score (the last completed one is suggested), name the assessment team and complete the scope check.",
            'Choose Create and start scoring: the assessment is set to In Progress and the controls page opens. If nobody is chosen in the "Lead assessor" list, you become the lead when your role can score. To plan it for later, choose Save as draft (or pick Scheduled as the status) and start it when ready. Your assessors are notified. (The Assessment team names only appear on the reports; they do not give anyone access.)',
            "Your assessors score the controls on the platform, link evidence and enter operational inputs. The score updates as they go.",
            "When every applicable control is scored, edit the assessment and set it to Pending Review, then Completed.",
            "Collect the four sign-offs on the results page, then issue the formal reports.",
          ]}
        />
        <Note>
          Reports from an assessment your own team scored are labelled{" "}
          <strong>Self-assessment</strong> on the PDFs and on the public verification page. For an{" "}
          <strong>Independent assessment</strong>, tick &ldquo;Request an independent Backspace AI
          Trust assessor&rdquo; when creating the assessment. Backspace AI Trust then assigns an
          assessor, and from that point only Backspace AI Trust can change or delete the assessment.
        </Note>
        <p>
          You can edit or delete your organisation&apos;s self-assessments from their row in
          Assessments (the pencil and bin icons).
        </p>
        <H3>Create a custom role</H3>
        <p>
          In User management, create a role, give it a name and tick the permissions it needs (for
          example evidence create and update for an evidence clerk). Assign it to members like any
          other role.
        </p>
        <H3>Keep your registers current</H3>
        <p>
          The AI inventory, model register, vendors, incidents, remediation and regulatory mapping
          pages feed the operational score and the gate caps. Keep them up to date during an
          assessment. Changes to registers recalculate open assessments automatically; they do not
          affect assessments that are already completed.
        </p>
        <p>
          In every register list you can change a record&apos;s owner, status, risk and due date
          directly in the table; each change saves as soon as you make it. To add records quickly,
          type a title in the first row of the list and press Enter: the next reference (for example
          REM-005) is used unless you type your own. Use <strong>Edit</strong> for the remaining
          fields. Statuses, risk tiers and priorities use the BATI workbook&apos;s lists.
        </p>
        <p>
          Each register form also has a <strong>BATI workbook register details</strong> section with
          the remaining columns of the workbook&apos;s registers, for example purpose, decision
          impact, data sensitivity and autonomy for AI systems; developer, validation owner,
          fairness and explainability testing for models; audit rights, incident SLA and exit plan
          for vendors; customer, financial and regulatory impact, notification and root cause
          analysis for incidents; finding, severity and root cause for remediation; and document
          link, period, version, tester and test date for evidence. Evidence and remediation records
          can be linked to a control. These fields are optional and folded away under the section
          heading; open it to fill them in. It opens by itself for records that already have values
          there.
        </p>
        <p>
          On <strong>Regulatory mapping</strong>, choose{" "}
          <strong>Load BATI regulatory library</strong> to add the workbook&apos;s eleven pre-loaded
          mappings (CBK banking, PSP and digital credit instruments, ODPC data protection
          requirements and ISO/IEC 42001, 42005 and 27001), each linked to its BATI control with the
          evidence required. Existing mapping IDs are left unchanged. Several entries say
          &quot;verify current version&quot;: check each instrument against the regulator&apos;s
          current publication before relying on it, then set its coverage status and gap.
        </p>
        <H3>Record results from before the platform</H3>
        <p>
          On <strong>History &amp; simulator</strong>, administrators can choose{" "}
          <strong>Add prior result</strong> to record a BATI result issued before you used the
          platform: assessment ID, date, period, methodology version, sector, score, trust level,
          confidence, trust gap and release status (the workbook&apos;s BATI History columns). Prior
          results appear in the score history marked as entered, because the platform did not issue
          or verify them. When you create the next assessment, the latest one is suggested as its
          prior assessment if there is no completed assessment on the platform.
        </p>
        <H3>Manage issued reports</H3>
        <p>
          Issued reports appear under Reports &amp; Certification. If a report should no longer be
          relied on, choose Revoke and give a reason. Its verification page then shows it as
          revoked.
        </p>
      </Section>

      <Section id="platform-admins" title="Guide for platform administrators">
        <p>
          Organisations run their own assessments. Platform administrators step in when an
          organisation asks for an independent assessor: the request arrives as a notification and
          the assessment shows &ldquo;Self · independent requested&rdquo; in Assessments.
        </p>
        <H3>Assign an independent assessor</H3>
        <Steps
          items={[
            "Open Assessments and choose the pencil on the requested assessment (or New assessment to create one for an organisation).",
            "Check the organisation, period, dates, scope, sector and priority.",
            "Choose Backspace assessors only as lead and additional assessors (required before Scheduled or In Progress). The assessment becomes an Independent assessment and the organisation can no longer change or delete it. Assigned assessors are automatically given the Assessor role in that organisation.",
            "Set the status to In Progress when work starts.",
            "When progress reaches 100%, move it to Pending Review, then Completed.",
            "Close the assessment when it should become read-only.",
          ]}
        />
        <H3>Delete an assessment</H3>
        <p>
          To remove a test or mistaken assessment, choose the bin icon on its row in{" "}
          <strong>Assessments</strong> and type its reference to confirm. This permanently deletes
          the assessment with its evaluations, attached evidence, scores, sign-offs and history; the
          organisation, its members and its registers are kept. If formal reports were issued for
          it, revoke them under Reports &amp; Certification first. The deletion is recorded in the
          audit log.
        </p>
        <Note>
          Complete the assessment <em>before</em> collecting sign-offs. Changing the status after
          signing changes the scoring inputs, which clears all signatures.
        </Note>
        <H3>Platform pages</H3>
        <Bullets
          items={[
            <>
              <strong>Assessors</strong> — see assessors and their workload. To add one, invite them
              with the Assessor role from User management.
            </>,
            <>
              <strong>User management</strong> — invite platform users and grant or remove platform
              roles. The last super administrator cannot be removed.
            </>,
            <>
              <strong>BATI configuration</strong> and <strong>Settings</strong> — platform-wide
              settings.
            </>,
            <>
              <strong>Audit logs</strong> — the security and activity log: sign-ins (with IP address
              and browser), account and password changes, role and member changes, invitations,
              deletions, reports and settings. Filter by security events or other activity, search,
              and download the shown entries as CSV. Entries cannot be edited or deleted.
              Organisation administrators see their own organisation&apos;s log at the bottom of{" "}
              <strong>Users</strong>.
            </>,
          ]}
        />
      </Section>

      <Section id="assessors" title="Guide for assessors">
        <H3>Score the controls</H3>
        <Steps
          items={[
            <>
              Open <strong>Assessments</strong>. You see the assessments assigned to you. Choose{" "}
              <strong>Open</strong> to go to the controls.
            </>,
            "For each control set Applicability (Yes, No or Not Yet Determined). Only applicable controls are scored.",
            "Give a control score from 0 (not in place) to 4 (fully effective), the finding severity, the test result, the control owner and a due date for any fix.",
            "Attach the evidence record that supports the score and add your notes.",
            "Changes save automatically; the page shows 'All changes saved'. If someone else edited the same control, reload it before saving again.",
          ]}
        />
        <H3>Record evidence</H3>
        <p>
          In <strong>Evidence management</strong>, add each evidence record with its linked
          assessment and control, owner, status, evidence score (0–4) and review date. Evidence
          coverage must reach 75% of applicable controls before the assessment can be released.
        </p>
        <H3>Enter operational inputs</H3>
        <p>
          On the assessment's results page, the operational section shows the suggested monitoring,
          incident and remediation scores and how they were worked out. Accept them or enter your
          own value with a justification for the change, enter the management assurance score, and
          choose <strong>Save OAS inputs and recompute</strong>.
        </p>
        <H3>Use the AI incident control mapper</H3>
        <p>
          On <strong>Incident management</strong>, describe an incident and the mapper suggests the
          BATI controls most likely involved, with a reason for each. It only ever suggests real
          controls from the methodology. Treat suggestions as a starting point and confirm them
          yourself.
        </p>
        <H3>Sign off and issue</H3>
        <p>
          Once the assessment is completed and scored, give the first (Assessor) sign-off on the
          results page. When all four sign-offs are recorded, issue the formal reports from the same
          page. See <a href="#release">Release gate, sign-offs and formal reports</a>.
        </p>
      </Section>

      <Section id="signers" title="Guide for reviewers, attestors and the board">
        <Steps
          items={[
            "Open Assessments and choose the completed assessment's results.",
            "Review the score, the service and dimension breakdowns, the blockers and the evidence.",
            "In the Formal issue release gate, check that it is your turn. Sign-offs must happen in order: Assessor, Independent reviewer, Management attestation, Board / committee.",
            "Read the attestation (pre-filled with the BATI standard wording for your stage, which you can edit) and choose Record sign-off.",
          ]}
        />
        <p>
          Your signature is tied to a fingerprint (a SHA-256 hash) of the exact result you reviewed.
          If the result changes afterwards, every signature is cleared and must be given again. The
          independent reviewer must be a different person from the assessor.
        </p>
      </Section>

      <Section id="viewers" title="Guide for viewers">
        <p>
          Viewers can read their organisation's completed assessments, results, registers and issued
          reports, and download report PDFs. Results only appear once an assessment is completed.
        </p>
      </Section>

      <Section id="modules" title="Module reference">
        <Table
          head={["Page", "Purpose"]}
          rows={[
            ["Dashboard", "A summary of your organisations, assessments and scores."],
            ["Organisations", "The organisations you can access. Create a new one here."],
            [
              "Assessments",
              "List of assessments. Open the controls, or view the results and release gate.",
            ],
            [
              "History & simulator",
              "Score history across formally released assessments and prior results your administrators entered, a comparison with the previous release, and a simulator that shows how improving chosen controls or evidence would change the score. The simulator never changes real data.",
            ],
            ["Assessors (administrators)", "Platform assessors and their assignments."],
            [
              "Control library",
              "All 120 BATI controls, with their service, dimension, requirement, risk and details.",
            ],
            [
              "Evidence management",
              "Evidence records, their status, score (0–4) and review dates.",
            ],
            ["AI inventory", "Every AI system the organisation uses, with owner and risk details."],
            [
              "Model register",
              "Models and their monitoring status. Feeds the monitoring part of the operational score.",
            ],
            ["Vendor management", "Third-party AI suppliers and their assurance status."],
            [
              "Incident management",
              "AI incidents, risk level, containment deadline and resolution. Feeds the incident score; an overdue critical incident caps the score at 59. Includes the AI incident control mapper for assessors.",
            ],
            [
              "Remediation",
              "Actions to fix findings, with due dates and closure evidence. Actions closed on time with evidence raise the remediation score; open actions do not count towards it.",
            ],
            [
              "Regulatory mapping",
              "How controls map to the regulations that apply to the organisation.",
            ],
            [
              "Reports and certification",
              "Issued formal reports with their verification codes, report snapshots and certification records.",
            ],
            ["User management", "Members, roles, custom roles and invitations."],
            ["Settings", "Your name and password (or platform settings for administrators)."],
          ]}
        />
      </Section>

      <Section id="release" title="Release gate, sign-offs and formal reports">
        <H3>The seven release conditions</H3>
        <Steps
          items={[
            "The assessment has a current score.",
            "At least 75% of applicable controls have linked evidence.",
            "No gate cap applies.",
            "Assessor sign-off.",
            "Independent reviewer sign-off (a different person from the assessor).",
            "Management attestation.",
            "Board / committee sign-off.",
          ]}
        />
        <p>
          The gate shows <strong>READY</strong> only when all seven pass. Each failed condition
          links to the place where you can fix it.
        </p>
        <Note>
          The right order is: complete the assessment → let it rescore (open the results page) →
          collect the four sign-offs → issue reports. Anything that changes the scoring inputs
          (control scores, evidence, operational inputs, the assessment's status) clears the
          signatures.
        </Note>
        <H3>The three formal reports</H3>
        <Table
          head={["Report", "For", "Contents"]}
          rows={[
            [
              "Board Report",
              "The board",
              "Executive interpretation, score composition, board attention indicators, the five dimensions and ten services, the top 10 priorities by Priority Index (with linked AI systems, open remediation and incidents), recommended board decisions and the sign-offs.",
            ],
            [
              "Assessment Report",
              "Management and auditors",
              "Full results: client profile, assessment type and team, scope and scope check, score composition, every service and dimension, open items, the attested sign-off chain and integrity hashes.",
            ],
            [
              "Trust Passport",
              "Customers, partners, regulators",
              "A one-page attestation with a QR code to the verification page. Valid for 12 months.",
            ],
          ]}
        />
        <H3>Issue and download</H3>
        <Steps
          items={[
            "On the results page, scroll to Formal reports.",
            "Choose Issue report for each report you need (needs permission to update the assessment, usually the assessor or organisation administrator).",
            "Choose Download PDF. Anyone in the organisation who can read the assessment can download issued reports.",
          ]}
        />
        <p>
          An issued report is a frozen copy of the signed result, so it always shows exactly what
          was signed, even if the assessment changes later. Issuing the same report again for the
          same result returns the same verification code.
        </p>
        <H3>Verify a report</H3>
        <p>
          Anyone — with or without an account — can open the <a href="/verify">verification page</a>
          , enter the code printed on a report (for example BATI-1A2B-3C4D-5E6F-7A8B) or scan the
          passport's QR code. The page confirms whether the report is genuine and shows it as Valid,
          Expired or Revoked, with the organisation, score, trust level, dates and sign-off roles.
        </p>
      </Section>

      <Section id="troubleshooting" title="Troubleshooting">
        <Table
          head={["Problem", "What to do"]}
          rows={[
            [
              "“Unauthorized: Invalid token” or you are signed out unexpectedly",
              "Sign out, clear this site's data in your browser and sign in again. If it continues, contact your platform administrator.",
            ],
            [
              "I can't see an assessment",
              "Client users only see an assessment's results once it is Completed. Assessors only see assessments they are assigned to.",
            ],
            [
              "My sign-off disappeared",
              "The result changed after you signed (for example a control score, evidence or the assessment status), so all signatures were cleared. Sign again against the new result.",
            ],
            [
              "The release gate says evidence coverage is too low",
              "Link evidence to more applicable controls in Evidence management or on the controls page until coverage reaches 75%.",
            ],
            [
              "The score is capped at 59 or 69",
              "A critical control failed, is overdue or scored low, or a critical incident is past its containment deadline. The results page names the cause.",
            ],
            [
              "The sign-off form doesn't appear for me",
              "Sign-offs go in order, and each needs the matching organisation role. Ask your organisation administrator to check your role.",
            ],
            [
              "The AI incident mapper says it isn't available",
              "The AI service is not configured or is busy. Try again later, or map the incident to controls manually.",
            ],
            [
              "My invitation link doesn't work",
              "Sign in with the exact email address the invitation was sent to. If it has expired, ask for a new one.",
            ],
            [
              "“Another assessor updated this control”",
              "Choose Reload saved control, check the other person's changes, then make yours.",
            ],
          ]}
        />
      </Section>

      <Section id="glossary" title="Glossary">
        <Table
          head={["Term", "Meaning"]}
          rows={[
            ["BATI", "Backspace AI Trust Index — the score and methodology used by the platform."],
            ["Control", "One requirement in the methodology, scored 0–4. There are 120."],
            ["Service", "One of the ten groups of controls, such as AI Cybersecurity."],
            ["Trust dimension", "One of five themes that services roll up into."],
            ...Object.values(GLOSSARY).map((g) => [g.term, g.short]),
            [
              "Snapshot hash",
              "A SHA-256 fingerprint of the result. Sign-offs and reports are tied to it.",
            ],
            [
              "Verification code",
              "The BATI-XXXX-XXXX-XXXX-XXXX code that proves a report is genuine.",
            ],
          ]}
        />
        <p className="text-sm text-muted-foreground">
          A BATI report states an assessment result at its reference date. It is not a regulatory
          licence or certification.
        </p>
      </Section>
      <Section id="references" title="Reference sources">
        <p>
          The regulatory library and the workbook draw on these sources. Instruments change: check
          the publisher&apos;s current version before relying on any of them. Links were checked in
          December 2026.
        </p>
        <Table
          head={["Source", "What it is"]}
          rows={REFERENCE_SOURCES.map((r) => [
            <a
              key={r.url}
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              {r.title}
            </a>,
            r.note,
          ])}
        />
      </Section>
    </div>
  );
}

/** Reference sources from the BATI workbook ("Reference & Instructions"), checked December 2026. */
const REFERENCE_SOURCES = [
  {
    title: "CBK: Survey on Artificial Intelligence in the Banking Sector (2025)",
    url: "https://www.centralbank.go.ke/2025/07/03/11449/",
    note: "CBK's March 2025 survey of AI adoption, risks and emerging trends in Kenyan banking (RM-001).",
  },
  {
    title: "CBK: Legislation and Guidelines",
    url: "https://www.centralbank.go.ke/policy-procedures/legislation-and-guidelines/",
    note: "Index of current CBK Acts, regulations, prudential guidelines and drafts (RM-002).",
  },
  {
    title: "CBK: Guideline on Cybersecurity for Payment Service Providers (2019)",
    url: "https://www.centralbank.go.ke/wp-content/uploads/2019/07/GuidelinesonCybersecurityforPSPs.pdf",
    note: "Applies to PSPs under the National Payment System Act (RM-003). CBK has announced it is harmonising this guideline with the Computer Misuse and Cybercrimes (Critical Information Infrastructure and Cybersecurity) Regulations, 2024.",
  },
  {
    title: "CBK (Digital Credit Providers) Regulations 2022",
    url: "https://www.centralbank.go.ke/2022/03/21/central-bank-of-kenya-digital-credit-providers-regulations-2022/",
    note: "Licensing and oversight of digital credit providers (RM-004, RM-005). Check the CBK index for later amendments and draft regulations.",
  },
  {
    title: "ODPC: Data protection compliance",
    url: "https://www.odpc.go.ke/data-protection-compliance/index.html",
    note: "Registration of data controllers and processors. The ODPC publishes its guidance notes, including the Guidance Note on Data Protection Impact Assessment, on www.odpc.go.ke (RM-006, RM-007).",
  },
  {
    title: "ODPC: Guidance Note on Artificial Intelligence (2026)",
    url: "https://odpc.go.ke/wp-content/uploads/2026/11/GUIDANCE-NOTE-ON-ARTIFICIAL-INTELLIGENCE-.pdf",
    note: "ODPC's guidance on personal data in AI systems, including DPIAs for high-risk AI. Newer than the 2024 communication cited by RM-008.",
  },
  {
    title: "ISO/IEC 42001:2023",
    url: "https://www.iso.org/standard/42001",
    note: "AI management systems (RM-009).",
  },
  {
    title: "ISO/IEC 42005:2025",
    url: "https://www.iso.org/standard/42005",
    note: "AI system impact assessment (RM-010).",
  },
  {
    title: "ISO/IEC 27001:2022",
    url: "https://www.iso.org/standard/27001",
    note: "Information security management systems (RM-011).",
  },
];
