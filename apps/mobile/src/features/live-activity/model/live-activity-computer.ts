import {
  LIVE_ACTIVITY_PUSH_CODECS,
  LIVE_ACTIVITY_PUSH_ROUTES,
  type LiveActivityComputer,
  type LiveActivityComputerResponse,
} from "@codebot/contracts/team-protocol/live-activity-push-v1";

/** Reads the answer of `/v1/live-activity/computer` with the same codec as the host. It throws for a wrong answer. */
export function decodeLiveActivityComputer(value: unknown): LiveActivityComputer | null {
  const codec = LIVE_ACTIVITY_PUSH_CODECS.get(LIVE_ACTIVITY_PUSH_ROUTES.computer);
  if (!codec) throw new Error("The computer route is not known.");
  return (codec.response(200, value) as unknown as LiveActivityComputerResponse).computer;
}
