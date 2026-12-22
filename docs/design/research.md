# Research


**No interviews, surveys or analytics exist.** Everything here is an assumption drawn from artefacts: the 2025 branches, the v1 screenshot, the data model and the model card. Teammates are not users.

| Theme (assumption) | Evidence | Implication |
|---|---|---|
| Location is railway-first, not GPS | 2025 forms ask for line and "PK 15+780"; filters use region and route | Show "near Sétif, km 280.1"; add a region filter |
| The report is a document that leaves the app | 2025 had PDF export and print with an SNTF header; v2 dropped both | Print stylesheet |
| Repairs don't always succeed | 2025 outcomes: repaired, postponed, not repairable; v2 only resolves | Add an outcome field later |
| People are identified by staff number | "Matricule" in reports and search | Optional field, later |
| French is the working language | All 2025 screens are French | Keep strings in one file |
| Trust depends on seeing the evidence | Model card warns about photos from other cameras | Boxes on the original photo |

| Proto-segment | Job to be done |
|---|---|
| Recruiter, on a phone | When I open a link between tasks, show me what it does and who built it, so I can decide to keep reading |
| Engineer reviewer | When a claim looks too good, let me check it, so I can judge the person |
| Track inspector | When I photograph something suspicious, tell me what it is and log where, so I can keep walking |
| Maintenance planner | When defects pile up, show me what is worst and unplanned, so I can send a team |

### One-day usability test
Five people, 30 minutes each: two recruiters or HR, two developers, one person with railway or maintenance work experience. Use their own phone for tasks 1 to 3.

| Task | Success |
|---|---|
| 1. Look for 10 seconds, then I hide it. What is it, and who made it? | 4 of 5 name rail defects; 3 of 5 name the author |
| 2. Find out whether this rail is damaged (sample) | 5 of 5 get a verdict in 60 s unaided |
| 3. What did it find, and where in the photo? | 4 of 5 point to the right place |
| 4. Save it so a repair team could find it | 4 of 5 finish in 90 s |
| 5. Which defect would you send a team to first? | 4 of 5 pick a critical one, citing shape or word |
| 6. Would you trust this result? Why? | Nobody reads the score as certainty |

**Script:** "I'm testing the site, not you. Please think aloud. I may not answer questions until the end." Then ask: "What did you expect to happen?" and "What would you do next?" Finish with: "Describe this to a colleague in one sentence." Run one session with the server asleep. Fix anything that two people hit.
