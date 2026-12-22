import { useState } from "react";
import { Search, Download, ShieldAlert, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "./primitives";
import { sourceMethodology } from "@/features/assessments/model";
export type Definition = (typeof sourceMethodology.controls)[number];
export type ServiceDefinition = (typeof sourceMethodology.services)[number];
export function ControlLibrary({
  controls,
  services,
}: {
  controls: Definition[];
  services: ServiceDefinition[];
}) {
  const [search, setSearch] = useState(""),
    [service, setService] = useState(""),
    [dimension, setDimension] = useState(""),
    [risk, setRisk] = useState(""),
    [critical, setCritical] = useState(false),
    [expanded, setExpanded] = useState("");
  const rows = controls.filter(
    (c) =>
      (!search ||
        `${c.control_id} ${c.requirement}`.toLowerCase().includes(search.toLowerCase())) &&
      (!service || c.service_id === service) &&
      (!dimension || c.trust_dimension === dimension) &&
      (!risk || c.risk_class === risk) &&
      (!critical || c.critical),
  );
  function download() {
    const headings = [
      "Control ID",
      "Service Code",
      "Service Name",
      "Trust Dimension",
      "Control Requirement",
      "Control Area",
      "Minimum Evidence",
      "Assessment Frequency",
      "Risk Classification",
      "Risk Weight",
      "Critical",
      "Applicable",
    ];
    const quote = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const csv = [
      headings,
      ...rows.map((c) => {
        const s = services.find((s) => s.id === c.service_id);
        return [
          c.control_id,
          s?.code,
          s?.name,
          c.trust_dimension,
          c.requirement,
          c.control_area,
          c.minimum_evidence,
          c.frequency,
          c.risk_class,
          c.risk_weight,
          c.critical ? "Yes" : "No",
          c.applicable_status,
        ];
      }),
    ]
      .map((r) => r.map(quote).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "BATI-v1.2-control-library.csv";
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Control library</h1>
          <p>BATI v1.2. Original workbook definitions, read only.</p>
        </div>
        <Button variant="outline" onClick={download}>
          <Download />
          Export CSV
        </Button>
      </div>
      <div className="methodology-summary">
        <div>
          <strong>{controls.length}</strong>
          <span>Original controls</span>
        </div>
        <div>
          <strong>{services.length}</strong>
          <span>BATI services</span>
        </div>
        <div>
          <strong>{controls.filter((c) => c.critical).length}</strong>
          <span>Critical controls</span>
        </div>
      </div>
      <div className="service-chips">
        {services.map((s) => (
          <Button
            key={s.id}
            variant={service === s.id ? "default" : "outline"}
            size="sm"
            onClick={() => setService(service === s.id ? "" : s.id)}
          >
            {s.code}
            <span>{controls.filter((c) => c.service_id === s.id).length}</span>
          </Button>
        ))}
      </div>
      <div className="assessment-filters">
        <label className="field grow">
          <span>Search controls</span>
          <input
            placeholder="Control ID or requirement"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label className="field">
          Trust dimension
          <select value={dimension} onChange={(e) => setDimension(e.target.value)}>
            <option value="">All dimensions</option>
            {[...new Set(controls.map((c) => c.trust_dimension))].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Risk classification
          <select value={risk} onChange={(e) => setRisk(e.target.value)}>
            <option value="">All risks</option>
            {[...new Set(controls.map((c) => c.risk_class))].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="check-field">
          <input
            type="checkbox"
            checked={critical}
            onChange={(e) => setCritical(e.target.checked)}
          />
          Critical only
        </label>
      </div>
      <Panel
        title={`${rows.length} of ${controls.length} controls`}
        subtitle="Methodology changes require a new approved version"
      >
        <div className="table-scroll mt-5">
          <table className="data-table control-table">
            <thead>
              <tr>
                <th>Control id</th>
                <th>Service / dimension</th>
                <th>Control requirement</th>
                <th>Risk</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <ControlRow
                  key={c.id}
                  c={c}
                  service={services.find((s) => s.id === c.service_id)}
                  open={expanded === c.id}
                  toggle={() => setExpanded(expanded === c.id ? "" : c.id)}
                />
              ))}
            </tbody>
          </table>
          {!rows.length && <p className="loading-state">No controls match these filters.</p>}
        </div>
      </Panel>
    </>
  );
}
function ControlRow({
  c,
  service,
  open,
  toggle,
}: {
  c: Definition;
  service: ServiceDefinition | undefined;
  open: boolean;
  toggle: () => void;
}) {
  return (
    <>
      <tr>
        <td>
          <strong>{c.control_id}</strong>
          {c.critical && (
            <span className="critical-label">
              <ShieldAlert size={12} />
              Critical
            </span>
          )}
        </td>
        <td>
          <span>{service?.code}</span>
          <small className="block text-muted-foreground">{c.trust_dimension}</small>
        </td>
        <td className="requirement-cell">{c.requirement}</td>
        <td>
          <span className={`badge ${c.critical ? "review" : "pending"}`}>
            {c.risk_class} · {c.risk_weight}
          </span>
        </td>
        <td>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Details for ${c.control_id}`}
            onClick={toggle}
          >
            <ChevronDown />
          </Button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={5}>
            <div className="control-detail">
              <div>
                <small>Service</small>
                <p>{service?.name}</p>
              </div>
              <div>
                <small>Control area</small>
                <p>{c.control_area}</p>
              </div>
              <div>
                <small>Minimum evidence</small>
                <p>{c.minimum_evidence}</p>
              </div>
              <div>
                <small>Assessment frequency</small>
                <p>{c.frequency}</p>
              </div>
              <div>
                <small>Workbook applicability</small>
                <p>{c.applicable_status}</p>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
