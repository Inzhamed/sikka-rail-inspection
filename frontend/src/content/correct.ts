/**
 * Words for putting right what the model or a person got wrong, and for the history of it. A file of its own, because ui.ts is part of what every
 * page loads and these are only needed on Inspect and beside the map.
 */
export const correct = {
  place: {
    action: "Correct the place",
    title: "Where is it really?",
    hint: "Tap the map or type the coordinates. The old place stays in the history.",
    save: "Save place",
    saving: "Saving place",
    cancel: "Keep the old place",
    done: "Place corrected",
    snapped: "Moved to the nearest line.",
    kilometreInvalid: "Kilometre is a number from 0 to 10,000.",
    /** In the history. */
    entry: "Place corrected",
    was: (place: string) => `was ${place}`,
  },

  /** In the history, with what it was and what it became under it. */
  history: {
    severity: "Severity changed",
    team: "Team changed",
    date: "Planned date changed",
    change: (from: string, to: string) => `from ${from} to ${to}`,
    noTeam: "no team",
    noDate: "no date",
  },
  pastDate: "Not saved. Choose today or a later day.",

  missed: {
    question: "Do you see damage that the model missed?",
    action: "Report missed damage",
    cancel: "Nothing was missed",
    type: "What do you see?",
    /** Next to what the model found. */
    typeToo: "What else do you see?",
    typeMissing: "Choose what you see.",
    /** In the place of the model's score. */
    noScore: "Reported by a person. The model did not find it.",
  },

  /** Several records can come from one photo. */
  samePhoto: {
    title: "Also in this photo",
    deleteKeepsPhoto:
      "Its reports are deleted too. The photo stays, because other records use it. This can't be undone.",
  },
};
