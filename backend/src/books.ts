import type { Executor } from "./db/index.js";
import { ApiError } from "./errors.js";
import { toIso, type BooksTable } from "./db/schema.js";
import type { Selectable } from "kysely";

export const BOOK_FIELDS = ["user_id", "title", "author", "started_at", "finished_at", "rating", "review"] as const;
type BookField = (typeof BOOK_FIELDS)[number];

export interface BookAttributes {
  user_id: string | null;
  title: string | null;
  author: string | null;
  started_at: string | null;
  finished_at: string | null;
  rating: number | null;
  review: string | null;
}

export type BookRow = Selectable<BooksTable>;

/** Extracts permitted fields from a request body; throws 400 for malformed shapes. */
export function permittedBookParams(body: unknown): Partial<Record<BookField, string | number | null>> {
  const shape = () => new ApiError("invalid_parameters", "A book object with scalar attributes is required", 400);
  const book = (body as { book?: unknown } | null)?.book;
  if (typeof book !== "object" || book === null || Array.isArray(book) || Object.keys(book).length === 0) {
    throw shape();
  }
  const attributes: Partial<Record<BookField, string | number | null>> = {};
  for (const field of BOOK_FIELDS) {
    if (!(field in book)) continue;
    const value = (book as Record<string, unknown>)[field];
    const valid = value === null || typeof value === "string" || (field === "rating" && typeof value === "number");
    if (!valid) throw shape();
    attributes[field] = value as string | number | null;
  }
  return attributes;
}

function blank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

function parseTimestamp(value: string | number | null | undefined): Date | null | "invalid" {
  if (blank(value)) return null;
  const date = new Date(value as string);
  return Number.isNaN(date.getTime()) ? "invalid" : date;
}

function parseRating(value: string | number | null | undefined): number | null | "invalid" {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isInteger(value) ? value : "invalid";
  return /^\s*[+-]?\d+\s*$/.test(value) ? Number(value) : "invalid";
}

export interface ValidBook {
  user_id: string | null;
  title: string;
  author: string;
  started_at: string;
  finished_at: string | null;
  rating: number | null;
  review: string | null;
}

/** Merges attributes over the current record and validates the result. */
export function validateBook(current: BookAttributes, changes: Partial<Record<BookField, string | number | null>>): ValidBook {
  const merged = { ...current, ...changes } as Record<BookField, string | number | null>;
  const errors: string[] = [];

  const title = typeof merged.title === "string" && merged.title.trim() !== "" ? merged.title : null;
  const author = typeof merged.author === "string" && merged.author.trim() !== "" ? merged.author : null;
  if (!title) errors.push("Title can't be blank");
  if (!author) errors.push("Author can't be blank");

  const startedAt = parseTimestamp(merged.started_at);
  if (startedAt === null) errors.push("Started at can't be blank");
  if (startedAt === "invalid") errors.push("Started at is invalid");

  const finishedAt = parseTimestamp(merged.finished_at);
  if (finishedAt === "invalid") errors.push("Finished at is invalid");
  if (startedAt instanceof Date && finishedAt instanceof Date && finishedAt < startedAt) {
    errors.push("Finished at must be greater than or equal to started at");
  }

  const rating = parseRating(merged.rating);
  if (rating === "invalid" || (rating !== null && (rating < 1 || rating > 5))) {
    errors.push("Rating must be an integer between 1 and 5");
  }

  if (errors.length > 0) throw new ApiError("validation_failed", errors.join(", "), 422);

  return {
    user_id: merged.user_id === null ? null : String(merged.user_id),
    title: title!,
    author: author!,
    started_at: (startedAt as Date).toISOString(),
    finished_at: finishedAt instanceof Date ? finishedAt.toISOString() : null,
    rating: rating as number | null,
    review: merged.review === null ? null : String(merged.review),
  };
}

export function attributesOf(row: BookRow): BookAttributes {
  return {
    user_id: row.user_id,
    title: row.title,
    author: row.author,
    started_at: toIso(row.started_at),
    finished_at: row.finished_at ? toIso(row.finished_at) : null,
    rating: row.rating,
    review: row.review,
  };
}

/** Rating and review are only exposed for completed books. */
export function serializeBook(row: BookRow) {
  const finished = row.finished_at ? toIso(row.finished_at) : null;
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    author: row.author,
    started_at: toIso(row.started_at),
    finished_at: finished,
    ...(finished ? { rating: row.rating, review: row.review } : {}),
  };
}

export async function findBook(db: Executor, id: string): Promise<BookRow> {
  const book = /^\d+$/.test(id)
    ? await db.selectFrom("books").selectAll().where("id", "=", Number(id)).executeTakeFirst()
    : undefined;
  if (!book) throw new ApiError("not_found", "Book not found", 404);
  return book;
}
