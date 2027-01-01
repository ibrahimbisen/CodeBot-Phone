import { Button, Spinner, Typography } from "heroui-native";
import { useState } from "react";
import { PersonFace } from "@/features/invited-chats/components/person-face";
import { shareableInviteUrl } from "@/features/links/model/invite-link";
import { SettingsNote, SettingsRow, SettingsSection } from "@/features/settings/components/settings-content";
import { SheetFormField } from "@/shared/components/sheet-form-field";
import { haptics } from "@/shared/lib/haptics";
import { useText } from "@/shared/lib/text";
import { buildInviteRows, type InviteRow, inviteTarget } from "../model/invitable-people";
import type { InviteRowState } from "../model/server-people";
import { InviteLinkRows } from "./invite-link-rows";

const ROWS_SHOWN = 50;
const FACE_SIZE = 36;

type Sources = Pick<Parameters<typeof buildInviteRows>[0], "members" | "people" | "taken">;

/** The search for people by name or email with one button for each person, as in the computer app. */
export function PeopleInvitePicker({
  members,
  people,
  taken,
  loading,
  loadError,
  onRetry,
  alreadyInText,
  canInvite = true,
  disabled = false,
  stateOf,
  onInvite,
  onUndo,
}: Sources & {
  loading: boolean;
  loadError: unknown;
  onRetry: () => void;
  alreadyInText: string;
  canInvite?: boolean;
  disabled?: boolean;
  stateOf: (row: InviteRow) => InviteRowState;
  onInvite: (row: InviteRow) => void;
  onUndo: (row: InviteRow) => void;
}) {
  const { t, errorMessage } = useText();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(ROWS_SHOWN);
  const found = buildInviteRows({ members, people, search, taken });
  const rows = canInvite ? found.rows : found.rows.filter((row) => row.kind === "member");
  const shown = rows.slice(0, limit);
  const searching = search.trim() !== "";
  const groups = searching
    ? [{ key: "found", title: undefined, rows: shown }]
    : [
        {
          key: "known",
          title: t("chat-invitations.add.group.known"),
          rows: shown.filter((row) => row.group === "known"),
        },
        {
          key: "codebot",
          title: t("chat-invitations.add.group.onCodebot"),
          rows: shown.filter((row) => row.group === "codebot"),
        },
      ];
  return (
    <>
      <SheetFormField
        label={t("chat-invitations.add.search")}
        hideLabel
        appearance="soft"
        placeholder={t("chat-invitations.add.search")}
        autoCapitalize="none"
        autoCorrect={false}
        inputMode="email"
        returnKeyType="search"
        value={search}
        onChangeText={(value) => {
          setSearch(value);
          setLimit(ROWS_SHOWN);
        }}
      />
      {groups.map((group) =>
        group.rows.length > 0 ? (
          <SettingsSection key={group.key} title={group.title}>
            {group.rows.flatMap((row) => {
              const state = stateOf(row);
              const target = inviteTarget(row, found.typedEmail);
              const link = state.link ? shareableInviteUrl(state.link) : null;
              return [
                <PersonRow
                  key={row.key}
                  row={row}
                  state={state}
                  disabled={disabled}
                  onInvite={() => onInvite(target)}
                  onUndo={() => onUndo(target)}
                />,
                link ? <InviteLinkRows key={`${row.key}:link`} url={link} name={row.name} /> : null,
              ];
            })}
          </SettingsSection>
        ) : null,
      )}
      {rows.length > limit ? (
        <SettingsSection>
          <SettingsRow disclosure={false} onPress={() => setLimit(limit + ROWS_SHOWN)}>
            <Typography.Paragraph className="text-accent">{t("mobile.livePages.showMore")}</Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : null}
      {found.alreadyIn ? (
        <SettingsNote>{alreadyInText}</SettingsNote>
      ) : rows.length === 0 ? (
        <SettingsNote>
          {loading
            ? t("common.loading")
            : searching
              ? t(canInvite ? "chat-invitations.add.nobody" : "common.noMatches")
              : canInvite
                ? t("chat-invitations.add.empty")
                : null}
        </SettingsNote>
      ) : null}
      {loadError ? (
        <SettingsSection footer={errorMessage(loadError, t("chat-invitations.access.failed"))}>
          <SettingsRow disclosure={false} onPress={onRetry}>
            <Typography.Paragraph className="text-accent">{t("common.tryAgain")}</Typography.Paragraph>
          </SettingsRow>
        </SettingsSection>
      ) : null}
    </>
  );
}

function PersonRow({
  row,
  state,
  disabled,
  onInvite,
  onUndo,
}: {
  row: InviteRow;
  state: InviteRowState;
  disabled: boolean;
  onInvite: () => void;
  onUndo: () => void;
}) {
  const { t } = useText();
  const member = row.kind === "member";
  const detail =
    state.phase === "invited"
      ? t(state.link ? "chat-invitations.people.sendLink" : "chat-invitations.add.invited")
      : row.notAllowed
        ? t("chat-invitations.add.notAllowed")
        : row.unconfirmed
          ? t("chat-invitations.add.unconfirmed")
          : row.email !== row.name
            ? (row.email ?? undefined)
            : undefined;
  return (
    <SettingsRow
      disclosure={false}
      leading={
        <PersonFace
          person={{ memberId: row.memberId ?? row.userId ?? row.name, name: row.name, avatarUrl: row.avatarUrl }}
          size={FACE_SIZE}
        />
      }
      supportingText={detail}
      trailing={
        state.phase === "sending" ? (
          <Spinner size="sm" />
        ) : state.phase === "added" ? (
          <Typography.Paragraph className="text-grouped-secondary">
            {t("chat-invitations.add.added")}
          </Typography.Paragraph>
        ) : state.phase === "invited" ? (
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={t("chat-invitations.people.cancel", { name: row.name })}
            onPress={() => {
              void haptics.impact("soft");
              onUndo();
            }}
          >
            <Button.Label>{t("chat-invitations.add.undo")}</Button.Label>
          </Button>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            isDisabled={disabled || row.notAllowed === true}
            accessibilityLabel={t(member ? "chat-invitations.add.addName" : "chat-invitations.add.inviteName", {
              name: row.name,
            })}
            onPress={() => {
              void haptics.impact("soft");
              onInvite();
            }}
          >
            <Button.Label>{t(member ? "chat-invitations.add.add" : "chat-invitations.add.invite")}</Button.Label>
          </Button>
        )
      }
    >
      <Typography.Paragraph numberOfLines={1}>{row.name}</Typography.Paragraph>
      {state.error ? (
        <Typography.Paragraph accessibilityRole="alert" type="body-xs" className="text-danger-text">
          {state.error}
        </Typography.Paragraph>
      ) : null}
    </SettingsRow>
  );
}
