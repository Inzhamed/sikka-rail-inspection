# 0009. Check that a photo shows a rail before looking for damage

Status: accepted, 2026-12-23

## Context

Automatic mode cropped every colour photo to the rail and used every grayscale photo whole. Two things went wrong. On a colour close-up the crop cut out the wrong strip: with a slight colour cast, right answers on the 184 test photos fell from 183 to 142, and 16 damaged rails were called healthy. And the defect model only knows rails, so it named something in 21 of 42 pictures that show none.

## Decision

Ask the defect model itself whether it is looking at a rail surface. A linear check on the features it already computes is stored in `defects.onnx` as a second output, by `ml/fit_rail_check.py`. The photo is used whole if it passes, else the rail crop if that passes, else there is no result. "Always" and "never" crop skip the check, so a person can overrule it.

## Other options

- **A higher threshold for the rail model.** Its score is the same for good crops, bad crops and pictures without a rail.
- **The shape of the crop.** It separates wide photos from other pictures, but refused half of the medium-distance photos.
- **Only accept what resembles the training photos.** It refused 91% of the frames of a video it had not seen.
- **Another model.** More memory and time on a server that has little of both.

## Consequences

- The damage scores do not change: the detections are identical, bit for bit.
- A photo that is not a close-up runs the defect model twice, about 0.1 s more on one laptop thread.
- About 1 in 10 medium-distance photos of a real rail is refused, and the page offers to look anyway.
- After exporting the models again, `fit_rail_check.py` must run again. The API refuses to start without the check.
