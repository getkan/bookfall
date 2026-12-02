import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ApiError, fetchEvent, type TimelineEvent } from "../api";

export default function EventDetail() {
  const { id = "" } = useParams();
  const [state, setState] = useState<{ id: string; event?: TimelineEvent; error?: ApiError }>({ id: "" });

  useEffect(() => {
    let live = true;
    fetchEvent(id).then(
      (event) => live && setState({ id, event }),
      (error: ApiError) => live && setState({ id, error }),
    );
    return () => {
      live = false;
    };
  }, [id]);

  const current = state.id === id ? state : { id };
  const { event, error } = current;
  return (
    <section className="panel mt-8">
      <h1 className="panel-title">{event ? (event.type === "START" ? "Started" : "Finished") : "Book event"}</h1>
      {error && (
        <p role="alert" className="alert alert-danger">
          {error.status === 404 ? "That event doesn't exist." : error.message}
        </p>
      )}
      {!event && !error && <p aria-busy="true">Loading…</p>}
      {event && (
        <>
          <p className="text-2xl font-bold">{event.title}</p>
          <p>by {event.author}</p>
          <p className="row-meta">
            <time dateTime={event.date}>{new Date(event.date).toLocaleDateString(undefined, { timeZone: "UTC", dateStyle: "long" })}</time>
          </p>
          {event.rating !== null && <p aria-label={`Rated ${event.rating}`}>Rating: {event.rating}</p>}
        </>
      )}
      <Link to="/timeline" className="link self-start">
        ← Back to timeline
      </Link>
    </section>
  );
}
