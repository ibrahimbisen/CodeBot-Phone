import {
  type AttachmentSupport,
  attachmentFileExtension,
  attachmentMimeTypeForName,
  isSupportedAttachmentName,
  isSupportedAttachmentNameFor,
} from "@codebot/contracts/attachment-files";
import { INPUT_LIMITS } from "@codebot/contracts/input-limits";
import { TEAM_PROTOCOL_V2_MAX_FILE_BYTES } from "@codebot/contracts/team-protocol/v2";
import { bytesToBase64 } from "@codebot/team-client/base64";
import { MOBILE_ATTACHMENT_BYTES, type RemoteFileUpload } from "@codebot/team-client/remote-peer";
import { CodedError } from "expo";
import * as Crypto from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { showFailureAlert } from "@/features/analytics/failure-reports";
import { haptics } from "@/shared/lib/haptics";
import { readFileBase64 } from "@/shared/lib/read-file-base64";
import { useText } from "@/shared/lib/text";
import { AttachmentList } from "../model/attachment-list";
import { deleteCopy, keepLargeFile, keepSharedImage } from "../model/composer-file-copies";
import { type ImageDimensions, imageDimensions } from "../model/image-dimensions";
import { fileLimitText } from "../model/large-files";
import { smallerPhoto } from "../model/smaller-photo";

export interface ChatAttachmentAnchor {
  left: number;
  bottom: number;
  size: number;
  barStart: number;
  barTop: number;
}

export interface ChatAttachment extends RemoteFileUpload {
  id: string;
  size: number;
  uri?: string;
  dimensions?: ImageDimensions;
}

export const LARGE_TEXT_LENGTH = 4_000;

/** Unique, also after the app started again: the ID of a repeated send depends on the files. */
export function attachmentItemId(): string {
  return `mobile-draft-attachment-${Crypto.randomUUID()}`;
}

export function useChatAttachments(
  source: ChatAttachment[] | AttachmentList = [],
  persist?: (items: ChatAttachment[]) => Promise<void>,
  support?: () => AttachmentSupport,
) {
  const text = useText();
  const { t, errorMessage } = text;
  const tooLarge = (name: string, bytes: number) =>
    new Error(t("mobile.chat.attachment.tooLarge", { name, limit: fileLimitText(text, bytes) }));
  const limitMessage = () => t("mobile.chat.attachment.limit", { limit: INPUT_LIMITS.attachments });
  const [menuAnchor, setMenuAnchor] = useState<ChatAttachmentAnchor | null>(null);
  const [ownList] = useState(() => new AttachmentList(source instanceof AttachmentList ? [] : source));
  const list = source instanceof AttachmentList ? source : ownList;
  const items = useSyncExternalStore(list.subscribe, list.get);
  const loading = useSyncExternalStore(list.subscribe, list.isLoading);
  const preparingCount = useRef(0);
  const [working, setPreparing] = useState(false);
  const preparing = working || loading;
  function beginPreparing() {
    preparingCount.current += 1;
    if (preparingCount.current === 1) setPreparing(true);
  }
  function endPreparing() {
    preparingCount.current = Math.max(0, preparingCount.current - 1);
    if (preparingCount.current === 0) setPreparing(false);
  }
  async function persistItems(next: ChatAttachment[]) {
    if (persist) {
      beginPreparing();
      try {
        await persist(next);
      } finally {
        endPreparing();
      }
    }
    list.set(next);
  }
  function assertSupported(name: string) {
    if (!support) {
      if (!isSupportedAttachmentName(name)) throw new Error(t("mobile.chat.attachment.unsupported", { name }));
    } else if (!isSupportedAttachmentNameFor(name, support())) {
      const type = attachmentFileExtension(name)?.toUpperCase();
      throw new Error(
        type
          ? t("mobile.chat.attachment.hostRejectsType", { name, type })
          : t("mobile.chat.attachment.hostRejects", { name }),
      );
    }
  }
  function prepare(input: RemoteFileUpload & { uri?: string }): ChatAttachment {
    assertSupported(input.name);
    if (!input.name.trim() || input.name.length > INPUT_LIMITS.attachmentName)
      throw new Error(t("mobile.chat.attachment.nameTooLong"));
    if (input.file) {
      if (input.file.size > TEAM_PROTOCOL_V2_MAX_FILE_BYTES)
        throw tooLarge(input.name, TEAM_PROTOCOL_V2_MAX_FILE_BYTES);
      return { ...input, size: input.file.size, id: attachmentItemId() };
    }
    if (input.base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(input.base64))
      throw new Error(t("mobile.chat.attachment.damaged"));
    const size =
      Math.floor((input.base64.length * 3) / 4) -
      (input.base64.endsWith("==") ? 2 : input.base64.endsWith("=") ? 1 : 0);
    if (size > MOBILE_ATTACHMENT_BYTES) throw tooLarge(input.name, MOBILE_ATTACHMENT_BYTES);
    const dimensions = input.mimeType.startsWith("image/") ? imageDimensions(input.base64) : null;
    return {
      ...input,
      size,
      id: attachmentItemId(),
      ...(dimensions ? { dimensions } : {}),
    };
  }
  function add(input: RemoteFileUpload & { uri?: string }) {
    if (list.get().length >= INPUT_LIMITS.attachments) throw new Error(limitMessage());
    const item = prepare(input);
    const saved = persistItems([...list.get(), item]);
    return saved;
  }
  async function readFile(uri: string, name: string): Promise<RemoteFileUpload & { uri: string }> {
    const file = new File(uri);
    const safeName = name.replace(/[/\\]/gu, "_");
    const unavailable = () => new Error(t("mobile.chat.attachment.unavailable"));
    const size = file.size;
    if (size === null) throw unavailable();
    if (size > TEAM_PROTOCOL_V2_MAX_FILE_BYTES) throw tooLarge(safeName, TEAM_PROTOCOL_V2_MAX_FILE_BYTES);
    assertSupported(safeName);
    const mimeType = attachmentMimeTypeForName(safeName);
    if (size > MOBILE_ATTACHMENT_BYTES) return { name: safeName, mimeType, base64: "", uri, file: { ref: uri, size } };
    const base64 = await readFileBase64(file).catch(() => {
      throw unavailable();
    });
    return { name: safeName, mimeType, base64, uri };
  }
  async function addFile(uri: string, name: string) {
    if (list.get().length >= INPUT_LIMITS.attachments) throw new Error(limitMessage());
    await add(await readFile(uri, name));
  }
  async function addPhotoFile(uri: string, name: string) {
    if (list.get().length >= INPUT_LIMITS.attachments) throw new Error(limitMessage());
    const photo = await smallerPhoto(uri, name);
    await addFile(photo.uri, photo.name);
  }
  function photoName(asset: ImagePicker.ImagePickerAsset) {
    const extension = asset.uri.split(".").at(-1)?.toLowerCase();
    const video = asset.type === "video";
    return asset.fileName && isSupportedAttachmentName(asset.fileName)
      ? asset.fileName
      : `${video ? "video" : "photo"}.${extension ?? (video ? "mov" : "jpg")}`;
  }
  async function pickFromLibrary(options: ImagePicker.ImagePickerOptions) {
    try {
      return await ImagePicker.launchImageLibraryAsync(options);
    } catch (error) {
      if (error instanceof CodedError && error.code === "ERR_FAILED_TO_READ_IMAGE")
        throw new Error(t("mobile.chat.attachment.photoNotLoaded"));
      throw error;
    }
  }
  function libraryMediaTypes(): ImagePicker.MediaType[] {
    const accepted = support?.();
    return !accepted || accepted.media || accepted.mp4 || accepted.anyFile ? ["images", "videos"] : ["images"];
  }
  async function replaceItem(id: string) {
    const current = list.get().find((item) => item.id === id);
    if (!current) return;
    let picked: { uri: string; name: string } | null = null;
    if (current.mimeType.startsWith("image/") && current.mimeType !== "image/svg+xml") {
      const result = await pickFromLibrary({
        mediaTypes: ["images"],
        quality: 1,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      const asset = result.canceled ? undefined : result.assets[0];
      if (asset) picked = await smallerPhoto(asset.uri, photoName(asset));
    } else {
      const result = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
      const asset = result.canceled ? undefined : result.assets[0];
      if (asset) picked = { uri: asset.uri, name: asset.name };
    }
    if (!picked) {
      return;
    }
    const item = prepare(await readFile(picked.uri, picked.name));
    const next = list.get().map((candidate) => (candidate.id === id ? item : candidate));
    if (!next.includes(item)) return;
    await persistItems(next);
  }
  async function chooseFiles() {
    const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (!result.canceled) for (const asset of result.assets) await addFile(asset.uri, asset.name);
  }
  async function requestCamera(): Promise<boolean> {
    try {
      if (list.get().length >= INPUT_LIMITS.attachments) throw new Error(limitMessage());
      if (!(await ImagePicker.requestCameraPermissionsAsync()).granted)
        throw new Error(t("mobile.chat.attachment.cameraPermission"));
    } catch (error) {
      reportFailures([error]);
      return false;
    }
    return true;
  }
  async function takePhoto() {
    if (!(await requestCamera())) return;
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 1,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    if (!result.canceled) for (const asset of result.assets) await addPhotoFile(asset.uri, photoName(asset));
  }
  async function choosePhotos() {
    if (list.get().length >= INPUT_LIMITS.attachments) throw new Error(limitMessage());
    const result = await pickFromLibrary({
      mediaTypes: libraryMediaTypes(),
      allowsMultipleSelection: true,
      quality: 1,
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      selectionLimit: INPUT_LIMITS.attachments - list.get().length,
    });
    if (!result.canceled)
      for (const asset of result.assets)
        await (asset.type === "video" ? addFile : addPhotoFile)(asset.uri, photoName(asset));
  }
  function pasteText(text: string, onText: (text: string) => void) {
    if (text.length > LARGE_TEXT_LENGTH)
      return add({
        name: "pasted-text.txt",
        mimeType: "text/plain",
        base64: bytesToBase64(new TextEncoder().encode(text)),
      });
    onText(text);
  }
  function reportFailures(failures: unknown[]) {
    void haptics.notification("error");
    showFailureAlert(
      failures[0],
      "turn",
      t("mobile.chat.attachment.addFailed"),
      [...new Set(failures.map((error) => errorMessage(error, t("mobile.chat.tryAgain"))))].join("\n"),
    );
  }
  async function addShared(
    text: string,
    files: readonly { uri: string; name: string }[],
    onText: (text: string) => void,
  ): Promise<{ items: readonly ChatAttachment[]; refused: boolean }> {
    const large = text.length > LARGE_TEXT_LENGTH;
    if (text && !large) onText(text);
    if (!large && files.length === 0) return { items: list.get(), refused: false };
    const failures: unknown[] = [];
    beginPreparing();
    try {
      if (large) {
        try {
          await add({
            name: "shared-text.txt",
            mimeType: "text/plain",
            base64: bytesToBase64(new TextEncoder().encode(text)),
          });
        } catch (error) {
          failures.push(error);
        }
      }
      for (const file of files) {
        try {
          if (list.get().length >= INPUT_LIMITS.attachments) throw new Error(limitMessage());
          const photo = await smallerPhoto(file.uri, file.name);
          const read = await readFile(photo.uri, photo.name)
            .then(async ({ uri, ...rest }) => {
              if (!rest.file) return rest;
              const copy = await keepLargeFile(uri, rest.name);
              return { ...rest, uri: copy, file: { ref: copy, size: rest.file.size } };
            })
            .finally(() => {
              if (photo.uri !== file.uri) deleteCopy(photo.uri);
            });
          if (read.file) await add(read);
          else {
            const { name, mimeType, base64 } = read;
            const uri = await keepSharedImage({ name, mimeType, base64 });
            await add({ name, mimeType, base64, ...(uri ? { uri } : {}) });
          }
        } catch (error) {
          failures.push(error);
        }
      }
    } finally {
      endPreparing();
    }
    if (failures.length > 0) reportFailures(failures);
    return { items: list.get(), refused: failures.length > 0 };
  }
  const busyRef = useRef(false);
  function report(operation: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    beginPreparing();
    return operation()
      .catch((error) => reportFailures([error]))
      .finally(() => {
        busyRef.current = false;
        endPreparing();
      });
  }
  const actions = {
    openMenu: (anchor: ChatAttachmentAnchor) => setMenuAnchor(anchor),
    closeMenu: () => setMenuAnchor(null),
    addPhoto: (uri: string) => report(() => addPhotoFile(uri, "photo.jpg")),
    choosePhotos: () => report(choosePhotos),
    requestCamera,
    takePhoto: () => report(takePhoto),
    chooseFiles: () => report(chooseFiles),
    replace: (id: string) => report(() => replaceItem(id)),
    pasteText,
    addShared,
    remove: (id: string) => {
      void report(() => persistItems(list.get().filter((item) => item.id !== id)));
    },
    clear: () => list.set([]),
  };
  const latestActions = useRef(actions);
  latestActions.current = actions;
  const [stableActions] = useState(() => ({
    openMenu: (anchor: ChatAttachmentAnchor) => latestActions.current.openMenu(anchor),
    closeMenu: () => latestActions.current.closeMenu(),
    addPhoto: (uri: string) => latestActions.current.addPhoto(uri),
    choosePhotos: () => latestActions.current.choosePhotos(),
    requestCamera: () => latestActions.current.requestCamera(),
    takePhoto: () => latestActions.current.takePhoto(),
    chooseFiles: () => latestActions.current.chooseFiles(),
    replace: (id: string) => latestActions.current.replace(id),
    pasteText: (text: string, onText: (text: string) => void) => latestActions.current.pasteText(text, onText),
    addShared: (text: string, files: readonly { uri: string; name: string }[], onText: (text: string) => void) =>
      latestActions.current.addShared(text, files, onText),
    remove: (id: string) => latestActions.current.remove(id),
    clear: () => latestActions.current.clear(),
  }));
  return useMemo(
    () => ({ items, preparing, menuAnchor, menuOpen: menuAnchor !== null, ...stableActions }),
    [items, preparing, menuAnchor, stableActions],
  );
}

export type ChatAttachments = ReturnType<typeof useChatAttachments>;
