# Trip Calculator: changes made (apply/keep these)
The exact code diff is in changes.patch.

## index.html
- Currency: added `dvAmt()`, used by `money()` and `fR()`. In Dhivehi it outputs RLI + LRI amount PDI + U+20C2 + PDI, so reading right to left the number comes first, then the sign. English stays `MVR 500`.
- "How fares work" now uses `fR()` instead of appending the sign itself. The static "MVR 0" translation uses the same format.
- Added helpers: `L(en, dv)` for changing text, `tr(text)` for dictionary lookup.
- Added missing entries to `DHIVEHI_TEXT` (buttons, toasts, validation messages, settings, account screens).
- Translated changing text: goals, month progress, unpaid and matching trip counts, month comparison, fare breakdown, "ends next day", Customer, saved messages.
- Bill image and monthly report (canvas) now use Dhivehi text and the Noto Sans Faruma font.

## sw.js
- Cache name `trips-v52` → `trips-v53`.

## Rules for all future changes
1. Every new user-visible string needs Dhivehi: add it to `DHIVEHI_TEXT`, or use `L()` if it contains values.
2. Canvas text (bill, report) is not auto-translated: wrap it in `tr()` or `L()`.
3. Always format amounts with `money()` or `fR()`. Never concatenate ⃂ or "MVR" in Dhivehi output.
4. Do not translate user-entered data (names, places, notes).
5. Bump the cache name in `sw.js` on every release.
6. Before finishing, list any English string still visible in Dhivehi mode.
