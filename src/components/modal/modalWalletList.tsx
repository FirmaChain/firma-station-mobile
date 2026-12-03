import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BgColor, BoxColor, BoxDarkColor, Lato, TextCatTitleColor, TextColor, WhiteColor } from '@/constants/theme';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import Reanimated, { useAnimatedRef } from 'react-native-reanimated';
import Sortable, { type SortableGridDragEndCallback, type SortableGridRenderItem } from 'react-native-sortables';

import { MenuIcon, Radio } from '../icon/icon';

interface IProps {
    initVal: number;
    data: any[] | null;
    handleEditWalletList: (list: string, newIndex: number) => void;
    onPressEvent: (index: number) => void;
}

type Item = {
    key: number;
    label: string;
};

interface WalletListItemProps {
    item: Item;
    index: number;
    isEdit: boolean;
    selected: number;
    onSelect: (index: number) => void;
    onLayout: (event: LayoutChangeEvent) => void;
}

const WalletListItem = ({ item, index, isEdit, selected, onSelect, onLayout }: WalletListItemProps) => {
    return (
        <TouchableOpacity
            style={styles.modalContentBox}
            onLayout={onLayout}
            disabled={isEdit}
            onPress={isEdit ? undefined : () => onSelect(index)}
        >
            <View style={styles.itemLabelBox}>
                <Text style={styles.itemTitle}>{item.label}</Text>
            </View>
            {isEdit ? (
                <Sortable.Handle>
                    <View style={{ paddingVertical: 15, paddingRight: 20, paddingLeft: 50 }}>
                        <MenuIcon size={20} color={WhiteColor} />
                    </View>
                </Sortable.Handle>
            ) : (
                <View style={{ paddingHorizontal: 20 }}>
                    <Radio size={20} color={WhiteColor} active={index === selected} />
                </View>
            )}
        </TouchableOpacity>
    );
};

const ModalWalletList = ({ initVal, data, handleEditWalletList, onPressEvent }: IProps) => {
    const scrollRef = useAnimatedRef<Reanimated.ScrollView>();
    const didInitialScroll = useRef(false);
    const initialData = useMemo(() => {
        if (data === null) {
            return [];
        }
        return data.map((item, index) => {
            return {
                key: index,
                label: item
            };
        });
    }, [data]);

    const initValLabel = useMemo(() => {
        if (data === null) {
            return '';
        }
        return data[initVal];
    }, [initVal]);

    const [selected, setSelected] = useState(initVal);
    const [isEdit, setIsEdit] = useState(false);
    const [listData, setListData] = useState(initialData);
    const [containerSize, setContainerSize] = useState(0);

    const handleSelect = (index: number) => {
        onPressEvent(index);
        setSelected(index);
    };

    const recreateList = () => {
        let result = '';
        let newIndex = -1;
        listData.map((item, index) => {
            if (reselectItem(item.label)) {
                newIndex = index;
            }
            return (result += item.label + '/');
        });
        result = result.slice(0, -1);

        handleEditWalletList(result, newIndex);
        setSelected(newIndex);
    };

    const reselectItem = (label: string) => {
        if (initValLabel === label) {
            return true;
        }
        return false;
    };

    useEffect(() => {
        recreateList();
    }, [listData]);

    useEffect(() => {
        const scrollView = scrollRef.current;
        if (!didInitialScroll.current && scrollView && containerSize > 0 && initVal >= 0 && initVal < listData.length) {
            didInitialScroll.current = true;
            scrollView.scrollTo({ y: Math.max(0, containerSize * initVal), animated: false });
        }
    }, [containerSize, initVal, listData.length, scrollRef]);

    const handleItemLayout = (event: LayoutChangeEvent) => {
        if (containerSize === 0) setContainerSize(event.nativeEvent.layout.height);
    };

    const keyExtractor = useCallback((item: Item) => item.key.toString(), []);

    const renderItem: SortableGridRenderItem<Item> = ({ item, index }) => (
        <WalletListItem
            item={item}
            index={index}
            isEdit={isEdit}
            selected={selected}
            onSelect={handleSelect}
            onLayout={handleItemLayout}
        />
    );

    const handleDragEnd: SortableGridDragEndCallback<Item> = ({ data: reordered, fromIndex, toIndex }) => {
        if (fromIndex === toIndex) return;
        setListData(reordered);
    };

    return (
        <View style={styles.modalContainer}>
            <View style={styles.headerBox}>
                <Text style={styles.headerTitle}>Wallet list</Text>
                <TouchableOpacity style={styles.editButton} onPress={() => setIsEdit(!isEdit)}>
                    <Text style={styles.headerEditButton}>{isEdit ? 'Done' : 'Edit'}</Text>
                </TouchableOpacity>
            </View>
            <Reanimated.ScrollView ref={scrollRef} style={{ maxHeight: 450, backgroundColor: BgColor }}>
                <Sortable.Grid
                    columns={1}
                    strategy="insert"
                    customHandle
                    sortEnabled={isEdit}
                    dragActivationDelay={0}
                    data={listData}
                    keyExtractor={keyExtractor}
                    renderItem={renderItem}
                    scrollableRef={scrollRef}
                    onDragEnd={handleDragEnd}
                />
            </Reanimated.ScrollView>
        </View>
    );
};

const styles = StyleSheet.create({
    modalContainer: {
        width: '100%',
        marginBottom: Platform.select({ android: 0, ios: 25 }),
        maxHeight: 500,
        backgroundColor: BoxDarkColor
    },
    headerBox: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: BoxColor
    },
    headerTitle: {
        fontFamily: Lato,
        fontSize: 18,
        color: TextCatTitleColor,
        paddingHorizontal: 10
    },
    headerEditButton: {
        fontFamily: Lato,
        fontSize: 16,
        color: TextCatTitleColor,
        paddingHorizontal: 10
    },
    editButton: {
        paddingVertical: 10,
        paddingLeft: 10,
        paddingRight: 3
    },
    modalContentBox: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 1,
        backgroundColor: BgColor
    },
    itemLabelBox: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        flexShrink: 1
    },
    itemTitle: {
        fontFamily: Lato,
        fontSize: 16,
        fontWeight: 'normal',
        color: TextColor,
        paddingVertical: 20,
        paddingLeft: 20,
        paddingRight: 8
    }
});

export default ModalWalletList;
