/**
 * Every word on the landing page, plus page titles and descriptions for all routes.
 *
 * No score is typed here: sentences with numbers are functions of `Scores` (scores.ts), which come
 * from ml/results/summary.json. Voice, terms and the evidence for each claim: docs/brand.md.
 */

import type { ModelScore, Scores } from "./scores";

const score = (value: number) => value.toFixed(3);
const ms = (value: number) => `${Math.round(value)} ms`;
const params = (model: ModelScore) => `${model.name}, ${Math.round(model.millionParams)} million parameters`;
const points = (from: number, to: number) => Math.round((to - from) * 100);

export const landing = {
  header: {
    links: { how: "How it works", results: "Results", limits: "Limits", code: "Code" },
    signIn: "Sign in",
    openApp: "Open the map",
  },

  hero: {
    headline: "Find rail damage in a photo. Follow the repair on a map.",
    text: "Sikka marks squats and rail joints in photos of the rail surface, then puts the ones you save on a map of Algeria's rail network, with their repairs.",
    primary: "Inspect a rail photo",
    secondary: "Read the code",
    note: "No sign-up. Other visitors can't see your photos, and they are deleted after a day.",
    byline: {
      before: "Started in 2025 by a team of five students. Rebuilt in 2026 by ",
      name: "Hamed Abdelaziz Inezarene",
    },
    stripLabel: "Test photos with what the model found in each",
    stripHint: "Tap a photo to open its result",
    stripCaption: "Real model output on test photos and one field photo.",
    stripAlt: (finding: string) => `Rail photo marked by the model: ${finding}`,
  },

  how: {
    title: "How it works",
    intro: "One field photo, three steps.",
    photoAlt: "Colour photo of a railway rail with a bolted joint",
    steps: [
      { title: "Find the rail", text: "The first model finds the rail and crops it out of the photo." },
      {
        title: "Turn it upright",
        text: "The crop is turned and made grayscale, like the photos the second model learned from.",
      },
      {
        title: "Mark what it finds",
        text: "The second model marks a rail joint. Joints are a normal part of the track, so the app says Monitor, not Needs repair.",
      },
    ],
    followUp: {
      title: "Then follow the repair",
      text: "Place the finding on the map, schedule the repair, add notes, and file a report when the work is done.",
    },
  },

  results: {
    title: "Results",
    intro:
      "Scores run from 0 to 1. They cover the defect model on grayscale close-ups, not the step that finds the rail.",
    rows: (s: Scores) => [
      {
        value: score(s.test.map50),
        label: "On the test photos",
        metric: "mAP50",
        text: `How well the model finds and names what is on the rail, on ${s.test.photos} photos it did not train on.`,
      },
      ...(s.strict
        ? [
            {
              value: score(s.strict.map50),
              label: "On footage it has never seen",
              metric: "mAP50",
              text: `The same small model, retrained while whole blocks of footage were kept aside, then tested on ${s.strict.photos} photos from those blocks. The cameras are the same.`,
            },
          ]
        : []),
      {
        value: score(s.test.squatMap50_95),
        label: "Drawing a tight box around a squat",
        metric: "mAP50-95",
        text: "The weakest score. The model finds squats, but its boxes fit them loosely.",
      },
      {
        value: ms(s.apiMs),
        label: "Per photo, no graphics card",
        metric: "One thread, laptop CPU",
        text: "Time for the defect model with the settings the server uses. Expect longer on a small free server.",
      },
    ],
    pendingStrict: "A stricter test, on footage held out in whole blocks, is still running.",
    modelCard: "Read the model card",
  },

  lessons: {
    title: "What measuring again showed",
    items: (s: Scores) => {
      const { old, new: small } = s.comparison;
      return [
        {
          title: "We had picked the wrong model",
          text: `The smallest 2025 model already led in our own validation logs. We used one with ${Math.round(old.millionParams / small.millionParams)} times as many parameters.`,
        },
        {
          title: "A gray border mattered",
          text: `Our test code added a border around each photo and the app did not. Adding it took the 2025 model from ${score(s.border.before)} to ${score(s.border.after)}, ${points(s.border.before, s.border.after)} points, with no retraining.`,
        },
        {
          title: "The test set had copies",
          text: `We found ${s.test.copiesRemoved} test photos that were also in the training set, under other names. The test score above leaves them out, and the stricter test keeps whole blocks of footage apart.`,
        },
      ];
    },
  },

  limits: {
    title: "What it gets wrong",
    items: [
      "It draws loose boxes around squats.",
      "It sometimes calls a squat cluster healthy. Large, faint damage is its hardest case.",
      "Most of its false alarms are extra squat boxes, on marks nobody labelled.",
      "It learned from a few photo sources, and each one mostly shows one kind of finding. Expect lower scores on other photos.",
      "Nobody has labelled a set of colour field photos, so its accuracy on them is unknown.",
      "The dataset does not define the squat cluster label. The name is our reading of its photos.",
    ],
  },

  comparison: {
    title: "2025 and 2026",
    intro: (s: Scores) =>
      `The data and the models are from 2025. The system around them is new. Scores use the same ${s.comparison.photos} photos. Times are from the same laptop, on all cores.`,
    columns: { topic: "", old: "2025, team of five", new: "2026, rebuilt" },
    rows: (s: Scores) => {
      const { old, new: small } = s.comparison;
      return [
        { topic: "Defect model", old: params(old), new: params(small) },
        { topic: "Score (mAP50)", old: score(old.map50), new: score(small.map50) },
        { topic: "Time per photo", old: ms(old.cpuMs), new: ms(small.cpuMs) },
        { topic: "Where it runs", old: "On the inspector's PC", new: "On a server, for the web and desktop apps" },
        { topic: "Photos", old: "Stayed on the PC that made them", new: "Kept with each defect" },
        {
          topic: "Access",
          old: "No sign-in on the server",
          new: "Roles, limits, and a demo that cleans up after itself",
        },
        { topic: "Tests", old: "None", new: "Automated tests" },
      ];
    },
  },

  faq: {
    title: "Questions",
    items: [
      {
        question: "Does a railway use this?",
        answer: "No. It is a portfolio project. No railway has tested or endorsed it.",
      },
      {
        question: "Are the defects on the map real?",
        answer:
          "The photos and the damage found in them are real model output. The places, dates and repairs are made up, and each record is marked as a sample.",
      },
      {
        question: "What happens to my photo?",
        answer:
          "If you don't save it, it is deleted after an hour. If you save it, it is deleted after a day. Other visitors can't see it. Please leave out people and private places.",
      },
      {
        question: "Can it replace an inspection?",
        answer: "No. It has not been tested for safety decisions, and it misses damage.",
      },
      {
        question: "What is a squat?",
        answer: "A small depression in the rail surface, caused by repeated wheel contact. It can grow into a crack.",
      },
      {
        question: "Why does my own photo take longer than the test photos?",
        answer:
          "Results for the test photos are stored with the site. Yours goes to a free server that sleeps when nobody uses it and needs about a minute to start.",
      },
    ],
  },

  closing: {
    title: "Try it on a photo",
    text: "Use one of ours if you don't have a rail nearby.",
    action: "Inspect a rail photo",
  },

  footer: {
    /** The only place on the page that explains the name. */
    name: "Sikka (سكة) is Arabic for the track, short for sikkat hadid, the railway.",
    credit:
      "Started in 2025 by a team of five USTHB students on internship at CDTA, a research centre in Algiers. Rebuilt in 2026 by Hamed Abdelaziz Inezarene.",
    disclaimer: "Not affiliated with or endorsed by SNTF.",
    license: "Code under AGPL-3.0",
    mapCredit: "Map data © OpenStreetMap contributors",
    links: { code: "Code", modelCard: "Model card", author: "GitHub profile" },
  },
};

export type LandingCopy = typeof landing;

/**
 * Titles pair the name with what it does, because the word alone is hard to search for.
 * Under 60 characters for titles, under 160 for descriptions.
 */
export const pageMeta = {
  "/": {
    title: "Sikka: rail defect detection from photos",
    description:
      "Find squats and rail joints in a photo, then follow each repair on a map of Algeria's rail network. Student project from 2025, rebuilt in 2026. No sign-up.",
  },
  "/inspect": {
    title: "Inspect a rail photo | Sikka rail defect detection",
    description:
      "Use a test photo or your own. See what the model finds, where it is in the photo, and how sure it is.",
  },
  "/map": {
    title: "Defect map | Sikka rail defect detection",
    description:
      "Sample rail defects on a map of Algeria's rail network, with the photo, severity and repair status of each.",
  },
  "/defects": {
    title: "All defects | Sikka rail defect detection",
    description:
      "Every recorded defect with its photo, severity, status and place. Search, filter and export the list.",
  },
  "/reports": {
    title: "Repair reports | Sikka rail defect detection",
    description: "Repair reports filed for each defect: the work done, the time it took and who did it.",
  },
  "/login": {
    title: "Sign in | Sikka rail defect detection",
    description: "Open the demo without an account, or sign in as staff.",
  },
} as const;

export type MetaRoute = keyof typeof pageMeta;
