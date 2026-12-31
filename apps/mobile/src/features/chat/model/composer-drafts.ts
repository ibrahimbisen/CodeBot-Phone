import * as Crypto from "expo-crypto";
import { type SetStateAction, useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { create } from "zustand";
import { createDraftFiles } from "./composer-draft-files";
import {
  ComposerDraftStore,
  type DraftAttachmentList,
  type DraftChat,
  type DraftSendHandle,
} from "./composer-draft-store";

const useAccountDrafts = create<{ account: string | null; store: ComposerDraftStore }>(() => ({
  account: null,
  store: new ComposerDraftStore(null, Crypto.randomUUID),
}));

function currentDrafts(): ComposerDraftStore {
  return useAccountDrafts.getState().store;
}

AppState.addEventListener("change", (state) => {
  if (state === "active") void currentDrafts().load();
  else void currentDrafts().flush();
});

/** Shows the saved drafts of the account that signed in. The drafts of the account before it leave the memory. */
export function openComposerDrafts(account: string | null): void {
  const current = useAccountDrafts.getState();
  if (current.account === account) return;
  void current.store.close();
  const store = new ComposerDraftStore(account ? createDraftFiles(account) : null, Crypto.randomUUID);
  useAccountDrafts.setState({ account, store });
  void store.load();
}

/** The user signed out: the drafts also leave the phone. */
export function deleteComposerDrafts(): void {
  const { store } = useAccountDrafts.getState();
  useAccountDrafts.setState({ account: null, store: new ComposerDraftStore(null, Crypto.randomUUID) });
  void store.erase();
}

export function useComposerDraft(chat: DraftChat): [string, (value: SetStateAction<string>) => void] {
  const store = useAccountDrafts((state) => state.store);
  const { kind, serverId, id } = chat;
  const draft = useSyncExternalStore(store.subscribe, () => store.text(chat));
  const setDraft = useCallback(
    (value: SetStateAction<string>) => store.setText({ kind, serverId, id }, value),
    [store, kind, serverId, id],
  );
  return [draft, setDraft];
}

/** The files of the draft. They stay when the chat closes. */
export function useDraftAttachments(chat: DraftChat): DraftAttachmentList {
  const store = useAccountDrafts((state) => state.store);
  const { kind, serverId, id } = chat;
  const list = useMemo(() => store.attachments({ kind, serverId, id }), [store, kind, serverId, id]);
  useEffect(() => list.open(), [list]);
  return list;
}

/** True while files of the draft are on their way to the host, also when the screen that sent them closed. */
export function useDraftSendsFiles(chat: DraftChat): boolean {
  const store = useAccountDrafts((state) => state.store);
  return useSyncExternalStore(store.subscribe, () => store.sendsFiles(chat));
}

export function appendComposerDraft(chat: DraftChat, text: string): void {
  currentDrafts().append(chat, text);
}

export function getComposerDraft(chat: DraftChat): string {
  return currentDrafts().text(chat);
}

export function sendComposerDraft(chat: DraftChat, text: string, fileIds: readonly string[]): DraftSendHandle {
  return currentDrafts().send(chat, text, fileIds);
}

export function moveComposerDraft(from: DraftChat, to: DraftChat): void {
  currentDrafts().move(from, to);
}

/** Keeps the saved draft until the outbox has the message on the phone, so a stop of the app loses neither. */
export function keepDraftsUntil(saved: Promise<unknown>): void {
  currentDrafts().holdSavesUntil(saved);
}

export function deleteServerDrafts(serverIds: ReadonlySet<string>): void {
  currentDrafts().deleteServers(serverIds);
}
