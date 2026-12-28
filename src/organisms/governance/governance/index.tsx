import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DATA_RELOAD_INTERVAL, PROPOSAL_NOT_REGISTERED } from '@/constants/common';
import { BgColor, TextDarkGrayColor } from '@/constants/theme';
import { Screens, StackParamList } from '@/navigators/appRoutes';
import { CommonActions } from '@/redux/actions';
import { useAppSelector } from '@/redux/hooks';
import { singleFlight } from '@/util/readRetry';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { useInterval } from '@/hooks/common/hooks';
import { IProposalItemState, useGovernanceList } from '@/hooks/governance/hooks';
import ProposalSkeleton from '@/components/skeleton/proposalSkeleton';

import ProposalListItem from './proposalListItem';

type ScreenNavgationProps = StackNavigationProp<StackParamList, Screens.Governance>;

const Governance = () => {
    const navigation: ScreenNavgationProps = useNavigation();
    const isFocused = useIsFocused();

    const { dataLoadStatus, isNetworkChanged, connect, appState, lockStation, scrollToTop } = useAppSelector((state) => state.common);
    const { contentVolume, network } = useAppSelector((state) => state.storage);
    const { address } = useAppSelector((state) => state.wallet);
    const flatListRef = useRef<FlatList<IProposalItemState>>(null);

    const { governanceState, handleGovernanceListPolling } = useGovernanceList();
    const [refreshing, setRefreshing] = useState(false);

    const proposalVolumes = useMemo(() => {
        if (contentVolume?.proposals === undefined) return null;
        return contentVolume.proposals;
    }, [contentVolume]);

    const handleMoveToDetail = useCallback(
        (proposalId: number) => {
            navigation.navigate(Screens.Proposal, { proposalId: proposalId });
        },
        [navigation]
    );

    const refreshStates = useCallback(
        () =>
            singleFlight(JSON.stringify(['governance', network, address]), async () => {
                try {
                    await handleGovernanceListPolling();
                } catch (error) {
                    CommonActions.handleDataLoadStatus(dataLoadStatus + 1);
                    console.log(error);
                }
            }),
        [address, dataLoadStatus, handleGovernanceListPolling, network]
    );

    const onRefresh = useCallback(async () => {
        try {
            setRefreshing(true);
            await refreshStates();
        } finally {
            setRefreshing(false);
        }
    }, [refreshStates]);

    const eligible = isFocused && appState === 'active' && connect && !lockStation && !isNetworkChanged;
    const refreshRef = useRef(refreshStates);
    refreshRef.current = refreshStates;

    useInterval(refreshStates, eligible && dataLoadStatus > 0 ? DATA_RELOAD_INTERVAL : null, true);

    useEffect(() => {
        if (eligible) void refreshRef.current();
    }, [eligible, network, address]);

    useEffect(() => {
        if (isFocused && scrollToTop) {
            flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
            CommonActions.handleScrollToTop(false);
        }
    }, [isFocused, scrollToTop]);

    const listData = governanceState.list;
    const isListReady = proposalVolumes !== null;
    const isEmptyState = isListReady && proposalVolumes === 0;
    const isLoadingList = isListReady && proposalVolumes > 0 && listData.length === 0;

    const keyExtractor = useCallback((item: IProposalItemState) => item.proposalId, []);
    const renderItem = useCallback(
        ({ item }: { item: IProposalItemState }) => {
            return <ProposalListItem proposal={item} handleDetail={handleMoveToDetail} />;
        },
        [handleMoveToDetail]
    );

    const renderEmptyComponent = useCallback(() => {
        if (!isListReady) return null;

        if (isEmptyState) {
            return (
                <View style={styles.emptyBox}>
                    <Text style={styles.notice}>{PROPOSAL_NOT_REGISTERED}</Text>
                </View>
            );
        }

        if (isLoadingList) {
            return <ProposalSkeleton volumes={Math.min(proposalVolumes ?? 0, 6)} />;
        }

        return null;
    }, [isEmptyState, isLoadingList, isListReady, proposalVolumes]);

    return (
        <View style={styles.container}>
            {connect && isNetworkChanged === false && isListReady && (
                <FlatList
                    ref={flatListRef}
                    data={isLoadingList ? [] : listData}
                    keyExtractor={keyExtractor}
                    renderItem={renderItem}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
                    contentContainerStyle={isEmptyState ? styles.emptyContent : styles.listContent}
                    showsVerticalScrollIndicator={false}
                    removeClippedSubviews={true}
                    initialNumToRender={8}
                    maxToRenderPerBatch={8}
                    updateCellsBatchingPeriod={50}
                    windowSize={7}
                    getItemLayout={(_, index) => ({
                        length: 142,
                        offset: 142 * index,
                        index
                    })}
                    ListEmptyComponent={renderEmptyComponent() ?? undefined}
                />
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: BgColor
    },
    listContent: {
        paddingTop: 32,
        paddingBottom: 20,
        paddingHorizontal: 20
    },
    emptyContent: {
        flexGrow: 1,
        justifyContent: 'center',
        paddingHorizontal: 20
    },
    emptyBox: {
        flex: 1,
        justifyContent: 'center'
    },
    notice: {
        width: '100%',
        textAlign: 'center',
        fontSize: 18,
        color: TextDarkGrayColor,
        opacity: 0.8
    }
});

export default Governance;
