export interface ReadingEvent {
  id: string;
  reading_id: string;
  type: "START" | "FINISH";
  date: string;
  start_rank: number;
  title: string;
  author: string | null;
  rating: number | null;
  format: string | null;
}

export type ReadingEventDetail = ReadingEvent & { review?: string | null };

export interface TimelinePage {
  revision: string;
  bounds: { first_date: string | null; last_date: string | null };
  span: { from: string; through: string } | null;
  reading_events: ReadingEvent[];
  next_cursor: string | null;
}

export interface Reading {
  id: string;
  version: string;
  title: string;
  author: string | null;
  user_id: string;
  format: string | null;
  started_at: string;
  finished_at: string | null;
  rating?: number | null;
  review?: string | null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(path, { ...options, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string; code?: string } } | null;
    throw new ApiError(body?.error?.message ?? `Request failed (${response.status})`, response.status, body?.error?.code ?? "request_failed");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
