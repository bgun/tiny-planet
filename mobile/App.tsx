import { useEffect, useRef, useState } from 'react';
import { Animated, ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { WebView } from 'react-native-webview';

const GAME_PORT = 5173;

/**
 * Where the game lives.
 * - EXPO_PUBLIC_GAME_URL overrides everything (e.g. a hosted build).
 * - Tunnel mode (`npm run dev:tunnel`): Metro proxies the game at /game/ on the tunnel host.
 * - Otherwise, reuse the LAN host Expo is served from and point at the Vite dev server.
 */
const resolveGameUrl = (): string | null => {
  const override = process.env.EXPO_PUBLIC_GAME_URL;
  if (override) return override;
  const hostUri = Constants.expoConfig?.hostUri; // e.g. "192.168.1.20:8081" or "abc-8081.exp.direct"
  if (hostUri && process.env.EXPO_PUBLIC_GAME_VIA_METRO) return `https://${hostUri}/game/`;
  const host = hostUri?.split(':')[0];
  return host ? `http://${host}:${GAME_PORT}` : null;
};

export default function App() {
  const url = resolveGameUrl();
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Native loading cover: the first frame of the page's planet video, with the same title and loading bar, until the
  // page's own splash has that video playing (or the game is ready), then it fades to reveal it.
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [splashGone, setSplashGone] = useState(false);
  const [handedOff, setHandedOff] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!ready && !handedOff) return;
    Animated.timing(fade, { toValue: 0, duration: 350, useNativeDriver: true }).start(() => setSplashGone(true));
  }, [ready, handedOff, fade]);

  const onMessage = (data: string) => {
    try {
      const msg = JSON.parse(data) as { type: string; value?: number };
      if (msg.type === 'splash') setHandedOff(true);
      if (msg.type === 'progress' && typeof msg.value === 'number') setProgress((p) => Math.max(p, msg.value!));
      if (msg.type === 'ready') {
        setProgress(1);
        setReady(true);
      }
    } catch {
      // Not one of ours.
    }
  };

  const retry = () => {
    setError(null);
    setProgress(0);
    setReady(false);
    setSplashGone(false);
    setHandedOff(false);
    fade.setValue(1);
    setReloadKey((k) => k + 1);
  };

  return (
    <View style={styles.container}>
      <StatusBar hidden />
      {url && !error ? (
        <WebView
          key={reloadKey}
          source={{ uri: url }}
          style={styles.webview}
          originWhitelist={['*']}
          bounces={false}
          scrollEnabled={false}
          overScrollMode="never"
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          webviewDebuggingEnabled
          onError={(e) => setError(e.nativeEvent.description)}
          onHttpError={(e) => setError(`HTTP ${e.nativeEvent.statusCode}`)}
          onLoadProgress={(e) => setProgress((p) => Math.max(p, e.nativeEvent.progress * 0.3))}
          onMessage={(e) => onMessage(e.nativeEvent.data)}
        />
      ) : (
        <View style={styles.center}>
          <Text style={styles.title}>Can't reach the game</Text>
          <Text style={styles.body}>{url ?? 'No game URL (set EXPO_PUBLIC_GAME_URL)'}</Text>
          {error && <Text style={styles.body}>{error}</Text>}
          <Text style={styles.body}>Is `npm run dev` (or `npm run dev:tunnel`) running in the repo root?</Text>
          <Pressable style={styles.button} onPress={retry}>
            <Text style={styles.buttonText}>Retry</Text>
          </Pressable>
        </View>
      )}
      {url && !error && !splashGone && (
        <Animated.View style={[styles.splash, { opacity: fade }]} pointerEvents={ready || handedOff ? 'none' : 'auto'}>
          <ImageBackground source={require('./assets/planet-reel.jpg')} resizeMode="cover" style={styles.splashImage}>
            <View style={styles.splashDim}>
              <Text style={styles.splashTitle}>tiny planet</Text>
              <View style={styles.bar}>
                <View style={[styles.barFill, { width: `${Math.round(progress * 100)}%` }]} />
              </View>
              <Text style={styles.splashLabel}>Loading…</Text>
            </View>
          </ImageBackground>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#05070d' },
  splash: { ...StyleSheet.absoluteFill, backgroundColor: '#05070d' },
  splashImage: { flex: 1 },
  // Matches the page's splash (index.html): the video dimmed a little, the title and bar centered over it.
  splashDim: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, backgroundColor: 'rgba(5, 7, 13, 0.45)' },
  splashTitle: {
    color: '#f1f5f9',
    fontSize: 48,
    fontWeight: '700',
    letterSpacing: -2.2,
    textShadowColor: 'rgba(0, 0, 0, 0.6)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 16,
  },
  bar: { width: 200, height: 6, borderRadius: 999, backgroundColor: '#1e293b', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999, backgroundColor: '#10b981' },
  splashLabel: { color: '#94a3b8', fontSize: 12 },
  webview: { flex: 1, backgroundColor: '#05070d' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { color: '#fff', fontSize: 20, fontWeight: '600' },
  body: { color: '#9aa4b2', fontSize: 14, textAlign: 'center' },
  button: { marginTop: 12, backgroundColor: '#3b82f6', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 },
  buttonText: { color: '#fff', fontWeight: '600' },
});
