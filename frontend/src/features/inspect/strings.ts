import { ui } from "@/content/ui";

/** Words that only Inspect uses. The ones it shares with other screens are in content/ui.ts. */
export const strings = {
  choices: "What it looks for",
  view: "View",
  findings: "Findings in this photo",
  preparing: "Preparing the photo",
  testPhotos: "Start with a test photo",
  otherTestPhotos: "Test photos",
  ownPhoto: "Use your own photo",

  /** For a score under 50%. */
  unsure: {
    title: (className: string) => `Possible ${className.toLowerCase()}`,
    damage: "The model is unsure. This may not be damage at all, so decide from the photo and not from this result.",
    joint: "The model is unsure. This may not be a joint, so decide from the photo and not from this result.",
    healthy: "The model is unsure, so look at the photo yourself.",
  },

  betterPhoto: "Take a better one if you can.",

  /** Said next to the photo when the rail was not cropped in the usual way. */
  cropUsed: (mode: keyof typeof ui.inspect.cropOptions) => {
    const { name, help } = ui.inspect.cropOptions[mode];
    return `${ui.inspect.cropSetting}: ${name}. ${help}`;
  },
  cropOff: `The rail crop was set to ${ui.inspect.cropOptions.never.name}, so the whole photo was used.`,
  noRail: "Is this a rail? You can ask the model to look anyway. Check its answer against the photo.",
  noRailAction: "Look for damage anyway",
  cropAutomatic: "Inspect with automatic crop",
  cropNext: "Choose another one and inspect again. It applies to this photo only.",

  /** The page was left and opened again. */
  stillHere: "Your last photo is still here. It is not saved.",
  discard: "Discard it",

  placeFromPhoto: "This place comes from the photo. Check it on the map, and move it if it is wrong.",
  dateFromPhoto: "From the photo. Correct it if the camera's clock was wrong.",
  dateWrong: "Choose a date and time that are not in the future, or leave it empty.",

  /** More than one thing in a photo can be saved. */
  save: {
    which: "Which ones do you want to save?",
    noneChosen: "Choose at least one to save.",
    /** Two boxes on one spot are usually two names for one thing. */
    sameSpot: "On the same spot as another one. It may be the same thing.",
    shared: "Each one gets its own record, with this place and this note.",
    several: (count: number, isAllDamage: boolean) => {
      const what = `${count} ${isAllDamage ? "defects" : "findings"}`;
      return { idle: `Save ${what}`, saving: `Saving ${what}`, done: `${what} saved` };
    },
  },

  uploadTooSlow: "The upload took too long. Your photo is still here.",

  jointNotePlaceholder: "What should the next inspector look at?",
};
