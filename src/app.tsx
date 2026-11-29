import { Spinner } from "@inkjs/ui";
import { Box, Text, useApp, useInput } from "ink";
import { createContext, useContext, useState } from "react";
import { HelpOverlay } from "./components/HelpOverlay.js";
import { StatusBar } from "./components/StatusBar.js";
import { useAthlete } from "./hooks/useAthlete.js";
import { useRateLimit } from "./hooks/useRateLimit.js";
import type { Services } from "./services.js";

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (!s) throw new Error("ServicesContext missing");
  return s;
}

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

function SignedInShell() {
  const services = useServices();
  const athlete = useAthlete(services);
  const usage = useRateLimit(services.limiter, services.clock);
  const name = athlete.athlete && `${athlete.athlete.firstname} ${athlete.athlete.lastname}`.trim();
  return (
    <Layout header={<Header name={name} loading={athlete.loading} />} footer={<StatusBar usage={usage} offline={athlete.offline} error={athlete.error} />}>
      <Text dimColor>Your rides will appear here.</Text>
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

const HelpContext = createContext(false);

function Layout(props: { header: React.ReactNode; footer: React.ReactNode; children: React.ReactNode }) {
  const help = useContext(HelpContext);
  return (
    <Box flexDirection="column">
      {props.header}
      <Box flexDirection="column" paddingX={1} paddingY={1} minHeight={5}>
        {help ? <HelpOverlay /> : props.children}
      </Box>
      {props.footer}
    </Box>
  );
}

export function App(props: { services: Services }) {
  const { exit } = useApp();
  const [help, setHelp] = useState(false);
  // Decided once at startup: a signed-out shell must not touch the API.
  const [signedIn] = useState(() => props.services.tokens.isSignedIn());

  useInput((input, key) => {
    if (input === "q") exit();
    else if (input === "?") setHelp((h) => !h);
    else if (key.escape) setHelp(false);
  });

  return (
    <ServicesContext.Provider value={props.services}>
      <HelpContext.Provider value={help}>{signedIn ? <SignedInShell /> : <SignedOutShell />}</HelpContext.Provider>
    </ServicesContext.Provider>
  );
}
