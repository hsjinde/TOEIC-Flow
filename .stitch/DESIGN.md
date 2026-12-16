# Design System: TOEIC-Flow

## 1. Visual Theme & Atmosphere
**Creative North Star: "Late-Night Subway Reading Lamp" (深夜車廂的閱讀燈)**
A quiet, deeply focused, editorial-grade mobile-first TOEIC daily practice interface for working adults studying during a 15-minute commute. Dark mode is the primary default—calm deep ink-slate, never harsh pure black—so the only bright focal point on any practice screen is the English question stem being read now.
**Aesthetic Philosophy:** Restrained Precision. Zero gamification (no mascots, confetti, rainbow gradients, badges, or decorative glassmorphism). Depth comes solely from three tonal surface layers and crisp 1px hairline borders. Traditional Chinese (`繁體中文`) serves calm navigation at smaller quieter scale; English stems and scores command visual weight.

## 2. Color Palette & Roles
One low-saturation cool slate habitat with **exactly one** signal accent. Green and red appear strictly as transient answer verdicts—never in charts, streaks, tags, or form errors.

### Dark Theme (Primary)
- **Ink Night (`#0F1115`)**: Page canvas background.
- **Slate Surface (`#171A21`)**: Primary cards, nav bars, side panels.
- **Slate Raised (`#1E222B`)**: Inputs, secondary buttons, segmented controls, progress ring tracks.
- **Signal Blue (`#60A5FA`)**: Sole brand accent for progress arcs, active tab, pending daily task borders, primary CTA (max 2–3 focal spots per screen).
- **Signal Blue Wash (`#1C2A3E` / `#60A5FA` 14%)**: Active tab pills, icon badges, hover states, inline formula callouts.
- **Text Bright (`#E8EAF0`)**: English question stems, display scores, primary titles.
- **Text Quiet (`#9AA1AE`)**: Chinese UI labels, explanations, subtitles (>=4.5:1).
- **Text Faint (`#6B7280`)**: Inactive icons, keyboard shortcut hints (`1`–`4`, `Space`), dividers only.
- **Hairline Border (`rgba(232,234,240,0.13)`)**: All flat borders and dividers.
- **Verdict Green (`#34D399`, wash 13%)**: Correct answer option border, text, checkmark only.
- **Verdict Red (`#F87171`, wash 13%)**: Wrong user-selected option only.

### Light Theme (Daylight Co-equal)
- **Paper Day (`#F3F2F2`)** canvas, **Card Day (`#FFFFFF`)** cards, **Oxford Blue (`#1E3A8A`)** & **Wash (`#E7EBF6`)** primary accent, **Text Ink (`#201E1D`)**, **Text Quiet Day (`#5F6570`)**, **Verdict Green Day (`#047857`)**, **Verdict Red Day (`#B91C1C`)**.

## 3. Typography Rules
Asymmetric bilingual hierarchy where English study content always dominates Chinese UI:
- **English Content (`Archivo`, sans-serif)**: Display Score / Flashcard Word `44px` Bold 700 (leading 1.0, English/numbers only); English Question Stem `21px` Regular 400 (airy leading 1.85 — largest body text site-wide); Answer Options `17px` Regular 400 (leading 1.4).
- **Chinese UI (`Noto Sans TC`, sans-serif)**: Page Headline `19px` Bold 700 (never larger than English stems); Body/Explanations `14.5px` Regular 400 (leading 1.85, max 65–72ch); Labels `12.5px` Medium 500; Captions/Hints `11px` Regular 400.
- **Monospace (`JetBrains Mono`)**: `24px` Bold 700 for mock timers, indices, and tabular stats.

## 4. Component Stylings
- **Flat Elevation**: Zero drop shadows on cards, buttons, inputs, and nav. Only modal overlays and floating glossary sheets use diffused shadow (`0 8px 32px rgba(0,0,0,0.4)`).
- **Buttons**: Gently rounded corners (`10px`), full-width on mobile, `52px` min height for thumb reach. Primary: solid Signal Blue with Ink Night bold text. Outline options: Slate Surface + 1px Hairline; answered options morph to 2px Verdict Green/Red with explicit text badges (`正解` / `你的答案`).
- **Cards**: Softly rounded corners (`16px` max), Slate Surface, 1px Hairline, `16px` padding. Pending daily tasks use Signal Blue hairline (`rgba(96,165,250,0.35)`); completed tasks recede to 70% opacity with quiet checkmark.
- **Progress Ring (Signature)**: `120px` diameter, `10px` rounded stroke, Slate Raised track, Signal Blue arc, tabular `2/3` center transitioning quietly to checkmark at `3/3`.
- **Inputs & Controls**: Slate Raised fill, `12–16px` corners, 1px Hairline, Signal Blue focus ring. Form errors use neutral Slate Raised alert (never red).
- **Navigation**: Mobile (<1024px) fixed 4-tab bottom bar (`今日`/`練習`/`統計`/`我的`, 44px touch targets). Desktop (>=1024px) streamlined sticky top bar with logo, concise primary destinations, theme toggle, user chip.

## 5. Layout Principles
- **Thumb-First Mobile (`375px`)**: Primary actions (options, next button, SRS rating, batch bars) anchored in lower viewport above bottom nav. Clean 16px gutters, 14–16px vertical rhythm.
- **Balanced Desktop (`1280px`, max-width `1180px`)**: Purposeful split panes without stretched cards or odd empty grid slots—Today 2-col dashboard, Reading/Mock Part 6-7 side-by-side split, Wrong/Vocab clean single-column master list + sticky right inspector, Stats/Profile balanced bento rows with contextual dirty-only save bar.
- **Motion**: Strictly <=300ms ease-out, limited to answer verdict, progress ring, and explanation expand.
