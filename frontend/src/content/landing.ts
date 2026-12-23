/**
 * Every word on the landing page, plus page titles and descriptions for all routes.
 *
 * No score is typed here: sentences with numbers are functions of `Scores` (scores.ts), which come
 * from ml/results/summary.json. Voice, terms and the evidence for each claim: docs/brand.md.
 */

import type { Measured, ModelScore, Scores } from "./scores";

const ms = (value: number) => `${Math.round(value)} ms`;
const params = (model: ModelScore) => `${model.name}, ${Math.round(model.millionParams)} million parameters`;

/** One line of the results. `score` is null for a time, which has no place on a scale from 0 to 1. */
export interface ResultRow {
  label: string;
  value: string;
  /** What the number is and how certain it is. */
  measure: string;
  text: string;
  score: Measured | null;
}

const scored = (label: string, metric: string, score: Measured, text: string): ResultRow => ({
  label,
  value: score.text,
  measure: `${metric}, 95% interval ${score.interval}`,
  text,
  score,
});

export const landing = {
  header: {
    navLabel: "On this page",
    links: { how: "How it works", results: "Results", limits: "Limits", code: "Code" },
    signIn: "Sign in",
    openApp: "Open the map",
  },

  hero: {
    /** Two sentences, each on its own line when there is room. */
    headline: ["Find rail damage in a photo.", "Follow the repair on a map."],
    text: "Sikka marks surface damage and rail joints in a photo, then puts what you save on a map of Algeria's rail network.",
    primary: "Inspect a rail photo",
    secondary: "Use your own photo",
    note: "No sign-up. Other visitors can't see your photos, and they are deleted after a day.",
    byline: {
      before: "Started in 2025 by a team of five students. Rebuilt in 2026 by ",
      name: "Hamed Abdelaziz Inezarene",
    },
    stripLabel: "Test photos with what the model found in each",
    stripCaption: "Real model output on test photos and one field photo. Open one to see its result.",
    stripFrame: (finding: string) => `Open the result: ${finding}`,
  },

  how: {
    title: "How it works",
    photoAlt: "Colour photo of a railway rail with a bolted joint, seen from the side",
    cropAlt: "The rail from the same photo, cut out, turned upright and in grayscale, with the joint marked",
    steps: [
      { title: "Find the rail", text: "A first model finds the rail and crops it out of the photo." },
      {
        title: "Turn it upright",
        text: "The crop is turned and made grayscale, like the photos the second model learned from.",
      },
      {
        title: "Mark what is on it",
        text: "The second model marks a rail joint. Joints are a normal part of the track, so the app says Monitor, not Needs repair.",
      },
    ],
    followUp: {
      title: "Then follow the repair",
      text: "Save the finding with its place. For damage, the team schedules the repair, adds notes, and files a report when the work is done.",
      mapAlt: "Map of the rail lines of northern Algeria with sample findings marked along them",
      mapCaption: "Sample findings at made-up places.",
    },
  },

  stack: {
    text: "Built with YOLOv8n on ONNX Runtime, FastAPI and MongoDB on the server, React on the web, and PySide6 on the desktop.",
    link: "Read the code",
  },

  results: {
    title: "Results",
    intro:
      "Scores run from 0 to 1. They cover the defect model on grayscale close-ups, not the step that finds the rail.",
    metrics: [
      {
        name: "mAP50",
        text: "Does it find the right thing in the right place? A box counts when it overlaps the labelled one by at least half.",
      },
      {
        name: "mAP50-95",
        text: "The same, averaged over stricter and stricter overlaps, so it also grades how tight the boxes are.",
      },
    ],
    rows: (s: Scores): ResultRow[] => [
      scored(
        "On the test photos",
        "mAP50",
        s.test.map50,
        `How well the model finds and names what is on the rail, on ${s.test.photos} photos it did not train on.`,
      ),
      s.strict
        ? scored(
            "On footage kept apart",
            "mAP50",
            s.strict.map50,
            `The same small model, trained again without whole blocks of footage, then tested on ${s.strict.photos} photos from those blocks.`,
          )
        : {
            label: "On footage kept apart",
            value: "Running",
            measure: "mAP50, not measured yet",
            text: "The same small model is being trained again without whole blocks of footage, to test it on those blocks.",
            score: null,
          },
      scored(
        "Drawing a tight box around a squat",
        "mAP50-95",
        s.test.squatMap50_95,
        "The weakest score. The model finds squats, but its boxes fit them loosely.",
      ),
      {
        label: "Time per photo, one thread",
        value: ms(s.apiMs),
        measure: "Laptop CPU, no graphics card",
        text: "The defect model with the server's own settings. The comparison with 2025 below gives both models all cores, so its times are shorter.",
        score: null,
      },
    ],
    reading: (s: Scores) =>
      s.strict
        ? "The same recipe holds up on footage it never saw, at a lower score. Neither test covers another camera or another railway."
        : "The test photos come from the same cameras as the training photos. They say nothing about another camera or another railway.",
    modelCard: "How it was measured",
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
          text: `Our test code added a border around each photo and the app did not. Adding it took the 2025 model from ${s.border.before} to ${s.border.after} mAP50, ${s.border.points} points, with no retraining.`,
        },
        {
          title: "The test set had copies",
          text: [
            `${s.test.copiesRemoved} test photos were also in the training set, under other names. The first score leaves them out.`,
            s.strict?.deployedMap50 &&
              `The app's own model, which did train on footage from the blocks kept apart, gets ${s.strict.deployedMap50} on them. So those photos are harder, and we could not measure any gain from having seen their neighbours.`,
          ]
            .filter(Boolean)
            .join(" "),
        },
      ];
    },
  },

  limits: {
    title: "What it gets wrong",
    items: [
      "It draws loose boxes around squats.",
      "It sometimes calls a squat cluster healthy. Large, faint damage is its hardest case, and dropped most in the stricter test.",
      "Most of its false alarms are extra squat boxes, on marks nobody labelled.",
      "It invents damage in grainy photos, and misses it in blurred, very dark or overexposed ones. A warning appears with most of these results.",
      "It learned from a few photo sources, and each one mostly shows one kind of finding. Expect lower scores on other photos.",
      "Nobody has labelled a set of colour field photos, so its accuracy on them is unknown.",
      "The dataset does not define the squat cluster label. The name is our reading of its photos.",
    ],
  },

  comparison: {
    title: "2025 and 2026",
    intro: (s: Scores) =>
      `The data and the models are from 2025. The system around them is new. Scores use the same ${s.comparison.photos} photos. Times are for the defect model alone, on the same laptop.`,
    columns: { topic: "Topic", old: "2025, team of five", new: "2026, rebuilt" },
    rows: (s: Scores) => {
      const { old, new: small } = s.comparison;
      return [
        { topic: "Defect model", old: params(old), new: params(small) },
        { topic: "Score (mAP50)", old: old.map50, new: small.map50 },
        { topic: "Time per photo, all cores", old: ms(old.cpuMs), new: ms(small.cpuMs) },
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
          "If you don't save it, it is deleted after an hour. If you save it, it is deleted after a day, or as soon as you delete it yourself. Other visitors can't see it. If the photo says where and when it was taken, the form fills that in, and you can change it before you save. Please leave out people and private places.",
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
