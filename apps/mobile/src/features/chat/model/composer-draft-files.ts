import { MOBILE_ATTACHMENT_BYTES } from "@codebot/team-client/remote-peer";
import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import type { DraftStorage } from "./composer-draft-store";
import { deleteCopy, keepLargeFile, keepSharedImage } from "./composer-file-copies";

/** The drafts are private text, so they are in the same place as the outbox. */
export function createDraftFiles(scope: string): DraftStorage | null {
  if (!FileSystem.documentDirectory) return null;
  const root = `${FileSystem.documentDirectory}composer-drafts/${encodeURIComponent(scope)}/`;
  const list = `${root}drafts.json`;
  const next = `${root}drafts.next.json`;
  const files = `${root}files/`;

  async function read(path: string): Promise<unknown> {
    if (!(await FileSystem.getInfoAsync(path)).exists) return null;
    const text = await FileSystem.readAsStringAsync(path);
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  return {
    load: async () => (await read(next)) ?? (await read(list)),
    save: async (value) => {
      await FileSystem.makeDirectoryAsync(root, { intermediates: true });
      await FileSystem.writeAsStringAsync(next, JSON.stringify(value));
      await FileSystem.deleteAsync(list, { idempotent: true });
      await FileSystem.moveAsync({ from: next, to: list });
    },
    writeFile: async (file) => {
      await FileSystem.makeDirectoryAsync(files, { intermediates: true });
      const extension =
        file.name
          .split(".")
          .at(-1)
          ?.replace(/[^a-zA-Z0-9]/gu, "") || "bin";
      const fileName = `${Crypto.randomUUID()}.${extension}`;
      try {
        if (file.file) await FileSystem.copyAsync({ from: file.file.ref, to: `${files}${fileName}` });
        else
          await FileSystem.writeAsStringAsync(`${files}${fileName}`, file.base64, {
            encoding: FileSystem.EncodingType.Base64,
          });
      } catch (error) {
        await FileSystem.deleteAsync(`${files}${fileName}`, { idempotent: true }).catch(() => undefined);
        throw error;
      }
      return fileName;
    },
    readFile: async ({ fileName, ...file }) => {
      const path = `${files}${fileName}`;
      if (file.size > MOBILE_ATTACHMENT_BYTES) {
        const uri = await keepLargeFile(path, file.name);
        return { ...file, base64: "", uri, file: { ref: uri, size: file.size } };
      }
      const base64 = await FileSystem.readAsStringAsync(path, { encoding: FileSystem.EncodingType.Base64 });
      const uri = await keepSharedImage({ name: file.name, mimeType: file.mimeType, base64 });
      return { ...file, base64, ...(uri ? { uri } : {}) };
    },
    dropCopy: (file) => {
      if (file.uri) deleteCopy(file.uri);
    },
    removeFile: (fileName) => FileSystem.deleteAsync(`${files}${fileName}`, { idempotent: true }),
    removeOtherFiles: async (fileNames) => {
      if (!(await FileSystem.getInfoAsync(files)).exists) return;
      for (const fileName of await FileSystem.readDirectoryAsync(files))
        if (!fileNames.has(fileName)) await FileSystem.deleteAsync(`${files}${fileName}`, { idempotent: true });
    },
    erase: () => FileSystem.deleteAsync(root, { idempotent: true }),
  };
}
