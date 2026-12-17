/**
 * The first Mac app release that sends the summary Live Activity (modes "Everything working" and "One server") while
 * the phone app is away. An older host ignores the request and sends the state of one agent, so the phone does not
 * register the summary with it.
 */
interface HostBuild {
  major: number;
  minor: number;
  build: number;
}

export const SUMMARY_MIN_HOST: HostBuild = { major: 0, minor: 80, build: 322 };

export function hostSendsSummary(appVersion: string | undefined, minimum: HostBuild = SUMMARY_MIN_HOST): boolean {
  const match = /^(\d+)\.(\d+)\.(\d+)/u.exec(appVersion ?? "");
  if (!match) return false;
  const [major = 0, minor = 0, build = 0] = match.slice(1).map(Number);
  if (major !== minimum.major) return major > minimum.major;
  if (minor !== minimum.minor) return minor > minimum.minor;
  return build >= minimum.build;
}
