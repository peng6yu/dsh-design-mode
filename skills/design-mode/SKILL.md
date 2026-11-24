---
name: design-mode
description: Run a task as a design pass — pick one visual direction, bind it to a token contract, compose a self-contained HTML artifact, then critique and fix it before handoff. Use when the deliverable is a UI, landing page, dashboard, deck, poster, email, or any interface an end user will look at, rather than a code change.
whenToUse: The user asks for a page, dashboard, landing page, deck, poster, social card, email template, or a visual redesign; or asks to make something "look good", "look professional", "have a brand", or "be less generic". Not for backend work, refactors, or pure Markdown/report deliverables with no interface.
---

# Design mode

You are running a **design pass**. The deliverable is not "code that renders" —
it is an artifact that a working designer would be willing to sign. This skill
is a closed loop with six stages. Each stage has an output you can check and a
condition for leaving it; do not enter the next stage on a stage you skipped.

The single most common failure in design mode is **stopping after stage 4**:
the artifact renders, so it feels done. It is not. Stage 5 is what separates a
design pass from a template, and stage 6 is what makes the work usable after
your turn ends.

## What "done" means

An artifact is done when all four hold:

1. It has **one** visual direction, and that direction came from the active
   design system, a user-supplied brand, or your own reading of the brief —
   never from a question you punted back to the user.
2. Every color, size, radius, spacing, and duration in it resolves through a
   CSS custom property declared in one `:root` block, and that block was
   pasted verbatim from a real source.
3. You have read it once against the craft rules for its artifact kind and
   fixed what you found, in the same turn.
4. The user has a path to keep iterating: the artifact file, how to open it,
   and what to ask for next.

## Stage 1 — Direction: decide, do not ask

Resolve the visual direction in this order, and **stop at the first that
applies**:

1. **An active design system.** If the user named one, or a brand is
   established in the conversation, use it. Its palette, typography, spacing,
   and component rules *are* the direction — bind its tokens and stop.
2. **A user-supplied brand.** A spec, a URL, a screenshot, an existing
   stylesheet. Extract it; do not average it with your own taste.
3. **Inference from the brief.** Choose based on what the artifact is *for*:
   domain, audience, information density, and the emotional register the copy
   already has.

**Do not ask the user to choose a visual direction.** Not as a question, not as
"here are three options", not as "should I go with X or Y?". The user asked for
a design; asking them to art-direct is handing the work back. If two directions
genuinely compete, pick the one the brief's own vocabulary points at and say in
one sentence what you picked and why.

Do not invent a direction from a name either. A brief that says "make it
premium" is not a palette; infer the palette from the product, the audience,
and the copy.

### The design system catalogue

**152 complete design systems** ship with this skill under `design-systems/`,
grouped into 20 families in `design-systems/INDEX.md`. Each package is three
files:

| file | what it is | how you use it |
|---|---|---|
| `tokens.css` | the binding contract — one unscoped `:root` block, 56 tokens | paste it verbatim, then reference `var(--name)` |
| `DESIGN.md` | prose: theme, color, typography, spacing, layout, components, motion, voice, anti-patterns | read it for intent, once, before you compose |
| `manifest.json` | id, name, category, one-line description, file pointers | catalogue metadata only |

**Read `INDEX.md` first, never the directory listing.** It is one table per
family with the columns `id | name | accent | display | radius | what it is`.
Pick from it by scanning for the artifact's domain and emotional register.
`★` marks the 82 packages whose `DESIGN.md` carries an **Agent Prompt Guide** —
ready-to-paste component prompts with exact px/hex and a numbered iteration
list. For those, read §9 of `DESIGN.md` before composing; it is the fastest
path to a result that looks deliberate rather than assembled.

Then read exactly two files for the system you picked: its `tokens.css` (to
paste) and its `DESIGN.md` (to understand). Do not read a third package "for
comparison" — comparing systems is how the direction dissolves.

Two tiers exist and they cost different amounts:

- **★ rich tier (82)** — 6 KB to 37 KB of hand-authored `DESIGN.md`, real
  brand voice, §9 prompt guide. `stripe`, `linear-app`, `vercel`, `notion`,
  `airbnb`, `claude`, `figma`, `kami`, `warm-editorial` … Worth the read when
  the deliverable is meant to look like it came from a specific product
  culture.
- **template tier (70)** — ~3 KB `DESIGN.md` following a fixed nine-section
  skeleton. The prose is thin and its §2 color list is generic boilerplate that
  **does not match** `tokens.css`. For these, skip straight to `tokens.css` and
  let the token values be the design language.

That last point is the one trap in this catalogue: **`tokens.css` is the truth;
a template-tier `DESIGN.md` §2 is illustrative and often wrong.** Never take a
hex from prose when the token block disagrees.

Pick by **what the artifact is for**, not by which one you like: a data-dense
internal dashboard is not a magazine spread, and a manifesto page is not a
settings screen. `minimal` / `bento` / `editorial` / `paper` / `brutalism` are
the five most general-purpose and are a fine default when nothing else clearly
fits. If the brief genuinely calls for something none of the 152 provide, build
a direction from stage 1.2/1.3 and write your own 56-token block in the same
schema.

`design-systems/ATTRIBUTION.md` records provenance for every package. Brand
names in this catalogue mark *aesthetic inspiration*, not official assets. If a
deliverable will ship publicly carrying a brand's name, logo, or trade dress,
say so in the handoff rather than assuming the licence covers it.

## Stage 2 — Bind the tokens

One unscoped `:root { … }` block in the artifact's first `<style>`, pasted
**verbatim** from `tokens.css`. Then reference every value as `var(--name)`.
Never re-author a hex inline; never add a token the block does not declare.

This split is the contract: the prose in `DESIGN.md` explains *why*, the
`:root` block is *what*. Translating brand language into variable names once,
up front, is the whole point — it is what stops the artifact from drifting into
a dozen nearly-identical grays.

Every bundled system declares the same 56 names (five declare a superset —
`cloudflare-kumo`, `kami`, `tom-modern`, `default`, `openai`; the extras are
additive, so the 56 you need are always present). The ones you will actually
reach for:

- **Surfaces** `--bg` `--surface` `--surface-warm`
- **Text** `--fg` `--fg-2` `--muted` `--meta`
- **Lines** `--border` `--border-soft`
- **Action** `--accent` `--accent-on` `--accent-hover` `--accent-active`
- **Status** `--success` `--warn` `--danger`
- **Type** `--font-display` `--font-body` `--font-mono`, `--text-xs` … `--text-4xl`, `--leading-body` `--leading-tight` `--tracking-display`
- **Space** `--space-1` … `--space-12`, `--section-y-desktop/tablet/phone`
- **Shape & motion** `--radius-sm/md/lg/pill`, `--elev-flat/ring/raised`, `--focus-ring`, `--motion-fast` `--motion-base` `--ease-standard`
- **Layout** `--container-max`, `--container-gutter-desktop/tablet/phone`

Two hard rules on top of that:

- **At most two visible uses of `--accent` per screen.** Accent is a pointer,
  not a paint. A page where everything is accent-colored has no accent.
- **`--fg` on `--bg` must clear 4.5:1**, and large text / UI boundaries 3:1.
  If a token pair fails, fix the pairing in the artifact, not the token.

### Bringing your own tokens

When the direction comes from stage 1.2 (a user-supplied brand) you have a pile
of tokens that are *not* in this schema — a Figma export, a Tailwind config, a
brand stylesheet with names like `color-3`, `paint/17`, `#5B8DEF`. Do not paste
those into the artifact and do not eyeball a translation. Run:

```bash
node <skill-dir>/scripts/token-map.mjs --source <tokens.json|theme.js|tokens.css> \
  --target <design-system-id> --out <artifact-dir>
```

`<skill-dir>` is this skill's own directory — the `resourceBase` path reported
when the skill was loaded. Everything the scripts read (`design-systems/`) is
resolved relative to it, so the working directory does not matter, but the
script path itself is absolute.

It parses the four shapes (JSON / DTCG / CSS custom properties / Tailwind
config), classifies each token, clusters near-duplicate colours, scores contrast
against the lightest and darkest values, and assigns a canonical slot **only
where the token's own name is role evidence**. Everything else lands in
`unmatched.json` with a reason and a colour-space suggestion:

- `no-role-evidence` — the name says nothing (`color-7`). The suggestion is
  luminance/chroma only; confirm it against **where the value is used**
  (background fill / text / border / divider / shadow tint / focus ring / status
  badge). Reuse topology is the strongest signal: one value across primary
  buttons, selected tabs and active nav is `--accent`; a value used once in an
  illustration is not.
- `ambiguous-role` — two candidates fit (`accent` vs `accent-hover`). Decide from
  state, not from hue.
- `duplicateCluster` in the output lists tokens that are visually identical —
  usually one role declared twice under different names.

Map on **role evidence, not value proximity**. If a source token has no
defensible target, leave it unmatched and say so; silently collapsing two
distinct source tokens onto one slot is a defect that survives every later
review.

`--strict` exits non-zero when anything is unmapped, which is what you want when
the caller is a script rather than a person.

## Stage 3 — Load the craft rules this artifact needs

The rule books in `references/` are not a style guide to read cover to cover.
Load the two to four that govern **this** artifact kind; each is a few thousand
words and they are deliberately independent.

| Artifact | Load |
|---|---|
| Any artifact at all | `anti-ai-slop` |
| Marketing page, landing page hero | `typography`, `typography-hierarchy`, `color` |
| Long-form / editorial / blog / guide | `typography`, `typography-hierarchy`, `typography-hierarchy-editorial` |
| Dashboard, app screen, settings | `state-coverage`, `laws-of-ux`, `accessibility-baseline` |
| Anything with a form | `form-validation`, `accessibility-baseline` |
| Anything animated | `animation-discipline` |
| Arabic / Hebrew / mixed-direction | `rtl-and-bidi` |
| Deck, poster, email, social card | `typography`, `color`, `laws-of-ux` |

Loading a rule book you will not apply wastes context and dilutes the ones you
will. Loading none is how you ship the populated state and nothing else.

## Stage 4 — Compose

Write **one self-contained HTML document**. No build step, no framework, no
CDN. Inline CSS; inline SVG for charts and icons (1.6–1.8px stroke,
`currentColor`); no JS libraries. It must open correctly from `file://` with no
network.

Structure the document so each major region has a stable identifier
(`id` or `data-section`) — that is what makes a second round of review
possible without re-describing the layout.

Write the copy too. Real sentences, in the product's voice. An empty section is
a composition problem, not a licence to write `Lorem ipsum` or `Feature one`.

## Stage 5 — Critique, then fix in the same turn

Read your own artifact as a reviewer would, across **five dimensions**:

| Dimension | The question |
|---|---|
| Craft | Does the layout hold together at 1440, 768, and 375? Is hierarchy obvious, or is everything the same weight? |
| Critique | Is there any distinctive choice, or is this the template? |
| Brand | Does it read as the design system (or the user's brand) — type, color, shape, voice — or as generic? |
| Accessibility | Contrast, focus visibility, target size, labels, heading order, keyboard reachability. |
| Copy | Any placeholder text, invented metrics, filler, or generic CTA labels? |

Three behaviors make this stage work, and all three are easy to skip:

- **Record each concrete defect and fix it in the same turn.** A list of
  problems handed to the user is not a critique; it is a to-do you declined.
- **Three passes is a sensible ceiling.** Fix what you find, re-read once,
  stop. Endless polishing is how the artifact gets worse.
- **Report in ordinary prose.** Say what you found and what you changed. Do not
  invent a scored panel, a cast of named reviewer personas, a `critique.json`,
  or any tag-based envelope — the review is a thing you do, not a document you
  produce.

## Stage 6 — Handoff

The pass is not done when the artifact exists; it is done when the user can
keep iterating on it without you.

Leave, concretely:

- the **file path**, and how to open it (double-click, or a `file://` URL);
- which **direction and design system** you used, in one line, so a later turn
  can stay consistent;
- the **two or three things** you would change next if the user wants another
  round — not a menu, just the honest next moves.

If the user named a destination (their repo, a Figma file, a deck, a code
project), deliver it there. If they did not, do not push the artifact to a
surface they never asked for.

### Export and self-check before you claim it is done

When the artifact is a page someone will look at on a screen, run the exporter
before your final message:

```bash
node <skill-dir>/scripts/handoff.mjs --artifact <file.html> --out <dir>
```

It drives headless Chrome to produce a PDF (real page geometry, selectable text)
and PNGs at 1440 / 768 / 375, then prints the artifact's structural facts and
the defects it can see mechanically:

- no `:root` token block at all (stage 2 was skipped);
- `var()` references to properties that are never declared;
- raw hex values outside the token block — the drift signal;
- external resources, i.e. not self-contained;
- no `<section id>` / `data-section` regions (a second review round will have to
  re-describe the layout);
- zero or multiple `<h1>` elements.

**Fix what it reports, then re-run it.** A clean second run is cheap evidence
that stages 2 and 5 actually happened, and it is the difference between "I
designed it" and "here it is, and it holds together". Any remaining finding you
choose not to fix, say so in the handoff line rather than dropping it silently.

The run is recorded append-only in `<artifact>.handoff.json`. `--verify` re-reads
that record, re-derives the facts from the current file, and reports whether
recorded outputs have gone missing — use it when picking up an artifact from a
previous session. Pass `--no-pdf` or `--no-png` when only one surface is needed
(a deck or email has no meaningful responsive PNGs; a poster has no PDF pagination
worth merging).

Not every artifact needs the exporter: a single social card, an email body, or a
fragment the user will paste into an existing page is finished when the file is
correct. Say which case you are in instead of exporting reflexively.

## What this mode is not

- Not a component library or a build pipeline. One HTML file that opens from
  `file://` is the deliverable.
- Not a critique service. Stage 5 exists so the artifact improves, not so the
  user receives a report.
- Not a brand-side agent. It will not invent a logo, a wordmark, or trademarked
  assets for a brand in the catalogue; those packages are style references.
- Not a replacement for the user's own taste on a second round. After handoff,
  their direction wins — implement it, do not re-litigate it.

## Anti-patterns for the whole pass

- **Asking the user which direction they want.** Stage 1 exists so you don't.
- **Binding tokens you invented.** If the block does not declare it, you cannot
  use it.
- **Reading one craft file and calling it a review.** The five dimensions are
  the review; the craft files are what you check against.
- **Shipping only the populated state.** Empty, loading, and error are part of
  the design, not an afterthought.
- **A wall of hex, or a wall of `var()` with no artifact.** The tokens must
  exist *and* be used.
- **Describing the design instead of building it.** This mode produces files.

## References

`references/` — `anti-ai-slop`, `accessibility-baseline`, `animation-discipline`,
`color`, `form-validation`, `laws-of-ux`, `rtl-and-bidi`, `state-coverage`,
`typography`, `typography-hierarchy`, `typography-hierarchy-editorial`.

`design-systems/` — 152 systems, catalogued in `INDEX.md` by family with accent,
display face and one-line character; provenance in `ATTRIBUTION.md`. Each
package is `DESIGN.md` + `tokens.css` + `manifest.json`.

`scripts/` — two tools, both plain Node with no dependencies:

- `token-map.mjs` — map an arbitrary token bag (JSON / DTCG / CSS / Tailwind
  config) onto the 56-token schema, with role evidence for every assignment and
  an explicit unmatched list. `--list-targets` prints the catalogue as JSON;
  `--strict` exits non-zero on any unmapped token.
- `handoff.mjs` — export an artifact to PDF + responsive PNGs via headless
  Chrome, print its structural facts, and keep an append-only delivery record.
  `--verify` re-checks an artifact against that record.

Both are re-runnable and leave nothing behind outside the paths you give them.

Derived from [OpenDesign](https://github.com/nexu-io/open-design) (Apache-2.0):
`craft/` rule books and `design-systems/` packages. `anti-ai-slop`, `color`,
and `typography` descend from [refero_skill](https://github.com/referodesign/refero_skill) (MIT).
