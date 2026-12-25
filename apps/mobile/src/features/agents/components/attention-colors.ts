import { useCSSVariable } from "uniwind";

/** The colors of the working and unread marks, the same as on the desktop (see global.css). */
export function useAttentionColors() {
  const [unread, unreadText, waiting, waitingText, readable, newLabel, primary, cream, surface, newSurface] =
    useCSSVariable([
      "--codebot-attention-unread",
      "--codebot-attention-unread-text",
      "--codebot-attention-waiting",
      "--codebot-attention-waiting-text",
      "--codebot-attention-readable",
      "--codebot-attention-new-label",
      "--codebot-text-primary",
      "--codebot-felt-cream",
      "--codebot-bg-surface",
      "--codebot-unread-surface",
    ]);
  return {
    unread: String(unread),
    unreadText: String(unreadText),
    waiting: String(waiting),
    waitingText: String(waitingText),
    readable: String(readable),
    newLabel: String(newLabel),
    primary: String(primary),
    cream: String(cream),
    surface: String(surface),
    newSurface: String(newSurface),
  };
}
