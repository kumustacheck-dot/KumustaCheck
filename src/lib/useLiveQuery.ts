import { useEffect, useState } from 'react';
import { onSnapshot, type Query } from '@react-native-firebase/firestore';

interface Result<T> {
  data: T[];
  loading: boolean;
  error: Error | null;
}

/**
 * Subscribes to a Firestore query and returns its documents with their ids.
 * Pass a `key` that changes whenever the query changes (queries are not
 * comparable by identity); pass null as the query to stay idle.
 */
export function useLiveQuery<T extends { id: string }>(q: Query | null, key: string): Result<T> {
  // Results are tagged with the key they belong to, so a changed query never shows stale data.
  const [state, setState] = useState<{ key: string; data: T[]; error: Error | null } | null>(null);
  const active = q != null;

  useEffect(() => {
    if (!q) return;
    return onSnapshot(
      q,
      (snap) => setState({ key, data: snap.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as T), error: null }),
      (error) => setState({ key, data: [], error }),
    );
    // The query is identified by `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active]);

  if (!active) return { data: [], loading: false, error: null };
  if (state?.key !== key) return { data: [], loading: true, error: null };
  return { data: state.data, loading: false, error: state.error };
}
