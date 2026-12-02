import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { createBook, getBook, updateBook, type BookInput } from "../../api";
import { useAuth } from "../../auth";

const toLocal = (iso: string | null) => (iso ? iso.slice(0, 16) : "");
const toIso = (local: string) => (local ? new Date(`${local}:00Z`).toISOString() : null);

export default function BookForm() {
  const { id } = useParams();
  const { token, guard } = useAuth();
  const navigate = useNavigate();
  const [book, setBook] = useState<Partial<BookInput> | null>(id ? null : {});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id || !token) return;
    let live = true;
    getBook(token, id)
      .then((b) => live && setBook(b))
      .catch((e) => {
        try {
          guard(e);
        } catch {
          if (live) setError(e instanceof Error ? e.message : "Failed to load book");
        }
      });
    return () => {
      live = false;
    };
  }, [id, token, guard]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const f = new FormData(e.currentTarget);
    const text = (name: string) => String(f.get(name) ?? "").trim() || null;
    const rating = text("rating");
    const input = {
      user_id: text("user_id"),
      title: String(f.get("title")),
      author: String(f.get("author")),
      started_at: toIso(String(f.get("started_at"))) ?? "",
      finished_at: toIso(String(f.get("finished_at") ?? "")),
      rating: rating === null ? null : Number(rating),
      review: text("review"),
    } satisfies BookInput;
    setBusy(true);
    setError(null);
    try {
      if (id) await updateBook(token, Number(id), input);
      else await createBook(token, input);
      navigate("/admin");
    } catch (err) {
      try {
        guard(err);
      } catch {
        setError(err instanceof Error ? err.message : "Save failed");
        setBusy(false);
      }
    }
  }

  if (!book) {
    return error ? <p role="alert" className="alert alert-danger">{error}</p> : <p aria-busy="true">Loading…</p>;
  }

  return (
    <form onSubmit={submit} className="panel mx-auto mt-8 max-w-xl" aria-label={id ? "Edit book" : "Add book"}>
      <h1 className="panel-title">{id ? "Edit book" : "Add book"}</h1>
      {error && <p role="alert" className="alert alert-danger">{error}</p>}
      <div className="field">
        <label htmlFor="title" className="label">Title</label>
        <input id="title" name="title" className="input" defaultValue={book.title ?? ""} required />
      </div>
      <div className="field">
        <label htmlFor="author" className="label">Author</label>
        <input id="author" name="author" className="input" defaultValue={book.author ?? ""} required />
      </div>
      <div className="field">
        <label htmlFor="started_at" className="label">Started (UTC)</label>
        <input id="started_at" name="started_at" type="datetime-local" className="input" defaultValue={toLocal(book.started_at ?? null)} required />
      </div>
      <div className="field">
        <label htmlFor="finished_at" className="label">Finished (UTC)</label>
        <input id="finished_at" name="finished_at" type="datetime-local" className="input" defaultValue={toLocal(book.finished_at ?? null)} />
        <p className="hint">Leave empty while still reading.</p>
      </div>
      <div className="field">
        <label htmlFor="rating" className="label">Rating</label>
        <input id="rating" name="rating" type="number" step="1" className="input" defaultValue={book.rating ?? ""} />
      </div>
      <div className="field">
        <label htmlFor="review" className="label">Review</label>
        <textarea id="review" name="review" rows={4} className="input" defaultValue={book.review ?? ""} />
        <p className="hint">Reviews are never shown publicly.</p>
      </div>
      <div className="field">
        <label htmlFor="user_id" className="label">User ID</label>
        <input id="user_id" name="user_id" className="input" defaultValue={book.user_id ?? ""} />
      </div>
      <div className="flex gap-2">
        <button className="btn" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        <Link to="/admin" className="btn">Cancel</Link>
      </div>
    </form>
  );
}
