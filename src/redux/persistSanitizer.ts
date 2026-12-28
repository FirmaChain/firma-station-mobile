import { CHAIN_NETWORK } from '@/../config';
import { CURRENCY_LIST } from '@/constants/common';

import storageReducer from './reducers/storageReducer';
import { ICWContractsState, IFavoriteState } from './types';

const record = (value: unknown): Record<string, unknown> =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0;
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const network = (value: unknown): value is string => text(value) && Object.prototype.hasOwnProperty.call(CHAIN_NETWORK, value);
const entries = (value: unknown) => Object.entries(record(value)).filter(([key]) => key !== '__proto__' && key !== 'constructor' && key !== 'prototype');

function volumes(value: unknown) {
    return Object.fromEntries(entries(value).filter(([, item]) => count(item)));
}

function contracts(value: unknown, type: ICWContractsState['type']) {
    return Object.fromEntries(
        entries(value)
            .filter(([, list]) => Array.isArray(list))
            .map(([key, list]) => [
                key,
                (list as unknown[]).flatMap((item) => {
                    const entry = record(item);
                    return text(entry.address) && entry.type === type && network(entry.network)
                        ? [{ address: entry.address, type, network: entry.network }]
                        : [];
                })
            ])
    );
}

export function sanitizeStorage(value: unknown) {
    const defaults = storageReducer(undefined, { type: '@@persist/defaults' });
    const source = record(value);
    const content = record(source.contentVolume);
    const profiles = record(source.validatorsProfile);
    const favorite: IFavoriteState[] = Array.isArray(source.favorite)
        ? source.favorite.flatMap((item: unknown) => {
              const owner = record(item);
              if (!text(owner.ownerAddress) || !Array.isArray(owner.favorite)) return [];
              return [{
                  ownerAddress: owner.ownerAddress,
                  favorite: owner.favorite.flatMap((item: unknown) => {
                      const entry = record(item);
                      if (!text(entry.name) || !text(entry.address) || (entry.memo !== undefined && typeof entry.memo !== 'string')) return [];
                      return [{ name: entry.name, address: entry.address, ...(typeof entry.memo === 'string' ? { memo: entry.memo } : {}) }];
                  })
              }];
          })
        : [];
    return {
        ...defaults,
        currency: text(source.currency) && CURRENCY_LIST.includes(source.currency) ? source.currency : defaults.currency,
        network: network(source.network) ? source.network : defaults.network,
        notificationEnabled: typeof source.notificationEnabled === 'boolean' ? source.notificationEnabled : defaults.notificationEnabled,
        notificationPermissionPrompted: typeof source.notificationPermissionPrompted === 'boolean' ? source.notificationPermissionPrompted : defaults.notificationPermissionPrompted,
        contentVolume: {
            proposals: count(content.proposals) ? content.proposals : null,
            dapps: count(content.dapps) ? content.dapps : null
        },
        historyVolume: volumes(source.historyVolume),
        dappServicesVolume: volumes(source.dappServicesVolume),
        recoverType: Object.fromEntries(entries(source.recoverType).filter(([, item]) => item === 'mnemonic' || item === 'privateKey')),
        validatorsProfile: {
            profileInfos: Array.isArray(profiles.profileInfos)
                ? profiles.profileInfos.flatMap((item: unknown) => {
                      const profile = record(item);
                      return text(profile.operatorAddress) && typeof profile.url === 'string' ? [{ operatorAddress: profile.operatorAddress, url: profile.url }] : [];
                  })
                : [],
            lastUpdatedTime: count(profiles.lastUpdatedTime) ? profiles.lastUpdatedTime : 0
        },
        lastSelectedWalletIndex: typeof source.lastSelectedWalletIndex === 'number' && Number.isSafeInteger(source.lastSelectedWalletIndex) && source.lastSelectedWalletIndex >= -1 ? source.lastSelectedWalletIndex : -1,
        favorite,
        cw20Contracts: contracts(source.cw20Contracts, 'CW20'),
        cw721Contracts: contracts(source.cw721Contracts, 'CW721')
    };
}

// Redux Persist parses both the outer object and each serialized slice before migration.
export function isSerializedPersistState(value: string): boolean {
    try {
        const outer: unknown = JSON.parse(value);
        if (outer === null || typeof outer !== 'object' || Array.isArray(outer)) return false;
        return Object.values(outer).every((slice) => {
            if (typeof slice !== 'string') return false;
            JSON.parse(slice);
            return true;
        });
    } catch {
        return false;
    }
}
