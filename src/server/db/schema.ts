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

export interface ReadingTable {
  id: Generated<string>;
  user_id: string;
  title: string;
  author: string | null;
  started_at: Timestamp;
  finished_at: NullableTimestamp;
  rating: number | null;
  review: string | null;
  format: string | null;
}

export interface CacheEntriesTable {
  key: string;
  value: string;
  expires_at: ColumnType<number | string, number, number>;
}

export interface Schema {
  bookfall_users: UsersTable;
  reading: ReadingTable;
  bookfall_cache_entries: CacheEntriesTable;
}

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function toIso(value: Date | string): string {
  return toDate(value).toISOString();
}
