---
name: בודקת
description: A teacher's red pen on the student's own page, with Claude doing the first pass
colors:
  ink: "light-dark(#18202e, #e9edf4)"
  mute: "light-dark(#5b6576, #a3adbd)"
  bg: "light-dark(#ffffff, #121722)"
  card: "light-dark(#f5f7fa, #1a2130)"
  line: "light-dark(#e3e7ee, #2a3343)"
  band: "light-dark(#16233b, #0c1220)"
  band-ink: "#f3f6fb"
  correction-red: "light-dark(#cf2328, #ff5a5f)"
  grade-blue: "light-dark(#1f5fbf, #6ea6ff)"
  ok-green: "light-dark(#11703d, #4cd18a)"
  pending-yellow: "light-dark(#fff1a8, #4a4210)"
  finding-orange: "light-dark(#e07a10, #ffaa4d)"
  page-ink-red: "#d0021b"
  page-grade-blue: "#1450c8"
  paper: "#fffefb"
  paper-grid: "#d9e6f5"
  pencil: "#2a3550"
typography:
  display:
    fontFamily: "Rubik, Assistant, sans-serif"
    fontSize: "clamp(30px, 4.4vw, 46px)"
    fontWeight: 700
    lineHeight: 1.1
  headline:
    fontFamily: "Rubik, Assistant, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.1
  title:
    fontFamily: "Rubik, Assistant, sans-serif"
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.1
  body:
    fontFamily: "Assistant, 'Segoe UI', Arial, sans-serif"
    fontSize: "17px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Assistant, 'Segoe UI', Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.4
  grade:
    fontFamily: "Rubik, sans-serif"
    fontSize: "52px"
    fontWeight: 700
    lineHeight: 1
  hand:
    fontFamily: "Caveat, cursive"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
rounded:
  page: "6px"
  input: "10px"
  button: "12px"
  box: "16px"
  drop: "18px"
  pill: "999px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "22px"
  xl: "28px"
  page-gutter: "20px"
components:
  button-primary:
    backgroundColor: "{colors.correction-red}"
    textColor: "#ffffff"
    rounded: "{rounded.button}"
    padding: "0 22px"
    height: "48px"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "0 22px"
    height: "48px"
  button-finish:
    backgroundColor: "{colors.grade-blue}"
    textColor: "#ffffff"
    rounded: "{rounded.button}"
    height: "48px"
  header:
    backgroundColor: "{colors.band}"
    textColor: "{colors.band-ink}"
    height: "64px"
  box:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.box}"
    padding: "22px"
  mark-card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.button}"
  input:
    backgroundColor: "{colors.bg}"
    rounded: "{rounded.input}"
    padding: "8px 12px"
    height: "48px"
---

# Design System: בודקת

> Recorded by `/impeccable document` (scan mode) on 26.12.2026 from `app/index.html` (all the CSS of the app is in its
> `<style>`) and the page drawing in `app/engine.js`. It describes the incumbent system as it is: the starting point for
> B4 and B5, not a new design. The qualitative names (the North Star, the colour names) are my proposals, since the
> question round could not run; the owner confirms or renames them.

## Overview
**Creative North Star: "The red pen on her own desk"**

Everything comes from one scene: a teacher at her table with a pile of exams, a red pen and a blue one. The chrome is quiet
and dark (a navy band with faint handwritten math), so the only loud colours on screen are the ones she would use on paper:
red for what was taken off and for the one thing to do next, blue for the grade. The student's page is shown as paper,
white even in dark mode, with Claude's corrections written on it, not floating over it.

Rejected on purpose (REQUIREMENTS.md §5): purple-blue gradients, frosted glass, soft shadows on everything, a rounded card
for everything, a huge centred headline, emoji standing in for icons, filler copy, and every screen as the same card grid.

**Key Characteristics:**
- Navy header band with ∫ π √x Σ x² △ ∞ ½ in Caveat at 8% opacity, rotated −3°.
- One red filled button per screen; everything else outlined.
- The grade in Rubik, in blue; on the page, a blue hand-drawn circle.
- Hebrew RTL throughout, with math isolated LTR (`.math{direction:ltr;unicode-bidi:isolate}`).
- Light and dark with `light-dark()`, and her own choice wins over the system.

## Colors
Two inks on a neutral desk: red and blue carry meaning, everything else steps back.

### Primary
- **Correction Red** (light #cf2328 / dark #ff5a5f): the primary action, points taken off, "מחכים לך" counts, destructive
  links. On the page itself the ink is #d0021b.
- **Grade Blue** (light #1f5fbf / dark #6ea6ff): the grade, selection and focus (`:focus-visible` 3px), the "finish"
  button (לטבלת הציונים), links. On the page, #1450c8 for the circled grade.

### Secondary
- **Approved Green** (#11703d / #4cd18a): points kept (✓ 50%), approved papers, done steps.
- **Pending Yellow** (#fff1a8 / #4a4210): her open decisions and notices (two windows open, a question for her).
- **Finding Orange** (#e07a10 / #ffaa4d): something Claude found that needs her look (בדיקה חוזרת, "חסר הסבר").

### Neutral
- **Desk Navy** (#16233b / #0c1220): the header band, the toast.
- **Ink** (#18202e / #e9edf4) and **Mute** (#5b6576 / #a3adbd): text and secondary text.
- **Card** (#f5f7fa / #1a2130), **Line** (#e3e7ee / #2a3343), **Background** (#ffffff / #121722).
- **Paper** (#fffefb), **Paper grid** (#d9e6f5), **Pencil** (#2a3550): the student's page as drawn.

### Named Rules
**The Two Inks Rule.** Red means "taken off" or "do this now"; blue means "the grade" or "you are here". Neither is used for
decoration.
**The Paper Stays Paper Rule.** The student's page is white in dark mode too, because the PDF she sends back is.

## Typography
**Display Font:** Rubik 700, for headings, the logo and the grade. **Body Font:** Assistant 400/600/700, 17px/1.55.
**Hand Font:** Caveat 500/700, for math, the header symbols and handwriting touches.

### Hierarchy
- **Display** (Rubik 700, clamp(30px, 4.4vw, 46px), 1.1): the page title (the exam's name, the student's name).
- **Headline** (Rubik 700, 24px): section titles (בדיקה, התלמידים).
- **Title** (Rubik 700, 19px): box titles.
- **Body** (Assistant 400, 17px, 1.55, measure 62ch for lead text): everything she reads.
- **Label** (Assistant 600, 14–15px, Mute): table heads, meta lines, breadcrumbs. 13px appears in notes and page numbers:
  below the 17px floor of REQUIREMENTS.md §4.
- **Grade** (Rubik 700, 52px on the paper screen, 30px in bars, Grade Blue).

## Layout
- One centred column, `max-width: 1240px`, 20px gutters (`.wrap`). On a 1920px screen about 340px stay empty on each side
  (ux-review: the most repeated problem).
- The paper screen breaks out of it: page width from the window height (`--pgw: (100vh − header − bar − 24px) × 1.45`), a
  side panel of 380–520px, sticky under the header and the review bar (`.rvbar`, sticky).
- Header 64px, sticky; on the phone it wraps to 160px with the menu on a second row and the icons on a third.
- Spacing is ad hoc in 6/8/10/12/14/16/18/20/22/26/28px; no scale is defined.
- One breakpoint in use: 900px (`.grid2` to one column).

## Elevation & Depth
Mostly flat, separated by tint (Card on Background) and 1px Line borders. Shadows in use:
- `0 2px 14px #0002` on the student's page (`.pg`): the page lifts off the desk.
- `0 6px 24px #0004` on the toast.
- `0 0 0 2px var(--blue)` as a selection ring on a mark card.

## Shapes
Radii: 6px page, 10px inputs and small boxes, 12px buttons and mark cards, 16px boxes, 18px drop zones, pill for counts and
step chips. Mark cards carry a 5px start-side colour bar (red, green, orange, rose) on a 12px radius; the detector flags this
as a "side-tab" pattern (10 on one paper). Drop zones use a 3px dashed border, solid green once a file is in.

## Components
- **Button** (`.btn`): 48px tall, 12px radius, 700 18px. Primary filled Correction Red; `.sec` outlined in Line; `.blue`
  filled Grade Blue for "finish"; `[disabled]` at 45% opacity. Hover brightens by 7%.
- **Header**: Desk Navy band, the logo (✓ in a 34px red circle + "בודקת" Rubik 24px), menu links (המבחנים שלי, התלמידים
  שלי, הכללים שלי), and two outlined pills (⚑ דיווח על תקלה, ◐ כמו ב־Claude).
- **Step chips** (exam screen): five pills (העלאת המבחנים, בדיקה של Claude, מעבר ואישור, בדיקה חוזרת (לא חובה), ציונים)
  with a numbered circle, done in green, current ringed in blue.
- **Box** (`.box`): Card tint, 1px Line, 16px radius, 22px padding.
- **Student row** (`.srow`): name, note (blue "חדש, מוכן לך", orange for what waits), grade, ✓; grouped in `<details>`
  (מחכים לך, לא הצליחו, עוד לא נבדקו / Claude בודק, אושרו) with a pill count.
- **Progress track**: 14px blue bar with a ✏️ at its end.
- **Review bar** (`.rvbar`, sticky): student name with ‹ ›, the grade, one chip per question (שאלה 1 · 95%), איך מחושב
  הציון, ↶ ביטול, + הוספת הורדה, ✓ אישור המבחן (primary), הורדה.
- **Page** (`.pg`): the scan on a canvas, the red margin line, Claude's notes in the margin, the blue grade circle, page
  number pill (דף 1), hit areas over each mark.
- **Mark card** (`.card`): one per mark in the side panel, with amount (✓ 50%, ① −5%), question and part, and the reason.
- **Toast**: Desk Navy, bottom centre, 12px radius.

## Do's and Don'ts
### Do:
- **Do** keep one Correction Red filled button per screen, for the next step.
- **Do** keep the grade in Grade Blue and Rubik, and the page white.
- **Do** use the header band and its math symbols on every screen.
- **Do** isolate every formula LTR inside Hebrew text.
- **Do** use the button names exactly as in the app and her guide.

### Don't:
- **Don't** use red for anything decorative, or a second red filled button on the same screen (today "שמירת התיקון" competes).
- **Don't** add gradients, glass or soft shadows to boxes; only the page and the toast lift.
- **Don't** use emoji as icons in new work (today: ✏️ on the track, 🎉 in the end message, 🔍 on הגדלה).
- **Don't** put text under 15px for anything she must read.
