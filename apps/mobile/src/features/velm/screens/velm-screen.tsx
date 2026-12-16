import { router, useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";
import { useMemo, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { useVelmBoards } from "@/features/velm/model/use-velm";
import { searchVelmBoards, sortVelmBoards, type VelmBoard, type VelmState } from "@/features/velm/model/velm-wire";
import { LargeTitleScrollView } from "@/shared/components/large-title";
import { formatUpdatedAt } from "@/shared/lib/format-updated-at";
import { useText } from "@/shared/lib/text";

const STATE_TEXT = {
  disabled: "mobile.velm.disabled",
  stopped: "mobile.velm.stopped",
  starting: "mobile.velm.starting",
  failed: "mobile.velm.failed",
} as const satisfies Record<Exclude<VelmState, "running">, string>;

export function VelmScreen() {
  const { t, errorMessage, format } = useText();
  const { serverId } = useLocalSearchParams<{ serverId: string }>();
  const { available, boards } = useVelmBoards(serverId);
  const [search, setSearch] = useState("");

  const all = useMemo(() => sortVelmBoards(boards.data?.boards ?? []), [boards.data]);
  const listed = useMemo(() => searchVelmBoards(all, search), [all, search]);
  const state = boards.data?.state;

  const note = !available
    ? t("mobile.velm.unsupported")
    : boards.isError
      ? errorMessage(boards.error, t("mobile.velm.loadFailed"))
      : !boards.data
        ? t("mobile.workflow.list.loading")
        : state && state !== "running"
          ? t(STATE_TEXT[state])
          : all.length === 0
            ? t("mobile.velm.emptyBody")
            : listed.length === 0
              ? t("mobile.velm.noMatches")
              : null;

  const detail = (board: VelmBoard) => {
    const parts = [t("mobile.velm.itemCount", { count: board.items })];
    if (board.space) parts.unshift(board.space);
    if (board.modified > 0) {
      parts.push(t("mobile.velm.changed", { date: formatUpdatedAt(new Date(board.modified).toISOString(), format) }));
    }
    return parts.join(" · ");
  };

  return (
    <LargeTitleScrollView title={t("mobile.velm.title")} contentContainerClassName="gap-5 px-4 pt-3">
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder={t("mobile.velm.search")}
        accessibilityLabel={t("mobile.velm.search")}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        className="rounded-full bg-control px-4 py-2.5 font-sans text-foreground"
        style={{ fontSize: 16 }}
      />
      <Typography type="body-xs" className="text-text-secondary">
        {t("mobile.velm.viewOnly")}
      </Typography>
      {listed.length > 0 ? (
        <SettingsSection>
          {listed.map((board) => (
            <SettingsRow
              key={board.id}
              description={detail(board)}
              value={board.starred ? t("mobile.velm.starred") : undefined}
              accessibilityLabel={board.title}
              onPress={() =>
                router.push({
                  pathname: "/server-velm-board",
                  params: { serverId, id: board.id, name: board.title },
                })
              }
            >
              {board.title}
            </SettingsRow>
          ))}
        </SettingsSection>
      ) : null}
      {note ? (
        <View className="items-center gap-2 py-6">
          <Typography className="text-center text-text-secondary">{note}</Typography>
          {available && (boards.isError || (state && state !== "running")) ? (
            <Pressable onPress={() => void boards.refetch()} accessibilityRole="button">
              <Typography className="text-accent">{t("mobile.velm.retry")}</Typography>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <Pressable
          onPress={() => void boards.refetch()}
          accessibilityRole="button"
          className="items-center py-2"
          disabled={boards.isFetching}
        >
          <Typography type="body-sm" className="text-accent">
            {t("mobile.velm.refresh")}
          </Typography>
        </Pressable>
      )}
    </LargeTitleScrollView>
  );
}
