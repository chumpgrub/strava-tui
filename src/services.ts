import type { DatabaseSync } from "node:sqlite";
import open from "open";
import { StravaClient } from "./api/client.js";
import { type Clock, RateLimiter } from "./api/rateLimit.js";
import type { FetchFn } from "./auth/constants.js";
import { requireCredentials } from "./auth/credentials.js";
import type { OpenBrowser } from "./auth/flow.js";
import { TokenManager } from "./auth/refresh.js";
import { TokenStore } from "./auth/tokenStore.js";
import { type Config, loadConfig } from "./config.js";
import { openDatabase } from "./db/open.js";
import { Repo } from "./db/repo.js";
import { type Env, ensureDirs, type Paths, resolvePaths } from "./paths.js";

export interface ServiceDeps {
  env?: Env;
  home?: string;
  fetch?: FetchFn;
  clock?: Clock;
  openBrowser?: OpenBrowser;
  /** Retry backoff sleep (tests pass a no-op). */
  sleep?: (ms: number) => Promise<void>;
}

export interface Services {
  paths: Paths;
  config: Config;
  db: DatabaseSync;
  repo: Repo;
  tokenStore: TokenStore;
  tokens: TokenManager;
  limiter: RateLimiter;
  client: StravaClient;
  fetch: FetchFn;
  clock: Clock;
  openBrowser: OpenBrowser;
  close(): void;
}

/** The single composition point for everything the CLI and the TUI use. */
export function createServices(deps: ServiceDeps = {}): Services {
  const env = deps.env ?? process.env;
  const clock = deps.clock ?? (() => new Date());
  const fetchFn = deps.fetch ?? fetch;

  const paths = resolvePaths({ env, home: deps.home });
  ensureDirs(paths);
  const config = loadConfig({ file: paths.configFile, env });
  const db = openDatabase(paths.dbFile);
  const repo = new Repo(db, clock);

  const tokenStore = new TokenStore(paths.tokensFile);
  const tokens = new TokenManager({
    store: tokenStore,
    credentials: () => requireCredentials(config),
    fetch: fetchFn,
    clock,
  });
  const limiter = new RateLimiter(clock, {
    load: () => repo.loadApiUsage(),
    save: (json) => repo.saveApiUsage(json),
  });
  const client = new StravaClient({ tokens, limiter, fetch: fetchFn, sleep: deps.sleep });

  return {
    paths,
    config,
    db,
    repo,
    tokenStore,
    tokens,
    limiter,
    client,
    fetch: fetchFn,
    clock,
    openBrowser: deps.openBrowser ?? ((url) => open(url)),
    close: () => db.close(),
  };
}
