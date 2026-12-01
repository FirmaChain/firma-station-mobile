import React, { useMemo, useState } from 'react';
import { GUIDE_URI } from '@/../config';
import { HISTORY_NOT_EXIST } from '@/constants/common';
import { BgColor, Lato, TextDarkGrayColor, WhiteColor } from '@/constants/theme';
import { Screens, StackParamList } from '@/navigators/appRoutes';
import { useAppSelector } from '@/redux/hooks';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { ActivityIndicator, FlatList, Linking, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { useHistoryData } from '@/hooks/wallet/hooks';
import Container from '@/components/parts/containers/conatainer';

import HistoryList from './historyList';

type ScreenNavgationProps = StackNavigationProp<StackParamList, Screens.History>;

const History = () => {
    const { historyVolume } = useAppSelector((state) => state.storage);
    const { address: walletAddress } = useAppSelector((state) => state.wallet);

    const navigation: ScreenNavgationProps = useNavigation();
    const { historyList, loading, hasMore, error, handleHistoryOffset, handleHisotyPolling } = useHistoryData();
    const [historyRefresh, setHistoryRefresh] = useState(false);
    const itemsSkeleton = useMemo(() => Array.from({ length: Math.min(historyVolume?.[walletAddress] || 5, 15) }), [historyVolume, walletAddress]);
    const isLoading = loading && historyList.list.length === 0 && !historyRefresh;

    const historyOffsetHandler = async () => {
        if (loading || historyRefresh || !hasMore) return;
        try { await handleHistoryOffset(false); } catch (failure) { console.error(failure); }
    };

    const refreshStates = async () => {
        setHistoryRefresh(true);
        try { await handleHisotyPolling(); } catch (failure) { console.error(failure); }
        finally { setHistoryRefresh(false); }
    };

    const handleMoveToWeb = (uri: string) => {
        if (uri === 'history') {
            Linking.openURL(GUIDE_URI[uri]);
        } else {
            navigation.navigate(Screens.WebScreen, { uri: uri });
        }
    };

    const handleBack = () => {
        navigation.goBack();
    };

    return (
        <Container title="History" handleGuide={() => handleMoveToWeb('history')} backEvent={handleBack}>
            <View style={[styles.listBox, { justifyContent: historyList.list.length > 0 ? 'space-between' : 'center' }]}>
                <View style={styles.container}>
                    <FlatList
                        data={isLoading ? itemsSkeleton : historyList.list}
                        showsVerticalScrollIndicator={false}
                        keyExtractor={(item: any, index) => isLoading ? `skeleton-${index}` : String(item.hash)}
                        refreshControl={<RefreshControl tintColor={WhiteColor} refreshing={historyRefresh} onRefresh={refreshStates} />}
                        onEndReached={() => { if (!error) void historyOffsetHandler(); }}
                        onEndReachedThreshold={0.6}
                        renderItem={({ item }) => <HistoryList item={item} loading={isLoading} handleExplorer={handleMoveToWeb} />}
                        ListEmptyComponent={!loading && !error ? <Text style={styles.notice}>{HISTORY_NOT_EXIST}</Text> : undefined}
                        ListFooterComponent={loading && !isLoading && !historyRefresh ? <ActivityIndicator /> : error ? (
                            <TouchableOpacity onPress={() => { void (historyList.list.length ? historyOffsetHandler() : refreshStates()); }}>
                                <Text style={styles.notice}>Retry</Text>
                            </TouchableOpacity>
                        ) : undefined}
                    />
                </View>
            </View>
        </Container>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'flex-start',
        paddingVertical: 20,
        overflow: 'hidden'
    },
    notice: {
        textAlign: 'center',
        fontFamily: Lato,
        fontSize: 18,
        color: TextDarkGrayColor,
        opacity: 0.8
    },
    listBox: {
        flex: 1,
        backgroundColor: BgColor
    }
});

export default History;
