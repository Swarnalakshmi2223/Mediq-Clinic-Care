---
name: "MediQ Design System"
description: "A calm, high-legibility healthcare SaaS design system built around medical blue, clinical teal, and clean white surfaces for cross-platform clinic operations."
---

## Overview

MediQ is a modern, cross-platform clinic management system designed for patients, doctors, clinic staff, and administrators. The interface prioritizes clarity, calm reassurance, and elderly-friendly accessibility—using 16px+ body text, 14px+ labels, 48px+ touch targets, high-contrast WCAG AA text (#1F2937 and #4B5563), and icon-paired status chips so color is never the sole indicator.

The visual direction follows a **Corporate / Modern** clinical aesthetic: crisp white cards resting on `#F4F8FD` surfaces with `#E3E8EE` borders, anchored by a trustworthy **Deep Medical Blue** (`#1E5FD6`, hover `#174AAE`) primary and `#EAF1FC` light blue tint for selected cards, chips, and soft highlights. Clinical Teal (`#0FA3A3`) is reserved strictly as a small optional accent (such as the "Live" indicator). Layouts use generous whitespace, clear typographic hierarchy, and consistent `12px–16px` rounded geometry without decorative gradients or visual clutter.

## Colors

The palette uses **Deep Medical Blue** (`primary: #1E5FD6`, hover/pressed `#174AAE`, white text) for primary buttons, active sidebar items, links, and header accents, paired with a **Light Blue Tint** (`#EAF1FC`) for selected cards, chips, and soft highlights. Surfaces step cleanly from pure white cards (`surface-container-lowest: #FFFFFF`) over `#F4F8FD` page backgrounds (`surface`, `background`) with `#E3E8EE` borders (`outline-variant`), `#1F2937` main text, and `#5B6472` secondary text. **Clinical Teal** (`#0FA3A3`) is used only for small highlights like the "Live" indicator, never as a primary color.

Semantic status colors (`success: #22A06B`, `warning: #F59E0B`, `error: #E5484D`, `info: #2F80ED`) use soft tinted container backgrounds with high-contrast foreground text and are always paired with both a text label and an icon.

```yaml
colors:
  success: "#157A50"
  on-success: "#FFFFFF"
  success-container: "#E6F6EE"
  on-success-container: "#115E3B"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  info: "#1A5FB4"
  on-info: "#FFFFFF"
  info-container: "#EBF3FE"
  on-info-container: "#164E96"
  light:
    primary: "#1E5FD6"
    on-primary: "#FFFFFF"
    primary-container: "#1E5FD6"
    on-primary-container: "#FFFFFF"
    secondary: "#174AAE"
    on-secondary: "#FFFFFF"
    secondary-container: "#EAF1FC"
    on-secondary-container: "#174AAE"
    tertiary: "#0FA3A3"
    on-tertiary: "#2C2C2C"
    tertiary-container: "#E6F7F7"
    on-tertiary-container: "#085C5C"
    error: "#C5282E"
    on-error: "#FFFFFF"
    error-container: "#FEECEE"
    on-error-container: "#8E1B20"
    background: "#F4F8FD"
    on-background: "#1F2937"
    surface: "#F4F8FD"
    surface-dim: "#E3E8EE"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#EAF1FC"
    surface-container: "#E3ECFA"
    surface-container-high: "#DAE5F7"
    surface-container-highest: "#D0DEF4"
    on-surface: "#1F2937"
    surface-variant: "#E3E8EE"
    on-surface-variant: "#5B6472"
    outline: "#6B7280"
    outline-variant: "#E3E8EE"
    inverse-surface: "#1F2937"
    inverse-on-surface: "#F4F8FD"
    inverse-primary: "#93C5FD"
    shadow: "#0F172A"
    scrim: "#000000"
  dark:
    primary: "#5CE1E1"
    on-primary: "#003737"
    primary-container: "#0B7C7C"
    on-primary-container: "#E0FBFB"
    secondary: "#93C5FD"
    on-secondary: "#002B5C"
    secondary-container: "#1D68CE"
    on-secondary-container: "#EBF3FE"
    tertiary: "#4FD1D1"
    on-tertiary: "#003737"
    tertiary-container: "#0B7C7C"
    on-tertiary-container: "#E0FBFB"
    error: "#FCA5A5"
    on-error: "#690005"
    error-container: "#8E1B20"
    on-error-container: "#FEECEE"
    background: "#111827"
    on-background: "#F3F4F6"
    surface: "#111827"
    surface-dim: "#111827"
    surface-bright: "#374151"
    surface-container-lowest: "#0B0F19"
    surface-container-low: "#1F2937"
    surface-container: "#263142"
    surface-container-high: "#334155"
    surface-container-highest: "#3F4E63"
    on-surface: "#F3F4F6"
    surface-variant: "#374151"
    on-surface-variant: "#D1D5DB"
    outline: "#9CA3AF"
    outline-variant: "#4B5563"
    inverse-surface: "#F3F4F6"
    inverse-on-surface: "#1F2937"
    inverse-primary: "#0B7C7C"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

MediQ uses an elderly-accessible, high-legibility three-family system with `16px` minimum body text, `14px` minimum labels/chips, and `32px–40px` key numbers (queue tokens, wait times):

- **Red Hat Text** (`headline`): Geometric sans-serif with open apertures for page titles, card headers, and KPI metrics.
- **Instrument Sans** (`body`): Clean neo-grotesque sans-serif for clinical notes, appointment details, schedules, and form controls.
- **Source Code Pro** (`mono`): Monospace for queue token numbers (`A-014`), lab reference ranges, timestamps, and prescription IDs (`tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Red Hat Text"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Red Hat Text"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Red Hat Text"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Red Hat Text"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "Red Hat Text"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.2px
  mono-lg:
    fontFamily: "Source Code Pro"
    fontSize: 34px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: 0.5px
  mono-lg-mobile:
    fontFamily: "Source Code Pro"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: 0.5px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0.2px
```

## Layout & Spacing

MediQ adapts its navigation and grid structure cleanly across platforms without shrinking desktop views onto phones:

- **Desktop & Laptop (`>= 1024px`)**: Persistent left sidebar (`240px`) paired with a sticky top bar (`64px`) and a 12-column fluid content grid (`max-w-[1280px]`) with `24px` gutters.
- **Tablet (`768px – 1023px`)**: Collapsible navigation drawer with 2-column card grids and `20px` page margins.
- **Mobile (`< 768px`, `390px` baseline)**: Single-column stacked layout with `16px` page margins, `16px` card gaps, and a fixed bottom navigation bar (`64px` height + safe area) for primary role destinations.

A strict `4px` / `8px` spacing scale governs all padding, gaps, and margins.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 24px
  page-margin-mobile: 16px
```

## Elevation & Depth

Hierarchy is established primarily through **tonal surface layering** and **subtle ambient shadows** rather than heavy borders:

- **Canvas (`surface`)**: Very light blue-tinted background (`#F5F8FF`).
- **Cards (`surface-container-lowest`)**: Crisp `#FFFFFF` cards with a `1px` low-contrast `outline-variant` hairline (`rgba(195, 198, 213, 0.55)`) and a soft, diffused shadow (`0 2px 10px rgba(0, 25, 69, 0.05)`).
- **Elevated Modals & Popovers**: `#FFFFFF` with `0 10px 28px rgba(0, 25, 69, 0.10)`.
- **No glassmorphism or backdrop blur** on standard cards to guarantee consistent rendering on React Native and Expo Web.

## Shapes

Rounded, approachable geometry softens clinical interfaces while keeping data tables and forms structured. Inner nested elements step down in radius from their parent container.

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is calm, purposeful, and understated. Interactive controls respond immediately; drawers and dialogs decelerate smoothly into place. All animations respect `prefers-reduced-motion` and animate only `transform`, `opacity`, and color properties.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice**: Calm, clear, and reassuring. Speak plainly so patients—including elderly users—understand their queue status, medication timing, and lab summaries without medical jargon. Avoid buzzwords or alarmist phrasing.
- **Capitalisation**: Sentence case for page headings, card titles, buttons, and navigation items; uppercase only for compact status badges or token labels when paired with `label-sm`.
- **Terminology**: Use consistent terms across all roles: *Queue Token* (never "ticket"), *Consultation* (never "session"), *Prescription* (never "Rx order"), *Lab Report* (never "diagnostic sheet").
- **Button and action labels**: Action-oriented verb phrases (`Book Appointment`, `Mark as Taken`, `View Lab Report`, `Check In Patient`) rather than generic `OK` or `Submit`.
- **Informational AI disclaimer**: Any plain-language AI lab report summary must clearly state it is informational only and not a medical diagnosis or treatment recommendation.
- **Numbers & time**: Use `tabular-nums` for queue tokens (`A-014`), wait times (`~18 min`), dosages (`500 mg`), and timestamps (`10:30 AM`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
