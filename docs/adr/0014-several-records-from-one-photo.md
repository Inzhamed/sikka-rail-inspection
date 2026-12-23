# 0014. One photo can give several records

Status: accepted, 2026-12-23

## Context

Saving kept the main finding only. A second damage in the same photo had to go in a note, so it had no severity, no repair and no report of its own.

On the 551 test and validation photos the model finds two things in 17, and never more. In 14 of those 17 the two boxes lie largely on each other, for example a squat inside a squat cluster. Every one of these photos has a single label.

## Decision

- **A record for each finding.** One save makes them all, with the same photo, place, date and note. After that each has its own severity, repair, notes and reports.
- **The main finding is ticked, the rest is not.** A second box is usually the same damage seen twice. When a box lies half or more inside another one, the form says so.
- **Missed damage can be added to any result** in which a rail was seen, once for each type. Without a box, two of the same type could not be told apart.
- **Records of one photo link to each other.** The photo is deleted with the last of them.
- **Saving stays safe to repeat.** A unique index on the analysis, the position of the finding and its type decides, so a double click or a crash halfway never makes a record twice.

## Other options

- **One record with a list of findings.** Fewer pins on the map, but a repair is planned and closed for one damage. Status, severity and reports would all have to move into the list.
- **Tick everything the model found.** Quicker on the 3 photos with two separate boxes, wrong on most of the other 14.
- **Save again for each finding.** No new form, but the place and note would have to be typed every time.

## Consequences

- Records of one photo have the same place, so their pins lie on each other. The most urgent is on top, and the list and "Also in this photo" lead to the others.
- Counts are of findings, not of photos.
- The index of older versions, one record for each analysis, is replaced when the server starts.
- The desktop tool lets people choose among what the model found. Missed damage is still reported on the website.
