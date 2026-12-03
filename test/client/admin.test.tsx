import { describe, expect, it, vi } from "vitest";
import type { Book } from "../../src/client/api.ts";
import { buildBookAttributes, type BookForm } from "../../src/client/admin.tsx";

vi.mock("../../src/client/main.tsx", () => ({ link: vi.fn(), navigate: vi.fn(), replace: vi.fn() }));

const book: Book = {
  id: 1, title: "A book", author: "An author", user_id: "Reader",
  started_at: "2026-01-01T12:00:00.000Z", finished_at: null,
  rating: undefined, review: undefined,
};
const form: BookForm = {
  title: "A book", author: "An author", user_id: "Reader",
  started_at: "2026-01-01", finished_at: "", rating: "", review: "",
};

describe("admin book updates", () => {
  it("omits an untouched review when changing the rating of an unfinished book", () => {
    expect(buildBookAttributes({ ...form, rating: "4" }, book, "1", { rating: true })).toMatchObject({
      rating: 4,
      finished_at: null,
    });
    expect(buildBookAttributes({ ...form, rating: "4" }, book, "1", { rating: true })).not.toHaveProperty("review");
  });

  it("omits an untouched rating when changing the review of an unfinished book", () => {
    const attributes = buildBookAttributes({ ...form, review: "Still reading." }, book, "1", { review: true });
    expect(attributes).toHaveProperty("review", "Still reading.");
    expect(attributes).not.toHaveProperty("rating");
  });

  it("uses the start timestamp for a newly selected same-day finish", () => {
    const attributes = buildBookAttributes({ ...form, finished_at: "2026-01-01" }, book, "1", {});
    expect(attributes).toMatchObject({
      started_at: "2026-01-01T12:00:00.000Z",
      finished_at: "2026-01-01T12:00:00.000Z",
    });
  });

  it("preserves an existing same-day finish that is not before the start", () => {
    const finishedBook = { ...book, finished_at: "2026-01-01T18:00:00.000Z" };
    const attributes = buildBookAttributes({ ...form, finished_at: "2026-01-01" }, finishedBook, "1", {});
    expect(attributes.finished_at).toBe("2026-01-01T18:00:00.000Z");
  });
});
