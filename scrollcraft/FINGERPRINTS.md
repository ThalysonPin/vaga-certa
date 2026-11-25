# Fingerprints

Every site you build with **scroll-craft** gets one row here, appended after it
ships. The registry exists so your next build can prove it is a different page
rather than a re-skin of one you already made.

This file is **yours**. It starts empty on purpose: the gate is about not
repeating *yourself*, so it has nothing to say until you have built something.

The rules and the gate live in the skill's
`references/uniqueness.md`. Short version:

**A new build must differ from EVERY row below on at least 4 of the 6
dimensions.** Four against each row individually, not four on average across the
table. If a planned build fails, change the plan. Never edit a row to make room
for it.

The six dimensions are: **grammar**, **nav treatment**, **hero device**,
**act-sequence shape**, **close pattern**, **signature move**.

Dimension 6 is free, because a signature move is unique by definition. So the
gate really asks for three more out of the remaining five, and a build that
changes only grammar and world will fail it.

---

## The registry

| Build | Grammar | Nav treatment | Hero device | Act-sequence shape | Close pattern | Signature move | World | Port |
|---|---|---|---|---|---|---|---|---|
| vaga-certa (2026-11-24) | Split stage | Fixed vertical divider: split pill "Antes / Vaga Certa" as wordmark, act ticks and progress knob on the line; mobile: top strip with a grey/blue balance bar | Natural-flow 50/50 split, two layered DOM resume sheets per side (back sheet, mid sheet, front post-it/badge) with scroll parallax + pointer depth | 8 acts, ~12.6vh: flow(parallax) > pin 2.3 (pen rings via --sc-p) > flow+in (authored silence) > pin 3.6 PEAK > flow+count > flow+reveal+tilt > flow+in (Q left / A right) > flow collapse | Collapse: divider slides to the left edge (--k), the winning column takes full width, CTA left + price card slides in right; footer fades in | Lines of the old resume cross the divider and are rewritten at the divider line itself (clip-path split at the seam) | Paper and DOM documents, white and cobalt, no photography | 3000 |

*(empty: your first build has nothing to clear, so build whatever the interview
points at. From the second onwards, this table is the constraint.)*

---

## What is taken

Add a bullet here whenever a build claims something a later build should avoid
reusing: a grammar, a nav treatment, a close pattern, a signature move, an
act-count-and-length band. The shared columns are what the next build inherits
as a constraint, so writing them down is the whole point.

- Split stage grammar with the divider as the rewriting seam (vaga-certa).
- Collapse close driven by a root --k variable (vaga-certa).
- Hero made of DOM-built document sheets instead of media (vaga-certa).

---

## Appending a row

After shipping, add one line to the table and one bullet to **What is taken** if
the build claimed something new. Fill every column. Say what the build shares
with existing rows.

Rows are append-only. A build that has been superseded stays in the table,
because the space it occupies is still occupied.

---

## Worked example

The skill's author kept a registry of twelve builds across eight page grammars.
If you want to see what a filled-in table looks like, and which shapes tend to
collide, read `EXAMPLES.md` in the scroll-craft repository. Treat it as
illustration only: those rows are somebody else's builds and they do **not**
constrain yours.
