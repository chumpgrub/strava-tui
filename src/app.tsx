import { Spinner } from "@inkjs/ui";
import { Box, Text, useApp, useInput } from "ink";
import { createContext, useContext, useEffect, useState } from "react";
import { HelpOverlay, type KeyHelp } from "./components/HelpOverlay.js";
import { StatusBar } from "./components/StatusBar.js";
import { INITIAL_FEED_STATE, type FeedUiState } from "./feed/state.js";
import { FocusContext, useFocusState } from "./focus.js";
import { useAthlete } from "./hooks/useAthlete.js";
import { useFeedRides } from "./hooks/useFeedRides.js";
import { useRateLimit } from "./hooks/useRateLimit.js";
import { useSync } from "./hooks/useSync.js";
import { useTerminalSize } from "./hooks/useTerminalSize.js";
import { FEED_KEYS, Feed } from "./screens/Feed.js";
import { FITNESS_KEYS, Fitness } from "./screens/Fitness/Fitness.js";
import { RIDE_KEYS, RideDetail } from "./screens/RideDetail/RideDetail.js";
import type { Services } from "./services.js";
import { DEFAULT_THEME, type Theme, ThemeContext } from "./theme.js";

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (!s) throw new Error("ServicesContext missing");
  return s;
}

export type Screen = { kind: "feed" } | { kind: "ride"; id: number } | { kind: "fitness" };

function Header(props: { name?: string; loading: boolean }) {
  return (
    <Box paddingX={1}>
      <Text bold color="#fc4c02">
        strava-tui
      </Text>
      <Text> · </Text>
      {props.name ? <Text>{props.name}</Text> : props.loading ? <Spinner label="Loading athlete…" /> : <Text dimColor>—</Text>}
    </Box>
  );
}

interface ShellProps {
  stack: Screen[];
  push: (s: Screen) => void;
  pop: () => void;
  feed: FeedUiState;
  setFeed: (update: (s: FeedUiState) => FeedUiState) => void;
}

function SignedInShell(props: ShellProps) {
  const services = useServices();
  const focus = useFocusState();
  const athlete = useAthlete(services);
  const usage = useRateLimit(services.limiter, services.clock);
  const sync = useSync(services.sync);
  const size = useTerminalSize();
  // Re-read the cache when a sync changes rides, or the athlete (bikes) is refreshed.
  const dataVersion = `${sync.dataVersion}:${athlete.athlete?.id ?? ""}:${athlete.loading}`;
  const { rides, gear } = useFeedRides(services.repo, dataVersion);
  const name = athlete.athlete && `${athlete.athlete.firstname} ${athlete.athlete.lastname}`.trim();
  const now = services.clock();

  useEffect(() => {
    services.scheduler.launch();
  }, [services]);

  const top = props.stack[props.stack.length - 1]!;
  const active = !focus.helpOpen;
  const units = services.config.units;
  const screenKeys: [string, KeyHelp] =
    top.kind === "feed" ? ["Feed", FEED_KEYS] : top.kind === "fitness" ? ["Fitness", FITNESS_KEYS] : ["Ride", RIDE_KEYS];

  return (
    <Layout
      header={<Header name={name} loading={athlete.loading} />}
      footer={<StatusBar usage={usage} offline={athlete.offline} error={athlete.error} sync={sync} now={now} />}
      screenKeys={screenKeys}
    >
      {top.kind === "feed" ? (
        <Feed
          rides={rides}
          gear={gear}
          repo={services.repo}
          units={units}
          now={now}
          size={size}
          sync={sync}
          backfillComplete={services.sync.isBackfillComplete()}
          state={props.feed}
          setState={props.setFeed}
          onOpen={(id) => props.push({ kind: "ride", id })}
          onFitness={() => props.push({ kind: "fitness" })}
          isActive={active}
        />
      ) : top.kind === "fitness" ? (
        <Fitness
          loads={services.loads}
          detail={services.detail}
          streamsProgress={() => services.repo.streamsProgress()}
          units={units}
          now={now}
          size={size}
          version={dataVersion}
          onBack={props.pop}
          isActive={active}
        />
      ) : (
        <RideDetail
          key={top.id}
          id={top.id}
          repo={services.repo}
          detail={services.detail}
          gear={gear}
          config={services.config}
          home={services.home}
          now={now}
          size={size}
          openBrowser={services.openBrowser}
          onBack={props.pop}
          isActive={active}
        />
      )}
    </Layout>
  );
}

function SignedOutShell() {
  const services = useServices();
  const usage = useRateLimit(services.limiter, services.clock);
  return (
    <Layout header={<Header loading={false} />} footer={<StatusBar usage={usage} offline={false} />}>
      <Text>You're not signed in to Strava.</Text>
      <Text>
        Quit (<Text color="cyan">q</Text>) and run <Text color="cyan">strava-tui auth</Text> to sign in.
      </Text>
    </Layout>
  );
}

function Layout(props: {
  header: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
  screenKeys?: [string, KeyHelp];
}) {
  const { helpOpen } = useFocusState();
  return (
    <Box flexDirection="column">
      {props.header}
      <Box flexDirection="column" paddingX={1} paddingY={1} minHeight={5}>
        {helpOpen ? <HelpOverlay screenTitle={props.screenKeys?.[0]} screenKeys={props.screenKeys?.[1]} /> : props.children}
      </Box>
      {props.footer}
    </Box>
  );
}

export function App(props: { services: Services; theme?: Theme }) {
  const { exit } = useApp();
  const [help, setHelp] = useState(false);
  // Decided once at startup: a signed-out shell must not touch the API.
  const [signedIn] = useState(() => props.services.tokens.isSignedIn());
  const [stack, setStack] = useState<Screen[]>([{ kind: "feed" }]);
  const [feed, setFeed] = useState<FeedUiState>(INITIAL_FEED_STATE);

  const top = stack[stack.length - 1]!;
  // While search or the filter form is open, keys belong to the input.
  const inputFocused = signedIn && top.kind === "feed" && (feed.searchOpen || feed.panelOpen);

  useInput(
    (input, key) => {
      if (input === "q") exit();
      else if (input === "?") setHelp((h) => !h);
      else if (key.escape) setHelp(false);
      else if (input === "r" && signedIn) props.services.scheduler.manual();
    },
    { isActive: !inputFocused },
  );

  return (
    <ServicesContext.Provider value={props.services}>
      <ThemeContext.Provider value={props.theme ?? DEFAULT_THEME}>
      <FocusContext.Provider value={{ inputFocused, helpOpen: help }}>
        {signedIn ? (
          <SignedInShell
            stack={stack}
            push={(s) => setStack((st) => [...st, s])}
            pop={() => setStack((st) => (st.length > 1 ? st.slice(0, -1) : st))}
            feed={feed}
            setFeed={setFeed}
          />
        ) : (
          <SignedOutShell />
        )}
      </FocusContext.Provider>
      </ThemeContext.Provider>
    </ServicesContext.Provider>
  );
}
