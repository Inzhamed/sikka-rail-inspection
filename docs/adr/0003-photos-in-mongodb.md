# 0003. Keep photos in MongoDB, one photo and one thumbnail

Status: accepted, 2026-12-22

## Context

Photos must live as long as their defect, and expire with it in the demo. The first version stored three images per inspection.

## Decision

Store one photo (1280 px) and one thumbnail (320 px) as documents with an expiry date. Clients draw the boxes themselves.

## Other options

- **Object storage.** The right choice at scale. It adds a second service, credentials and clean-up logic for a demo.
- **Store annotated copies.** Three to four times the space, and boxes that cannot adapt to screen size or theme.

## Consequences

- One backup, one permission model, automatic expiry.
- An inspection stores at most 330 KB; an ordinary photo needs less. The free database holds 512 MB, so at least 1,500 inspections. Move photos to object storage before going past that.
