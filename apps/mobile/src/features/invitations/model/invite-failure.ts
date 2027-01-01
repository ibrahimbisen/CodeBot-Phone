import { currentText } from "@/shared/lib/text";
import { errorHasCode } from "./invitations-store";

/** The reason that an invitation was refused, in the words of the computer app. */
export function inviteFailureText(error: unknown, name: string, place: "server" | "chat"): string {
  const { t, errorMessage } = currentText();
  if (errorHasCode(error, "invite_limit_reached") || errorHasCode(error, "rate_limited"))
    return t("chat-invitations.add.limit");
  if (errorHasCode(error, "invite_declined")) return t("chat-invitations.add.declined", { name });
  if (errorHasCode(error, "already_joined"))
    return t(place === "server" ? "chat-invitations.server.alreadyIn" : "chat-invitations.add.alreadyIn");
  return errorMessage(error, t(place === "server" ? "chat-invitations.server.failed" : "chat-invitations.add.failed"));
}
