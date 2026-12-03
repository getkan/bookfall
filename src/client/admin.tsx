import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError, request, type Reading } from "./api.ts";
import { content, eyebrow } from "./classNames.ts";

const formPanel = "panel max-w-175 gap-5";

type Props = { readingId?: string; token: string | null; setToken: (token: string | null) => void };
export type ReadingForm = {
  title: string; author: string; user_id: string; started_at: string; finished_at: string;
  rating: string; review: string; format: string;
};
const emptyForm: ReadingForm = { title: "", author: "", user_id: "", started_at: "", finished_at: "", rating: "", review: "", format: "" };

function dateValue(day: string, original?: string | null, minimum?: string | null): string | null {
  if (!day) return null;
  if (original?.slice(0, 10) === day && (!minimum || Date.parse(original) >= Date.parse(minimum))) return original;
  if (minimum?.slice(0, 10) === day) return minimum;
  return `${day}T00:00:00.000Z`;
}

export function buildReadingAttributes(
  form: ReadingForm,
  book: Reading | null,
) {
  const startedAt = dateValue(form.started_at, book?.started_at);
  const finishedAt = dateValue(form.finished_at, book?.finished_at, startedAt);
  const values = {
    title: form.title,
    author: form.author || null,
    started_at: startedAt,
    finished_at: finishedAt,
    rating: form.rating ? Number(form.rating) : null,
    review: form.review || null,
    format: form.format || null,
  };
  if (!book) return { ...values, user_id: form.user_id };
  return Object.fromEntries((Object.keys(values) as (keyof typeof values)[])
    .filter(key => values[key] !== (book[key] ?? null)).map(key => [key, values[key]]));
}

export function Admin({ readingId, token, setToken }: Props) {
  const [message, setMessage] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!token && readingId) void navigate("/admin", { replace: true });
  }, [token, readingId, navigate]);

  const failed = useCallback((reason: unknown) => {
    if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) {
      setToken(null);
      setMessage("Your session is no longer valid. Please sign in again.");
      void navigate("/admin", { replace: true });
    } else {
      setMessage(reason instanceof Error ? reason.message : "The request failed.");
    }
  }, [navigate, setToken]);
  const clearError = useCallback(() => setMessage(null), []);

  return (
    <section className={`${content} pt-16 pb-24`}>
      <p className={eyebrow}>MISS MICROS BOOKFALL / ADMIN</p>
      <div className="mt-5 mb-9 flex items-center justify-between gap-5"><h1 className="text-[clamp(36px,5vw,60px)] leading-tight font-bold tracking-tighter">{token ? readingId ? readingId === "add" ? "Add a book." : "Edit book." : "Manage books." : "Sign in."}</h1>
        {token && <button className="link" onClick={() => { setToken(null); setMessage(null); void navigate("/admin"); }}>Sign out</button>}</div>
      {message && <p className="alert alert-danger mb-6" role="alert">{message}</p>}
      {!token ? <Login onLogin={(value) => { setMessage(null); setToken(value); }}
        onError={(reason) => setMessage(reason instanceof Error ? reason.message : "Sign-in failed.")} /> :
        readingId ? <ReadingEditor key={readingId} id={readingId} token={token} onError={failed} clearError={clearError} /> :
          <ReadingList token={token} onError={failed} clearError={clearError} />}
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

function ReadingList({ token, onError, clearError }: { token: string; onError: (reason: unknown) => void; clearError: () => void }) {
  const [books, setReadings] = useState<Reading[] | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<{ readings: Reading[] }>("/readings", { signal: controller.signal }, token)
      .then((data) => setReadings(data.readings))
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) { setFailedToLoad(true); onError(reason); }
      });
    return () => controller.abort();
  }, [token, onError, attempt]);

  async function remove(book: Reading) {
    if (!window.confirm(`Delete "${book.title}" from the bot's reading records? This cannot be undone.`)) return;
    clearError();
    setDeleting(book.id);
    try {
      await request<void>(`/readings/${book.id}`, { method: "DELETE", headers: { "If-Match": `"${book.version}"` } }, token);
      setReadings((current) => current?.filter((item) => item.id !== book.id) ?? null);
    } catch (reason) {
      onError(reason);
    } finally {
      setDeleting(null);
    }
  }

  return <>
    <div className="text-highlight-light mb-6 flex flex-col items-start justify-between gap-5 min-[501px]:flex-row min-[501px]:items-center"><p>Manage the books in the club&apos;s reading record.</p>
      <Link className="btn whitespace-nowrap" to="/admin/reading/add">Add a book +</Link></div>
    {failedToLoad ? <button className="btn" onClick={() => { clearError(); setFailedToLoad(false); setAttempt((value) => value + 1); }}>Retry loading books</button> :
      !books ? <p>Loading books...</p> : books.length === 0 ? <p>No books yet.</p> :
        <ul className="grid gap-2.5">{books.map((book) => <li className="panel items-start justify-between gap-5 p-5 min-[501px]:flex-row min-[501px]:items-center sm:p-5" key={book.id}>
          <div><strong className="wrap-anywhere">{book.title}</strong>{book.author && <p className="hint mt-1.5">by {book.author}</p>}
            <p className="hint">Discord owner: {book.user_id}</p></div>
          <div className="flex shrink-0 items-center gap-5 text-sm"><Link className="link" to={`/admin/reading/${book.id}`}>Edit</Link>
            <button className="link" disabled={deleting !== null} onClick={() => void remove(book)}>{deleting === book.id ? "Deleting..." : "Delete"}</button></div>
        </li>)}</ul>}
  </>;
}

function ReadingEditor({ id, token, onError, clearError }: { id: string; token: string; onError: (reason: unknown) => void; clearError: () => void }) {
  const navigate = useNavigate();
  const [form, setForm] = useState<ReadingForm>(emptyForm);
  const [book, setReading] = useState<Reading | null>(null);
  const [loaded, setLoaded] = useState(id === "add");
  const [busy, setBusy] = useState(false);
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (id === "add") return;
    const controller = new AbortController();
    request<{ reading: Reading }>(`/readings/${encodeURIComponent(id)}`, { signal: controller.signal }, token)
      .then(({ reading: value }) => {
        setReading(value);
        setForm({
          title: value.title, author: value.author ?? "", user_id: value.user_id, format: value.format ?? "",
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

  function change(field: keyof ReadingForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    setBusy(true);
    const attributes = buildReadingAttributes(form, book);
    try {
      if (book && !Object.keys(attributes).length) { navigate("/admin"); return; }
      await request(id === "add" ? "/readings" : `/readings/${encodeURIComponent(id)}`, {
        method: id === "add" ? "POST" : "PATCH", body: JSON.stringify({ reading: attributes }),
        headers: book ? { "If-Match": `"${book.version}"` } : undefined,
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
    <Link className="link mb-6 inline-block text-sm" to="/admin">← Back to books</Link>
    <form className={formPanel} onSubmit={(event) => void submit(event)}>
      <label className="field"><span className="label">Title</span><input className="input" value={form.title} onChange={(event) => change("title", event.target.value)} required /></label>
      <label className="field"><span className="label">Author (optional)</span><input className="input" value={form.author} onChange={(event) => change("author", event.target.value)} /></label>
      <label className="field"><span className="label">Discord user ID (admin only)</span><input className="input" value={form.user_id} onChange={(event) => change("user_id", event.target.value)} required readOnly={id !== "add"} pattern="[0-9]{1,25}" /></label>
      <label className="field"><span className="label">Reading format (optional)</span><input className="input" value={form.format} onChange={(event) => change("format", event.target.value)} maxLength={50} /></label>
      <div className="grid gap-4 min-[501px]:grid-cols-2">
        <label className="field"><span className="label">Started</span><input className="input" type="date" value={form.started_at} onChange={(event) => change("started_at", event.target.value)} required /></label>
        <label className="field"><span className="label">Finished</span><input className="input" type="date" value={form.finished_at} onChange={(event) => change("finished_at", event.target.value)} min={form.started_at || undefined} /></label>
      </div>
      <label className="field"><span className="label">Rating (1–5)</span><input className="input" type="number" min="1" max="5" step="1" value={form.rating} onChange={(event) => change("rating", event.target.value)} /></label>
      <label className="field"><span className="label">Review</span><textarea className="input" rows={5} value={form.review} onChange={(event) => change("review", event.target.value)} /></label>
      <p className="hint">Changes are saved to the bot's reading record. Finished-book reviews are public; Discord IDs are not.</p>
      <button className="btn" disabled={busy}>{busy ? "Saving..." : "Save book"}</button>
    </form>
  </>;
}
