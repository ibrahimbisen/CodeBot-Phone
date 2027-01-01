import * as LockedKeychain from "@/shared/lib/locked-keychain";
import { createKeptInvitation } from "./kept-invitation";

export const keptInvitation = createKeptInvitation(LockedKeychain);
