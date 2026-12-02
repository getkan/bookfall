import { Link, Outlet, Route, Routes } from "react-router";
import AdminBooks from "./pages/admin/AdminBooks";
import BookForm from "./pages/admin/BookForm";
import AdminGate from "./pages/admin/AdminGate";
import EventDetail from "./pages/EventDetail";
import Landing from "./pages/Landing";
import Timeline from "./pages/Timeline";

function Shell() {
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-6 p-4">
      <header className="flex items-center justify-between">
        <Link to="/" className="text-xl font-bold">
          bookfall
        </Link>
        <Link to="/timeline" className="link">
          Timeline
        </Link>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}

function NotFound() {
  return (
    <div className="panel">
      <h1 className="panel-title">Not found</h1>
      <Link to="/" className="link">
        Back home
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Landing />} />
        <Route path="timeline" element={<Timeline />} />
        <Route path="timeline/:id" element={<EventDetail />} />
        <Route path="admin" element={<AdminGate />}>
          <Route index element={<AdminBooks />} />
          <Route path="book/add" element={<BookForm />} />
          <Route path="book/:id" element={<BookForm />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
