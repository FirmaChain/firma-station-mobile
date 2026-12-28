import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PLACEHOLDER_FOR_PASSWORD, TRANSACTION_AUTH_TEXT, UNLOCK_AUTH_TEXT } from '@/constants/common';
import { BgColor, DisableColor, Lato, PointColor, TextCatTitleColor, WhiteColor } from '@/constants/theme';
import { useAppSelector } from '@/redux/hooks';
import { easeInAndOutAnim } from '@/util/animation';
import { confirmViaBioAuth } from '@/util/bioAuth';
import { wait } from '@/util/common';
import { ScreenHeight } from '@/util/getScreenSize';
import { decrypt, keyEncrypt } from '@/util/keystore';
import { getChain } from '@/util/secureKeyChain';
import { WalletNameValidationCheck } from '@/util/validationCheck';
import { getPasswordViaBioAuth, getUseBioAuth } from '@/util/wallet';
import { debounce } from 'es-toolkit';
import { Animated, Keyboard, KeyboardEvent, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Toast from 'react-native-toast-message';

import ArrowButton from '../button/arrowButton';
import { ForwardArrow, LockIcon, SendIcon, SquareIcon } from '../icon/icon';
import InputSetVertical from '../input/inputSetVertical';
import CustomModal from './customModal';

interface IProps {
    type: string;
    open: boolean;
    setOpenModal: (value: boolean) => void;
    validationHandler: (password: string) => void;
    handleShow?: () => void;
}

const ValidationModal = ({ type, open, setOpenModal, validationHandler }: IProps) => {
    const { name: walletName } = useAppSelector((state) => state.wallet);
    const { appState, isBioAuthInProgress } = useAppSelector((state) => state.common);

    const insets = useSafeAreaInsets();

    const screenHeight = ScreenHeight();
    const [contentPosition, setContentPosition] = useState(0);
    const [keyboardHeight, setKeyboardHeight] = useState(0);

    const [password, setPassword] = useState('');
    const [active, setActive] = useState(false);
    const [dimActive, setDimActive] = useState(true);
    const [useBio, setUseBio] = useState(false);
    const validationRequestIdRef = useRef(0);

    const [backbuttonLock, setBackbuttonLock] = useState(true);

    const contentPaddingBottom = useMemo(() => {
        if (contentPosition !== 0 && keyboardHeight !== 0) {
            if (screenHeight - (contentPosition + keyboardHeight) < 0) {
                return Math.abs(screenHeight - (contentPosition + keyboardHeight));
            }
        }

        return 0;
    }, [contentPosition, keyboardHeight, screenHeight]);

    const titleText = useMemo(() => {
        if (type === 'transaction') return TRANSACTION_AUTH_TEXT;
        return UNLOCK_AUTH_TEXT;
    }, [type]);

    const renderIcon = () => {
        switch (type) {
            case 'transaction':
                return <SendIcon size={80} color={WhiteColor} />;
            case 'lock':
                return <LockIcon size={80} color={WhiteColor} />;
        }
    };

    const getUseBioAuthState = async () => {
        const result = await getUseBioAuth(walletName);
        setDimActive(result);
        setUseBio(result);
        handleBackbuttonLockByUseBio(result);
    };

    const handleBackbuttonLockByUseBio = (useBio: boolean) => {
        if (useBio) {
            wait(600).then(() => {
                handleValidation(useBio);
                wait(100).then(() => {
                    if (type === 'transaction') {
                        setBackbuttonLock(false);
                    }
                });
            });
        } else {
            if (type === 'transaction') {
                setBackbuttonLock(false);
            }
        }
    };

    const handleModal = (open: boolean) => {
        setOpenModal(open);
    };

    const validatePassword = useMemo(
        () =>
            debounce(async (val: string, requestId: number) => {
                try {
                    const nameCheck = await WalletNameValidationCheck(walletName);
                    if (!nameCheck) {
                        return;
                    }

                    const key: string = keyEncrypt(walletName, val);
                    try {
                        const result = await getChain(walletName);
                        if (requestId !== validationRequestIdRef.current) {
                            return;
                        }

                        if (result) {
                            const w = await decrypt(result.password, key);
                            if (requestId !== validationRequestIdRef.current) return;
                            setActive(w !== '');
                        }
                    } catch (error) {
                        if (requestId !== validationRequestIdRef.current) {
                            return;
                        }

                        console.log(error);
                        setActive(false);
                    }
                } catch (error) {
                    if (requestId !== validationRequestIdRef.current) {
                        return;
                    }

                    console.log(error);
                    setActive(false);
                }
            }, 250),
        [walletName]
    );

    const handleInputChange = (val: string) => {
        setPassword(val);
        setActive(false);

        if (val.length < 10) {
            validationRequestIdRef.current += 1;
            return;
        }

        const requestId = ++validationRequestIdRef.current;
        validatePassword(val, requestId);
    };

    const isProcessing = useRef(false);
    const handleValidation = async (viaBioAuth: boolean) => {
        if (isProcessing.current) return;
        isProcessing.current = true;
        try {

            let passwordFromBio = '';
            if (viaBioAuth) {
                const auth = await confirmViaBioAuth();
                if (auth) {
                    passwordFromBio = await getPasswordViaBioAuth();
                } else {
                    easeInAndOutAnim();
                    setDimActive(false);
                    return;
                }
            }
            const validatedPassword = active ? password : '';
            const result = viaBioAuth ? passwordFromBio : validatedPassword;
            validationHandler(result);
            if (type === 'transaction') {
                handleModal(false);
            }
        } catch (error) {
            Toast.show({
                type: 'error',
                text1: String(error)
            });
            handleModal(false);
        } finally {
            isProcessing.current = false;
        }
    };

    const onKeyboardDidShow = (event: KeyboardEvent) => {
        setKeyboardHeight(event.endCoordinates.height);
    };

    const onKeyboardDidHide = () => {
        setKeyboardHeight(0);
    };

    const initValues = () => {
        setPassword('');
        setDimActive(true);
        setActive(false);
        setUseBio(false);
        setBackbuttonLock(true);
    };

    useEffect(() => {
        if (open) {
            getUseBioAuthState();
        } else {
            initValues();
        }
    }, [open]);

    useEffect(() => {
        validationRequestIdRef.current += 1;
        validatePassword.cancel();
        setPassword('');
        setActive(false);
    }, [walletName, validatePassword]);

    useEffect(() => {
        if (appState === 'background') {
            if (type === 'transaction') {
                handleModal(false);
            }
        }

        if (appState === 'active' && isBioAuthInProgress === false) {
            if (type === 'lock') {
                handleValidation(useBio);
            }
        }
    }, [appState]);

    useEffect(() => {
        const showSubscription = Keyboard.addListener('keyboardWillShow', onKeyboardDidShow);
        const hideSubscription = Keyboard.addListener('keyboardWillHide', onKeyboardDidHide);
        return () => {
            validationRequestIdRef.current += 1;
            validatePassword.cancel();
            showSubscription.remove();
            hideSubscription.remove();
        };
    }, []);

    return (
        <CustomModal
            visible={open}
            fade={true}
            bgColor={BgColor}
            lockBackButton={backbuttonLock}
            keyboardAvoiding={false}
            handleOpen={handleModal}
        >
            <Pressable
                style={[styles.container, { paddingTop: insets.top }]}
                onPress={() => {
                    Keyboard.dismiss();
                }}
            >
                <View
                    style={[
                        styles.backArrowButton,
                        {
                            top: insets.top + 2,
                            display: type === 'transaction' ? (backbuttonLock ? 'none' : 'flex') : 'none'
                        }
                    ]}
                >
                    <ArrowButton onPressEvent={() => handleModal(false)} />
                </View>
                <Animated.View
                    style={[styles.textBox, { paddingBottom: contentPaddingBottom }]}
                    onLayout={(event) => {
                        const { y, height } = event.nativeEvent.layout;
                        if (dimActive === false) {
                            setContentPosition(y + height);
                        } else {
                            setContentPosition(0);
                        }
                    }}
                >
                    <View style={{ alignItems: 'center' }}>
                        {renderIcon()}
                        <Text style={[styles.title, { fontWeight: 'bold' }]}>{titleText}</Text>
                        <View style={[styles.passwordBox, { height: dimActive ? 0 : 'auto' }]}>
                            {dimActive === false && (
                                <>
                                    <View style={{ flex: 1 }}>
                                        <InputSetVertical
                                            title={'Password'}
                                            value={''}
                                            validation={true}
                                            secure={true}
                                            placeholder={PLACEHOLDER_FOR_PASSWORD}
                                            onChangeEvent={handleInputChange}
                                        />
                                    </View>
                                    <TouchableOpacity
                                        style={styles.confirmButton}
                                        disabled={active === false}
                                        onPress={() => handleValidation(false)}
                                    >
                                        <SquareIcon size={58} color={active ? PointColor : DisableColor} />
                                        <View style={styles.buttonArrow}>
                                            <ForwardArrow size={25} color={active ? WhiteColor : BgColor} />
                                        </View>
                                    </TouchableOpacity>
                                </>
                            )}
                        </View>
                    </View>
                </Animated.View>
            </Pressable>
        </CustomModal>
    );
};

const styles = StyleSheet.create({
    container: {
        width: '100%',
        height: '100%',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: BgColor
        // paddingTop: insets. || 0,
        // position: 'relative'
    },
    // dim: {
    //   width: '100%',
    //   height: '100%',
    //   position: 'absolute',
    //   backgroundColor: '#000000',
    //   opacity: Platform.select({ android: 0, ios: 0.5 }),
    //   top: 0,
    //   left: 0,
    //   bottom: 0,
    // },
    textBox: {
        justifyContent: 'center',
        alignItems: 'center'
    },
    title: {
        fontFamily: Lato,
        fontSize: 18,
        textAlign: 'center',
        color: TextCatTitleColor,
        marginTop: 35,
        marginBottom: 20
    },
    passwordBox: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'center',
        paddingHorizontal: 20
    },
    backArrowButton: {
        position: 'absolute',
        left: 0
    },
    confirmButton: {
        marginLeft: 2,
        marginBottom: 6
    },
    buttonArrow: {
        position: 'absolute',
        width: 25,
        height: 25,
        top: 16.5,
        left: 16.5
    }
});

export default ValidationModal;
