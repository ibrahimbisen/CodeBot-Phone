import { libraryFolderPath } from "@codebot/contracts/ipc";
import { router, useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";
import Folder from "lucide-react-native/icons/folder";
import { useMemo, useState } from "react";
import { useCSSVariable } from "uniwind";
import { Pressable, TextInput, View } from "react-native";
import { LivePageCard } from "@/features/live-pages/components/live-page-card";
import { livePagesIn, livePagesRoute, newestFirst, searchLivePages } from "@/features/live-pages/model/live-pages-wire";
import { useLivePages } from "@/features/live-pages/model/use-live-pages";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { LargeTitleScrollView } from "@/shared/components/large-title";
import { useText } from "@/shared/lib/text";

const PAGE_STEP = 30;
const COLUMNS = 2;

export function LivePagesScreen() {
  const { t, errorMessage } = useText();
  const { serverId, folderId: folderParam } = useLocalSearchParams<{ serverId: string; folderId?: string }>();
  const accent = String(useCSSVariable("--codebot-accent"));
  const { available, pages, snapshot } = useLivePages(serverId);
  const [search, setSearch] = useState("");
  // The folder is part of the route: each folder is one screen on the stack, so back goes up one step.
  const folderId = folderParam === undefined || folderParam === "" ? null : folderParam;
  const [shown, setShown] = useState(PAGE_STEP);

  const all = useMemo(() => newestFirst(pages.data?.pages ?? []), [pages.data]);
  const searching = search.trim() !== "";
  const place = useMemo(() => livePagesIn(all, snapshot, folderId), [all, snapshot, folderId]);
  const listed = searching ? searchLivePages(all, search) : place.pages;
  const path = folderId === null ? [] : libraryFolderPath(snapshot.folders, folderId);
  const visible = listed.slice(0, shown);
  const folders = searching ? [] : place.folders;

  const note = !available
    ? t("mobile.livePages.unsupported")
    : pages.isError
      ? errorMessage(pages.error, t("mobile.livePages.loadFailed"))
      : !pages.data
        ? t("mobile.workflow.list.loading")
        : all.length === 0
          ? t("mobile.livePages.emptyBody")
          : searching && listed.length === 0
            ? t("mobile.livePages.noMatches")
            : !searching && folders.length === 0 && listed.length === 0
              ? t("mobile.livePages.emptyFolder")
              : null;

  const rows: (typeof visible)[] = [];
  for (let index = 0; index < visible.length; index += COLUMNS) rows.push(visible.slice(index, index + COLUMNS));

  return (
    <LargeTitleScrollView
      title={path.at(-1)?.name ?? t("mobile.livePages.title")}
      caption={path.length > 0 ? t("mobile.livePages.allPages") : undefined}
      contentContainerClassName="gap-5 px-4 pt-3"
    >
      <TextInput
        value={search}
        onChangeText={(text) => {
          setSearch(text);
          setShown(PAGE_STEP);
        }}
        placeholder={t("mobile.livePages.search")}
        accessibilityLabel={t("mobile.livePages.search")}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        className="rounded-full bg-control px-4 py-2.5 font-sans text-foreground"
        style={{ fontSize: 16 }}
      />
      {pages.data && !pages.data.complete ? (
        <Typography type="body-xs" className="text-text-secondary">
          {t("mobile.livePages.incomplete")}
        </Typography>
      ) : null}
      {folderId !== null && !searching ? (
        <SettingsSection>
          <SettingsRow
            leading={<Folder size={20} color={accent} strokeWidth={1.8} />}
            onPress={() => router.back()}
            accessibilityLabel={t("mobile.livePages.upFolder", {
              folder: path.length > 1 ? (path.at(-2)?.name ?? "") : t("mobile.livePages.allPages"),
            })}
          >
            <Typography.Paragraph numberOfLines={1}>
              {t("mobile.livePages.upFolder", {
                folder: path.length > 1 ? (path.at(-2)?.name ?? "") : t("mobile.livePages.allPages"),
              })}
            </Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : null}
      {folders.length > 0 ? (
        <SettingsSection>
          {folders.map((folder) => (
            <SettingsRow
              key={folder.id}
              leading={<Folder size={20} color={accent} strokeWidth={1.8} />}
              onPress={() => router.push(livePagesRoute(serverId, folder.id))}
            >
              <Typography.Paragraph numberOfLines={1}>{folder.name}</Typography.Paragraph>
            </SettingsRow>
          ))}
        </SettingsSection>
      ) : null}
      {rows.map((row) => (
        <View key={row.map((page) => page.path).join("|")} className="flex-row gap-3">
          {row.map((page) => (
            <View key={page.path} className="flex-1">
              <LivePageCard
                serverId={serverId}
                page={page}
                onPress={() =>
                  router.push({
                    pathname: "/server-live-page",
                    params: { serverId, path: page.path, name: page.name },
                  })
                }
              />
            </View>
          ))}
          {row.length < COLUMNS ? <View className="flex-1" /> : null}
        </View>
      ))}
      {listed.length > shown ? (
        <Pressable onPress={() => setShown(shown + PAGE_STEP)} accessibilityRole="button" className="items-center py-2">
          <Typography type="body-sm" className="text-accent">
            {t("mobile.livePages.showMore")}
          </Typography>
        </Pressable>
      ) : null}
      {note ? (
        <View className="items-center gap-2 py-6">
          <Typography className="text-center text-text-secondary">{note}</Typography>
          {pages.isError ? (
            <Pressable onPress={() => void pages.refetch()} accessibilityRole="button">
              <Typography className="text-accent">{t("mobile.livePages.retry")}</Typography>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </LargeTitleScrollView>
  );
}
