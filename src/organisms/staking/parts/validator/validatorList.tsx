import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BgColor, GrayColor, Lato, PointLightColor, TextGrayColor, WhiteColor } from '@/constants/theme';
import { CommonActions } from '@/redux/actions';
import { useAppSelector } from '@/redux/hooks';
import { orderBy } from 'es-toolkit/compat';
import { FlatList, ListRenderItem, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { IValidatorState, useValidatorData } from '@/hooks/staking/hooks';
import { DownArrow, SortASC, SortDESC } from '@/components/icon/icon';
import CustomModal from '@/components/modal/customModal';
import ModalItems from '@/components/modal/modalItems';

import ValidatorItem from './validatorItem';

interface IProps {
    isRefresh: boolean;
    handleIsRefresh: (refresh: boolean) => void;
    navigateValidator: (address: string) => void;
    refresh: () => Promise<void>;
    showValidators: boolean;
    header: React.ReactNode;
}

const sortItems = ['Voting Power', 'Commission', 'Uptime'];

const ValidatorList = ({ isRefresh, handleIsRefresh, navigateValidator, refresh, showValidators, header }: IProps) => {
    const { appState, dataLoadStatus, scrollToTop } = useAppSelector((state) => state.common);
    const listRef = useRef<FlatList<IValidatorState>>(null);
    const refreshingRef = useRef(false);
    const mounted = useRef(true);
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    useEffect(() => {
        if (scrollToTop) {
            listRef.current?.scrollToOffset({ offset: 0, animated: true });
            CommonActions.handleScrollToTop(false);
        }
    }, [scrollToTop]);

    const onRefresh = async () => {
        if (refreshingRef.current) return;
        refreshingRef.current = true;
        setRefreshing(true);
        try {
            await refresh();
        } finally {
            refreshingRef.current = false;
            if (mounted.current) setRefreshing(false);
        }
    };

    const { validators, handleValidatorsPolling } = useValidatorData();

    const [selected, setSelected] = useState(0);
    const [sortWithDesc, setSortWithDesc] = useState(true);
    const [openModal, setOpenModal] = useState(false);

    const validatorList: IValidatorState[] = useMemo(() => {
        if (!validators.length) return [];

        const sortKey = selected === 1 ? 'commission' : selected === 2 ? 'condition' : 'votingPower';

        // sortWithDesc -> 'desc' / 'asc'
        const sortOrder: 'asc' | 'desc' = sortWithDesc ? 'desc' : 'asc';

        // orderBy returns new array (no mutation)
        return orderBy(validators, [sortKey], [sortOrder]);
    }, [validators, selected, sortWithDesc]);

    const handleOpenModal = (open: boolean) => {
        setOpenModal(open);
    };

    const handleSelectSort = (index: number) => {
        setSelected(index);
        handleOpenModal(false);
    };

    const handleSort = useCallback(
        (sort: boolean) => {
            setSortWithDesc(sort);
        },
        [sortWithDesc]
    );

    const refreshValidators = useCallback(async () => {
        try {
            await handleValidatorsPolling();
            handleIsRefresh(false);
        } catch (error) {
            CommonActions.handleDataLoadStatus(dataLoadStatus + 1);

            console.log(error);
        }
    }, []);

    const sort = sortItems[selected] === 'Commission' ? !sortWithDesc : sortWithDesc;

    useEffect(() => {
        if (showValidators && appState === 'active' && (validatorList.length === 0 || isRefresh)) {
            refreshValidators();
        }
    }, [isRefresh, showValidators]);

    const renderItem: ListRenderItem<IValidatorState> = useCallback(({ item, index }) => (
        <View style={styles.row}>
            <ValidatorItem data={item} isLastItem={index === validatorList.length - 1} navigate={navigateValidator} />
        </View>
    ), [navigateValidator, validatorList.length]);

    return (
        <FlatList
            ref={listRef}
            data={showValidators ? validatorList : []}
            keyExtractor={(item) => item.validatorAddress}
            renderItem={renderItem}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            refreshControl={<RefreshControl tintColor={WhiteColor} refreshing={refreshing} onRefresh={onRefresh} />}
            ListHeaderComponent={<>{header}{showValidators && <View style={styles.headerContainer}><View style={styles.header}>
                <Text style={styles.title}>
                    List
                    <Text style={{ color: PointLightColor }}> {validatorList.length}</Text>
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <TouchableOpacity style={styles.sortButton} onPress={() => handleOpenModal(true)}>
                        <Text style={[styles.sortItem, { paddingRight: 4 }]}>{sortItems[selected]}</Text>
                        <DownArrow size={12} color={GrayColor} />
                    </TouchableOpacity>
                    <TouchableOpacity style={{ paddingLeft: 10, paddingVertical: 10 }} onPress={() => handleSort(!sortWithDesc)}>
                        {sort ? <SortDESC size={20} color={GrayColor} /> : <SortASC size={20} color={GrayColor} />}
                    </TouchableOpacity>
                </View>
            </View></View>}
            <CustomModal bgColor={BgColor} visible={openModal} handleOpen={handleOpenModal}>
                <ModalItems initVal={selected} data={sortItems} onPressEvent={handleSelectSort} />
            </CustomModal></>}
        />
    );
};

const styles = StyleSheet.create({
    headerContainer: {
        marginHorizontal: 20
    },
    row: {
        marginHorizontal: 20,
        backgroundColor: BgColor
    },
    header: {
        height: 48,
        paddingHorizontal: 20,
        backgroundColor: BgColor,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between'
    },
    title: {
        fontFamily: Lato,
        fontSize: 16,
        color: TextGrayColor
    },
    sortButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10
    },
    sortItem: {
        color: GrayColor,
        fontFamily: Lato,
        fontSize: 16
    }
    // loadingContainer: {
    //   flex: 1,
    //   alignItems: 'center',
    //   justifyContent: 'center',
    // },
});

export default memo(ValidatorList);
