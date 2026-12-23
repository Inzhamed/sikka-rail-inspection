# Technical debt

What we know is not ideal, and what would make it worth fixing. Priority is (impact + risk) x (6 - effort), each from
1 to 5. Reviewed on 22 December 2026.

| # | Debt | Kind | Impact | Risk | Effort | Priority | Do it when |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Never run on the real host. Memory (about 390 MB of 512) was measured on Linux in WSL, and the visitor address header is unconfirmed | Infrastructure | 4 | 5 | 2 | 36 | The first deployment. The steps are in [backend/README.md](../backend/README.md) |
| 2 | No alert when the API is down or refuses photos. There are logs, and nobody is told | Infrastructure | 3 | 3 | 1 | 30 | The link is public. A free uptime check on `/api/ready` is enough |
| 3 | Only Chromium is tested. Safari on a phone is the largest unknown | Test | 3 | 4 | 2 | 28 | Before the link is public, by hand on one iPhone |
| 4 | Vitest 3 has open advisories in development tools (1 moderate, 2 critical). Nothing of it is shipped. The fix is Vitest 5 | Dependency | 1 | 3 | 2 | 16 | The next dependency update |
| 5 | A demo visitor with many slow connections can hold the 12 upload places until their hourly quota runs out | Code | 2 | 3 | 3 | 15 | It happens. Limit the places per address |
| 6 | The queue, the rate limits and the last-admin lock live in memory, so only one instance may run | Architecture | 2 | 2 | 3 | 12 | One instance is not enough |
| 7 | The meaning of `SSquats` is our reading, not CDTA's. The name and severity "Squat cluster" depend on it | Documentation | 3 | 3 | 4 | 12 | Someone at CDTA confirms it |
| 8 | React 18, Tailwind 3 and react-leaflet 4 are one major version behind, Vite 6 is two | Dependency | 2 | 2 | 4 | 8 | One of them stops getting fixes |
| 9 | No colour field photos labelled with our classes, so damage found in them has no score | Data | 4 | 3 | 5 | 7 | There is a new set of photos to label |

## Order

1. **With the first deployment:** 1, 2 and 3. They decide whether a visitor sees a working page.
2. **In passing:** 4, together with the other development packages.
3. **When the reason appears:** 5 to 9. Doing them now would cost more than the debt does.

## Decided, not debt

- **Inspection in the browser.** The queue and the stored results solve the same problem
  ([ADR 1](adr/0001-onnx-runtime-on-cpu.md), [ADR 6](adr/0006-free-hosting-and-stored-demo.md)).
- **Photos in MongoDB.** One free service instead of two ([ADR 3](adr/0003-photos-in-mongodb.md)).
- **No coverage minimum.** [testing.md](testing.md) explains what the numbers can and cannot say.
