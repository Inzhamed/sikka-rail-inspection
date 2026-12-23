# Testing

Most behaviour is tested close to the code, in milliseconds. A few journeys in a real browser cover what those tests
cannot see: the built files, the security policy, the real models, a real database, and all of them together.

| Suite | Runs against | What it is for |
| --- | --- | --- |
| `backend/tests` | The API in memory, with a stand-in for the models | Rules: who sees what, limits, statuses, slow, oversized and crafted uploads, the box geometry (with Hypothesis) |
| The same suite with `SIKKA_TEST_MONGO_URI` | A real MongoDB | Races and unique indexes, which the in-memory database does not reproduce |
| `backend/tests/test_inference.py` | The two ONNX files | The deployed models still find what they should in the sample photos |
| `frontend/src/**/*.test.tsx`, `frontend/build/*.test.ts` | jsdom and a fake API | Every screen in every state, the session, the server monitor, blocked storage, the way back, the build plugins |
| `frontend/e2e` | The production build, the real API, a real MongoDB, Chromium | Journeys, on a desktop and on a phone |
| `frontend/e2e/landing-speed.e2e.ts` | The same build on a slowed-down phone | A gate: the main content within 2.5 s, layout shift at most 0.05 |
| `desktop/tests` | Qt without a screen and a fake API | The desktop client |
| `ml/tests` | Small made-up data | Scores, duplicate search and the stricter split |

## Run

```bash
cd backend  && pytest                  # SIKKA_TEST_MONGO_URI=mongodb://localhost:27017 for a real database
cd frontend && npm test
cd frontend && npm run e2e             # needs MongoDB on localhost:27017 and backend/.venv
cd desktop  && python -m pytest
python -m pytest ml/tests              # needs numpy, pillow and pytest
```

`npm run e2e` builds the site into a folder of its own, serves it the way GitHub Pages does (under
`/sikka-rail-inspection/`, unknown addresses get `404.html`), and starts the API on a free port with a new database
named `sikka_test_e2e_*`, which is dropped afterwards. It never reads `backend/.env`.

| Useful | |
| --- | --- |
| `npm run e2e -- repair --project=phone` | One file, one device |
| `npm run e2e -- --ui` | Step through a test |
| `npx playwright show-report node_modules/sikka-e2e/report` | The last run, with a trace of each failure |
| `E2E_MONGO_URI`, `E2E_PYTHON` | Another MongoDB, another Python |

The version of `@playwright/test` is fixed, because every version brings its own Chromium. After an upgrade, run
`npx playwright install --only-shell chromium`.

## The journeys

| File | Story |
| --- | --- |
| `repair` | From the landing page to a saved finding, a scheduled repair, a report and its printed page |
| `sleeping-server` | Everything a visitor can do while the API is away, then the switch to live data |
| `corrections` | Damage the model missed, a wrong place, a false alarm, a date in the past and a wrong report, each put right by a person, and what the history says about it |
| `several` | One photo gives a squat, a joint and damage the model missed. Each opens the others, and deleting one keeps the photo |
| `two-people` | Two technicians with the same defect open: the slower one is told, and undoes nothing |
| `own-photo` | Two files that cannot work, then a colour photo, then saving it |
| `poor-photo` | A grainy photo gets a warning, a good one does not, and the warning stays with the saved defect |
| `unsaved` | A photo from a phone fills in its place and date, and is still there after the back button, with what was typed. Then it is saved, or discarded |
| `isolation` | A second visitor does not see the first one's record, in the list or by its address, and the first one can delete it |
| `staff` | Users, deleting a defect, a new password that ends the session |
| `addresses` | Shared links, links to the old site, the back button and the place it returns to, filters in the address, the theme before the first paint |
| `resilience` | Blocked storage, two tabs, a lost connection, a setting that must not outlive its photo |

Every one of them also fails on a console error or warning, an uncaught exception, anything the Content Security
Policy blocks, or a request to another site. Map tiles are replaced by an empty picture. The main states are checked
with axe (WCAG 2.2, A and AA).

## Add a test

Start with the smallest suite that can fail for the right reason. A rule of the API belongs in `backend/tests`, a state
of a screen in the `*.test.tsx` next to it. Add a browser test only for something that needs the parts together.

In `frontend/e2e`:

- Name the file `*.e2e.ts` and import `test` from `support/fixtures.ts`, which watches the browser.
- Find things by role and name, with the words from `src/content`, so a change of wording breaks nothing.
- Never test a confidence: it differs a little between processors. Test the class.
- A test that causes an error on purpose says so: `problems.expect(/status of 404/)`.
- Tests run in parallel against one database. Create the records you change.
- A known bug gets a test with `test.fixme` and the reason.

## Coverage

Unit tests only, measured on 22 December 2026:

| Code | Statements | Branches | What no unit test runs |
| --- | --- | --- | --- |
| `backend/app` | 98% | 93% | Mostly the command line of `seed.py`, opening the connection in `db.py`, and races in `routers/defects.py` that need a real database |
| `frontend/src/app` and `src/lib` | 95% | 94% | Mostly the skip link and moved addresses in `navigation.tsx`, saving a CSV file, and `lib/api/types.ts`, which holds no code to run |

The screens in `src/features` and `src/components` are tested, but not measured.

These numbers show what no test runs. They do not show that what runs is checked, so there is no minimum in CI.

## Left out on purpose

- **Firefox and Safari.** Only Chromium runs. The largest risk is Safari on a phone: taking a photo, the date field,
  and the drawer. Try those by hand before a release.
- **Pictures of screens compared pixel by pixel.** They break with every font or browser update.
- **A real phone camera and real map tiles.** The tests choose a file and stub the tiles.
- **The server going away for two minutes**, sleeping hosts and expired demos in the browser. Unit tests cover them with
  a fake clock.
- **Load.** The waiting line and the limits have unit tests. CI runs one 24 megapixel photo within the 512 MB of the free
  plan, not many visitors at once.
- **The desktop client with the real API** is not part of CI. Run it with
  `SIKKA_TEST_SERVER=http://localhost:8000/api python -m pytest` in `desktop`.
- **The quality of the model.** That is measured, not tested: see [ml/README.md](../ml/README.md).
