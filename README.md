# ClassRescue

Simple, clash-free timetable disruption fixer built for **AIgnite 2026** (ACES, Dept. of Computer Engineering, JSPM's RSCOE, Pune).

## How to Run

Open [index.html](index.html) directly in any browser — no install or build step required.

Optionally serve locally:
```bash
npx serve .
```
or
```bash
python -m http.server 8000
```

## Architecture

- **`solver.js`** — Pure deterministic core logic: exact sample timetable & free-period registry, independent clash validator (teacher, class, room, lab-only check), stateful disruption chaining, earlier-fix repair, reschedule option finder, and student notice formatter.
- **`parser.js`** — Message translator with a built-in rule-based NLP parser (works offline out of the box) plus optional live Gemini AI parsing (`gemini-2.5-flash`) via the **AI Key** button in the header.
- **`index.html`, `styles.css`, `app.js`** — Clean single-page UI with highlighted diffs, live resource availability pills, alternative swap buttons, one-click notice copy, Undo, and Reset.

## Deploy

Upload the `classrescue/` folder directly to Vercel, Netlify, or GitHub Pages (static site, zero build command needed).
