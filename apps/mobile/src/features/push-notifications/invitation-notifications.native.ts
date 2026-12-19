import * as Notifications from "expo-notifications";
import { isInvitationData } from "./invitation-data";

export function onInvitationNotification(listener: () => void): () => void {
  const subscription = Notifications.addNotificationReceivedListener((notification) => {
    if (isInvitationData(notification.request.content.data)) listener();
  });
  return () => subscription.remove();
}
