import "server-only";
import { unzipSync, strFromU8 } from "fflate";
import { config } from "./config";

export type DetectedType = "pdf" | "docx" | "pptx" | "image" | "text";

export interface ExtractedPage {
  pageNo: number;
  text: string;
  /** 0..1 — share of the page that looks like real text. 0 means nothing readable. */
  quality: number;
}
export interface Extraction {
  type: DetectedType;
  pages: ExtractedPage[];
  pageCount: number;
  truncated: boolean;
  flags: string[];
  /** Set when nothing usable could be read. */
  unreadableReason?: string;
}

export class UploadRejected extends Error {}

const IMAGE_MAGIC: [number[], string][] = [
  [[0x89, 0x50, 0x4e, 0x47], "image/png"],
  [[0xff, 0xd8, 0xff], "image/jpeg"],
  [[0x47, 0x49, 0x46, 0x38], "image/gif"],
  [[0x52, 0x49, 0x46, 0x46], "image/webp"],
];

/** Identify the file from its bytes. The browser-supplied MIME type and extension are not trusted. */
export function sniffType(bytes: Uint8Array): { type: DetectedType; mime: string } {
  const starts = (sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46])) return { type: "pdf", mime: "application/pdf" };
  for (const [sig, mime] of IMAGE_MAGIC) if (starts(sig)) return { type: "image", mime };
  if (starts([0x50, 0x4b, 0x03, 0x04])) {
    const names = listZipNames(bytes);
    if (names.includes("word/document.xml")) return { type: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    if (names.some((n) => n.startsWith("ppt/slides/"))) return { type: "pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
    throw new UploadRejected("This archive is not a Word or PowerPoint document. Upload PDF, DOCX, PPTX, images or text.");
  }
  if (looksLikeText(bytes)) return { type: "text", mime: "text/plain" };
  throw new UploadRejected("Unsupported file type. Upload PDF, DOCX, PPTX, images (PNG, JPEG, WebP, GIF) or plain text.");
}

function listZipNames(bytes: Uint8Array): string[] {
  const names: string[] = [];
  try {
    unzipSync(bytes, {
      filter: (f) => {
        names.push(f.name);
        return false;
      },
    });
  } catch {
    /* corrupt archive */
  }
  return names;
}

function looksLikeText(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, 4096);
  if (!sample.length) return true;
  let control = 0;
  for (const b of sample) if (b === 0 || (b < 9 && b !== 0) || (b > 13 && b < 32)) control++;
  if (control / sample.length > 0.02) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample.subarray(0, sample.length - 4));
    return true;
  } catch {
    return false;
  }
}

export function pageQuality(text: string): number {
  const t = text.trim();
  if (t.length < 20) return 0;
  const letters = (t.match(/[\p{L}\p{N}]/gu) ?? []).length;
  const odd = (t.match(/[�\u0000-\u0008]/g) ?? []).length;
  const ratio = letters / t.length;
  return Math.max(0, Math.min(1, ratio * 1.4 - (odd / t.length) * 5)) * Math.min(1, t.length / 200) ** 0.3;
}

const clean = (s: string) =>
  s
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

function chunkAsPages(text: string, size = 2800): string[] {
  const paras = text.split(/\n{2,}/);
  const pages: string[] = [];
  let cur = "";
  for (const p of paras) {
    if (cur.length + p.length > size && cur) {
      pages.push(cur);
      cur = "";
    }
    cur += (cur ? "\n\n" : "") + p;
    while (cur.length > size * 2) {
      pages.push(cur.slice(0, size));
      cur = cur.slice(size);
    }
  }
  if (cur.trim()) pages.push(cur);
  return pages;
}

const xmlText = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "g"))].map((m) =>
    m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&"),
  );

/** OCR hook. Returns null when no OCR provider is configured. */
export type OcrFn = (bytes: Uint8Array, mime: string) => Promise<{ pages: string[] } | null>;

export async function extract(bytes: Uint8Array, type: DetectedType, mime: string, ocr?: OcrFn): Promise<Extraction> {
  const flags: string[] = [];
  let texts: string[] = [];
  let pageCount = 0;
  const maxPages = config.maxPagesPerFile;

  if (type === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    try {
      const doc = await getDocumentProxy(new Uint8Array(bytes));
      const res = await extractText(doc, { mergePages: false });
      pageCount = res.totalPages;
      texts = res.text as string[];
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { type, pages: [], pageCount: 0, truncated: false, flags: ["unreadable"], unreadableReason: /password/i.test(msg) ? "This PDF is password-protected." : "This PDF could not be opened; it may be damaged." };
    }
  } else if (type === "docx") {
    const mammoth = await import("mammoth");
    const res = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    texts = chunkAsPages(clean(res.value));
    pageCount = texts.length;
    flags.push("sections-not-pages");
  } else if (type === "pptx") {
    const LIMIT = 40 * 1024 * 1024;
    let total = 0;
    const files = unzipSync(bytes, {
      filter: (f) => {
        if (!/^ppt\/slides\/slide\d+\.xml$/.test(f.name)) return false;
        total += f.originalSize;
        if (total > LIMIT) throw new UploadRejected("This presentation expands to more data than we can process safely.");
        return true;
      },
    });
    const slides = Object.keys(files).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
    texts = slides.map((n) => xmlText(strFromU8(files[n]), "a:t").join("\n"));
    pageCount = texts.length;
  } else if (type === "text") {
    texts = chunkAsPages(clean(new TextDecoder("utf-8").decode(bytes)));
    pageCount = texts.length;
    flags.push("sections-not-pages");
  } else {
    pageCount = 1;
    texts = [""];
  }

  let truncated = false;
  if (texts.length > maxPages) {
    texts = texts.slice(0, maxPages);
    truncated = true;
    flags.push("truncated");
  }
  let pages = texts.map((t, i) => ({ pageNo: i + 1, text: clean(t), quality: pageQuality(t) }));
  const empty = pages.filter((p) => p.quality === 0).length;

  // Scans and photos: nothing to read without OCR.
  if (pages.length && empty === pages.length) {
    const result = ocr ? await ocr(bytes, mime).catch(() => null) : null;
    if (result?.pages.length) {
      pages = result.pages.slice(0, maxPages).map((t, i) => ({ pageNo: i + 1, text: clean(t), quality: pageQuality(t) * 0.8 }));
      pageCount = Math.max(pageCount, pages.length);
      flags.push("ocr");
      if (pages.some((p) => /⟦\?/.test(p.text))) flags.push("uncertain-ocr");
    } else {
      return {
        type,
        pages: [],
        pageCount,
        truncated,
        flags: ["needs-ocr"],
        unreadableReason: ocr
          ? (type === "image" ? "This image could not be transcribed (the AI model did not answer). Delete it and upload it again to retry." : "No selectable text was found (probably a scan) and the AI model could not transcribe it. Delete it and upload it again to retry.")
          : type === "image"
            ? "This is an image. Reading it needs OCR: turn on an AI model that can read images in Settings → AI."
            : "No selectable text was found (probably a scan). Reading it needs OCR: turn on an AI model that can read images in Settings → AI.",
      };
    }
  } else if (empty > 0) {
    flags.push("some-pages-unreadable");
  }
  if (!pages.length) return { type, pages: [], pageCount, truncated, flags: ["empty"], unreadableReason: "The file is empty." };
  return { type, pages, pageCount, truncated, flags };
}
