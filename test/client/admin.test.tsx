import { describe, expect, it, vi } from "vitest";
import type { Reading } from "../../src/client/api.ts";
import { buildReadingAttributes, type ReadingForm } from "../../src/client/admin.tsx";

vi.mock("../../src/client/main.tsx", () => ({ link: vi.fn(), navigate: vi.fn(), replace: vi.fn() }));

const book: Reading = {
  id: "1", version: "v", title: "A book", author: "An author", user_id: "123", format: null,
  started_at: "2026-01-01T12:00:00.000Z", finished_at: null,
  rating: undefined, review: undefined,
};
const form: ReadingForm = {
  title: "A book", author: "An author", user_id: "123", format: "",
  started_at: "2026-01-01", finished_at: "", rating: "", review: "",
};

describe("admin book updates", () => {
  it("omits an untouched review when changing the rating of an unfinished book", () => {
    expect(buildReadingAttributes({ ...form, rating: "4" }, book)).toEqual({ rating: 4 });
  });

  it("omits an untouched rating when changing the review of an unfinished book", () => {
    const attributes = buildReadingAttributes({ ...form, review: "Still reading." }, book);
    expect(attributes).toHaveProperty("review", "Still reading.");
    expect(attributes).not.toHaveProperty("rating");
  });

  it("uses the start timestamp for a newly selected same-day finish", () => {
    const attributes = buildReadingAttributes({ ...form, finished_at: "2026-01-01" }, book);
    expect(attributes).toEqual({
      finished_at: "2026-01-01T12:00:00.000Z",
    });
  });

  it("preserves an existing same-day finish that is not before the start", () => {
    const finishedBook = { ...book, finished_at: "2026-01-01T18:00:00.000Z" };
    const attributes = buildReadingAttributes({ ...form, finished_at: "2026-01-01" }, finishedBook);
    expect(attributes).toEqual({});
  });
});
