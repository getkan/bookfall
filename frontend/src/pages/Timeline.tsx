import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { ApiError, fetchTimeline, type TimelineEvent, type TimelinePage } from "../api";
import { columnCount, LABEL_H, LABEL_W, layoutSpan } from "../layout";

interface Loaded {
  revision: string;
  spans: { span: { from: string; through: string }; events: TimelineEvent[] }[];
  next: string | null;
  empty: boolean;
}

function useColumns(ref: React.RefObject<HTMLElement | null>) {
  const [columns, setColumns] = useState(() => columnCount(window.innerWidth));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => entry && setColumns(columnCount(entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return columns;
}

const dayLabel = (date: string) => date.slice(5);

export default function Timeline() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const columns = useColumns(containerRef);

  const load = useCallback(async (restart: boolean, cursor: string | null) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      let page: TimelinePage;
      try {
        page = await fetchTimeline(restart || !cursor ? { before: new Date().toISOString() } : { cursor });
      } catch (e) {
        if (!restart && e instanceof ApiError && e.code === "revision_expired") {
          setData(null);
          page = await fetchTimeline({ before: new Date().toISOString() });
          restart = true;
        } else throw e;
      }
      const added = page.span ? [{ span: page.span, events: page.events }] : [];
      setData((prev) =>
        restart || !prev
          ? { revision: page.revision, spans: added, next: page.next_cursor, empty: page.bounds.first_date === null }
          : { ...prev, spans: [...prev.spans, ...added], next: page.next_cursor },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(true, null);
  }, [load]);

  const next = data?.next ?? null;
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !next || error) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && void load(false, next), { rootMargin: "600px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [next, error, load, data]);

  const rows = useMemo(() => (data ? data.spans.flatMap(({ span, events }) => layoutSpan(span, events, columns)) : []), [data, columns]);
  const width = (columns + 1) * LABEL_W;

  return (
    <section aria-label="Reading timeline" ref={containerRef}>
      <h1 className="sr-only">Timeline</h1>
      {data?.empty && <p className="panel">No reading records yet.</p>}
      <ol className="mx-auto" style={{ width }}>
        {rows.map((row) => (
          <li key={row.date} className="relative border-b border-highlight-dark" style={{ height: row.height }} aria-label={row.date}>
            <time dateTime={row.date} className="row-meta absolute top-0 left-0 w-11 text-[10px]" title={row.date}>
              {dayLabel(row.date)}
            </time>
            {row.placed.map(({ event, x, y }) => (
              <Link
                key={event.id}
                to={`/timeline/${event.id}`}
                title={`${event.type === "START" ? "Started" : "Finished"}: ${event.title} — ${event.author}`}
                className={`absolute flex flex-col justify-center overflow-hidden rounded-lg border-2 px-1 text-[11px] leading-tight hover:bg-highlight-dark ${
                  event.type === "FINISH" ? "border-offwhite bg-highlight-dark" : "border-highlight-light bg-background"
                }`}
                style={{ left: x, top: y + 2, width: LABEL_W - 4, height: LABEL_H - 4 }}
              >
                <span className="row-meta">{event.type === "START" ? "▶ start" : "■ finish"}</span>
                <span className="truncate font-bold">{event.title}</span>
              </Link>
            ))}
          </li>
        ))}
      </ol>
      <div ref={sentinelRef} className="py-6 text-center" aria-live="polite">
        {loading && <p aria-busy="true">Loading…</p>}
        {error && (
          <div role="alert" className="alert alert-danger flex items-center justify-between gap-4">
            <span>{error}</span>
            <button className="btn" onClick={() => void load(!data, next)}>
              Retry
            </button>
          </div>
        )}
        {data && !next && !loading && !error && !data.empty && <p className="row-meta">That's the beginning.</p>}
      </div>
    </section>
  );
}
