import readline from "node:readline";
import { Writable } from "node:stream";
import { AppError } from "./errors.js";

/** Line-based questions for the plain (non-Ink) commands. */
export interface Prompter {
  /** Ask with `question` as the whole prompt text; an empty answer gives `defaultValue` (or ""). */
  ask(question: string, defaultValue?: string): Promise<string>;
  /** Like `ask`, but nothing typed or pasted is echoed. */
  askSecret(question: string): Promise<string>;
  /** A yes/no question; " [Y/n] " or " [y/N] " is added, and an empty answer gives the default. */
  confirm(question: string, defaultYes: boolean): Promise<boolean>;
}

/** The user pressed Ctrl+C or closed stdin at a prompt. */
export class PromptAborted extends AppError {
  constructor() {
    super("Cancelled. Nothing was saved.", { exitCode: 130 });
  }
}

/** Forwards writes to the terminal, except while muted. */
class MutableOutput extends Writable {
  muted = false;

  constructor(private readonly target: NodeJS.WritableStream & { columns?: number; isTTY?: boolean }) {
    super();
  }

  get columns(): number | undefined {
    return this.target.columns;
  }

  get isTTY(): boolean | undefined {
    return this.target.isTTY;
  }

  override _write(chunk: unknown, encoding: BufferEncoding, done: (err?: Error | null) => void): void {
    if (!this.muted) this.target.write(chunk as string, encoding);
    done();
  }
}

/** Parse a yes/no answer; undefined when it's neither. */
export function parseYesNo(answer: string, defaultYes: boolean): boolean | undefined {
  const a = answer.trim().toLowerCase();
  if (a === "") return defaultYes;
  if (a === "y" || a === "yes") return true;
  if (a === "n" || a === "no") return false;
  return undefined;
}

/**
 * A Prompter on readline. Each question gets its own readline interface, closed
 * after the answer, so stdin isn't held in raw mode between prompts (Ctrl+C
 * while waiting for the browser then interrupts the process as usual).
 */
export function readlinePrompter(
  input: NodeJS.ReadableStream = process.stdin,
  output: NodeJS.WritableStream = process.stdout,
): Prompter {
  const terminal = Boolean((output as { isTTY?: boolean }).isTTY);

  const question = (prompt: string, secret: boolean): Promise<string> =>
    new Promise((resolve, reject) => {
      const out = new MutableOutput(output);
      const rl = readline.createInterface({ input, output: out, terminal });
      let answered = false;
      rl.on("SIGINT", () => rl.close());
      rl.on("close", () => {
        if (answered) return;
        out.muted = false;
        output.write("\n");
        reject(new PromptAborted());
      });
      rl.question(prompt, (answer) => {
        answered = true;
        if (secret) {
          // readline's newline after the answer was muted
          out.muted = false;
          output.write("\n");
        }
        rl.close();
        resolve(answer);
      });
      // The prompt is written synchronously by question(); mute only what follows.
      if (secret) out.muted = true;
    });

  return {
    async ask(q, defaultValue) {
      const answer = await question(q, false);
      return answer.trim() === "" ? (defaultValue ?? "") : answer;
    },
    askSecret: (q) => question(q, true),
    async confirm(q, defaultYes) {
      for (;;) {
        const yes = parseYesNo(await question(`${q} ${defaultYes ? "[Y/n]" : "[y/N]"} `, false), defaultYes);
        if (yes !== undefined) return yes;
        output.write('Please answer "y" or "n".\n');
      }
    },
  };
}
