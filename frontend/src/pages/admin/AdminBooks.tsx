import { useEffect, useState } from "react";
import { Link } from "react-router";
import { deleteBook, listBooks, type Book } from "../../api";
import { useAuth } from "../../auth";

export default function AdminBooks() {
  const { token, signOut, guard } = useAuth();
  const [books, setBooks] = useState<Book[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    listBooks(token)
      .then((b) => live && setBooks(b))
      .catch((e) => {
        try {
          guard(e);
        } catch {
          if (live) setError(e instanceof Error ? e.message : "Failed to load books");
        }
      });
    return () => {
      live = false;
    };
  }, [token, guard]);

  async function remove(id: number) {
    if (!token) return;
    try {
      await deleteBook(token, id);
      setBooks((prev) => prev?.filter((b) => b.id !== id) ?? null);
      setConfirming(null);
    } catch (e) {
      try {
        guard(e);
      } catch {
        setError(e instanceof Error ? e.message : "Delete failed");
      }
    }
  }

  return (
    <section className="panel mt-8">
      <h1 className="panel-title">Books</h1>
      <div className="flex justify-between">
        <Link to="/admin/book/add" className="btn">Add book</Link>
        <button className="btn" onClick={signOut}>Sign out</button>
      </div>
      {error && <p role="alert" className="alert alert-danger">{error}</p>}
      {!books && !error && <p aria-busy="true">Loading…</p>}
      {books?.length === 0 && <p className="row-meta">No books yet.</p>}
      <ul>
        {books?.map((book) => (
          <li key={book.id} className="row items-center justify-between">
            <span>
              <strong>{book.title}</strong> <span className="row-meta">{book.author}</span>
            </span>
            <span className="flex gap-2">
              <Link to={`/admin/book/${book.id}`} className="btn">Edit</Link>
              {confirming === book.id ? (
                <>
                  <button className="btn btn-danger" onClick={() => void remove(book.id)}>Confirm delete</button>
                  <button className="btn" onClick={() => setConfirming(null)}>Cancel</button>
                </>
              ) : (
                <button className="btn btn-danger" onClick={() => setConfirming(book.id)}>Delete</button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
