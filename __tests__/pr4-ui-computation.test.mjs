import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import {
    createCipheriv as nodeCreateCipheriv,
    createDecipheriv as nodeCreateDecipheriv,
    pbkdf2 as nodePbkdf2,
    randomBytes as nodeRandomBytes
} from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const output = globalThis.console;
const previousLog = output.log;
const previousError = output.error;
output.log = () => {};
output.error = () => {};
after(() => {
    output.log = previousLog;
    output.error = previousError;
});

globalThis.requestAnimationFrame = (callback) => {
    callback(0);
    return 0;
};

const UNSAFE_INTEGER = '9007199254740993';
const moduleCache = new Map();
const kdfCalls = [];
const keychainCalls = [];
const validatorUpdates = [];
const avatarLists = [];
const ui = { selectPress: null, login: null, resets: 0 };
const memory = new Map();
const asyncStorage = {
    errorKey: '',
    reads: [],
    async getItem(key) {
        this.reads.push(key);
        if (this.errorKey === key) throw new Error(`storage read failed: ${key}`);
        return memory.has(key) ? memory.get(key) : null;
    },
    async setItem(key, value) {
        memory.set(key, String(value));
    },
    async removeItem(key) {
        memory.delete(key);
    }
};
const persistCapture = { config: null };
const walletApi = {
    calls: [],
    gate: null,
    fail: false,
    async getRecoverValueWithMeta(name, password) {
        walletApi.calls.push({ name, password });
        if (walletApi.gate) await walletApi.gate;
        if (walletApi.fail) throw new Error('Failed to decrypt wallet data.');
        return { recoverValue: 'seed phrase', needsMigration: false };
    },
    async getWalletList() {
        return ['daily'];
    },
    async setWalletList() {},
    async setWalletWithAutoLogin() {},
    async setEncryptPassword() {},
    async setBioAuth() {},
    async migrateRecoverValueToV2() {},
    async getUseBioAuth() {
        return false;
    },
    async getWalletWithAutoLoginInfo() {
        return { name: 'daily', address: 'firma1user' };
    },
    async getPasswordViaBioAuth() {
        return '';
    },
    async getAutoLoginTimestamp() {
        return null;
    },
    async removePasswordViaBioAuthByTimestamp() {},
    async removeEncryptPasswordByTimestamp() {},
    async removeWalletWithAutoLogin() {}
};

const appState = {
    wallet: { address: 'firma1user', name: 'daily' },
    common: { loading: false, maintenanceState: false, connect: true },
    storage: {
        network: 'MainNet',
        lastSelectedWalletIndex: -1,
        validatorsProfile: { profileInfos: undefined }
    },
    staking: { validator: null, validators: [], delegate: null }
};

const chainState = {
    validators: [],
    signingInfos: [],
    common: {
        stakingPool: { bonded_tokens: '1000000' },
        slashing: { signed_blocks_window: '100' },
        mintInflation: 0,
        totalSupply: '1000000'
    }
};

const hook = { cursor: 0, states: [], effects: [] };

function useState(init) {
    const index = hook.cursor++;
    if (!Object.prototype.hasOwnProperty.call(hook.states, index)) {
        hook.states[index] = typeof init === 'function' ? init() : init;
    }
    return [
        hook.states[index],
        (value) => {
            hook.states[index] = typeof value === 'function' ? value(hook.states[index]) : value;
        }
    ];
}

function useRef(init) {
    const index = hook.cursor++;
    if (!Object.prototype.hasOwnProperty.call(hook.states, index)) hook.states[index] = { current: init };
    return hook.states[index];
}

function useEffect(effect) {
    hook.effects.push(effect);
}

const React = {
    createElement(type, props, ...children) {
        const nextProps = props || {};
        if (children.length > 0) nextProps.children = children.length === 1 ? children[0] : children;
        return typeof type === 'function' ? type(nextProps) : { type, props: nextProps };
    },
    Fragment: 'Fragment'
};

function passthrough() {
    return null;
}

function Button(props) {
    ui.selectPress = props.onPressEvent;
    return null;
}

function InputBox(props) {
    ui.login = props.loginHandler;
    return null;
}

const quickCrypto = {
    randomBytes(size) {
        return Buffer.from(nodeRandomBytes(size));
    },
    pbkdf2(password, salt, iterations, keylen, digest, callback) {
        kdfCalls.push({ iterations, keylen, digest });
        nodePbkdf2(password, salt, iterations, keylen, digest, callback);
    },
    createCipheriv(algorithm, key, iv) {
        return nodeCreateCipheriv(algorithm, key, iv);
    },
    createDecipheriv(algorithm, key, iv) {
        return nodeCreateDecipheriv(algorithm, key, iv);
    }
};

const keychainProbe = new Proxy(
    {},
    {
        get(_target, property) {
            keychainCalls.push(String(property));
            return async () => false;
        }
    }
);

const specStubs = {
    react: { ...React, useState, useRef, useEffect, useMemo: (factory) => factory(), useCallback: (fn) => fn, default: React },
    'react-native': {
        Alert: { alert() {} },
        Animated: { Value: class Value {}, View: passthrough },
        Keyboard: { dismiss() {}, addListener() { return { remove() {} }; } },
        KeyboardAvoidingView: passthrough,
        Platform: { select: (options) => options.ios },
        Pressable: passthrough,
        StyleSheet: { create: (styles) => styles },
        Text: passthrough,
        TouchableOpacity: passthrough,
        View: passthrough
    },
    'react-native-keychain': keychainProbe,
    'react-native-quick-crypto': quickCrypto,
    'react-native-toast-message': { default: { show() {} }, show() {} },
    '@craftzdog/react-native-buffer': { Buffer },
    '@firmachain/firma-js': {
        FirmaUtil: {
            getFCTStringFromUFCT(amount) {
                return String(Number(amount) / 1_000_000);
            },
            getValConsAddressFromAccAddress(publicKey) {
                return `cons-${publicKey}`;
            }
        }
    },
    '@react-native-async-storage/async-storage': asyncStorage,
    '@react-navigation/native': { useNavigation: () => ({ reset() { ui.resets += 1; }, goBack() {} }) },
    '@/redux/actions': {
        CommonActions: {
            beginLoadingProgress() {
                return 'loading-1';
            },
            endLoadingProgress() {},
            handleLoggedIn() {},
            handleLockStation() {},
            handleAppPausedTime() {}
        },
        StorageActions: { handleLastSelectedWalletIndex() {} },
        WalletActions: { handleWalletName() {}, handleWalletAddress() {} },
        StakingActions: {
            updateValidatorsState(list) {
                validatorUpdates.push(list);
            },
            updateStakingRewardState() {}
        }
    },
    '@/redux/hooks': { useAppSelector: (selector) => selector(appState) },
    '@/util/firma': {
        async getAddressFromRecoverValue() {
            return 'firma1derived';
        },
        async getValidators() {
            return chainState.validators;
        },
        async getStakingPoolState() {
            return chainState.common.stakingPool;
        },
        async getSlashingState() {
            return chainState.common.slashing;
        },
        async getMintInflation() {
            return chainState.common.mintInflation;
        },
        async getBankSupply() {
            return chainState.common.totalSupply;
        },
        async getSigningInfos() {
            return chainState.signingInfos;
        },
        async getDelegations() {
            return [];
        },
        async getRedelegations() {
            return [];
        },
        async getUndelegations() {
            return [];
        },
        async getStakingGrant() {
            return [];
        },
        async getStaking() {
            return { stakingReward: 0, available: 0, delegated: '0', undelegate: '0' };
        },
        async getBalanceFromAdr() {
            return '0';
        }
    },
    '@/util/wallet': walletApi,
    '@/util/validationCheck': { async PasswordCheck() { return true; } },
    '@/util/bioAuth': { async confirmViaBioAuth() { return false; } },
    '@/util/detect': { async removeAllData() {} },
    '@/util/animation': { easeInAndOutAnim() {}, fadeIn() {} },
    '@/navigators/appRoutes': { Screens: { Home: 'Home', Welcome: 'Welcome' } }
};

function resolveFile(specifier, fromDir) {
    const base = specifier.startsWith('@/') ? path.join(root, 'src', specifier.slice(2)) : path.resolve(fromDir, specifier);
    const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.json`, path.join(base, 'index.ts'), path.join(base, 'index.tsx'), path.join(base, 'index.js')];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    throw new Error(`Cannot resolve ${specifier} from ${fromDir}`);
}

function compileTypeScript(file) {
    let source = fs.readFileSync(file, 'utf8');
    if (file.endsWith(`${path.sep}hooks${path.sep}staking${path.sep}hooks.tsx`)) {
        source = source.replaceAll(
            ': EMPTY_VALIDATOR_PROFILES;',
            ': EMPTY_VALIDATOR_PROFILES;\n    globalThis.__pr4AvatarLists.push(validatorsAvatarList);'
        );
        source += '\nexport const emptyValidatorProfiles = EMPTY_VALIDATOR_PROFILES;\n';
    }
    if (file.endsWith(`${path.sep}loginCheck${path.sep}index.tsx`)) {
        source = source.replace('const [dimActive, setDimActive] = useState(true);', 'const [dimActive, setDimActive] = useState(false);');
        source = source.replace('const [loading, setLoading] = useState(true); // Get wallet information', 'const [loading, setLoading] = useState(false); // Get wallet information');
    }
    return ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
        fileName: file
    }).outputText;
}

function loadFile(file) {
    const cached = moduleCache.get(file);
    if (cached) return cached.exports;
    if (file.endsWith(`${path.sep}walletSelector.tsx`) || file.endsWith(`${path.sep}description.tsx`)) return passthrough;
    if (file.endsWith(`${path.sep}inputBox.tsx`)) return InputBox;
    const module = { exports: {} };
    moduleCache.set(file, module);
    if (file.endsWith('.json')) {
        module.exports = JSON.parse(fs.readFileSync(file, 'utf8'));
        return module.exports;
    }
    const compiled = compileTypeScript(file);
    const dirname = path.dirname(file);
    const wrapper = new Function('exports', 'require', 'module', '__filename', '__dirname', 'Buffer', compiled);
    wrapper(module.exports, (specifier) => loadSpecifier(specifier, dirname), module, file, dirname, Buffer);
    return module.exports;
}

function reduxPersist() {
    const real = require('redux-persist');
    return new Proxy(real, {
        get(target, property) {
            if (property === 'persistReducer') {
                return (config, reducer) => {
                    persistCapture.config = config;
                    return target.persistReducer(config, reducer);
                };
            }
            const value = target[property];
            return typeof value === 'function' ? value.bind(target) : value;
        }
    });
}

function loadSpecifier(specifier, fromDir) {
    if (specifier === 'redux-persist') return reduxPersist();
    if (specifier === 'react-native-keychain' || specifier === '@/util/keystore') keychainCalls.push(specifier);
    if (Object.prototype.hasOwnProperty.call(specStubs, specifier)) return specStubs[specifier];
    if (specifier.startsWith('@/components/')) return specifier.endsWith('/button/button') ? Button : passthrough;
    if (!specifier.startsWith('.') && !specifier.startsWith('@/')) return require(require.resolve(specifier, { paths: [fromDir, root] }));
    return loadFile(resolveFile(specifier, fromDir));
}

function loadApp(specifier) {
    return loadSpecifier(specifier, path.join(root, 'src'));
}

function mount(component, runEffects = false) {
    hook.cursor = 0;
    hook.states = [];
    hook.effects = [];
    const value = component();
    if (runEffects) for (const effect of hook.effects) effect();
    return value;
}

function flush() {
    return Promise.resolve().then(() => Promise.resolve()).then(() => Promise.resolve()).then(() => Promise.resolve());
}

async function waitForRehydrate(store) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
        if (store.getState()._persist?.rehydrated) return;
        await new Promise((resolve) => setImmediate(resolve));
    }
    throw new Error('Persisted store did not rehydrate.');
}

function reloadStore() {
    moduleCache.delete(path.join(root, 'src', 'redux', 'store.tsx'));
    return loadApp('@/redux/store');
}

function sealAtIterations(plaintext, password, iterations) {
    const salt = nodeRandomBytes(16);
    const iv = nodeRandomBytes(12);
    const key = require('node:crypto').pbkdf2Sync(password, salt, iterations, 32, 'sha256');
    const cipher = nodeCreateCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return JSON.stringify({
        v: 2,
        kdf: 'pbkdf2-sha256',
        iter: iterations,
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        ct: ciphertext.toString('base64')
    });
}

function validator(publicKey, status = 'BOND_STATUS_BONDED', jailed = false) {
    return {
        jailed,
        status,
        consensus_pubkey: { key: publicKey },
        operator_address: `oper-${publicKey}`,
        description: { moniker: publicKey },
        tokens: '1000000',
        commission: { commission_rates: { rate: '0.1' } }
    };
}

const common = loadApp('@/util/common');
const { convertAmountByDecimal, convertAmountByDecimalToTx, sumIntegerStrings } = common;

describe('S6 exact string amounts', () => {
    it('round-trips 9007199254740993 through decimals 0, 6, and 18 and sums with BigInt', () => {
        assert.equal(Number(UNSAFE_INTEGER), 9007199254740992);
        for (const decimals of [0, 6, 18]) {
            const display = convertAmountByDecimal(UNSAFE_INTEGER, decimals);
            assert.equal(convertAmountByDecimalToTx(display, decimals), UNSAFE_INTEGER);
        }
        assert.equal(convertAmountByDecimalToTx('1', 0), '1');
        assert.equal(convertAmountByDecimalToTx('1', 6), '1000000');
        assert.equal(convertAmountByDecimalToTx('1', 18), `1${'0'.repeat(18)}`);
        assert.equal(convertAmountByDecimal('1', 6), '0.000001');
        assert.equal(convertAmountByDecimal('1', 18), `0.${'0'.repeat(17)}1`);

        const numberSum = String(Number(UNSAFE_INTEGER) + Number(UNSAFE_INTEGER));
        const exactSum = sumIntegerStrings([UNSAFE_INTEGER, UNSAFE_INTEGER]);
        assert.equal(exactSum, '18014398509481986');
        assert.notEqual(exactSum, numberSum);
        assert.equal(sumIntegerStrings([UNSAFE_INTEGER, '1']), '9007199254740994');
        assert.equal(sumIntegerStrings([convertAmountByDecimalToTx('9007199254740993.5', 6), '1']), '9007199254740993500001');
    });

    it('canonicalizes zero and sums an empty list to 0', () => {
        for (const decimals of [0, 6, 18]) {
            assert.equal(convertAmountByDecimalToTx('0', decimals), '0');
            assert.equal(convertAmountByDecimalToTx('000', decimals), '0');
        }
        assert.equal(convertAmountByDecimalToTx('0.0', 6), '0');
        assert.equal(convertAmountByDecimalToTx('0.000000', 6), '0');
        assert.equal(convertAmountByDecimalToTx('000.000000000000000000', 18), '0');
        assert.equal(sumIntegerStrings([]), '0');
        assert.equal(sumIntegerStrings(['0', '000', '0']), '0');
    });

    it('rejects scientific notation, signs, whitespace, malformed decimals, excess digits, invalid decimals, and unsafe numbers', () => {
        for (const value of ['1e-7', '1e6', '-1', '-0.1', '+1', '+0.1', ' 1', '1 ', '1\n', '\t1', '1.', '.1', '1.2.3', '1.0000001']) {
            assert.throws(() => convertAmountByDecimalToTx(value, 6), /Invalid amount|more decimal places/, value);
        }
        assert.throws(() => convertAmountByDecimalToTx('1.0', 0), /more decimal places/);
        for (const decimals of [-1, 256, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
            assert.throws(() => convertAmountByDecimalToTx('1', decimals), /Invalid decimal count/);
        }
        for (const value of [Number(UNSAFE_INTEGER), Number.NaN, Number.POSITIVE_INFINITY, -1, 0.1]) {
            assert.throws(() => convertAmountByDecimalToTx(value, value === 0.1 ? 18 : 6), /unsafe|Invalid amount/, String(value));
        }
    });
});

describe('P4 async keystore v2', () => {
    const password = 'wallet-password';
    const secret = 'abandon ability able about above';

    it('round-trips through async PBKDF2-SHA256 and rejects a wrong password or tampering', async () => {
        const { decryptV2, encryptV2 } = loadApp('@/util/keystoreV2');
        const started = kdfCalls.length;
        const first = await encryptV2(secret, password);
        const second = await encryptV2(secret, password);
        assert.equal(kdfCalls.at(-1).digest, 'sha256');
        assert.equal(kdfCalls.at(-1).keylen, 32);
        assert.equal(kdfCalls.at(-1).iterations, 100_000);
        assert.ok(kdfCalls.length >= started + 2);
        assert.notEqual(first, second);
        assert.equal(await decryptV2(first, password), secret);
        assert.equal(await decryptV2(first, 'other-password'), '');

        const tampered = JSON.parse(first);
        const ciphertext = Buffer.from(tampered.ct, 'base64');
        ciphertext[0] ^= 0xff;
        tampered.ct = ciphertext.toString('base64');
        assert.equal(await decryptV2(JSON.stringify(tampered), password), '');

        const tamperedTag = JSON.parse(first);
        const tag = Buffer.from(tamperedTag.tag, 'base64');
        tag[0] ^= 0xff;
        tamperedTag.tag = tag.toString('base64');
        assert.equal(await decryptV2(JSON.stringify(tamperedTag), password), '');
    });

    it('accepts iteration bounds and rejects iterations outside 1000 through 1000000', async () => {
        const { decryptV2, encryptV2 } = loadApp('@/util/keystoreV2');
        for (const iterations of [1_000, 1_000_000]) {
            const before = kdfCalls.length;
            const envelope = sealAtIterations(secret, password, iterations);
            assert.equal(await decryptV2(envelope, password), secret);
            assert.equal(kdfCalls.at(-1).iterations, iterations);
            assert.ok(kdfCalls.length > before);
        }
        const template = JSON.parse(await encryptV2(secret, password));
        for (const iterations of [999, 1_000_001, 0, -1]) {
            const before = kdfCalls.length;
            assert.equal(await decryptV2(JSON.stringify({ ...template, iter: iterations }), password), '');
            assert.equal(kdfCalls.length, before);
        }
    });

    it('ignores a duplicate unlock until the in-flight attempt settles, then allows a retry', async () => {
        const SelectWallet = loadApp('@/organisms/welcome/selectWallet').default;
        const LoginCheck = loadApp('@/organisms/loginCheck').default;
        const hold = { resolve: () => {} };
        hold.promise = new Promise((resolve) => {
            hold.resolve = resolve;
        });
        walletApi.calls.length = 0;
        walletApi.fail = false;
        walletApi.gate = hold.promise;

        mount(SelectWallet);
        const selectPress = ui.selectPress;
        const first = selectPress();
        const duplicate = selectPress();
        await flush();
        assert.equal(walletApi.calls.length, 1);
        hold.resolve();
        await first;
        await duplicate;
        assert.equal(walletApi.calls.length, 1);
        assert.equal(ui.resets, 1);

        walletApi.gate = null;
        walletApi.fail = true;
        await selectPress();
        await selectPress();
        assert.equal(walletApi.calls.length, 3);

        walletApi.calls.length = 0;
        walletApi.fail = false;
        const secondHold = { resolve: () => {} };
        secondHold.promise = new Promise((resolve) => {
            secondHold.resolve = resolve;
        });
        walletApi.gate = secondHold.promise;
        mount(LoginCheck);
        const login = ui.login;
        const loginAttempt = login('ignored', 'daily', password);
        const loginDuplicate = login('ignored', 'daily', password);
        await flush();
        assert.equal(walletApi.calls.length, 1);
        secondHold.resolve();
        await loginAttempt;
        await loginDuplicate;
        assert.equal(walletApi.calls.length, 1);
        walletApi.gate = null;
    });
});

describe('S7 persisted state migration', () => {
    it('migrates unversioned state and sanitizes each hydration independently', async () => {
        assert.equal(keychainCalls.length, 0);
        const storeSource = fs.readFileSync(path.join(root, 'src', 'redux', 'store.tsx'), 'utf8');
        const sanitizerSource = fs.readFileSync(path.join(root, 'src', 'redux', 'persistSanitizer.ts'), 'utf8');
        assert.equal(storeSource.includes('keychain'), false);
        assert.equal(sanitizerSource.includes('keychain'), false);

        memory.clear();
        asyncStorage.errorKey = '';
        memory.set(
            'persist:root',
            JSON.stringify({
                storage: JSON.stringify({
                    currency: 'JPY',
                    network: 'TestNet',
                    lastSelectedWalletIndex: 4,
                    favorite: 'bad',
                    notificationEnabled: 'yes'
                }),
                _persist: JSON.stringify({ version: -1, rehydrated: true })
            })
        );
        const unversioned = reloadStore().store;
        await waitForRehydrate(unversioned);
        assert.equal(unversioned.getState().storage.currency, 'JPY');
        assert.equal(unversioned.getState().storage.network, 'TestNet');
        assert.equal(unversioned.getState().storage.lastSelectedWalletIndex, 4);
        assert.deepEqual(unversioned.getState().storage.favorite, []);
        assert.equal(unversioned.getState().storage.notificationEnabled, false);
        assert.equal(unversioned.getState()._persist.version, 1);

        const { migrate } = persistCapture.config;
        const first = await migrate({ storage: { currency: 'KRW', network: 'TestNet', contentVolume: { proposals: 3, dapps: -1 } } }, -1);
        const second = await migrate({ storage: { currency: 'nope', notificationEnabled: true, lastSelectedWalletIndex: 1.5, favorite: [{ ownerAddress: 'firma1owner', favorite: [{ name: 'Ada', address: 'firma1dest', memo: 7 }] }] } }, undefined);
        assert.equal(first._persist.version, 1);
        assert.equal(first.storage.currency, 'KRW');
        assert.equal(first.storage.network, 'TestNet');
        assert.deepEqual(first.storage.contentVolume, { proposals: 3, dapps: null });
        assert.equal(second.storage.currency, 'USD');
        assert.equal(second.storage.network, 'MainNet');
        assert.equal(second.storage.notificationEnabled, true);
        assert.equal(second.storage.lastSelectedWalletIndex, -1);
        assert.deepEqual(second.storage.favorite, [{ ownerAddress: 'firma1owner', favorite: [] }]);
        assert.equal(first.storage.currency, 'KRW');

        const missing = await migrate(undefined, -1);
        assert.equal(missing.storage.currency, 'USD');
        assert.equal(missing.storage.network, 'MainNet');
        assert.deepEqual(missing.storage.cw20Contracts, {});
        const polluted = JSON.parse('{"__proto__":{"polluted":true},"constructor":1,"prototype":2,"good":3,"bad":"x"}');
        const sanitized = await migrate({ storage: { historyVolume: polluted, validatorsProfile: null, cw721Contracts: { owner: [{ address: 'contract', type: 'CW20', network: 'MainNet' }] } } }, -1);
        assert.deepEqual(sanitized.storage.historyVolume, { good: 3 });
        assert.equal(Object.prototype.polluted, undefined);
        assert.deepEqual(sanitized.storage.validatorsProfile, { profileInfos: [], lastUpdatedTime: 0 });
        assert.deepEqual(sanitized.storage.cw721Contracts.owner, []);
    });

    it('falls back only for the persist key and does not touch Keychain', async () => {
        const before = keychainCalls.length;
        memory.set('persist:root', '{');
        memory.set('persist:not-root', '{');
        asyncStorage.errorKey = '';
        asyncStorage.reads.length = 0;
        const malformed = reloadStore().store;
        await waitForRehydrate(malformed);
        assert.equal(malformed.getState().storage.network, 'MainNet');
        assert.equal(malformed.getState().storage.currency, 'USD');
        assert.equal(await persistCapture.config.storage.getItem('persist:not-root'), '{');

        asyncStorage.errorKey = 'persist:root';
        assert.equal(await persistCapture.config.storage.getItem('persist:root'), null);
        asyncStorage.errorKey = 'persist:not-root';
        await assert.rejects(() => persistCapture.config.storage.getItem('persist:not-root'), /storage read failed: persist:not-root/);
        asyncStorage.errorKey = 'persist:root';
        memory.set('persist:root', '{"storage":"{}"}');
        const thrown = reloadStore();
        await waitForRehydrate(thrown.store);
        assert.equal(thrown.store.getState().storage.lastSelectedWalletIndex, -1);
        assert.equal(keychainCalls.length, before);
        assert.equal(asyncStorage.reads.every((key) => key === 'persist:root' || key === 'persist:not-root'), true);
    });
});

describe('P3 signing info and avatar fallback', () => {
    it('looks up signing info by consensus address and reuses one empty avatar list', async () => {
        globalThis.__pr4AvatarLists = avatarLists;
        avatarLists.length = 0;
        const staking = loadApp('@/hooks/staking/hooks');
        const profiles = [{ operatorAddress: 'oper-beta', url: 'https://cdn.example/beta.png' }];
        appState.storage.validatorsProfile = { profileInfos: profiles };
        chainState.signingInfos = [
            { address: 'cons-alpha', tombstoned: false, missed_blocks_counter: '1' },
            { address: 'cons-beta', tombstoned: true, missed_blocks_counter: '25' },
            { address: 'cons-beta', tombstoned: false, missed_blocks_counter: '4' }
        ];
        chainState.validators = [
            validator('beta'),
            validator('alpha'),
            validator('gamma'),
            validator('jailed', 'BOND_STATUS_BONDED', true),
            validator('unbonding', 'BOND_STATUS_UNBONDING', false)
        ];
        validatorUpdates.length = 0;
        mount(staking.useValidatorData, true);
        await flush();
        const list = validatorUpdates.at(-1);
        assert.deepEqual(
            list.map((item) => [item.validatorAddress, item.tombstoned, item.condition, item.validatorAvatar]),
            [
                ['oper-beta', false, '96.00', 'https://cdn.example/beta.png'],
                ['oper-alpha', false, '99.00', ''],
                ['oper-gamma', false, '100.00', '']
            ]
        );
        assert.equal(avatarLists.at(-1), profiles);

        avatarLists.length = 0;
        appState.storage.validatorsProfile = undefined;
        mount(staking.useDelegationData);
        mount(staking.useValidatorData);
        assert.equal(avatarLists.length, 2);
        assert.equal(avatarLists[0], staking.emptyValidatorProfiles);
        assert.equal(avatarLists[1], staking.emptyValidatorProfiles);
        assert.equal(staking.getValidatorAvatarURL(staking.emptyValidatorProfiles, 'oper-beta'), '');
        assert.equal(staking.getValidatorAvatarURL(profiles, 'oper-beta'), 'https://cdn.example/beta.png');
        assert.equal(staking.getValidatorAvatarURL(profiles, 'oper-missing'), '');
    });
});
