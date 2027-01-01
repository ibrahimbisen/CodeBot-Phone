import { type Href, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { forgetIncomingLink, readIncomingLink } from "@/features/links/model/incoming-links";
import { keptInvitation } from "@/features/links/model/kept-invitation-storage";
import type { LocalServerPathname } from "@/features/servers/components/local-server-options";
import { AddServerScreen } from "./add-server-screen";

interface SheetPlacement {
  scanHref?: Href;
  underHeader?: boolean;
  localServerPathname?: LocalServerPathname;
}

export function AddServerLinkScreen(placement: SheetPlacement = {}) {
  const { request } = useLocalSearchParams<{ request?: string }>();
  return <Invitation key={request ?? "manual"} request={request} {...placement} />;
}

function Invitation({ request, ...placement }: { request?: string } & SheetPlacement) {
  const [link] = useState(() => readIncomingLink(request));
  useEffect(() => {
    forgetIncomingLink(request);
  }, [request]);
  const kept = link.kind === "invite" ? link.url : null;
  const forgetKept = useCallback(() => {
    if (kept !== null) void keptInvitation.forget(kept);
  }, [kept]);
  useEffect(() => forgetKept, [forgetKept]);
  return (
    <AddServerScreen
      initialInvite={link.kind === "invite" ? link.url : ""}
      onInviteSettled={forgetKept}
      onJoined={() => router.dismissTo("/connected")}
      {...placement}
    />
  );
}
