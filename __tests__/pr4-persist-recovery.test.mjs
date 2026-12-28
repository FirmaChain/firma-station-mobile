import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../src/redux/persistSanitizer.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
const defaults = {
    currency: 'USD', network: 'MainNet', notificationEnabled: false, notificationPermissionPrompted: false,
    contentVolume: { proposals: null, dapps: null }, historyVolume: {}, dappServicesVolume: {}, recoverType: {},
    validatorsProfile: { profileInfos: [], lastUpdatedTime: 0 }, lastSelectedWalletIndex: -1,
    favorite: [], cw20Contracts: {}, cw721Contracts: {}
};
const stubs = {
    '@/../config': { CHAIN_NETWORK: { MainNet: {}, TestNet: {} } },
    '@/constants/common': { CURRENCY_LIST: ['USD', 'EUR'] },
    './reducers/storageReducer': { default: () => defaults, __esModule: true }
};
const exports = {};
new Function('require', 'exports', compiled)((name) => stubs[name], exports);
const { sanitizeStorage, isSerializedPersistState } = exports;

describe('persisted cache recovery', () => {
    it('fills defaults and drops invalid nested entries and unknown fields', () => {
        const result = sanitizeStorage({
            network: 'invalid', currency: 'invalid', extra: 'discard', contentVolume: { proposals: 2, dapps: -1 },
            favorite: [{ ownerAddress: 'owner', favorite: [{ name: 'Alice', address: 'addr' }, { name: 7 }] }],
            validatorsProfile: { profileInfos: [{ operatorAddress: 'val', url: '' }, null], lastUpdatedTime: 'bad' },
            cw20Contracts: { owner: [{ address: 'contract', type: 'CW20', network: 'TestNet' }, { address: 'bad', type: 'CW20', network: 'bad' }] },
            recoverType: { owner: 'privateKey', bad: 'other' }
        });
        assert.equal(result.network, 'MainNet');
        assert.equal(result.currency, 'USD');
        assert.deepEqual(result.contentVolume, { proposals: 2, dapps: null });
        assert.deepEqual(result.favorite, [{ ownerAddress: 'owner', favorite: [{ name: 'Alice', address: 'addr' }] }]);
        assert.equal(result.validatorsProfile.profileInfos.length, 1);
        assert.equal(result.cw20Contracts.owner.length, 1);
        assert.deepEqual(result.recoverType, { owner: 'privateKey' });
        assert.equal('extra' in result, false);
        assert.deepEqual(sanitizeStorage(null), defaults);
    });
    it('validates both layers of serialized persist data', () => {
        assert.equal(isSerializedPersistState(JSON.stringify({ storage: JSON.stringify({ network: 'TestNet' }) })), true);
        for (const value of ['{', 'null', '[]', '{"storage":"{"}', '{"storage":{}}']) {
            assert.equal(isSerializedPersistState(value), false);
        }
    });
});
