const BASE = (import.meta.env.VITE_API_URL ?? "http://localhost:3001").replace(/\/$/, "");

export interface TimelineEvent {
  id: number;
  book_id: number;
  type: "START" | "FINISH";
  date: string;
  start_rank: number;
  title: string;
  author: string;
  rating: number | null;
}

export interface TimelinePage {
  revision: string;
  bounds: { first_date: string | null; last_date: string | null };
  span: { from: string; through: string } | null;
  events: TimelineEvent[];
  next_cursor: string | null;
}

export interface Book {
  id: number;
  user_id: string | null;
  title: string;
  author: string;
  started_at: string;
  finished_at: string | null;
  rating: number | null;
  review: string | null;
}

export type BookInput = Omit<Book, "id">;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (rest.body) headers.set("Content-Type", "application/json");
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { ...rest, headers });
  } catch {
    throw new ApiError(0, "network", "Could not reach the server");
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(res.status, body?.error?.code ?? "error", body?.error?.message ?? `Request failed (${res.status})`);
  }
  return body as T;
}

export const login = (username: string, password: string) =>
  request<{ token: string }>("/login", { method: "POST", body: JSON.stringify({ username, password }) }).then((r) => r.token);

export const fetchTimeline = (params: { cursor: string } | { before: string }) =>
  request<TimelinePage>(`/book-events?${new URLSearchParams(params)}`);

export const fetchEvent = (id: string) => request<{ book_event: TimelineEvent }>(`/book-event/${encodeURIComponent(id)}`).then((r) => r.book_event);

export const listBooks = (token: string) => request<{ books: Book[] }>("/books", { token }).then((r) => r.books);
export const getBook = (token: string, id: string) => request<{ book: Book }>(`/books/${encodeURIComponent(id)}`, { token }).then((r) => r.book);
export const createBook = (token: string, book: BookInput) =>
  request<{ book: Book }>("/books", { method: "POST", token, body: JSON.stringify({ book }) }).then((r) => r.book);
export const updateBook = (token: string, id: number, book: BookInput) =>
  request<{ book: Book }>(`/books/${id}`, { method: "PATCH", token, body: JSON.stringify({ book }) }).then((r) => r.book);
export const deleteBook = (token: string, id: number) => request<void>(`/books/${id}`, { method: "DELETE", token });
