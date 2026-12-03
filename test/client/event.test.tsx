import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { EventDetails, EventLabel, ReadingLines } from "../../src/client/event.tsx";
import { readingConnections } from "../../src/client/timeline.ts";
import type { BookEvent } from "../../src/client/api.ts";

const event: BookEvent = {
  id: 8, book_id: 4, type: "FINISH", date: "2026-03-01T00:00:00Z",
  start_rank: 1, user_id: "Reader", title: "A book", author: "An author",
  rating: 4, review: "A thoughtful review.",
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

  it("links only finished events", () => {
    const start = renderToStaticMarkup(<EventLabel event={{ ...event, type: "START" }} x={0} y={0} width={140} height={76} onClick={() => {}} />);
    const finish = renderToStaticMarkup(<EventLabel event={event} x={0} y={0} width={140} height={76} onClick={() => {}} />);
    expect(start).not.toContain("<a");
    expect(start).not.toContain("tabindex=");
    expect(finish).toContain('href="/timeline/8"');
  });

  it("gives the UTC date its own non-wrapping line in each timeline label", () => {
    const html = renderToStaticMarkup(<EventLabel event={event} x={0} y={0} width={63} height={76} onClick={() => {}} />);
    expect(html).toMatch(/<span class="[^"]*whitespace-nowrap[^"]*">2026-03-01<\/span>/);
    expect(html).toMatch(/<span class="[^"]*truncate[^"]*">Reader<\/span>/);
  });

  it("shows a finished book's review but not a start or absent review", () => {
    expect(renderToStaticMarkup(<EventDetails event={event} />)).toContain("A thoughtful review.");
    expect(renderToStaticMarkup(<EventDetails event={{ ...event, type: "START" }} />)).not.toContain("A thoughtful review.");
    expect(renderToStaticMarkup(<EventDetails event={{ ...event, review: null }} />)).not.toContain("Review");
  });
});
