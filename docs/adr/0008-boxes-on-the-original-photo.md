# 0008. Return boxes as fractions of the original photo

Status: accepted, 2026-12-22

## Context

The defect model sees a cropped and sometimes rotated image. The first version returned boxes in that image's pixels, so they could not be drawn on the photo.

## Decision

Convert every box to fractions, from 0 to 1, of the stored photo. `backend/app/inference/geometry.py` holds the maths and property-based tests check it in both directions.

## Other options

- **Return pixels and a transformation.** Every client would repeat the maths, and each could get it wrong.
- **Return a drawn image.** No client work, but fixed colours, tiny labels and three times the storage.

## Consequences

- The website, the desktop app and any later client draw the same boxes at any size.
- Records made before this change had to be created again.
