import { Image, type ImageLoadEventData } from "expo-image";
import { useState } from "react";
import { PixelRatio, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import {
  fitWithin,
  focalTranslation,
  panBound,
  rubberBandClamp,
  type Size,
} from "@/features/chat/model/image-viewer-geometry";
import { clamp } from "@/shared/lib/worklet-math";

/** From the picture at the full width of the screen, as the scroll view on iOS. */
const MAX_SCALE = 5;
/** 64 MB of memory. Android closes the app when it must draw a bitmap of more than 100 MB. */
const MAX_PIXELS = 16_000_000;
const SETTLE_SPRING = { damping: 34, stiffness: 320, mass: 1 } as const;

/** A picture to pinch and drag. The zoom of a React Native scroll view works on iOS only. */
export function ZoomPicture({ uri, label }: { uri: string; label?: string }) {
  const [area, setArea] = useState<Size>({ width: 0, height: 0 });
  const [picture, setPicture] = useState<Size>({ width: 0, height: 0 });
  const fitted = fitWithin(picture, { x: 0, y: 0, ...area });
  const maxScale = MAX_SCALE * Math.max(1, area.width / Math.max(fitted.width, 1));
  // The image view is larger than the screen shows it, so the picture is sharp in the zoom.
  const pixels = fitted.width * fitted.height * PixelRatio.get() ** 2;
  const detail = picture.width > 0 && pixels > 0 ? clamp(Math.sqrt(MAX_PIXELS / pixels), 1, maxScale) : 1;
  const view = { width: fitted.width * detail, height: fitted.height * detail };
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const focalOffsetX = useSharedValue(0);
  const focalOffsetY = useSharedValue(0);
  const pinching = useSharedValue(false);

  function stop() {
    "worklet";
    cancelAnimation(scale);
    cancelAnimation(tx);
    cancelAnimation(ty);
  }

  function settle() {
    "worklet";
    const target = clamp(scale.get(), 1, maxScale);
    const boundX = panBound(fitted.width, target, area.width);
    const boundY = panBound(fitted.height, target, area.height);
    scale.set(withSpring(target, SETTLE_SPRING));
    tx.set(withSpring(clamp(tx.get(), -boundX, boundX), SETTLE_SPRING));
    ty.set(withSpring(clamp(ty.get(), -boundY, boundY), SETTLE_SPRING));
  }

  const pinch = Gesture.Pinch()
    .onStart((event) => {
      stop();
      pinching.set(true);
      startScale.set(scale.get());
      focalOffsetX.set(event.focalX - area.width / 2 - tx.get());
      focalOffsetY.set(event.focalY - area.height / 2 - ty.get());
    })
    .onUpdate((event) => {
      const next = rubberBandClamp(startScale.get() * event.scale, 1, maxScale, maxScale);
      scale.set(next);
      tx.set(focalTranslation(event.focalX - area.width / 2, focalOffsetX.get(), startScale.get(), next));
      ty.set(focalTranslation(event.focalY - area.height / 2, focalOffsetY.get(), startScale.get(), next));
    })
    .onEnd(() => {
      pinching.set(false);
      settle();
    });

  const pan = Gesture.Pan()
    .maxPointers(1)
    .onStart(() => {
      stop();
      startX.set(tx.get());
      startY.set(ty.get());
    })
    .onUpdate((event) => {
      if (pinching.get()) return;
      const boundX = panBound(fitted.width, scale.get(), area.width);
      const boundY = panBound(fitted.height, scale.get(), area.height);
      tx.set(rubberBandClamp(startX.get() + event.translationX, -boundX, boundX, area.width));
      ty.set(rubberBandClamp(startY.get() + event.translationY, -boundY, boundY, area.height));
    })
    .onEnd(() => {
      if (!pinching.get()) settle();
    });

  const pictureStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() / detail }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan)}>
      <View
        style={{ flex: 1, overflow: "hidden" }}
        collapsable={false}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          setArea({ width, height });
        }}
      >
        <Animated.View
          style={[
            {
              position: "absolute",
              left: (area.width - view.width) / 2,
              top: (area.height - view.height) / 2,
              ...view,
            },
            pictureStyle,
          ]}
        >
          <Image
            source={{ uri }}
            accessibilityLabel={label}
            contentFit="contain"
            onLoad={(event: ImageLoadEventData) => {
              const { width, height } = event.source;
              if (width > 0 && height > 0) setPicture({ width, height });
            }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
