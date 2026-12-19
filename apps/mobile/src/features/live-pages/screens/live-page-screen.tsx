import { router, useLocalSearchParams } from "expo-router";
import { Typography } from "heroui-native";
import { useThemeColor } from "heroui-native/hooks";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import { ActivityIndicator, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { useLivePageDocument } from "@/features/live-pages/model/use-live-pages";
import { useText } from "@/shared/lib/text";

const BLANK = "about:blank";

export function LivePageScreen() {
  const { t, errorMessage } = useText();
  const { serverId, path, name } = useLocalSearchParams<{ serverId: string; path: string; name?: string }>();
  const page = useLivePageDocument(serverId, path);
  const insets = useSafeAreaInsets();
  const foreground = useThemeColor("foreground");
  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center gap-1 px-2 pb-1" style={{ paddingTop: insets.top + 4 }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t("mobile.livePages.back")}
          hitSlop={8}
          className="size-10 items-center justify-center active:opacity-60"
        >
          <ChevronLeft size={26} color={String(foreground)} />
        </Pressable>
        <Typography numberOfLines={1} className="flex-1 font-semibold text-foreground">
          {name ?? t("mobile.livePages.title")}
        </Typography>
      </View>
      {page.data ? (
        <WebView
          source={{ html: page.data.html, baseUrl: BLANK }}
          originWhitelist={["*"]}
          incognito
          domStorageEnabled
          thirdPartyCookiesEnabled={false}
          allowsLinkPreview={false}
          setSupportMultipleWindows={false}
          onShouldStartLoadWithRequest={(request) => request.url === BLANK || request.url.startsWith(`${BLANK}#`)}
          accessibilityLabel={name}
          style={{ flex: 1, backgroundColor: "transparent" }}
        />
      ) : (
        <View className="flex-1 items-center justify-center gap-3 px-6">
          {page.isError ? (
            <>
              <Typography className="text-center text-text-secondary">
                {errorMessage(page.error, t("mobile.livePages.pageFailed"))}
              </Typography>
              <Pressable onPress={() => void page.refetch()} accessibilityRole="button">
                <Typography className="text-accent">{t("mobile.livePages.retry")}</Typography>
              </Pressable>
            </>
          ) : (
            <>
              <ActivityIndicator />
              <Typography className="text-text-secondary">{t("mobile.livePages.loading")}</Typography>
            </>
          )}
        </View>
      )}
    </View>
  );
}
