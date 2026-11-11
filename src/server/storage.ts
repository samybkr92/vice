import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config";

/**
 * Private object storage. Keys are generated server-side from ids (never from filenames), so a
 * hostile filename cannot traverse paths. Originals are written once and never modified.
 */
export interface StorageAdapter {
  id: string;
  put(key: string, data: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
}

const KEY_RE = /^[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-]+)*$/;

class LocalStorage implements StorageAdapter {
  id = "local-fs";
  private root() { return path.join(config.dataDir, "uploads"); }
  private resolve(key: string) {
    if (!KEY_RE.test(key)) throw new Error("Invalid storage key");
    const full = path.resolve(this.root(), key);
    if (!full.startsWith(path.resolve(this.root()) + path.sep)) throw new Error("Invalid storage key");
    return full;
  }
  async put(key: string, data: Uint8Array) {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    // wx: fail if it already exists. Originals are immutable.
    await fs.writeFile(full, data, { flag: "wx", mode: 0o600 });
  }
  async get(key: string) { return new Uint8Array(await fs.readFile(this.resolve(key))); }
  async delete(key: string) { await fs.rm(this.resolve(key), { force: true }); }
  async deletePrefix(prefix: string) { await fs.rm(this.resolve(prefix), { recursive: true, force: true }); }
}

let adapter: StorageAdapter | null = null;
export function storage(): StorageAdapter { return (adapter ??= new LocalStorage()); }
export const storageKey = (userId: string, projectId: string, fileId: string) => `${userId}/${projectId}/${fileId}`;
