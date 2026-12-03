import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("react-dom/client", () => ({ createRoot: () => ({ render() {} }) }));

let App: typeof import("../../src/client/main.tsx").App;
let replace: typeof import("../../src/client/main.tsx").replace;

beforeAll(async () => {
  vi.stubGlobal("document", { getElementById: () => ({}) });
  ({ App, replace } = await import("../../src/client/main.tsx"));
});

afterAll(() => vi.unstubAllGlobals());

function renderPath(pathname: string) {
  vi.stubGlobal("window", { location: { pathname } });
  return renderToStaticMarkup(<App />);
}

describe("protected route redirects", () => {
  it("replaces the protected history entry instead of pushing another one", () => {
    const pushState = vi.fn();
    const replaceState = vi.fn();
    const dispatchEvent = vi.fn();
    const scrollTo = vi.fn();
    vi.stubGlobal("PopStateEvent", vi.fn());
    vi.stubGlobal("window", { history: { pushState, replaceState }, dispatchEvent, scrollTo });
    replace("/admin");
    expect(replaceState).toHaveBeenCalledWith(null, "", "/admin");
    expect(pushState).not.toHaveBeenCalled();
    expect(dispatchEvent).toHaveBeenCalledOnce();
  });
});

describe("public timeline navigation", () => {
  it.each(["/timeline", "/timeline/"])("shows the legend in the header without the intro or timeline link on %s", (path) => {
    const html = renderPath(path);
    const header = html.match(/<header.*?<\/header>/)?.[0];
    expect(header).toMatch(/<a[^>]*href="\/"[^>]*>Bookfall<img[^>]*src="\/bookfall\.svg"[^>]*alt=""[^>]*><\/a>/);
    expect(header).toContain("STARTED");
    expect(header).toContain("FINISHED");
    expect(header).not.toContain('href="/timeline"');
    expect(html).not.toContain("Our stories");
    expect(html).not.toContain("THE READING RECORD / UTC");
    expect(html).not.toContain("Every beginning and ending");
    expect(html).toContain("Reading timeline</h1>");
  });

  it("uses the timeline branding and keeps the timeline navigation link on a details page", () => {
    const html = renderPath("/timeline/7");
    const header = html.match(/<header.*?<\/header>/)?.[0];
    expect(header).toMatch(/<a[^>]*href="\/"[^>]*>Bookfall<img[^>]*src="\/bookfall\.svg"[^>]*alt=""[^>]*><\/a>/);
    expect(header).toContain('href="/timeline"');
    expect(header).not.toContain("STARTED");
    expect(html).not.toContain("motion-safe:animate-bookfall");
  });

  it.each(["/admin", "/missing"])("uses the same branding on %s", (path) => {
    const header = renderPath(path).match(/<header.*?<\/header>/)?.[0];
    expect(header).toMatch(/<a[^>]*href="\/"[^>]*>Bookfall<img[^>]*src="\/bookfall\.svg"[^>]*alt=""[^>]*><\/a>/);
    expect(header).toContain('href="/timeline"');
  });

  it("gives the standalone home page a timeline link and decorative falling books without a motion control", () => {
    const html = renderPath("/");
    const main = html.match(/<main.*?<\/main>/)?.[0];
    expect(html).not.toContain("<header");
    expect(main).toMatch(/<h1[^>]*>Bookfall/);
    expect(main).toMatch(/<a[^>]*href="\/timeline"[^>]*>Explore the timeline/);
    const icons = Array.from(main?.matchAll(/<img[^>]*src="\/bookfall\.svg"[^>]*>/g) ?? []);
    expect(icons.length).toBeGreaterThan(1);
    for (const [icon] of icons) expect(icon).toContain('alt=""');
    expect(main).not.toContain("<button");
  });

  it.each(["/", "/timeline", "/timeline/7", "/admin", "/missing"])("omits the shared footer on %s", (path) => {
    expect(renderPath(path)).not.toContain("<footer");
  });
});
