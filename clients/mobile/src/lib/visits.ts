import * as SecureStore from "expo-secure-store";

const key = "seametry.firstRun.v1";
const web = process.env.EXPO_OS === "web";

/** Whether this phone has seen the first run. Storage that refuses to answer counts as not yet: seeing it twice is harmless. */
export async function hasVisited() {
  try {
    return (web ? localStorage.getItem(key) : await SecureStore.getItemAsync(key)) === "1";
  } catch {
    return false;
  }
}

export async function rememberVisit() {
  try {
    if (web) localStorage.setItem(key, "1");
    else await SecureStore.setItemAsync(key, "1");
  } catch {
    // Private browsing or a locked keychain must not keep anyone out of the app.
  }
}
