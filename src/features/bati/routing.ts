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

/** Dashboard to open after a platform invitation is accepted. */
export function dashboardRoleForPlatformRole(
  role: "super_admin" | "assessor" | "client",
): DashboardRole {
  if (role === "super_admin") return "admin";
  return role;
}

export type InvitationLink =
  { kind: "organisation" | "platform"; invitationId: string } | { kind: "invalid" };

/** Reads `?invitation=<id>[&kind=platform]` from an invitation link. */
export function parseInvitationLink(search: string): InvitationLink {
  const params = new URLSearchParams(search);
  const invitationId = params.get("invitation");
  if (!invitationId || !/^[0-9a-f-]{36}$/i.test(invitationId)) return { kind: "invalid" };
  return { kind: params.get("kind") === "platform" ? "platform" : "organisation", invitationId };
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
