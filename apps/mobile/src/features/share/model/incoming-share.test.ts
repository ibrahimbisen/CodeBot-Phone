import { afterEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => ({ files: new Map<string, string>(), folders: new Set<string>(), shared: [""] }));

vi.mock("expo-file-system", () => {
  const join = (parts: (string | { uri: string })[]) =>
    parts.map((part) => (typeof part === "string" ? part : part.uri).replace(/\/$/u, "")).join("/");
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    get exists() {
      return disk.folders.has(this.uri);
    }
    create() {
      disk.folders.add(this.uri);
    }
    list() {
      return [...disk.files.keys()].filter((uri) => uri.startsWith(`${this.uri}/`));
    }
    delete() {
      disk.folders.delete(this.uri);
      for (const uri of this.list()) disk.files.delete(uri);
    }
  }
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(parts);
    }
    get exists() {
      return disk.files.has(this.uri);
    }
    get size() {
      return disk.files.get(this.uri)?.length ?? 0;
    }
    delete() {
      disk.files.delete(this.uri);
    }
    async move(target: File) {
      const content = disk.files.get(this.uri);
      if (content === undefined) throw new Error("No file.");
      disk.files.delete(this.uri);
      disk.files.set(target.uri, content);
      this.uri = target.uri;
    }
  }
  return { Directory, File, Paths: { cache: "file:///cache" } };
});
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("expo-image-manipulator", () => ({ ImageManipulator: {}, SaveFormat: {} }));
vi.mock("expo-sharing", () => ({
  clearSharedPayloads: () => {},
  getResolvedSharedPayloadsAsync: async () => [],
  getSharedPayloads: () => disk.shared.map((value) => ({ shareType: "image", value })),
}));
vi.mock("@codebot/team-client/remote-peer", () => ({ MOBILE_ATTACHMENT_BYTES: 10 }));
vi.mock("@/features/chat/model/smaller-photo", () => ({ smallerPhoto: async () => ({}) }));
vi.mock("@/shared/lib/platform", () => ({ isAndroid: false }));

const { discardIncomingShare, discardWaitingShare, takeIncomingShare } = await import("./incoming-share");

function share(...uris: string[]) {
  for (const [index, uri] of uris.entries()) {
    disk.folders.add(uri.slice(0, uri.lastIndexOf("/")));
    disk.files.set(uri, `content ${index}`);
  }
  disk.shared = uris;
}

const FIRST = "file:///group/share-items/one/FullSizeRender.jpg";
const SECOND = "file:///group/share-items/two/FullSizeRender.jpg";

afterEach(() => {
  disk.files.clear();
  disk.folders.clear();
});

describe("a share with two files of the same name", () => {
  it("gives two files with their own content", async () => {
    share(FIRST, SECOND);
    const taken = await takeIncomingShare();
    expect(taken.files.map((file) => file.name)).toEqual(["FullSizeRender.jpg", "FullSizeRender.jpg"]);
    expect(taken.files.map((file) => disk.files.get(file.uri))).toEqual(["content 0", "content 1"]);
    expect([...disk.folders].filter((folder) => folder.includes("share-items"))).toEqual([]);
    discardIncomingShare(taken);
    expect(disk.files.size).toBe(0);
  });

  it("leaves no copies when the app does not take it", () => {
    share(FIRST, SECOND);
    discardWaitingShare();
    expect(disk.files.size).toBe(0);
    expect(disk.folders.size).toBe(0);
  });
});
