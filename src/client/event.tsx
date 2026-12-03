import { useId, type MouseEventHandler } from "react";
import type { ReadingEvent, ReadingEventDetail } from "./api.ts";
import { eyebrow } from "./classNames.ts";
import type { ReadingConnection } from "./timeline.ts";

const label = "absolute z-1 flex flex-col gap-0.5 overflow-hidden rounded-lg border-2 bg-screen p-1.5 text-[10px] leading-tight [&>span]:truncate";

export function ReadingLines({ connections }: { connections: ReadingConnection[] }) {
  const prefix = useId();
  return <svg className="text-highlight-light pointer-events-none absolute inset-0 hidden size-full overflow-hidden sm:block" aria-hidden="true" focusable="false">
    {connections.map(({ readingId, kind, from, to }) => {
      const id = `${prefix}-${readingId}-${kind}`;
      const middle = (from.y + to.y) / 2;
      return <g key={id} data-reading-id={readingId} data-connection={kind}>
        {kind !== "connected" && <defs><linearGradient id={id} gradientUnits="userSpaceOnUse"
          x1={from.x} y1={from.y} x2={to.x} y2={to.y}>
          <stop offset="0" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient></defs>}
        <path d={`M ${from.x} ${from.y} C ${from.x} ${middle}, ${to.x} ${middle}, ${to.x} ${to.y}`}
          fill="none" stroke={kind === "connected" ? "currentColor" : `url(#${id})`}
          strokeOpacity=".8" strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
      </g>;
    })}
  </svg>;
}

export function EventLabel({ event, x, y, width, height, onClick }: {
  event: ReadingEvent; x: number; y: number; width: number; height: number;
  onClick: MouseEventHandler<HTMLAnchorElement>;
}) {
  const day = event.date.slice(0, 10);
  const name = event.author ? `${event.title} by ${event.author}` : event.title;
  const description = `${event.type === "START" ? "Started" : "Finished"} ${name}, ${day}`;
  const content = <>
    <span className={`text-[9px] tracking-wide ${event.type === "START" ? "text-reading-started/90" : "text-reading-finished/90"}`}>{event.type === "START" ? "START" : "FINISHED"}</span>
    <span className="shrink-0 whitespace-nowrap text-[8px] tracking-tighter sm:text-[10px]">{day}</span>
    <strong className="line-clamp-2 wrap-anywhere">{name}</strong>
  </>;
  const style = { left: x, top: y, width, height };
  const title = `${day}: ${name}`;
  return event.type === "FINISH" ?
    <a href={`/timeline/${event.id}`} onClick={onClick} className={`${label} border-reading-finished/75 hover:border-offwhite hover:z-1`}
      style={style} data-event-id={event.id} title={title} aria-label={description}>{content}</a> :
    <div role="group" className={`${label} border-reading-started/75`} style={style}
      data-event-id={event.id} title={title} aria-label={description}>{content}</div>;
}

const term = "text-highlight-light text-[10px] tracking-widest";

export function EventDetails({ event }: { event: ReadingEventDetail }) {
  return <article className="panel p-6 sm:p-14">
    <p className={eyebrow}>{event.type === "START" ? "STARTED" : "FINISHED"} / {event.date.slice(0, 10)}</p>
    <h1 className="mt-2 text-[clamp(42px,6vw,80px)] leading-tight font-bold tracking-tighter wrap-anywhere">{event.title}</h1>
    {event.author && <p className="text-highlight-light text-lg">by {event.author}</p>}
    <dl className="mt-10 flex flex-wrap gap-14">
      {event.format && <div><dt className={term}>FORMAT</dt><dd className="mt-2.5">{event.format}</dd></div>}
      {event.rating !== null && <div><dt className={term}>RATING</dt><dd className="mt-2.5">{event.rating} / 5</dd></div>}</dl>
    {event.type === "FINISH" && event.review && <section className="mt-10">
      <h2 className={term}>REVIEW</h2>
      <p className="mt-2.5 whitespace-pre-wrap wrap-anywhere">{event.review}</p>
    </section>}
  </article>;
}
