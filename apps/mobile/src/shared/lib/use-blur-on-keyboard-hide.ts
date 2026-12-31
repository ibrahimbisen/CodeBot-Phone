import { type RefObject, useEffect } from "react";
import { Keyboard, type TextInputInstance } from "react-native";
import { isAndroid } from "@/shared/lib/platform";

/** On Android, Back closes the keyboard but the field keeps the focus. A screen that follows the focus then stays wrong. */
export function useBlurOnKeyboardHide(field: RefObject<TextInputInstance | null>): void {
  useEffect(() => {
    if (!isAndroid) return;
    const subscription = Keyboard.addListener("keyboardDidHide", () => field.current?.blur());
    return () => subscription.remove();
  }, [field]);
}
