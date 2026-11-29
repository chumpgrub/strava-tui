import http from "node:http";
import type { AddressInfo } from "node:net";
import { AuthError } from "../errors.js";
import { REQUIRED_SCOPES } from "./constants.js";

export interface CallbackResult {
  code: string;
  scopes: string[];
  /** Finish the browser's request with a page (held open until called). */
  respond(page: { ok: boolean; title: string; message: string }): void;
}

export interface CallbackServer {
  /** The port actually bound (useful when 0 was requested). */
  port: number;
  /** Resolves on a valid callback; rejects on denial, missing scopes or timeout. */
  result: Promise<CallbackResult>;
  close(): Promise<void>;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderPage(page: { ok: boolean; title: string; message: string }): string {
  const color = page.ok ? "#fc4c02" : "#c0392b";
  return `<!doctype html><html><head><meta charset="utf-8"><title>strava-tui</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;color:#222}
h1{color:${color};font-size:1.4rem}</style></head>
<body><h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.message)}</p></body></html>`;
}

function listen(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (err: Error) => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

function closeServer(server: http.Server): Promise<void> {
  return new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

/**
 * Start the loopback callback server. Binds 127.0.0.1 (required) and ::1 (best
 * effort) on the same port, since browsers may resolve "localhost" to either.
 */
export async function startCallbackServer(opts: {
  port: number;
  state: string;
  timeoutMs: number;
}): Promise<CallbackServer> {
  let settle!: { resolve: (r: CallbackResult) => void; reject: (e: Error) => void };
  let done = false;
  const result = new Promise<CallbackResult>((resolve, reject) => (settle = { resolve, reject }));

  const handler: http.RequestListener = (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const send = (status: number, page: { ok: boolean; title: string; message: string }) => {
      res.writeHead(status, { "content-type": "text/html; charset=utf-8", connection: "close" });
      res.end(renderPage(page));
    };

    if (url.pathname !== "/callback") return send(404, { ok: false, title: "Not found", message: "" });
    if (done) {
      return send(410, { ok: false, title: "Already handled", message: "You can close this tab." });
    }

    const q = url.searchParams;
    if (q.get("state") !== opts.state) {
      // Not our request (stale tab or forgery): ignore and keep waiting.
      return send(400, {
        ok: false,
        title: "Sign-in link mismatch",
        message: "This response doesn't match the current sign-in attempt. Use the link printed in your terminal.",
      });
    }

    const error = q.get("error");
    if (error) {
      done = true;
      const denied = error === "access_denied";
      send(200, {
        ok: false,
        title: denied ? "Access denied" : "Sign-in failed",
        message: denied ? "strava-tui was not given access. You can close this tab." : `Strava returned: ${error}`,
      });
      return settle.reject(
        new AuthError(denied ? "Access was denied in Strava. No changes were made." : `Strava sign-in failed: ${error}`),
      );
    }

    const code = q.get("code");
    if (!code) {
      return send(400, { ok: false, title: "Missing code", message: "Strava did not include an authorization code." });
    }

    const scopes = (q.get("scope") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const missing = REQUIRED_SCOPES.filter((s) => !scopes.includes(s));
    if (missing.length) {
      done = true;
      send(200, {
        ok: false,
        title: "Missing permissions",
        message: `strava-tui needs these permissions: ${missing.join(", ")}. Run \`strava-tui auth\` again and leave every box ticked.`,
      });
      return settle.reject(
        new AuthError(
          `Strava did not grant the required permission(s): ${missing.join(", ")}. ` +
            "Run `strava-tui auth` again and leave every permission ticked. No tokens were stored.",
        ),
      );
    }

    done = true;
    let responded = false;
    settle.resolve({
      code,
      scopes,
      respond(page) {
        if (responded) return;
        responded = true;
        send(200, page);
      },
    });
  };

  const v4 = http.createServer(handler);
  const v6 = http.createServer(handler);

  try {
    await listen(v4, opts.port, "127.0.0.1");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "EADDRINUSE") {
      throw new AuthError(
        `Port ${opts.port} is already in use, so the sign-in callback server can't start. ` +
          "Free the port or set a different `strava.redirect_port` in config.toml " +
          "(Strava allows any port on localhost).",
        { cause: err },
      );
    }
    throw new AuthError(`Could not start the sign-in callback server: ${(err as Error).message}`, { cause: err });
  }
  const port = (v4.address() as AddressInfo).port;
  await listen(v6, port, "::1").catch(() => undefined); // IPv6 is optional

  const timer = setTimeout(() => {
    if (done) return;
    done = true;
    settle.reject(new AuthError(`Timed out after ${Math.round(opts.timeoutMs / 1000)}s waiting for Strava sign-in.`));
  }, opts.timeoutMs);
  timer.unref();

  return {
    port,
    result,
    async close() {
      clearTimeout(timer);
      await Promise.all([closeServer(v4), closeServer(v6)]);
    },
  };
}
