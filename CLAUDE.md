# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — Vite dev server on port 5173 (HMR)
- `npm run build` — TypeScript project-references build (`tsc -b`) followed by `vite build`. Run this before claiming a change is done — it catches type errors that `dev` skips.
- `npx tsc --noEmit` — fast type-check only, no emit
- `npm run lint` — ESLint over the repo
- `npm run preview` — serve the production build locally

There is no test runner. To verify gameplay changes, run the dev server and exercise the bet → roll → resolve flow manually (or via the `Claude_Preview` MCP if available).

## Architecture

This is a single-page React + TypeScript craps simulator (Pass / Don't Pass / Come / Don't Come / Place / Buy / Lay / Field / Hard ways / Props / Horn / **C&E** / **ATS bonus**). The codebase is organized around a strict **engine ↔ store ↔ UI** separation.

### Layers

```
src/engine/     — pure functions, no React, no DOM
src/state/      — Zustand store; the only place that mutates game state
src/components/ — React UI; reads store via hooks, dispatches actions
```

A roll never touches the engine directly from the UI. The flow is always: user click/drag → store action → store calls `resolveRoll()` (pure) inside its async `roll()` action → store commits the result and pushes a `HistoryEntry`.

### Types are the contract

`src/engine/types.ts` defines `BetSpotId` as a discriminated string union. **It is the source of truth for every bet on the table.** When adding a new bet:

1. Add the new id(s) to `BetSpotId` in `engine/types.ts`
2. Add the payout entry/branch in `engine/payouts.ts` (and to `computeWinnings` if non-trivial)
3. Add a resolution branch in `engine/engine.ts` (`resolveRoll`)
4. Render a `<BetSpot id="...">` somewhere in `components/CrapsTable.tsx`

The `BetMap` is `Partial<Record<BetSpotId, number>>` — only positive amounts are present; resolved bets are deleted from the map.

### Bet resolution conventions

`resolveRoll(input)` returns `{ resolution, betsAfter, comePointsAfter, dontComePointsAfter }`. Each per-bet result has a `state` of `won` / `lost` / `push` / `standing`:

- **`standing`** → bet remains in `betsAfter`; no bankroll change.
- **`won` / `lost` / `push`** → bet is normally deleted from `betsAfter`. The `record()` helper in `engine.ts` handles bankroll accounting and deletion in one call. Use it for one-shot resolutions.
- **Stays-up wins** — handled by the `recordStaysUp()` helper. The bet stays in `betsAfter` (only winnings flow back; stake stays on the table), so the player doesn't need to re-place it next roll. Used by:
  - Place / Buy / Lay / Hard ways (long-standing convention; their winning branches in the engine set `returned = winnings` and re-write `betsAfter[id] = stake`)
  - Pass Line / Don't Pass — both come-out and point-phase wins
  - Field — every winning total (2, 3, 4, 9, 10, 11, 12)
  - Come (on come-spot 11 only — a 7 still pays the come bet but **returns the stake**, since a 7 in point phase wipes the come-points to its right and leaving the come stake up would be confusing)
  - Don't Come (when winning on the dont-come spot itself — 2/3)
  - Horn and C&E (one-roll combos on 2/3/11/12) — wins stay up
  - One-roll props: SEVEN / Any-Craps / prop-2 / prop-3 / prop-11 / prop-12 / Eleven (E circle) — wins stay up
- **Come / Don't Come** travelling to a number does **not** call `record` — it produces a `standing` result and writes the stake into `comePointsAfter[number]` / `dontComePointsAfter[number]`. The travelled bet is later resolved by separate loops in the engine.
- **Place** bets are "off" on come-out (always `standing`, no resolution). They become live during point phase. Buy and Lay are modeled the same way for parity, except Lay is also live on come-out (it just bets that 7 hits before the number, which works in any phase).
- **Horn** — split-stake combo on 2/3/11/12; mirrored from `HORN_NET_MULT` in `payouts.ts`.
- **C&E** (`'cne'`) — one-roll combo, half on Any Craps and half on Eleven; uses `CNE_NET_MULT` in `payouts.ts`. Net pays **3:1 on 2/3/12**, **7:1 on 11**, otherwise lose.
- **ATS** state (`atsHits`) only mutates when **at least one ATS bet (`ats-small`, `ats-tall`, or `ats-all`) is currently on the table** — pre-bet rolls don't pre-load the tracker. With an active ATS bet, **any 7 (come-out or point-phase) resets the tracker and marks the bet `lost`**. Without any active ATS bet, the tracker is frozen but a true seven-out (`phase === 'point' && total === 7`) still wipes it as game-state hygiene between shooters. **Payouts: 35:1 / 35:1 / 175:1**. Buy and Lay pay true / reverse-true odds, with a **5% commission** (`COMMISSION_RATE` in `payouts.ts`) deducted from the winnings on a win. **Buy** charges commission on the original *stake* ($10 Buy-10 grosses $20 minus $0.50 = $19.50 net). **Lay** charges commission on the *win amount* — since the lay stake is larger than the win, charging on the stake would be punitive ($20 Lay-4 grosses $10 minus $0.50 = $9.50 net).

The `bankrollDelta` returned from the engine is what's added to bankroll (returned amounts on resolution + winnings on standing place/buy bets). The store further normalizes the user-facing delta in `HistoryEntry.bankrollDelta` to `bankrollAfter - bankrollBefore`.

**Cent-precision payouts.** Money values are dollars (`number`), but every payout calculation routes through `floorToCents(amount)` (in `engine/payouts.ts`) which truncates to two decimal places. So $1 on Place-5 (true odds 7:5) wins exactly $1.40 — never $1 (old integer truncation) and never $1.4000…1 (float drift). The store re-floors `bankrollAfter = floorToCents(before.bankroll + bankrollDelta)` on every roll for defence. Display side: `TopPanel`'s `Display` formats Credit / In Play with `minimumFractionDigits: 2`, so amounts always show two decimals.

### Store + persistence

`src/state/store.ts` uses Zustand with `persist` middleware. The localStorage key is **`craps-game-state-v1`** — bump the version suffix to invalidate saved games when the persisted shape changes. `partialize` controls which fields persist; transient UI state (`selectedChip`, `isRolling`, `lastRoll`) is intentionally excluded.

The store owns the only async action: `roll()` waits ~700ms for the dice animation, *then* calls the engine, then commits. UI components react via selectors; nothing else schedules timers against game state.

**Selected chip default.** `initialState.selectedChip = 5` and `ChipButton`'s `onClick` always sets the value (never `null`) — the rack always has exactly one chip selected. Clicking the currently-selected chip is a no-op, by design.

**Per-chip Undo.** `undoStack: Array<{ spot, value }>` (transient, not persisted) records every chip placed via `placeSpecificChip`. `undoLastBet()` pops the top of the stack and refunds that single chip. The stack is cleared by:
- `roll()` — undo doesn't span rolls
- `clearAllBets`, `removeBet`, `removeOneChip`, `moveBet`, `repeatLastBets` — any rebalancing makes per-chip entries inconsistent

The **Undo** button in `BottomPanel` (left of Clear, amber) is disabled when `undoStack.length === 0`. The Clear button is unchanged — still enabled whenever there are clearable bets and we're not mid-roll.

### Bet locking

`isSpotLocked(spot, phase, bets)` (exported from `state/store.ts`) is the single source of truth for "can the player edit this spot right now?". Lock rules:

- **Come / Don't Come** — locked during the **come-out** phase (those bets need a point to travel to).
- **Pass Line / Don't Pass** — when the puck is **ON** (point phase), only editable if a bet already exists on that spot. With no bet, the spot is locked: a fresh wager has to wait for the next come-out.
- **Pass Odds / Don't Pass Odds** — only editable when the puck is **ON** AND the matching flat bet (pass-line or dont-pass) is on the table. Otherwise locked. The function reads `bets['pass-line']` / `bets['dont-pass']` to know.

Every mutation action in the store (`placeSpecificChip`, `moveBet`, `removeBet`, `removeOneChip`, `clearAllBets`, `undoLastBet`) consults this helper with the current `s.bets` and bails out if the spot is locked. `<BetSpot>` mirrors the check (subscribing to `s.bets['pass-line']` and `s.bets['dont-pass']` so the lock stays reactive) and adds a `locked` CSS class that dims the spot and kills its hover effect — there is no lock icon (the dimmed appearance is the only indicator).

If you ever need to add more lock conditions, extend `isSpotLocked` — do not add per-action checks in the store or duplicate the logic in components.

**Contract-bet locks (`isBetLocked` + `lockedBets`).** Distinct from `isSpotLocked` (which gates *adding* chips to an empty/specific spot), the `lockedBets: BetSpotId[]` array tracks individual bets that are physically locked on the table — they cannot be moved, removed, undone, cleared, **or even added to** by any action. The lock rules are applied inside `roll()`:

| Trigger | Bet that locks |
|---|---|
| Puck transitions OFF→ON | `pass-line`, `dont-pass` (whichever has a wager) |
| Any non-7 roll while an ATS bet is on the table | `ats-small`, `ats-tall`, `ats-all` (each whose bet survives) |
| Come / Don't-Come bet travels to a number | The travelled stake in `comePoints[N]` / `dontComePoints[N]` (which is already non-removable; the C/DC indicator badge in `PlaceBuyLayCell` renders with `locked` for the visual cue) |

The locked list is pruned each roll: any ID whose underlying bet was just resolved away by the engine drops off automatically. It IS persisted in `partialize`, so contract bets stay locked across reloads. Every removal AND addition path (`placeSpecificChip`, `moveBet`, `removeBet`, `removeOneChip`, `clearAllBets`, `undoLastBet`) calls `isBetLocked(spot, s.lockedBets)` and bails out. Visually, `<BetBadge locked />` adds a small lock-glyph badge in the upper-right of the chip via the `Chip` component.

### Drag-and-drop

`src/components/dnd.ts` is a thin HTML5 drag/drop wrapper. Two payload kinds:

- `{ kind: 'rack', value }` — a fresh chip from the chip rack
- `{ kind: 'bet', spot }` — an existing bet being moved or removed

`<BetSpot>` is both a drop target (accepts both kinds) and, when `amount > 0`, a drag source for the placed bet badge. Drop on another spot ⇒ `moveBet`; drop with `dropEffect === 'none'` (anywhere outside any spot) ⇒ `removeBet` (refunds stake).

**The `App.tsx` `swallowDrag` handler — and its critical guard.** App's root `onDragOver` accepts drags over the document and sets `dropEffect = 'none'` so outside-drops register cleanly for the bet's `onDragEnd` refund logic. The handler **MUST early-return when `e.defaultPrevented` is true**, otherwise the bubbled event from a BetSpot's `onDragOver` (which set `dropEffect = 'move'`) gets overwritten back to `'none'` — and a `'none'` drop effect causes the browser to silently skip the drop event, breaking bet placement. Do not remove the `defaultPrevented` guard.

**Selected chip drag image.** A selected chip in the rack has a `ring-4 ring-gold-400/80 -translate-y-1` styling. The browser's default drag image is a snapshot of the live element, which would include those effects. `ChipButton`'s `onDragStart` mutates the chip's classList synchronously to strip those classes (so the snapshot — captured at the end of the dragstart handler — sees the bare chip), then restores them via `setTimeout(0)`. **Do not add cloning/setDragImage workarounds** — appending an offscreen clone to `document.body` confused some browsers' drop targeting in earlier attempts.

### UI building blocks

- **`BetBadge`** — the value pill rendered on every bet spot for any active wager. Three sizes (`sm`/`md`/`lg`); per-amount theming is intentionally a future hook (the body/border/text colors live in one place).
- **`ChipStack`** — still used in `PlaceBuyLayCell` for the secondary "C:" / "DC:" chip indicators on a place number when a Come / Don't Come bet has travelled there.
- **`MiniDie`** — inline SVG die. Default body is **red (#dc2626)** with **white pips** to match casino-style dice. Used on hard-way labels (`hard-4` shows `⚁⚁`, etc.), horn props (2/3/11/12), `BAR ⚅⚅` on Don't Pass / Don't Come, and history pills. Override via `body`/`pip` props.

### Layout / fixed game size

`App.tsx` locks the game to **1300×800** via inline `style={{ width: 1300, height: 800 }}` on the inner wrapper. The outer wrapper is `flex items-center justify-center` with `overflow-auto` so the game centers in larger viewports and scrolls in smaller ones. Don't switch this back to a fluid layout without explicit instruction.

### Top panel & history

The top panel (`TopPanel.tsx`) is **black with white text**, no title. Layout: `Credit · In Play` on the **left**, `ADD MONEY` / `CASH OUT` on the **right**. Below that is the inline **history strip**: recent rolls as dice-pill chips color-coded by outcome (emerald=win, rose=loss, gold=neutral, rose-ring=seven-out) with running `+won −lost ±net` totals and a `MORE` toggle. There is no separate History modal — `HistoryModal.tsx` exists in the tree but is unmounted; either delete it or repurpose it before relying on it.

### Craps table layout (CrapsTable.tsx)

The felt is a 12-col grid split 9 / 3 between left and right blocks, with a fixed header row above.

```
┌─────────────────────────────────────────────────────────────────────────┐
│ ATS strip (3 × 200px, left col-span-9, justify-start)  | ATS counter    │  header (h-14)
├─────────────────────────────────────────────────────────────────────────┤
│ Puck row (left only, 7-col grid, h-14)                 | spacer (h-14)  │
│ Place numbers + DON'T COME (7-col grid, flex-[2])      | Hard ways 2x2  │
│ COME (flex-[0.55])                                     | C / C&E / E    │
│ FIELD (flex-[1.0])                                     | SEVEN          │
│ DON'T PASS / DP ODDS (flex-[0.55])                     | Horn props 2x2 │
│ PASS LINE / PASS ODDS (flex-[0.55])                    | HORN BET       │
└─────────────────────────────────────────────────────────────────────────┘
```

Notes on this layout:

- **Puck row** sits above the place numbers as a 7-column grid matching them. The `<Puck>` floats in the column corresponding to the current state — over **DON'T COME** when `phase === 'come-out'`, over the point number when `phase === 'point'`. The puck shows just `ON` / `OFF` (no point number) and is 40px diameter.
- **DON'T COME** is the 7th cell in the place numbers row (not a separate banner). It uses the stacked `BarLabel` (4 lines: `DON'T` / `COME` / `BAR` / dice).
- **DON'T PASS** uses the inline `BarLabel` ("DON'T PASS BAR ⚅⚅" on one row).
- **COME** text is **red** (`!text-red-400`); **PASS LINE** text is **blue** (`!text-blue-400`). The `!` prefix is required because `BetSpot`'s base class is `text-gold-400`.
- **HORN BET** is a single bar at the bottom of the right column (not a center-spanning cell). It and **SEVEN** share the same `flex-[0.35]` so their heights match.
- **Hard ways** and **horn props** both use `flex-[1.2]` so all eight dice-bet cells are the same size.

### Border / gap convention

All bet-spot borders are **3px solid gold** (`border-[3px] border-solid border-gold-500/70`), no rounded corners. Adjacent bet spots on the **left column** sit flush with no gap between them; their borders are merged into a single 3px line via negative margins:

- Cells in the same row → `-ml-[3px]` on every cell after the first
- Stacked rows → `-mt-[3px]` on every row after the first
- The right column's hard ways 2×2 and horn props 2×2 use the same trick. Below SEVEN, the horn props grid has `-mt-[3px]`; below the horn props, HORN BET has `-mt-[3px]`.

The ATS strip uses `-ml-[3px]` between SMALL/ALL/TALL for the same reason. **Don't change `border-[3px]` without also updating every `-ml-[3px]` / `-mt-[3px]` to match** — they must stay equal so adjacent borders overlap exactly.

### Place / Buy / Lay cell layout

Each of the six place numbers (4, 5, 6, 8, 9, 10) is a multi-zone cell rendered by `PlaceBuyLayCell` in `CrapsTable.tsx`. **6 and 9 render as the words "SIX" and "NINE"** (rotated −10°) to disambiguate at a glance — this is enforced by a conditional in the cell's big background numeral.

```
┌──────────┬──────┐
│ COME pt  │ LAY  │   ← top-left: travelled come chip; top-right: LAY drop zone
├──────────┴──────┤
│ DC pt           │   ← left of the big numeral: travelled don't-come chip
│   N or word     │   ← center: large decorative numeral, or "SIX"/"NINE" rotated −10°
├──────────┬──────┤
│ PLACE    │ BUY  │   ← bottom-left / bottom-right: PLACE / BUY drop zones
└──────────┴──────┘
```

Each `BetSpot` zone has its own `BetSpotId` (`buy-N`, `place-N`, `lay-N`); the C/DC chip indicators are *display-only* (the actual travelled stakes live in `comePoints` / `dontComePoints` on the store). The cell border is uniform across all six numbers — there's no special highlight for the current point (the puck above the column is the only point indicator).

### Dice / roll flow

The table doesn't show dice in steady state. While `isRolling` is true, the `<Dice>` component (size 32) spins inside the top panel's `RollStrip`. When the roll resolves, `RollStrip` swaps to static dice + the roll total displayed in gold, and that pair persists until the next roll. There is no separate popup or flash-message overlay — `flashMessage` and its advisory texts ("Place a bet before rolling.", "Not enough money to repeat that bet.", post-roll outcome strings) were removed; ROLL is silently a no-op when the player has no bets, and the spacebar shortcut also gates the dice sound on `totalAtRisk > 0`. The dice are **red with white pips** everywhere they render.

The `Puck` deliberately does **not** rotate on phase change — only a subtle scale pulse — because rotating flipped "OFF" upside-down. Keep it that way.

### FIELD bet rendering

The `field` BetSpot is laid out as a single row of numbers with circled edges and a "FIELD" label below. Specifically:
- `2` is wrapped in `FieldEdge` with `PAYS DOUBLE` caption above and below the circled numeral
- `12` likewise has `PAYS TRIPLE`
- The middle numbers (3 · 4 · 9 · 10 · 11) are plain text separated by `FieldDot` separators
- The text "FIELD" is centered on a second line below

This visual structure matches a real craps table; the engine resolution still uses `FIELD_PAYOUT_2 = 2`, `FIELD_PAYOUT_12 = 3`, `FIELD_PAYOUT_OTHER = 1` for the actual math.

### Keyboard shortcuts

`App.tsx` registers a window `keydown` listener: **Spacebar triggers `roll()`**. The handler ignores key events whose target is an `<input>`, `<textarea>`, or `contenteditable` so the Add Money modal still accepts space-typing.
