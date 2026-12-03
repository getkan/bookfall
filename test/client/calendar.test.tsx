import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CalendarHeading } from "../../src/client/pages.tsx";
import { calendarBoundary } from "../../src/client/timeline.ts";

vi.mock("../../src/client/main.tsx", () => ({ link: vi.fn() }));

describe("calendar headings", () => {
  it("shows month and year without a horizontal rule", () => {
    for (const [day, label] of [["2026-01-31", "January 2026"], ["2026-02-28", "February 2026"]]) {
      const boundary = calendarBoundary(day, "2026-12-02");
      if (!boundary) throw new Error("Missing calendar boundary");
      const html = renderToStaticMarkup(<CalendarHeading boundary={boundary} />);
      expect(html).toMatch(new RegExp(`<h2[^>]*>${label}</h2>`));
      expect(html).not.toContain("border-dashed");
    }
  });
});
