import { afterAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { App } from "../../src/client/app.tsx";

afterAll(() => vi.unstubAllGlobals());

function renderPath(pathname: string) {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[pathname]}><App /></MemoryRouter>);
}

describe("public timeline navigation", () => {
  it("uses the router location rather than the browser location to select a page", () => {
    vi.stubGlobal("window", { location: { pathname: "/missing" } });
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={["/timeline"]}><App /></MemoryRouter>);
    expect(html).toContain("Reading timeline</h1>");
    expect(html).not.toContain("Page not found.");
  });

  it.each(["/timeline", "/timeline/"])("shows the legend in the header without the intro or timeline link on %s", (path) => {
    const html = renderPath(path);
    const header = html.match(/<header.*?<\/header>/)?.[0];
    expect(header).toMatch(/<a[^>]*href="\/"[^>]*>Miss Micros Bookfall<img[^>]*src="\/miss-micros-bookfall\.svg"[^>]*alt=""[^>]*><\/a>/);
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
    expect(header).toMatch(/<a[^>]*href="\/"[^>]*>Miss Micros Bookfall<img[^>]*src="\/miss-micros-bookfall\.svg"[^>]*alt=""[^>]*><\/a>/);
    expect(header).toContain('href="/timeline"');
    expect(header).not.toContain("STARTED");
    expect(html).not.toContain("motion-safe:animate-miss-micros-bookfall");
  });

  it.each(["/admin", "/missing"])("uses the same branding on %s", (path) => {
    const header = renderPath(path).match(/<header.*?<\/header>/)?.[0];
    expect(header).toMatch(/<a[^>]*href="\/"[^>]*>Miss Micros Bookfall<img[^>]*src="\/miss-micros-bookfall\.svg"[^>]*alt=""[^>]*><\/a>/);
    expect(header).toContain('href="/timeline"');
  });

  it.each(["/admin/reading", "/admin/other/7", "/TIMELINE"])("renders not found for %s", (path) => {
    expect(renderPath(path)).toContain("Page not found.");
  });

  it.each(["/admin/reading/add", "/admin/reading/7/"])("renders admin sign-in for %s when signed out", (path) => {
    const html = renderPath(path);
    expect(html).toContain("Sign in.</h1>");
    expect(html).not.toContain("Page not found.");
  });

  it("gives the standalone home page a timeline link and decorative falling books without a motion control", () => {
    const html = renderPath("/");
    const main = html.match(/<main.*?<\/main>/)?.[0];
    expect(html).not.toContain("<header");
    expect(main).toMatch(/<h1[^>]*>Miss Micros Bookfall/);
    expect(main).toMatch(/<a[^>]*href="\/timeline"[^>]*>Explore the timeline/);
    const icons = Array.from(main?.matchAll(/<img[^>]*src="\/miss-micros-bookfall\.svg"[^>]*>/g) ?? []);
    expect(icons.length).toBeGreaterThan(1);
    for (const [icon] of icons) expect(icon).toContain('alt=""');
    expect(main).not.toContain("<button");
  });

  it("uses the renamed brand in the admin area", () => {
    expect(renderPath("/admin")).toContain("MISS MICROS BOOKFALL / ADMIN");
  });

  it.each(["/", "/timeline", "/timeline/7", "/admin", "/missing"])("omits the shared footer on %s", (path) => {
    expect(renderPath(path)).not.toContain("<footer");
  });
});
