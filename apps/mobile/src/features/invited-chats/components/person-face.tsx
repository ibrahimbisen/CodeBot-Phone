import { avatarHeadColor } from "@codebot/brand/bloub-avatar";
import type { TeamPerson } from "@codebot/contracts/ipc";
import { Image } from "expo-image";
import { Typography } from "heroui-native";
import { useState } from "react";
import { View } from "react-native";
import { useMobileSession } from "@/features/auth/context/mobile-session-context";
import { nameInitials } from "@/shared/lib/name-initials";

function imageUri(url: string | null | undefined, base: string | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("data:")) return url;
  try {
    return new URL(url, base).toString();
  } catch {
    return null;
  }
}

export function PersonFace({ person, size }: { person: TeamPerson; size: number }) {
  const { session } = useMobileSession();
  const uri = imageUri(person.avatarUrl, session?.apiUrl);
  const [failedUri, setFailedUri] = useState<string | null>(null);
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="items-center justify-center overflow-hidden rounded-full"
      style={{ width: size, height: size, backgroundColor: avatarHeadColor(person.memberId, null) }}
    >
      <Typography
        weight="semibold"
        allowFontScaling={false}
        style={{ fontSize: size * 0.46, lineHeight: size * 0.6, color: "#ffffff" }}
      >
        {nameInitials(person.name).slice(0, 1)}
      </Typography>
      {uri && uri !== failedUri ? (
        <Image
          source={{ uri }}
          contentFit="cover"
          style={{ position: "absolute", width: size, height: size }}
          onError={() => setFailedUri(uri)}
        />
      ) : null}
    </View>
  );
}
