import React, { Fragment, useCallback, useMemo, useRef, useState } from 'react';
import { CW_REMOVE_WARN_TEXT, CW721_NOT_EXIST, CW721_REMOVE_SUCCESS } from '@/constants/common';
import { ICON_CW_NFT_THUMBNAIL } from '@/constants/images';
import {
    BgColor,
    BorderColor,
    BoxColor,
    DarkGrayColor,
    FailedColor,
    Lato,
    PointLightColor,
    TextColor,
    TextDisableColor,
    TextGrayColor,
    TextWarnColor,
    WhiteColor
} from '@/constants/theme';
import { ICW721ContractState, useCWContext } from '@/context/cwContext';
import { Screens, StackParamList } from '@/navigators/appRoutes';
import { StorageActions } from '@/redux/actions';
import { useAppSelector } from '@/redux/hooks';
import { ICWContractsState } from '@/redux/types';
import { easeInAndOutCustomAnim, fadeIn, fadeOut } from '@/util/animation';
import { getCW721NftIdList, getCW721NFTImage } from '@/util/firma';
import { readQueue } from '@/util/readQueue';
import FastImage, { Source } from '@d11/react-native-fast-image';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Reanimated, { useAnimatedRef } from 'react-native-reanimated';
import Sortable, { type SortableGridDragEndCallback, type SortableGridRenderItem } from 'react-native-sortables';
import Toast from 'react-native-toast-message';

import { ForwardArrow, MenuIcon, RemoveIcon } from '@/components/icon/icon';

import DataSection from './common/dataSection';
import NoticeItem from './common/noticeItem';

type ScreenNavgationProps = StackNavigationProp<StackParamList, Screens.Assets>;

interface IProps {
    data: ICW721ContractState[];
    isEdit: boolean;
}

interface CW721ItemProps {
    item: ICW721ContractState;
    isLastItem: boolean;
    isEdit: boolean;
    fadeAnim: Animated.Value;
    animationState: { iconWidth: number; iconMargin: number };
    removeItemAddr: string;
    handleRemoveItemSelect: (address: string) => void;
    removeContract: (address: string) => void;
}

const CW721Item = ({
    item,
    isLastItem,
    isEdit,
    fadeAnim,
    animationState,
    removeItemAddr,
    handleRemoveItemSelect,
    removeContract
}: CW721ItemProps) => {
    const navigation: ScreenNavgationProps = useNavigation();
    const { cw721Thumbnail, handleCw721Thumbnail, queryKey } = useCWContext();
    const { address: owner } = useAppSelector((state) => state.wallet);

    const handleThumbnail = async (item: ICW721ContractState) => {
        try {
            const { address: contract } = item;

            if (cw721Thumbnail[contract] && cw721Thumbnail[contract].length > 0) {
                return cw721Thumbnail[contract];
            }

            const images = [];
            const totalNFTIds = await readQueue(() => getCW721NftIdList(contract, owner, '0'));

            if (totalNFTIds.length > 0) {
                for (let i = 0; i < Math.min(3, totalNFTIds.length); i++) {
                    const id = totalNFTIds[i];
                    try {
                        const image = await getCW721NFTImage({ contractAddress: contract, tokenId: id });
                        if (image === '') {
                            images.push(ICON_CW_NFT_THUMBNAIL);
                        } else {
                            images.push(image);
                        }
                    } catch (error) {
                        console.error(`Failed to fetch image for NFT ID: ${id}`, error);
                    }
                }
            }

            handleCw721Thumbnail(item.address, images, queryKey);
        } catch (error) {
            console.log(error);
            handleCw721Thumbnail(item.address, [], queryKey);
        }
    };

    const fadeAnimForRemove = useRef(new Animated.Value(0)).current;

    const AnimationStateForRemoveBox = useMemo(() => {
        easeInAndOutCustomAnim(150);
        if (item.address.toLowerCase() === removeItemAddr.toLowerCase()) {
            fadeIn(Animated, fadeAnimForRemove, 300);
            return { height: 'auto' as const, padding: 10, buttonPadding: 4 };
        } else {
            fadeOut(Animated, fadeAnimForRemove, 150);
            return { height: 0, padding: 0, buttonPadding: 0 };
        }
    }, [removeItemAddr, fadeAnimForRemove, item?.address]);

    const getImageSource = (value: string | Source): Source => {
        return typeof value === 'string' && (value.startsWith('http://') || value.startsWith('https://'))
            ? { uri: value, priority: FastImage.priority.low }
            : (value as Source);
    };

    const images = cw721Thumbnail[item.address];

    const DisplayNFTCount = useCallback(() => {
        const { totalSupply } = item;

        if (Boolean(images) === false) {
            handleThumbnail(item);
            return (
                <View style={styles.nftsCountBox}>
                    <Text style={styles.valueText}>{'Loading NFTs Data'}</Text>
                </View>
            );
        }

        if (totalSupply === 0) {
            return (
                <View style={styles.nftsCountBox}>
                    <Text style={styles.valueText}>{'No NFTs minted yet.'}</Text>
                </View>
            );
        }

        const count = totalSupply > 999 ? '+999' : `+${totalSupply}`;

        if (images.every((value) => value === '')) {
            return (
                <View style={styles.nftsCountBox}>
                    <Text style={styles.valueText}>{`Total NFTs: ${count}`}</Text>
                </View>
            );
        }

        return (
            <View style={styles.nftsCountBox}>
                <View style={styles.thumbnailWrap}>
                    {images
                        .filter((value) => value !== '')
                        .map((value, idx) => (
                            <FastImage
                                key={`${item.address}-${idx}`}
                                style={styles.thumbnail}
                                resizeMode="contain"
                                source={getImageSource(value)}
                            />
                        ))}
                </View>
                <Text style={styles.valueText}>{count}</Text>
            </View>
        );
    }, [images]);

    const moveToCW721Detail = () => {
        navigation.navigate(Screens.CW721, { data: { cw721Contract: item.address } });
    };

    return (
        <TouchableOpacity onPress={moveToCW721Detail} disabled={isEdit} style={isLastItem ? styles.itemBoxLast : styles.itemBox}>
            <View
                style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between'
                }}
            >
                <Animated.View
                    style={{
                        opacity: fadeAnim,
                        marginLeft: animationState.iconMargin,
                        width: animationState.iconWidth,
                        paddingTop: 30
                    }}
                >
                    <TouchableOpacity
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        onPress={isEdit ? () => handleRemoveItemSelect(item.address) : undefined}
                    >
                        <RemoveIcon size={20} color={FailedColor} />
                    </TouchableOpacity>
                </Animated.View>
                <View style={styles.item}>
                    <View style={[styles.contentBox, { paddingVertical: 6 }]}>
                        <Text numberOfLines={1} ellipsizeMode="middle" style={styles.nameText}>
                            {item.name}
                        </Text>
                        <Animated.View>
                            {isEdit ? (
                                <Sortable.Handle>
                                    <View style={styles.dragHandle}>
                                        <MenuIcon size={24} color={WhiteColor} />
                                    </View>
                                </Sortable.Handle>
                            ) : (
                                <ForwardArrow size={24} color={DarkGrayColor} />
                            )}
                        </Animated.View>
                    </View>
                    <DataSection title={'Symbol'} data={item.symbol} />
                    <DataSection title={'Label'} data={item.label} label />
                    <View style={[styles.contentBox, { paddingTop: 5 }]}>
                        <Text style={[styles.valueText, { fontWeight: '400' }]}>{'Total Supply'}</Text>
                        <DisplayNFTCount />
                    </View>
                    <View style={{ paddingBottom: 22 }} />
                </View>
            </View>
            <Animated.View
                style={[
                    styles.removeConfirmBox,
                    {
                        opacity: item.address.toLowerCase() === removeItemAddr.toLowerCase() ? 1 : 0,
                        height: AnimationStateForRemoveBox.height,
                        paddingBottom: AnimationStateForRemoveBox.padding,
                        paddingHorizontal: 20,
                        paddingTop: 3
                    }
                ]}
            >
                <Text style={styles.removeNotice}>{CW_REMOVE_WARN_TEXT}</Text>
                <TouchableOpacity onPress={() => removeContract(item.address)}>
                    <Text
                        style={[
                            styles.removeButton,
                            {
                                paddingVertical: AnimationStateForRemoveBox.buttonPadding
                            }
                        ]}
                    >
                        {'Remove'}
                    </Text>
                </TouchableOpacity>
            </Animated.View>
        </TouchableOpacity>
    );
};

const CW721List = ({ data, isEdit }: IProps) => {
    const { address } = useAppSelector((state) => state.wallet);
    const { network, cw721Contracts } = useAppSelector((state) => state.storage);

    const scrollRef = useAnimatedRef<Reanimated.ScrollView>();
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const { handleUpdateCW721WholeData, queryKey } = useCWContext();
    const nonExistStoreValue = Boolean(cw721Contracts === undefined || cw721Contracts[address] === undefined);

    const [removeItemAddr, setRemoveItemAddr] = useState<string>('');

    const initialData = useMemo(() => {
        return data.map((item) => {
            return {
                key: item.address,
                ...item
            };
        });
    }, [data]);

    const removeContract = (removeAddress: string) => {
        const newData: ICW721ContractState[] = initialData.filter((_item) => _item.address.toLowerCase() !== removeAddress.toLowerCase());
        handleUpdateCW721WholeData(newData, queryKey);

        /*
        ? to remove address immediately, redux update is madatory.
        ? so, maket 2 contract address list
        ? 1. contracts that is not current network, (from user cw721 address list on @Redux)
        ? 2. contract address of currently on view (from context)
        ? and save those list in one array like [...curContracts, ...restContracts]
        */

        if (nonExistStoreValue) {
            StorageActions.handleCW721Contracts({ ...cw721Contracts, [address]: [] });
        } else {
            const contractsOutsideNetwork = cw721Contracts[address].filter(
                (_item) => _item.network.toLowerCase() !== network.toLowerCase()
            );
            const contractsInsideNetwork: ICWContractsState[] = newData.map((one) => ({
                address: one.address,
                type: 'CW721',
                network: one.network
            }));

            StorageActions.handleCW721Contracts({
                ...cw721Contracts,
                [address]: [...contractsInsideNetwork, ...contractsOutsideNetwork]
            });
        }

        setRemoveItemAddr('');

        Toast.show({
            type: 'info',
            text1: CW721_REMOVE_SUCCESS
        });
    };

    const AnimationState = useMemo(() => {
        easeInAndOutCustomAnim(150);
        if (isEdit) {
            fadeIn(Animated, fadeAnim, 300);
            return { iconWidth: 20, iconMargin: 15 };
        } else {
            setRemoveItemAddr('');
            fadeOut(Animated, fadeAnim, 300);
            return { iconWidth: 0, iconMargin: 0 };
        }
    }, [isEdit, fadeAnim]);

    const handleRemoveItemSelect = (contractAddress: string) => {
        setRemoveItemAddr(contractAddress.toLowerCase() === removeItemAddr.toLowerCase() ? '' : contractAddress);
    };

    const recreateList = (data: ICW721ContractState[]) => {
        const newCWData = data.map((item) => ({ ...item }));
        handleUpdateCW721WholeData(newCWData, queryKey);

        // update redux after context state is being updated
        setTimeout(() => {
            const contractsOutsideNetwork = cw721Contracts[address].filter(
                (_item) => _item.network.toLowerCase() !== network.toLowerCase()
            );
            const contractsInsideNetwork: ICWContractsState[] = newCWData.map((one) => ({
                address: one.address,
                type: 'CW721',
                network: one.network
            }));

            StorageActions.handleCW721Contracts({
                ...cw721Contracts,
                [address]: [...contractsInsideNetwork, ...contractsOutsideNetwork]
            });
        }, 0);
    };

    const currentNetworkContracts = useMemo(() => {
        if (!cw721Contracts[address] || cw721Contracts[address]?.length === 0 || !network) {
            return [];
        }

        return cw721Contracts[address].filter((one) => one.network.toLowerCase() === network.toLowerCase());
    }, [address, cw721Contracts, network]);

    const keyExtractor = useCallback((item: ICW721ContractState) => item.address, []);

    const renderItem: SortableGridRenderItem<ICW721ContractState> = ({ item, index }) => (
        <CW721Item
            item={item}
            isLastItem={index >= data.length - 1}
            isEdit={isEdit}
            fadeAnim={fadeAnim}
            animationState={AnimationState}
            removeItemAddr={removeItemAddr}
            handleRemoveItemSelect={handleRemoveItemSelect}
            removeContract={removeContract}
        />
    );

    const handleDragEnd: SortableGridDragEndCallback<ICW721ContractState> = ({ data: reordered, fromIndex, toIndex }) => {
        if (fromIndex === toIndex) return;
        recreateList(reordered);
    };

    return (
        <View style={styles.container}>
            {nonExistStoreValue || currentNetworkContracts.length === 0 ? (
                <NoticeItem notification={CW721_NOT_EXIST} />
            ) : (
                <Fragment>
                    <View style={styles.header}>
                        <Text style={styles.title}>
                            {'List'}
                            <Text style={{ color: PointLightColor }}> {currentNetworkContracts.length}</Text>
                        </Text>
                    </View>
                    <Reanimated.ScrollView
                        ref={scrollRef}
                        style={{ flex: 1, backgroundColor: BgColor }}
                        contentContainerStyle={{ paddingBottom: 80 }}
                    >
                        <Sortable.Grid
                            columns={1}
                            strategy="insert"
                            customHandle
                            sortEnabled={isEdit}
                            dragActivationDelay={0}
                            data={data}
                            keyExtractor={keyExtractor}
                            renderItem={renderItem}
                            scrollableRef={scrollRef}
                            onDragEnd={handleDragEnd}
                        />
                    </Reanimated.ScrollView>
                </Fragment>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'flex-start',
        overflow: 'hidden',
        backgroundColor: BgColor
    },
    header: {
        backgroundColor: BgColor,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginHorizontal: 20
    },
    title: {
        fontFamily: Lato,
        fontSize: 16,
        color: TextGrayColor
    },
    itemBox: {
        borderBottomColor: BorderColor,
        borderBottomWidth: 0.5
    },
    itemBoxLast: {
        borderBottomStartRadius: 8,
        borderBottomEndRadius: 8,
        overflow: 'hidden'
    },
    item: {
        flex: 1,
        paddingTop: 22,
        paddingHorizontal: 20,
        backgroundColor: BgColor
    },
    contentBox: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between'
    },
    nameText: {
        flex: 1,
        fontFamily: Lato,
        fontSize: 18,
        fontWeight: '600',
        color: TextColor
    },
    nftsCountBox: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        height: 30
    },
    thumbnailWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        paddingHorizontal: 4
    },
    thumbnail: {
        width: 30,
        height: 30,
        borderRadius: 50,
        backgroundColor: BoxColor,
        borderColor: DarkGrayColor,
        borderWidth: 0.5,
        marginLeft: -4
    },
    valueText: {
        fontFamily: Lato,
        fontSize: 14,
        fontWeight: '600',
        color: TextDisableColor
    },
    dragHandle: {
        padding: 4
    },
    removeConfirmBox: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingBottom: 5,
        marginBottom: 5
    },
    removeNotice: {
        flex: 1,
        fontFamily: Lato,
        fontSize: 14,
        color: TextWarnColor,
        marginRight: 20
    },
    removeButton: {
        color: TextColor,
        fontFamily: Lato,
        fontSize: 12,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 4,
        overflow: 'hidden',
        backgroundColor: FailedColor
    }
});

export default React.memo(CW721List);
