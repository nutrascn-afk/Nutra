import { useMemo, useState } from 'react';
import { Animated, PanResponder, ScrollView, ScrollViewProps, StyleProp, View, ViewStyle } from 'react-native';

type Props = ScrollViewProps & { onSwipeDismiss: () => void; containerStyle?: StyleProp<ViewStyle> };
type ViewProps = { onSwipeDismiss: () => void; style?: StyleProp<ViewStyle>; children: React.ReactNode };

const handleHitAreaStyle = { width: '100%' as const, height: 40, alignItems: 'center' as const, justifyContent: 'center' as const };
const gripStyle = { width: 38, height: 4, borderRadius: 3, backgroundColor: '#777970' };

function useDismissPanResponder(offset: Animated.Value, onSwipeDismiss: () => void) {
  return useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_event, gesture) => gesture.dy > 8 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.2,
    onPanResponderMove: (_event, gesture) => { if (gesture.dy > Math.abs(gesture.dx) * 1.2) offset.setValue(Math.max(0, gesture.dy)); },
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dy > 65 || (gesture.dy > 20 && gesture.vy > 0.65)) Animated.timing(offset, { toValue: 620, duration: 190, useNativeDriver: true }).start(({ finished }) => { if (finished) onSwipeDismiss(); });
      else Animated.spring(offset, { toValue: 0, useNativeDriver: true, bounciness: 3 }).start();
    },
    onPanResponderTerminate: () => Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start(),
    onPanResponderTerminationRequest: () => false,
  }), [offset, onSwipeDismiss]);
}

export function SwipeDismissView({ onSwipeDismiss, style, children }: ViewProps) {
  const [offset] = useState(() => new Animated.Value(0));
  const responder = useDismissPanResponder(offset, onSwipeDismiss);
  return <Animated.View style={[style, { transform: [{ translateY: offset }] }]}>{children}<Animated.View {...responder.panHandlers} style={[handleHitAreaStyle, { width: 96, position: 'absolute', top: 0, alignSelf: 'center', zIndex: 2 }]}><View style={gripStyle} /></Animated.View></Animated.View>;
}

export function SwipeDismissScrollView({ onSwipeDismiss, children, containerStyle, ...props }: Props) {
  const [offset] = useState(() => new Animated.Value(0));
  const responder = useDismissPanResponder(offset, onSwipeDismiss);
  return <Animated.View style={[containerStyle, { transform: [{ translateY: offset }] }]}><ScrollView {...props} style={[{ flex: 1, width: '100%' }, props.style]} contentContainerStyle={[{ flexGrow: 1 }, props.contentContainerStyle]}><Animated.View {...responder.panHandlers} style={handleHitAreaStyle}><View style={gripStyle} /></Animated.View>{children}</ScrollView></Animated.View>;
}
