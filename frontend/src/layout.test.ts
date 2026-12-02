import { describe, expect, it } from "vitest";
import type { TimelineEvent } from "./api";
import { columnCount, LABEL_H, LABEL_W, layoutDay, layoutSpan } from "./layout";

const ev = (id: number, type: "START" | "FINISH", rank: number, date = "2026-01-02T00:00:00Z"): TimelineEvent => ({
  id, book_id: id, type, date, start_rank: rank, title: `t${id}`, author: "a", rating: null,
});

describe("columnCount", () => {
  it("picks the largest supported count that fits", () => {
    expect(columnCount(5000)).toBe(12);
    expect(columnCount(9 * LABEL_W)).toBe(8);
    expect(columnCount(7 * LABEL_W)).toBe(6);
    expect(columnCount(5 * LABEL_W)).toBe(4);
    expect(columnCount(100)).toBe(4);
  });
});

describe("layoutDay", () => {
  it("is one label tall when empty or single-type, two when both", () => {
    expect(layoutDay("d", [], 4).height).toBe(LABEL_H);
    expect(layoutDay("d", [ev(1, "START", 1)], 4).height).toBe(LABEL_H);
    expect(layoutDay("d", [ev(1, "START", 1), ev(2, "FINISH", 2)], 4).height).toBe(2 * LABEL_H);
  });

  it("places FINISH above START and uses rank modulo columns", () => {
    const row = layoutDay("d", [ev(1, "START", 5), ev(2, "FINISH", 5)], 4);
    const finish = row.placed.find((p) => p.event.id === 2)!;
    const start = row.placed.find((p) => p.event.id === 1)!;
    expect(finish.y).toBeLessThan(start.y);
    expect(start.x).toBe(LABEL_W / 2 + 1 * LABEL_W);
  });

  it("stacks colliding labels without overlap", () => {
    const row = layoutDay("d", [ev(1, "START", 2), ev(2, "START", 6), ev(3, "START", 10)], 4);
    expect(row.height).toBe(3 * LABEL_H);
    expect(new Set(row.placed.map((p) => `${p.x},${p.y}`)).size).toBe(3);
  });

  it("is deterministic regardless of input order", () => {
    const a = [ev(1, "START", 2), ev(2, "START", 6)];
    expect(layoutDay("d", a, 4)).toEqual(layoutDay("d", [...a].reverse(), 4));
  });
});

describe("layoutSpan", () => {
  it("emits a row for every day, newest first", () => {
    const rows = layoutSpan({ from: "2026-01-01", through: "2026-01-03" }, [ev(1, "START", 1)], 4);
    expect(rows.map((r) => r.date)).toEqual(["2026-01-03", "2026-01-02", "2026-01-01"]);
    expect(rows[1]!.placed).toHaveLength(1);
  });
});
