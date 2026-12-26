import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const inserted: any[] = [];
const uploads: string[] = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({
      insert: (row: any) => {
        inserted.push(row);
        return {
          select: () => ({ single: async () => ({ data: { id: "ev-new" }, error: null }) }),
        };
      },
      update: () => ({ eq: async () => ({ error: null }) }),
    }),
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploads.push(path);
          return { error: null };
        },
      }),
    },
  },
}));

import { QuickEvidenceDialog } from "./quick-evidence";

describe("QuickEvidenceDialog", () => {
  it("creates evidence for the control, uploads the file and links it", async () => {
    const created = vi.fn();
    const close = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <QuickEvidenceDialog
          assessment={{ id: "a1", organization_id: "o1" } as any}
          control={{ id: "c1", control_id: "AI-REG-01", minimum_evidence: "Licence map" } as any}
          existingReferences={["EV-001", "EV-007"]}
          close={close}
          created={created}
        />
      </QueryClientProvider>,
    );
    expect((screen.getByLabelText("Evidence ID") as HTMLInputElement).value).toBe("EV-008");
    expect((screen.getByLabelText("Evidence description") as HTMLInputElement).value).toBe(
      "Licence map",
    );
    fireEvent.change(screen.getByLabelText("Evidence score (0–4)"), { target: { value: "3" } });
    const file = new File(["x"], "licence map.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/File/), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "Save and link" }));
    await waitFor(() => expect(created).toHaveBeenCalledWith("ev-new"));
    expect(inserted[0]).toMatchObject({
      organization_id: "o1",
      assessment_id: "a1",
      control_id: "c1",
      reference: "EV-008",
      evidence_score: 3,
      status: "Received",
    });
    expect(uploads[0]).toMatch(/^o1\/ev-new\/\d+-licence_map\.pdf$/);
    expect(close).toHaveBeenCalled();
  });

  it("rejects a link that is not a web address", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <QuickEvidenceDialog
          assessment={{ id: "a1", organization_id: "o1" } as any}
          control={{ id: "c1", control_id: "AI-REG-01", minimum_evidence: "x" } as any}
          existingReferences={[]}
          close={() => {}}
          created={() => {}}
        />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Document / link"), { target: { value: "ftp://x" } });
    fireEvent.submit(screen.getByRole("button", { name: "Save and link" }).closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent(/http/);
  });
});
