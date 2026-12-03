import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, request, type Book } from "./api.ts";
import { content, eyebrow } from "./classNames.ts";
import { link, navigate, replace } from "./main.tsx";

const formPanel = "panel max-w-175 gap-5";

type Props = { bookId?: string; token: string | null; setToken: (token: string | null) => void };
export type BookForm = {
  title: string; author: string; user_id: string; started_at: string; finished_at: string;
  rating: string; review: string;
};
type PrivateFieldsEdited = Partial<Record<"rating" | "review", true>>;
const emptyForm: BookForm = { title: "", author: "", user_id: "", started_at: "", finished_at: "", rating: "", review: "" };

function dateValue(day: string, original?: string | null, minimum?: string | null): string | null {
  if (!day) return null;
  if (original?.slice(0, 10) === day && (!minimum || Date.parse(original) >= Date.parse(minimum))) return original;
  if (minimum?.slice(0, 10) === day) return minimum;
  return `${day}T00:00:00.000Z`;
}

export function buildBookAttributes(
  form: BookForm,
  book: Book | null,
  id: string,
  privateFieldsEdited: PrivateFieldsEdited,
) {
  const startedAt = dateValue(form.started_at, book?.started_at);
  const finishedAt = dateValue(form.finished_at, book?.finished_at, startedAt);
  return {
    title: form.title,
    author: form.author,
    user_id: form.user_id || null,
    started_at: startedAt,
    finished_at: finishedAt,
    ...(id === "add" ? {
      rating: form.rating ? Number(form.rating) : null,
      review: form.review || null,
    } : {
      ...(privateFieldsEdited.rating ? { rating: form.rating ? Number(form.rating) : null } : {}),
      ...(privateFieldsEdited.review ? { review: form.review || null } : {}),
    }),
  };
}

export function Admin({ bookId, token, setToken }: Props) {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token && bookId) replace("/admin");
  }, [token, bookId]);

  const failed = useCallback((reason: unknown) => {
    if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) {
      setToken(null);
      setMessage("Your session is no longer valid. Please sign in again.");
      replace("/admin");
    } else {
      setMessage(reason instanceof Error ? reason.message : "The request failed.");
    }
  }, [setToken]);
  const clearError = useCallback(() => setMessage(null), []);

  return (
    <section className={`${content} pt-16 pb-24`}>
      <p className={eyebrow}>BOOKFALL / ADMIN</p>
      <div className="mt-5 mb-9 flex items-center justify-between gap-5"><h1 className="text-[clamp(36px,5vw,60px)] leading-tight font-bold tracking-tighter">{token ? bookId ? bookId === "add" ? "Add a book." : "Edit book." : "Manage books." : "Sign in."}</h1>
        {token && <button className="link" onClick={() => { setToken(null); setMessage(null); navigate("/admin"); }}>Sign out</button>}</div>
      {message && <p className="alert alert-danger mb-6" role="alert">{message}</p>}
      {!token ? <Login onLogin={(value) => { setMessage(null); setToken(value); }}
        onError={(reason) => setMessage(reason instanceof Error ? reason.message : "Sign-in failed.")} /> :
        bookId ? <BookEditor key={bookId} id={bookId} token={token} onError={failed} clearError={clearError} /> :
          <BookList token={token} onError={failed} clearError={clearError} />}
    </section>
  );
}

function Login({ onLogin, onError }: { onLogin: (token: string) => void; onError: (reason: unknown) => void }) {
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const result = await request<{ token: string }>("/login", {
        method: "POST", body: JSON.stringify({ username: data.get("username"), password: data.get("password") }),
      });
      onLogin(result.token);
    } catch (reason) {
      onError(reason);
    } finally {
      setBusy(false);
    }
  }
  return <form className={formPanel} onSubmit={(event) => void submit(event)}>
    <p className="hint">Admin access is required to manage the reading record.</p>
    <label className="field"><span className="label">Username</span><input className="input" name="username" autoComplete="username" required /></label>
    <label className="field"><span className="label">Password</span><input className="input" name="password" type="password" autoComplete="current-password" required /></label>
    <button className="btn" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
  </form>;
}

function BookList({ token, onError, clearError }: { token: string; onError: (reason: unknown) => void; clearError: () => void }) {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<{ books: Book[] }>("/books", { signal: controller.signal }, token)
      .then((data) => setBooks(data.books))
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) { setFailedToLoad(true); onError(reason); }
      });
    return () => controller.abort();
  }, [token, onError, attempt]);

  async function remove(book: Book) {
    if (!window.confirm(`Delete "${book.title}"? This cannot be undone.`)) return;
    clearError();
    setDeleting(book.id);
    try {
      await request<void>(`/books/${book.id}`, { method: "DELETE" }, token);
      setBooks((current) => current?.filter((item) => item.id !== book.id) ?? null);
    } catch (reason) {
      onError(reason);
    } finally {
      setDeleting(null);
    }
  }

  return <>
    <div className="text-highlight-light mb-6 flex flex-col items-start justify-between gap-5 min-[501px]:flex-row min-[501px]:items-center"><p>Manage the books in the club&apos;s reading record.</p>
      <a className="btn whitespace-nowrap" href="/admin/book/add" onClick={link}>Add a book +</a></div>
    {failedToLoad ? <button className="btn" onClick={() => { clearError(); setFailedToLoad(false); setAttempt((value) => value + 1); }}>Retry loading books</button> :
      !books ? <p>Loading books...</p> : books.length === 0 ? <p>No books yet.</p> :
        <ul className="grid gap-2.5">{books.map((book) => <li className="panel items-start justify-between gap-5 p-5 min-[501px]:flex-row min-[501px]:items-center sm:p-5" key={book.id}>
          <div><strong className="wrap-anywhere">{book.title}</strong><p className="hint mt-1.5">by {book.author}</p></div>
          <div className="flex shrink-0 items-center gap-5 text-sm"><a className="link" href={`/admin/book/${book.id}`} onClick={link}>Edit</a>
            <button className="link" disabled={deleting !== null} onClick={() => void remove(book)}>{deleting === book.id ? "Deleting..." : "Delete"}</button></div>
        </li>)}</ul>}
  </>;
}

function BookEditor({ id, token, onError, clearError }: { id: string; token: string; onError: (reason: unknown) => void; clearError: () => void }) {
  const [form, setForm] = useState<BookForm>(emptyForm);
  const [book, setBook] = useState<Book | null>(null);
  const [loaded, setLoaded] = useState(id === "add");
  const [busy, setBusy] = useState(false);
  const [privateFieldsEdited, setPrivateFieldsEdited] = useState<PrivateFieldsEdited>({});
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (id === "add") return;
    const controller = new AbortController();
    request<{ book: Book }>(`/books/${encodeURIComponent(id)}`, { signal: controller.signal }, token)
      .then(({ book: value }) => {
        setBook(value);
        setForm({
          title: value.title, author: value.author, user_id: value.user_id ?? "",
          started_at: value.started_at.slice(0, 10), finished_at: value.finished_at?.slice(0, 10) ?? "",
          rating: value.rating?.toString() ?? "", review: value.review ?? "",
        });
        setLoaded(true);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) { setFailedToLoad(true); onError(reason); }
      });
    return () => controller.abort();
  }, [id, token, onError, attempt]);

  function change(field: keyof BookForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    if (field === "rating" || field === "review") setPrivateFieldsEdited((current) => ({ ...current, [field]: true }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    setBusy(true);
    const attributes = buildBookAttributes(form, book, id, privateFieldsEdited);
    try {
      await request(id === "add" ? "/books" : `/books/${encodeURIComponent(id)}`, {
        method: id === "add" ? "POST" : "PATCH", body: JSON.stringify({ book: attributes }),
      }, token);
      navigate("/admin");
    } catch (reason) {
      onError(reason);
    } finally {
      setBusy(false);
    }
  }

  if (failedToLoad) return <button className="btn" onClick={() => { clearError(); setFailedToLoad(false); setAttempt((value) => value + 1); }}>Retry loading book</button>;
  if (!loaded) return <p>Loading book...</p>;
  return <>
    <a className="link mb-6 inline-block text-sm" href="/admin" onClick={link}>← Back to books</a>
    <form className={formPanel} onSubmit={(event) => void submit(event)}>
      <label className="field"><span className="label">Title</span><input className="input" value={form.title} onChange={(event) => change("title", event.target.value)} required /></label>
      <label className="field"><span className="label">Author</span><input className="input" value={form.author} onChange={(event) => change("author", event.target.value)} required /></label>
      <label className="field"><span className="label">Reader</span><input className="input" value={form.user_id} onChange={(event) => change("user_id", event.target.value)} /></label>
      <div className="grid gap-4 min-[501px]:grid-cols-2">
        <label className="field"><span className="label">Started</span><input className="input" type="date" value={form.started_at} onChange={(event) => change("started_at", event.target.value)} required /></label>
        <label className="field"><span className="label">Finished</span><input className="input" type="date" value={form.finished_at} onChange={(event) => change("finished_at", event.target.value)} min={form.started_at || undefined} /></label>
      </div>
      <label className="field"><span className="label">Rating (1–5)</span><input className="input" type="number" min="1" max="5" step="1" value={form.rating} onChange={(event) => change("rating", event.target.value)} /></label>
      <label className="field"><span className="label">Review</span><textarea className="input" rows={5} value={form.review} onChange={(event) => change("review", event.target.value)} /></label>
      <p className="hint">Only admins can edit ratings and reviews. The public API currently includes reviews of finished books. New events appear after the backend sync runs.</p>
      <button className="btn" disabled={busy}>{busy ? "Saving..." : "Save book"}</button>
    </form>
  </>;
}
