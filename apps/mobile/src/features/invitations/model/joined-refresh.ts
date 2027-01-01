const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 20_000] as const;

/**
 * Reads the list of servers after an accepted invitation. The person is a member already, so a read that fails must
 * not lose the new server or chat: it waits for the first read and repeats a failed one in the background.
 */
export async function refreshAfterJoin(env: {
  refresh: () => Promise<void>;
  listed: () => boolean;
  wait?: (ms: number) => Promise<void>;
}): Promise<void> {
  const wait = env.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const read = () =>
    env.refresh().then(
      () => true,
      () => false,
    );
  if (await read()) return;
  void (async () => {
    for (const delay of RETRY_DELAYS_MS) {
      await wait(delay);
      if (env.listed() || (await read())) return;
    }
  })();
}
