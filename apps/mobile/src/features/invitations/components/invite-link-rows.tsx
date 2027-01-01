import * as Clipboard from "expo-clipboard";
import { Typography } from "heroui-native";
import { useEffect, useState } from "react";
import { Share } from "react-native";
import { showFailureAlert } from "@/features/analytics/failure-reports";
import { SettingsRow } from "@/features/settings/components/settings-content";
import { haptics } from "@/shared/lib/haptics";
import { isIOS } from "@/shared/lib/platform";
import { currentText, useText } from "@/shared/lib/text";

function copyFailed(): void {
  void haptics.notification("error");
  const { t } = currentText();
  // The link is a secret. The cause can name it, so the report gets a fixed text.
  showFailureAlert(
    new Error("The invitation link was not copied."),
    "other",
    t("mobile.server.members.copyFailed"),
    t("mobile.server.members.copyFailedBody"),
  );
}

export function InviteLinkRows({ url, name, disabled = false }: { url: string; name?: string; disabled?: boolean }) {
  const { t } = useText();
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  useEffect(() => {
    if (copiedUrl === null) return;
    const timer = setTimeout(() => setCopiedUrl(null), 2_500);
    return () => clearTimeout(timer);
  }, [copiedUrl]);
  return (
    <>
      <SettingsRow
        disclosure={false}
        disabled={disabled}
        accessibilityLabel={name ? t("chat-invitations.add.copyLinkName", { name }) : undefined}
        onPress={() =>
          void Clipboard.setStringAsync(url).then(() => {
            setCopiedUrl(url);
            void haptics.notification("success");
          }, copyFailed)
        }
      >
        <Typography.Paragraph className="text-accent">
          {copiedUrl === url ? t("common.copied") : t("mobile.server.members.copyLink")}
        </Typography.Paragraph>
      </SettingsRow>
      <SettingsRow
        disclosure={false}
        disabled={disabled}
        onPress={() => void Share.share(isIOS ? { url } : { message: url }).catch(() => undefined)}
      >
        <Typography.Paragraph className="text-accent">{t("mobile.server.members.shareLink")}</Typography.Paragraph>
      </SettingsRow>
    </>
  );
}
