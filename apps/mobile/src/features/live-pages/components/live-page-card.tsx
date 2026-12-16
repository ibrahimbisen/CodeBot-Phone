import { Image } from "expo-image";
import { Typography } from "heroui-native";
import { Pressable, View } from "react-native";
import type { LivePage, LivePagePreview } from "@/features/live-pages/model/live-pages-wire";
import { useLivePagePreview } from "@/features/live-pages/model/use-live-pages";
import { useText } from "@/shared/lib/text";

const THUMB_RATIO = 720 / 450;

function Thumbnail({ preview, name }: { preview: LivePagePreview | undefined; name: string }) {
  if (preview?.kind === "image") {
    return <Image source={{ uri: preview.url }} accessibilityLabel={name} contentFit="cover" style={{ flex: 1 }} />;
  }
  if (preview?.kind === "text") {
    return (
      <View className="flex-1 gap-1 overflow-hidden p-2">
        {preview.lines.slice(0, 6).map((line, index) => (
          <Typography
            key={`${index}:${line.text}`}
            type="body-xs"
            numberOfLines={1}
            className={line.kind === "heading" ? "font-semibold text-foreground" : "text-text-secondary"}
          >
            {line.kind === "item" ? `• ${line.text}` : line.text}
          </Typography>
        ))}
      </View>
    );
  }
  return (
    <View className="flex-1 items-center justify-center p-2">
      <Typography type="body-xs" numberOfLines={2} className="text-center text-text-secondary">
        {name}
      </Typography>
    </View>
  );
}

export function LivePageCard({ serverId, page, onPress }: { serverId: string; page: LivePage; onPress: () => void }) {
  const { t } = useText();
  const preview = useLivePagePreview(serverId, page);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={page.name}
      className="gap-1.5 active:opacity-70"
    >
      <View
        className="overflow-hidden rounded-xl border border-separator bg-surface"
        style={{ aspectRatio: THUMB_RATIO }}
      >
        <Thumbnail preview={preview.data} name={page.name} />
      </View>
      <View className="px-0.5">
        <Typography type="body-sm" numberOfLines={1} className="font-medium text-foreground">
          {page.name}
        </Typography>
        {page.mine ? null : (
          <Typography type="body-xs" numberOfLines={1} className="text-text-secondary">
            {t("mobile.livePages.sharedBy", { owner: page.ownerName })}
          </Typography>
        )}
      </View>
    </Pressable>
  );
}
