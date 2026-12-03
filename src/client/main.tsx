import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Admin } from "./admin.tsx";
import { content, eyebrow } from "./classNames.ts";
import { Timeline, EventDetail } from "./pages.tsx";
import "./style.css";

export function navigate(path: string) {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

export function replace(path: string) {
  window.history.replaceState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

export function App() {
  const [path, setPath] = useState(window.location.pathname);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  if (path === "/") return <Home />;

  const detail = /^\/timeline\/([^/]+)\/?$/.exec(path);
  const admin = /^\/admin(?:\/reading\/([^/]+))?\/?$/.exec(path);
  const isTimeline = path.replace(/\/$/, "") === "/timeline";

  return (
    <div className="flex min-h-screen flex-col">
      <header className={`border-highlight-dark flex items-center justify-between gap-2 border-b-2 px-4 py-6 sm:gap-5 sm:px-[5%]${isTimeline ? " bg-background sticky top-0 z-10 max-[320px]:px-3 sm:py-5" : ""}`}>
        <a className={isTimeline
          ? "flex shrink-0 items-center gap-1 font-bold whitespace-nowrap focus-visible:outline-solid min-[360px]:gap-2 min-[360px]:text-xl sm:text-3xl"
          : "text-lg font-extrabold tracking-tighter"} href="/" onClick={link}>
          {isTimeline ? <BookfallMark iconClassName="size-5 min-[360px]:size-7 sm:size-9" />
            : <>BOOKFALL<span className="text-reading-started/90">.</span></>}
        </a>
        {isTimeline ? <div className="text-highlight-light flex gap-2 text-[9px] tracking-wide min-[321px]:text-[10px] sm:gap-3.5" role="group" aria-label="Reading status legend">
          <span className="whitespace-nowrap"><i className="bg-reading-started/75 mr-1 inline-block size-2 rounded-full min-[321px]:mr-2" aria-hidden="true" /> STARTED</span>
          <span className="whitespace-nowrap"><i className="bg-reading-finished/75 mr-1 inline-block size-2 rounded-full min-[321px]:mr-2" aria-hidden="true" /> FINISHED</span>
        </div> : <nav className="text-sm" aria-label="Public navigation">
          <a className="link" href="/timeline" onClick={link}>The timeline <span aria-hidden="true">↗</span></a>
        </nav>}
      </header>
      <main id="main" className="flex-1">
        {isTimeline ? <Timeline /> :
          detail ? <EventDetail key={detail[1]} id={detail[1]} /> :
            admin ? <Admin readingId={admin[1]} token={token} setToken={setToken} /> :
              <section className={`${content} flex flex-col items-start gap-6 py-16`}><p className={eyebrow}>404 / NOT FOUND</p><h1 className="text-5xl font-bold tracking-tighter">Page not found.</h1><a className="link" href="/" onClick={link}>Return home</a></section>}
      </main>
    </div>
  );
}

export function link(event: React.MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(event.currentTarget.pathname);
}

const bookLayers = [
  {
    classes: "[--book-size:2.25rem] [--fall-duration:42s] opacity-35 sm:[--book-size:3rem]",
    lanes: [[7, 17], [23, 36], [40, 4], [58, 33], [76, 11], [92, 26]],
  },
  {
    classes: "[--book-size:3.25rem] [--fall-duration:29s] opacity-50 sm:[--book-size:4.5rem]",
    lanes: [[12, 4], [31, 24], [50, 8], [69, 21], [87, 11]],
  },
  {
    classes: "[--book-size:4.5rem] [--fall-duration:18s] opacity-70 sm:[--book-size:6rem]",
    lanes: [[16, 13], [36, 4], [64, 15], [84, 5]],
  },
];

function BookfallMark({ iconClassName }: { iconClassName: string }) {
  return <>Bookfall<img className={iconClassName} src="/bookfall.svg" width={160} height={160} alt="" /></>;
}

function Home() {
  return (
    <main id="main" className="relative isolate grid min-h-dvh place-items-center p-4 sm:p-8">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden motion-reduce:hidden" aria-hidden="true">
        {bookLayers.map(({ classes, lanes }) => (
          <div className={`absolute inset-0 ${classes}`} key={classes}>
            {lanes.map(([left, phase]) => (
              <div key={left} className="motion-safe:animate-bookfall absolute inset-y-0 w-(--book-size) -translate-x-1/2"
                style={{ left: `${left}%`, animationDelay: `-${phase}s` }}>
                <img className="absolute bottom-full w-full" src="/bookfall.svg" width={160} height={160} alt="" />
              </div>
            ))}
          </div>
        ))}
      </div>
      <section className="panel bg-background w-full max-w-200 gap-2 pt-6 sm:pt-8" aria-labelledby="bookfall-heading">
        <h1 id="bookfall-heading" className="panel-title sm:text-3xl">
          <BookfallMark iconClassName="size-8 sm:size-9" />
        </h1>
        <p className="leading-relaxed sm:text-lg">A timeline of the books we started, we finished, and all the time in between.</p>
        <a className="link mt-3 ml-auto inline-flex items-center gap-2 rounded-sm p-2 text-sm focus-visible:outline-solid sm:text-base" href="/timeline" onClick={link}>Explore the timeline <span className="text-xl" aria-hidden="true">→</span></a>
      </section>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing root element");
createRoot(root).render(<StrictMode><App /></StrictMode>);
