import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config";
import { get, run } from "./db";

/**
 * Private object storage. Keys are generated server-side from ids (never from filenames), so a
 * hostile filename cannot traverse paths. Originals are written once and never modified.
 *  - STORAGE=db  (default when DATABASE_URL is set): bytes live in the database, private to the app.
 *  - STORAGE=fs  (default otherwise): files under DATA_DIR/uploads, mode 0600.
 */
export interface StorageAdapter {
  id: string;
  put(key: string, data: Uint8Array): Promise<void>;
  get(key: string): Promise<Uint8Array>;
  delete(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
}

const KEY_RE = /^[A-Za-z0-9_\-]+(\/[A-Za-z0-9_\-]+)*$/;
const checkKey = (key: string) => {
  if (!KEY_RE.test(key)) throw new Error("Invalid storage key");
  return key;
};

class LocalStorage implements StorageAdapter {
  id = "local-fs";
  private root() { return path.join(config.dataDir, "uploads"); }
  private resolve(key: string) {
    checkKey(key);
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

class DbStorage implements StorageAdapter {
  id = "database";
  async put(key: string, data: Uint8Array) {
    // Plain INSERT: a second write to the same key fails, so originals stay immutable.
    await run("INSERT INTO file_blobs (key, data) VALUES (?, ?)", checkKey(key), Buffer.from(data));
  }
  async get(key: string) {
    const r = await get<{ data: Buffer }>("SELECT data FROM file_blobs WHERE key = ?", checkKey(key));
    if (!r) throw new Error("Not found");
    return new Uint8Array(r.data);
  }
  async delete(key: string) { await run("DELETE FROM file_blobs WHERE key = ?", checkKey(key)); }
  async deletePrefix(prefix: string) {
    checkKey(prefix);
    await run("DELETE FROM file_blobs WHERE key LIKE ?", prefix + "/%"); // keys contain only [A-Za-z0-9_/-], so no LIKE wildcards
  }
}

let adapter: StorageAdapter | null = null;
export function storage(): StorageAdapter {
  const want = process.env.STORAGE ?? (process.env.DATABASE_URL ? "db" : "fs");
  if (!adapter || (want === "db") !== (adapter.id === "database")) adapter = want === "db" ? new DbStorage() : new LocalStorage();
  return adapter;
}
export const storageKey = (userId: string, projectId: string, fileId: string) => `${userId}/${projectId}/${fileId}`;
