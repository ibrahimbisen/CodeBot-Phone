import { useEffect } from "react";
import { AppState } from "react-native";
import { onInvitationNotification } from "@/features/push-notifications/invitation-notifications";
import type { InvitationsStore } from "../model/invitations-store";

const READ_AGAIN_MS = 60_000;

export function InvitationInbox({
  store,
  revision,
  active,
}: {
  store: InvitationsStore;
  revision: number;
  active: boolean;
}) {
  useEffect(() => () => store.reset(), [store]);
  useEffect(() => {
    if (!active) return;
    const read = () => void store.refresh();
    read();
    const timer = setInterval(read, READ_AGAIN_MS);
    const stopNotifications = onInvitationNotification(read);
    const state = AppState.addEventListener("change", (next) => next === "active" && read());
    return () => {
      clearInterval(timer);
      stopNotifications();
      state.remove();
    };
  }, [store, active]);
  useEffect(() => {
    if (active && revision > 1) void store.refresh();
  }, [store, active, revision]);
  return null;
}
