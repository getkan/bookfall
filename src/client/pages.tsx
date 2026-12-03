import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, request, type ReadingEvent, type ReadingEventDetail, type TimelinePage } from "./api.ts";
import { addDays, calendarBoundary, extendInitialGap, geometry, initialTimelinePages, LABEL_GAP, layoutDay, readingConnections, timelineDays, utcMonthStart, type EventAnchor, type ReadingConnection } from "./timeline.ts";
import { content } from "./classNames.ts";
import { link } from "./main.tsx";
import { EventDetails, EventLabel, ReadingLines } from "./event.tsx";

export function CalendarHeading({ boundary }: { boundary: NonNullable<ReturnType<typeof calendarBoundary>> }) {
  return <h2 className="text-highlight-light px-[5%] py-2 text-[11px] tracking-widest uppercase opacity-80">
    {boundary.month} {boundary.year}
  </h2>;
}

type LoadDirection = "initial" | "older" | "newer";

export function Timeline() {
  const [pages, setPages] = useState<TimelinePage[]>([]);
  const [loading, setLoading] = useState<LoadDirection | null>(null);
  const [error, setError] = useState<{ message: string; direction: LoadDirection } | null>(null);
  const [expired, setExpired] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [hasNewer, setHasNewer] = useState(false);
  const [width, setWidth] = useState(0);
  const [connections, setConnections] = useState<ReadingConnection[]>([]);
  const [monthStart, setMonthStart] = useState(() => utcMonthStart(new Date()));
  const container = useRef<HTMLDivElement>(null);
  const newerSentinel = useRef<HTMLDivElement>(null);
  const olderSentinel = useRef<HTMLDivElement>(null);
  const monthAnchor = useRef<HTMLDivElement>(null);
  const initialPosition = useRef(false);
  const scrollAnchor = useRef<{ element: Element; top: number } | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const pagesRef = useRef<TimelinePage[]>([]);
  const olderCursor = useRef<string | null>(null);
  const newerCursor = useRef<string | null>(null);
  const pendingOlder = useRef<TimelinePage | null>(null);
  const pendingNewer = useRef<TimelinePage | null>(null);

  const load = useCallback(async (direction: LoadDirection) => {
    if (busy.current && direction !== "initial") return;
    const cursor = direction === "older" ? olderCursor.current : newerCursor.current;
    const pending = direction === "older" ? pendingOlder.current : pendingNewer.current;
    const targetMonth = utcMonthStart(new Date());
    if (direction !== "initial" && !cursor && !pending) return;
    if (direction === "initial") {
      generation.current += 1;
      pagesRef.current = [];
      olderCursor.current = null;
      newerCursor.current = null;
      pendingOlder.current = null;
      pendingNewer.current = null;
      setMonthStart(targetMonth);
      initialPosition.current = false;
      scrollAnchor.current = null;
      setPages([]);
      setExpired(false);
      setHasOlder(false);
      setHasNewer(false);
    }
    const currentGeneration = generation.current;
    busy.current = true;
    setLoading(direction);
    setError(null);
    try {
      if (direction === "initial") {
        const nextMonth = utcMonthStart(new Date(`${addDays(targetMonth, 32)}T00:00:00Z`));
        const before = new URLSearchParams({ before: `${addDays(nextMonth, -1)}T00:00:00Z` });
        const older = await request<TimelinePage>(`/reading_events?${before}`);
        if (currentGeneration !== generation.current) return;
        const after = new URLSearchParams({ after: `${nextMonth}T00:00:00Z` });
        const newer = await request<TimelinePage>(`/reading_events?${after}`);
        if (currentGeneration !== generation.current) return;
        if (older.revision !== newer.revision) {
          throw new ApiError("The timeline changed. Restart to see a consistent history.", 410, "revision_expired");
        }
        olderCursor.current = older.span ? older.next_cursor : null;
        newerCursor.current = newer.span ? newer.next_cursor : null;
        const initial = initialTimelinePages(older, newer, targetMonth);
        pagesRef.current = initial.pages;
        pendingOlder.current = initial.pendingOlder;
        pendingNewer.current = initial.pendingNewer;
        setHasOlder(Boolean(pendingOlder.current || olderCursor.current));
        setHasNewer(Boolean(pendingNewer.current || newerCursor.current));
        initialPosition.current = true;
      } else {
        let page: TimelinePage | null = null;
        if (!pending) {
          if (!cursor) throw new Error("Missing timeline continuation cursor");
          const query = new URLSearchParams({ cursor });
          page = await request<TimelinePage>(`/reading_events?${query}`);
          if (currentGeneration !== generation.current) return;
          if (page.revision !== pagesRef.current[0]?.revision) {
            throw new ApiError("The timeline changed. Restart to see a consistent history.", 410, "revision_expired");
          }
        }
        if (direction === "newer") {
          const element = container.current?.querySelector("[data-timeline-day]");
          if (element) scrollAnchor.current = { element, top: element.getBoundingClientRect().top };
        }
        if (pending) {
          const result = extendInitialGap(pagesRef.current, pending, direction);
          pagesRef.current = result.pages;
          if (direction === "older") pendingOlder.current = result.pending;
          else pendingNewer.current = result.pending;
        } else if (page) {
          if (direction === "older") {
            olderCursor.current = page.next_cursor;
            pagesRef.current = [page, ...pagesRef.current];
          } else {
            newerCursor.current = page.next_cursor;
            pagesRef.current = [...pagesRef.current, page];
          }
        }
        setHasOlder(Boolean(pendingOlder.current || olderCursor.current));
        setHasNewer(Boolean(pendingNewer.current || newerCursor.current));
      }
      setPages(pagesRef.current);
    } catch (reason) {
      if (currentGeneration !== generation.current) return;
      if (reason instanceof ApiError && reason.code === "revision_expired") {
        pagesRef.current = [];
        olderCursor.current = null;
        newerCursor.current = null;
        pendingOlder.current = null;
        pendingNewer.current = null;
        setPages([]);
        setExpired(true);
        setHasOlder(false);
        setHasNewer(false);
      }
      setError({
        message: reason instanceof Error ? reason.message : "Could not load the timeline.",
        direction: reason instanceof ApiError && reason.code === "revision_expired" ? "initial" : direction,
      });
    } finally {
      if (currentGeneration === generation.current) {
        busy.current = false;
        setLoading(null);
      }
    }
  }, []);

  useEffect(() => {
    // The effect starts the initial external request and exposes its loading state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load("initial");
    return () => { generation.current += 1; busy.current = false; };
  }, [load]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const element = container.current;
    if (element) {
      const bounds = element.getBoundingClientRect();
      const events = new Map(pages.flatMap((page) => page.reading_events).map((event) => [event.id, event]));
      const anchors: EventAnchor[] = [];
      for (const label of element.querySelectorAll<HTMLElement>("[data-event-id]")) {
        const event = events.get(label.dataset.eventId ?? "");
        if (!event) throw new Error("Timeline label has no matching event");
        const rect = label.getBoundingClientRect();
        anchors.push({ event, x: rect.left + rect.width / 2 - bounds.left, top: rect.top - bounds.top, bottom: rect.bottom - bounds.top });
      }
      // Measure rendered rows so dividers and collision-expanded days are included.
      setConnections(readingConnections(anchors, bounds.height));
    }
    if (width > 0 && initialPosition.current && monthAnchor.current) {
      monthAnchor.current.scrollIntoView({ block: "start" });
      initialPosition.current = false;
    }
    if (scrollAnchor.current) {
      const { element, top } = scrollAnchor.current;
      window.scrollBy(0, element.getBoundingClientRect().top - top);
      scrollAnchor.current = null;
    }
  }, [pages, width]);

  useEffect(() => {
    const element = newerSentinel.current;
    if (!element || !hasNewer || error || loading || initialPosition.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void load("newer");
    }, { rootMargin: "600px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasNewer, pages, width, error, loading, load]);

  useEffect(() => {
    const element = olderSentinel.current;
    if (!element || !hasOlder || error || loading || initialPosition.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void load("older");
    }, { rootMargin: "600px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasOlder, pages, width, error, loading, load]);

  const grouped = new Map<string, ReadingEvent[]>();
  for (const page of pages) {
    for (const event of page.reading_events) {
      const day = event.date.slice(0, 10);
      grouped.set(day, [...(grouped.get(day) ?? []), event]);
    }
  }
  const g = geometry(width);
  const hasEvents = pages[0]?.bounds.first_date !== null;

  return (
    <section>
      <h1 className="sr-only">Reading timeline</h1>
      <div className={`${content} flex flex-col items-center gap-2 text-center not-empty:min-h-18 not-empty:py-4`} ref={newerSentinel} aria-live="polite">
        {error?.direction === "newer" && <div className="alert alert-danger flex flex-col items-center gap-2" role="alert"><p>{error.message}</p><button className="btn mx-auto" onClick={() => void load("newer")}>Try again</button></div>}
        {!error && hasNewer && <button className="btn" disabled={loading !== null} onClick={() => void load("newer")}>
          {loading === "newer" ? "Loading newer..." : "Load newer"}
        </button>}
      </div>
      <div className="relative isolate w-full" ref={container} aria-label="Reading events in reverse chronological order">
        <ReadingLines connections={connections} />
        {width > 0 && timelineDays(pages).map((day) => {
          const layout = layoutDay(grouped.get(day) ?? [], g);
          const boundary = calendarBoundary(day, pages.at(-1)?.span?.through);
          return (
            <Fragment key={day}>
              {boundary && <div className="scroll-mt-20"
                ref={day.slice(0, 7) === monthStart.slice(0, 7) ? monthAnchor : undefined}><CalendarHeading boundary={boundary} /></div>}
              <div className="relative" data-timeline-day style={{ height: layout.height + LABEL_GAP }}>
                {layout.items.map(({ event, x, y }) => (
                  <EventLabel key={event.id} event={event} x={x} y={y} width={g.labelWidth} height={g.labelHeight} onClick={link} />
                ))}
              </div>
            </Fragment>
          );
        })}
      </div>
      <div className={`${content} text-highlight-light flex min-h-25 flex-col items-center gap-2 py-8 text-center text-xs`} ref={olderSentinel} aria-live="polite">
        {loading && loading !== "newer" && <p>Loading reading records...</p>}
        {!loading && pages.length > 0 && !hasEvents && <p>No reading records yet.</p>}
        {error && error.direction !== "newer" && <div className="alert alert-danger flex flex-col items-center gap-2" role="alert"><p>{error.message}</p><button className="btn mx-auto" onClick={() => void load(expired ? "initial" : error.direction)}>{expired ? "Restart timeline" : "Try again"}</button></div>}
        {!loading && !error && hasOlder && <button className="btn" onClick={() => void load("older")}>Load older</button>}
        {!loading && !error && pages.length > 0 && hasEvents && !hasOlder && <p>END OF THE READING RECORD ✳</p>}
      </div>
    </section>
  );
}

export function EventDetail({ id }: { id: string }) {
  const [event, setEvent] = useState<ReadingEventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    request<{ reading_event: ReadingEventDetail }>(`/reading_events/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then((data) => setEvent(data.reading_event))
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load this record."); });
    return () => controller.abort();
  }, [id]);
  return (
    <section className={`${content} pt-16 pb-24`}>
      <a className="link mb-6 inline-block text-sm" href="/timeline" onClick={link}>← Back to timeline</a>
      {error ? <p className="alert alert-danger" role="alert">{error}</p> : !event ? <p>Loading record...</p> :
        <EventDetails event={event} />}
    </section>
  );
}
