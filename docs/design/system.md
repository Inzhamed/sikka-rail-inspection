# Design system

## Principles

1. **Warm means someone has to repair it.** Errors, alerts, delete and sign-out are ink. Photographs are the exception,
   because rust and timber are warm, so boxes drawn on photos carry a white keyline.
2. **The photo is the interface.** Photos and maps are square-cornered and never framed as cards.
3. **Colour is never the only cue.** Every severity has its own shape.
4. **A rail joint is not damage.** It is part of the track, shown in cool blue as "Monitor".
5. **Structure must mean something.** No card grids, no pills, no uppercase labels, no decorative numbering.

## Wordmark

A cobalt sign plate with an inset white keyline, Arabic above Latin, and one small gap in the bottom line: a rail joint.
Both words are outlines in `frontend/src/components/nameplate-path.ts` (Noto Kufi Arabic and DINish, SIL OFL 1.1), so the
site ships no Arabic font.

### Tokens

| Token (shadcn variable) | Light | Dark |
|---|---|---|
| Ballast (`background`) | #EDF0F1 | #17212B |
| Paper (`card`, `popover`) | #FFFFFF | #202D39 |
| Sunk (`muted`, `secondary`) | #E1E6E8 | #111A22 |
| Ink (`foreground`, `destructive`) | #14212B | #EAEFF2 |
| Slate (`muted-foreground`) | #4C5B66 | #AAB7C0 |
| Line (`border`, decorative) | #CBD3D7 | #364653 |
| Control (`input`) | #75838D | #7E8F9B |
| Plate (`primary`, white text) | #12408F | #2F63C4 |
| Link and focus (`ring`) | #12408F | #9DBDF5 |
| Tint (`accent`, selected) | #E3EAF6 | #24395A |
| Map ground | #E4E9EB | #1B2732 |

| Text pair | Light | Dark |
|---|---|---|
| Ink on ballast / paper / sunk | 14.30 / 16.38 / 13.01 | 14.06 / 12.12 / 15.17 |
| Slate on ballast / paper / sunk | 6.12 / 7.01 / 5.57 | 7.95 / 6.85 / 8.57 |
| White on plate | 9.74 | 5.67 |
| Link on ballast / paper | 8.51 / 9.74 | 8.56 / 7.37 |
| Ink / slate on tint | 13.54 / 5.80 | 10.03 / 5.67 |
| Control border on paper | 3.90 | 4.20 |

| Severity | Shape | Light | Dark | Tag text on light value |
|---|---|---|---|---|
| Critical | Filled diamond | #A8121C | #F0524A | White, 7.59 |
| High | Filled triangle | #CF4711 | #F57A31 | White, 4.60 |
| Medium | Filled square | #EE9A2B | #FFB847 | Ink, 7.25 |
| Monitor (API `low`) | Ring | #12408F | #9DBDF5 | White, 9.74 |
| Resolved | Tick | #6B7A85 | #8C9AA5 | none |

- **Separation:** warm steps get darker as severity rises. The closest pair in simulated red-green blindness is ΔE 21 in light (was 12) and 14 in dark, which is why shape is mandatory.
- **Badges:** glyph plus ink text, no coloured pill.
- **Map glyphs:** 1.5 px ink outline (13.4:1 on the light map), because medium alone is only 1.85:1.
- **Photo tags:** always use the light values, since photos don't change theme.
- **Status:** three short ink segments, filled 0 to 3, so it never competes with severity.

**Type (DINish, tabular figures in tables):** 13/18, 15/22 (app base), 17/26 (landing body), 20/26, 26/30, 36/40, hero `clamp(36px, 6vw, 64px)`/1.05. Weights 400 and 600, plus Condensed 600 for the nameplate only. Sentence case, no tracking.
**Spacing:** 4, 8, 12, 16, 24, 32, 48, 72.
**Radius:** evidence (photos, maps) 0; things you press 6; things that float 10. Only floating things get a shadow.
