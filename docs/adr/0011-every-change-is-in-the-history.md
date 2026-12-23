# 0011. Every change says who made it, and keeps what was there

Status: accepted, 2026-12-23

## Context

The history of a defect only had its status and place. Nobody could see who lowered a severity, changed the team or moved the date. A filed report could not be changed at all, so a typing mistake stayed in it for good.

## Decision

- **Defects.** A new severity, team or planned date is an entry in the history, with the value before and after.
- **Reports.** Anyone who can change the defect can correct its reports. The report shows the corrected text, who corrected it and when, and keeps what it said before. The printed page names the correction without the old text.
- **Two people at once.** A correction says how many corrections its author has seen. When there is a newer one the server refuses, and the page keeps what was typed.
- **Dates.** A repair can't be planned for a day in the past. A repair that is already late keeps its date.

## Other options

- **Only the author can correct a report.** Then a mistake stays when that person has left.
- **Delete the report and file it again.** The first version, and who wrote it, would be lost.
- **A separate audit log.** Useful with many kinds of records. Here the two places people look are enough.

## Consequences

- Records from before this change do not say who set their severity, team or date.
- The history can have 200 entries (50 in the demo) and a report 20 corrections (5 in the demo).
- A report filed on the wrong defect can't be moved to another one.
- A new description of a defect is not in the history. Only the API can change it.
