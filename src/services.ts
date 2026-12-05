import type { DatabaseSync } from "node:sqlite";
import os from "node:os";
import open from "open";
import { effectiveLthr, resolveFtp } from "./analysis/ftp.js";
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
import { LoadService, type Thresholds } from "./fitness/loads.js";
import { type Env, ensureDirs, type Paths, resolvePaths } from "./paths.js";
import { type Prompter, readlinePrompter } from "./prompter.js";
import { DetailService } from "./sync/detail.js";
import { SyncEngine } from "./sync/engine.js";
import { SyncScheduler, type Timers } from "./sync/scheduler.js";

export interface ServiceDeps {
  env?: Env;
  home?: string;
  fetch?: FetchFn;
  clock?: Clock;
  openBrowser?: OpenBrowser;
  /** Questions for `setup` and `auth` (tests pass a scripted one). */
  prompter?: Prompter;
  /** Retry backoff sleep (tests pass a no-op). */
  sleep?: (ms: number) => Promise<void>;
  /** Scheduler timers (tests pass fakes). */
  timers?: Timers;
}

export interface Services {
  /** The user's home directory (a temp dir in tests). */
  home: string;
  paths: Paths;
  config: Config;
  db: DatabaseSync;
  repo: Repo;
  tokenStore: TokenStore;
  tokens: TokenManager;
  limiter: RateLimiter;
  client: StravaClient;
  sync: SyncEngine;
  detail: DetailService;
  /** Training loads for the Fitness screen, cached and kept current. */
  loads: LoadService;
  scheduler: SyncScheduler;
  fetch: FetchFn;
  clock: Clock;
  openBrowser: OpenBrowser;
  prompter: Prompter;
  close(): void;
}

/** The single composition point for everything the CLI and the TUI use. */
export function createServices(deps: ServiceDeps = {}): Services {
  const env = deps.env ?? process.env;
  const clock = deps.clock ?? (() => new Date());
  const fetchFn = deps.fetch ?? fetch;

  const home = deps.home ?? os.homedir();
  const paths = resolvePaths({ env, home });
  ensureDirs(paths);
  const config = loadConfig({ file: paths.configFile, env, home });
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
  const sync = new SyncEngine({ repo, client, clock });
  const detail = new DetailService({ repo, client, clock, timers: deps.timers, onRideRemoved: () => sync.notifyRidesChanged() });
  const thresholds = (): Thresholds => {
    const athleteId = tokenStore.read()?.athleteId;
    const athlete = (athleteId === undefined ? undefined : repo.getAthlete(athleteId)) ?? repo.getAthlete();
    return {
      ftp: resolveFtp(config.ftp, athlete?.ftp),
      lthr: effectiveLthr(config.lthr, repo.getZones()?.zones, config.maxHr),
    };
  };
  const loads = new LoadService({ repo, thresholds });
  // The scheduler only drives the TUI; `strava-tui sync` runs the engine directly, without prefetch or the stream and detail backfill.
  const scheduler = new SyncScheduler({
    engine: sync,
    intervalMinutes: config.sync.intervalMinutes,
    clock,
    timers: deps.timers,
    onSyncSuccess: () => void detail.prefetch().then(() => detail.backfill()),
  });

  return {
    home,
    paths,
    config,
    db,
    repo,
    tokenStore,
    tokens,
    limiter,
    client,
    sync,
    detail,
    loads,
    scheduler,
    fetch: fetchFn,
    clock,
    openBrowser: deps.openBrowser ?? ((url) => open(url)),
    prompter: deps.prompter ?? readlinePrompter(),
    close: () => {
      scheduler.stop();
      detail.stop();
      loads.stop();
      db.close();
    },
  };
}
