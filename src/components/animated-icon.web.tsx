import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, Keyframe, interpolate, useAnimatedStyle, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import classes from './animated-icon.module.css';
const DURATION = 300;

export function AnimatedSplashOverlay() {
  const [visible, setVisible] = useState(true);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, { duration: 4800, easing: Easing.linear }, (finished) => {
      'worklet';
      if (finished) scheduleOnRN(setVisible, false);
    });
  }, [progress, setVisible]);

  const phase = useDerivedValue(() => interpolate(progress.value, [0, 2 / 3, 1], [0, 1, 1]));
  const portal = useDerivedValue(() => interpolate(progress.value, [0, 2 / 3, 0.74, 1], [0, 0, 0, 1]));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: interpolate(portal.value, [0, 0.9, 1], [1, 1, 0]) }));
  const dotStyle = useAnimatedStyle(() => ({
    opacity: interpolate(phase.value, [0, 0.04, 0.09, 0.82, 0.9, 0.94, 1], [1, 1, 0, 0, 0, 1, 1]),
    transform: [
      { scale: interpolate(phase.value, [0, 0.04, 0.09, 0.9, 0.94, 1], [1, 1, 0, 0, 1.1, 1.2]) * interpolate(portal.value, [0, 0.55, 0.75, 0.9, 1], [1, 1.2, 20, 100, 190]) },
      { rotate: `${interpolate(portal.value, [0, 1], [0, 1080])}deg` },
    ],
  }));
  const circleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(phase.value, [0, 0.04, 0.1, 0.14, 0.18, 0.78, 0.82, 0.88, 0.94, 0.98, 1], [0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0]),
    transform: [{ scale: interpolate(phase.value, [0, 0.04, 0.1, 0.14, 0.18, 0.78, 0.82, 0.88, 0.94, 0.98, 1], [0, 0, 0.6, 1.1, 0, 0, 0, 0.5, 1, 0, 0]) }],
  }));

  if (!visible) return null;

  const logo = (
    <View style={styles.brandLockup}>
      <View style={styles.nMark}>
        <Text style={styles.nLetter}>n</Text>
        <View style={styles.dotContainer}>
          <Animated.View style={[styles.dot, dotStyle]} />
          <Animated.View style={[styles.circle, circleStyle]} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => <OrbitStroke key={angle} angle={angle} progress={phase} />)}
        </View>
      </View>
      <Text style={styles.wordmark}>nutra<Text style={styles.wordmarkDot}>.</Text></Text>
    </View>
  );

  return (
    <Animated.View style={[styles.splashOverlay, overlayStyle]}>
      {logo}
    </Animated.View>
  );
}

function OrbitStroke({ angle, progress }: { angle: number; progress: SharedValue<number> }) {
  const animatedStyle = useAnimatedStyle(() => {
    const expansion = interpolate(progress.value, [0, 0.12, 0.18, 0.72, 0.78, 0.82, 1], [0, 0, 17, 17, 0, 0, 0]);
    const rotation = interpolate(progress.value, [0, 0.18, 0.72, 0.82, 1], [0, 0, 360, 360, 360]);
    const radians = (angle + rotation) * Math.PI / 180;
    const opacity = interpolate(progress.value, [0, 0.12, 0.16, 0.18, 0.72, 0.78, 0.82, 1], [0, 0, 0, 1, 1, 0, 0, 0]);
    return {
      opacity,
      transform: [
        { translateX: Math.cos(radians) * expansion },
        { translateY: Math.sin(radians) * expansion },
      ],
    };
  });
  const rotationStyle = useAnimatedStyle(() => {
    const rotation = interpolate(progress.value, [0, 0.18, 0.72, 0.82, 1], [0, 0, 360, 360, 360]);
    return { transform: [{ rotate: `${angle + rotation + 180}deg` }] };
  });
  return (
    <Animated.View style={[styles.orbitPosition, animatedStyle]}>
      <Animated.View style={[styles.orbitStroke, rotationStyle]} />
    </Animated.View>
  );
}

const keyframe = new Keyframe({
  0: {
    transform: [{ scale: 0 }],
  },
  60: {
    transform: [{ scale: 1.2 }],
    easing: Easing.elastic(1.2),
  },
  100: {
    transform: [{ scale: 1 }],
    easing: Easing.elastic(1.2),
  },
});

const logoKeyframe = new Keyframe({
  0: {
    opacity: 0,
  },
  60: {
    transform: [{ scale: 1.2 }],
    opacity: 0,
    easing: Easing.elastic(1.2),
  },
  100: {
    transform: [{ scale: 1 }],
    opacity: 1,
    easing: Easing.elastic(1.2),
  },
});

const glowKeyframe = new Keyframe({
  0: {
    transform: [{ rotateZ: '-180deg' }, { scale: 0.8 }],
    opacity: 0,
  },
  [DURATION / 1000]: {
    transform: [{ rotateZ: '0deg' }, { scale: 1 }],
    opacity: 1,
    easing: Easing.elastic(0.7),
  },
  100: {
    transform: [{ rotateZ: '7200deg' }],
  },
});

export function AnimatedIcon() {
  return (
    <View style={styles.iconContainer}>
      <Animated.View entering={glowKeyframe.duration(60 * 1000 * 4)} style={styles.glow}>
        <Image style={styles.glow} source={require('@/assets/images/logo-glow.png')} />
      </Animated.View>

      <Animated.View style={styles.background} entering={keyframe.duration(DURATION)}>
        <div className={classes.expoLogoBackground} />
      </Animated.View>

      <Animated.View style={styles.imageContainer} entering={logoKeyframe.duration(DURATION)}>
        <Image style={styles.image} source={require('@/assets/images/expo-logo.png')} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#10110F',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  brandLockup: { alignItems: 'center' },
  nMark: { width: 230, height: 184, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end' },
  nLetter: { color: '#F1F2EB', fontSize: 172, lineHeight: 184, fontWeight: '800', includeFontPadding: false },
  dotContainer: { width: 44, height: 44, marginLeft: -2, marginBottom: 26, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#B7F34A' },
  circle: { position: 'absolute', left: 13, top: 13, width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: '#B7F34A' },
  orbitPosition: { position: 'absolute', left: 17, top: 20, width: 10, height: 3 },
  orbitStroke: { width: 10, height: 3, borderRadius: 2, backgroundColor: '#DFFF70' },
  wordmark: { marginTop: 10, color: '#F1F2EB', fontSize: 22, letterSpacing: 1.2, fontWeight: '700' },
  wordmarkDot: { color: '#B7F34A' },
  container: {
    alignItems: 'center',
    width: '100%',
    zIndex: 1000,
    position: 'absolute',
    top: 128 / 2 + 138,
  },
  imageContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  glow: {
    width: 201,
    height: 201,
    position: 'absolute',
  },
  iconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 128,
    height: 128,
  },
  image: {
    position: 'absolute',
    width: 76,
    height: 71,
  },
  background: {
    width: 128,
    height: 128,
    position: 'absolute',
  },
});
