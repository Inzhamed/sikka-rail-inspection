/**
 * Words for putting right what the model or a person got wrong. A file of its own, because ui.ts is part of what every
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

  missed: {
    question: "Do you see damage that the model missed?",
    action: "Report missed damage",
    cancel: "I don't see damage",
    /** Back from reporting damage to saving the joint that was found. */
    cancelJoint: "Save the joint instead",
    type: "What do you see?",
    typeMissing: "Choose what you see.",
    /** In the place of the model's score. */
    noScore: "Reported by a person. The model did not find it.",
  },
};
