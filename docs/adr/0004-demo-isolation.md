# 0004. Demo visitors see sample records and their own

Status: accepted, 2026-12-22

## Context

The demo accepts photos and text from anyone. In the first version every visitor saw what the others had uploaded.

## Decision

One filter, `visible_to(user)`, guards every defect and report. Demo visitors get the read-only sample records plus their own. Anything else answers 404. Demo data expires after 24 hours, like the session.

## Other options

- **A shared sandbox with moderation.** Needs somebody to moderate.
- **A read-only demo.** Safe, but visitors could not try the main thing the product does.

## Consequences

- Nothing to moderate, and no visitor's photo reaches another visitor through the lists.
- Photos themselves are served by an unguessable link, without a login.
