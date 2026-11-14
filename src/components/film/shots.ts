/** Shot list: the single source of truth shared by the scene and the DOM. */
import type { CameraKey } from "./engine";

export type ChapterId = "hero" | "files" | "board" | "app" | "city" | "book" | "practice" | "start";

/** [id, from, to]: the camera settles inside each window; transitions fill the gaps. */
export const WINDOWS: [ChapterId, number, number][] = [
  ["hero", 0, 0.067],
  ["files", 0.115, 0.192],
  ["board", 0.25, 0.343],
  ["app", 0.372, 0.44],
  ["city", 0.498, 0.585],
  ["book", 0.637, 0.723],
  ["practice", 0.775, 0.862],
  ["start", 0.931, 1],
];

export interface Chapter {
  id: ChapterId;
  n: string;
  rail: string;
  title: [string, string];
  text: string;
  fine?: string;
  /** What Kubo says in this chapter (speech bubble over the 3D owl). */
  kubo: string;
  /** A hand-written margin note next to the title. */
  note?: string;
}

export const CHAPTERS: Chapter[] = [
  {
    id: "hero", n: "00", rail: "2:47 AM", title: ["It's [2:47] AM.", "*The exam is at 9.*"], note: "(you, probably)",
    text: "Good news: your exam is already hiding in your past papers. Vice reads every question in them and builds you a real study book. Bad news: you still have to read it.",
    kubo: "zzz… hoo's awake at 2:47?",
  },
  {
    id: "files", n: "01", rail: "Upload", title: ["Dump [everything].", "*Even the blurry photos.*"], note: "PDF · Word · photos · chaos",
    text: "Lectures, slides, TDs, TPs, interros, old exams, corrections. PDF, Word, PowerPoint, or a photo of the board taken at a weird angle. Duplicates like “TD2 final (3).pdf” get caught.",
    kubo: "Feed me everything!",
  },
  {
    id: "board", n: "02", rail: "Questions", title: ["Every [question],", "*investigated.*"], note: "all 142 of them",
    text: "Not a sample. Every exam, interro and TD question is read, matched to a chapter, typed by format and pinned to its source file and page.",
    fine: "Illustration with sample papers.",
    kubo: "Every. Single. Question.",
  },
  {
    id: "app", n: "03", rail: "The math", title: ["Then Vice does", "*the [math].*"], note: "no guessing, promise",
    text: "Every question is counted per chapter and format, then sorted into a priority matrix: must-master, high probability, low yield. Every number links back to the page it came from.",
    kubo: "Typing… yes, owls can type.",
  },
  {
    id: "city", n: "04", rail: "Evidence", title: ["See what the [exam]", "*actually loves.*"], note: "tallest = study first",
    text: "Topics become towers: the taller, the more your papers asked about it, with the count behind every number. No past papers? It tells you, instead of guessing.",
    fine: "Illustration. Your own weights always show their denominator.",
    kubo: "That tall one? Study it first.",
  },
  {
    id: "book", n: "05", rail: "Book", title: ["A [real] book.", "*Not a summary.*"], note: "EN · FR · عربي",
    text: "Chapters that define every symbol and show every step, in English, French or Arabic, from Detailed to Night-before. Anything generated is labelled, always.",
    kubo: "Actual steps. No “trivial”.",
  },
  {
    id: "practice", n: "06", rail: "Practice", title: ["[Practise] like", "*it's the real one.*"], note: "no peeking at answers",
    text: "20+ new problems per chapter, mock interros and mock exams modelled on yours, with a timer and marking schemes. You mark yourself, honestly.",
    kubo: "Timer on. Phone away.",
  },
  {
    id: "start", n: "07", rail: "Sunrise", title: ["Go to [sleep].", "*You have a plan.*"], note: "zzz… finally",
    text: "Free to start. Use the instance's AI or bring your own key. Your files stay private and yours.",
    kubo: "Sleep! You've got a plan.",
  },
];

/** Camera path: settles at every key. Positions are in world units; offsets push the subject toward the free side. */
export const KEYS: CameraKey[] = [
  [0.0, [2.7, 1.5, 3.7], [-0.45, 0.55, -0.55], -0.2],
  [0.048, [2.1, 1.25, 3.0], [-0.65, 0.6, -0.65], -0.2],
  [0.154, [1.1, 2.9, 6.4], [0.1, 1.55, -0.4], -0.16],
  [0.298, [0.75, 3.5, 4.3], [0.15, 3.4, -2.6], -0.12],
  [0.406, [0.6, 1.3, 1.25], [1.5, 0.58, -1.3], -0.14],
  [0.541, [3.9, 5.0, 4.8], [0.2, 0.95, -0.25], -0.14],
  [0.68, [2.1, 3.3, 3.9], [0.1, 2.55, 0.1], -0.16],
  [0.818, [1.2, 2.7, 2.9], [0.2, 0.15, 0.15], -0.15],
  [0.965, [3.1, 2.1, 5.7], [-0.35, 0.85, -0.7], -0.18],
  [1.0, [3.2, 2.15, 5.9], [-0.35, 0.85, -0.7], -0.18],
];
