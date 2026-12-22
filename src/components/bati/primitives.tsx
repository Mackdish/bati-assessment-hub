import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
export function Brand() {
  return (
    <div className="brand">
      <svg className="brand-mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path
          d="M14 5h21a2 2 0 0 1 2 2v26a2 2 0 0 1-2 2H14L3 20 14 5Z"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path
          d="m17 20.5 5 5 9-10.5"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div>
        <div className="brand-name">
          backspace<sup>™</sup>
        </div>
        <div className="brand-subtitle">AI trust platform</div>
      </div>
    </div>
  );
}
export function Status({ status }: { status: string }) {
  return (
    <span
      className={`badge ${status === "Completed" ? "complete" : status === "Awaiting review" ? "review" : status === "Pending" ? "pending" : ""}`}
    >
      {status}
    </span>
  );
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-header">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="panel-subtitle">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Kpi({
  label,
  value,
  foot,
  change,
  warning = false,
}: {
  label: string;
  value: number | string;
  icon?: LucideIcon;
  foot: string;
  change?: string;
  warning?: boolean;
}) {
  return (
    <article className="kpi">
      <div className="kpi-top">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot">
        {change && <span className={warning ? "warning" : "positive"}>{change}</span>}
        <span>{foot}</span>
      </div>
    </article>
  );
}
export function Progress({ value }: { value: number }) {
  return (
    <div className="progress-track">
      <progress max={100} value={value} aria-label={`${value}% complete`} />
    </div>
  );
}
export function Empty({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function DemoBanner() {
  return (
    <div className="demo-banner">
      <p>
        <strong>Demonstration environment.</strong> Sample organisations and illustrative scores,
        not certified assessment results.
      </p>
    </div>
  );
}
export function ViewLink({
  onClick,
  children = "View all",
}: {
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <Button variant="link" size="sm" className="text-xs h-auto p-0" onClick={onClick}>
      {children}
    </Button>
  );
}
