# Handoff

Implementation notes live in `frontend/README.md`; this is the intent.


### Shared pieces

| Component | Notes |
|---|---|
| `SeverityMark` | One SVG source for map, list, badge, legend, filter |
| `DetectionFigure` | Image plus SVG overlay; replaces the annotated JPEG |
| `RailStrip` | Frames rotated so the rail runs across; used in hero and Detect |
| `Nameplate`, `StatusTrack`, `InlineNotice` | As above; notices are ink with an icon |
| `useServerStatus` | Polls `/health` every 3 s: ready, waking (after 2 s), down (after 90 s) |

**Overlay geometry.** Add `railBox` to the analysis and defect documents and responses. With crop `[X1,Y1,X2,Y2]` and detection `[x1,y1,x2,y2]`:
- rotated: `[X1+y1, Y2-x2, X1+y2, Y2-x1]`
- not rotated: `[X1+x1, Y1+y1, X1+x2, Y1+y2]`

**Cold start.** Extend `make_samples.py` to write verdict, boxes, `railBox` and image size into `manifest.json`. The demo button then opens Detect at once and shows a stored sample result, labelled as stored, while the session starts behind it. `ProtectedRoute` needs a "demo starting" state for this.

### Detect

```
MOBILE: ready               MOBILE: result
+------------------------+  +------------------------+
| =  Inspect a photo     |  | <  Inspect a photo     |
| Sample data. [About]   |  | <> Squat               |
|                        |  | Needs repair. Score 74%|
| [ Take a photo       ] |  +------------------------+
| [ Choose a file      ] |  |   photo, full width    |
|                        |  |      +-------+         |
| Or tap a test frame    |  |      | Squat |         |
| [====|====|====|==>    |  |      +-------+         |
|                        |  | [Photo] [Close-up]     |
| Works best from above, |  | How it decided       v |
| close to the rail head |  +------------------------+
|                        |  | [ Place on the map   ] |
+------------------------+  +---- sticky ------------+

DESKTOP: result
+--------+--------------------------------+------------------+
| plate  | photo, about 60% of width      | <> Squat         |
| Map    |                                | Needs repair     |
| Inspect|   rail outlined in blue        | Model score 74%  |
| Defects|      +--------+                | what a squat is  |
| Reports|      | Squat  |                |------------------|
|        |      +--------+                | Where was it?    |
|        |                                | [map 5:3, snaps] |
|        | [Photo] [Close-up]             | lat [  ] lng [  ]|
|        |--------------------------------| line [  ] km [  ]|
|        | [==|==|==|==|==|==|==] frames  | [ Save defect  ] |
+--------+--------------------------------+------------------+
```

| State | Behaviour |
|---|---|
| Waking | Stored result stays usable; an uploaded photo is queued and shown |
| Analysing | Photo at full size, scan line loops; elapsed seconds after 8 s. Don't fake stages |
| Damage / joint / healthy / nothing recognised | Four verdicts; only the first two offer saving |
| 413, 415, 503, timeout, offline | Inline notice under the photo, photo kept, Retry |
| 429 | Show minutes left. Needs `expose_headers=["Retry-After"]` in the CORS setup |
| Session expired | Start a new demo session and retry once |
| Analysis expired (60 min) | "Inspect again" reruns the kept photo |

- **Close-up:** square crop around the box with 40% margin, never the 105 px sliver.
- **How it decided:** crop setting, grayscale crop, timings.
- **Location:** a sample prefills a point on the network. Clicks within 2 km snap to the nearest line.
- **Focus:** verdict heading takes focus on arrival (`role="status"`), then photo toggle, location, save.

### Landing

```
MOBILE                      DESKTOP
+------------------------+  +----------------------------------------------+
| [plate]      Code  =   |  | [plate]     How it works  Results  Code      |
| Find rail damage in a  |  | Find rail damage in a photo,                 |
| photo, then get it     |  | then get it repaired.                        |
| repaired.              |  | one sentence            [Inspect a rail photo]|
| one sentence           |  | Built by Hamed Abdelaziz Inezarene           |
|[===|=#=|===] strip     |  |[====|====|=#==|====|====|====|====] full bleed|
|[Inspect a rail photo ] |  |            scan line at 38%                  |
| Built by Hamed A. I.   |  |----------------------------------------------|
+------------------------+  | field photo: one image, three overlays       |
| how / results / story  |  | results table  |  what it gets wrong         |
+------------------------+  | 2025 vs 2026 comparison table                |
                            +----------------------------------------------+
```
- On a 390x844 phone the headline, strip, button and byline all fit the first screen.
- How it works is one field photo with a stepper: rail found, turned upright, joint marked.
- Resize strip frames to 320 px WebP. Replace the social preview image with plate, headline and strip.
- If the API is down, the strip and stored results still work.

### Dashboard (nav label "Map")

```
MOBILE                      DESKTOP
+------------------------+  +--------+---------------------------+----------+
| =  Map            bell |  | nav    | 37 open [<>3|/\18|[]..|o..] filters |
| 37 open  [<>|/\|[]|o ] |  |        +---------------------------+----------+
| map, 390 x 240         |  |        | Algeria only:             | complete |
| worst first        [v] |  |        | rail lines + station      | list, or |
| /\ Squat, near Setif   |  |        | names. Tiles from zoom 10 | detail   |
| <> Squat, near Bouira  |  |        | in greyscale              | panel    |
+--- tap: drawer, 60% ---+  +--------+---------------------------+----------+
```
- **Map:** below zoom 10 show no tiles, only the existing `rail-network.geojson` in slate and about 15 station names from a small JSON. That removes Spain, the sea and the triple-script labels. The network is 1.67:1, so give the map a landscape frame.
- **Markers:** 28 px hit area, 44 px on touch. Resolved is off by default. Each list row highlights its marker.
- **States:** skeleton rows; "waking" notice with the network still drawn; error with Retry; empty filter with Clear filters.

### History (nav label "Defects")

```
MOBILE                      DESKTOP
| [search      ] [Filter]|  | [search] [type] [severity] [status] [region] CSV |
| [img] <> Squat         |  | img | defect | severity | status | where | when  |
|       near Setif       |  | whole row opens the defect; no "Map" button      |
|       Scheduled  2 days|  | sticky header, sortable severity and date        |
```
Show "Sample data" once above the table, not on 45 rows.

### Reports, Login, Admin, Settings

```
REPORTS                                LOGIN
| defect [picker with photo ]        | | [plate]                    |
| work done [      ]  time [    ]    | | [ Open the demo          ] |
| v more details                     | | staff: email, password     |
| [x] mark as resolved               | |        [ Sign in ]         |
| [ File report ]   recent reports   | | error text above the form  |
```
- **Reports:** three visible fields, the rest collapsed. If a demo visitor has nothing to report on, show one action: "Inspect a rail photo". Add a print stylesheet.
- **Admin:** rename to "Users"; stacked rows on mobile.
- **Settings:** tokens only, no layout change.

### Responsive and motion

| Width | Rule |
|---|---|
| Under 768 | One column, drawer detail, sticky primary action, `100dvh` instead of `h-screen` |
| 768 to 1023 | Sidebar collapses to icons; map above list |
| 1024 and up | Map and panel side by side; Detect 60/40 |

| Element | Trigger | Animation | Duration, easing | Reduced motion |
|---|---|---|---|---|
| Hero strip | First view, once | Slides, boxes appear at the line | 4.6 s, linear | Final frame, all boxes shown |
| Scan line on photo | Analysing | Sweep | 1.6 s loop | Static text |
| Result box | Result arrives | Draws outline | 240 ms, ease-out | Instant |
| Drawer / panel | Open | Slide | 220 ms, ease-out | Fade 80 ms |
| Map to selection | Select | `flyTo` | 600 ms | `setView` |

## UX copy, before and after

The live strings are in `frontend/src/content/ui.ts`.

| Where | Current | Proposed |
|---|---|---|
| Landing headline | Spot rail defects before they become failures. | Find rail damage in a photo, then get it repaired. |
| Main button | Try the live demo | Inspect a rail photo |
| Under button | No sign-up. The demo runs the real models... | No sign-up. Use your own photo or a test frame. |
| Page title | Detect defects | Inspect a photo |
| Server waking | Waking up the server… | The server is starting. This can take a minute. Here is a stored result meanwhile. |
| Demo banner | Demo mode: the map shows sample inspection data... | Sample data. Only you can see what you save, and it is deleted after 24 hours. (Only once uploads are isolated) |
| Damage verdict | Squat detected [broken character] 74% confidence | Squat found. It needs repair. |
| Score | 71% confidence | Model score 71%. Results under 25% are not shown. |
| Joint verdict | Rail joint detected | Rail joint found. Joints are a normal part of the track. Check it regularly. |
| Healthy | Healthy rail | No damage found in this photo. |
| Nothing found | Nothing recognised | No rail surface recognised. Take the photo from above, closer to the rail head. |
| Close-up caption | What the defect model saw, with its detections | What the model looked at |
| Location hint | Click on the map where the photo was taken | Tap the map where you took the photo, or type the coordinates. |
| Save toast | Defect saved and added to the map | Defect saved |
| 429 | Too many requests, please try again later | You have used the 30 photos allowed per hour. Try again in 12 minutes. |
| 415 | The file is not a supported image | This file is not a JPG or PNG. Choose another photo. |
| Offline | Cannot reach the server. If it was asleep... | No connection to the server. Your photo is still here. Retry |
| Session expired | (none) | Your demo session ended, so we started a new one. |
| Empty filter | No defects match these filters. | No defects match. Clear filters |
| No reports | No reports yet. | No reports yet. File one after a repair. |
| Submit report | Submit report | File report (toast: Report filed) |
| Delete defect | Delete this defect? / Cancel / Delete | Delete this squat near Sétif? Its photos and reports are deleted too. This can't be undone. / Keep defect / Delete defect |
| Delete user | Delete {name}? | Delete {name}'s account? They lose access immediately. / Keep account / Delete account |
| Severity `low` | Low | Monitor |
