import React, { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { TextCatTitleColor, WhiteColor } from '@/constants/theme';
import { CommonActions } from '@/redux/actions';
import { useAppSelector } from '@/redux/hooks';
import { fadeIn, fadeOut } from '@/util/animation';
import { useFocusEffect } from '@react-navigation/native';
import {
    Animated,
    NativeScrollEvent,
    NativeSyntheticEvent,
    RefreshControl,
    ScrollView,
    ScrollViewInstance,
    StyleSheet,
    TouchableOpacity,
    View
} from 'react-native';

import { ScrollToTop } from '../icon/icon';

interface IProps {
    scrollEndFunc?: (evt: NativeSyntheticEvent<NativeScrollEvent>) => void;
    refreshFunc: () => void | Promise<void>;
    background?: string;
    scrollToTop?: boolean;
    toTopButton?: boolean;
    children: ReactNode;
}

const RefreshScrollView = ({
    scrollEndFunc,
    refreshFunc,
    background = 'transparent',
    scrollToTop = false,
    toTopButton = false,
    children
}: IProps) => {
    const { scrollToTop: commonScrollToTop } = useAppSelector((state) => state.common);
    const [refreshing, setRefreshing] = useState(false);
    const scrollRef = useRef<ScrollViewInstance>(null);
    const inFlight = useRef(false);
    const mounted = useRef(true);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const [activeButton, setActiveButton] = useState(false);
    const fadeAnim = useRef(new Animated.Value(0)).current;

    const onRefresh = async () => {
        if (inFlight.current) return;
        inFlight.current = true;
        setRefreshing(true);
        try {
            await refreshFunc();
        } catch (error) {
            console.log(error);
        } finally {
            inFlight.current = false;
            if (mounted.current) setRefreshing(false);
        }
    };

    //   const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    //     // if(Platform.OS === "android"){
    //     //     if(event.nativeEvent.contentOffset.y >= 300){
    //     //         setActiveButton(true);
    //     //     } else {
    //     //         setActiveButton(false);
    //     //     }
    //     // }
    //   };

    const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        if (scrollEndFunc) scrollEndFunc(event);
    };

    const handleScrollToTop = (animated: boolean) => {
        scrollRef.current?.scrollTo({ y: 0, animated: animated });
        CommonActions.handleScrollToTop(false);
    };

    useEffect(() => {
        if (activeButton) {
            fadeIn(Animated, fadeAnim, 300);
        } else {
            fadeOut(Animated, fadeAnim, 300);
        }
    }, [activeButton]);

    useEffect(() => {
        if (commonScrollToTop) {
            handleScrollToTop(true);
        }
    }, [commonScrollToTop]);

    useFocusEffect(
        useCallback(() => {
            if (scrollToTop) {
                handleScrollToTop(false);
            }
        }, [scrollToTop])
    );

    return (
        <View style={{ flex: 1 }}>
            <ScrollView
                ref={scrollRef}
                scrollEventThrottle={16}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ flexGrow: 1 }}
                onScroll={(event: NativeSyntheticEvent<NativeScrollEvent>) => onScrollEnd(event)}
                // onScroll={(event:NativeSyntheticEvent<NativeScrollEvent>) => onScroll(event)}
                refreshControl={
                    <RefreshControl
                        tintColor={WhiteColor}
                        style={{ backgroundColor: background }}
                        refreshing={refreshing}
                        enabled={true}
                        onRefresh={onRefresh}
                    />
                }
            >
                <View style={{ flex: 1, position: 'relative', paddingBottom: toTopButton ? 40 : 0 }}>{children}</View>
            </ScrollView>
            {toTopButton && (
                <Animated.View style={[styles.buttonBox, { transform: [{ scale: fadeAnim }] }]}>
                    <TouchableOpacity hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} onPress={() => handleScrollToTop(true)}>
                        <ScrollToTop size={40} color={TextCatTitleColor} />
                    </TouchableOpacity>
                </Animated.View>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    buttonBox: {
        alignItems: 'center',
        position: 'absolute',
        bottom: 20,
        left: '50%',
        marginLeft: -20
    }
});

export default RefreshScrollView;
