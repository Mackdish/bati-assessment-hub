import { notFound } from "@tanstack/react-router";
import { pageNames, type DashboardRole } from "./model";

export function workspaceParams(
  role: string,
  section: string,
): { role: DashboardRole; section: string } {
  if (role !== "admin" && role !== "client" && role !== "assessor") throw notFound();
  if (!Object.hasOwn(pageNames, section)) throw notFound();
  return { role, section };
}

export function batiHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} | Backspace AI Trust™` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} | Backspace AI Trust™` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
