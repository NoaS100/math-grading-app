---
name: בודקת
description: A teacher's desk with the student's page on it; Claude's proposals in pencil, her decisions in red ink
colors:
  desk: "light-dark(#d9d5cc, #151513)"
  side: "light-dark(#efebe3, #1c1b19)"
  surface: "light-dark(#fffefb, #24231f)"
  sunk: "light-dark(#ece8e0, #2c2a26)"
  line: "light-dark(#eee9de, #33312c)"
  line-strong: "light-dark(#cfc9bc, #4d4a43)"
  ink: "light-dark(#1d1d1b, #f1eee7)"
  ink-2: "light-dark(#3d3b36, #d8d4ca)"
  ink-3: "light-dark(#5f5b54, #aea99e)"
  on-ink: "light-dark(#ffffff, #151513)"
  red: "light-dark(#cf2328, #ff6b6f)"
  red-fill: "light-dark(#cf2328, #d7333a)"
  red-tint: "light-dark(#fff4f3, #3a1a1b)"
  blue: "light-dark(#1f5fbf, #7fb0ff)"
  green: "light-dark(#11703d, #5fd696)"
  green-tint: "light-dark(#e3f3e8, #15301f)"
  yellow-tint: "light-dark(#fff2c7, #3b3212)"
  yellow-ink: "light-dark(#5f4300, #f3dc8f)"
  pencil: "light-dark(#8a8a86, #8f8b82)"
  pencil-ink: "light-dark(#55554f, #c9c4b8)"
  chrome: "light-dark(#1d1d1b, #0c0c0b)"
  chrome-ink: "#ffffff"
  chrome-ink-2: "#e8e4da"
  chrome-ink-3: "#b9b4a9"
  chrome-raised: "light-dark(#2c2b28, #22211e)"
  chrome-red: "#ff5a5f"
  chrome-green: "#8fd6a8"
  new: "#8fb4ff"
  paper: "#fffefb"
  paper-rule: "#d9e6f5"
  paper-ink: "#1d1d1b"
  paper-ink-3: "#5f5b54"
  hand: "#2a3550"
  page-red: "#cf2328"
  page-blue: "#1f5fbf"
  page-green: "#11703d"
  page-pencil: "#8a8a86"
  page-pencil-ink: "#55554f"
  page-grey: "#6f6f68"
  page-read: "#eef1fb"
  page-read-line: "#c9d2ee"
  page-unsure: "#8a4b00"
typography:
  h1:
    fontFamily: "Heebo, Assistant, sans-serif"
    fontSize: "32px"
    fontWeight: 900
    lineHeight: 1.2
  h2:
    fontFamily: "Heebo, Assistant, sans-serif"
    fontSize: "24px"
    fontWeight: 900
    lineHeight: 1.25
  question:
    fontFamily: "Assistant, 'Segoe UI', Arial, sans-serif"
    fontSize: "19px"
    fontWeight: 800
    lineHeight: 1.4
  lead:
    fontFamily: "Assistant, 'Segoe UI', Arial, sans-serif"
    fontSize: "18px"
    fontWeight: 400
    lineHeight: 1.55
  body:
    fontFamily: "Assistant, 'Segoe UI', Arial, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Assistant, 'Segoe UI', Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.4
  meta:
    fontFamily: "Assistant, 'Segoe UI', Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.4
  grade:
    fontFamily: "Heebo, sans-serif"
    fontSize: "34px"
    fontWeight: 900
    lineHeight: 1
  print:
    fontFamily: "'Frank Ruhl Libre', serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: 1.75
  hand:
    fontFamily: "Caveat, cursive"
    fontSize: "28px"
    fontWeight: 500
    lineHeight: 1
rounded:
  page: "3px"
  tag: "6px"
  small: "10px"
  control: "12px"
  card: "14px"
  sheet: "18px"
  pill: "999px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "20px"
  s6: "24px"
  s7: "28px"
  s8: "40px"
components:
  button-primary:
    backgroundColor: "{colors.red-fill}"
    textColor: "#ffffff"
    rounded: "{rounded.pill}"
    padding: "0 26px"
    height: "54px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 18px"
    height: "54px"
  amount:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "48px"
  bar:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.chrome-ink}"
    height: "56px"
  decide:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "16px 20px"
  side:
    backgroundColor: "{colors.side}"
    padding: "22px 20px"
  tools:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.chrome-ink}"
  page:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.page}"
---

# Design System: בודקת

> B5, 27.12.2026. Built from the two screens the owner approved: by question (`cloud/design/concepts/byq2.html`) and by
> student (`concepts/bystudent.html`). The tokens are `cloud/frontend/ui/tokens.css`; the shared screen styles are
> `cloud/frontend/ui/grade.css`; every component in light and dark is on `cloud/design/system/index.html`. This replaces the
> incumbent system of `app/` (navy band, Rubik, boxes in one centred column), which the owner rejected in three rounds.
> `app/` itself is unchanged: it comes from `main`.

## Overview
**Creative North Star: "Her desk, the student's page, two pens"**

A warm grey desk; on it the student's page, white even in dark mode, fitted whole to the window; beside it a crop of the
lines that matter, enlarged. What Claude proposes is in pencil (grey, dashed, with "?"); what she decided is in red ink.
Only ink goes into the corrected exam. Every screen is read in one order, from the top right (the Hebrew mirror of the F):
**where am I → what this is → the evidence → the decision**, and the decision is last, where the reading ends.

**Key Characteristics:**
- A dark top line (56px) and a dark tools column on the right that folds to a 56px strip; the desk between them.
- A narrow column (380px) for the map: the question in solution order, or the student's exam with every question's score.
- One red filled button per screen, a pill, 54px; everything else outlined.
- The grade in Heebo 900; on the page, a blue hand-drawn circle.
- Hebrew RTL, with every formula isolated LTR (`.math`, `.m`).

## Colors
### The two inks
- **Red** (`--red` #cf2328 / #ff6b6f): taken off (deductions), and the ✓ of the name. Nothing else (the owner, 28.12).
- **Petrol, the accent** (`--acc` #0e5c63 / #5fb8bf, filled `--acc-fill` #0e5c63 / #1b7880, white on it 7.7:1; chosen by the owner,
  28.12, over plum and earth): the bar (`--chrome` #0b3f44), the tools column a shade lighter (`--tools-bg` #17656c), the one next
  step (the primary button), "you are here", what is chosen, what waits for her; the side column takes its light tint (`--side`).
- **Blue** (`--blue` #1f5fbf / #7fb0ff): the grade, keyboard focus.
### Helpers
- **Green** (#11703d / #5fd696): kept, done. **Yellow** (`--yellow-tint` with `--yellow-ink`): a proposal, something that
  waits for her. **Pencil** (#8a8a86): Claude's proposal, dashed, never filled.
### The desk
- `--desk`, `--side`, `--surface` (cards she acts in), `--sunk` (tracks), `--line`, `--line-strong`; text `--ink`,
  `--ink-2`, `--ink-3` (labels; 4.5:1 on desk, side and surface). The "you are here" fill is `--ink` with `--on-ink`.
### The chrome
- `--chrome` (#1d1d1b / #0c0c0b) with `--chrome-ink`, `-2`, `-3`; dark in both modes.
### Paper (the same in both modes)
- `--paper`, `--paper-rule`, `--paper-ink`, `--hand`, and the marks: `--page-red`, `--page-blue`, `--page-green`,
  `--page-pencil`. Anything drawn on the student's page or a crop of it uses these, never the desk colours.
### Named Rules
**The Two Inks Rule.** Red means taken off or do this now; blue means the grade or you are here. Neither decorates.
**The Pencil and Ink Rule.** A proposal is dashed grey with "?"; a decision is solid red. Only ink reaches the PDF.
**The Paper Stays Paper Rule.** The student's page and every crop of it are white in dark mode.

## Typography
**Headings and the grade:** Heebo 900. **Body:** Assistant. **The questionnaire:** Frank Ruhl Libre (it is printed).
**Chosen (28.12):** the owner compared eight Hebrew pairings (`cloud/design/concepts/fonts.html`) and kept this one.
**Handwriting:** Caveat, in mockups only (real pages are scans).
- **h1** 32/1.2: what this is. **h2** 24: a section. **question** Assistant 800 19: the decision's question.
- **lead** 18, **body** 17/1.55, **label** 700 15, **meta** 14 (only for secondary information, never what she must read).
- **grade** Heebo 900 34 (30 in the exam column, 20 per question).

## Layout
- Grid: tools 56px (open 360px) on the right, the reading column `minmax(0,1fr)`, the narrow column 380px; the top line
  across. Reading column padding 20px 40px.
- The page fits the window height (`100vh − bar − 112px`), aspect 1:1.32, with the item card beside it.
- Space in steps of 4: 4, 8, 12, 16, 20, 24, 28, 40.
- Phone (≤ 700px): one column; the narrow column is hidden; the decision is a sheet stuck to the bottom; the tools open as a
  bottom sheet (75vh); the item card comes before the page when the decision is the point (a proposal).

## Elevation & Depth
Flat, by tint. Only two things lift: the page (`--sh-page` 0 16px 40px −18px) and the decision (`--sh-decide`, upward).
Focus is a 3px blue ring.

## Shapes
3px page, 6px tags, 10px crops and small boxes, 12px side buttons, 14px cards, 18px phone sheets, pills for buttons,
amounts and chips. No coloured side stripe on cards.

## Components
- **Top line** (`.bar`): the logo, the crumb (exam › question or student), the questions as pills (done in green).
- **Where am I** (`.where .phase`): the phases on one track: done (green ✓), current (filled ink), next; and one line of
  place ("עומר פרץ · סעיף ג"). On the phone only the current phase shows.
- **What this is** (`.what`): h1 with the math isolated, a lead line, and the rubric's words in a chip (`.rule`).
- **Crop** (`.crop`): name, page, "לא שייך"; three lines of the page (the line, one above, one below); a yellow line when the
  paper was approved ("אצלה זה יחכה כהצעה").
- **Decision** (`.decide`): the question, amounts (`.amount`, the rubric's amount marked "במחוון"), the primary button
  ("בעט: …"), one secondary, and a note of what comes next.
- **Item card** (`.card`): kind tag (`.kind`), title, enlarged crop (`.zoom`), the decision. **Proposal** (`.prop`) with
  the score before and after (`.ba2`).
- **Map** (`.map`): parts as headings; items as dots: dashed (waits), red (decided), filled row (now); "אין" when nothing
  repeats. **Student's exam** (`.exam`): questions with score, not counted at 55%, a red dot on what waits; the total.
- **Tools** (`.tools`): two groups (טופס הבחינה, הציון וההערות), two levels at most, the selected mark's group first; "חדש"
  tag for tools the app does not have yet.
- **Page** (`.pg`): paper, the red margin line, Claude's notes in the margin, the blue circle, a page pill. **Page strip**
  (`.thumbs`): red number for a page with a deduction.
- **Icons** (`cloud/frontend/ui/icons.js`): line icons on a 24px grid, 1.8 stroke, round ends, one style; next to a tool, never in a
  group heading. The owner chose them over emoji (27.12).
- **בכתב ברור** (`.seg`, `.pairs`; C10, first "מה Claude קרא"): a three-way switch, הסריקה · שניהם · בכתב ברור. No screen names Claude (owner, 28.12):
  the work is said impersonally (נבדק, בבדיקה, הובן, נקרא). "שניהם" puts under each
  scan line what Claude read, typed, on a `--page-read` band; a word Claude is not sure of has a dotted `--page-unsure`
  underline and opens a choice. "בכתב ברור" lays the bands over the page; a tap shows the original line. The scan is the default (owner, 27.12); the switch remembers nothing between papers. It is for her
  only: never in the corrected PDF, and grading always goes by the scan. "הקריאה לא נכונה" sends a correction.
- **States**: working (a bar in ink, "אפשר לעבור על מה שמוכן"), nothing to decide ("אין", then move on), error (red tint,
  what happened, that the grade did not change, one way out), after an action (a chrome toast with "↶ ביטול").

## Do's and Don'ts
### Do:
- **Do** keep one red filled button per screen, a 54px pill, for the next step.
- **Do** read every screen in the same order and put the decision last.
- **Do** keep the page and its crops on `--paper` with the `--page-*` marks, in both modes.
- **Do** mark proposals in pencil (dashed #8a8a86, "?") and decisions in ink (solid #cf2328).
- **Do** isolate every formula LTR inside the Hebrew, and use the app's button names exactly.
### Don't:
- **Don't** use red for decoration, or put a second red filled button on a screen.
- **Don't** add shadows, gradients or glass to cards; only the page and the decision lift.
- **Don't** put text she must read under 15px.
- **Don't** put a coloured stripe on the side of a card.
- **Don't** show an empty screen when nothing waits: say "אין" and move on.
- **Don't** use emoji in place of icons: the line icons of `icons.js` only.
- **Don't** let Claude's typed reading replace the scan anywhere she grades or sends: it is a reading aid, shown as a band.
