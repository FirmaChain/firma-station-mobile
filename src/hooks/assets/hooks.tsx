import { useCallback, useEffect, useRef } from 'react';
import { ICON_CW_NFT_THUMBNAIL } from '@/constants/images';
import { useCWContext } from '@/context/cwContext';
import { useAppSelector } from '@/redux/hooks';
import {
    getCW20Balance,
    getCW20ExtraInfo,
    getCW20TokenInfo,
    getCW721ContractInfo,
    // getCW721NFTImage,
    getCW721TotalNFTs,
    getCWContractInfo
} from '@/util/firma';

export const useCW721 = () => {
    const { address } = useAppSelector((state) => state.wallet);
    const { network, cw721Contracts } = useAppSelector((state) => state.storage);

    const nonExistStoreValue = Boolean(cw721Contracts === undefined || cw721Contracts[address] === undefined);
    const { handleUpdateCW721WholeData, queryKey } = useCWContext();
    const generation = useRef(0);
    const identity = useRef({ queryKey, cw721Contracts });
    if (identity.current.queryKey !== queryKey || identity.current.cw721Contracts !== cw721Contracts) {
        identity.current = { queryKey, cw721Contracts };
        generation.current++;
    }
    useEffect(() => () => { generation.current++; }, []);

    const handleCW721ContractsInfo = useCallback(async () => {
        const id = ++generation.current;
        try {
            if (!address || nonExistStoreValue) {
                handleUpdateCW721WholeData([], queryKey);
                return;
            }

            const currentNetworkContracts =
                cw721Contracts[address]?.filter((one) => one.network.toLowerCase() === network.toLowerCase()) || [];

            const list = await Promise.all(
                currentNetworkContracts.map(async (contract) => {
                    const [cwInfo, cw721Info, totalInfo] = await Promise.all([
                        getCWContractInfo(contract.address),
                        getCW721ContractInfo(contract.address),
                        getCW721TotalNFTs(contract.address)
                    ]);

                    return {
                        address: contract.address,
                        name: cw721Info.name,
                        symbol: cw721Info.symbol,
                        label: cwInfo.contract_info.label,
                        totalSupply: totalInfo.totalSupply,
                        totalNFTIds: totalInfo.totalNFTIds,
                        images: null,
                        network: contract.network
                    };
                })
            );

            if (id === generation.current) handleUpdateCW721WholeData(list, queryKey);
        } catch (error) {
            throw error;
        }
    }, [cw721Contracts, nonExistStoreValue, handleUpdateCW721WholeData, network, address, queryKey]);

    // const handleThumbnail = async (contract: string, totalNFTIds: string[]) => {
    //     try {
    //         const images = [];
    //         for (let i = 0; i < Math.min(3, totalNFTIds.length); i++) {
    //             const id = totalNFTIds[i];
    //             try {
    //                 const image = await getCW721NFTImage({ contractAddress: contract, tokenId: id });
    //                 if (image === "") {
    //                     images.push(ICON_CW_NFT_THUMBNAIL);
    //                 } else {
    //                     images.push(image);
    //                 }
    //             } catch (error) {
    //                 console.error(`Failed to fetch image for NFT ID: ${id}`, error);
    //             }
    //         }

    //         return images;
    //     } catch (error) {
    //         console.log(error);
    //         return [];
    //     }
    // }

    return {
        handleCW721ContractsInfo
    };
};

export const useCW20 = () => {
    const { address } = useAppSelector((state) => state.wallet);
    const { network, cw20Contracts } = useAppSelector((state) => state.storage);

    const nonExist20StoreValue = Boolean(cw20Contracts === undefined || cw20Contracts[address] === undefined);
    const { handleUpdateCW20WholeData, queryKey } = useCWContext();
    const generation = useRef(0);
    const identity = useRef({ queryKey, cw20Contracts });
    if (identity.current.queryKey !== queryKey || identity.current.cw20Contracts !== cw20Contracts) {
        identity.current = { queryKey, cw20Contracts };
        generation.current++;
    }
    useEffect(() => () => { generation.current++; }, []);

    const handleCW20ContractsInfo = useCallback(async () => {
        const id = ++generation.current;
        try {
            if (!address || nonExist20StoreValue) {
                handleUpdateCW20WholeData([], queryKey);
                return;
            }

            const currentNetworkContracts =
                cw20Contracts[address]?.filter((one) => one.network.toLowerCase() === network.toLowerCase()) || [];

            const list = await Promise.all(
                currentNetworkContracts.map(async (contract) => {
                    const [cwInfo, cw20Info, cw20ExtraInfo, cw20Balance] = await Promise.all([
                        getCWContractInfo(contract.address),
                        getCW20TokenInfo(contract.address),
                        getCW20ExtraInfo(contract.address),
                        getCW20Balance(contract.address, address)
                    ]);

                    return {
                        address: contract.address,
                        name: cw20Info.name,
                        symbol: cw20Info.symbol,
                        decimal: cw20Info.decimals,
                        totalSupply: cw20Info.total_supply,
                        marketing: cw20ExtraInfo.marketing,
                        label: cwInfo.contract_info.label,
                        imgURI: cw20ExtraInfo.marketing.logo === null ? ICON_CW_NFT_THUMBNAIL : cw20ExtraInfo.marketing.logo.url,
                        available: cw20Balance,
                        network: contract.network
                    };
                })
            );

            if (id === generation.current) handleUpdateCW20WholeData(list, queryKey);
        } catch (error) {
            throw error;
        }
    }, [cw20Contracts, nonExist20StoreValue, handleUpdateCW20WholeData, network, address, queryKey]);

    return {
        handleCW20ContractsInfo
    };
};
