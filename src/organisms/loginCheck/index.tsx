import React, { useEffect, useRef, useState } from 'react';
import { CRYPTO_MIGRATION_DESCRIPTION, CRYPTO_MIGRATION_TITLE, LOGIN_DESCRIPTION } from '@/constants/common';
import { BgColor, Lato, TextCatTitleColor } from '@/constants/theme';
import { Screens, StackParamList } from '@/navigators/appRoutes';
import { CommonActions, WalletActions } from '@/redux/actions';
import { useAppSelector } from '@/redux/hooks';
import { easeInAndOutAnim, fadeIn } from '@/util/animation';
import { confirmViaBioAuth } from '@/util/bioAuth';
import { wait, waitForNextFrame } from '@/util/common';
import { removeAllData } from '@/util/detect';
import { getAddressFromRecoverValue } from '@/util/firma';
import {
    getAutoLoginTimestamp,
    getPasswordViaBioAuth,
    getRecoverValueWithMeta,
    getUseBioAuth,
    getWalletWithAutoLoginInfo,
    migrateRecoverValueToV2,
    removeEncryptPasswordByTimestamp,
    removePasswordViaBioAuthByTimestamp,
    removeWalletWithAutoLogin,
    setBioAuth,
    setEncryptPassword,
    setWalletWithAutoLogin
} from '@/util/wallet';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { Alert, Animated, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TouchableOpacity } from 'react-native';
import Toast from 'react-native-toast-message';

import Button from '@/components/button/button';
import ViewContainer from '@/components/parts/containers/viewContainer';

import Description from '../welcome/description';
import InputBox from './inputBox';

type ScreenNavgationProps = StackNavigationProp<StackParamList, Screens.Welcome>;

const LoginCheck = () => {
    const navigation: ScreenNavgationProps = useNavigation();

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const fadeAnimEnterButton = useRef(new Animated.Value(0)).current;

    const { name: walletName } = useAppSelector((state) => state.wallet);
    const { maintenanceState, connect } = useAppSelector((state) => state.common);

    const Title: string = 'LOGIN';
    const Desc: string = LOGIN_DESCRIPTION;

    const [isKeyboardShown, setIsKeyboardShown] = useState(false);
    const [dimActive, setDimActive] = useState(true);
    const [useBio, setUseBio] = useState(false);
    const [loading, setLoading] = useState(true); // Get wallet information
    const [isLoginProgress, setIsLoginProgress] = useState(false); // Login progress

    const unlockPending = useRef(false);

    const finishLogin = () => {
        CommonActions.handleLoggedIn(true);
        navigateAfterLogin();
    };

    const handleLogin = async (_recoverValue: string, name: string, password: string) => {
        if (unlockPending.current) return;
        unlockPending.current = true;
        setIsLoginProgress(true);
        const loadingRequestId = CommonActions.beginLoadingProgress();

        try {
            await waitForNextFrame();
            const { recoverValue: resolvedRecoverValue, needsMigration } = await getRecoverValueWithMeta(name, password);
            if (resolvedRecoverValue === null) {
                throw new Error('Failed to decrypt wallet data.');
            }

            const adr = await getAddressFromRecoverValue(resolvedRecoverValue);
            if (adr) {
                const oldTimestamp = await getAutoLoginTimestamp();

                await setWalletWithAutoLogin(
                    JSON.stringify({
                        name: name,
                        address: adr
                    })
                );

                await setEncryptPassword(password);

                if (oldTimestamp) {
                    await removePasswordViaBioAuthByTimestamp(oldTimestamp);
                    await removeEncryptPasswordByTimestamp(oldTimestamp);
                }

                WalletActions.handleWalletName(name);
                WalletActions.handleWalletAddress(adr);

                await setBioAuth(name, password);

                if (needsMigration) {
                    try {
                        await migrateRecoverValueToV2(name, password, resolvedRecoverValue);
                    } catch (error) {
                        console.log(error);
                        Alert.alert(CRYPTO_MIGRATION_TITLE, CRYPTO_MIGRATION_DESCRIPTION);
                    }
                }

                finishLogin();
            }
        } catch (error) {
            console.log(error);
            Toast.show({
                type: 'error',
                text1: String(error)
            });
            setIsLoginProgress(false);
        } finally {
            unlockPending.current = false;
            setIsLoginProgress(false);
            CommonActions.endLoadingProgress(loadingRequestId);
        }
    };
    const handleLoginViaBioAuth = async () => {
        if (unlockPending.current) return;
        unlockPending.current = true;
        setIsLoginProgress(true);

        let loadingRequestId: string | null = null;

        try {
            let passwordFromBio = '';

            const auth = await confirmViaBioAuth();
            if (auth) {
                loadingRequestId = CommonActions.beginLoadingProgress();
                const result = await getPasswordViaBioAuth();
                passwordFromBio = result;
            } else {
                openSelectWallet();
                return;
            }

            const result = passwordFromBio;
            if (result !== '') {
                const { recoverValue, needsMigration } = await getRecoverValueWithMeta(walletName, result);
                if (recoverValue === null) {
                    throw new Error('Failed to decrypt wallet data.');
                }

                if (needsMigration) {
                    try {
                        await migrateRecoverValueToV2(walletName, result, recoverValue);
                    } catch (error) {
                        console.log(error);
                        Alert.alert(CRYPTO_MIGRATION_TITLE, CRYPTO_MIGRATION_DESCRIPTION);
                    }
                }

                finishLogin();
            } else {
                openSelectWallet();
            }
        } catch (error) {
            Toast.show({
                type: 'error',
                text1: String(error)
            });
        } finally {
            unlockPending.current = false;
            setIsLoginProgress(false);
            CommonActions.endLoadingProgress(loadingRequestId);
        }
    };

    const getUseBioAuthState = async () => {
        const useBio = await getUseBioAuth(walletName);
        return useBio;
    };

    const handleDisconnect = async () => {
        await removeWalletWithAutoLogin();
        CommonActions.handleLockStation(false);
        CommonActions.handleAppPausedTime('');
        navigation.reset({ routes: [{ name: Screens.Welcome }] });
    };

    const onKeyboardDidShow = () => {
        setIsKeyboardShown(true);
    };

    const onKeyboardDidHide = () => {
        setIsKeyboardShown(false);
    };

    const openSelectWallet = () => {
        easeInAndOutAnim();
        setDimActive(false);
        fadeIn(Animated, fadeAnim, 950);
    };

    const navigateAfterLogin = () => {
        const loadingRequestId = CommonActions.beginLoadingProgress();
        navigation.reset({ routes: [{ name: Screens.Home, params: { loadingRequestId } }] });
    };

    useEffect(() => {
        if (maintenanceState === false) {
            if (connect && loading === false) {
                if (walletName !== '') {
                    getUseBioAuthState().then((res) => {
                        setDimActive(res);
                        setUseBio(res);
                        wait(3000).then(() => fadeIn(Animated, fadeAnimEnterButton, 500));
                        if (res) {
                            handleLoginViaBioAuth();
                        }
                    });
                }
            }
        }
    }, [loading, connect, maintenanceState]);

    useEffect(() => {
        const showSubscription = Keyboard.addListener('keyboardWillShow', onKeyboardDidShow);
        const hideSubscription = Keyboard.addListener('keyboardWillHide', onKeyboardDidHide);

        // SplashScreen.hide();

        if (maintenanceState === false) {
            const getWalletForAutoLogin = async () => {
                try {
                    const parsed = await getWalletWithAutoLoginInfo();

                    if (parsed) {
                        WalletActions.handleWalletName(parsed.name);
                        WalletActions.handleWalletAddress(parsed.address);
                    } else {
                        handleDisconnect();
                    }
                } catch (error) {
                    console.log(error);
                } finally {
                    setLoading(false);
                }
            };

            // Check if the app is launched first
            AsyncStorage.getItem('alreadyLaunched').then((value) => {
                if (value == null) {
                    removeAllData().then(() => getWalletForAutoLogin());
                    AsyncStorage.setItem('alreadyLaunched', 'Launched');
                } else {
                    getWalletForAutoLogin();
                }
            });
        }

        return () => {
            showSubscription.remove();
            hideSubscription.remove();
        };
    }, [maintenanceState]);

    return (
        <ViewContainer bgColor={BgColor}>
            <KeyboardAvoidingView enabled={true} behavior={Platform.select({ android: undefined, ios: 'padding' })}>
                {walletName !== '' && (
                    <Pressable onPress={() => Keyboard.dismiss()}>
                        <Animated.View
                            style={[
                                styles.viewContainer,
                                {
                                    justifyContent: dimActive ? 'center' : 'space-between',
                                    paddingBottom: isKeyboardShown ? 20 : 0
                                }
                            ]}
                        >
                            {dimActive === false && (
                                <TouchableOpacity style={styles.disconnect} onPress={() => handleDisconnect()}>
                                    <Text style={styles.disconnectText}>Disconnect</Text>
                                </TouchableOpacity>
                            )}
                            <Description title={Title} desc={Desc} />
                            {dimActive && (
                                <Animated.View style={[styles.enterButtonBox, { opacity: fadeAnimEnterButton }]}>
                                    <Button title="Enter" active={true} onPressEvent={() => openSelectWallet()} />
                                </Animated.View>
                            )}
                            {dimActive === false && (
                                <InputBox
                                    walletName={walletName}
                                    useBio={useBio}
                                    fadeIn={fadeAnim}
                                    loginHandler={handleLogin}
                                    isLoginProgress={isLoginProgress}
                                />
                            )}
                        </Animated.View>
                    </Pressable>
                )}
            </KeyboardAvoidingView>
        </ViewContainer>
    );
};

const styles = StyleSheet.create({
    viewContainer: {
        height: '100%',
        alignItems: 'flex-end',
        justifyContent: 'space-between'
    },
    disconnect: {
        height: 25,
        justifyContent: 'center',
        alignItems: 'flex-end',
        paddingHorizontal: 20
    },
    disconnectText: {
        fontFamily: Lato,
        fontSize: 14,
        color: TextCatTitleColor
    },
    enterButtonBox: {
        position: 'absolute',
        bottom: 0,
        width: '100%',
        justifyContent: 'flex-end',
        paddingHorizontal: 20
    }
});

export default LoginCheck;
