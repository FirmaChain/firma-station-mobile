import { useCallback, useEffect, useRef, useState } from 'react';
import { CHAIN_NETWORK } from '@/../config';
import { useAppSelector } from '@/redux/hooks';
import { getChainInfo } from '@/util/firma';
import kyInstance from '@/util/kyService';

interface IMaintenanceState {
    isShow: boolean;
    title: string;
    content: string;
}

interface IWalletJSONProps {
    contactAddressList: string[];
    timestamp: string;
}

export const useWalletJSON = () => {
    const { network } = useAppSelector((state) => state.storage);

    const [walletJson, setWalletJson] = useState<IWalletJSONProps>({
        contactAddressList: [],
        timestamp: ''
    });
    const request = useRef(0);
    const key = useRef(network);
    if (key.current !== network) { key.current = network; request.current++; }
    useEffect(() => {
        setWalletJson({ contactAddressList: [], timestamp: '' });
        return () => { request.current++; };
    }, [network]);

    const getWalletJsonData = useCallback(async () => {
        const id = ++request.current;
        try {
            const response = await fetch(`${CHAIN_NETWORK[network].WALLET_JSON}`, {
                headers: {
                    'Content-Type': 'application/json',
                    'Cache-Control': 'no-store',
                    Pragma: 'no-store',
                    Expires: '0'
                }
            });
            const data: IWalletJSONProps = await response.json();
            if (id === request.current && key.current === network) setWalletJson(data);
        } catch (error) {
            throw error;
        }
    }, [network]);

    return { walletJson, getWalletJsonData };
};

export const useChainVersion = () => {
    const { network } = useAppSelector((state) => state.storage);
    const [chainVer, setChainVer] = useState('');
    const [sdkVer, setSdkVer] = useState('');
    const request = useRef(0);
    const key = useRef(network);
    if (key.current !== network) { key.current = network; request.current++; }

    const handleChainInfo = useCallback(async () => {
        const id = ++request.current;
        const info = await getChainInfo();
        if (id === request.current && key.current === network) {
            setChainVer(info.appVersion);
            setSdkVer(info.cosmosVersion);
        }
    }, [network]);

    useEffect(() => {
        setChainVer('');
        setSdkVer('');
        void handleChainInfo().catch(console.error);
        return () => { request.current++; };
    }, [handleChainInfo]);

    return {
        handleChainInfo,
        chainVer,
        sdkVer
    };
};

export const useServerMessage = () => {
    const { network } = useAppSelector((state) => state.storage);

    const [minAppVer, setMinAppVer] = useState<string | null | undefined>(null);
    const [currentAppVer, setCurrentAppVer] = useState<string | null | undefined>(null);
    const [maintenanceState, setMaintenanceState] = useState<IMaintenanceState | null | undefined>(null);
    const request = useRef(0);
    const key = useRef(network);
    if (key.current !== network) { key.current = network; request.current++; }

    const getMaintenanceData = useCallback(async () => {
        const id = ++request.current;
        try {
            const data = await kyInstance
                .get<any>(CHAIN_NETWORK[network].MAINTENANCE_URL, {
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store',
                        Pragma: 'no-store',
                        Expires: '0'
                    },
                    context: {
                        disableProgress: true
                    }
                })
                .json();

            if (id === request.current && key.current === network) {
                setMinAppVer(data.minAppVer);
                setCurrentAppVer(data.currentAppVer);
                setMaintenanceState(data.maintenance);
            }
        } catch (e) {
            if (id === request.current && key.current === network) {
                setMinAppVer(undefined);
                setCurrentAppVer(undefined);
                setMaintenanceState(undefined);
            }
            throw e;
        }
    }, [network]);

    useEffect(() => {
        setMinAppVer(null);
        setCurrentAppVer(null);
        setMaintenanceState(null);
        void getMaintenanceData().catch(console.error);
        return () => { request.current++; };
    }, [getMaintenanceData]);

    return {
        minAppVer,
        currentAppVer,
        maintenanceState,
        getMaintenanceData
    };
};

export const usePrevious = <T,>(value: T) => {
    const ref = useRef<T | undefined>(undefined);
    useEffect(() => {
        ref.current = value;
    });
    return ref.current;
};

export const useInterval = (callback: () => void | Promise<void>, delay: number | null, startAfterDelayed: boolean = false) => {
    const savedCallback = useRef<() => void | Promise<void>>(callback);

    useEffect(() => {
        savedCallback.current = callback;
    }, [callback]);

    useEffect(() => {
        if (delay === null) return;

        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const schedule = () => {
            if (!cancelled) timer = setTimeout(tick, delay);
        };
        function tick() {
            try {
                const result = savedCallback.current();
                if (result) {
                    void result.catch(() => {}).finally(schedule);
                } else {
                    schedule();
                }
            } catch {
                schedule();
            }
        }

        if (startAfterDelayed) schedule();
        else tick();
        return () => {
            cancelled = true;
            if (timer !== undefined) clearTimeout(timer);
        };
    }, [delay, startAfterDelayed]);
};
