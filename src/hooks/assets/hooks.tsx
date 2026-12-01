import { useCallback, useEffect, useRef } from 'react';
import { ICON_CW_NFT_THUMBNAIL } from '@/constants/images';
import { ICW20ContractState, ICW721ContractState, useCWContext } from '@/context/cwContext';
import { useAppSelector } from '@/redux/hooks';
import { getCW20Balance, getCW20ExtraInfo, getCW20TokenInfo, getCW721ContractInfo, getCW721TotalNFTs, getCWContractInfo } from '@/util/firma';
import { readQueue } from '@/util/readQueue';

const TTL = 10 * 60 * 1000;
const MAX_ENTRIES = 200;
const cache = new Map<string, { expires: number; value: unknown }>();
const inflight = new Map<string, Promise<unknown>>();

const cached = async <T,>(key: string, load: () => Promise<T>): Promise<T> => {
    const entry = cache.get(key);
    if (entry && entry.expires > Date.now()) {
        cache.delete(key);
        cache.set(key, entry);
        return entry.value as T;
    }
    cache.delete(key);
    const existing = inflight.get(key);
    if (existing) return existing as Promise<T>;
    const request = load().then((value) => {
        cache.set(key, { value, expires: Date.now() + TTL });
        while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
        return value;
    }).finally(() => inflight.delete(key));
    inflight.set(key, request);
    return request;
};

export const useCW721 = () => {
    const { address } = useAppSelector((state) => state.wallet);
    const { network, cw721Contracts } = useAppSelector((state) => state.storage);
    const { cw721Data, handleUpdateCW721WholeData, queryKey } = useCWContext();
    const generation = useRef(0);
    const identity = useRef({ queryKey, cw721Contracts });
    if (identity.current.queryKey !== queryKey || identity.current.cw721Contracts !== cw721Contracts) {
        identity.current = { queryKey, cw721Contracts };
        generation.current++;
    }
    useEffect(() => () => { generation.current++; }, []);
    const previous = useRef({ queryKey, data: cw721Data });
    previous.current = { queryKey, data: cw721Data };

    const handleCW721ContractsInfo = useCallback(async () => {
        const id = ++generation.current;
        const contracts = (cw721Contracts?.[address] || []).filter((item) => item.network.toLowerCase() === network.toLowerCase());
        const results = await Promise.all(contracts.map(async (contract): Promise<ICW721ContractState | null> => {
            try {
                const key = `721:${network.toLowerCase()}:${contract.address.toLowerCase()}`;
                const [metadata, total] = await Promise.all([
                    cached(key, async () => {
                        const [info, token] = await Promise.all([
                            readQueue(() => getCWContractInfo(contract.address)),
                            readQueue(() => getCW721ContractInfo(contract.address))
                        ]);
                        return { name: token.name, symbol: token.symbol, label: info.contract_info.label };
                    }),
                    readQueue(() => getCW721TotalNFTs(contract.address))
                ]);
                return { ...metadata, address: contract.address, network: contract.network, totalSupply: total.totalSupply, images: null };
            } catch {
                const old = previous.current.queryKey === queryKey && previous.current.data.find((item) => item.address === contract.address);
                return old ? { ...old, stale: true } : null;
            }
        }));
        if (id === generation.current) handleUpdateCW721WholeData(results.filter((item): item is ICW721ContractState => item !== null), queryKey);
    }, [address, cw721Contracts, network, queryKey, handleUpdateCW721WholeData]);
    return { handleCW721ContractsInfo };
};

export const useCW20 = () => {
    const { address } = useAppSelector((state) => state.wallet);
    const { network, cw20Contracts } = useAppSelector((state) => state.storage);
    const { cw20Data, handleUpdateCW20WholeData, queryKey } = useCWContext();
    const generation = useRef(0);
    const identity = useRef({ queryKey, cw20Contracts });
    if (identity.current.queryKey !== queryKey || identity.current.cw20Contracts !== cw20Contracts) {
        identity.current = { queryKey, cw20Contracts };
        generation.current++;
    }
    useEffect(() => () => { generation.current++; }, []);
    const previous = useRef({ queryKey, data: cw20Data });
    previous.current = { queryKey, data: cw20Data };

    const handleCW20ContractsInfo = useCallback(async () => {
        const id = ++generation.current;
        const contracts = (cw20Contracts?.[address] || []).filter((item) => item.network.toLowerCase() === network.toLowerCase());
        const results = await Promise.all(contracts.map(async (contract): Promise<ICW20ContractState | null> => {
            try {
                const key = `20:${network.toLowerCase()}:${contract.address.toLowerCase()}`;
                const tokenRequest = readQueue(() => getCW20TokenInfo(contract.address));
                const [metadata, token, balance] = await Promise.all([
                    cached(key, async () => {
                        const [info, extra, tokenInfo] = await Promise.all([
                            readQueue(() => getCWContractInfo(contract.address)),
                            readQueue(() => getCW20ExtraInfo(contract.address)).catch(() => null),
                            tokenRequest
                        ]);
                        const marketing = extra?.marketing || null;
                        const logo = marketing?.logo;
                        return { name: tokenInfo.name, symbol: tokenInfo.symbol, decimal: tokenInfo.decimals, label: info.contract_info.label, marketing, imgURI: typeof logo?.url === 'string' && logo.url ? logo.url : ICON_CW_NFT_THUMBNAIL };
                    }),
                    tokenRequest,
                    readQueue(() => getCW20Balance(contract.address, address))
                ]);
                return { ...metadata, address: contract.address, network: contract.network, totalSupply: token.total_supply, available: balance };
            } catch {
                const old = previous.current.queryKey === queryKey && previous.current.data.find ( (item) => item.address === contract.address);
                return old ? { ...old, stale: true } : null;
            }
        }));
        if (id === generation.current) handleUpdateCW20WholeData(results.filter((item): item is ICW20ContractState => item !== null), queryKey);
    }, [address, cw20Contracts, network, queryKey, handleUpdateCW20WholeData]);
    return { handleCW20ContractsInfo };
};
