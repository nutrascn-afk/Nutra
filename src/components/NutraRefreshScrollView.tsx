import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, RefreshControl, ScrollView, StyleSheet, Text, View, type ScrollViewProps } from 'react-native';

type Props = ScrollViewProps & {
  onRefresh: () => void | Promise<void>;
  children: ReactNode;
};

export function NutraRefreshScrollView({ onRefresh, children, refreshControl, ...props }: Props) {
  const [refreshing, setRefreshing] = useState(false);
  const [transition] = useState(() => new Animated.Value(0));
  const [phase] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!refreshing) return;
    phase.setValue(0);
    const animation = Animated.loop(Animated.timing(phase, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true }));
    animation.start();
    Animated.timing(transition, { toValue: 1, duration: 180, useNativeDriver: false }).start();
    return () => animation.stop();
  }, [refreshing, phase, transition]);

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    const startedAt = Date.now();
    try { await onRefresh(); } catch { /* Keep the refresh gesture responsive if a screen refresh fails. */ } finally {
      const remaining = Math.max(0, 1200 - (Date.now() - startedAt));
      setTimeout(() => {
        Animated.timing(transition, { toValue: 0, duration: 180, useNativeDriver: false }).start(() => setRefreshing(false));
      }, remaining);
    }
  }, [onRefresh, refreshing, transition]);

  const height = transition.interpolate({ inputRange: [0, 1], outputRange: [0, 72] });
  const dotOpacity = phase.interpolate({ inputRange: [0, 0.04, 0.09, 0.82, 0.9, 0.94, 1], outputRange: [1, 1, 0, 0, 0, 1, 1] });
  const dotScale = phase.interpolate({ inputRange: [0, 0.04, 0.09, 0.9, 0.94, 1], outputRange: [1, 1, 0, 0, 1.1, 1.2] });
  const circleOpacity = phase.interpolate({ inputRange: [0, 0.04, 0.1, 0.14, 0.18, 0.78, 0.82, 0.88, 0.94, 0.98, 1], outputRange: [0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0] });
  const circleScale = phase.interpolate({ inputRange: [0, 0.04, 0.1, 0.14, 0.18, 0.78, 0.82, 0.88, 0.94, 0.98, 1], outputRange: [0, 0, 0.6, 1.1, 0, 0, 0, 0.5, 1, 0, 0] });

  return (
    <ScrollView
      {...props}
      refreshControl={refreshControl || <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor="transparent" colors={['transparent']} progressBackgroundColor="#171815" />}
    >
      <Animated.View accessibilityLabel={refreshing ? 'Actualizando' : undefined} style={[styles.header, { height }]}>
        <View style={styles.mark}>
          <Animated.View style={[styles.dot, { opacity: dotOpacity, transform: [{ scale: dotScale }] }]} />
          <Animated.View style={[styles.circle, { opacity: circleOpacity, transform: [{ scale: circleScale }] }]} />
          {Array.from({ length: 8 }, (_, index) => <RefreshRay key={index} angle={index * 45} progress={phase} />)}
        </View>
        <Text style={styles.label}>ACTUALIZANDO</Text>
      </Animated.View>
      {children}
    </ScrollView>
  );
}

const orbitTimes = [0, 0.12, 0.18, 0.225, 0.27, 0.315, 0.36, 0.405, 0.45, 0.495, 0.54, 0.585, 0.63, 0.675, 0.72, 0.82, 1];
const orbitAngles = [0, 0, 0, 45, 90, 135, 180, 225, 270, 315, 360, 360, 360, 360, 360, 360, 360];

function RefreshRay({ angle, progress }: { angle: number; progress: Animated.Value }) {
  const positions = orbitAngles.map((rotation, index) => index < 2 || index > 14 ? 0 : 17 * Math.cos((angle + rotation) * Math.PI / 180));
  const verticalPositions = orbitAngles.map((rotation, index) => index < 2 || index > 14 ? 0 : 17 * Math.sin((angle + rotation) * Math.PI / 180));
  const x = progress.interpolate({ inputRange: orbitTimes, outputRange: positions });
  const y = progress.interpolate({ inputRange: orbitTimes, outputRange: verticalPositions });
  const rotation = progress.interpolate({ inputRange: orbitTimes, outputRange: orbitAngles.map((degrees) => `${angle + degrees + 180}deg`) });
  const opacity = progress.interpolate({ inputRange: [0, 0.12, 0.16, 0.18, 0.72, 0.78, 0.82, 1], outputRange: [0, 0, 0, 1, 1, 0, 0, 0] });
  return <Animated.View style={[styles.rayPosition, { opacity, transform: [{ translateX: x }, { translateY: y }] }]}><Animated.View style={[styles.ray, { transform: [{ rotate: rotation }] }]} /></Animated.View>;
}

const styles = StyleSheet.create({
  header: { alignItems: 'center', justifyContent: 'flex-start', paddingTop: 2, overflow: 'hidden', gap: 5 },
  mark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  rayPosition: { position: 'absolute', left: 17, top: 20, width: 10, height: 3 },
  ray: { width: 10, height: 3, borderRadius: 2, backgroundColor: '#DFFF70' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#B7F34A' },
  circle: { position: 'absolute', left: 13, top: 13, width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#B7F34A' },
  label: { color: '#92958A', fontSize: 8, fontWeight: '700', letterSpacing: 1.2 },
});
