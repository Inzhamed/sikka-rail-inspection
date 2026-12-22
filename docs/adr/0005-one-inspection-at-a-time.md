# 0005. Inspect one photo at a time, with a bounded queue

Status: accepted, 2026-12-22

## Context

Decoding and inspecting a photo uses most of the spare memory. Parallel uploads could kill the server.

## Decision

One worker inspects photos in turn. Eight may wait, on disk. After that the API answers 503 with `Retry-After`, and the website offers to try again.

## Other options

- **Parallel inspections.** Faster on a big machine, but memory use becomes unpredictable.
- **A separate worker and queue service.** Better isolation. No free host offers it, and it adds a service to run.

## Consequences

- Memory use is predictable and health checks keep answering during a burst.
- One slow photo delays everybody, so files that are costly to decode are refused, decoding has a time limit, and a photo whose sender has left is dropped from the line.
- Bursts wait longer. The queue and the rate limits live in memory, so only one instance may run.
