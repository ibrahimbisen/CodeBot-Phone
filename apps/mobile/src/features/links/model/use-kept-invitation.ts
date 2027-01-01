import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { untilForeground } from "@/shared/lib/until-foreground";
import { pendingSignInLinkId, rememberIncomingLink } from "./incoming-links";
import { keptInvitation } from "./kept-invitation-storage";

/** Opens the invitation again that the last launch could not finish, one time for each launch. */
export function useKeptInvitation(ready: boolean, signedIn: boolean): void {
  const started = useRef(false);
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void untilForeground()
      .then(keptInvitation.restore)
      .then((url) => {
        if (url === null || pendingSignInLinkId() !== undefined) return;
        const params = { request: rememberIncomingLink({ kind: "invite", url }) };
        if (signedInRef.current) router.push({ pathname: "/incoming-link", params });
        else router.replace({ pathname: "/incoming-link", params });
      });
  }, [ready]);
}
