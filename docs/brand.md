# Brand guide

How Sikka is described, in the product and outside it. The words themselves live in
[`frontend/src/content/`](../frontend/src/content): `landing.ts` for the landing page and page titles,
`ui.ts` for the app.

## Positioning

> For people who want to judge an engineer by real work, Sikka is a rail inspection project that goes
> from a photo to a tracked repair, and publishes what it gets wrong next to what it gets right.

**It is:** a 2025 student project at CDTA, rebuilt in 2026 as a portfolio piece.
**It is not:** a product, a safety system, or a tool that any railway uses.

## Who reads it, in order

| Reader | Situation | Must learn first |
|---|---|---|
| 1. Recruiter | On a phone, between two other tasks | What it does and who built it, in ten seconds |
| 2. Engineer who digs in | Doubts a score of 0.99 | How it was measured, where the files are, what fails |
| 3. Rail people | Know a joint is not a defect | That the terms are right and the limits are stated |

When two readers need different words, the first screen serves the recruiter and the page below serves
the engineer.

## Name

- **Sikka**, Arabic سكة, the track. Short for *sikkat hadid*, the railway.
- Explain it once per surface, in one line. On the landing page that line is in the footer.
- The word alone is hard to search for, so pair it on first use and in every title:
  "Sikka: rail defect detection from photos" or "Page name | Sikka rail defect detection".
- Write "Sikka", never "SIKKA" or "the Sikka platform". The repository is `sikka-rail-inspection`.
- The former name appears nowhere except in the 2025 screenshot.

## Messages, in order

1. A photo goes in, damage is marked, the repair is followed on a map.
2. Measuring again changed the model: a much smaller one scores a little higher and is five times faster.
3. The scores were checked against their own weak points: copies in the test set, footage held out in
   blocks, a weak number shown on purpose.
4. A team of five started it. One person rebuilt it.

## Voice

| | This | Not that |
|---|---|---|
| **Plain** | "Find the rail, then mark the damage." | "An AI-powered inspection solution." |
| **Measured** | "0.988 mAP50 on 175 test photos." | "Near-perfect accuracy." |
| **Candid** | "We had picked the wrong model." | "We optimised our model selection." |
| **Fair** | "A team of five started it. I rebuilt it." | "I built this at CDTA." |

Tone by place: the landing page is direct, the app is brief, errors say what happened and what to do
next, posts may use "I" and "we" (we is the 2025 team, I is the 2026 rebuild).

## Words

| Use | Avoid | Why |
|---|---|---|
| finding | defect, when it may be a joint | A joint is a normal part of the track |
| monitor (for a joint) | low severity, damage | Same reason. The API value stays `low` |
| squat, squat cluster | SSquats, hole | Rail term. "Cluster" is our reading of the label: say so where it is explained |
| stored result | cached, live, offline mode | It was made earlier and ships with the site |
| sample record | demo data, fake data | Real model output, made-up place and repair |
| model score 71% | 71% sure, 71% accurate, confidence | It is not the chance of being right |
| test photos | unseen, untouched | Nine of them were in training too |
| inspect a photo | run detection, analyse | One verb for the main action |
| 2025, 2026 | v1, v2 | Dates need no explanation |
| the free server | production, live, deployed | Say it is live only when it is |

Never write: guardian, seamless, robust, cutting-edge, revolutionary, state of the art, real time,
production-ready, zero defects, prevents accidents. No customers, users or railways are implied.
SNTF is named only to say the project is not affiliated with it.

Explain once per surface: PFC (end-of-cycle project), CDTA, USTHB, mAP50.

## Style

- Sentence case everywhere. Contractions are fine. British spelling ("grayscale" and "gray" are kept,
  as in the code).
- Full stops and commas. No em dashes, no middle dots between items, no exclamation marks.
- Buttons are verbs, and the toast repeats the verb: "File report", then "Report filed".
- Dialogs name the thing and the consequence. Their buttons name the action: "Keep defect", "Delete
  defect".
- Errors don't apologise or blame. "This photo is over 10 MB. Choose a smaller one."
- Severity is always a word and a shape, never colour alone. Warm colours only mean "needs repair".

### Numbers

- Scores: 0 to 1, three decimals, with the metric and the photo count: "0.988 mAP50 on 175 test photos".
  Never as a percentage.
- Times: whole milliseconds, with the machine and what is timed: "35 ms per photo, defect model only,
  laptop CPU, all cores".
- Differences: points, whole numbers: "3 points".
- Comparisons: same photos, same code, same machine, or no comparison.
- mAP50 in text, without the @ sign.
- Lead with the scores without the nine copies. If the copies are in, say so.
- Round once, from the summary file: 0.97049 is 0.970.
- In code, numbers come from `ml/results/summary.json`. Nobody types one.

## Claims and evidence

A claim without a row here is not used. File names without a folder are in `ml/results/`.

| Claim | Evidence | Say it with |
|---|---|---|
| 0.988 mAP50, 0.738 mAP50-95, without the nine copies | `summary.json`, `test_dedup` | "on 175 test photos" |
| 0.989 mAP50, copies included | `summary.json`, `test_all` | "all 184, copies included" |
| Score on held-out footage | `summary.json`, `strict` (null until measured) | "the same small model, retrained": it is not the deployed file |
| 0.465 mAP50-95 on squats | `summary.json`, `test_dedup.per_class.Squats` | "finds them, outlines them loosely" |
| 0.988 against 0.973 mAP50 | `summary.json`, `test_dedup` and `yolov8m_test_dedup` | "same 175 photos". Never say it wins on mAP50-95: the gap is within the uncertainty |
| 35 ms against 198 ms per photo, five times faster | `summary.json`, `latency.october_2026_all_cores` | "same laptop, all cores, defect model only" |
| About 99 ms per photo as the API runs it | `summary.json`, `latency.api_settings_one_thread` | "one thread, laptop CPU" |
| The smallest model led our 2025 validation logs | Table "Every 2025 model" in [`ml/README.md`](../ml/README.md), from the 2025 `results.csv` files (0.986 / 0.729) | "validation" |
| The border was worth 3 points | `yolov8m-onnx-runner-test-border0.json` (0.940) and `summary.json`, `yolov8m_test_all` (0.970) | "on the 2025 model" |
| Nine test photos were also in training | `ml/results/duplicates.json`, found by `ml/find_duplicates.py` | "under other names" |
| Clusters are sometimes called healthy, false alarms are mostly extra squats | `ml/README.md`, error analysis | |
| Results under 25% are not shown | `defect_confidence` in `backend/app/config.py` | |
| Unsaved photos last an hour, saved ones a day | `analysis_ttl_minutes`, `demo_ttl_hours` in `backend/app/config.py` | "in the demo" |
| Other visitors can't see your photos | Visibility rule in the API, checked by backend tests | Not "private": whoever runs the server can |
| Map of Algeria's rail network | `frontend/public/rail-network.geojson`, OpenStreetMap | The credit line |

Do not claim: a cause and effect between detection and fewer failures, accuracy on field photos, any use
by a railway, that the site is live before it is, or a meaning for the blue of the name plate.

## French, later

Interface strings sit in two files so a second language is one more object of the same type. Keep idioms
out of them, and leave room: French runs about a fifth longer than English.
