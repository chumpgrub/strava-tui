/** FTP to use for IF, TSS and power zones: config override, then Strava's, else unknown. */
export function effectiveFtp(configFtp: number | undefined, stravaFtp: number | null | undefined): number | null {
  if (configFtp !== undefined) return configFtp;
  if (typeof stravaFtp === "number" && stravaFtp > 0) return stravaFtp;
  return null;
}
