import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { relativeTime } from '../lib/dates';
import { fetchNewerApk, type LatestApk } from '../lib/latestVersion';
import { readLocal, writeLocal, type LocalState } from '../lib/localStore';
import { colors, font, radius, space } from '../lib/theme';
import { Row, styles } from './ui';
import { t } from '../lib/i18n';

/**
 * "A new version is available" banner for Home. Phones on an older APK stop
 * getting automatic updates, so this tells them to download the new one.
 * "Later" hides it until a newer version comes out.
 */
export function UpdateBanner() {
  const [latest, setLatest] = useState<LatestApk | null>(null);

  useEffect(() => {
    let alive = true;
    fetchNewerApk().then((apk) => {
      if (alive && apk && readLocal().dismissedUpdate !== apk.version) setLatest(apk);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!latest) return null;

  return (
    <View
      style={{ backgroundColor: colors.primarySoft, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.primary, padding: space.md, gap: space.sm }}
      accessibilityRole="alert"
    >
      <Row style={{ alignItems: 'flex-start' }}>
        <Ionicons name="cloud-download-outline" size={28} color={colors.primaryDark} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.body, { fontWeight: '800', color: colors.primaryDark }]}>{t("New version")}{' '}{latest.version} {t("is ready")}</Text>
          <Text style={styles.hint}>{latest.notes || t("Download it to keep getting the newest features and fixes.")}</Text>
        </View>
      </Row>
      <Row style={{ gap: space.sm }}>
        <Pressable
          onPress={() => Linking.openURL(latest.url)}
          accessibilityRole="button"
          accessibilityLabel={t("Download version {0}", [latest.version])}
          style={{ flex: 1, minHeight: 48, borderRadius: radius.round, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: colors.white, fontWeight: '800', fontSize: font.body }}>{t("Download")}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            writeLocal({ dismissedUpdate: latest.version });
            setLatest(null);
          }}
          accessibilityRole="button"
          style={{ minHeight: 48, paddingHorizontal: space.lg, borderRadius: radius.round, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: font.body }}>{t("Later")}</Text>
        </Pressable>
      </Row>
    </View>
  );
}

/** Background checks older than this suggest Android is stopping the app. */
const BACKGROUND_STALE_MS = 6 * 3600 * 1000;

/**
 * Whether alerts work on this phone. Until the battery guide is done it asks
 * the member to do it; afterwards it shows when alerts were last checked, and
 * warns if the background checks seem to have stopped.
 */
export function AlertsStatus() {
  // Re-read on focus and every minute; `now` is taken at the same moment.
  const [{ local, now }, setSnap] = useState<{ local: LocalState; now: number }>(() => ({ local: readLocal(), now: Date.now() }));
  useFocusEffect(
    useCallback(() => {
      const read = () => setSnap({ local: readLocal(), now: Date.now() });
      read();
      const id = setInterval(read, 60_000);
      return () => clearInterval(id);
    }, []),
  );

  const open = () => router.push('/settings/background');
  const lastCheck = local.lastCheckAt ? new Date(local.lastCheckAt) : null;
  const bg = local.lastBackgroundCheckAt;
  const backgroundStale = local.batteryGuideDone && bg != null && now - bg > BACKGROUND_STALE_MS;

  if (!local.batteryGuideDone || backgroundStale) {
    return (
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={t("Make sure alerts reach you. Tap to see how.")}
        style={{ backgroundColor: colors.warningSoft, borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: '#F0D9A8' }}
      >
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="battery-charging-outline" size={28} color={colors.warning} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.body, { fontWeight: '800' }]}>
              {backgroundStale ? t("Alerts may be paused on this phone") : t("Make sure alerts reach you")}
            </Text>
            <Text style={styles.hint}>
              {backgroundStale
                ? t("The phone hasn't let KumustaCheck check in the background since {0}. Tap to fix it.", [relativeTime(new Date(bg!))])
                : t("Let KumustaCheck run in the background so missed check-ins and SOS alerts are never late. Takes 1 minute.")}
            </Text>
            <Text style={{ color: colors.primaryDark, fontWeight: '800', fontSize: font.body, marginTop: 2 }}>{t("Show me how ›")}</Text>
          </View>
        </Row>
      </Pressable>
    );
  }

  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={t("Alerts are on.{0}", [lastCheck ? ` Checked ${relativeTime(lastCheck)}.` : ''])}>
      <Row style={{ gap: space.sm, paddingHorizontal: space.xs }}>
        <Ionicons name="shield-checkmark" size={22} color={colors.primary} />
        <Text style={[styles.hint, { flex: 1 }]}>
          <Text style={{ color: colors.primary, fontWeight: '800' }}>{t("Alerts are on")}</Text>
          {lastCheck ? t(" · checked {0}", [relativeTime(lastCheck).replace(t('Just now'), t('just now'))]) : ''}
        </Text>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Row>
    </Pressable>
  );
}
