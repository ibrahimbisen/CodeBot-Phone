import type { RemoteFileUpload } from "@codebot/team-client/remote-peer";
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { isAndroid } from "@/shared/lib/platform";

let sharedImagesCleared = false;

export function deleteCopy(uri: string) {
  try {
    new File(uri).delete();
  } catch {}
}

export async function keepSharedImage(file: RemoteFileUpload): Promise<string | undefined> {
  if (!isAndroid || !file.mimeType.startsWith("image/")) return undefined;
  const folder = new Directory(Paths.cache, "composer-images");
  if (!sharedImagesCleared) {
    sharedImagesCleared = true;
    try {
      if (folder.exists) folder.delete();
    } catch {}
  }
  try {
    folder.create({ intermediates: true, idempotent: true });
    const extension =
      file.name
        .split(".")
        .at(-1)
        ?.replace(/[^a-zA-Z0-9]/gu, "") || "img";
    const copy = new File(folder, `${Crypto.randomUUID()}.${extension}`);
    await copy.write(file.base64, { encoding: "base64" });
    return copy.uri;
  } catch {
    return undefined;
  }
}

let largeFilesCleared = false;

export async function keepLargeFile(uri: string, name: string): Promise<string> {
  const folder = new Directory(Paths.cache, "composer-files");
  if (!largeFilesCleared) {
    largeFilesCleared = true;
    try {
      if (folder.exists) folder.delete();
    } catch {}
  }
  folder.create({ intermediates: true, idempotent: true });
  const extension =
    name
      .split(".")
      .at(-1)
      ?.replace(/[^a-zA-Z0-9]/gu, "") || "bin";
  const copy = new File(folder, `${Crypto.randomUUID()}.${extension}`);
  await new File(uri).copy(copy);
  return copy.uri;
}
