/** Sample intervals longer than this are pauses: not counted, not filled. */
export const PAUSE_GAP_S = 30;

/**
 * How long each sample lasts: the time until the next sample, or 0 when that
 * gap is a pause. The last sample counts for one second.
 */
export function sampleDurations(time: readonly number[]): number[] {
  return time.map((t, i) => {
    const next = time[i + 1];
    if (next === undefined) return 1;
    const dt = next - t;
    return dt > 0 && dt <= PAUSE_GAP_S ? dt : 0;
  });
}
