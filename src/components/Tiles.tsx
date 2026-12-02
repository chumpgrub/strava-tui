import { Box, Text } from "ink";
import type { Tile } from "../feed/lens.js";
import { FRAME, Frame } from "./Frame.js";

/** Marks Strava's own figures (indoor power and energy); the title explains it. */
export const STRAVA_MARK = "*";

/**
 * Each tile's width within `inner` columns: what its value and label need plus
 * a leading space, with the spare columns shared out; equal widths when the
 * tiles don't all fit.
 */
export function tileWidths(tiles: readonly Tile[], inner: number): number[] {
  const need = tiles.map((t) => 1 + Math.max(t.value.length + (t.strava ? STRAVA_MARK.length : 0), t.label.length));
  const spare = inner - need.reduce((a, b) => a + b, 0);
  if (spare < 0) return tiles.map(() => Math.floor(inner / tiles.length));
  const share = Math.floor(spare / tiles.length);
  return need.map((n) => n + share);
}

/**
 * The lens's headline totals: four tiles, each a value above a muted label, in
 * a frame titled with the lens's name. Strava's figures carry a `*`, and the
 * title then ends in `· *Strava`.
 */
export function Tiles(props: { tiles: readonly Tile[]; title: string; width: number; bare?: boolean }) {
  const inner = Math.max(4, props.width - (props.bare ? 0 : FRAME));
  const widths = tileWidths(props.tiles, inner);
  const strava = props.tiles.some((t) => t.strava);
  return (
    <Frame title={strava ? `${props.title} · ${STRAVA_MARK}Strava` : props.title} width={props.width} bare={props.bare}>
      <Box>
        {props.tiles.map((t, i) => (
          <Box key={t.label} flexDirection="column" width={widths[i]} flexShrink={0} paddingLeft={1}>
            <Text bold={!t.muted} dimColor={t.muted} wrap="truncate-end">
              {t.value}
              {t.strava ? <Text dimColor>{STRAVA_MARK}</Text> : null}
            </Text>
            <Text dimColor wrap="truncate-end">
              {t.label}
            </Text>
          </Box>
        ))}
      </Box>
    </Frame>
  );
}
