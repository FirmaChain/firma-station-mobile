import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import {
    createCipheriv as nodeCreateCipheriv,
    createDecipheriv as nodeCreateDecipheriv,
    pbkdf2Sync as nodePbkdf2Sync,
    pbkdf2 as nodePbkdf2,
    randomBytes as nodeRandomBytes
} from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorRoot = path.join(root, 'src', 'vendor');
const firmaPath = path.join(root, 'src', 'util', 'firma.tsx');
const bioAuthPath = path.join(root, 'src', 'util', 'bioAuth.tsx');

const output = globalThis.console;
const previousLog = output.log;
output.log = () => {};
after(() => {
    output.log = previousLog;
});

const keychainState = {
    entries: new Map(),
    calls: [],
    failures: []
};

function takeKeychainFailure(op, key) {
    const index = keychainState.failures.findIndex((item) => item.op === op && item.key === key);
    if (index < 0) return null;
    const failure = keychainState.failures[index];
    if (failure.skip > 0) {
        failure.skip -= 1;
        return null;
    }
    keychainState.failures.splice(index, 1);
    return failure;
}

const keychain = {
    calls: keychainState.calls,
    entries: keychainState.entries,
    reset() {
        keychainState.entries.clear();
        keychainState.calls.length = 0;
        keychainState.failures.length = 0;
    },
    fail(op, key, mode = 'throw', skip = 0, replacement = undefined) {
        keychainState.failures.push({ op, key, mode, skip, replacement });
    },
    async setInternetCredentials(server, username, password) {
        await Promise.resolve();
        keychainState.calls.push({ op: 'set', key: server });
        const failure = takeKeychainFailure('set', server);
        if (failure?.mode === 'throw') throw new Error(`set failed: ${server}`);
        const storedPassword = failure?.mode === 'corrupt' ? `corrupt:${password}` : password;
        keychainState.entries.set(server, { username, password: storedPassword, server, service: server });
        return true;
    },
    async getInternetCredentials(server) {
        await Promise.resolve();
        keychainState.calls.push({ op: 'get', key: server });
        const failure = takeKeychainFailure('get', server);
        if (failure?.mode === 'throw') throw new Error(`get failed: ${server}`);
        if (failure?.mode === 'miss') return false;
        if (failure?.mode === 'replace') {
            const current = keychainState.entries.get(server);
            if (!current) return false;
            return { ...current, password: failure.replacement };
        }
        return keychainState.entries.get(server) || false;
    },
    async resetInternetCredentials({ server }) {
        await Promise.resolve();
        keychainState.calls.push({ op: 'remove', key: server });
        const failure = takeKeychainFailure('remove', server);
        if (failure?.mode === 'throw') throw new Error(`remove failed: ${server}`);
        return keychainState.entries.delete(server);
    },
    async hasInternetCredentials({ server }) {
        await Promise.resolve();
        return keychainState.entries.has(server);
    }
};

const cryptoState = { failRandomBytes: 0, failKdf: false };
const quickCrypto = {
    randomBytes(size) {
        if (cryptoState.failRandomBytes > 0) {
            cryptoState.failRandomBytes -= 1;
            throw new Error('random bytes unavailable');
        }
        return Buffer.from(nodeRandomBytes(size));
    },
    pbkdf2(password, salt, iterations, keylen, digest, callback) {
        if (cryptoState.failKdf) {
            queueMicrotask(() => callback(new Error('KDF unavailable')));
            return;
        }
        nodePbkdf2(password, salt, iterations, keylen, digest, callback);
    },
    pbkdf2Sync(password, salt, iterations, keylen, digest) {
        return Buffer.from(nodePbkdf2Sync(password, salt, iterations, keylen, digest));
    },
    createCipheriv(algorithm, key, iv) {
        return nodeCreateCipheriv(algorithm, key, iv);
    },
    createDecipheriv(algorithm, key, iv) {
        return nodeCreateDecipheriv(algorithm, key, iv);
    }
};

const reduxState = { calls: [] };
const reduxActions = {
    CommonActions: {
        beginLoadingProgress() {
            const requestId = `loading-${reduxState.calls.length + 1}`;
            reduxState.calls.push({ type: 'begin', requestId });
            return requestId;
        },
        endLoadingProgress(requestId) {
            reduxState.calls.push({ type: 'end', requestId });
        }
    },
    StorageActions: {
        handleLastSelectedWalletIndex(index) {
            reduxState.calls.push({ type: 'walletIndex', index });
        },
        handleRecoverType(value) {
            reduxState.calls.push({ type: 'recoverType', value });
        }
    },
    WalletActions: {
        handleWalletName(name) {
            reduxState.calls.push({ type: 'walletName', name });
        },
        handleWalletAddress(address) {
            reduxState.calls.push({ type: 'walletAddress', address });
        }
    }
};

const bioState = { error: null };
const bioAuth = {
    async checkBioMetrics() {
        if (bioState.error) {
            const error = bioState.error;
            bioState.error = null;
            throw error;
        }
        return true;
    }
};

const firma = {
    async getAddressFromRecoverValue(value) {
        return `firma1derived${String(value).length}`;
    },
    async mnemonicCheck() {
        return false;
    }
};

const notifee = {
    AndroidImportance: { HIGH: 4 },
    async createChannel() {},
    async displayNotification() {}
};

const specStubs = {
    'react-native': { Alert: { alert() {} } },
    'react-native-device-info': { getUniqueIdSync: () => 'device-test-id' },
    'react-native-keychain': keychain,
    'react-native-quick-crypto': quickCrypto,
    '@craftzdog/react-native-buffer': { Buffer },
    '@firmachain/firma-js': {
        FirmaUtil: {
            FctDecimal: 6,
            getFCTStringFromUFCT(amount) {
                return (Math.floor(amount) / 1_000_000).toString();
            }
        }
    },
    '@notifee/react-native': notifee,
    '@react-native-firebase/app': {
        getApp() {
            return {};
        },
        getApps() {
            return [];
        }
    },
    '@react-native-firebase/messaging': {
        getMessaging() {
            return {};
        },
        onMessage() {},
        onTokenRefresh() {},
        registerDeviceForRemoteMessages() {},
        setBackgroundMessageHandler() {},
        subscribeToTopic() {},
        unsubscribeFromTopic() {}
    },
    'react-native-permissions': {
        RESULTS: { GRANTED: 'granted', LIMITED: 'limited', DENIED: 'denied' },
        async checkNotifications() {
            return { status: 'denied' };
        },
        async requestNotifications() {
            return { status: 'denied' };
        }
    },
    '@/redux/actions': reduxActions,
    '@/redux/store': {
        getState() {
            return { storage: { notificationEnabled: false } };
        }
    }
};

const moduleCache = new Map();

function resolveFile(specifier, fromDir) {
    const base = specifier.startsWith('@/')
        ? path.join(root, 'src', specifier.slice(2))
        : path.resolve(fromDir, specifier);
    const candidates = [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        `${base}.js`,
        `${base}.json`,
        path.join(base, 'index.ts'),
        path.join(base, 'index.tsx'),
        path.join(base, 'index.js'),
        path.join(base, 'index.json')
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    throw new Error(`Cannot resolve ${specifier} from ${fromDir}`);
}

function compileTypeScript(file) {
    let source = fs.readFileSync(file, 'utf8');
    if (file.endsWith(`${path.sep}services${path.sep}notifications${path.sep}index.ts`)) {
        source += '\nexport { normalizeString, resolveTitle, resolveBody };\n';
    }
    return ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.React,
            esModuleInterop: true
        },
        fileName: file
    }).outputText;
}

function loadFile(file) {
    const cached = moduleCache.get(file);
    if (cached) return cached.exports;
    if (file === firmaPath) return firma;
    if (file === bioAuthPath) return bioAuth;
    if (file.startsWith(vendorRoot) || file.endsWith('.js')) {
        return require(file);
    }
    const module = { exports: {} };
    moduleCache.set(file, module);
    if (file.endsWith('.json')) {
        module.exports = JSON.parse(fs.readFileSync(file, 'utf8'));
        return module.exports;
    }
    const compiled = compileTypeScript(file);
    const dirname = path.dirname(file);
    const localRequire = (specifier) => loadSpecifier(specifier, dirname);
    const wrapper = new Function('exports', 'require', 'module', '__filename', '__dirname', compiled);
    wrapper(module.exports, localRequire, module, file, dirname);
    return module.exports;
}

function loadSpecifier(specifier, fromDir) {
    if (Object.prototype.hasOwnProperty.call(specStubs, specifier)) return specStubs[specifier];
    if (!specifier.startsWith('.') && !specifier.startsWith('@/')) {
        return require(require.resolve(specifier, { paths: [fromDir, root] }));
    }
    return loadFile(resolveFile(specifier, fromDir));
}

function loadApp(specifier) {
    return loadSpecifier(specifier, path.join(root, 'src'));
}

const notifications = loadApp('@/services/notifications');
const common = loadApp('@/util/common');
const keystore = loadApp('@/util/keystore');
const { WALLET_LIST } = loadApp('@/../config');
const { normalizeString, resolveTitle, resolveBody } = notifications;
const {
    convertAmount,
    convertAmountByDecimal,
    convertAmountByDecimalToTx,
    convertDelegateAmount,
    makeDecimalPoint
} = common;
const { decryptLegacy, decryptV2, encryptLegacy, encryptV2, isV2EncryptedEnvelope, keyEncrypt } = keystore;
const { getRecoverValueWithMeta, migrateRecoverValueToV2, setWalletWithBioAuth } = loadApp('@/util/wallet');

const UNSAFE_INTEGER = '9007199254740993';
const LEGACY_PASSWORD = 'correct horse battery';
const LEGACY_PLAINTEXT = 'legacy-mnemonic-vector-v1';
const LEGACY_CIPHERTEXT =
    '00112233445566778899aabbccddeeffffeeddccbbaa998877665544332211000leYOVjAEy1wBJZGzTbtWcB0OjfX7A1jSMc6H/S2N6M=';

function migrationKey(name) {
    return `${name}__migrate_v2`;
}

function backupKey(name) {
    return `${name}__legacy_backup_v1`;
}

function stored(key) {
    return keychain.entries.get(key)?.password;
}



function sealAtIterations(plaintext, password, iterations) {
    const salt = nodeRandomBytes(16);
    const iv = nodeRandomBytes(12);
    const key = nodePbkdf2Sync(password, salt, iterations, 32, 'sha256');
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

async function seedLegacyWallet(name, password, secret) {
    const wrappingKey = keyEncrypt(name, password);
    const payload = encryptLegacy(secret, wrappingKey);
    assert.notEqual(payload, '');
    await keychain.setInternetCredentials(name, name, payload);
    keychain.calls.length = 0;
    return payload;
}

beforeEach(() => {
    keychain.reset();
    reduxState.calls.length = 0;
    bioState.error = null;
    cryptoState.failRandomBytes = 0;
});

describe('Keychain v11 credential lookup', () => {
    it('checks credential presence using server options', async () => {
        const { hasChain, setChain, removeChain } = loadApp('@/util/secureKeyChain');
        const server = 'keychain-v11-test';
        assert.equal(await hasChain(server), false);
        await setChain(server, 'test-value');
        assert.equal(await hasChain(server), true);
        await removeChain(server);
        assert.equal(await hasChain(server), false);
    });
});

describe('notification string normalization', () => {
    it('preserves strings and empty strings', () => {
        assert.equal(normalizeString('Proposal opened', 'Notification'), 'Proposal opened');
        assert.equal(normalizeString('', 'Notification'), '');
        assert.equal(resolveTitle({ notification: { title: 'Proposal opened' } }), 'Proposal opened');
        assert.equal(resolveBody({ notification: { body: 'Vote now' } }), 'Vote now');
        assert.equal(resolveTitle({ notification: { title: '' }, data: { title: 'fallback title' } }), '');
        assert.equal(resolveBody({ notification: { body: '' }, data: { body: 'fallback body', message: 'fallback message' } }), '');
        assert.equal(resolveTitle({ data: { title: '' } }), '');
        assert.equal(resolveBody({ data: { body: '', message: 'fallback message' } }), '');
    });

    it('serializes objects, arrays, and numbers', () => {
        assert.equal(resolveTitle({ notification: { title: { alert: 'hello' } } }), '{"alert":"hello"}');
        assert.equal(resolveBody({ data: { body: { kind: 'proposal', id: 7 } } }), '{"kind":"proposal","id":7}');
        assert.equal(resolveTitle({ notification: { title: ['proposal', 7] } }), '["proposal",7]');
        assert.equal(resolveBody({ notification: { body: 12 } }), '12');
        assert.equal(resolveBody({ notification: { body: 0 } }), '0');
        assert.equal(normalizeString(true, 'fallback'), 'true');
    });

    it('uses the fallback when serialization throws or returns undefined', () => {
        const circular = {};
        circular.self = circular;
        assert.equal(resolveTitle({ notification: { title: circular } }), 'Notification');
        assert.equal(resolveBody({ notification: { body: 1n } }), '');
        assert.equal(resolveTitle({ notification: { title: { amount: 1n } } }), 'Notification');
        assert.equal(resolveTitle({ notification: { title: () => 'fn' } }), 'Notification');
        const opaque = { toJSON() { return undefined; } };
        assert.equal(resolveTitle({ notification: { title: opaque } }), 'Notification');
        assert.equal(resolveBody({ notification: { body: opaque } }), '');
        assert.equal(normalizeString(undefined, 'Notification'), 'Notification');
        assert.equal(normalizeString(null, ''), '');
    });

    it('prefers notification fields, then data body, then data message', () => {
        assert.equal(resolveTitle({}), 'Notification');
        assert.equal(resolveBody({}), '');
        assert.equal(resolveTitle({ notification: null, data: { title: 'from-data' } }), 'from-data');
        assert.equal(resolveTitle({ notification: { title: null }, data: { title: 'from-data' } }), 'from-data');
        assert.equal(resolveTitle({ notification: { title: 'from-notification' }, data: { title: 'from-data' } }), 'from-notification');
        assert.equal(resolveBody({ data: { message: 'from-message' } }), 'from-message');
        assert.equal(resolveBody({ data: { body: 'from-body', message: 'from-message' } }), 'from-body');
        assert.equal(resolveBody({ notification: { body: null }, data: { body: null, message: 'from-message' } }), 'from-message');
        assert.equal(resolveBody({ notification: { body: 'from-notification' }, data: { body: 'from-body', message: 'from-message' } }), 'from-notification');
    });
});

describe('amount boundary values', () => {
    it('converts zero, one base unit, and decimal widths 0, 6, and 18', () => {
        assert.equal(convertAmountByDecimal('0', 0), '0');
        assert.equal(convertAmountByDecimal('0', 6), '0.000000');
        assert.equal(convertAmountByDecimal('0', 18), `0.${'0'.repeat(18)}`);
        assert.equal(convertAmountByDecimal('1', 0), '1');
        assert.equal(convertAmountByDecimal('1', 6), '0.000001');
        assert.equal(convertAmountByDecimal('1', 18), `0.${'0'.repeat(17)}1`);

        assert.equal(convertAmountByDecimalToTx('0', 0), '0');
        assert.equal(convertAmountByDecimalToTx('1', 0), '1');
        assert.equal(convertAmountByDecimalToTx('1', 6), '1000000');
        assert.equal(convertAmountByDecimalToTx('1', 18), `1${'0'.repeat(18)}`);
        assert.equal(convertAmountByDecimalToTx('0.000001', 6), '1');
        assert.equal(convertAmountByDecimalToTx('0.000000000000000001', 18), '1');
        assert.equal(convertAmountByDecimalToTx('1.0', 6), '1000000');

        assert.equal(convertAmount({ value: '0', decimal: 6, point: 6 }), '0.000000');
        assert.equal(convertAmount({ value: '1', decimal: 6, point: 6 }), '0.000001');
        assert.equal(convertAmount({ value: '1', decimal: 0, point: 0 }), '1');
        assert.equal(convertAmount({ value: '1', decimal: 18, point: 18 }), `0.${'0'.repeat(17)}1`);
    });

    it('preserves integer strings above Number.MAX_SAFE_INTEGER on the string path', () => {
        assert.equal(Number.MAX_SAFE_INTEGER, 9007199254740991);
        assert.equal(Number(UNSAFE_INTEGER), 9007199254740992);
        assert.equal(convertAmountByDecimal(UNSAFE_INTEGER, 0), UNSAFE_INTEGER);
        assert.equal(convertAmountByDecimal(UNSAFE_INTEGER, 6), '9007199254.740993');
        assert.equal(convertAmountByDecimal(UNSAFE_INTEGER, 18), `0.00${UNSAFE_INTEGER}`);
        assert.equal(convertAmountByDecimalToTx(UNSAFE_INTEGER, 0), UNSAFE_INTEGER);
        assert.equal(convertAmountByDecimalToTx(UNSAFE_INTEGER, 6), `${UNSAFE_INTEGER}000000`);
        assert.equal(convertAmountByDecimalToTx(UNSAFE_INTEGER, 18), `${UNSAFE_INTEGER}${'0'.repeat(18)}`);
        assert.throws(() => convertAmountByDecimalToTx(Number(UNSAFE_INTEGER), 0));
        assert.equal(convertAmount({ value: UNSAFE_INTEGER, isUfct: false, point: 0 }), '9,007,199,254,740,993');
    });

    it('strips leading zeros on the fractional transaction path and keeps significant base units', () => {
        assert.equal(convertAmountByDecimal('000001', 6), '0.000001');
        assert.equal(convertAmountByDecimal('0001000000', 6), '0001.000000');
        assert.equal(convertAmount({ value: '000001', decimal: 6, point: 6 }), '0.000001');
        assert.equal(convertAmountByDecimalToTx('0002.50', 6), '2500000');
        assert.equal(convertAmountByDecimalToTx('00.000001', 6), '1');
        assert.throws(() => convertAmountByDecimalToTx('.000001', 6));
        assert.equal(convertAmountByDecimalToTx('0002', 6), '2000000');
    });

    it('truncates display decimals and applies delegate formatting thresholds', () => {
        assert.equal(makeDecimalPoint('1.239', 2), '1.23');
        assert.equal(makeDecimalPoint('1.235', 2), '1.23');
        assert.equal(convertAmount({ value: '1000.239', isUfct: false, point: 2 }), '1,000.23');
        assert.equal(convertAmount({ value: '1234567000000', decimal: 6, point: 2 }), '1,234,567.00');

        assert.equal(convertDelegateAmount(0), '0.000000');
        assert.equal(convertDelegateAmount(9), '0.000009');
        assert.equal(convertDelegateAmount(10), '0.00001');
        assert.equal(convertDelegateAmount(99), '0.00009');
        assert.equal(convertDelegateAmount(100), '0.0001');
        assert.equal(convertDelegateAmount(999), '0.0009');
        assert.equal(convertDelegateAmount(1000), '0.001');
        assert.equal(convertDelegateAmount(9999), '0.009');
        assert.equal(convertDelegateAmount(10000), '0.01');
    });

    it('rejects malformed amounts and normalizes zero', () => {
        for (const value of ['', ' ', '-1.5', '+1', '1.', '.1', '1e-7', '1e6', 'abc', '1.0000001']) {
            assert.throws(() => convertAmountByDecimalToTx(value, 6), value);
        }
        for (const value of ['0', '0.0', '0.000000']) {
            assert.equal(convertAmountByDecimalToTx(value, 6), '0');
        }
        for (const decimals of [-1, 256, 1.5, NaN]) {
            assert.throws(() => convertAmountByDecimalToTx('1', decimals));
        }
    });
});

describe('keystore v2 AES-GCM envelopes', () => {
    const password = 'wallet-password';
    const secret = 'abandon ability able about above';

    it('round-trips plaintext and randomizes salt and iv at 100000 iterations', async () => {
        const source = fs.readFileSync(path.join(root, 'src', 'util', 'keystoreV2.ts'), 'utf8');
        assert.match(source, /const V2_ITERATIONS = 100_000;/);
        assert.match(source, /const V2_MIN_ITERATIONS = 1_000;/);
        assert.match(source, /const V2_MAX_ITERATIONS = 1_000_000;/);

        const first = await encryptV2(secret, password);
        const second = await encryptV2(secret, password);
        assert.notEqual(first, '');
        assert.notEqual(second, '');
        assert.notEqual(first, second);
        assert.equal(await decryptV2(first, password), secret);
        assert.equal(await decryptV2(second, password), secret);
        assert.equal(await decryptV2(await encryptV2('seed-\u00e9-\u2603', password), password), 'seed-\u00e9-\u2603');

        const payload = JSON.parse(first);
        assert.equal(payload.v, 2);
        assert.equal(payload.kdf, 'pbkdf2-sha256');
        assert.equal(payload.iter, 100_000);
        assert.equal(Buffer.from(payload.salt, 'base64').length, 16);
        assert.equal(Buffer.from(payload.iv, 'base64').length, 12);
        assert.equal(Buffer.from(payload.tag, 'base64').length, 16);
        assert.ok(Buffer.from(payload.ct, 'base64').length > 0);
        assert.equal(isV2EncryptedEnvelope(first), true);
        assert.notEqual(JSON.parse(first).salt, JSON.parse(second).salt);
        assert.notEqual(JSON.parse(first).iv, JSON.parse(second).iv);

        const empty = await encryptV2('', password);
        assert.equal(isV2EncryptedEnvelope(empty), true);
        assert.equal(await decryptV2(empty, password), '');
    });

    it('rejects a wrong password, tampering, and a malformed envelope', async () => {
        const encrypted = await encryptV2(secret, password);
        assert.equal(await decryptV2(encrypted, 'other-password'), '');

        const tamperedCiphertext = JSON.parse(encrypted);
        const ciphertext = Buffer.from(tamperedCiphertext.ct, 'base64');
        ciphertext[0] ^= 0xff;
        tamperedCiphertext.ct = ciphertext.toString('base64');
        assert.equal(await decryptV2(JSON.stringify(tamperedCiphertext), password), '');

        const tamperedTag = JSON.parse(encrypted);
        const tag = Buffer.from(tamperedTag.tag, 'base64');
        tag[0] ^= 0xff;
        tamperedTag.tag = tag.toString('base64');
        assert.equal(await decryptV2(JSON.stringify(tamperedTag), password), '');

        const valid = JSON.parse(encrypted);
        const cases = [
            'not-json',
            '',
            'null',
            '[]',
            '{}',
            JSON.stringify({ v: 1, kdf: valid.kdf, iter: valid.iter, salt: valid.salt, iv: valid.iv, tag: valid.tag, ct: valid.ct }),
            JSON.stringify({ ...valid, kdf: 'pbkdf2-sha1' }),
            JSON.stringify({ ...valid, iter: '100000' }),
            JSON.stringify({ ...valid, iter: 100_000.5 }),
            JSON.stringify({ ...valid, salt: Buffer.alloc(15).toString('base64') }),
            JSON.stringify({ ...valid, iv: Buffer.alloc(16).toString('base64') }),
            JSON.stringify({ ...valid, tag: Buffer.alloc(15).toString('base64') }),
            JSON.stringify({ ...valid, ct: '' }),
            JSON.stringify({ ...valid, ct: '****' }),
            JSON.stringify({ v: 2 })
        ];
        for (const envelope of cases) {
            assert.equal(await decryptV2(envelope, password), '', envelope);
        }
        assert.equal(isV2EncryptedEnvelope('{"v":2}'), true);
        assert.equal(isV2EncryptedEnvelope('{"v":1}'), false);
        assert.equal(isV2EncryptedEnvelope('not-json'), false);
    });

    it('accepts iteration bounds of 1000 and 1000000 and rejects values outside that range', async () => {
        for (const iterations of [1_000, 1_000_000]) {
            const envelope = sealAtIterations(secret, password, iterations);
            assert.equal(JSON.parse(envelope).iter, iterations);
            assert.equal(await decryptV2(envelope, password), secret);
        }
        const template = JSON.parse(await encryptV2(secret, password));
        for (const iterations of [999, 1_000_001, 0, -1]) {
            assert.equal(await decryptV2(JSON.stringify({ ...template, iter: iterations }), password), '', String(iterations));
        }
    });
});

describe('legacy v1 decryption', () => {
    it('decrypts a fixed known-answer ciphertext with vendored CryptoJS', () => {
        assert.equal(decryptLegacy(LEGACY_CIPHERTEXT, LEGACY_PASSWORD), LEGACY_PLAINTEXT);
        assert.equal(decryptLegacy(LEGACY_CIPHERTEXT, 'wrong-password'), '');
        assert.equal(decryptLegacy('short', LEGACY_PASSWORD), '');
        assert.equal(decryptLegacy(`${LEGACY_CIPHERTEXT.slice(0, -1)}A`, LEGACY_PASSWORD), '');

        const roundTrip = encryptLegacy(LEGACY_PLAINTEXT, LEGACY_PASSWORD);
        assert.notEqual(roundTrip, '');
        assert.equal(decryptLegacy(roundTrip, LEGACY_PASSWORD), LEGACY_PLAINTEXT);
        assert.notEqual(roundTrip, LEGACY_CIPHERTEXT);
    });
});

describe('v1 to v2 migration and recovery precedence', () => {
    const name = 'daily';
    const password = 'wallet-password';
    const secret = 'seed phrase one two three';

    it('backs up, stages, verifies, writes the primary, and retains the backup', async () => {
        const legacyPayload = await seedLegacyWallet(name, password, secret);
        await migrateRecoverValueToV2(name, password, secret);

        assert.deepEqual(
            keychain.calls.map((call) => `${call.op}:${call.key}`),
            [
                `get:${name}`,
                `get:${backupKey(name)}`,
                `set:${backupKey(name)}`,
                `get:${backupKey(name)}`,
                `set:${migrationKey(name)}`,
                `get:${migrationKey(name)}`,
                `set:${name}`,
                `get:${name}`,
                `remove:${migrationKey(name)}`
            ]
        );
        assert.equal(stored(backupKey(name)), legacyPayload);
        assert.equal(keychain.entries.has(migrationKey(name)), false);
        assert.equal(isV2EncryptedEnvelope(stored(name)), true);
        assert.equal(await decryptV2(stored(name), keyEncrypt(name, password)), secret);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: false });
    });

    it('retries without rewriting a backup that already matches the secret', async () => {
        await seedLegacyWallet(name, password, secret);
        await migrateRecoverValueToV2(name, password, secret);
        const backup = stored(backupKey(name));
        const primary = stored(name);
        keychain.calls.length = 0;

        await migrateRecoverValueToV2(name, password, secret);

        assert.equal(stored(backupKey(name)), backup);
        assert.notEqual(stored(name), primary);
        assert.equal(await decryptV2(stored(name), keyEncrypt(name, password)), secret);
        assert.equal(keychain.calls.some((call) => call.op === 'set' && call.key === backupKey(name)), false);
        assert.equal(keychain.entries.has(migrationKey(name)), false);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: false });
    });

    it('reads primary, then staged, then backup', async () => {
        const wrappingKey = keyEncrypt(name, password);
        const primaryLegacy = encryptLegacy('primary-secret', wrappingKey);
        const staged = await encryptV2('staged-secret', wrappingKey);
        const backup = encryptLegacy('backup-secret', wrappingKey);
        await keychain.setInternetCredentials(name, name, primaryLegacy);
        await keychain.setInternetCredentials(migrationKey(name), migrationKey(name), staged);
        await keychain.setInternetCredentials(backupKey(name), backupKey(name), backup);

        assert.deepEqual(await getRecoverValueWithMeta(name, password), {
            recoverValue: 'primary-secret',
            needsMigration: true
        });

        await keychain.setInternetCredentials(name, name, 'not-a-wallet');
        assert.deepEqual(await getRecoverValueWithMeta(name, password), {
            recoverValue: 'staged-secret',
            needsMigration: true
        });

        await keychain.setInternetCredentials(migrationKey(name), migrationKey(name), 'not-a-stage');
        assert.deepEqual(await getRecoverValueWithMeta(name, password), {
            recoverValue: 'backup-secret',
            needsMigration: true
        });

        const primaryV2 = await encryptV2('primary-v2-secret', wrappingKey);
        await keychain.setInternetCredentials(name, name, primaryV2);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), {
            recoverValue: 'primary-v2-secret',
            needsMigration: false
        });
        assert.deepEqual(await getRecoverValueWithMeta(name, 'wrong-password'), {
            recoverValue: null,
            needsMigration: false
        });
    });
});

describe('migration and bio-auth failure rollback', () => {
    const name = 'daily';
    const password = 'wallet-password';
    const secret = 'seed phrase one two three';

    async function recoverableLegacy() {
        const legacyPayload = await seedLegacyWallet(name, password, secret);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: true });
        return legacyPayload;
    }

    it('keeps the original wallet when asynchronous key derivation fails', async () => {
        const legacyPayload = await recoverableLegacy();
        cryptoState.failKdf = true;
        try {
            await assert.rejects(migrateRecoverValueToV2(name, password, secret), /Failed to encrypt/);
            assert.equal(stored(name), legacyPayload);
            assert.equal(keychain.entries.has(migrationKey(name)), false);
        } finally {
            cryptoState.failKdf = false;
        }
    });

    it('leaves the original secret in place when encryption fails', async () => {
        const legacyPayload = await recoverableLegacy();
        cryptoState.failRandomBytes = 1;
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /Failed to encrypt wallet data with v2/);
        assert.equal(stored(name), legacyPayload);
        assert.equal(keychain.entries.has(backupKey(name)), false);
        assert.equal(keychain.entries.has(migrationKey(name)), false);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: true });
    });

    it('keeps the primary recoverable when backup, staging, or primary write fails', async () => {
        let legacyPayload = await recoverableLegacy();
        keychain.fail('set', backupKey(name));
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /set failed/);
        assert.equal(stored(name), legacyPayload);
        assert.equal(keychain.entries.has(backupKey(name)), false);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: true });

        keychain.reset();
        legacyPayload = await recoverableLegacy();
        keychain.fail('get', backupKey(name), 'miss', 1);
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /Failed to back up legacy wallet data/);
        assert.equal(stored(name), legacyPayload);
        assert.equal(stored(backupKey(name)), legacyPayload);
        assert.equal(keychain.entries.has(migrationKey(name)), false);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: true });

        keychain.reset();
        legacyPayload = await recoverableLegacy();
        keychain.fail('set', migrationKey(name));
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /set failed/);
        assert.equal(stored(name), legacyPayload);
        assert.equal(decryptLegacy(stored(backupKey(name)), keyEncrypt(name, password)), secret);
        assert.equal(keychain.entries.has(migrationKey(name)), false);

        keychain.reset();
        legacyPayload = await recoverableLegacy();
        keychain.fail('get', migrationKey(name), 'miss');
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /Failed to stage wallet data migration/);
        assert.equal(stored(name), legacyPayload);
        assert.equal(decryptLegacy(stored(backupKey(name)), keyEncrypt(name, password)), secret);

        keychain.reset();
        legacyPayload = await recoverableLegacy();
        keychain.fail('set', name);
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /set failed/);
        assert.equal(stored(name), legacyPayload);
        assert.equal(await decryptV2(stored(migrationKey(name)), keyEncrypt(name, password)), secret);
        assert.equal(decryptLegacy(stored(backupKey(name)), keyEncrypt(name, password)), secret);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: true });
    });

    it('recovers from staged or backup data when the primary write is not restored', async () => {
        const legacyPayload = await recoverableLegacy();
        keychain.fail('set', name, 'corrupt');
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /Wallet migration write failed/);
        assert.equal(stored(name).startsWith('corrupt:'), true);
        assert.equal(await decryptV2(stored(migrationKey(name)), keyEncrypt(name, password)), secret);
        assert.equal(stored(backupKey(name)), legacyPayload);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: true });

        keychain.reset();
        await recoverableLegacy();
        keychain.fail('get', name, 'replace', 1, await encryptV2('other-secret', keyEncrypt(name, password)));
        await assert.rejects(migrateRecoverValueToV2(name, password, secret), /Wallet migration verification failed after write/);
        assert.equal(isV2EncryptedEnvelope(stored(name)), true);
        assert.equal(await decryptV2(stored(name), keyEncrypt(name, password)), secret);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: false });
    });

    it('keeps the migrated secret when staging cleanup fails', async () => {
        const legacyPayload = await recoverableLegacy();
        keychain.fail('remove', migrationKey(name));
        await migrateRecoverValueToV2(name, password, secret);
        assert.equal(await decryptV2(stored(name), keyEncrypt(name, password)), secret);
        assert.equal(await decryptV2(stored(migrationKey(name)), keyEncrypt(name, password)), secret);
        assert.equal(stored(backupKey(name)), legacyPayload);
        assert.deepEqual(await getRecoverValueWithMeta(name, password), { recoverValue: secret, needsMigration: false });
    });

    it('cleans the new wallet secret, restores the wallet list, and ends loading when bio-auth setup fails', async () => {
        await keychain.setInternetCredentials(WALLET_LIST, WALLET_LIST, 'old-a/old-b');
        bioState.error = new Error('sensor cancelled');
        await assert.rejects(setWalletWithBioAuth('new-wallet', password, secret), /sensor cancelled/);

        assert.equal(keychain.entries.has('new-wallet'), false);
        assert.equal(keychain.entries.has(migrationKey('new-wallet')), false);
        assert.equal(keychain.entries.has(backupKey('new-wallet')), false);
        assert.equal(stored(WALLET_LIST), 'old-a/old-b');
        const begins = reduxState.calls.filter((call) => call.type === 'begin');
        const ends = reduxState.calls.filter((call) => call.type === 'end');
        assert.equal(begins.length, 1);
        assert.equal(ends.length, 1);
        assert.equal(ends[0].requestId, begins[0].requestId);
    });

    it('ends loading and restores an empty wallet list when encryption fails before a secret exists', async () => {
        cryptoState.failRandomBytes = 1;
        await assert.rejects(setWalletWithBioAuth('new-wallet', password, secret), /Failed to encrypt wallet data/);
        assert.equal(keychain.entries.has('new-wallet'), false);
        assert.equal(keychain.entries.has(WALLET_LIST), false);
        assert.equal(reduxState.calls.some((call) => call.type === 'walletIndex' && call.index === -1), true);
        assert.equal(reduxState.calls.at(-1).type, 'end');
        assert.equal(reduxState.calls.at(0).type, 'begin');
        assert.equal(reduxState.calls.at(-1).requestId, reduxState.calls.at(0).requestId);
    });
});
