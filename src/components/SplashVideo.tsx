import { useEffect, useRef } from 'react';
import { ActivityIndicator, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useVideoPlayer, VideoView } from 'expo-video';
import { colors, font, space } from '../lib/theme';
import { t } from '../lib/i18n';

const VIDEO = require('../../assets/videos/KumustaCheck_Splash_4s.mp4');

/** Same green as the video and the native splash, so there is no flash between them. */
export const SPLASH_GREEN = '#2E7D32';

/**
 * Zoom out a little: the video is shown at 90% of the screen height (but never
 * narrower than the screen), so less of its sides is cropped. It stays full
 * width, so the only edges are its own soft top and bottom.
 */
const VIDEO_HEIGHT_SHARE = 0.9;
const VIDEO_ASPECT = 16 / 9;
/**
 * Fill the thin bands above and below the video with the colours of the video's
 * own top and bottom rows (sampled from the video: darker at the sides, lighter
 * in the middle), so the bands blend in instead of showing a frame.
 */
const TOP_BAND = 'linear-gradient(90deg, #23692a 0%, #276e2c 50%, #23692a 100%)';
const BOTTOM_BAND = 'linear-gradient(90deg, #1d5e20 0%, #216526 50%, #1d5e20 100%)';

/** A load error is retried this many times before the app goes on without the video. */
const MAX_RETRIES = 3;
/** Once it starts, never keep anyone longer than this (the video is 4 s). */
const MAX_PLAY_MS = 5000;

/**
 * The opening screen: the 4-second KumustaCheck video, played once, muted,
 * nearly filling the screen. It always waits for the video to be ready (the
 * native green splash stays up meanwhile), so the video is never skipped for
 * being slow. A load error is retried; only if it keeps failing does the app
 * go on without it, so it can never get stuck. Calls onFinish when the video
 * ends, or MAX_PLAY_MS after it starts. If the app is still loading after that (e.g.
 * restoring the sign-in on a slow connection), the last frame stays up with a
 * small spinner.
 */
export function SplashVideo({ finished, onFinish, label }: { finished: boolean; onFinish: () => void; label?: string }) {
  const done = useRef(false);
  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  const player = useVideoPlayer(VIDEO, (p) => {
    p.muted = true;
    p.loop = false;
  });

  const { width, height } = useWindowDimensions();
  const videoHeight = Math.min(height, Math.max(width * VIDEO_ASPECT, height * VIDEO_HEIGHT_SHARE));
  const band = (height - videoHeight) / 2;

  useEffect(() => {
    let playTimer: ReturnType<typeof setTimeout> | undefined;
    let started = false;
    let retries = 0;
    const finish = () => {
      if (done.current) return;
      done.current = true;
      SplashScreen.hideAsync().catch(() => {});
      onFinishRef.current();
    };
    // Hand over from the native splash only once the first frame can show.
    const start = () => {
      if (started || done.current) return;
      started = true;
      SplashScreen.hideAsync().catch(() => {});
      player.play();
      playTimer = setTimeout(finish, MAX_PLAY_MS);
    };
    const status = player.addListener('statusChange', ({ status: s }) => {
      if (s === 'readyToPlay') start();
      else if (s === 'error') retry();
    });
    const ended = player.addListener('playToEnd', finish);
    function retry() {
      if (started || done.current) return;
      if (retries >= MAX_RETRIES) return finish();
      retries++;
      player.replace(VIDEO);
    }
    if (player.status === 'readyToPlay') start();
    else if (player.status === 'error') retry();
    return () => {
      status.remove();
      ended.remove();
      clearTimeout(playTimer);
      SplashScreen.hideAsync().catch(() => {});
    };
  }, [player]);

  return (
    <View
      style={{ flex: 1, backgroundColor: SPLASH_GREEN }}
      accessible
      accessibilityLabel={t("KumustaCheck is starting")}
    >
      <StatusBar style="light" />
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: band + 2, backgroundColor: '#256b2b', backgroundImage: TOP_BAND }} />
      <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: band + 2, backgroundColor: '#1f6223', backgroundImage: BOTTOM_BAND }} />
      <VideoView
        player={player}
        style={{
          position: 'absolute',
          top: band,
          left: 0,
          right: 0,
          height: videoHeight,
          backgroundColor: SPLASH_GREEN,
        }}
        contentFit="cover"
        nativeControls={false}
        surfaceType="textureView"
        allowsPictureInPicture={false}
      />
      {finished && (
        // The intro is over but the app is still getting ready.
        <View style={{ position: 'absolute', bottom: 72, left: 0, right: 0, alignItems: 'center', gap: space.sm }}>
          <ActivityIndicator size="large" color={colors.white} />
          {label ? <Text style={{ fontSize: font.small, color: colors.white }}>{label}</Text> : null}
        </View>
      )}
    </View>
  );
}
