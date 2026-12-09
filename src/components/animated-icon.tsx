import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated as NativeAnimated, Dimensions, Easing as NativeEasing, Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';

const INITIAL_SCALE_FACTOR = Dimensions.get('screen').height / 90;
const DURATION = 600;

export function AnimatedSplashOverlay() {
  const didHideNativeSplash = useRef(false);
  const [visible, setVisible] = useState(true);
  const progress = useMemo(() => new NativeAnimated.Value(0), []);

  useEffect(() => {
    let didFinish = false;
    const finish = () => {
      if (didFinish) return;
      didFinish = true;
      setVisible(false);
    };
    const fallback = setTimeout(finish, 5600);
    const animation = NativeAnimated.timing(progress, {
      toValue: 1,
      duration: 4800,
      easing: NativeEasing.linear,
      // The native driver is not implemented consistently by React Native Web.
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start(({ finished }) => {
      if (finished) finish();
    });
    return () => { clearTimeout(fallback); animation.stop(); };
  }, [progress]);

  if (!visible) return null;

  const phase = progress.interpolate({ inputRange: [0, 2 / 3, 1], outputRange: [0, 1, 1] });
  const portal = progress.interpolate({ inputRange: [0, 2 / 3, 0.74, 1], outputRange: [0, 0, 0, 1] });
  const overlayOpacity = portal.interpolate({ inputRange: [0, 0.9, 1], outputRange: [1, 1, 0] });
  const dotOpacity = phase.interpolate({ inputRange: [0, 0.04, 0.09, 0.82, 0.9, 0.94, 1], outputRange: [1, 1, 0, 0, 0, 1, 1] });
  const phaseDotScale = phase.interpolate({ inputRange: [0, 0.04, 0.09, 0.9, 0.94, 1], outputRange: [1, 1, 0, 0, 1.1, 1.2] });
  const portalScale = portal.interpolate({ inputRange: [0, 0.55, 0.75, 0.9, 1], outputRange: [1, 1.2, 20, 100, 190] });
  const dotScale = NativeAnimated.multiply(phaseDotScale, portalScale);
  const dotRotation = portal.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '1080deg'] });
  const circleOpacity = phase.interpolate({ inputRange: [0, 0.04, 0.1, 0.14, 0.18, 0.78, 0.82, 0.88, 0.94, 0.98, 1], outputRange: [0, 0, 1, 1, 0, 0, 0, 1, 1, 0, 0] });
  const circleScale = phase.interpolate({ inputRange: [0, 0.04, 0.1, 0.14, 0.18, 0.78, 0.82, 0.88, 0.94, 0.98, 1], outputRange: [0, 0, 0.6, 1.1, 0, 0, 0, 0.5, 1, 0, 0] });

  const logo = (
    <View style={styles.brandLockup}>
      <View style={styles.nMark}>
        <Text style={styles.nLetter}>n</Text>
        <View style={styles.dotContainer}>
          <NativeAnimated.View style={[styles.dot, { opacity: dotOpacity, transform: [{ scale: dotScale }, { rotate: dotRotation }] }]} />
          <NativeAnimated.View style={[styles.circle, { opacity: circleOpacity, transform: [{ scale: circleScale }] }]} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => <OrbitStroke key={angle} angle={angle} progress={phase} />)}
        </View>
      </View>
      <Text style={styles.wordmark}>nutra<Text style={styles.wordmarkDot}>.</Text></Text>
    </View>
  );

  return (
    <NativeAnimated.View
      onLayout={() => {
        if (Platform.OS === 'web' || didHideNativeSplash.current) return;
        didHideNativeSplash.current = true;
        void SplashScreen.hideAsync();
      }}
      style={[styles.splashOverlay, { opacity: overlayOpacity }]}>
      {logo}
    </NativeAnimated.View>
  );
}

function OrbitStroke({ angle, progress }: { angle: number; progress: NativeAnimated.AnimatedInterpolation<number> }) {
  const orbitTimes = [0, 0.12, 0.18, 0.225, 0.27, 0.315, 0.36, 0.405, 0.45, 0.495, 0.54, 0.585, 0.63, 0.675, 0.72, 0.82, 1];
  const orbitAngles = [0, 0, 0, 45, 90, 135, 180, 225, 270, 315, 360, 360, 360, 360, 360, 360, 360];
  const positions = orbitAngles.map((rotation, index) => index < 2 || index > 14 ? 0 : 17 * Math.cos((angle + rotation) * Math.PI / 180));
  const verticalPositions = orbitAngles.map((rotation, index) => index < 2 || index > 14 ? 0 : 17 * Math.sin((angle + rotation) * Math.PI / 180));
  const translateX = progress.interpolate({ inputRange: orbitTimes, outputRange: positions });
  const translateY = progress.interpolate({ inputRange: orbitTimes, outputRange: verticalPositions });
  const rotation = progress.interpolate({ inputRange: orbitTimes, outputRange: orbitAngles.map((degrees) => `${angle + degrees + 180}deg`) });
  const opacity = progress.interpolate({ inputRange: [0, 0.12, 0.16, 0.18, 0.72, 0.78, 0.82, 1], outputRange: [0, 0, 0, 1, 1, 0, 0, 0] });
  return (
    <NativeAnimated.View
      style={[
        styles.orbitPosition,
        {
          opacity,
          transform: [{ translateX }, { translateY }],
        },
      ]}>
      <NativeAnimated.View style={[styles.orbitStroke, { transform: [{ rotate: rotation }] }]} />
    </NativeAnimated.View>
  );
}

const keyframe = new Keyframe({
  0: {
    transform: [{ scale: INITIAL_SCALE_FACTOR }],
  },
  100: {
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const logoKeyframe = new Keyframe({
  0: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
  },
  40: {
    transform: [{ scale: 1.3 }],
    opacity: 0,
    easing: Easing.elastic(0.7),
  },
  100: {
    opacity: 1,
    transform: [{ scale: 1 }],
    easing: Easing.elastic(0.7),
  },
});

const glowKeyframe = new Keyframe({
  0: {
    transform: [{ rotateZ: '0deg' }],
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

      <Animated.View entering={keyframe.duration(DURATION)} style={styles.background} />
      <Animated.View style={styles.imageContainer} entering={logoKeyframe.duration(DURATION)}>
        <Image style={styles.image} source={require('@/assets/images/expo-logo.png')} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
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
    zIndex: 100,
  },
  image: {
    width: 76,
    height: 71,
  },
  background: {
    borderRadius: 40,
    experimental_backgroundImage: `linear-gradient(180deg, #3C9FFE, #0274DF)`,
    width: 128,
    height: 128,
    position: 'absolute',
  },
  splashOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#10110F',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
  brandLockup: {
    alignItems: 'center',
  },
  nMark: {
    width: 230,
    height: 184,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  nLetter: {
    color: '#F1F2EB',
    fontSize: 172,
    lineHeight: 184,
    fontWeight: '800',
    includeFontPadding: false,
  },
  dotContainer: {
    width: 44,
    height: 44,
    marginLeft: -2,
    marginBottom: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#B7F34A' },
  circle: {
    position: 'absolute',
    left: 13,
    top: 13,
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#B7F34A',
  },
  orbitPosition: {
    position: 'absolute',
    left: 17,
    top: 20,
    width: 10,
    height: 3,
  },
  orbitStroke: {
    width: 10,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#DFFF70',
  },
  wordmark: {
    marginTop: 10,
    color: '#F1F2EB',
    fontSize: 22,
    letterSpacing: 1.2,
    fontWeight: '700',
  },
  wordmarkDot: {
    color: '#B7F34A',
  },
});
