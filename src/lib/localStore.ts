// A few small values kept on this phone only (not in Firestore): when the
// alert checks last ran, whether the battery guide was done, and which update
// banner was dismissed. Stored as JSON in one file, read and written
// synchronously so it also works inside the background task.

import { File, Paths } from 'expo-file-system';

export interface LocalState {
  /** Last time this phone ran the alert checks (ms since epoch), in the app or in the background. */
  lastCheckAt?: number;
  /** Last time the checks ran from the background task, with the app closed. */
  lastBackgroundCheckAt?: number;
  /** The member went through the "keep alerts working" battery guide. */
  batteryGuideDone?: boolean;
  /** The newer app version whose banner was dismissed with "Later". */
  dismissedUpdate?: string;
  /** Home: the "Everything in KumustaCheck" list is folded away. */
  featuresHidden?: boolean;
}

const FILE_NAME = 'local-state.json';

export function readLocal(): LocalState {
  try {
    const file = new File(Paths.document, FILE_NAME);
    if (!file.exists) return {};
    const parsed: unknown = JSON.parse(file.textSync());
    return parsed && typeof parsed === 'object' ? (parsed as LocalState) : {};
  } catch {
    return {};
  }
}

export function writeLocal(patch: Partial<LocalState>) {
  try {
    const file = new File(Paths.document, FILE_NAME);
    const next = { ...readLocal(), ...patch };
    if (!file.exists) file.create();
    file.writeSync(JSON.stringify(next));
  } catch {
    // Not important enough to break anything.
  }
}
