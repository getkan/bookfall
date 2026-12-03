import { Link } from "react-router";
import { BookfallMark } from "./bookfallMark.tsx";

export function SiteHeader({ isTimeline }: { isTimeline: boolean }) {
  return <header className={`border-highlight-dark flex items-center justify-between gap-2 border-b-2 px-4 py-6 sm:gap-5 sm:px-[5%]${isTimeline ? " bg-background sticky top-0 z-10 max-[320px]:px-3 sm:py-5" : ""}`}>
    <Link className="flex shrink-0 items-center gap-1 font-bold whitespace-nowrap focus-visible:outline-solid min-[360px]:gap-2 min-[360px]:text-xl sm:text-3xl" to="/">
      <BookfallMark iconClassName="size-5 min-[360px]:size-7 sm:size-9" />
    </Link>
    {isTimeline ? <div className="text-highlight-light flex gap-2 text-[9px] tracking-wide min-[321px]:text-[10px] sm:gap-3.5" role="group" aria-label="Reading status legend">
      <span className="whitespace-nowrap"><i className="bg-reading-started/75 mr-1 inline-block size-2 rounded-full min-[321px]:mr-2" aria-hidden="true" /> STARTED</span>
      <span className="whitespace-nowrap"><i className="bg-reading-finished/75 mr-1 inline-block size-2 rounded-full min-[321px]:mr-2" aria-hidden="true" /> FINISHED</span>
    </div> : <nav className="text-sm" aria-label="Public navigation">
      <Link className="link" to="/timeline">The timeline <span aria-hidden="true">↗</span></Link>
    </nav>}
  </header>;
}
