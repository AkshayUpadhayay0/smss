import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

const INTRO_MS = 2000;

/**
 * The full-screen school picture shown at a cold start, over the app, after the native logo splash. The native splash is hidden only once the
 * picture has loaded, so there is no blank frame between them. `onShown` fires when the picture has been on screen for INTRO_MS; pass a stable function.
 */
export function IntroSplash({ onShown }: { onShown: () => void }) {
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!loaded) return;
    SplashScreen.hideAsync().catch(() => {});
    const timer = setTimeout(onShown, INTRO_MS);
    return () => clearTimeout(timer);
  }, [loaded, onShown]);

  return (
    <View style={styles.fill}>
      {/* contain, not cover: a tall phone would otherwise cut the sides of the picture. onLoadEnd also fires if it fails, so the app never waits on it. */}
      <Image source={require('../../assets/splash-icon.png')} style={styles.picture} resizeMode="contain" fadeDuration={0} onLoadEnd={() => setLoaded(true)} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, backgroundColor: '#FFFFFF' },
  picture: { width: '100%', height: '100%' },
});
