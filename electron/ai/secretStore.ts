import { safeStorage } from "electron";
import * as fs from "node:fs/promises";
import * as path from "node:path";

export interface SecretStorageBackend {
  getSecret(ref: string): Promise<string | null>;
  setSecret(ref: string, value: string): Promise<void>;
  deleteSecret(ref: string): Promise<void>;
  hasSecret(ref: string): Promise<boolean>;
}

interface EncryptedSecretsMap {
  [ref: string]: string; // base64 encrypted buffer
}

export class ElectronSafeSecretStore implements SecretStorageBackend {
  private readonly filePath: string;
  private queue: Promise<void> = Promise.resolve();

  constructor(userDataDir: string, fileName = "ai-secrets.json") {
    this.filePath = path.join(userDataDir, fileName);
  }

  private async readMap(): Promise<EncryptedSecretsMap> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return {};
      }
      return parsed as EncryptedSecretsMap;
    } catch {
      return {};
    }
  }

  private async writeMap(map: EncryptedSecretsMap): Promise<void> {
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(map, null, 2), "utf8");
    await fs.rename(tmp, this.filePath);
  }

  async hasSecret(ref: string): Promise<boolean> {
    const map = await this.readMap();
    return typeof map[ref] === "string" && map[ref].length > 0;
  }

  async getSecret(ref: string): Promise<string | null> {
    const map = await this.readMap();
    const encoded = map[ref];
    if (!encoded) return null;
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("OS encryption (safeStorage) is unavailable on this system.");
    }
    try {
      const buf = Buffer.from(encoded, "base64");
      return safeStorage.decryptString(buf);
    } catch {
      return null;
    }
  }

  async setSecret(ref: string, value: string): Promise<void> {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error("OS encryption (safeStorage) is unavailable on this system.");
    }
    const encrypted = safeStorage.encryptString(value).toString("base64");
    await this.update((map) => {
      map[ref] = encrypted;
    });
  }

  async deleteSecret(ref: string): Promise<void> {
    await this.update((map) => {
      delete map[ref];
    });
  }

  /** One change at a time; a failed one rejects its caller but not the next one. */
  private async update(change: (map: EncryptedSecretsMap) => void): Promise<void> {
    const run = this.queue.then(async () => {
      const map = await this.readMap();
      change(map);
      await this.writeMap(map);
    });
    this.queue = run.catch(() => undefined);
    await run;
  }
}
