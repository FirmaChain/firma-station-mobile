import { useEffect } from 'react';
import { BgColor, DividerColor } from '@/constants/theme';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
    cancelAnimation,
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withDelay,
    withRepeat,
    withSequence,
    withTiming
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

interface IProps {
    style?: ViewStyle;
    backgroundColor?: string;
    foregroundColor?: string;
    borderRadius?: number;
    animate?: boolean;
}

const SkeletonBox = ({ style, backgroundColor = BgColor, foregroundColor = DividerColor, borderRadius = 8, animate = true }: IProps) => {
    const width = useSharedValue(0);
    const progress = useSharedValue(-1);

    useEffect(() => {
        if (!animate) return;

        progress.value = -1;
        progress.value = withRepeat(
            withSequence(withTiming(1, { duration: 800, easing: Easing.linear }), withDelay(200, withTiming(-1, { duration: 0 }))),
            -1
        );
        return () => cancelAnimation(progress);
    }, [animate, progress]);

    const shimmerStyle = useAnimatedStyle(() => ({
        opacity: width.value > 0 ? 1 : 0,
        transform: [{ translateX: progress.value * width.value }]
    }));

    return (
        <View
            style={[styles.box, style, { backgroundColor, borderRadius }]}
            onLayout={(event) => {
                width.value = event.nativeEvent.layout.width;
            }}
        >
            {animate && (
                <Animated.View style={[StyleSheet.absoluteFill, shimmerStyle]}>
                    <Svg width="100%" height="100%">
                        <Defs>
                            <LinearGradient id="shimmer" x1="0%" y1="0%" x2="100%" y2="0%">
                                <Stop offset="0%" stopColor={backgroundColor} />
                                <Stop offset="50%" stopColor={foregroundColor} />
                                <Stop offset="100%" stopColor={backgroundColor} />
                            </LinearGradient>
                        </Defs>
                        <Rect width="100%" height="100%" fill="url(#shimmer)" />
                    </Svg>
                </Animated.View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    box: { width: '100%', height: '100%', overflow: 'hidden' }
});

export default SkeletonBox;
