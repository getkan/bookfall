import { useEffect, useState } from "react";
import { Link, Outlet, Route, Routes, useLocation, useMatch, useNavigationType, useParams } from "react-router";
import { Admin } from "./admin.tsx";
import { content, eyebrow } from "./classNames.ts";
import { Home } from "./home.tsx";
import { Timeline, EventDetail } from "./pages.tsx";
import { SiteHeader } from "./siteHeader.tsx";

function ScrollOnNavigation() {
  const { key } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (navigationType !== "POP") window.scrollTo(0, 0);
  }, [key, navigationType]);

  return null;
}

function SiteLayout() {
  const isTimeline = useMatch({ path: "/timeline", caseSensitive: true, end: true }) !== null;
  return <div className="flex min-h-screen flex-col">
    <SiteHeader isTimeline={isTimeline} />
    <main id="main" className="flex-1"><Outlet /></main>
  </div>;
}

function DetailRoute() {
  const { id } = useParams();
  if (!id) throw new Error("Missing timeline event ID");
  return <EventDetail key={id} id={id} />;
}

function AdminRoute({ token, setToken }: { token: string | null; setToken: (token: string | null) => void }) {
  // Keep the admin mounted across its list and editor routes to retain messages.
  const match = useMatch({ path: "/admin/reading/:readingId", caseSensitive: true, end: true });
  return <Admin readingId={match?.params.readingId} token={token} setToken={setToken} />;
}

function NotFound() {
  return <section className={`${content} flex flex-col items-start gap-6 py-16`}><p className={eyebrow}>404 / NOT FOUND</p><h1 className="text-5xl font-bold tracking-tighter">Page not found.</h1><Link className="link" to="/">Return home</Link></section>;
}

export function App() {
  const [token, setToken] = useState<string | null>(null);

  return <>
    <ScrollOnNavigation />
    <Routes>
      <Route path="/" caseSensitive element={<Home />} />
      <Route element={<SiteLayout />}>
        <Route path="/timeline" caseSensitive element={<Timeline />} />
        <Route path="/timeline/:id" caseSensitive element={<DetailRoute />} />
        <Route path="/admin" caseSensitive element={<AdminRoute token={token} setToken={setToken} />}>
          <Route index element={null} />
          <Route path="reading/:readingId" caseSensitive element={null} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </>;
}
