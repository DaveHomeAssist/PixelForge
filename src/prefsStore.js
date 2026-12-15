import { PREFS_KEY } from "./constants.js";
import { mergePrefs } from "./utils.js";

// Patch the editor preferences that useEditorPrefs loads on mount. Pages that
// run before the editor (onboarding) use this to hand off choices without
// mounting the editor. Only the given keys change; anything already stored is
// kept. Returns false when storage is unavailable.
export function patchStoredPrefs(partial) {
  try {
    let stored = {};
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stored = parsed;
    }
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(mergePrefs(stored, partial)));
    return true;
  } catch {
    return false;
  }
}
