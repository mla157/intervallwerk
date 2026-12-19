# Intervallwerk brand assets

The logo is **the interval W**: four rounded efforts separated by recovery gaps, rising left to right. It represents interval work, the recovery between efforts and steady progression.

| File | Use |
|---|---|
| `logo-mark.svg` | Primary mark — signal-orange gradient tile with carbon glyph, for light/paper backgrounds |
| `logo-mark-dark.svg` | Graphite tile with orange glyph, for dark backgrounds |
| `logo-mark-glyph.svg` | Glyph only in signal orange, for flexible layouts |
| `social-preview.png` | 1280 × 640 GitHub repository social preview |

## Colours

| Token | Hex | Use |
|---|---|---|
| Paper | `#F3F0E8` | Warm canvas |
| Carbon | `#131411` | Sidebar, readiness cockpit, brand panels |
| Signal orange | `#FF5A1F` | Primary accent and logo tile |
| Ink | `#151612` | Text and glyph on orange |
| Green | `#177F54` | Positive / complete / connected |
| Amber | `#A96207` | Caution / weather / drafts |
| Red | `#C0323B` | Risk / errors / recovery |
| Petrol | `#0B6F79` | Informational / support |
| Violet | `#5B43C6` | Fixed sessions / legacy states |

State colours are reserved for state — they are not decorative accents. The full token set lives at the top of `apps/web/src/app/globals.css`.

## Typography

- **Archivo** — display headings, large numerals, wordmark
- **Instrument Sans** — body and interface text
- **JetBrains Mono** — labels, metadata, eyebrow text and data

All three are self-hosted at build time through `next/font/google` in `apps/web/src/app/layout.tsx`.

## Usage notes

- Keep clear space around the mark of at least the width of the left pillar.
- Don't stretch, rotate, outline or add shadows/gradients to the mark beyond the provided tile gradient, and don't recolour it outside this palette.
- Use the wordmark `Intervallwerk` (Archivo ExtraBold, `werk` in signal orange). Never use "Intervals AI Coach", "Intervals Coach" or anything that implies affiliation with Intervals.icu.
- Minimum sizes: 16 px for the tile (favicon), 24 px for glyph-only use.
- In-app sources of truth: `apps/web/src/components/Icons.tsx` (`LogoMark`), `apps/web/src/components/Brand.tsx` (lockup) and `apps/web/src/app/icon.svg` (favicon).
