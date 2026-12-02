import type { ColumnType, Generated } from "kysely";

// SQLite returns ISO-8601 text; PostgreSQL returns Date. Writes are always ISO strings.
export type Timestamp = ColumnType<Date | string, string, string>;
export type NullableTimestamp = ColumnType<Date | string | null, string | null | undefined, string | null>;

export interface UsersTable {
  id: Generated<number>;
  username: string;
  password_digest: string;
  is_admin: Generated<boolean | number>;
}

export interface BooksTable {
  id: Generated<number>;
  user_id: string | null;
  title: string;
  author: string;
  started_at: Timestamp;
  finished_at: NullableTimestamp;
  rating: number | null;
  review: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface BookEventsTable {
  id: Generated<number>;
  book_id: number;
  type: "START" | "FINISH";
  date: Timestamp;
  start_rank: number;
}

export interface TaskCheckpointsTable {
  id: Generated<number>;
  name: string;
  processed_through: NullableTimestamp;
  last_started_at: NullableTimestamp;
  last_finished_at: NullableTimestamp;
  last_succeeded_at: NullableTimestamp;
  status: "idle" | "running" | "succeeded" | "failed";
  books_processed: number;
  last_error: string | null;
  metadata: string;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface CacheEntriesTable {
  key: string;
  value: string;
  expires_at: ColumnType<number | string, number, number>;
}

export interface Schema {
  users: UsersTable;
  books: BooksTable;
  book_events: BookEventsTable;
  task_checkpoints: TaskCheckpointsTable;
  cache_entries: CacheEntriesTable;
}

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function toIso(value: Date | string): string {
  return toDate(value).toISOString();
}
