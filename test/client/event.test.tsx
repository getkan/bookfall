import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { EventDetails, EventLabel, ReadingLines } from "../../src/client/event.tsx";
import { readingConnections } from "../../src/client/timeline.ts";
import type { ReadingEvent } from "../../src/client/api.ts";

const event: ReadingEvent = {
  id: "4-finish", reading_id: "4", type: "FINISH", date: "2026-03-01T00:00:00Z",
  start_rank: 1, title: "A book", author: "An author",
  rating: 4, format: "Audiobook",
};

describe("timeline records", () => {
  it("renders one neutral dotted join for short reads and neutral fading tails for longer reads", () => {
    const start = { event: { ...event, type: "START" as const, date: "2026-02-15T00:00:00Z" }, x: 100, top: 1500, bottom: 1576 };
    const finish = { event, x: 120, top: 0, bottom: 76 };
    const joined = renderToStaticMarkup(<ReadingLines connections={readingConnections([start, finish], 1600)} />);
    expect(joined.match(/<path /g)).toHaveLength(1);
    expect(joined).toContain('aria-hidden="true"');
    expect(joined).toContain('stroke-dasharray="1 6"');
    expect(joined).toContain('stroke="currentColor"');
    expect(joined).not.toContain("<linearGradient");
    const longer = { ...start, event: { ...start.event, date: "2026-02-14T00:00:00Z" } };
    const faded = renderToStaticMarkup(<ReadingLines connections={readingConnections([longer, finish], 1600)} />);
    expect(faded.match(/<path /g)).toHaveLength(2);
    expect(faded.match(/stop-opacity="0"/g)).toHaveLength(2);
    expect(faded.match(/stop-color="currentColor"/g)).toHaveLength(4);
  });

  it("hides the decorative reading lines on phone-sized screens", () => {
    const html = renderToStaticMarkup(<ReadingLines connections={[{
      readingId: "4", kind: "connected", from: { x: 100, y: 200 }, to: { x: 100, y: 100 },
    }]} />);
    expect(html).toMatch(/<svg class="[^"]*\bhidden\b[^"]*\bsm:block\b/);
    expect(html).toContain("<path ");
  });

  it("links only finished events", () => {
    const start = renderToStaticMarkup(<MemoryRouter><EventLabel event={{ ...event, type: "START" }} x={0} y={0} width={140} height={76} /></MemoryRouter>);
    const finish = renderToStaticMarkup(<MemoryRouter><EventLabel event={event} x={0} y={0} width={140} height={76} /></MemoryRouter>);
    expect(start).not.toContain("<a");
    expect(start).not.toContain("tabindex=");
    expect(finish).toContain('href="/timeline/4-finish"');
  });

  it("gives the UTC date its own non-wrapping line in each timeline label", () => {
    const html = renderToStaticMarkup(<MemoryRouter><EventLabel event={event} x={0} y={0} width={63} height={76} /></MemoryRouter>);
    expect(html).toMatch(/<span class="[^"]*whitespace-nowrap[^"]*">2026-03-01<\/span>/);
    expect(html).not.toContain("Reader");
  });

  it("shows the reading format without a missing author byline or reader identity", () => {
    const html = renderToStaticMarkup(<EventDetails event={{ ...event, author: null }} />);
    expect(html).toContain("Audiobook");
    expect(html).not.toMatch(/READER|REVIEW|by /);
  });

  it("shows a finished review and format, but not a review for a start event", () => {
    const review = "A thoughtful read.\nAnother line.";
    const finished = renderToStaticMarkup(<EventDetails event={{ ...event, review }} />);
    expect(finished).toContain("REVIEW");
    expect(finished).toContain(review);
    expect(finished).toContain("Audiobook");
    const started = renderToStaticMarkup(<EventDetails event={{ ...event, type: "START", review }} />);
    expect(started).not.toContain(review);
  });
});
