import { useCallback, useEffect, useRef, useState } from 'react';
import { ICON_CW_NFT_THUMBNAIL } from '@/constants/images';
import { useAppSelector } from '@/redux/hooks';
import { getCW721NftIdList, getCW721NFTItemFromId, getNFTIdListOfOwner, getNFTItemFromId } from '@/util/firma';
import { readQueue } from '@/util/readQueue';
import { fetchSafeNftMetadata } from '@/util/safeMetadata';

export interface INFTTransctionState {
    height: number;
    transaction_hash: string;
    nftId: string;
    from: string;
    timestamp: string;
}

export interface INFTProps {
    id: string;
    name: string;
    image: string;
    description: string;
    identity: string;
    metaURI: string;
}

export const useNFT = () => {
    const { address: walletAddress } = useAppSelector((state) => state.wallet);
    const [NFTIdList, setNFTIdList] = useState<string[] | null>(null);
    const [MyNFTS, setMyNFTS] = useState<INFTProps[] | null>(null);
    const [isFetching, setIsFetching] = useState(true);
    const [identity, setIdentity] = useState('');
    const requests = useRef(new AbortController());
    const idRequests = useRef(new AbortController());

    useEffect(() => {
        const controller = new AbortController();
        idRequests.current = controller;
        setNFTIdList(null);
        setMyNFTS(null);
        return () => controller.abort();
    }, [walletAddress]);

    useEffect(() => {
        const controller = new AbortController();
        requests.current = controller;
        return () => controller.abort();
    }, [walletAddress, identity]);

    const handleNFTIdList = useCallback(async () => {
        const signal = idRequests.current.signal;
        setIsFetching(true);
        try {
            const list = await readQueue(() => getNFTIdListOfOwner(walletAddress));
            if (!signal.aborted) setNFTIdList([...new Set(list.nftIdList)]);
        } catch (error) {
            if (!signal.aborted) setIsFetching(false);
            throw error;
        }
    }, [walletAddress]);

    useEffect(() => {
        if (NFTIdList === null) return;
        const controller = new AbortController();
        const load = async () => {
            setIsFetching(true);
            const items = await Promise.all(
                NFTIdList.map((id) => readQueue(() => (controller.signal.aborted ? Promise.resolve(null) : getNFTItemFromId(id))))
            );
            const results = await Promise.all(
                items.map(async (nft): Promise<INFTProps | null> => {
                    if (!nft || !identity || controller.signal.aborted) return null;
                    try {
                        const metadata = await fetchSafeNftMetadata(nft.tokenURI, controller.signal);
                        if (metadata.identity !== identity) return null;
                        return {
                            id: nft.id,
                            name: metadata.name ?? '',
                            image: metadata.imageURI ?? '',
                            description: metadata.description ?? '',
                            identity: metadata.identity,
                            metaURI: metadata.metaURI ?? ''
                        };
                    } catch {
                        return null;
                    }
                })
            );
            if (!controller.signal.aborted) {
                setMyNFTS(results.filter((item): item is INFTProps => item !== null));
                setIsFetching(false);
            }
        };
        void load();
        return () => controller.abort();
    }, [NFTIdList, identity, walletAddress]);

    return {
        MyNFTS,
        NFTIdList,
        isFetching,
        handleNFTIdList,
        handleIdentity: setIdentity,
        getNFTMetaData: (uri: string) => fetchSafeNftMetadata(uri, requests.current.signal)
    };
};

export const useCW721NFT = ({ contractAddress }: { contractAddress: string | null }) => {
    const { address: walletAddress } = useAppSelector((state) => state.wallet);
    const [CW721NFTIdList, setCW721NFTIdList] = useState<string[] | null>(null);
    const [MyCW721NFTS, setMyCW721NFTS] = useState<INFTProps[] | null>(null);
    const [isFetching, setIsFetching] = useState(true);
    const requests = useRef(new AbortController());

    useEffect(() => {
        const controller = new AbortController();
        requests.current = controller;
        setCW721NFTIdList(null);
        setMyCW721NFTS(null);
        return () => controller.abort();
    }, [contractAddress, walletAddress]);

    const handleCW721NFTIdList = useCallback(
        async (startId: string) => {
            if (contractAddress === null) return;
            const signal = requests.current.signal;
            setIsFetching(true);
            try {
                const ids = await readQueue(() => getCW721NftIdList(contractAddress, walletAddress, startId));
                if (!signal.aborted) setCW721NFTIdList([...new Set(ids)]);
            } catch (error) {
                if (!signal.aborted) setIsFetching(false);
                throw error;
            }
        },
        [contractAddress, walletAddress]
    );

    useEffect(() => {
        if (contractAddress === null || CW721NFTIdList === null) return;
        const controller = new AbortController();
        const load = async () => {
            const items = await Promise.all(
                CW721NFTIdList.map((id) =>
                    readQueue(async () => {
                        if (controller.signal.aborted) return null;
                        const nft = await getCW721NFTItemFromId(contractAddress, id);
                        return nft ? { id, tokenURI: nft.info.token_uri } : null;
                    })
                )
            );
            const results = await Promise.all(
                items.map(async (nft): Promise<INFTProps | null> => {
                    if (!nft || controller.signal.aborted) return null;
                    try {
                        const metadata = await fetchSafeNftMetadata(nft.tokenURI, controller.signal);
                        return {
                            id: nft.id,
                            name: metadata.name ?? nft.id,
                            image: metadata.imageURI ?? ICON_CW_NFT_THUMBNAIL,
                            description: metadata.description ?? '',
                            identity: metadata.identity ?? '',
                            metaURI: metadata.metaURI ?? ''
                        };
                    } catch {
                        return { id: nft.id, name: nft.id, image: ICON_CW_NFT_THUMBNAIL, description: '', identity: '', metaURI: '' };
                    }
                })
            );
            if (!controller.signal.aborted) {
                setMyCW721NFTS(results.filter((item): item is INFTProps => item !== null));
                setIsFetching(false);
            }
        };
        void load();
        return () => controller.abort();
    }, [CW721NFTIdList, contractAddress, walletAddress]);

    return {
        MyCW721NFTS,
        CW721NFTIdList,
        isFetching,
        handleCW721NFTIdList,
        getCW721NFTMetaData: (uri: string) => fetchSafeNftMetadata(uri, requests.current.signal)
    };
};

export const useDappCertified = () => {
    const Certified = (metaData: any | null | undefined) => {
        let certified = 0;
        if (metaData === null || metaData === undefined) return 0;
        if (metaData.url.includes('https://')) certified = 1;
        if (metaData.isCertified) certified = 2;

        return certified;
    };

    return { Certified };
};
