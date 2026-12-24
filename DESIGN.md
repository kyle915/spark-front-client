# Spark design

One look for the whole product: the Admin and Client dashboards, every page behind them, sign-in, the ambassador check-in page, shared pages and print. The values live in `src/index.css`. This file says what they are for. If the two disagree, fix one of them in the same change.

Spark is a tool people work in all day. It should read like a well-set report: white page, one ink, thin lines, large plain figures. The numbers and the store photos are the interesting part; the interface stays out of their way.

## The rules in short

1. Light is the default. Dark is a choice each person makes. Design in light, then check dark.
2. One typeface, Geist. Size and weight make the ranks.
3. Hairlines divide things. A box is only for something you act on or that floats.
4. One corner, 4px, everywhere.
5. Ink is the accent. Orange means someone has to act. Green means a change for the better, or done.
6. Nothing on screen or in print is under 12px. Labels are in sentence case.
7. A figure is what was recorded. Never estimate, blend or round it into something it is not, and say when something is missing.

## Tokens

Use the token, never the hex. Tailwind names exist for most of them (`text-spark-text`, `text-spark-secondary`, `text-spark-meta`, `bg-spark-surface-2`, `border-spark-border`).

| Token | Light | Dark | For |
| --- | --- | --- | --- |
| `--spark-bg`, `--spark-surface` | `#ffffff` | `#111415`, `#181c1e` | the page, and a card on it |
| `--spark-surface-2` | `#f2f4f4` | `#202527` | hover, a chosen filter, a field you cannot edit |
| `--spark-text` | `#171a1c` | `#f2f3ee` | words, figures, bars, the main button |
| `--spark-text-secondary` | `#434a4e` | white 76% | supporting words |
| `--spark-text-meta` | `#5b6469` | off-white 68% | labels, dates, notes |
| `--spark-border`, `--spark-hairline` | `#d5d9da`, `#e3e6e7` | `#343b3e`, white 10% | lines and controls, lines inside a list |
| `--spark-rail-bg`, `--spark-rail-active` | `#1c2022`, `#343b3e` | the same | the sidebar, dark in both modes |
| `--spark-flag-ink`, `--spark-orange` | `#ab3a0c` | `#ffb59d`, `#ef5a2a` | needs a person: words, marks |
| `--spark-badge-alert-bg` | `#c2410c` | the same | a count of things waiting |
| `--spark-better` | `#17683e` | `#6ee7b7` | a change for the better, in words |
| `--spark-ok-*`, `--spark-warn-*`, `--spark-danger-*` | | | status labels: approved, late, failed |
| `--spark-signal` | ink | ink | the line under what you have chosen |
| `--spark-bar-h`, `--spark-bar-track` | 3px, ink 12% | 3px, ink 12% | the one bar |
| `--spark-radius-control`, `-card`, `-panel`, `-sheet` | 4px | 4px | corners |
| `--spark-elev-2`, `--spark-elev-3` | soft | soft | menus, dialogs and drawers only |

`--spark-lime` is an old name that many callers still use. Its value is the ink in light and off-white in dark. The highlighter lime is retired. Do not bring it back.

Pages that open before a theme is chosen (check-in, shared pages, the forms) write the light values out. Keep them equal to the table.

## Type

Geist, served from `/public/fonts` with its licence (`Geist-OFL.txt`) and loaded ahead in `index.html`. `Geist Fallback` has the same width and height, so the page does not move when the file arrives.

| Use | Size and weight |
| --- | --- |
| Lead figure | 44 to 88px, by the room it has, 600 |
| Other figures | 24 to 28px, 600 |
| Chapter heading | 26px on a phone, 32px above, 600 |
| Page title | 24 to 28px, 600 |
| Section title | 22px on the dashboard, 18px elsewhere, 600 |
| Panel title, sentence under a title | 15px |
| Body, buttons | 14px |
| Labels, dates, table heads, notes | 12 to 13px |

- `--font-display` is the same family. It only marks a heading or a large figure.
- Figures use `tab-num` so columns line up.
- A small line that belongs to a title goes under it, never above it.
- Newsreader is for documents a client is sent: a shared recap, a report, a pitch. JetBrains Mono is for codes. Neither is for the app's own headings.
- Space Grotesk remains in three places outside this system: `/showcase`, `src/auth/signIn.css` (Geist is set over it in `src/styles/tokens.css`) and exported slide decks. Do not use it for anything new.

## Layout

- **Page.** Title, then tabs on a line (`.spark-hub-tabs`, `LeafTabs`), then content. The mark under the chosen tab sits on the line.
- **Chapter** (`.spark-chapter`). One dark line above a large heading. It is the only dark line on the page, so a reader can find the big parts while scrolling.
- **Section.** Title, one sentence that says what was found, then the table or chart. Sections are divided by a hairline, not boxed.
- **Box** (`.spark-card`). For something you act on as a whole: a form, an invoice, one recap in a grid. Never a box inside a box. A page whose cards are only sections takes `.spark-plain`, which turns them into sections under a hairline (the client Inbox, the Brand kit).
- **Nothing to show.** The section keeps its name and says once, on the same line, what is missing (`EmptySection`, `emptyLine.ts`). The parent takes `.spark-fills`, so its buttons and notes (`data-when-filled`) come back with the results. A dashboard without results starts with what is booked.
- **How it is counted** stands behind the i beside the title (`TitleNote`), and is printed in full.
- **Between a phone and a laptop** (768 to 1099px) the sidebar starts narrow, and keeps each person's own choice (`sidebarStartsCollapsed`). Two columns become one before a word is cut.
- **Reports** has the dashboard's four chapters, sections and controls. They are one product, not two.
- **On Admin** "Needs you" and what to do next stay above the results.
- **On a phone** sections fold to one line with their main fact showing. Rows keep the full name. Nothing scrolls sideways except a table that has to.

## Controls

- Main button: solid ink, one per group. Second: white with a border. Third: underlined words (`.spark-btn-text`).
- Buttons that do the same kind of thing in a list have the same width and style.
- Switches and filters in a row (`.pill-group`, `.pill-btn`) are words with an ink line under the chosen one. They are not capsules. This is the only way to draw one choice out of a few, on every page; a box is a button that does something. Only two of them may carry a dot: orange for what waits, green for what is done.
- On a phone a row of tabs opens with the current tab in view.
- 44px is the smallest target on a phone.
- Icons are lucide, 1.75px stroke. Ask Spark is the speech bubble. No sparkles, no emoji.
- Every control has a visible focus ring. Never remove it.

## Rows and tables

- A ranked row is: name in full, figure, share, and one bar under them. A long name wraps to a second line. It is never cut with dots.
- `.spark-bar` is the only bar: 3px, ink on a pale track, square ends. Use it for rank, progress and share. No tinted cells, no thick capsules, no second colour.
- Numbers are right-aligned under a right-aligned head.
- A total row must either match the figure above it or say in one line why it does not. If a row's sales are unknown, say the total leaves them out.
- Pinned table columns are marked with a hairline, not a shadow.

## Words about numbers

- A best day, time, store or product needs at least two demos, and the sentence says so. A tie is not a winner.
- If a list is cut, name the cut: "the top 24 products", not "24 products".
- Do not repeat the headline total in the sentence next to it.
- A minus is − and never a hyphen. Figures, changes and notes stand on one line across a row of tiles.
- A finding that rests on one event is not a finding. Leave it out.
- "No sales recorded" and "0 sold" are different. Print the right one.

## Charts

- Chart.js, through `src/lib/sparkChart.ts`. No second chart library.
- Ink is this period, light grey is the one before, striped is a week that is not over.
- Label the values you want read, at 12px or more. Faint grid lines, no axis line, at most five steps. A count never shows half steps.
- Areas are one flat tint.
- The map and its list share one grey scale, and the list says the same thing in words.
- Up and down never look alike: a fall has an outlined bar, an arrow down and a minus, a rise a solid bar and a plus.
- Every state with a figure has its label on the map, with a thin line to it where the state is small. Labels never cover each other.
- Every holiday in the dates has its name on the weekly chart, also when two fall in one week.
- No sparklines inside figure tiles.

## Photos

- Real store photos only, and only from approved recaps on anything a client can see.
- On the dashboard they are a row of recent photos you can swipe or page, all the same size. From about 1200px they stand beside the main figure; below that they are a row under the figures. No single picture fills the page.
- Store, state and date stand under the picture, never on top of it. A long store name takes up to three lines.
- A grid shows full rows: two photos across on a phone, more on a wide screen, never one large column.
- On the dashboard and in reports a photo that fails is left out and the next one takes its place; if none loads, one line says so. A recap is a record: it says how many did not load, with Retry.
- A receipt is not a store photo and is never shown as one. A blurry or dark photo comes last.
- If there is no photo, keep the space out of the layout. Do not draw a stand-in.
- A client never sees an ambassador's full name, a GPS position or a photo from a recap that is not approved, in the caption or in the file name.

## Check-in and shared pages

- Check-in is used on a phone, in a shop, often in bad light. White page, near-black words, 16px fields, buttons 48px or taller, and one clear next step.
- A chosen answer is solid ink with white words, so it shows at arm's length.
- A shared recap or report is a document: white paper in either mode, readable when printed.

## Motion, print, Present

- Movement is short and only shows what changed. All of it stops with `prefers-reduced-motion`.
- Print is black on white. A heading stays with what follows it, a row or picture is not split over two pages, and buttons, inputs and filters are left out. A table of up to twelve rows stays whole under its title, short sections share two columns, and a long list of words may run on (`.spark-print-flow`).
- Present shows the results only, without staff sections.

## What not to do

- No gradients, glows, glass, blur behind panels, grain, confetti or 3D.
- No illustrations or mascots, and no picture in an empty state. Say what is missing and offer the next step.
- No line of small capitals above a heading, and no text in all capitals.
- No capsule-shaped labels or buttons, and no coloured stripe down the side of a box.
- No tinted icon tiles, no rainbow of status colours. If it is not a status, it is ink.
- No shadow on anything that lies flat on the page.
- No new typeface, corner or grey. If a value is missing here, add a token.
- Do not change the Spark wordmark, or make up a client's logo. Use the one on file or the brand's initials.
