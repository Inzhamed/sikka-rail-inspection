# 0010. Let people correct the model, and keep both answers

Status: accepted, 2026-12-23

## Context

A finding could not be corrected. A wrong place stayed wrong, a detection that was nothing could only be "resolved" as if it had been repaired, and damage the model missed could not be recorded at all.

## Decision

- **Place.** It can be changed like the team or the date. The history keeps who moved it and where it was.
- **Wrong detection.** A fifth status, "False alarm". It closes the record and does not count as resolved.
- **Missed damage.** When the model found no damage, a person can say what they see and save it. The record says a person found it, has no score, and keeps what the model answered.

## Other options

- **Delete wrong detections.** Only admins can delete, and the mistake would be lost.
- **A flag next to "Resolved".** Every count of repairs would have to remember to look at it.
- **Draw a box around missed damage.** Better for training, but slow with a thumb on a phone. It can be added later, because the photo is kept.

## Consequences

- The CSV export shows the model's mistakes: `status` is `false-alarm`, or `found_by` is `person`. They are the photos to label first. Nothing is retrained by itself.
- A second damage in a photo where the model found one could only go in a note, until [0014](0014-several-records-from-one-photo.md).
- The desktop tool has these three too. It corrects saved records in a window of its own, and leaves planning and reports to the website.
