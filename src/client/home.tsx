import { Link } from "react-router";
import { BrandMark } from "./brandMark.tsx";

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

export function Home() {
  return (
    <main id="main" className="relative isolate grid min-h-dvh place-items-center p-4 sm:p-8">
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden motion-reduce:hidden" aria-hidden="true">
        {bookLayers.map(({ classes, lanes }) => (
          <div className={`absolute inset-0 ${classes}`} key={classes}>
            {lanes.map(([left, phase]) => (
              <div key={left} className="motion-safe:animate-miss-micros-bookfall absolute inset-y-0 w-(--book-size) -translate-x-1/2"
                style={{ left: `${left}%`, animationDelay: `-${phase}s` }}>
                <img className="absolute bottom-full w-full" src="/miss-micros-bookfall.svg" width={160} height={160} alt="" />
              </div>
            ))}
          </div>
        ))}
      </div>
      <section className="panel bg-background w-full max-w-200 gap-2 pt-6 sm:pt-8" aria-labelledby="miss-micros-bookfall-heading">
        <h1 id="miss-micros-bookfall-heading" className="panel-title text-sm sm:text-3xl">
          <BrandMark iconClassName="size-6 sm:size-9" />
        </h1>
        <p className="leading-relaxed sm:text-lg">A timeline of the books we started, we finished, and all the time in between.</p>
        <Link className="link mt-3 ml-auto inline-flex items-center gap-2 rounded-sm p-2 text-sm focus-visible:outline-solid sm:text-base" to="/timeline">Explore the timeline <span className="text-xl" aria-hidden="true">→</span></Link>
      </section>
    </main>
  );
}
