import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Term } from "./term";
import { GLOSSARY } from "@/features/bati/glossary";

describe("Term", () => {
  it("explains a score term when its info button is pressed", async () => {
    render(<Term k="trustGap">Trust gap</Term>);
    expect(screen.getByText("Trust gap")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "What is Trust gap?" }));
    expect(await screen.findByText(GLOSSARY.trustGap.short)).toBeTruthy();
    expect(screen.getByRole("link", { name: "More in the user guide" }).getAttribute("href")).toBe(
      "/guide#glossary",
    );
  });

  it("defines every score shown on the results panel", () => {
    for (const k of [
      "final",
      "raw",
      "ces",
      "eas",
      "oas",
      "trustLevel",
      "confidence",
      "trustGap",
      "gateCap",
    ])
      expect(GLOSSARY[k as keyof typeof GLOSSARY].short.length).toBeGreaterThan(30);
  });
});
