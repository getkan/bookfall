# Learning React through Miss Micros Bookfall

This guide explains the current React implementation using Miss Micros
Bookfall's own code.
It describes what the code does and the tradeoffs it creates; it does not claim
to reconstruct the original reason for every decision. The user-selected card
colors in the [future requirements](SPEC.md#future-discord-integration) are
not implemented. A separate prototype is stashed as noted in
[TASKS](TASKS.md#future-discord-integration).

## 1. The application starts with one React root

Miss Micros Bookfall uses React 19, React Router, TypeScript, Vite and Tailwind
CSS. Its client is a single-page application (SPA): React updates the page as
the user navigates.
Express supplies the API; React runs in the browser.

1. [index.html](../index.html) contains `<div id="root"></div>` and loads
   [main.tsx](../src/client/main.tsx).
2. `main.tsx` finds that element and renders `App` inside `StrictMode` and
   `BrowserRouter` using `createRoot`. It throws an error if the root is missing.
3. [app.tsx](../src/client/app.tsx) defines `App`, which selects the page and
   renders its components inside that root.

JSX looks like HTML, but it describes React elements. A capitalized name such
as `<Timeline />` refers to a component function; `<main>` refers to an HTML
element. The browser ultimately displays the DOM that React creates.
`StrictMode` adds development checks; effects may be set up and cleaned up
an extra time in development, so cleanup must be safe to repeat.

**Tradeoff:** React Router adds a dependency but handles route matching and
browser history. The project remains a client-rendered SPA, not a server-rendered
React application.

## 2. Components and props

Follow [app.tsx](../src/client/app.tsx), then
[pages.tsx](../src/client/pages.tsx) and [event.tsx](../src/client/event.tsx).
[home.tsx](../src/client/home.tsx) and
[siteHeader.tsx](../src/client/siteHeader.tsx) use the shared
[brandMark.tsx](../src/client/brandMark.tsx) component:

```text
App
├── Home                         (only at /)
└── SiteHeader + main            (other paths)
    ├── Timeline
    │   ├── ReadingLines
    │   ├── CalendarHeading
    │   └── EventLabel           (one per event)
    ├── EventDetail → EventDetails
    ├── Admin
    └── Not-found content
```

Components are functions that return JSX. **Props** are inputs passed by the
parent. For example, `Timeline` passes an `event`, coordinates and dimensions
to `EventLabel`. The child uses those inputs to choose
markup: a FINISH is a link to details; a START is a non-link group. Both have
an accessible description and a visible status label.

The split makes `EventLabel` and `EventDetails` independently renderable and
testable. Timeline-specific date and placement calculations are ordinary
TypeScript functions in [timeline.ts](../src/client/timeline.ts), not React
components. This separates calculations from rendering and lets tests exercise
them without a browser. The more complex `Timeline` component still owns
loading, observers and DOM measurement.

## 3. Routing and browser history

`BrowserRouter` makes the current location and navigation available to its
children. In [app.tsx](../src/client/app.tsx), `Routes` selects a matching
`Route`. `/` renders `Home`; other routes share `SiteLayout`, whose `Outlet`
renders the matching page. The header displays the status legend on
`/timeline` and a timeline link on other routes. A wildcard route shows the
not-found page.

Routes such as `/timeline/:id` capture a parameter. `DetailRoute` reads it
with `useParams` and passes it to `EventDetail`. `Link` renders an actual
anchor with an `href` but uses client-side navigation for ordinary clicks;
modified clicks retain normal browser behavior, such as opening a new tab.
`useNavigate` supports navigation from code, such as after saving a form.

The admin redirects an unauthenticated editor to `/admin` using
`navigate("/admin", { replace: true })`. This replaces the protected history
entry so Back does not return to it. `ScrollOnNavigation` resets the scroll
position on push or replace, but not when the browser goes Back or Forward.
The admin route stays mounted between its list and editor pages so an
expired-session message survives the redirect. These behaviors are application
choices around React Router, not automatic authorization; the server still
enforces access.

## 4. State, renders and ownership

`useState` keeps a value across renders. A setter schedules an update; React
calls the component again and updates the DOM to reflect the new result.
Props flow down from parent to child; a child can request a change by calling
a callback prop.

In `App`, the admin `token` is state; the router owns the location. `App` passes the token and
`setToken` to `Admin`, where signing in updates the parent and changes what
`Admin` renders. The token exists only in React memory: a page reload loses it.
Clearing it changes the UI; server authorization remains essential and is not
replaced by hiding a page.

In [admin.tsx](../src/client/admin.tsx), the reading editor uses a
**controlled form**: inputs receive values from the `form` state, and
`onChange` copies the current form and changes one field:

```tsx
setForm((current) => ({ ...current, [field]: value }));
```

The updater receives the previous state; spreading it preserves the other
fields instead of mutating the existing object. Login uses a different
approach: it reads the submitted form with `FormData`, rather than keeping
each input in React state. Both are valid patterns used in this application.

The editor uses the saved reading's version in `If-Match` for updates, and
the list does the same for deletion. That allows the server to reject stale
writes. `buildReadingAttributes` sends only changed fields for an existing
reading and preserves applicable timestamps; its behavior is covered in
[admin.test.tsx](../test/client/admin.test.tsx).

## 5. Keys and component identity

React uses `key` to identify siblings in a rendered list across updates.
`Timeline` uses the day as the key for each `Fragment` and `event.id` for
each event. A `Fragment` groups the heading and day row without adding an
extra DOM wrapper. Stable IDs matter when pages are inserted or reordered;
array positions would not identify the same event reliably.

`DetailRoute` renders `<EventDetail key={id} id={id} />`, and `Admin` keys
the editor by reading ID. When that key changes, React treats it as a new
component: the old instance is unmounted and its effects cleaned up, and the
new one starts with fresh state. For details, this prevents the previous
event's state from being displayed while the new event loads.

## 6. Effects, requests and cleanup

Rendering describes the UI; effects synchronize with things outside React.
For example, `EventDetail` in [pages.tsx](../src/client/pages.tsx) fetches
an event inside `useEffect`, then stores either the result or an error:

- The dependency array `[id]` tells React when to rerun the effect.
- An `AbortController` supplies a signal to the request.
- Cleanup aborts the request when the component unmounts or `id` changes.
- An aborted request does not set an error. The JSX displays a loading
  message, an error, or `EventDetails` according to the current state.

[api.ts](../src/client/api.ts) centralizes `fetch`, JSON headers, optional
bearer authorization and `ApiError`. A TypeScript type such as
`request<TimelinePage>(...)` describes what callers expect at compile time;
it does **not** validate the server's JSON at runtime. The API remains
responsible for validating inputs and enforcing permissions.

The timeline has additional safeguards: its initial requests must agree on
the revision, continuation pages are checked against the loaded revision,
and a generation counter prevents an older request from updating a restarted
timeline. An expired revision offers a restart rather than combining
inconsistent snapshots. Loading and retry states are visible in the UI.

## 7. Refs, measurement and scrolling

`useRef` stores a mutable value that survives renders, but changing `.current`
does not itself trigger a render. This differs from state. In `Timeline`, refs
hold DOM elements, cursors, pending pages and coordination values such as
`busy` and `generation`. The `pages` state, by contrast, drives the rendered
days. `useCallback` keeps the `load` function stable for the effects that
depend on it.

The timeline combines React with browser APIs:

- `ResizeObserver` updates width state when the timeline container changes
  size. `geometry` and `layoutDay` then calculate columns and card positions.
- `useLayoutEffect` measures rendered card positions and computes connector
  paths before the browser paints. It also positions the initial month and
  adjusts scroll position after newer rows are inserted. Measurement is
  needed because headings and same-day collisions affect actual row heights.
- `IntersectionObserver` watches sentinels near the ends of the timeline and
  requests more rows. Buttons also provide explicit loading controls.
- Observers are disconnected in effect cleanup. Empty gaps near the initial
  month are extended in batches of up to 30 days, rather than rendered all
  at once. Rows already visited are not virtualized; that is an open task in
  [TASKS](TASKS.md#current-local-validation).

`ReadingLines` draws SVG connections based on the measured anchors. Readings
up to and including 14 days connect; longer or unmatched readings get fading
tails. The SVG is decorative and hidden below the `sm` breakpoint, while
status and dates remain in the cards.

## 8. Styling and accessibility

JSX uses `className`, not HTML's `class`, for CSS classes. The client combines
Tailwind utilities with shared classes and theme tokens:
[style.css](../src/client/style.css) imports the theme, base and component
styles; [theme.css](../src/client/styles/theme.css) defines dark and light
palette variables. For example, `bg-screen` and status color utilities keep
color choices out of individual component logic.

The components also use semantic links and buttons, visible status text,
form labels, `aria-live` for timeline loading areas and `role="alert"` for
errors. Decorative icons and lines are hidden from assistive technology.
The home animation respects reduced-motion preferences. These choices are
part of the UI, not features React supplies automatically.

## 9. Walk through the navigation test

Open [navigation.test.tsx](../test/client/navigation.test.tsx):

1. The test imports `App` directly without mounting a browser root; mounting
   happens separately in `main.tsx`.
2. `renderPath` wraps `App` in `MemoryRouter` with the requested initial path,
   then calls `renderToStaticMarkup`, producing an HTML string.
3. The tests inspect that string for different routes: the timeline header
   contains a legend; detail, admin and missing pages keep the timeline link;
   the home page has its own layout; pages omit a shared footer.
4. A test gives the router and browser different paths to verify that the
   router's location determines the page. Other cases check invalid and
   protected paths.

This is **static rendering**, not a browser interaction test. Effects do not
run during `renderToStaticMarkup`; the test does not click links, fetch data,
measure layout or verify redirects and Back/Forward behavior in a browser. It
checks the initial markup. This test harness also does not mean
the deployed app uses server-side rendering.

[event.test.tsx](../test/client/event.test.tsx) similarly checks rendered
markup; [timeline.test.ts](../test/client/timeline.test.ts) tests pure
calculations with Node's test runner. Real-browser checks are still needed
for scrolling, layout, responsive CSS, focus and interactive navigation.

Run the existing client suite from the repository root:

```sh
npm run test:client
```

For just the tagged test:

```sh
npx vitest run test/client/navigation.test.tsx
```

## Suggested reading exercise

Trace a FINISH card from `Timeline` through `EventLabel`, `Link`, `App`,
`DetailRoute`, `EventDetail` and `EventDetails`. At each step ask: is this value a
prop, React state, a ref, or data from the API? Then compare what the
navigation test proves with what would require clicking the link in a browser.
