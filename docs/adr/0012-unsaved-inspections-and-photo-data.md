# 0012. Keep an unsaved inspection in memory, and read the photo in the browser

Status: accepted, 2026-12-23

## Context

Leaving Inspect before saving, with the back button or a link, lost the photo, its result and everything typed. People also typed the place of every photo by hand, although a phone often writes the place and time into the file. The server can't use that data: it stores pixels only, on purpose, and the browser sends a smaller copy of a large photo, without it.

## Decision

- **Unsaved inspection.** The last one stays in the memory of the tab: photo, result, and what was typed. Opening Inspect shows it again, with a button to discard it. Saving or signing out also removes it. A request that was on its way is waited for, not sent again.
- **Closing the tab.** Nothing is left on the device. The browser asks first if something was typed.
- **Place and date.** The browser reads them from the original JPEG and fills in the form. The form says they come from the photo, and the person can change both. Only what is in the form is saved.
- **Two dates.** `photoTakenAt` is separate from `detectedAt`, the moment of saving. Lists, alerts and filters use `detectedAt`, so a finding from an old photo still shows up as new.

## Other options

- **Keep the photo in the browser's storage.** It would survive a closed tab. It would also leave photos of other people's track on a shared computer.
- **Read the data on the server.** The smaller copy no longer has it, and the server would handle places that nobody chose to share.
- **Use the photo's date as the date found.** An old photo would start below newer findings and would raise no alert.
- **A library for EXIF.** Four values of one format need about 150 lines and no new dependency.

## Consequences

- Some phones remove the place before a website gets the photo. Then it is typed, or taken from the map, as before.
- A camera that does not write its time zone is read as being in the time zone of the browser.
- PNG and WebP photos are not read. Cameras write JPEG.
- The place is as good as the phone's GPS, and is not moved to the nearest line.
- One inspection is kept, not a list. The next photo replaces it.
- The desktop tool reads the place and date by the same rules, with its own code. A change to the rules has to be made in both. It has no map to check the place on, and does not keep an unsaved inspection when it is closed.
