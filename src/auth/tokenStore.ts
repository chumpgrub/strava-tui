import { chmodSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  /** Unix seconds */
  expiresAt: number;
  scopes: string[];
  athleteId: number;
}

function isStoredTokens(v: unknown): v is StoredTokens {
  const t = v as StoredTokens;
  return (
    typeof v === "object" &&
    v !== null &&
    typeof t.accessToken === "string" &&
    typeof t.refreshToken === "string" &&
    typeof t.expiresAt === "number" &&
    Array.isArray(t.scopes) &&
    typeof t.athleteId === "number"
  );
}

export class TokenStore {
  constructor(readonly file: string) {}

  /** Stored tokens, or undefined when missing or unreadable (= signed out). */
  read(): StoredTokens | undefined {
    let text: string;
    try {
      text = readFileSync(this.file, "utf8");
    } catch {
      return undefined;
    }
    try {
      const parsed: unknown = JSON.parse(text);
      return isStoredTokens(parsed) ? parsed : undefined;
    } catch {
      return undefined;
    }
  }

  /** Atomic write (temp file + rename), mode 0600. */
  write(tokens: StoredTokens): void {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(tokens, null, 2) + "\n", { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.file);
  }

  /** Remove the token file. Returns whether a file existed. */
  delete(): boolean {
    try {
      rmSync(this.file);
      return true;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw err;
    }
  }
}
