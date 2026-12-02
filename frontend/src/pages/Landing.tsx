import { Link } from "react-router";

export default function Landing() {
  return (
    <section className="panel mt-8">
      <h1 className="panel-title">Bookfall</h1>
      <p>One shared timeline of everything the book club has started and finished.</p>
      <Link to="/timeline" className="btn self-start">
        Open the timeline
      </Link>
    </section>
  );
}
