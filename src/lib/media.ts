// Kumusta Moments media, stored in Firestore (circles/{circleId}/media/{postId})
// because the free Spark plan has no Cloud Storage. Photos are shown from a
// data URI; voice messages are written to a cache file so the player can open them.
import { useEffect, useState } from 'react';
import { doc, getDoc } from '@react-native-firebase/firestore';
import { File, Paths } from 'expo-file-system';
import { db } from './firebase';
import type { MomentMediaDoc } from './types';

const cache = new Map<string, string>();

async function loadMediaUri(circleId: string, postId: string): Promise<string | null> {
  const key = `${circleId}/${postId}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const snap = await getDoc(doc(db, 'circles', circleId, 'media', postId));
  const media = snap.data() as MomentMediaDoc | undefined;
  if (!media?.data) return null;
  let uri: string;
  if (media.contentType === 'image/jpeg') {
    uri = `data:image/jpeg;base64,${media.data}`;
  } else {
    const file = new File(Paths.cache, `moment-${postId}.m4a`);
    if (!file.exists) {
      file.create();
      await file.write(media.data, { encoding: 'base64' });
    }
    uri = file.uri;
  }
  cache.set(key, uri);
  return uri;
}

/** The playable/displayable URI of a Moment's photo or voice message (null while loading or if missing). */
export function useMomentMedia(circleId: string, postId: string, enabled: boolean) {
  const key = `${circleId}/${postId}`;
  const [state, setState] = useState<{ key: string; uri: string | null; failed: boolean } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadMediaUri(circleId, postId)
      .then((uri) => !cancelled && setState({ key, uri, failed: uri === null }))
      .catch(() => !cancelled && setState({ key, uri: null, failed: true }));
    return () => {
      cancelled = true;
    };
  }, [circleId, postId, enabled, key]);
  const current = state?.key === key ? state : null;
  return { uri: current?.uri ?? cache.get(key) ?? null, failed: current?.failed ?? false };
}
