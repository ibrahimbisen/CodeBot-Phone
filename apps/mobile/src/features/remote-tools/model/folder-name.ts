/** The last part of a folder path of a Mac, Linux or Windows server. */
export function folderName(path: string | null | undefined): string {
  return (path ?? "").split(/[\\/]/u).findLast((part) => part !== "") ?? "";
}
