/** Shot list: the single source of truth shared by the scene and the DOM. */
import type { CameraKey } from "./engine";

export type ChapterId = "hero" | "files" | "read" | "evidence" | "shape" | "practice" | "start";

/** [id, from, to]: the camera settles inside each window; transitions fill the gaps. */
export const WINDOWS: [ChapterId, number, number][] = [
  ["hero", 0, 0.08],
  ["files", 0.13, 0.25],
  ["read", 0.31, 0.43],
  ["evidence", 0.5, 0.62],
  ["shape", 0.69, 0.8],
  ["practice", 0.86, 0.95],
  ["start", 0.975, 1],
];

export interface Chapter { id: ChapterId; n: string; rail: string; title: [string, string]; text: string; fine?: string }
export const CHAPTERS: Chapter[] = [
  { id: "hero", n: "00", rail: "Start", title: ["Your exam is already", "in your past papers."], text: "Upload your course, TDs and old exams. Study Grid reads every question, shows you what is actually examined, and builds a complete study book." },
  { id: "files", n: "01", rail: "Files", title: ["Drop in", "everything."], text: "Lectures, slides, TDs, TPs, interros, exams, corrections. Each file is opened and classified by its content, duplicates are set aside, and your originals are never touched." },
  { id: "read", n: "02", rail: "Questions", title: ["Every question,", "read in full."], text: "Not a sample. Each exam, interro and TD question is counted, matched to a chapter and typed by format, with its source file and page." },
  { id: "evidence", n: "03", rail: "Evidence", title: ["See what is", "really examined."], text: "Topic weights with their denominators, then a priority matrix: Must-Master, High Probability, Low Yield. With no past papers it says so, instead of guessing.", fine: "Illustration. Your own weights always show their denominator." },
  { id: "shape", n: "04", rail: "Shape", title: ["Shape the", "book."], text: "Detailed to night-before. English, French or Arabic. Every setting has a live preview and is stored with the guide it produced." },
  { id: "practice", n: "05", rail: "Practice", title: ["Practise like", "the real paper."], text: "Drill banks per chapter, mock interros and exams modelled on yours: timed, self-marked, and always labelled as generated." },
  { id: "start", n: "06", rail: "Begin", title: ["Start with the module", "that worries you."], text: "Free to try. Bring your own AI key, or use the instance default." },
];

const A: CameraKey[1] = [0.6, 1.8, 6.0];
const AT: CameraKey[2] = [0, 1.55, 0];
/** Camera path: settles at every key. Positions are in world units; offsets push the subject toward the free side. */
export const KEYS: CameraKey[] = [
  [0.0, A, AT, -0.2],
  [0.04, [0.8, 1.85, 5.8], AT, -0.2],
  [0.19, [0.4, 2.0, 9.4], [0.4, 1.7, 0], -0.19],
  [0.37, [0.7, 1.95, 6.6], [0.6, 1.7, 0], -0.2],
  [0.56, [0.4, 4.7, 8.6], [0.2, 1.1, 0], -0.2],
  [0.745, [1.3, 4.3, 5.9], [0, 0.4, 0], -0.2],
  [0.905, [0.3, 2.9, 7.4], [0.4, 1.3, 0], -0.2],
  [1.0, [0, 4.4, 10.6], [0, 1.1, 0], -0.08],
];
