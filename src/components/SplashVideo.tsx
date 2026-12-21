import { useEffect, useRef } from 'react';
import { ActivityIndicator, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useVideoPlayer, VideoView } from 'expo-video';
import { colors, font, space } from '../lib/theme';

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
 * Fills the thin bands above and below the video. The video's background is a
 * green that darkens towards its top (#28722d) and bottom (#226627) edges, so
 * the bands match them instead of showing a frame.
 */
const EDGE_GRADIENT = 'linear-gradient(180deg, #28722d 0%, #28722d 8%, #2c7930 50%, #226627 92%, #226627 100%)';

/** If the video can't start within this long, skip it. */
const MAX_LOAD_MS = 5000;
/** Once it starts, never keep anyone longer than this (the video is 4 s). */
const MAX_PLAY_MS = 5000;

/**
 * The opening screen: the 4-second KumustaCheck video, played once, muted,
 * nearly filling the screen. Calls onFinish when the video ends, fails to
 * load, can't start within MAX_LOAD_MS, or MAX_PLAY_MS after it starts. If the app is still loading after that (e.g.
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

  useEffect(() => {
    let playTimer: ReturnType<typeof setTimeout> | undefined;
    let started = false;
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
      clearTimeout(loadTimer);
      SplashScreen.hideAsync().catch(() => {});
      player.play();
      playTimer = setTimeout(finish, MAX_PLAY_MS);
    };
    const status = player.addListener('statusChange', ({ status: s }) => {
      if (s === 'readyToPlay') start();
      else if (s === 'error') finish();
    });
    const ended = player.addListener('playToEnd', finish);
    const loadTimer = setTimeout(finish, MAX_LOAD_MS);
    if (player.status === 'readyToPlay') start();
    else if (player.status === 'error') finish();
    return () => {
      status.remove();
      ended.remove();
      clearTimeout(loadTimer);
      clearTimeout(playTimer);
      SplashScreen.hideAsync().catch(() => {});
    };
  }, [player]);

  return (
    <View
      style={{ flex: 1, backgroundColor: SPLASH_GREEN, backgroundImage: EDGE_GRADIENT }}
      accessible
      accessibilityLabel="KumustaCheck is starting"
    >
      <StatusBar style="light" />
      <VideoView
        player={player}
        style={{
          position: 'absolute',
          top: (height - videoHeight) / 2,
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
