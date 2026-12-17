---
version: alpha
name: Litloft
description: Warm, photography-forward design system for Litloft media browser. Next.js 16 + Tailwind CSS v4, Japanese-first typography.
colors:
  primary: "#211922"
  secondary: "#62625b"
  accent: "#d63031"
  accent-hover: "#b52425"
  accent-teal: "#103c25"
  accent-amber: "#78350f"
  danger: "#9e0a0a"
  sand: "#e5e5e0"
  sand-hover: "#d5d5d0"
  warm-light: "#e0e0d9"
  warm-silver: "#91918c"
  surface: "#ffffff"
  surface-elevated: "#f6f6f3"
  dark-surface: "#33332e"
  focus-ring: "#435ee5"
  highlight-bg: "#fff8c5"
  graph-cat-1: "#d63031"
  graph-cat-2: "#1f7a5a"
  graph-cat-3: "#c2740a"
  graph-cat-4: "#8e4585"
  graph-cat-5: "#7c7a45"
  graph-cat-6: "#3f6fa3"
typography:
  body:
    fontFamily: system-ui
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  h1:
    fontFamily: system-ui
    fontWeight: 700
    lineHeight: 1.35
  h2:
    fontFamily: system-ui
    fontWeight: 700
    lineHeight: 1.4
  h3:
    fontFamily: system-ui
    fontWeight: 650
    lineHeight: 1.45
  caption:
    fontFamily: system-ui
    fontSize: 12px
    fontWeight: 400
  section-header:
    fontFamily: system-ui
    fontSize: 11px
    fontWeight: 600
  prose-body:
    fontFamily: system-ui
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.625
  prose-h1:
    fontFamily: system-ui
    fontSize: 1.75em
    fontWeight: 700
    lineHeight: 1.35
  prose-h2:
    fontFamily: system-ui
    fontSize: 1.35em
    fontWeight: 700
    lineHeight: 1.4
  prose-h3:
    fontFamily: system-ui
    fontSize: 1.15em
    fontWeight: 650
    lineHeight: 1.45
rounded:
  full: 9999px
  lg: 16px
  md: 12px
  sm: 8px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#ffffff"
    rounded: "{rounded.lg}"
    padding: 12px
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.sand}"
    textColor: "{colors.primary}"
    rounded: "{rounded.lg}"
  button-secondary-hover:
    backgroundColor: "{colors.sand-hover}"
  button-danger:
    textColor: "{colors.danger}"
    rounded: "{rounded.lg}"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.md}"
  input:
    rounded: "{rounded.lg}"
  input-focus:
    outlineColor: "{colors.focus-ring}"
  modal:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
  circle-button:
    backgroundColor: "{colors.warm-light}"
    rounded: "{rounded.full}"
  card-hover:
    backgroundColor: "{colors.surface-elevated}"
  tag-confirmed:
    backgroundColor: "{colors.accent-teal}"
    textColor: "#ffffff"
    rounded: "{rounded.full}"
  tag-pending:
    backgroundColor: "{colors.accent-amber}"
    rounded: "{rounded.full}"
  text-muted:
    textColor: "{colors.secondary}"
  text-silver:
    textColor: "{colors.warm-silver}"
  highlight:
    backgroundColor: "{colors.highlight-bg}"
  dark-panel:
    backgroundColor: "{colors.dark-surface}"
---

# Litloft Design System

> Warm, photography-forward design system for Litloft.
> Stack: Next.js 16, Tailwind CSS v4.
> Japanese typography: jp-ui-contracts base + saas profile.

---

## 0. Metadata

| Key | Value |
|---|---|
| Locale | `ja-JP` |
| Profile | saas (media browser) |
| Theme | Light / Dark / System |
| CSS | Tailwind CSS v4 + CSS Custom Properties |
| Font | System-UI with CJK fallback stack |

This document holds the design system: tokens, the rules for using them, and
the reasons behind those rules. It changes when a new kind of UI arrives or the
design is renewed. How a component implements a rule is the code's business and
is not written here.

---

## 1. Visual Theme

A **warm white canvas** with **coral red** as the single brand accent — flat,
minimal, photography-forward: generous border-radius, depth without shadows.

**Light**: white canvas, plum black text, coral red accent.
**Dark**: neutral near-black (`#131312`) with bright coral (`#e85d5e`) — the
same faint warmth as the light greys, coral the only hue.

---

## 2. Color System

### 2.1 CSS Custom Properties

Tokens are exposed as Tailwind utility classes via `@theme inline` (e.g.
`bg-accent`, `text-text-muted`).

`--danger-bg` and `--kbd-shadow` are used only by rules inside the stylesheet and
have no utility. Tailwind v4 emits nothing for an unknown utility, silently, so
for an error surface in markup use `bg-danger/15`.

#### Light mode (`:root`, `[data-theme="light"]`)

| Token | Value | Usage |
|---|---|---|
| `--bg-primary` | `#ffffff` | Page background |
| `--bg-card` | `#ffffff` | Card background |
| `--bg-elevated` | `#f6f6f3` | Elevated surface (toolbars, etc.) |
| `--bg-sidebar` | `#ffffff` | Sidebar background |
| `--bg-border` | `rgba(145,145,140,0.2)` | Borders and dividers |
| `--text-primary` | `#211922` | Primary text (plum black) |
| `--text-muted` | `#62625b` | Secondary text (olive gray) |
| `--accent` | `#d63031` | Brand accent (coral red) |
| `--accent-hover` | `#b52425` | Accent hover state |
| `--accent-cta` | `#d63031` | CTA button (same as accent) |
| `--accent-teal` | `#103c25` | Success / accepted state |
| `--accent-amber` | `#78350f` | AI-generated / suggestion pending state |
| `--player-indicator` | `var(--accent)` | Player progress indicator (played range and knob) |
| `--player-indicator-track` | `rgba(112,112,112,0.85)` | Grey behind the indicator where no scrim carries it |
| `--sand` | `#e5e5e0` | Secondary button background (warm sand) |
| `--sand-hover` | `#d5d5d0` | Sand hover state |
| `--warm-light` | `#e0e0d9` | Circle buttons, subtle badge backgrounds |
| `--warm-silver` | `#91918c` | Borders, disabled text (warm silver) |
| `--dark-surface` | `#33332e` | Dark section backgrounds |
| `--focus-ring` | `#435ee5` | Focus ring (blue) |
| `--danger` | `#9e0a0a` | Danger / error color |
| `--danger-bg` | `rgba(230,0,35,0.08)` | Error background |
| `--highlight-bg` | `#fff8c5` | `<mark>` highlight background (warm butter) |
| `--mark-bg` | `#dff0cf` | Persistent highlight background (soft green) |
| `--kbd-shadow` | `inset 0 -1px 0 #b8c0c8` | `<kbd>` bottom bevel |

#### Dark mode (`[data-theme="dark"]`)

| Token | Value | Notes |
|---|---|---|
| `--bg-primary` | `#131312` | Neutral near-black |
| `--bg-card` | `#1c1c1b` | Slightly lighter neutral |
| `--bg-elevated` | `#272725` | Elevated surface |
| `--bg-sidebar` | `#131312` | Same as bg-primary |
| `--bg-border` | `rgba(255,255,255,0.08)` | White translucent border |
| `--text-primary` | `#eeeeea` | Warm off-white text |
| `--text-muted` | `#a5a59f` | Muted warm grey text |
| `--accent` | `#e85d5e` | Bright coral |
| `--accent-hover` | `#f07070` | Lighter coral |
| `--accent-teal` | `#4caf80` | Bright green |
| `--accent-amber` | `#f4c674` | Warm honey |
| `--player-indicator` | `#ffffff` | White rather than coral: the indicator is read against the picture |
| `--sand` | `#2f2f2c` | Dark neutral |
| `--sand-hover` | `#3a3a37` | Dark neutral hover |
| `--warm-light` | `#2f2f2c` | Same as sand |
| `--warm-silver` | `#8a8a84` | Muted warm grey-silver |
| `--dark-surface` | `#0b0b0a` | Deepest surface |
| `--focus-ring` | `#617bff` | Bright blue |
| `--danger` | `#ff8a8a` | Bright coral error |
| `--danger-bg` | `rgba(255,45,66,0.12)` | Error background |
| `--highlight-bg` | `rgba(244,198,116,0.55)` | Mark highlight, lifted to read against the dark canvas |
| `--mark-bg` | `rgba(126,200,126,0.32)` | Persistent highlight, translucent over the dark canvas |
| `--kbd-shadow` | `inset 0 -1px 0 rgba(255,255,255,0.2)` | `<kbd>` bottom bevel |

#### System preference

There is no `[data-theme="system"]`. A stored `system` is resolved to `light` or
`dark` before first paint (§8); only those two are ever written.

### 2.2 Color Usage Rules

- **`--accent`**: primary CTAs and brand highlights only.
- **One accent *fill* per screen.** At rest, at most one control carries
  `bg-accent` (or `bg-accent-cta`) as a background. Which action gets it depends
  on what the screen is for — Add on a folder, Play on a collection; a screen
  with no such action spends none. Every other control is `secondary`, `ghost`,
  or bordered. Only fills count: `bg-accent/10` behind a hovered row, a hover
  state and a `border-accent` selected state do not.
- **`--sand`**: secondary button backgrounds, tags, mid-tone surfaces.
- **`--accent-teal`**: success / accepted state (e.g. a confirmed tag).
- **`--accent-amber`**: AI-generated / suggestion-pending state. Pair with a
  dashed border. Not a brand accent.
- **`--danger`**: errors, deletions, destructive actions. Not `--accent` red.
- **`--text-muted`**: keep contrast readable; do not reduce opacity beyond
  legibility.
- Never rely on colour alone to convey state — pair with an icon or text.
- **`<mark>`'s UA default is reset globally** so utilities apply to it; inside
  `.markdown-body`, `--highlight-bg` wins. The reset lives in `@layer base`: an
  unlayered rule beats every utility regardless of specificity.
- **A search or citation highlight outside `.markdown-body` uses `bg-highlight-bg`.**
- **A saved highlight uses `--mark-bg`, never `--highlight-bg`.** Green
  separates the viewer's own mark from a find match or an Ask citation, which
  keep the butter tone. On a PDF text layer it is drawn at reduced alpha, as
  find marks are, so the word on the canvas underneath stays visible. The mark
  carries no padding, because a saved highlight must not move the text it sits
  behind.

### 2.3 Wiki-link classes

Three classes for `[[X]]`-style wiki-links, each reusing an existing token.

| Class | Element | Color token | Usage |
|---|---|---|---|
| `wiki-link wiki-resolved` | `<a>` | `--accent` (canonical in-app prose link red) | Resolved to a single note. Hover `--accent-hover`. |
| `wiki-link wiki-unresolved` | `<span>` | `--text-muted` | Target not found. A dashed underline says "could become a link". |
| `wiki-link wiki-ambiguous` | `<span>` | `--accent-amber` | Matched more than one note; `title` carries the candidate count. |

Always pair the class with the marker icon or underline, so the state survives for
readers with colour-vision deficiencies.

### 2.4 Chart-only Categorical Scale

`--graph-cat-1` … `--graph-cat-6` is a **qualitative data-visualization scale**,
not part of the brand palette. The semantic accents cannot serve that role:
`--accent-teal` and `--accent-amber` are deep colours built to sit *behind* text
at low opacity, so as solid small fills they collapse into dark blobs.

| Token | Light | Dark | Role hint |
|---|---|---|---|
| `--graph-cat-1` | `#d63031` | `#e85d5e` | coral |
| `--graph-cat-2` | `#1f7a5a` | `#4caf80` | green |
| `--graph-cat-3` | `#c2740a` | `#f0a847` | ochre / honey |
| `--graph-cat-4` | `#8e4585` | `#c98bc0` | plum / orchid |
| `--graph-cat-5` | `#7c7a45` | `#bdb869` | olive |
| `--graph-cat-6` | `#3f6fa3` | `#7fa6d4` | dusty blue |

- **Chart surfaces only** — graph nodes, legend swatches, chart segments. Never
  for buttons, links, text, borders, or any brand/UI affordance.
- Derive faint fills with `color-mix(… 16-18%, transparent)`; never hand-pick a
  separate light tint.
- Out-of-scale buckets use `--text-muted`, not a 7th hue.
- Selection / focus / search-match highlight is `--accent`, independent of this
  scale.
- This scale is §9's sole sanctioned exception to "no additional brand colors".

### 2.5 Description timestamp links

Timestamps in a media description are inline buttons that seek the player. They
reuse §2.3's prose-link `--accent`.

| State | Color token | Usage |
|---|---|---|
| default | `--accent`, hover `--accent-hover` | A timestamp the player can seek to. |
| disabled | inherits the paragraph | No player to seek. |

- **Do not dim the disabled state.** A timestamp that will never do anything must
  read as the prose it sits in.
- The button carries no font utility, so it inherits the paragraph's size.

---

## 3. Typography

### 3.1 Font Stack

```css
--font-sans: -apple-system, system-ui, "Segoe UI", Roboto, "Oxygen-Sans",
  "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", Ubuntu, Cantarell,
  "Fira Sans", "Droid Sans", "Helvetica Neue", Helvetica,
  "ヒラギノ角ゴ Pro W3", メイリオ, Meiryo, "ＭＳ Ｐゴシック", Arial, sans-serif;
```

Japanese fonts are listed explicitly — do not leave Japanese rendering to browser
defaults.

### 3.2 Type Scale

| Role | Size | Weight | Line Height | Notes |
|---|---|---|---|---|
| Body | inherited (16px base) | 400 | 1.6 | Body default |
| H1 | `text-2xl` (24px) | 700 | 1.35 (`:lang(ja)`) | The page's subject. One per page — see §6 "Page Header" |
| H2 | `text-lg` (18px) | 700 | 1.40 (`:lang(ja)`) | A region within the page |
| H3 | `text-sm` (14px) | 600–700 | 1.45 (`:lang(ja)`) | A label inside a region |
| Caption / Label | 11–12px | 400–500 | — | Nav auxiliary labels |
| Section header | 11px | 600 | — | See §6 "Section Header Labels" |

This is the scale for **chrome** — headings that name regions of the interface.
Long-form prose has its own scale in §3.3, in `em`, which is why H3 here is smaller
than body text while `.markdown-body h3` is larger: one labels a box, the other is
a heading inside a text.

**Text read for its content is set at the body size.** A sentence or more that the
viewer reads for what it says — a comment, a summary, a description, a quoted
passage, a question they wrote, a one-sentence summary included — is `text-base`
(16px), `leading-relaxed` (1.625), `text-text-primary`, at every width. Labels,
metadata, controls, status, empty and error lines, and clamped excerpts that only
mark where something matched stay at 14px or smaller. Lists used to jump to a place
(transcript rows, Find-in-file matches) and monospace text (plain-text files,
Markdown source) keep their density. A field the viewer types such text into is
`text-base` too; its line height follows §3.5.

### 3.3 Long-form Prose (MarkdownPreview / "reading-A")

Applies wherever `.markdown-body` renders. Keep these values identical across
those surfaces.

| Element | Size | Weight | Line Height | Margin (top/bottom) |
|---|---|---|---|---|
| Body | 16px (inherited) | 400 | 1.625 | `0 0 1em` |
| h1 | 1.75em | 700 | 1.35 | `1.8em / 0.55em` |
| h2 | 1.35em | 700 | 1.4 | `1.6em / 0.5em` |
| h3 | 1.15em | 650 | 1.45 | `1.4em / 0.4em` |
| h4 | 1.03em | 650 | 1.45 | `1.2em / 0.35em` |
| Inline `code` | 0.85em | — | — | — |
| `pre` / code block | 0.85em | — | 1.6 | `1em 0 1.15em` |

- `blockquote`, `pre`, `img` and fenced code blocks all use **12px radius** (§5
  card radius — one "long-form content block" family).
- **The code viewer's line numbers are generated content**, never text. The
  block reserves a `--code-gutter` column in its left padding and each line's
  `::before` is pulled back into it by a negative margin of the same width, so
  a wrapped line continues under the code rather than under its own number.
  Text, not a number, is what a selection and a citation search may read out of
  that block; a number written as a text node would land in both.
- `blockquote`: `border-left: 3px solid var(--accent)`, `background:
  var(--bg-elevated)`, radius `0 12px 12px 0`.
- The first and last block drop their outer margins, so they never paint a gutter
  against their host.
- **Consecutive images form a row**: images with no blank line between them sit in
  one wrapping row at a fixed height (200px desktop, 120px on mobile). A single
  image keeps the plain `img` rule.

### 3.4 Reading Measure

Long-form prose on a reading surface is capped at **860px**. Embedded prose drops
the cap and takes its parent's width. Do not hard-code a max-width at a call site.

### 3.5 Japanese Typography Rules (jp-ui-contracts)

```css
html:lang(ja) {
  line-break: strict;
  word-break: normal;
  overflow-wrap: anywhere;
  font-kerning: auto;
  font-feature-settings: normal;
  text-autospace: normal; /* progressive enhancement */
}

p, li, dd {
  line-break: strict;
  word-break: normal;
  overflow-wrap: anywhere;
}

/* Headings: natural phrase-based wrapping */
:lang(ja) h1, :lang(ja) h2, :lang(ja) h3, :lang(ja) h4 {
  word-break: auto-phrase;
  overflow-wrap: anywhere;
}

/* Form elements: separate density from body text */
:lang(ja) input, :lang(ja) textarea, :lang(ja) select {
  line-height: 1.5;
}
```

An **in-place edit field** — no border and no background of its own, drawn in the
same box as the text it replaces — is the exception: it takes the text's line height
with `!leading-relaxed`, so the block keeps its height when editing starts. The
rule above is unlayered and beats a plain Tailwind utility.

**Prohibited:**

- `word-break: break-all` globally on body text or UI labels. For machine-like
  strings (logs, hashes, paths, URLs) use the `break-anywhere` utility.
- `letter-spacing` beyond `0.02em` on body text without strong justification.
- `tracking-wider` (`0.05em`) on any element that renders i18n text.

**Allowed:**

- `uppercase tracking-wider` on hardcoded English-only labels.
- `break-anywhere` on machine-like strings.

### 3.6 List row measure

A listing row's **contents** are capped at `60rem` (960px), `max-w-list-row`.

- **The cap is on the contents, not on the row.** The hover band and click target
  still span the listing.
- **Why**: on a wide screen the title and the right-pinned size and date sit far
  enough apart that the eye has to travel to pair them.
- It is not §3.4's reading measure and not §8.5's thresholds; each answers a
  different question. Do not merge them.

### 3.7 Fitted page measure

A page image fitted to width or to page is capped at **900px** before the reader's
own zoom. The cap decides where fitting stops, not how large a page the reader may
ask for. It does not apply to actual size, whose whole promise is the page's real
size.

### 3.8 Page column measure

A page's header and content share one column, capped at one of four widths:

| Token | Cap | For |
|---|---|---|
| `full` | none | grids and listings that use the whole pane |
| `max-w-wide` | `72rem` | card rails and browsers that stop reading well wider |
| `max-w-list-row` | `60rem` | a column of list rows (§3.6) |
| `max-w-reading` | `48rem` | prose and a conversation |

- **Header and content take the same cap.** A header wider than its content puts
  the title away from what it names.

---

## 4. Depth & Elevation

| Level | Treatment | Usage |
|---|---|---|
| 0 (Flat) | No shadow | Buttons, inline chrome, dense list rows |
| 1 (Card resting) | `shadow-card` token only | Media cards, mini-player, mid-page floating affordances |
| 2 (Elevated surface) | `bg-bg-elevated` surface shift | Toolbars, sub-panels, banners |
| 3 (Overlay) | `shadow-lg` + `bg-bg-card` | Modals, dropdowns, context menus, command bars |

Depth comes first from surface colour and border-radius. Shadow is allowed only
as a **single resting elevation** on media-bearing cards (Level 1) and as a
**minimal overlay shadow** on dialogs and dropdowns (Level 3).

**Forbidden:**

- **Hover-shadow expansion** — hover changes the surface colour, never the
  shadow.
- **Decorative large-offset shadows** — `shadow-2xl`, custom
  `shadow-[0_8px_40px_*]`, or any shadow with blur ≥ 24px / opacity ≥ 0.2.
- **Stacked shadow + ring** to fake depth.
- **Shadows on flat-surface components** — sidebars, properties panels, markdown
  blocks, inline chips and ghost buttons stay Level 0.

**`--shadow-card` (Level 1)**: light `0 1px 2px rgba(33, 25, 34, 0.04), 0 1px 3px
rgba(33, 25, 34, 0.04)`; dark `0 1px 2px rgba(0, 0, 0, 0.35), 0 1px 3px rgba(0,
0, 0, 0.25)`. Use the `shadow-card` utility; never handroll a card shadow.

---

## 5. Border Radius Scale

| Class | Value | Usage |
|---|---|---|
| `rounded-full` | 9999px | Avatars, circle buttons, filter pills |
| `rounded-2xl` | 16px | **Standard** — buttons, inputs, modals, badges |
| `rounded-xl` | 12px | Cards, containers, sub-panels |
| `rounded-lg` | 8px | Small elements inside icon containers only |

- Do not expose less than 12px border-radius on outer surfaces.
- Do not use `scale()` transforms on hover — keep the cards' static weight.

**Exception — mobile media frames**: the primary playback frame renders
edge-to-edge with **0px radius on mobile** (`<md`) to maximize the viewable frame;
desktop keeps `rounded-xl`. Not thumbnails or cards listing media.

**Document viewers on the file page** (PDF, EPUB) are edge-to-edge with 0px
radius at **every** width: the page's desk or the book's own margins are the
space around the content, so a gutter and a card around them would be a second
frame. On the collection route, where nothing bleeds them, they stay cards.

---

## 6. Component Styling

### Buttons

| Variant | Background | Text | Hover | Radius |
|---|---|---|---|---|
| Primary (CTA) | `bg-accent` | `text-white` | `bg-accent-hover` | `rounded-2xl` |
| Secondary (Sand) | `bg-sand` | `text-text-primary` | `bg-sand-hover` | `rounded-2xl` |
| Danger | transparent | `text-danger` | `bg-danger/10` | `rounded-2xl` |
| Ghost | transparent | inherited | — | `rounded-2xl` |
| Circle Action | `bg-warm-light` | inherited | — | `rounded-full` |
| **Disabled (every variant)** | `bg-sand` | `text-warm-silver` | `cursor-not-allowed` | — |

- Padding is at least `px-4 py-2` — Japanese labels need the room.
- **The default variant is secondary**, so leaving it unspecified never spends the
  screen's one accent fill (§2.2).
- **A disabled button drops its enabled background rather than fading it.** A
  disabled control still wearing `bg-accent` reads as the page's call to action.
  Do not use `disabled:opacity-*`: transparency dims a control without changing
  what it says, and the contrast loss lands on the label.
- **Hover never repaints a disabled button.**
- **A labelled button is sized by padding, never by a fixed height**, so a wrapping
  Japanese label grows it instead of being clipped. An icon-only button is a fixed
  32px square and must carry an entity-specific accessible name ("Delete Q1
  notes", not "Delete").
- **Every button reaches a 44px touch target on a coarse pointer** (§Row Actions).
  On a fine pointer each keeps its own size.
- **A destination is a link; only an action is a button.** A link may wear the
  button look.

### Page Header

One header for every screen with a subject, in up to four rows:

| Row | Holds |
|---|---|
| Trail | a small navigation control at the leading edge, and the breadcrumb |
| Subject | icon, title (`<h1>` at the §3.2 size), scope line, actions |
| Tabs | the screen's tabs, if any |
| Actions | an app header's remaining controls on a phone, after the tabs |

- **The subject is named once**: by the breadcrumb's last segment or by a title,
  never both.
- **The scope line** (counts, duration, state, drive name) sits under the title;
  with no title it joins the trail.
- The leading control stays in the same place across the screen's modes.
- **The title does not move between screens a sidebar row opens.** The same space
  sits above every header, and such a screen's top level has no trail.
- **A file page has no page header.** Its trail and its kind's controls are drawn
  in the app header's one row, and so is — at wide, where the page has an
  inspector — its inspector toggle, at that row's right end past the profile
  button (§Header): the app header is already that screen's toolbar, and a second
  bar under it costs a phone about half of a 16:9 video's height.
- **Controls that change the layout belong to the app toolbar, not the page
  header.** The tree toggle sits beside the menu button, the same size at the same
  height, so it stays put whichever page or file is open. A phone's file page does
  not show it: the tree has no width beside a file there, so the button would
  change nothing.
- **The header is as wide as the content under it** (§3.8), and starts at the
  content's left edge.
- **A file page's trail starts at whichever is further right**: 16px inside the
  content's box (or its own padding, where that is larger) — the right pane on the
  canonical route, the centred column on the collection route — the fixed menu and
  tree buttons' right edge plus 12px, or the header's own left end plus 16px. The
  buttons overlap the header's left end, so a trail under them would be unreadable;
  the right pane has no padding, so its edge is the tree's or an inline sidebar's
  border, and the trail keeps the 16px from it that the header's controls keep from
  its right end.
- **The fixed menu and tree buttons sit on the header's centre line**, as do the
  header's controls and a file page's trail, so the row reads as one line.
  While the tree pane animates its width the trail may arrive at the new edge when
  the animation ends.
- **The icon and title are the sidebar row's.** The icon sits in a tile beside the
  title and the scope line.
- **The scope line is the drive and the screen's count.** An unknown count shows
  the drive alone, never `0`.
- **The primary action ends the subject row.**
- **The search results page's subject is an editable query field.** It takes the
  title's place in the subject row and has that row to itself; the heading
  「検索: "…"」 becomes a visually hidden `<h1>` so the page still has one. The
  field is a §Inputs field. Under it sit the chips: the URL's `type` as a chip
  first, then the operator chips, then 「＋ 条件」; on a Smart Collection whose
  conditions differ from the saved ones, a secondary 「上書き保存」 button sits
  at that row's right end. Under the chips, one results bar
  holds the Files / Passages switch, Scene search, the count, View, Sort and `…`.
  Save as Smart Collection is not a primary action: it lives in `…`.
- **An app header's Target ends the scope line below 640px.** The title row keeps only
  the icon tile and the title, so a title that runs long is cut by the viewport rather
  than by a control beside it; the Target sits at the end of the scope line, beside the
  count it narrows. The page's other actions — a shelf page's sort menu — take a row of
  their own, the header's last, after the tabs and right-aligned, so they sit directly
  above the content they order. At 640px and wider both return to the title row's end,
  actions and then the Target. A short line gives up the drive name first (the sidebar
  already names the drive), then part of the Target's name.
- **A quiet control states a value without competing for the eye.** No fill and no
  border: a leading icon, the value in muted text at the scope line's size, and a
  trailing chevron. It takes the elevated surface on hover where the device can hover,
  and while its menu is open; on a coarse pointer it keeps a 44px touch target. The
  control's own word is not drawn — the value says what it holds — while its accessible
  name still states the word and the value.

### Image query chip

When the results page is a search by an image, the query field's leading edge
holds the picture: a 28 × 28 `rounded-lg object-cover` image, the label 「画像」
in `text-xs font-semibold`, and a small round ✕ `hover:bg-bg-elevated` button,
inside a `bg-sand rounded-full` chip (§Editable Tag Chips). The field is
otherwise empty and editable. The image button sits at the field's trailing
edge on `sm` and wider; below `sm` the 「画像で探す」 pill sits in the row under
the field. Nothing in this view uses an accent fill.

### Tabs

**Underline tabs, and only underline tabs.** Selected `border-accent font-semibold
text-text-primary`; unselected `border-transparent text-text-muted`. Both carry
`border-b-2`, so selection moves nothing.

- **A row that navigates is not a tablist.** Links get `aria-current="page"`; a
  tablist gets `aria-selected`. Never both.
- Tabs reach the 44px floor on a coarse pointer.

### Selected-state controls (segmented toggles, tabs)

A control that says **which of N equal options you are in** marks the selected one
with a **border in the accent colour**, never a fill.

- A fill would spend §2.2's one accent on a state indicator.
- **No surface token can carry this selection**: `--bg-card` and `--bg-primary`
  are both white in the light theme. The accent border clears WCAG 1.4.11's 3 : 1.
- **Unselected controls carry `border-transparent`**, so nothing shifts on
  selection.
- **The workbench's panel toggles are the exception**: they are a row of independent
  on/off pills, not one of N options, so the off state keeps a neutral
  `--bg-border` border so each still reads as a control. Both states use a 1px
  border, so nothing shifts.
- **On a crowded bar, prefer a labelled menu** (`View: List view`). A border says
  which option is on but not what the options are.
- **A set of options side by side is `SegmentedControl`**: an outlined
  `rounded-2xl` group with no fill, `rounded-xl` segments inside it, the selected
  one carrying the accent border. Text segments share the group's width; icon
  segments are the 32px icon box. On a coarse pointer text segments are 44px
  tall, and icon segments 44px wide with the height made up by an overhang, so
  a toolbar row does not grow.

### Cards

- Radius `rounded-xl` (12px); background `bg-bg-card`.
- `shadow-card` resting only on media-bearing cards; dense list rows and inline
  cards stay flat.
- Hover changes the surface colour only. **Never expand or darken the shadow on
  hover, and never use `scale()`.**
- **A card's name clamps to two lines where it clamps at all.** A one-line
  `truncate` is also fine; a third number is not.
- **A media card's progress bar fills only the watched ranges**, on the bar's
  existing track and fill colour (video shelf 4px, black 50 % track, white
  fill; continue-watching 3px, white 20 % track, accent fill). An empty range
  list keeps the old fill from the start to the resume point. **A finished
  card (position at least 90 % of the duration, the shelf's Finished state)
  fills its whole bar and has no tick**: gaps left by deliberately skipped
  parts would otherwise read as unfinished work.
- **The resume tick** is a 3px by 10px white bar with 2px rounded top corners
  and a 1px black 50 % outline, rising from the thumbnail's bottom edge and
  centred on the resume point. It is drawn only when the ranges are (so the
  resume point is where opening the file starts), and only when that point
  sits more than 5 seconds from either end.
- **A video card's title is 16/22 medium and sits 12px under the thumbnail; its
  byline is 14/20 muted, one truncated line, 4px under the title.**
- **A text file's stand-in thumbnail** — its title over a shrunken cast of the
  body — is sized by the media box, not by the name rule.
- **A folder card's second line is the item count alone** (「13件」, "13 items"),
  with no kind names.
- `line-clamp-*` needs `display: -webkit-box`; any other `display` utility on the
  same element silently cancels the clamp.

### Home entry row

The row of app destinations at the top of a drive's Home: Library, the
built-in and addon apps, the drive's Home shortcuts, and the Inbox while it
holds arrivals.

- **It measures its own width** (§8.5 Measure against the container), never
  the viewport: the same row sits beside an inline sidebar and inside a phone.
- **At or above `36rem`** the tiles form a wrapping row, icon left of the
  label; below it, a 4-column grid with the icon above a centred label and
  every tile at least 72px tall. Nothing scrolls sideways.
- **Every tile reaches the 44px floor**, in either layout.
- **A tile is a link, and nothing is selected.** The row is a `<nav>`, not a
  tablist, so no entry carries a current or selected state.
- **No accent fill.** The row spends none of §2.2's one accent.
- **A count is plain text inside the link** — a `bg-warm-light` pill, after
  the label in the wrapping row and at the tile's top-right in the grid — so
  the link's own name carries the number.
- **Home shortcuts come after the addon entries and before the Inbox**, in
  the order the drive placed them, with no heading or separator. A shortcut
  is a tile like the others: a Smart Collection, pin or collection leads
  where the sidebar's row for that item leads; an app shortcut leads to its app
  with that Target in force, which is not a sidebar row.
- **Every tile's label follows one rule**: at or above `36rem` a tile is at
  most `16rem` wide and its label is a single truncated line; below it the
  label wraps to at most two clamped lines. Either way the tile's accessible
  name is the full label.

### The first fact under a file's name

What a card, a list row and the file page say first about a file is one rule,
asked of the file's kind: *what has this surface not already said that would tell
this file from the one beside it?*

| Kind | First metadatum |
|---|---|
| video, audio | none |
| image | its dimensions, `1920 × 1080` |
| everything else | its size |

- **Every surface that draws a file's name with a fact under it follows this
  table**, including viewers.
- **The size is not a neutral default.** For a reference to external media it is
  the reference's size, not the media's — false, not just redundant.
- **The length goes where the surface has room for it**: on a thumbnail badge or a
  transport bar if it has one, otherwise at the head of the metadata line.
- **One answer per kind.** An image with unknown dimensions does not fall back to
  its size.
- **Nothing known, nothing drawn** — no empty line.
- It covers facts about one file, not quantities such as disk usage or a
  duplicate group's wasted bytes.

### Inputs

- Radius `rounded-2xl`; border `border border-bg-border` or
  `border border-warm-silver/40`; focus ring `var(--focus-ring)`.
- Line-height comes from the `:lang(ja)` rules (1.5).

### Modals / Dialogs

- Radius `rounded-2xl`, background `bg-bg-card`.
- Button order: Cancel (`bg-sand`) then Confirm (`bg-accent`).

### Header

- Height `h-14` (56px), `sticky top-0 z-20`.
- No menu button of its own; see §Sidebar.
- **The outermost control on each side opens the pane on that side.** The tree
  button sits at the left end beside the menu button and opens the tree; where the
  page has an inspector, its toggle sits at the right end past the profile button
  and opens the inspector.
- The trailing end is search, quick note, the `header-actions` slot and the avatar
  on every screen but a phone's file page. On a wide file page a vertical divider
  follows the avatar, then the **Focus mode** button, then the inspector toggle
  where the page has one. A file page with no inspector still draws the divider
  and the Focus mode button: it is the header's last control there.
- **The Focus mode button has the inspector toggle's shape and its opposite
  weight.** It is a 32×32 button with the `Focus` icon, muted on no fill when off
  and `bg-bg-elevated text-text-primary` when on, like the menu and tree buttons'
  pressed look. Its `aria-pressed`, name and title follow the mode, so it is one
  control that says what the next press will do.
- **A file page draws its row into the header.** The content is portalled, not
  lifted, so it stays part of the page: find, the image arrows, the Inbox actions
  and a note's editor act on the page that drew them. The newest mounted file page
  owns the row, and a file-to-file or loading-to-loaded swap replaces its content
  without passing through the header's ordinary form. A page outside the shell,
  with no header to draw into, keeps the row it draws itself.
- **Wide, left to right**: menu button, tree button, the trail (or, where the host
  supplies a back control, that control and the trail beside it), the file kind's
  controls, the Inbox actions, a vertical divider, search, quick note, the
  `header-actions` slot and the avatar, then a vertical divider, the Focus mode
  button, and the inspector toggle where the page has an inspector. The trail
  begins at the edge §Page Header gives it. The first divider marks where the
  file's own controls end and the controls every screen has begin; the second
  marks where those controls end and the file's own mode controls begin.
- **Narrow, left to right**: menu button, a two-line heading, the file kind's
  controls, search. The heading's first line is `‹` and the parent folder's name
  (the drive's name at the root, or the host's back label where it supplied one),
  12px muted, as a link to that folder or as that control; the second line is the
  file's name, 14px semibold, one line, truncated with an ellipsis. With no name
  yet the heading shows the first line alone, centred, at the same row height.
- **A phone's file page gives up the header's own controls**: no quick note, no
  avatar, and no tree button, Focus mode button or inspector toggle beside the
  row. Quick note and the avatar are on every other screen, the tree has no width
  beside a file, focus mode is suspended below `md`, and the inspector sheet rests
  rather than closing, so a toggle would have no closed state to show. The
  `header-actions` slot stays mounted at the row's end, where nothing draws.
- **Walking the Inbox** on a phone, the row is the menu button, the heading, then
  previous, next and **Done**. The file kind's controls and search are not shown.
- **A note's view switch** is the segmented group at wide (§Selected-state
  controls) and one button at narrow, showing the mode it switches to — pencil
  while previewing, eye while editing. Two segments do not fit beside a two-line
  heading.
- **While a note is renaming on a phone, nothing sits right of the heading.** The
  input takes the width those controls had, and every one of them — the kind's
  controls, the Inbox actions, search — is hidden and unpressable until the rename
  is committed or cancelled. At wide the rename hides nothing.
- **Finding in the file wears `FileSearch`**, never the magnifier: the magnifier
  belongs to global search, and two of them in one row would mean two things.
- **A phone's inspector is raised from its resting strip**, never from the header;
  see §Context Menus / Dropdowns, the Bottom Sheet.

#### Focus mode

On a file page at `md` or wider, the Focus mode button or `T` gives the page the
header's, sidebar's and tree's room. The mode lasts while the tab stays on file
pages; it is not remembered across a reload or a screen that is not a file page.

- **The hidden header is out of the page, not gone.** It takes no height, paints
  nothing and is `inert`, but stays mounted, so search, quick note, the
  `header-actions` slot and the file row keep their state and their shortcuts keep
  working. Entering moves keyboard focus inside it to the page.
- **Measuring the hidden header says nothing about where the page starts.** It
  keeps its controls in the tree, so anything that positions content against the
  header must read the focus layout, never the header's height.
- **The way back is the top edge.** With a fine pointer a transparent strip along
  the top reveals the header on entry, so it also works over a player's iframe and
  draws nothing over the file. With a coarse pointer a thin bar at the top
  centre, inside a finger-sized hit area, does the same on a tap; it is the only
  thing the mode draws over the page. It sits in the gap above the content rather
  than on it: a pill tall enough to hold an icon covered the top of a video.
- **The revealed header overlays the page and moves nothing.** It sits at the safe
  area's top with a shadow, at its ordinary height, with the menu and tree buttons
  in their usual place. The content keeps the box it had while the header was
  hidden, and `--app-header-h` keeps the focus layout's value.
- **What holds the reveal is what the viewer is using.** The pointer over the
  header, keyboard focus inside it, an open header menu or the overlay sidebar
  keeps it; when none remains it hides and focus returns to the page. A note's
  failed or conflicted save holds it by status, so the save dot is never hidden
  with the header.
- **No animation on entering, leaving, revealing or hiding.** The header is
  reached by aiming at an edge; a slide would put the controls under the pointer
  only after the motion ended, and the layout must arrive in the frame the press
  asked for.


### Sidebar

- Background `bg-bg-sidebar`; active row `bg-bg-elevated rounded-2xl font-medium`;
  `fixed`, full height, `w-60`.
- Composition, top to bottom: **the row the menu and tree buttons sit on →
  current drive → views → addons → reorderable sections → Lock.** No logo: that
  row belongs to the two buttons, which stay put whether the sidebar is open,
  over the page or beside it. The current drive is one row that opens the
  others, so the sidebar reads as a place before a menu. Views carry no heading;
  the user-ordered sections keep theirs.
- **Two modes.** Inline on wide screens (≥ 1200px), pushing the layout, with the
  open/closed choice remembered. Overlay below that, and on the file detail page
  at any width, with
  a dimmed backdrop, closing on backdrop click and Escape, not remembered.
  Leaving overlay mode restores the remembered choice.
- A navigation click keeps an inline sidebar open and closes an overlay one.
- The menu button sits outside the sidebar and is visible in every state.
- **"Is it open", "is it lending its place to the folder tree" and "is the drive
  list unfolded" are separate questions.** Collapsing any two makes one answer
  unreachable; in particular, the folder tree borrowing the space must not
  overwrite the remembered open state.
- Thresholds are per question: the folder tree uses `md` (768px), the sidebar
  1200px.

### Inspector tab strip

The inspector's first row, above the panels. The file's header block (title,
action row, tags) is the top of Info, not a row above the strip. What the strip
contains is decided by the file, not the layout.

- **One tab is no strip.**
- **A tab with nothing to show is not a tab**, and it appears the moment it has
  something. An addon tab that says nothing is assumed available.
- Composition: core tabs before addon tabs.
- Button `px-3 py-2 text-xs font-medium`, `border-b-2` as the selected indicator.
- **One tab stop for the strip**; `←` / `→` move within it.
- **On touch it scrolls, never wraps; on a mouse it wraps onto another row.** A
  mouse wheel has no sideways gesture, so there a long strip takes a second row
  instead of hiding tabs past the edge.
- **Every panel stays mounted; only the selected one is shown**, so a tab keeps
  its data and scroll position.
- Touch floor per §Row Actions.

### Context Menus / Dropdowns

Radius `rounded-2xl`; danger item `text-danger hover:bg-accent/10`.

- **An anchored popup chooses its direction from the room it actually has**, on
  both axes: below and to one side by default, flipping only when the other side
  is better. The room is what is both unclipped and on screen — an on-screen
  keyboard counts. Not a breakpoint.
- **Everything anchored to the same control uses the same direction**, including
  an error message shown after the menu closes.
- **Below `sm`, a toolbar menu is a bottom sheet**, and a sheet does not flip.
- **A popup is dismissed by a press outside it, and the click that press produces
  is swallowed**, so dismissing a menu never also activates what is underneath.
  The same holds for the press that opened a popup (a long press).
- **The dim behind a popup is appearance only.** It never decides dismissal.
- A modal dialog is a different pattern and keeps its own backdrop.
- **Inside the mobile Bottom Sheet, a popup is anchored, never `fixed`.** The
  sheet is transformed, so `fixed` there resolves against the sheet, not the
  screen. A menu belonging to the sheet's row on a phone is drawn instead in
  the body as a bottom panel, 8px from each side and 16px above the resting
  strip or the bottom safe area, with a dim over the page and the sheet.
- Exception: an inline rename commits on an outside press and lets the click
  through, so clicking another row both commits and selects.

### Layering

Stacking is tiered. Pick the tier by what the element *is*, not by one number
higher than whatever it currently sits under.

| Tier | `z` | What belongs here |
|---|---|---|
| In-flow chrome | `z-10` – `z-30` | Sticky bars, the header (`z-20`), the revealed focus header and its reveal strip and handle (`z-[25]`), an inspector covering the canvas (`z-20`), the raised mobile Bottom Sheet (`z-[25]`), anchored popovers, the sidebar backdrop (`z-30`) |
| Attached player layer | `z-[15]` | the file page's video or `.loft` player, above page content, below every surface at `z-20` and above; its pseudo full screen keeps `z-50` / `z-[60]` |
| Floating surfaces | `z-40` | Overlay sidebar, mini-player, upload progress, bottom-anchored mobile menus, the Bottom Sheet's resting strip |
| Modal dialogs | `z-50` | Confirm / Rename / Move and anything that interrupts to ask, including addon dialogs |
| Immersive viewers | `z-[60]` | Full-screen image gallery and archive viewer, which replace the page; a phone player's frame pinned to fill the screen |
| Always on top | `z-[100]` | Shortcut cheat sheet, quick note, file save, toasts |

- **Within a tier, do not build behaviour on the number.** Document order and
  stacking contexts decide ties; nothing that must be *correct* may depend on
  who is on top.
- **The revealed focus header and the mode's reveal strip and handle sit above
  the inspector's overlay form and the sticky find bar, and below the overlay
  sidebar's backdrop.** The header is reached over a page that may carry its own
  pinned chrome, so it ranks with the chrome but above the page; the sidebar's
  backdrop dims the page and everything over it alike. The menu and tree buttons
  keep their own `z-50`, so they are reachable while the header is revealed and
  hidden with the header when it is not.
- **A panel that has run out of room is still in-flow chrome.**
- **An immersive viewer takes the page out of reach, not just out of sight**: the
  rest of the page is `inert` and body scroll is locked until it closes.
- **The raised Bottom Sheet sits between the page's chrome and the sidebar's
  backdrop.** It is not modal, so the overlay sidebar can be opened over it.

**The Bottom Sheet rests; it does not close.** Three states:

| State | What is on screen |
|---|---|
| peek | The file's name (a button that raises the sheet), like, favourite and `⋮`, above the home indicator |
| half | The top of the inspector. On a page with a player, the sheet's top edge meets the player's bottom edge, so the video stays whole; elsewhere a fixed fraction of the window |
| full | Most of the inspector column, with room to read a tab |

- **The strip's name raises the sheet, and only raises it.** The name and a
  chevron-up are one button, announcing itself as collapsed, and it exists only at
  `peek`: the header carries no inspector toggle on a phone, because a sheet that
  rests instead of closing has no closed state for one to show. The handle, a pull
  from the content's top and Escape are the ways down.
- **The name is separate from the strip's action row.** Raising the sheet needs no
  fresh data, so the name stays pressable while the like, favourite and `⋮` are
  inert during a refetch.
- **A press on the name while a strip popup is open only dismisses the popup**,
  and the press's click is swallowed (§Context Menus).

- **`half` is where the player ends, derived rather than offset**, and only while
  that gives more room than the fixed fraction. `full` never depends on the
  player.
- **Two gestures, each moving one thing.** The handle moves the sheet between
  states; a pull on the content can only collapse it to `peek`. A pull that
  starts inside the scrolled content belongs to the scroller, and reaches the
  sheet only if the finger keeps pushing after the content is back at its top —
  so a fling that coasts to the top never drags the sheet.
- **Not modal at `half` and `full`.** No backdrop, nothing made inert and no
  focus trap: the page scrolls and the player can be paused while the sheet is
  up, and a press outside the sheet does not move it.
- **A dismiss gesture** — Escape, swipe down — collapses to `peek`.
- **Addon buttons are not on the resting strip.** They are in the raised sheet's
  own row, with the labels, trust and Cast.
- **A dialog opened from inside the sheet portals to the page**, never into the
  sheet: the sheet is transformed, so a `fixed` box inside it lands below the
  screen.
- **At rest the drawer is not mounted.** An open drawer is a dialog layer that
  takes every Escape on the page. It keeps its height and position when the
  keyboard opens, and the page scrolls the focused field above the keyboard.
- **On a phone the sheet is one scroller.** The tab strip is the first row and
  sticks; the inspector's header block sits at the top of Info and scrolls with
  it.
- **The player is never moved into or re-parented by the sheet**; re-parenting
  restarts playback. At `full` it stays behind the sheet.
- **Nothing goes inside the player's box but the player and the controls that act
  on it**, and nothing wraps it: the sheet protects and the phone pins everything
  in that box.
- **The resting strip owns the bottom edge of a file page, home indicator
  included.** Anything anchoring to the bottom goes above it.
- **A toolbar menu's bottom sheet is lifted by `--resting-strip`**, which the
  strip publishes while it is shown. A menu whose trigger is inside the player
  box — a sticky stacking context on a phone — also passes `portalOnPhone`, or
  its sheet ranks under the strip and under a raised inspector sheet. It is
  opt-in because a portalled panel leaves its container, and container-query
  classes on its rows stop applying.

### Over-video chrome (player controls, mini-player buttons, full-screen viewers)

Chrome **on top of a video frame** deliberately ignores the theme tokens: its
backdrop is the picture, near-black in practice, so theme surfaces would draw pale
controls on a black frame in light mode. The seek indicator below is the one
exception. Full-screen image and archive viewers follow the same rules.

- Foreground `text-white`; secondary `text-white/70`; dividers and inert marks
  `text-white/50`.
- Buttons transparent at rest, `hover:bg-white/15`; standalone circular buttons
  `bg-black/70 hover:bg-black/90`.
- Sizes `h-11 w-11` (44px) in a control bar; a standalone transport button on
  touch steps up to 64px with a **lighter** disc (`bg-black/50 hover:bg-black/70`),
  because an opacity that reads as a backing at 32px reads as a blob at 64px.
- Control-bar backdrop `bg-gradient-to-t from-black/80 via-black/50
  to-transparent` — legibility, not decoration, and not subject to §4.
- **Over an embedded player** the scrim is stronger (`from-black/95 to-black/60`
  with a slight blur, masked so it has no seam), because the embed draws its own
  chrome in the same strip. Use the plain scrim while the embed owns the frame
  (ad, end screen).
- Track fills `bg-white/25` empty and `bg-white/40` buffered; the volume
  slider's played range is `bg-accent`.
- **The watched band sits above the seek line**: a 3px strip spanning the
  line's own box, its bottom edge 8px above the visible 4px line (4px above
  the knob's top), with no track of its own. Levels are white at 35 %, 60 %
  and 90 %. It appears only while a mouse or pen is over the seek row, while
  the bar is scrubbed, for 2 seconds after a skip, and while the touch chrome
  is bottom-only — not for focus, a pause, or any other reveal. The line, its
  buffered and played fills, and the knob are unchanged.
- **On touch a skip shows the bottom bar alone**: time, full-screen and the
  seek bar with its band, beside the half-disc skip feedback, and not the
  centre transport, the top-right buttons or the hairline. It holds for 2
  seconds after the last skip, scrub end or full-screen press, then hides
  while playing and returns whole while paused; a single tap, a pause or
  resume, focus entering the chrome, or the settings sheet also ends it. With
  a mouse or pen a skip reveals the whole bar, as any other control press
  does.
- **The seek indicator follows the theme**: `--player-indicator` — coral in
  light, white in dark — fills the played range and the knob alike, in the
  control bar and in the hairline that stays behind once the bar fades. Dark
  mode takes white because the mark reads against the picture, not against a
  surface. The hairline has no scrim under it, so its empty track is
  `--player-indicator-track` rather than `bg-white/25`.
- **The bar sits as low as the knob allows** in the touch and compact layouts:
  the knob is taller than the track and centred on it, so the track stops 8px
  short of the frame's bottom edge and the knob clears it by 4px. Only the
  hairline is on the edge itself. The pointer layout centres the bar in its own
  row above the buttons instead.
- **Full screen on a phone leaves nothing behind**: there the frame is the whole
  screen, so a line across it reads as a mark on the picture rather than as
  chrome, and the touch layout drops the hairline. In the page it keeps it.
- Focus rings still use `ring-focus-ring`; radius follows §5.
- **Transient gesture feedback**: a half-disc `bg-white/15`, icon plus label,
  fading, `aria-hidden` — the same operation must also be a real button or
  shortcut.
- **Transient state pills**: `bg-black/70 rounded-2xl`, top centre. They share
  that spot and stack, the long-press speed pill above the jump label.
- **Player settings are one panel** (`bg-black/85`) inside the frame: a bottom
  sheet on touch, a `w-64 rounded-2xl` popover on mouse. No bare native controls
  in the bar.
- **Chrome withdraws after 2 seconds idle** and returns on pointer movement, a
  key, or focus — not on a press, which would cancel the centre tap that toggles
  it. Withdrawn chrome is `inert`, not just transparent.
- **A panel open over the frame holds the chrome open** and owns Escape.

Everything **outside** the frame uses the themed tokens.

### Tables ("quiet editorial" style)

Default for reading surfaces: **dividers and font-weight alone carry structure** —
no fills, no zebra, no cell grid.

- `border-collapse: separate; border-spacing: 0`.
- `th`, `td`: `border-bottom: 1px solid var(--bg-border)`, padding
  `0.6em 0.85em`, `text-align: left`, `vertical-align: top`.
- `thead th`: **no background fill** — the rule plus `font-weight: 650` carries
  the header role.
- **Exception**: vertical-header tables (`tbody th`) may keep a subtle fill on the
  header column.
- Mobile: `font-size: 0.93em`. On touch, do not reflow — horizontal scroll is
  preferred to structure loss. On a mouse environment the table fits its
  container and its columns wrap.

### A control table: say each explanation once, and keep the headings

A settings table repeats harder than a listing: each row multiplies everything
written in it.

- **A sentence that does not change from row to row goes once, below the table.**
  The row keeps its control and its name. A warning shown only for some rows is
  still the same words on each; show it once when any row is in that state.
- **Explain only controls that are on screen.**
- **Column headings stick inside a bounded scroller** (capped at `70vh`), `sticky`
  on the `th`, with their own background. A sticky head in an unbounded scroller
  sticks to nothing. On a short screen the cap means a nested scroller; the
  headings are worth it.

### Search result timestamp pills

- **`text-text-muted`** with `hover:bg-accent/10` — not `text-accent`: in a result
  row the timestamp is third-rank information under an unaccented title.
- At most three per hit, one per second, with a quiet `+N` for the rest.
- **A match in a book is a section pill** in the same style, labelled with the
  chapter title and never with a page. The title is truncated at `max-w-[12rem]`,
  the cap a tag chip stops at, with the full title in `title=`; a section with no
  title shows its number.

### Match badges and their legend

- **One definition of the badges** feeds every surface that draws them and the
  legend, so the legend can neither describe a missing badge nor omit one.
- **The explanation is not on the badge** — no `title`, which doubles the spoken
  name and never shows on touch.
- **The legend is asked for, never volunteered**: a footer entry in the search
  popup. It replaces the list rather than opening a second modal, and Escape
  closes the legend alone.

### Search Snippet (MatchOverlay excerpt row)

The one-line excerpt showing *where* a hit matched. It deliberately does **not**
reuse §3.3's `blockquote` — a fill reads as a nested card and merges with the
row's hover state.

- Marker `border-l-2 border-bg-border pl-2` — a rule, never a fill.
- Text `text-[11px] leading-relaxed text-text-muted`, `line-clamp-2`.
- **One snippet per hit.**
- Row actions follow §Row Actions, and revealing them never reflows the excerpt.

### Search passage rows

A row in the search page's Passages view: one picture, one place in one file.

- **The excerpt is shown in full.** This is not the §Search Snippet: no
  `line-clamp`, and there is one row per place rather than one per hit.
- **The picture is 16:9**: a frame from the video with its start time over it
  (§Over-video chrome), else the file's thumbnail, else the file-type icon.
- **Only a keyword match is marked**, with `bg-highlight-bg`, and only the terms
  the keyword channel actually matched.
- **No accent fill**: the 「ファイル / 箇所」 control follows §Selected-state
  controls, and a row is flat with a `hover:bg-accent/5` wash.
- A file's name and a section's title truncate to one line with the full value
  in `title`; the row measure is §3.6's.

### Find in file

The find bar over a file's canvas, and its places in the inspector's **検索** tab.

- **The bar is a strip, not a card**: `bg-card` with a bottom border, under the
  app header's row at the top of the canvas. Field, count, previous, next, then close
  at the far end, with the status line under them. The count is `tabular-nums` so
  stepping does not shift the buttons.
- **The button that opens it sits in the file's row and wears `FileSearch`**, not
  the magnifier: the magnifier is global search's, and two of them in one header
  would name two different things.
- **The places live in the inspector**, not under the bar: the inspector already has
  a desktop form and a phone sheet, and the bar stays one row on a phone.
- **Kind chips sit at the top of the tab** and follow §Selected-state controls: an
  accent border, never a fill. Each reads its label and count (「発話 6」).
- **A row is a locator over its kind beside the snippet**: the time or page in
  `tabular-nums` at `font-semibold`, the kind under it in `text-[11px]
  text-text-muted`. The current row carries a 2px accent rule on its leading edge
  and a faint accent wash; hover is the §Search passage rows wash.
- **Two marks, no new colour**: every occurrence is `bg-highlight-bg`; the current
  one adds a 2px `--accent` outline. A citation mark from Ask is a separate element
  and keeps its own look.

### Row Actions

A control repeated on every row — a capture button on a snippet, a `⋮` on a list
row.

- **Trailing edge of the row**, in flow, sized so revealing it reflows nothing.
- **Hidden by default, revealed by the row** on hover or focus within the row, so
  focusing the row's primary control reveals the secondary one.
- **`opacity-0`, never `hidden` / `invisible`**, which would take it out of the
  tab order.
- **Always visible on a coarse pointer**, which has no hover.
- **The row's identity is in the accessible name.** Do not repeat it in `title`.
- **Touch targets: 44px on a coarse pointer, 32px on a fine one.** 32px clears the
  24px minimum for repeated controls; 44px everywhere costs height long
  transcripts cannot spare.
- **The collection queue's reorder and remove controls are 26 × 28 on a fine
  pointer**; they still reach 44px on a coarse pointer.
- **Every control in the row reaches the floor**, or the finger still lands on the
  small one.
- **Several controls together are one group.** On a coarse pointer they sit with
  no gap, because each 44px target already carries its own space; the row's gap
  and trailing padding are not added again. On a fine pointer the normal gap and
  padding return.
- **Down a column, grow the hit area, not the icon**: the 44px row pitch keeps
  neighbouring hit areas from overlapping. **Along a row, grow the boxes**, since
  overhanging hit areas side by side overlap.

### Section Header Labels (i18n)

The label above a group of rows — an admin section, a sidebar section.

- `font-semibold text-text-muted`.
- No `tracking-wider` — these render Japanese (§3.5).
- No `uppercase` — it does nothing to Japanese, so in a mixed column it becomes one
  more way the headings differ.

| Surface | Size |
|---|---|
| Admin / setup sections | `text-sm` |
| Sidebar sections | `text-[11px]` |

The sidebar's heading is smaller than its `text-sm` rows so the two read as two
levels.

This governs headings. A field label in §Properties Panel and a machine string on a
row are not headings and may keep `uppercase`.

### Properties Panel (Obsidian-style frontmatter display)

A note's frontmatter, above the rendered body, as a label-value table.

- **No container fill.** No background, frame or radius: a panel of six or more
  rows painted as a block is a large grey slab above the body. The only colour
  comes from the chips inside it. A single `border-b border-bg-border` with
  `pb-5` separates it from the body.
- **Aligned with the body**: the panel sits in the body's own column
  (`reading-measure mx-auto px-6`), so labels start at the body's left edge.
- **No row dividers**: `py-1` padding alone separates rows.
- **Row**: a label column (`text-xs uppercase tracking-wide text-text-muted`) and a
  value column (`text-sm text-text-primary break-anywhere`), `gap-x-4`.
- **Empty frontmatter renders nothing.** Known keys get typed renderers; unknown
  keys are plain text.
- **Truncate values, never the Panel.**
- **Origin badge** `rounded-full`: web clip `--accent`, generated summary
  `--accent-teal`, manual the muted elevated fill.
- **Internal radius**: inner chips and cards `rounded-lg`, tag and origin chips
  `rounded-full`.
- **Hover** uses warm neutrals (`hover:border-warm-silver/60`), never
  `hover:border-accent`.

### Editable Tag Chips (EditableTagChips)

The tag row in edit mode.

- **Chip** `rounded-full bg-accent-teal/15 text-accent-teal px-2 py-0.5 text-xs` —
  identical to the read-only pill, so switching modes shifts nothing.
- **Remove**: a trailing small `×` in a round button, `hover:bg-bg-elevated`. No
  danger hover; removal is undone by re-adding.
- **"Add tag"** is a muted chip, told apart by the absence of the teal fill.
- **Input** `rounded-full bg-bg-card px-2 py-0.5 text-xs`, `focus:ring-2
  focus:ring-accent`, in the same row.
- **Suggestions**: a small popover under the input, current drive only, at most 5
  rows. The highlighted suggestion is `bg-accent text-white` — it follows a
  specific user action, so it counts as a CTA under §2.2.
- **Keyboard**: Enter commits, arrows navigate, Backspace on an empty input drops
  the last chip, Escape cancels.
- **Validation error** `mt-1 text-xs text-danger`, only once triggered.
- **Saving is silent.** No saving/saved state in the chip row; only failures are
  shown.

---

## 7. Animation

| Utility | Motion | Used on |
|---|---|---|
| `animate-fade-in` | 200ms fade | General element appearance |
| `animate-fade-in-scale` | 200ms fade + scale 0.95→1 | Modals, dialogs |
| `animate-backdrop-in` | 150ms fade | The dim behind a menu, a palette or an edge sheet |
| `animate-slide-up` | 250ms slide (center-anchored) | — |
| `animate-slide-up-bar` | 300ms cubic-bezier slide | Selection bar |
| `animate-pop` | 250ms scale 1→1.25→1 | Heart / favorite icons |

**Menus and palettes appear without animation**, however they are opened: the
search palette, the shortcut cheat sheet, the quick note panel, the context menu and
every dropdown menu of choices. Each is opened to type or choose in, many times a
day; motion would only stand between the press and the input. **Modal dialogs**
(confirm, rename, move, pick a collection) keep their fade, and **sheets that slide
from an edge** (the overlay sidebar, the player settings sheet, the selection bar)
keep their slide: they are not opened to pick at once, and the slide says where
they came from.

**The dim behind a menu, a palette or an edge sheet fades in over 150ms
(`animate-backdrop-in`) and disappears at once.** Darkening the whole screen in one
frame reads as a flash; brightening it does not, and a dim that lingers after its
surface closes would swallow the next press. A modal dialog's dim follows its
dialog.

**A toast fades out, and the toasts that stay travel** to their new places over
200ms `ease-out`.

A box returning to where it belongs — a released pull on the Bottom Sheet, a
listing cell moving — travels over **200ms `ease-out`**.

All animation is disabled under `prefers-reduced-motion: reduce`, including
transitions set from JavaScript.

**A press takes the hover look.** While a finger rests on a control, the
control takes the colours it has under a mouse hover, set by a press tracker's
`data-pressed` attribute rather than CSS `:active`, so a touch that starts a
scroll lights nothing. The look appears in one frame and eases back on release;
a quick tap flashes it for 100ms. Picture cards, whose face is their picture,
darken the picture with a 10% black layer instead. A press is a colour change,
never scale, spring or shadow.

**A hover-only reveal stays hover-only.** Controls that appear on hover
(`group-hover-only:`, `peer-hover-only:`, `hover-only:`) must not appear on a
press, so touching a row or card does not light hidden actions. Colour
utilities keyed on `group-hover` still follow the press.

**Panels slide with `transform`; the page beside them snaps.** The inline
sidebar slides in and out over 150ms `ease-out` while the content column takes
its new padding in the first frame. The folder tree's panel slides in from the
left over 150ms `ease-out` only when its setting is turned on by its button at
`md` or wider, outside focus layout and a yield; closing, yielding, focus
layout and every change below `md` are instant. The aside's width never
animates, so the listing and player beside it lay out once at the new width.

### A change to a list's contents is carried, not cut to

When the set of cells in a listing changes, cells that were already there travel
from their old position rather than jumping.

- **A cell with nowhere to come from fades in.** A change where no cell survives
  is a different listing and is not animated.
- **A listing whose own width changed snaps.** Following a resize frame by frame
  reads as weight.
- **Reduced motion moves nothing at all.**

---

## 8. Display preferences applied before first paint

The theme is applied to `<html>` before the first paint, so it does not flash
the other value for a frame, and it is then acted on in CSS.

- **Theme**: `light` and `dark` apply their own rules; `system`, or nothing
  stored, follows `prefers-color-scheme`.
- A browser that blocks site data still gets the system theme.

---

## 8.5 Layout

### File detail: one shell, two canvases

Every kind of file gets the same row in the app header, the same inspector header
and the same Info tab. Only the canvas differs, and there are two:

| Canvas | Kinds | What is in it |
|---|---|---|
| **Document** | a Markdown note, and HTML shown the same way | the editor, with the note's own controls in the file's row |
| **Viewer** | **everything else** | the viewer, and what belongs to that viewer alone — a player file's workbench panels under the player |

- **The row is the app header's row, not a bar of its own** (§Header): the canvas
  starts at the header's bottom edge on every kind and in every load state, and
  there is no second row between them.

- **The viewer has the column to itself**, rather than getting whatever height
  metadata leaves over.
- **"Everything else" is the rule, not a list.** A kind nobody has looked at yet
  still gets the shell.
- **A kind with no viewer is not an exception**: the canvas shows "cannot be
  shown" with a download, and the inspector is still worth having.

### Inspector column (document layout)

| Token | Value | Meaning |
|---|---|---|
| inspector width | `24rem` (384px) | Fixed. Where the row cannot hold it beside the canvas it covers the canvas at the same width rather than narrowing — at 320px Japanese wraps at 12–14 characters a line. A player file (video, audio, `.loft`) instead stacks it under the player, so the width becomes the row's. |
| wide inspector width | `max(40% of the row, 32rem)` | While a `document-side` tab that declares `wide` is selected in the `beside` form. 40% of a 1280px row is 416px, about 24 characters a line at 16px; the 512px floor keeps about 30. Overlay, the stacked form and the phone keep `24rem`. No transition: the width is a fact of the selected tab. |
| canvas padding | `2rem` (32px) | Around the canvas contents; part of the sum below because the player is inside it. |
| beside threshold | player minimum + canvas padding + inspector width | Measured on the row that holds both — never on the canvas, whose width is what is being decided. |
| stacked canvas | at most `60%` of the row's height | The canvas takes the find bar and the player, and scrolls inside itself; the inspector keeps the rest at full width. |
| stacked frame | half the row's height, less the bars sharing the canvas | A framed player is capped at `min(today's height budget, that half) × 16 / 9`, so the frame, the find bar and the action row fit without scrolling and the controls stay on screen. |

The stacked form is chosen by the row's width and by the file kind, never by
whether the inspector is open: opening and closing it only turns the layout on
and off, so a window drag cannot close what it opened.

The two-pane route's left pane — the folder tree, or a queue such as a
collection's item list or a folder's or Smart Collection's playback queue —
steps aside when it is what stops a player file's inspector fitting beside the
player. The collapse belongs to the file page, not to the tree setting:
`tree:enabled:{drive}` is not written, the tree button brings the pane back,
and the sidebar keeps its overlay form while the pane is away.

### The Related tab

A core inspector tab after Info and the other core tabs, before addon tabs. It is
listed when the file has a relation or when any addon publishes to
`file-relations`; the Info tab draws no relations.

- **Sections, in order, each omitted when empty**: links from this file
  (`origin = markdown`, outgoing), links to this file (`origin = markdown`,
  incoming), related files (every other relation, either direction), then the
  `file-relations` slot. A counterpart appears once per section.
- Section label `text-xs font-medium text-text-muted`, the count beside it at
  `font-normal`; no card and no glyph. Addon entries in the slot use the same
  weight: the members may live in different repositories, and these weights are
  the contract.
- Row: `rounded-xl px-2.5 py-2`, hover `bg-bg-elevated`, opening the counterpart's
  canonical file URL. Title `text-sm`, two lines at most; folder under it
  `text-xs text-text-muted`, or the drive root label.
- Leading mark: a 16px file-type icon, or for video, audio and images with a
  thumbnail a `56×32` thumbnail (`rounded-lg`, `object-cover`) carrying the
  duration when the file has one.
- A missing counterpart stays in the list at `opacity-60` with the "missing" label.
- **The rows take a second column at `45rem` of the list's own width**, never the
  window's: the same list appears in the narrow rail and in the collection stack.
  `45rem` is where each of two columns is at least as wide as the rail's single
  column.
- On the collection route, which has no inspector, the same sections sit under one
  `Related` heading.

### Workbench (media file detail)

The transcript, the scenes, the detailed summary and the summary note, under a
player. It belongs to a **player** — a PDF has a viewer but no playback clock,
so it has no workbench.

| Token | Value | Meaning |
|---|---|---|
| column threshold | `41rem` | At or above it, the panels that are shown sit side by side as equal columns; below it they sit one above the other. Not in the split layout. |
| split threshold | `61rem` | The width at which the column beside the player reaches `24rem`; below it the panels stay under the player and the button is not drawn. |
| split share | `60%` of the columns | The player's share of the canvas content when the panels sit beside it; the panels take the rest. |
| row beside threshold | `13rem`, plus `3.25rem` while **Show panels beside the player** is drawn | While a panel is shown under an enlarged frame, the row moves into the space to the player's right once that space is at least this wide; below it the row stays under a centred frame. |
| panel floor | `18rem` | The panels are at least this tall. If the room is less, they keep it and the page scrolls. |
| player cap | half, or `30%`, of the scroll container's visible height | While a panel is shown under a framed player on the canonical page. **Enlarge panels** in the row picks the smaller share, floored at a 480px-wide frame (270px tall) so the player keeps its full controls, and never above half. An unframed player (audio) is not capped, and neither are pseudo or system full screen and the mini player. Not in the split layout. |
| collection height | `60%` of the scroll container, at least `18rem` | The panels together on the collection surface. Two stacked panels share it equally. The player there is not capped. |

- **The row is the panels' switch**: one toggle per available panel, the
  **Show panels beside the player** button while the canvas holds two columns,
  the **Enlarge panels** button while a panel is shown outside the split layout,
  and the player's `file-preview-actions` entries at its trailing end. With no
  toggle and no action the row is not drawn.
- **The row follows the frame while Enlarge panels is on.** With `13rem` or more
  beside the frame, the frame sits at the canvas's left edge at the same size
  and the row takes the space to its right, its bottom on the frame's bottom;
  the panels start `0.75rem` under the frame. With less room the frame is
  centred and the row is under it, one `1rem` above the panels.
- **The threshold fits one line's widest content**: the widest panel toggle,
  the **Show panels beside the player** button and the Enlarge panels button at
  the coarse size. A `file-preview-actions` entry is not part of the budget.
- **At most two panels are shown**, in the panel list's order rather than the
  order they were turned on.
- **A panel is mounted once per form**: turning it on or off, closing it and
  switching tabs move nothing and replace no player.
- **Placement belongs to the space, with one choice.** The wide forms use the
  workbench, and the stacked inspector and the phone use tabs. The reader
  chooses which panels are on, whether the player or the panels get the larger
  share, and — where the canvas holds two columns (61rem) — whether the panels
  sit under the player or beside it. Nothing else about placement is a
  preference: the row follows the frame.
- **Each panel's body scrolls inside itself.**
- **A panel is an `--bg-elevated` card with no border.** `--bg-card` is the page's
  white in the light theme, so a card drawn with it has no visible edge there.

**Three questions, three thresholds. Do not merge them.**

| Question | Measured against |
|---|---|
| Can the inspector sit beside the canvas, or must it cover it? | The width of the row holding both; a player file in a row that cannot hold it is stacked instead of covered |
| Does the inspector *start* open? | The file kind and the viewport. A video, audio or `.loft` file: open off a phone. Anything else: the viewport (1120px). A default only; the reader's choice outranks it |
| Is the inspector a pane or a Bottom Sheet? | The viewport (768px) |

Placement is a fact about the space, so it is measured on the container; whether
to start open is a default, so it may use the viewport. Keying placement to the
viewport puts a tiny video on screen inside the two-pane layout, where a sidebar
and a folder tree have already taken space the viewport does not know about.

- **The host holds the height.** An occupant cannot tell which form it is in and
  must never bound itself.

- **The pane widens for one tab, and only beside.** A `document-side` tab whose
  entry declares `wide` takes `max(40% of the row, 32rem)`; selecting any other
  tab returns the pane to `24rem` in the same frame, and the canvas narrows by
  the same amount. Overlay, the stacked form and the phone keep `24rem`: the
  pane there already covers or owns the width, and a jump in place would move a
  page nobody can see. The width is an attribute on the pane and a stylesheet
  rule, with no transition, so nothing inside the pane re-renders for it.
- **The PDF Pages rail is a grid of every page**: columns of at least 96px fill
  the width; each page has a 1px `warm-silver/40` border and a white face in
  both themes (the paper, not a surface); the current page has a 2px accent
  outline on the picture and an accent number. Pages are drawn as they come
  near the visible part.

### The primary pointer decides whether anything scrolls sideways

A mouse wheel scrolls one axis, so a sideways strip is a dead end there. The
environment is `(hover: hover) and (pointer: fine)` — the same axis as the
coarse-pointer rules, never the viewport width — and it is defined once, as the
`mouse:` custom variant in `globals.css`.

- **On a mouse environment no screen scrolls sideways.** Shelves, tab strips,
  breadcrumbs and settings tables wrap or reflow instead.
- **On touch nothing changes.** Horizontal scrolling stays, and every strip that
  wraps on a mouse keeps today's scroll through `pointer-coarse:`.
- **Exempt content scrolls on either pointer**: Markdown tables, code blocks
  (including the file viewer and a setup command snippet), mermaid diagrams, and
  a viewer's pan area only while it is zoomed.
- **A token that cannot wrap** truncates with an ellipsis and carries its full
  text in `title`, or breaks with `overflow-wrap: anywhere`. It never produces a
  scrollbar.
- **A shelf is a grid of exactly the cards that fit in two rows.** Columns come
  from the container's width, so the shelf never scrolls and has nothing hidden.
  The collection panel under the player wraps into a box about two rows tall
  that scrolls vertically, because it has no see-all page. Every card, tab and
  track stays in the DOM.
- **Tab strips wrap onto another row** and keep `border-b-2`, one tab stop and
  `←` / `→`.
- **The breadcrumb spends its width from the first segment inward**: ancestors
  shrink with an ellipsis first, and the last segment truncates only once it
  alone no longer fits.

### Measure against the container, not the viewport

Any layout that can appear both full-width and inside a pane switches on the width
**it actually has**, never on a viewport breakpoint. A breakpoint fires on the
window and splits a pane at widths where two columns do not fit.

- **No media in the subtree** → a container query.
- **Media reachable in the subtree** (video, audio, cross-origin iframe, including
  a hover preview) → measure the width in script and publish an attribute for CSS.
  On iOS Safari a containment context around media renders it rotated and
  spinning.
- **A containment context also captures `position: fixed` descendants.** Check for
  both before establishing one.
- Keep thresholds in `rem`, so scaled text still gets the layout the numbers were
  chosen for.
- **Put the container where its width is the laid-out element's width**, not on a
  section whose padding changes with context.

**Card grids.** Equal cards measure their own width.

**Card minimum width: `16rem`. Minimum column count: 2.** A single column on a
phone shows less per screen than the list view. **Column gap: `gap-3`** for file
grids, so a folder row and the file grid beneath it line up. **Video grids use a
`20rem` minimum with `gap-x-4` and `gap-y-8`**, the density measured on YouTube
for titled media cards. Do not write a breakpoint column count or
`repeat(auto-fill, …)` into a card grid.

### Justified thumbnail rows

A folder that is almost all photographs is packed at the pictures' own
proportions instead of equal 16:9 cards, which would show only the middle of every
portrait.

- **The shape is derived, not chosen**: justified when at least 90% of the loaded
  rows are images with known dimensions.
- **Video folders stay on cards**, whose date line is what still tells videos
  apart.
- **Row height: 120px under `40rem` of grid width, 200px at or above.** A line may
  stretch up to 2.5× that and no further.
- **The last line does not stretch.**
- **Aspect ratios are clamped to 0.5×–3×**; beyond that the picture is cropped.
  Unknown dimensions are drawn square.
- **The filename is a band over the picture** on hover or focus, always visible on
  a coarse pointer. The cell's accessible name is the filename in every state.
- **Non-photographs in such a folder** get the card's thumbnail, text preview or
  type icon, plus a duration badge.
- **Archive listings use these rows too**, with each picture's ratio read once it
  loads.

### The viewer fills the canvas

On a file page, a PDF, an EPUB and an archive viewer take the canvas's content
bottom: from under the find bar when it is open to above the preview actions
when they are present, at every width and in focus mode, with no scrollbar in
the canvas. The height is **measured**, never a `vh` or a container query: the
rows around it and the resting phone sheet have no CSS length the viewer could
subtract, and `container-type: size` would make the canvas the containing block
for the archive's unportalled `position: fixed` overlay. A child added to or
removed from the canvas — the find bar opening after the viewer mounted —
re-measures.

The collection route keeps the viewers' own heights: a PDF's page area at
`80vh`, the EPUB's measured height (`60dvh` before it measures), the archive's
natural height. Text previews, Office excerpts and images keep their own
heights on the file page too; only the filled viewers stretch.

### A drive that cannot be opened

- **Its pages say so instead of showing an empty folder**: a 48px `rounded-2xl`
  `bg-bg-elevated` tile with `HardDrive` in `text-text-muted`, the heading
  「ドライブ「<name>」を開けません」 as the page's only `<h1>` at 18px bold, then
  「ドライブ一覧へ」 as a Secondary (Sand) link and, when the viewer could unlock a
  protected drive, 「ロックを解除」 as a Ghost link in `text-text-muted`; 16px
  between the three, centred, 24px side padding and 120px below, and no `+ Add`
  button and no drop zone.

### Sticking below the header

The header's height is published as `--app-header-h` because it varies (safe-area
inset). Anything sticking under the header uses it rather than a copy of the
number. A pane that scrolls itself sticks to its own top instead.

---

## 9. Do's and Don'ts

### Do
- Use warm neutrals (`--sand`, `--warm-light`, `--warm-silver`) — olive/sand tone is the identity
- Reserve `--accent` for CTAs and brand highlights only, one fill per screen
- Use `rounded-2xl` (16px) for buttons and inputs, `rounded-xl` (12px) for cards
- Separate line-height rules for headings, body, and forms (jp-ui-contracts)
- Avoid `tracking-wider` on any element that may render Japanese text
- Use the `break-anywhere` utility for long words and URLs — not `break-all`
- Use plum black (`#211922`) in light mode and warm off-white (`#eeeeea`) in dark mode for primary text
- Apply 12px radius uniformly to long-form content blocks (`blockquote`, `pre`, `img`, fenced code)
- Let tables carry structure via `border-bottom` + `font-weight` only — no zebra, no fills
- Measure layout against the container a component actually has

### Don't
- Do not apply `word-break: break-all` globally to body text or UI labels
- Do not use `scale()` hover or active on cards / buttons — preserve the static weight
- Do not introduce additional brand colors — coral red + warm neutrals is the complete palette (the `--graph-cat-*` chart-only scale in §2.4 is the sole sanctioned exception, and only on chart surfaces)
- Do not grow / darken `box-shadow` on hover. Resting `shadow-card` stays constant; hover changes surface color only
- Do not handroll arbitrary `shadow-[0_*]` values, or stack `shadow-2xl` with `ring-*` — use the `shadow-card` (Level 1) or `shadow-lg` (Level 3) tokens. The one exception is not depth: a zero-blur shadow in the ground's own colour that extends a sticky strip's background a pixel upward (the inspector tab strip), because some engines round a stuck strip down and show a row of the content beneath
- Do not use border-radius below 12px on outer surfaces
- Do not use cool grays — always warm/olive-toned
- Do not use pure black in dark mode — use neutral near-black (`#131312`)
- Do not re-introduce the UA default yellow on `<mark>`
- Do not add zebra stripes or cell grid borders to reading-surface tables
- Do not hard-code `max-width` on prose callers — the reading measure lives in one place
- Do not fade a disabled button with opacity
