import type { DevServer } from "@codebot/contracts/ipc";
import { View } from "react-native";

const COLOR = {
  running: "bg-success",
  starting: "bg-warning",
  failed: "bg-danger",
  exited: "bg-muted",
  stopped: "bg-muted",
} as const satisfies Record<DevServer["status"], string>;

/** The text next to it says the same, so a screen reader does not need the dot. */
export function DevServerDot({ status }: { status: DevServer["status"] }) {
  return <View accessible={false} className={`size-2.5 rounded-full ${COLOR[status]}`} />;
}
