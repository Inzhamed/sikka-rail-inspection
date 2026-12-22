# Critique of the first 2026 version

Reviewed from the code and screenshots of commit `88e0c77`, before the redesign. Contrast ratios are computed (WCAG 2.x).


**Overall:** honest content and a real working product, wrapped in a kit that hides both. The biggest opportunity is making the photo the interface.

| Screen | Severity | Finding and why it matters | Fix |
|---|---|---|---|
| Detect | Critical | Broken character in the main verdict | Rewrite the string and retake the screenshot |
| Detect | Critical | A location can only be set by map click or geolocation, so keyboard users can't save | Add latitude/longitude fields |
| Detect | Critical | Failure shows only a toast; the pending card vanishes and nothing replaces it | Inline error that keeps the photo, with Retry |
| Detect | Critical | Burned-in label is 12 px on a 640 px image shown at 288 px, so about 5 px tall | Draw boxes and labels in the browser |
| Detect | Moderate | Joint shown with a warning triangle; a rail engineer will object | Separate "Monitor" verdict |
| Detect | Moderate | Saving needs a GPS point a recruiter doesn't have | Prefill a sample location |
| Dashboard | Critical | On phones, tapping a marker opens the detail below the map, off screen | Bottom drawer (`vaul` is installed) |
| Dashboard | Critical | Opening a defect unmounts the list, so keyboard focus is lost | Move focus to the detail heading and restore it on close |
| Dashboard | Moderate | Filters fill the side panel; about three detections show at 1440x900 | Filter bar above, list gets the panel |
| Dashboard | Moderate | "Need attention 21" and "Repairs planned 28" overlap within 37 open | One severity bar that also filters |
| Landing | Critical | Author appears only in 12 px footer text, yet the first audience is a recruiter | Byline in the first viewport |
| Landing | Moderate | Four bars all near 0.99 say nothing; the weak score (squat mAP@50-95, 0.473) is missing | Table including the weak number |
| History | Moderate | Eight columns scroll sideways on a phone | Stacked rows under 768 px |
| Login | Moderate | An expired demo visitor lands on the staff sign-in with no explanation | Restart the demo session silently |
| All | Moderate | Demo banner takes three lines on every phone screen | One line |

**Works well:** "Read these numbers carefully", labelled sample data, waking the API on landing, paste-to-upload, theme-aware tokens.

### Accessibility

| Pair (current) | Light | Dark | Result |
|---|---|---|---|
| Body text on background | 17.08 | 18.14 | Pass |
| Muted text on background / muted | 4.49 / 4.29 | 7.40 / 5.87 | **Light fails** |
| Destructive text on card | 3.78 | 6.38 | **Light fails** |
| Input border on card | 1.24 | 1.16 | **Fails 3:1** |
| Primary button text | 5.90 | 7.33 | Pass |
| Badge: critical / high | 6.80 / 6.38 | 7.89 / 8.56 | Pass |
| Badge: medium / low | 6.38 / 7.15 | 10.52 / 8.17 | Pass |
| Markers on map land: critical / high / medium / low | 4.21 / 2.44 / 1.67 / 3.20 | not measured | **High and medium fail** |
| Burned-in white label: squat / cluster / joint / healthy | 3.76 / 2.80 / 3.68 / 2.28 | same | **All fail** |

- **Colour blindness:** high and medium are only ΔE 12 apart in simulated deuteranopia, and map dots have no second cue.
- **Targets:** map dots are about 16 px (WCAG 2.2 AA asks for 24). Many buttons are 32 px; use 44 px on touch.
- **Keyboard:** markers aren't focusable, and the list stops at 15 of 45. Make the list complete and use it as the keyboard route, rather than adding 45 tab stops.
- **Names and announcements:** results aren't announced, History selects have no label, and the crop help icon can't be focused.
- **Reduced motion:** never checked, including the map's `flyTo`.
