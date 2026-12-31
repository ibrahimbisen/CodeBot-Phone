import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ZoomPicture } from "@/features/velm/components/zoom-picture";
import { useVelmBoardPicture } from "@/features/velm/model/use-velm";
import { isAndroid } from "@/shared/lib/platform";
import { useText } from "@/shared/lib/text";

export function VelmBoardScreen() {
  const { t, errorMessage } = useText();
  const { serverId, id, name } = useLocalSearchParams<{ serverId: string; id: string; name?: string }>();
  const board = useVelmBoardPicture(serverId, id);
  const insets = useSafeAreaInsets();
  const foreground = useThemeColor("foreground");
  const picture = board.data;
  const [ratio, setRatio] = useState(1);
  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center gap-1 px-2 pb-1" style={{ paddingTop: insets.top + 4 }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t("mobile.velm.back")}
          hitSlop={8}
          className="size-10 items-center justify-center active:opacity-60"
        >
          <ChevronLeft size={26} color={String(foreground)} />
        </Pressable>
        <Typography numberOfLines={1} className="flex-1 font-semibold text-foreground">
          {name ?? t("mobile.velm.title")}
        </Typography>
        <Pressable
          onPress={() => void board.refetch()}
          accessibilityRole="button"
          accessibilityLabel={t("mobile.velm.refresh")}
          hitSlop={8}
          disabled={board.isFetching}
          className="size-10 items-center justify-center active:opacity-60"
        >
          <RefreshCw size={20} color={String(foreground)} />
        </Pressable>
      </View>
      {picture?.kind === "image" && isAndroid ? (
        <ZoomPicture uri={picture.uri} label={name} />
      ) : picture?.kind === "image" ? (
        // Pinch to zoom and drag to look around: the picture is the board as the computer draws it, view only.
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
          maximumZoomScale={5}
          minimumZoomScale={1}
          bouncesZoom
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          centerContent
        >
          <Image
            source={{ uri: picture.uri }}
            accessibilityLabel={name}
            contentFit="contain"
            onLoad={(event) => {
              const { width, height } = event.source;
              if (width > 0 && height > 0) setRatio(width / height);
            }}
            style={{ width: "100%", aspectRatio: ratio }}
          />
        </ScrollView>
      ) : (
        <View className="flex-1 items-center justify-center gap-3 px-6">
          {picture?.kind === "empty" ? (
            <Typography className="text-center text-text-secondary">{t("mobile.velm.boardEmpty")}</Typography>
          ) : board.isError ? (
            <>
              <Typography className="text-center text-text-secondary">
                {errorMessage(board.error, t("mobile.velm.boardFailed"))}
              </Typography>
              <Pressable onPress={() => void board.refetch()} accessibilityRole="button">
                <Typography className="text-accent">{t("mobile.velm.retry")}</Typography>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator />
              <Typography className="text-text-secondary">{t("mobile.velm.boardLoading")}</Typography>
            </>
          )}
        </View>
      )}
    </View>
  );
}
