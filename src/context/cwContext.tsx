import React, { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { useAppSelector } from '@/redux/hooks';
import { Cw20MarketingInfo } from '@firmachain/firma-js';

interface ICWContractState {
    address: string;
    name: string;
    symbol: string;
    label: string;
}

export interface ICW20ContractState extends ICWContractState {
    decimal: number;
    stale?: boolean;
    marketing: Cw20MarketingInfo | null;
    totalSupply: string;
    imgURI: string;
    available: number;
    network: string;
}

export interface ICW721ContractState extends ICWContractState {
    totalSupply: number;
    stale?: boolean;
    images: null | string[];
    network: string;
}

interface CWContextType {
    cw20Data: ICW20ContractState[];
    cw721Data: ICW721ContractState[];
    cw721Thumbnail: Record<string, string[]>;
    queryKey: string;
    handleUpdateCW20WholeData: (value: ICW20ContractState[], expectedKey: string) => void;
    handleUpdateCW721WholeData: (value: ICW721ContractState[], expectedKey: string) => void;
    handleCw721Thumbnail: (contractAddress: string, images: string[], expectedKey: string) => void;
}

export const CWContext = createContext<CWContextType | undefined>(undefined);

export const useCWContext = () => {
    const context = useContext(CWContext);
    if (!context) {
        throw new Error('useCWContext must be used within a CWProvider');
    }
    return context;
};

interface CWProviderProps {
    children: ReactNode;
}

export const CWProvider: React.FC<CWProviderProps> = ({ children }) => {
    const { address } = useAppSelector((state) => state.wallet);
    const { network } = useAppSelector((state) => state.storage);
    const identity = JSON.stringify([network, address]);
    const owner = useRef({ identity, generation: 0 });
    if (owner.current.identity !== identity) {
        owner.current = { identity, generation: owner.current.generation + 1 };
    }
    const queryKey = JSON.stringify([identity, owner.current.generation]);
    const currentKey = useRef(queryKey);
    currentKey.current = queryKey;
    const [cw20, setCw20] = useState<{ key: string; data: ICW20ContractState[] }>({ key: '', data: [] });
    const [cw721, setCw721] = useState<{ key: string; data: ICW721ContractState[] }>({ key: '', data: [] });
    const [thumbnails, setThumbnails] = useState<{ key: string; data: Record<string, string[]> }>({ key: '', data: {} });
    const cw20Data = cw20.key === queryKey ? cw20.data : [];
    const cw721Data = cw721.key === queryKey ? cw721.data : [];
    const cw721Thumbnail = thumbnails.key === queryKey ? thumbnails.data : {};

    const handleUpdateCW20WholeData = useCallback((value: ICW20ContractState[], expectedKey: string) => {
        if (currentKey.current === expectedKey) setCw20({ key: expectedKey, data: value });
    }, []);

    const handleUpdateCW721WholeData = useCallback((value: ICW721ContractState[], expectedKey: string) => {
        if (currentKey.current === expectedKey) setCw721({ key: expectedKey, data: value });
    }, []);

    const handleCw721Thumbnail = useCallback((contractAddress: string, images: string[], expectedKey: string) => {
        if (currentKey.current === expectedKey) setThumbnails((prev) => ({
            key: expectedKey, data: { ...(prev.key === expectedKey ? prev.data : {}), [contractAddress]: images }
        }));
    }, []);

    return (
        <CWContext.Provider
            value={{
                queryKey,
                cw20Data,
                cw721Data,
                cw721Thumbnail,
                handleUpdateCW20WholeData,
                handleUpdateCW721WholeData,
                handleCw721Thumbnail
            }}
        >
            {children}
        </CWContext.Provider>
    );
};
