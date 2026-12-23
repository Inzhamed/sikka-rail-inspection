# 0013. Warn when a photo is too poor to trust the result

Status: accepted, 2026-12-23

## Context

Nothing in a result shows that the photo was poor. Among altered copies of the 184 test photos, it saw damage on 44 of 79 undamaged rails when the photo was grainy. It missed 22 of 105 damaged rails in overexposed copies, and called 8 of them healthy. It missed 60 in very blurred copies and 100 in very dark ones.

## Decision

The API measures the view the defect model saw, at the size the model sees it, and answers with `photoProblems`: `noisy`, `blurred`, `dark` or `overexposed`. The website and the desktop tool say what is wrong and what it does to the result, and ask for a better photo. The result is still shown and can still be saved. The problem is stored with the defect, so the person who plans the repair sees it too.

Damage in a grainy photo is called possible, without "needs repair", because it is often not there.

The limits are in `backend/app/inference/quality.py`. How they were chosen, and what they catch on the test photos, is in [ml/README.md](../../ml/README.md).

## Other options

- **Refuse poor photos.** Damage found in a dark photo is usually real, and there may be no way to go back for another photo.
- **Lower the score.** It would mix two things: what the model thinks, and how far it can be trusted here.
- **Clean the photo first.** Smoothing grain can also smooth away a small squat, and nothing brings back a white area.
- **Another model.** Four simple measures separate the photos well, in about 20 ms.
- **Check in the browser.** The desktop tool would need its own copy, and neither knows which part of the photo is used.

## Consequences

- The altered copies are synthetic. Real grain, blur and glare may behave differently.
- About 1 in 10 very blurred photos gets no warning, such as photos with little contrast.
- A slightly blurred photo often gets a warning although the result is usually right.
- About 1 in 20 rail crops from the low-resolution trackside videos counts as blurred: the rail is only 30 to 80 pixels wide there.
- Records from before this change have no warning, whatever their photo is like.
