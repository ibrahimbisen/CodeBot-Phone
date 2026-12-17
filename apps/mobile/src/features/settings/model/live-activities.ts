import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import {
  DEFAULT_LIVE_ACTIVITY_MODE,
  decodeLiveActivityMode,
  type StoredLiveActivityMode,
} from "./live-activity-mode";

const modeKey = "codebot.mobile.live-activity-mode.v1";
/** The old on/off switch. It only migrates to the mode: on gives "agent", off gives "off". */
const switchKey = "codebot.mobile.live-activities.v1";

export type LiveActivitiesPreference = StoredLiveActivityMode & {
  /** The Live Activity is on in any mode but "off". */
  enabled: boolean;
  ready: boolean;
  saving: boolean;
};

export function withEnabled(value: StoredLiveActivityMode): StoredLiveActivityMode & { enabled: boolean } {
  return { ...value, enabled: value.mode !== "off" };
}

export const useLiveActivitiesPreference = create<LiveActivitiesPreference>(() => ({
  ...withEnabled(DEFAULT_LIVE_ACTIVITY_MODE),
  ready: false,
  saving: false,
}));

export async function loadLiveActivitiesPreference(): Promise<void> {
  const store = useLiveActivitiesPreference;
  if (store.getState().ready) return;
  try {
    const [storedMode, storedSwitch] = await Promise.all([
      SecureStore.getItemAsync(modeKey),
      SecureStore.getItemAsync(switchKey),
    ]);
    if (!store.getState().ready) store.setState(withEnabled(decodeLiveActivityMode(storedMode, storedSwitch)));
  } finally {
    store.setState({ ready: true });
  }
}

export async function saveLiveActivitiesPreference(next: StoredLiveActivityMode): Promise<void> {
  const store = useLiveActivitiesPreference;
  if (!store.getState().ready || store.getState().saving) return;
  store.setState({ ...withEnabled(next), saving: true });
  try {
    await SecureStore.setItemAsync(modeKey, JSON.stringify(next));
  } finally {
    store.setState({ saving: false });
  }
}
