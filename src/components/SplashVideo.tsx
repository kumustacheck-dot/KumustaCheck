import { useEffect, useRef } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useVideoPlayer, VideoView } from 'expo-video';
import { colors, font, space } from '../lib/theme';

const VIDEO = require('../../assets/videos/KumustaCheck_Splash_4s.mp4');

/** Same green as the video and the native splash, so there is no flash between them. */
export const SPLASH_GREEN = '#2E7D32';

/** Show the video slightly smaller than full-screen "cover", so less of it is cropped. */
const VIDEO_SCALE = 0.9;
/**
 * Fills the space around the scaled-down video. The video's own background is a
 * green with darker edges (sampled: top #28722d, middle #2f7e33, bottom #226627),
 * so the gap blends in instead of showing a frame.
 */
const EDGE_GRADIENT = 'linear-gradient(180deg, #28722d 0%, #2f7e33 50%, #226627 100%)';

/** Never keep anyone waiting on the intro longer than this, even if the video stalls. */
const MAX_INTRO_MS = 5000;

/**
 * The opening screen: the 4-second KumustaCheck video, played once, muted,
 * filling the screen. Calls onFinish when the video ends, fails to load, or
 * after MAX_INTRO_MS at most. If the app is still loading after that (e.g.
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

  useEffect(() => {
    const finish = () => {
      if (done.current) return;
      done.current = true;
      SplashScreen.hideAsync().catch(() => {});
      onFinishRef.current();
    };
    // Hand over from the native splash only once the first frame can show.
    const status = player.addListener('statusChange', ({ status: s }) => {
      if (s === 'readyToPlay') {
        SplashScreen.hideAsync().catch(() => {});
        player.play();
      } else if (s === 'error') {
        finish();
      }
    });
    const ended = player.addListener('playToEnd', finish);
    const timer = setTimeout(finish, MAX_INTRO_MS);
    if (player.status === 'readyToPlay') {
      SplashScreen.hideAsync().catch(() => {});
      player.play();
    } else if (player.status === 'error') {
      finish();
    }
    return () => {
      status.remove();
      ended.remove();
      clearTimeout(timer);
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
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          backgroundColor: SPLASH_GREEN,
          transform: [{ scale: VIDEO_SCALE }],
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
