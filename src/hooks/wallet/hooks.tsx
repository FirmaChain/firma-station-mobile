import { useCallback, useEffect, useRef, useState } from 'react';
import { TRANSACTION_TYPE_MODEL } from '@/constants/common';
import { PointColor } from '@/constants/theme';
import { getHistoryByAddressData } from '@/gql/query';
import { StorageActions } from '@/redux/actions';
import { useAppSelector } from '@/redux/hooks';
import { store } from '@/redux/store';
import { convertNumber } from '@/util/common';
import { getBalanceFromAdr } from '@/util/firma';
import kyInstance from '@/util/kyService';

import { COINGECKO, COINGECKO_PRICE_LIST } from '../../../config';

export interface IBalanceState {
    available: number;
    delegateAvailable: number;
    delegated: string | number;
    undelegate: string | number;
    reward: number;
}

export interface IHistoryState {
    hash: any;
    success: string;
    type: {
        tagTheme: string;
        tagDisplay: string;
    };
    timestamp: any;
    block: any;
}

export interface IHistoryListState {
    list: Array<IHistoryState>;
}
export interface CryptoPrices {
    [chain: string]: number;
}

export const useBalanceData = () => {
    const { address: walletAddress } = useAppSelector((state) => state.wallet);
    const { network } = useAppSelector((state) => state.storage);
    const { lockStation } = useAppSelector((state) => state.common);

    const [balance, setBalance] = useState(0);
    const key = JSON.stringify([network, walletAddress]);
    const currentKey = useRef(key);
    const generation = useRef(0);
    if (currentKey.current !== key) { currentKey.current = key; generation.current++; }

    const getBalance = useCallback(async () => {
        if (!walletAddress) return;
        const id = ++generation.current;
        const result = await getBalanceFromAdr(walletAddress);
        if (id === generation.current && currentKey.current === key) setBalance(convertNumber(result));
    }, [walletAddress, network]);

    useEffect(() => {
        setBalance(0);
        if (!lockStation) void getBalance().catch(console.error);
        return () => { generation.current++; };
    }, [getBalance, lockStation]);

    return {
        balance,
        getBalance
    };
};

export const useHistoryData = () => {
    const { address: walletAddress } = useAppSelector((state) => state.wallet);
    const { network } = useAppSelector((state) => state.storage);

    const [historyList, setHistoryList] = useState<IHistoryListState>({
        list: []
    });
    const [recentHistory, setRecentHistory] = useState<IHistoryState>();
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [error, setError] = useState<unknown>(null);
    const key = JSON.stringify([network, walletAddress]);
    const identity = useRef(key);
    const generation = useRef(0);
    const offsetRef = useRef(0);
    const moreRef = useRef(true);
    const hashes = useRef(new Set<string>());
    const active = useRef<{ promise: Promise<void>; refresh: boolean } | null>(null);
    const queued = useRef<Promise<void> | null>(null);
    if (identity.current !== key) {
        identity.current = key;
        generation.current++;
        active.current = null;
        queued.current = null;
    }

    const convertMsgType = (type: string) => {
        let result = TRANSACTION_TYPE_MODEL[type];
        if (result === undefined || result === null) {
            const value = type.replace('Msg', '').split('.');
            result = {
                tagTheme: PointColor,
                tagDisplay: value.pop()
            };
        }
        return result;
    };

    function convertResult(success: boolean) {
        if (success) return 'Success';
        return 'Failed';
    }

    const requestPage = useCallback((refresh: boolean): Promise<void> => {
        if (!walletAddress) return Promise.resolve();
        if (active.current) {
            if (!refresh || active.current.refresh) return active.current.promise;
            if (!queued.current) {
                const pending = active.current.promise;
                const currentGeneration = generation.current;
                queued.current = pending.catch(() => {}).then(() => {
                    if (generation.current === currentGeneration && identity.current === key) return requestPage(true);
                }).finally(() => { if (generation.current === currentGeneration) queued.current = null; });
            }
            return queued.current;
        }
        if (!refresh && !moreRef.current) return Promise.resolve();
        const id = generation.current;
        const offset = refresh ? 0 : offsetRef.current + 30;
        setLoading(true);
        setError(null);
        const promise = (async () => {
            try {
                const data = await getHistoryByAddressData({ network, address: `{${walletAddress}}`, offset, limit: 30 });
                if (generation.current !== id || identity.current !== key) return;
                const list: IHistoryState[] = data.messagesByAddress.map((value: any) => ({
                    hash: value.transaction.hash,
                    success: convertResult(value.transaction.success),
                    type: convertMsgType(value.transaction.messages[0]['@type']),
                    timestamp: value.transaction.block.timestamp,
                    block: value.transaction.block.height
                }));
                if (refresh) hashes.current.clear();
                const unique = list.filter((item) => {
                    if (hashes.current.has(item.hash)) return false;
                    hashes.current.add(item.hash);
                    return true;
                });
                offsetRef.current = offset;
                moreRef.current = data.messagesByAddress.length === 30;
                setHasMore(moreRef.current);
                setHistoryList((previous) => ({ list: refresh ? unique : [...previous.list, ...unique] }));
                if (refresh) {
                    setRecentHistory(list[0]);
                    StorageActions.handleHistoryVolume({ ...store.getState().storage.historyVolume, [walletAddress]: data.messagesByAddress.length });
                }
            } catch (failure) {
                if (generation.current === id && identity.current === key) setError(failure);
                throw failure;
            } finally {
                if (generation.current === id && identity.current === key) {
                    active.current = null;
                    setLoading(false);
                }
            }
        })();
        active.current = { promise, refresh };
        return promise;
    }, [network, walletAddress]);

    const handleHistoryOffset = useCallback((reset: boolean) => requestPage(reset), [requestPage]);
    const handleHisotyPolling = useCallback(() => requestPage(true), [requestPage]);

    useEffect(() => {
        offsetRef.current = 0;
        moreRef.current = true;
        hashes.current.clear();
        setHistoryList({ list: [] });
        setRecentHistory(undefined);
        setError(null);
        setHasMore(true);
        setLoading(false);
        if (walletAddress) void handleHisotyPolling().catch(console.error);
        return () => { generation.current++; active.current = null; queued.current = null; };
    }, [handleHisotyPolling, walletAddress]);

    return {
        historyList,
        recentHistory,
        loading,
        hasMore,
        error,
        handleHisotyPolling,
        handleHistoryOffset
    };
};

export const useFetchPrices = () => {
    const [priceData, setPriceData] = useState<CryptoPrices | null>(null);

    const transformPrices = (data: any): CryptoPrices => {
        const transformed: CryptoPrices = {};
        for (const [chain, priceObj] of Object.entries(data)) {
            transformed[chain] = (priceObj as { [currency: string]: number }).usd;
        }
        return transformed;
    };

    const fetchPrices = async () => {
        try {
            const data = await kyInstance
                .get<any>(COINGECKO, {
                    searchParams: {
                        ids: COINGECKO_PRICE_LIST,
                        vs_currencies: 'usd'
                    },
                    context: {
                        disableProgress: true
                    }
                })
                .json();

            const transformedPrices = transformPrices(data);
            setPriceData(transformedPrices);
        } catch (error) {
            console.error('Error fetching prices:', error);
            throw error;
        }
    };

    return { priceData, fetchPrices };
};
