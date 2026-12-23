# Architecture

## What it has to do

A visitor sees a detection within seconds, without an account, on a phone. Nothing one visitor uploads reaches another.
It costs nothing to host and one person can maintain it.

## Overview

```mermaid
flowchart LR
  V[Visitor] --> P["GitHub Pages<br/>website, stored demo"]
  I[Inspector] --> D["Desktop client"]
  P -->|own photo| G["Checks<br/>size, format, limits"]
  D --> G
  subgraph API["FastAPI, one instance"]
    G --> Q["Bounded queue<br/>1 running, 8 waiting"]
    Q --> R["Rail model<br/>crop, turn upright"]
    R --> M["Defect model<br/>grayscale, gray border"]
    M --> F["Boxes as fractions<br/>of the photo"]
    S["visible_to(user)"]
  end
  Q -->|full| B["503, Retry-After"]
  F --> DB[("MongoDB Atlas<br/>expiring documents")]
  P --> S
  D --> S
  S --> DB
```

| Part | Technology | Why it is separate |
|---|---|---|
| Website | React, TypeScript, Leaflet, static files | Works while the API sleeps |
| API | FastAPI, ONNX Runtime | The only part that holds models, rules and credentials |
| Desktop client | PySide6 | Large photos from a camera, no browser |
| Models | Ultralytics, PyTorch, in `ml/` | Training tools never reach the server |

The API contract is `backend/app/schemas.py`. `openapi.json` is generated from it, and the website's types from that. CI
fails when either is out of date.

## Who does what

![Use case diagram: what visitors, demo visitors, technicians and administrators can do](diagrams/use-cases.png)

The diagram is drawn by `diagrams/use_cases.py`; [the SVG](diagrams/use-cases.svg) stays sharp at any size. The rules
behind it are in `backend/app/security.py` and `visibility.py`. Training the models is not in it, because it happens in
`ml/` and not in the running system.

## Data

| Collection | Holds | Expires |
|---|---|---|
| `users` | Staff accounts | no |
| `analyses` | Results not saved yet | after 1 hour |
| `defects` | Saved findings with status, notes and history | demo records after 24 hours |
| `reports` | Repairs | with their demo record |
| `images` | One photo and one thumbnail each | with their owner |

## Limits, and what breaks first

The load below is an assumption for planning, not a measurement: 2,000 visits in 48 hours after a post, a tenth of them in
the busiest hour, 40% trying 1.5 photos each. That is about 120 inspections an hour, in bursts of 10 to 20.

| Limit | Value | What happens there | Next step |
|---|---|---|---|
| Memory | 512 MB on the free plan, peak about 390 MB measured on Linux (WSL, 512 MB limit) | Photos wait in line; oversized ones are refused before decoding | A bigger instance, then two inspections at once |
| CPU | About a tenth of a core on the free plan | A burst of phone photos waits; after eight, 503 with a retry time | Paid CPU, or inference in the browser |
| Database | 512 MB | An inspection stores at most 330 KB, all demo visitors together get 1,000 a day, and their photos expire within a day | Photos to object storage |
| Uploads | 12 at once | The next one gets a 503; a stalled one is cut after 15 seconds | A proxy that receives the whole body first |
| Instances | One | Rate limits and the queue are in memory | Shared store for both |
| Cold start | Up to a minute | Stored results and records are shown | Paid plan that does not sleep |

## Security in short

- Passwords are hashed with bcrypt; changing one ends every session of the account.
- Every read and write of a defect or report goes through one visibility filter.
- The token, the quota and the queue are checked before an upload is read.
- Uploads are checked for size, format, pixel count and number of JPEG scans before decoding. Only their pixels are stored, so GPS data, comments and other metadata are gone. The browser reads the place and date before that, shows them in the form, and saves what the person leaves there: see decision 12.
- Rate limits per visitor, plus one daily limit for all demo visitors together.
- The server refuses to start with a missing or short signing key.
- Photos are served by an unguessable 128-bit link, without a login. That is a choice: see decision 4.

Decisions and the options we rejected are in [adr/](adr/README.md).
