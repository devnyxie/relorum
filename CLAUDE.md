# Project context for Claude

This file is project memory — read it before touching the marketing/waitlist
page or its design system. It records *why* things look the way they do, not
just what the code does. Update it when a design decision changes rather than
letting it go stale.

For product concept, roadmap ideas, and business model, see `README.md` — not
duplicated here.

## Visual system (waitlist page)

Fully dark mode, no light variant — `app/globals.css`:
- `--background: #0e0e0f` (page), `--surface: #141416`, `--card: #1c1c1f`,
  `--raised: #262629` (lightest/most-elevated tone — used for things that
  should read as "lifted off the page", e.g. the screenshot frame)
- Category accent tokens: `--type-subscription` (indigo `#818cf8`),
  `--type-consumable` (green `#22c55e`), `--type-durable` (orange `#f97316`),
  `--type-obligation` (pink `#ec4899`)
- Radius scale tops out at `--radius-xl` (10px), used broadly (bento cards,
  nav pill, buttons). The screenshot frame is a deliberate exception at a
  larger `rounded-[28px]` to read as an "outer container" vs. page content —
  if you introduce another container-level element, match that 28px, not the
  10px content scale.

## Waitlist hero (`components/marketing/coming-soon.tsx`)

Centered/stacked layout (badge → headline → subtext → CTA, all centered;
screenshot below, large). This replaced an earlier side-by-side split
(text left, screenshot bled to the viewport edge on the right) — the change
was explicitly requested after the user shared a reference (a home-automation
SaaS called "Mayzer") with a centered, oversized composition.

- **Headline sizing is deliberately tuned, don't just bump it up.**
  `sm:text-5xl lg:text-6xl` was landed on after two rounds of correction:
  `lg:text-8xl` caused the longer headline to wrap to 4 lines instead of 2
  (a real bug, not a style choice — Tailwind's `text-balance` will silently
  re-wrap an already-`<br/>`-broken line if it doesn't fit), and even after
  fixing that, `lg:text-7xl` was judged "too dominant" for this specific
  copy's dry/pointed tone and brought down a notch. If you change the
  headline copy, re-check it doesn't wrap unexpectedly at the current scale.
- **Current headline**: "Your money leaks in places you stopped looking." —
  the original pre-redesign line, restored by request. The redesign's
  headline ("Track it once. Forget it exists.") is commented out in place
  directly above it, not deleted — left there on purpose in case of a
  switch back. Ten alternate headlines were brainstormed and rejected in
  favor of this one; if asked for more, lean into the "pain/loss" framing
  (this line's register) or the calmer "control" framing, not generic
  SaaS lines like "one place to track everything" (explicitly called out
  as too generic to use).
- **Screenshot fades out at the bottom** via a `mask-image` gradient
  (`max-h-[560px]`, fade starting ~70%) instead of a hard crop — cues
  "more below" rather than showing the full dashboard. A taller variant
  (`max-h-[660px]`, fade at 78%) that revealed the "Spend by Type" bar
  graph was tried and explicitly reverted via `git revert` (not just
  undone) — the extra height wasn't judged worth it. Don't re-add that
  without checking in first.
- **No window chrome.** The screenshot frame dropped its macOS-style
  traffic-light dots in favor of a plain padded `--raised` card — cleaner,
  closer to the Mayzer reference. Don't reintroduce browser chrome here.

## Bento tile art (`components/marketing/bento-art.tsx`, `public/bento/`)

Started as hand-coded abstract SVG lineart per category (orbit rings,
dot-grids, tinted to the accent tokens). Replaced with generated glossy 3D
object renders after the user preferred that direction from the same Mayzer
reference — literal objects (card stack, coffee bag, running shoe, paper
stack), not abstractions. **If bento art needs redoing, prefer this
photoreal-object direction over abstract SVG unless told otherwise.**

- Renders live in `public/bento/{subs,beans,shoes,obligations}.png`,
  positioned bottom-right (right-anchored + full-height for the wide
  subscription tile) via `object-contain` inside a box matching each image's
  *real* aspect ratio — not `object-cover` — so nothing gets awkwardly
  cropped. They bleed slightly off the card edge, clipped by the card's
  own `overflow-hidden`.
- Two of the four generated renders (`subs.png`, `obligations.png`) came
  back with an opaque near-black background baked in rather than true
  alpha transparency. Fixed with `mix-blend-screen` on just those two —
  it makes near-black pixels vanish into the dark card. The other two
  (`beans.png`, `shoes.png`) are genuinely transparent *and* have real
  dark detail (bean texture, shoe tread) that `mix-blend-screen` would
  wash out, so they deliberately get no blend mode. Check a new render's
  actual alpha (`sips -g hasAlpha` isn't enough — eyeball it for a
  checkerboard vs. a baked-in dark vignette) before deciding.
- **Stacking-context pitfall (bit us twice this session):** giving
  decorative art `-z-10` to sit behind card content only works while a
  parent `motion.div`'s Framer Motion entrance animation is actively
  running — the inline `transform` it applies makes the parent a stacking
  context, so `-z-10` renders correctly relative to it. Once the animation
  finishes, Motion clears that inline `transform`, the parent stops being a
  stacking context, and the `-z-10` element escapes to a distant ancestor
  and goes invisible (this is exactly what happened to the ambient glow
  behind the hero screenshot — "disappears after a second"). **Fix used
  everywhere in this codebase: never rely on `-z-10` for this. Give the
  real foreground content `relative z-10` instead** — it doesn't depend on
  the parent's animation state.

## Calendar screenshot section (after the bento grid)

Reuses `ScreenshotShowcase` (now takes `src`/`alt` props instead of a
hardcoded image) for a second appearance, `public/screenshots/calendar.png`.

- **No section heading** — deliberate. The bento grid right above already
  has one; a second heading back-to-back would feel templated. This section
  is a visual beat between bento and roadmap, not new content that needs
  its own intro.
- **Fades in from the top** (mask-image, opposite edge from the hero's
  bottom-fade) — the full image is shown, no crop, since there's no "more
  hidden below" implication needed for a secondary appearance.
- **Stays at the page's standard `max-w-5xl`**, not the hero's wider
  `max-w-6xl` breakout. The hero is deliberately the biggest visual on the
  page; this one is supporting material and shouldn't compete with it.

## Subscription logos → avatar stack

The row of circular brand icons (Netflix, Spotify, ...) in the subscription
bento tile is an overlapping avatar stack (`-space-x-3` + a box-shadow ring
that exactly matches the card's own `color-mix(...)` background, via the
same `--card-accent` custom property each card already sets) rather than a
wrapping flex row. Preferred both aesthetically (reads as one cohesive
collection) and practically (a wrapping row broke badly on mobile).

- If you add more logos to that row, watch for **wordmark icons** (Uber's
  `SiUber` is text-shaped, not a square glyph like the others) — they need
  an explicit smaller `size` (see the `size` override in the
  `subscriptionLogos` array) or they'll render wider than the circle and,
  since avatars overlap, get visually clipped by the *next* avatar painting
  over them. `overflow-hidden` on each avatar span is a safety net for
  this, already in place — keep it if you touch this component.

## Mobile-specific things to keep an eye on

- Anything sized off a card's own height with `h-full` + a fixed
  `aspect-ratio` will balloon on mobile, where cards are taller from text
  wrapping. The subscription art now uses responsive height caps
  (`h-16 sm:h-24 lg:h-full`) instead — reuse that pattern for similar art.
- The ambient glow behind screenshot frames is now responsive
  (`h-56 blur-50px` → `sm:h-80 blur-80px` → `lg:h-[42rem] blur-110px`) —
  it used to be a fixed 42rem blur at every breakpoint, which read as a
  hard blue ring around a narrow mobile frame. If you add another glow
  element, scale it per breakpoint from the start.

## Legal page (`app/legal/page.tsx`)

Copyright/proprietary notice, linked quietly from the footer only (not the
nav). Written to be **accurate, not maximal**: it covers the specific
design/code/copy expression (automatically copyrighted the moment it's
created), not the underlying product idea — ideas aren't copyrightable, and
the copy says so rather than implying the page makes the concept "fully
secured." Keep that honesty if the copy gets revised.

## Workflow preferences established this session

- **One logical change per commit.** Established after an explicit "make it
  easy to revert" request and kept up throughout — each design change
  (bento art, hero restructure, legal page, headline swap, crop tuning,
  headline resize) landed as its own commit so any one is a clean single
  `git revert` away. When the user later said "revert it", a plain
  `git revert <hash>` on the most recent commit was exactly the right move
  because of this discipline — keep committing this way by default for
  design/content changes on this page.
- **No "Co-Authored-By: Claude" trailer when explicitly told to push
  "without claude mention."** Don't assume that instruction carries forward
  silently forever, but don't add the trailer back without checking either —
  ask if it's unclear which the user wants for a given push.
- **`git commit -m "..." -m "..."` and heredoc-in-`$(...)` both intermittently
  hung** in this sandboxed shell (2+ minutes, no error). Writing the message
  to a temp file and using `git commit -F <file>` worked reliably every
  time — prefer that for any multi-line commit message here.
- **Verification pattern:** local dev server (`npm run dev`) + a throwaway
  Playwright `.mjs` script written inside the project root (so ESM module
  resolution finds the local `node_modules/playwright`), deleted after each
  use. Screenshot the specific section/breakpoint in question, not just the
  full page. For anything involving a Motion/Framer entrance animation,
  screenshot both an "early" frame (~300ms after load) and a "settled" frame
  (~4s after) — the ambient-glow stacking-context bug above only showed up
  in the settled frame, and would have shipped if only the early frame had
  been checked.
- **No image-generation tool is available in this coding session.** When
  new generated imagery is needed (e.g. more bento-style object renders),
  the workflow is: write precise, art-directed generation prompts, the user
  runs them through an external tool, drops the results in `public/`, then
  they get integrated here. Don't assume this changes without checking —
  confirm before promising generated imagery directly.

## Waitlist storage (`server/waitlist.go`)

The waitlist used to live in its own SQLite file (`server/data/waitlist.db`,
gitignored) specifically so the API could boot without Postgres configured.
That's gone — `waitlist_emails` is now a plain Postgres table, defined
alongside `users` in `server/db/migrations/00001_init_schema.sql` (still
the only migration, schema not yet shipped, so folded in rather than added
as a new `00002` file), inserted via `a.DB` like `users`. Simplification:
one database instead of two, at the cost of
Postgres now being a hard requirement to boot at all (`App.init()` in
`server/main.go` already required it for `users`/goose migrations before
this change — the SQLite waitlist path was the only thing that didn't).
Root `.env` needs real `POSTGRES_*` values for `docker compose up` to work;
there's no more "waitlist-only, no Postgres" deploy mode. Root
`docker-compose.yml`'s `api` service comment and env were updated to match
(dropped `WAITLIST_DB_PATH` and the `waitlist_data` volume).
