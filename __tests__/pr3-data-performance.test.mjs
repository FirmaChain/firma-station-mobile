import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { afterEach, describe, it, mock } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const originalFetch = globalThis.fetch;
const originalDateNow = Date.now;

const appState = {
    wallet: { address: 'firma1user' },
    storage: {
        network: 'MainNet',
        cw721Contracts: {},
        cw20Contracts: {}
    }
};

const cwState = {
    queryKey: 'query-1',
    cw721Data: [],
    cw20Data: [],
    updates721: [],
    updates20: []
};

const firmaCalls = [];
const firmaApi = {
    failContractInfo: false,
    async getCWContractInfo(address) {
        firmaCalls.push(['contract', address]);
        if (firmaApi.failContractInfo) throw new Error('contract info failed');
        return { contract_info: { label: 'Label' } };
    },
    async getCW721ContractInfo(address) {
        firmaCalls.push(['cw721', address]);
        return { name: 'Ada', symbol: 'ADA' };
    },
    async getCW721TotalNFTs(address) {
        firmaCalls.push(['total', address]);
        return { totalSupply: 9 };
    },
    async getCW20TokenInfo(address) {
        firmaCalls.push(['cw20', address]);
        return { name: 'Credit', symbol: 'CRD', decimals: 6, total_supply: '1000' };
    },
    async getCW20ExtraInfo(address) {
        firmaCalls.push(['extra', address]);
        return { marketing: { logo: { url: 'https://cdn.example/logo.png' } } };
    },
    async getCW20Balance(contractAddress, walletAddress) {
        firmaCalls.push(['balance', contractAddress, walletAddress]);
        return '5';
    }
};

const stubs = {
    react: {
        useCallback(fn) {
            return fn;
        },
        useEffect() {},
        useRef(value) {
            return { current: value };
        }
    },
    '@/constants/images': { ICON_CW_NFT_THUMBNAIL: 'thumb.png' },
    '@/context/cwContext': {
        useCWContext() {
            return {
                queryKey: cwState.queryKey,
                cw721Data: cwState.cw721Data,
                cw20Data: cwState.cw20Data,
                handleUpdateCW721WholeData(data, key) {
                    cwState.updates721.push({ data, key });
                },
                handleUpdateCW20WholeData(data, key) {
                    cwState.updates20.push({ data, key });
                }
            };
        }
    },
    '@/redux/hooks': {
        useAppSelector(selector) {
            return selector(appState);
        }
    },
    '@/util/firma': firmaApi
};

const moduleCache = new Map();

function resolveFile(specifier, fromDir) {
    const base = specifier.startsWith('@/') ? path.join(root, 'src', specifier.slice(2)) : path.resolve(fromDir, specifier);
    const candidates = [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        `${base}.js`,
        path.join(base, 'index.ts'),
        path.join(base, 'index.tsx'),
        path.join(base, 'index.js')
    ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    }
    throw new Error(`Cannot resolve ${specifier} from ${fromDir}`);
}

function compileTypeScript(file) {
    let source = fs.readFileSync(file, 'utf8');
    if (file.endsWith(`${path.sep}hooks${path.sep}assets${path.sep}hooks.tsx`)) {
        source += '\nexport const __assetCacheForTest = { cached, cache, inflight, TTL, MAX_ENTRIES };\n';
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
    const module = { exports: {} };
    moduleCache.set(file, module);
    const compiled = compileTypeScript(file);
    const dirname = path.dirname(file);
    const wrapper = new Function('exports', 'require', 'module', '__filename', '__dirname', 'Buffer', compiled);
    wrapper(module.exports, (specifier) => loadSpecifier(specifier, dirname), module, file, dirname, Buffer);
    return module.exports;
}

function loadSpecifier(specifier, fromDir) {
    if (Object.prototype.hasOwnProperty.call(stubs, specifier)) return stubs[specifier];
    if (!specifier.startsWith('.') && !specifier.startsWith('@/')) {
        return require(require.resolve(specifier, { paths: [fromDir, root] }));
    }
    return loadFile(resolveFile(specifier, fromDir));
}

function loadApp(specifier) {
    return loadSpecifier(specifier, path.join(root, 'src'));
}

const { createReadQueue, readQueue } = loadApp('@/util/readQueue');
const { fetchSafeNftMetadata } = loadApp('@/util/safeMetadata');
const { retryRead, singleFlight } = loadApp('@/util/readRetry');
const { useCW20, useCW721, __assetCacheForTest } = loadApp('@/hooks/assets/hooks');
const { cached, cache, inflight, TTL, MAX_ENTRIES } = __assetCacheForTest;

function flush() {
    return Promise.resolve()
        .then(() => Promise.resolve())
        .then(() => Promise.resolve())
        .then(() => Promise.resolve())
        .then(() => Promise.resolve())
        .then(() => Promise.resolve())
        .then(() => Promise.resolve())
        .then(() => Promise.resolve());
}

function deferred() {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });
    return { promise, resolve };
}

function responseFromBytes(bytes, status = 200) {
    const body = Buffer.from(bytes);
    return {
        ok: status >= 200 && status < 300,
        status,
        arrayBuffer() {
            const copy = new Uint8Array(body.byteLength);
            copy.set(body);
            return Promise.resolve(copy.buffer);
        }
    };
}

function responseFromBody(body, status = 200) {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return responseFromBytes(Buffer.from(text), status);
}

function installFetch(impl) {
    const calls = [];
    globalThis.fetch = (url, init) => {
        const request = { url: String(url), init };
        calls.push(request);
        return impl(request);
    };
    return calls;
}

async function withMockTimers(run) {
    mock.timers.enable({ apis: ['setTimeout'] });
    const delays = [];
    const mockedSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = (callback, delay, ...args) => {
        delays.push(delay);
        return mockedSetTimeout(callback, delay, ...args);
    };
    try {
        await run(delays);
    } finally {
        globalThis.setTimeout = mockedSetTimeout;
        mock.timers.reset();
    }
}

function resetAssetState() {
    cache.clear();
    inflight.clear();
    firmaCalls.length = 0;
    firmaApi.failContractInfo = false;
    cwState.queryKey = 'query-1';
    cwState.cw721Data = [];
    cwState.cw20Data = [];
    cwState.updates721 = [];
    cwState.updates20 = [];
    appState.wallet.address = 'firma1user';
    appState.storage.network = 'MainNet';
    appState.storage.cw721Contracts = {};
    appState.storage.cw20Contracts = {};
    Date.now = originalDateNow;
}

afterEach(() => {
    globalThis.fetch = originalFetch;
    resetAssetState();
});

describe('readQueue', () => {
    it('rejects a concurrency that is not a positive integer', () => {
        assert.throws(() => createReadQueue(0), /Concurrency must be a positive integer/);
        assert.throws(() => createReadQueue(-1), /Concurrency must be a positive integer/);
        assert.throws(() => createReadQueue(1.5), /Concurrency must be a positive integer/);
        assert.throws(() => createReadQueue(Number.NaN), /Concurrency must be a positive integer/);
    });

    it('keeps the production queue at six in-flight reads and starts work in order', async () => {
        let active = 0;
        let maxActive = 0;
        const started = [];
        const releases = [];
        const tasks = Array.from({ length: 8 }, (_, index) =>
            readQueue(async () => {
                active += 1;
                maxActive = Math.max(maxActive, active);
                started.push(index);
                try {
                    await new Promise((resolve) => releases.push(resolve));
                } finally {
                    active -= 1;
                }
                return index;
            })
        );

        try {
            await flush();
            assert.equal(maxActive, 6);
            assert.deepEqual(started, [0, 1, 2, 3, 4, 5]);
            releases.shift()();
            await flush();
            assert.deepEqual(started, [0, 1, 2, 3, 4, 5, 6]);
            assert.equal(maxActive, 6);
            releases.shift()();
            await flush();
            assert.deepEqual(started, [0, 1, 2, 3, 4, 5, 6, 7]);
            while (releases.length > 0) releases.shift()();
            assert.deepEqual(await Promise.all(tasks), [0, 1, 2, 3, 4, 5, 6, 7]);
            assert.equal(maxActive, 6);
        } finally {
            for (let guard = 0; guard < 8; guard += 1) {
                if (releases.length === 0) break;
                while (releases.length > 0) releases.shift()();
                await flush();
            }
        }
    });

    it('honors a smaller concurrency limit and still finishes each task with its own result', async () => {
        const queue = createReadQueue(2);
        let active = 0;
        let maxActive = 0;
        const releases = [];
        const tasks = [0, 1, 2].map((index) =>
            queue(async () => {
                active += 1;
                maxActive = Math.max(maxActive, active);
                await new Promise((resolve) =>
                    releases.push(() => {
                        active -= 1;
                        resolve();
                    })
                );
                return `result-${index}`;
            })
        );
        await flush();
        assert.equal(maxActive, 2);
        assert.equal(active, 2);
        releases.shift()();
        await flush();
        assert.equal(maxActive, 2);
        releases.shift()();
        releases.shift()();
        assert.deepEqual(await Promise.all(tasks), ['result-0', 'result-1', 'result-2']);
    });

    it('starts the next queued read after an earlier read rejects', async () => {
        const queue = createReadQueue(1);
        const started = [];
        const first = queue(async () => {
            started.push('first');
            throw new Error('read failed');
        });
        const second = queue(async () => {
            started.push('second');
            return 'ok';
        });
        await assert.rejects(first, /read failed/);
        assert.equal(await second, 'ok');
        assert.deepEqual(started, ['first', 'second']);
    });
});

describe('asset metadata TTL cache', () => {
    it('pins a ten minute TTL and a 200 entry bound', () => {
        assert.equal(TTL, 10 * 60 * 1000);
        assert.equal(MAX_ENTRIES, 200);
    });

    it('returns a cache hit and expires it on the original deadline', async () => {
        let now = 1_000_000;
        Date.now = () => now;
        let loads = 0;
        assert.equal(
            await cached('nft', async () => {
                loads += 1;
                return 'first';
            }),
            'first'
        );
        now = 1_000_000 + TTL - 1;
        assert.equal(
            await cached('nft', async () => {
                loads += 1;
                return 'second';
            }),
            'first'
        );
        assert.equal(loads, 1);
        now = 1_000_000 + TTL;
        assert.equal(
            await cached('nft', async () => {
                loads += 1;
                return 'second';
            }),
            'second'
        );
        assert.equal(loads, 2);
        assert.equal(cache.get('nft').value, 'second');
    });

    it('isolates CW721 and CW20 metadata by network and contract standard', async () => {
        appState.storage.cw721Contracts = {
            firma1user: [{ address: 'firma1AbC', network: 'MainNet' }]
        };
        const mainnet = useCW721();
        await mainnet.handleCW721ContractsInfo();
        await mainnet.handleCW721ContractsInfo();
        assert.equal(firmaCalls.filter(([kind]) => kind === 'contract').length, 1);
        assert.equal(cache.has('721:mainnet:firma1abc'), true);
        assert.equal(cache.has('721:testnet:firma1abc'), false);
        assert.deepEqual(cwState.updates721.at(-1).data[0], {
            name: 'Ada',
            symbol: 'ADA',
            label: 'Label',
            address: 'firma1AbC',
            network: 'MainNet',
            totalSupply: 9,
            images: null
        });

        appState.storage.network = 'TestNet';
        appState.storage.cw721Contracts = {
            firma1user: [{ address: 'firma1AbC', network: 'TestNet' }]
        };
        await useCW721().handleCW721ContractsInfo();
        assert.equal(firmaCalls.filter(([kind]) => kind === 'contract').length, 2);
        assert.equal(cache.has('721:testnet:firma1abc'), true);

        appState.storage.network = 'testnet';
        await useCW721().handleCW721ContractsInfo();
        assert.equal(firmaCalls.filter(([kind]) => kind === 'contract').length, 2);

        appState.storage.network = 'MainNet';
        appState.storage.cw20Contracts = {
            firma1user: [{ address: 'firma1AbC', network: 'MainNet' }]
        };
        await useCW20().handleCW20ContractsInfo();
        assert.equal(firmaCalls.filter(([kind]) => kind === 'contract').length, 3);
        assert.equal(cache.has('20:mainnet:firma1abc'), true);
        assert.equal(cache.get('20:mainnet:firma1abc').value.name, 'Credit');
        assert.equal(cache.get('721:mainnet:firma1abc').value.name, 'Ada');
    });

    it('deduplicates an in-flight miss and stores one value', async () => {
        const gate = deferred();
        let loads = 0;
        const first = cached('shared', async () => {
            loads += 1;
            await gate.promise;
            return 'once';
        });
        const second = cached('shared', async () => {
            loads += 1;
            return 'twice';
        });
        assert.equal(loads, 1);
        assert.equal(inflight.size, 1);
        gate.resolve();
        assert.equal(await first, 'once');
        assert.equal(await second, 'once');
        assert.equal(loads, 1);
        assert.equal(inflight.size, 0);
        assert.equal(cache.get('shared').value, 'once');
    });

    it('evicts the least recently used entry once the bound is exceeded', async () => {
        for (let index = 0; index < MAX_ENTRIES; index += 1) {
            await cached(`key-${index}`, async () => index);
        }
        assert.equal(await cached('key-0', async () => 'refreshed'), 0);
        await cached('overflow', async () => 'new');
        assert.equal(cache.size, MAX_ENTRIES);
        assert.equal(cache.has('key-0'), true);
        assert.equal(cache.has('key-1'), false);
        assert.equal(cache.has('overflow'), true);
        assert.equal(cache.get('key-0').value, 0);
    });

    it('drops a failed load and allows the next read to recover', async () => {
        let now = 5_000;
        Date.now = () => now;
        await cached('asset', async () => 'old');
        now += TTL;
        await assert.rejects(
            cached('asset', async () => {
                throw new Error('metadata unavailable');
            }),
            /metadata unavailable/
        );
        assert.equal(cache.has('asset'), false);
        assert.equal(inflight.size, 0);
        assert.equal(await cached('asset', async () => 'recovered'), 'recovered');
        assert.equal(cache.get('asset').value, 'recovered');
    });

    it('keeps the last snapshot when a contract read fails and retries after the failure', async () => {
        const previous = {
            address: 'firma1contract',
            name: 'Cached',
            symbol: 'C',
            label: 'Old',
            network: 'MainNet',
            totalSupply: 1,
            images: null
        };
        cwState.cw721Data = [previous];
        appState.storage.cw721Contracts = {
            firma1user: [{ address: 'firma1contract', network: 'MainNet' }]
        };
        firmaApi.failContractInfo = true;
        await useCW721().handleCW721ContractsInfo();
        assert.deepEqual(cwState.updates721.at(-1), {
            key: 'query-1',
            data: [{ ...previous, stale: true }]
        });
        assert.equal(cache.has('721:mainnet:firma1contract'), false);

        cwState.cw721Data = [];
        await useCW721().handleCW721ContractsInfo();
        assert.deepEqual(cwState.updates721.at(-1).data, []);

        firmaApi.failContractInfo = false;
        await useCW721().handleCW721ContractsInfo();
        assert.equal(cwState.updates721.at(-1).data[0].name, 'Ada');
        assert.equal(cwState.updates721.at(-1).data[0].stale, undefined);
        assert.equal(cache.has('721:mainnet:firma1contract'), true);
    });
});

describe('fetchSafeNftMetadata', () => {
    const validMetadata = {
        name: 'Ada',
        description: 'First NFT',
        imageURI: 'ipfs://image',
        identity: 'firma1identity',
        metaURI: 'https://example.com/meta.json',
        createdBy: 'firma',
        attributes: [{ trait_type: 'color', value: 'blue' }],
        collection: { name: 'Genesis', icon: 'https://example.com/icon.png' }
    };

    it('aborts a hanging read at ten seconds', async () => {
        await withMockTimers(async (delays) => {
            let aborted = false;
            installFetch(
                ({ init }) =>
                    new Promise((resolve, reject) => {
                        init.signal.addEventListener('abort', () => {
                            aborted = true;
                            reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
                        });
                    })
            );
            const pending = fetchSafeNftMetadata('https://example.com/slow.json');
            const assertion = assert.rejects(pending, (error) => error.name === 'AbortError');
            await flush();
            assert.deepEqual(delays, [10000]);
            mock.timers.tick(9999);
            await flush();
            assert.equal(aborted, false);
            mock.timers.tick(1);
            await assertion;
            assert.equal(aborted, true);
        });
    });

    it('rejects an already aborted signal before fetching', async () => {
        const controller = new AbortController();
        controller.abort();
        const calls = installFetch(() => Promise.reject(new Error('fetch should not run')));
        await assert.rejects(fetchSafeNftMetadata('https://example.com/a.json', controller.signal), /Metadata request cancelled/);
        assert.equal(calls.length, 0);
    });

    it('cancels an in-flight metadata read when the caller aborts', async () => {
        const controller = new AbortController();
        installFetch(
            ({ init }) =>
                new Promise((resolve, reject) => {
                    init.signal.addEventListener('abort', () => {
                        reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
                    });
                })
        );
        const pending = fetchSafeNftMetadata('https://example.com/a.json', controller.signal);
        const assertion = assert.rejects(pending, (error) => error.name === 'AbortError');
        await flush();
        controller.abort();
        await assertion;
    });

    it('allows http and https and normalizes ipfs URIs', async () => {
        const cases = [
            ['https://example.com/a.json', 'https://example.com/a.json'],
            ['http://example.com/a.json', 'http://example.com/a.json'],
            ['https://example.com/ipfs://untouched', 'https://example.com/ipfs://untouched'],
            ['ipfs://QmABC', 'https://ipfs.io/ipfs/QmABC'],
            ['ipfs://ipfs/QmABC', 'https://ipfs.io/ipfs/QmABC'],
            ['ipfs://ipfs/ipfs/QmABC', 'https://ipfs.io/ipfs/ipfs/QmABC'],
            ['IPFS://IpFs/bafyCID', 'https://ipfs.io/ipfs/bafyCID']
        ];
        for (const [uri, expected] of cases) {
            const calls = installFetch(() => Promise.resolve(responseFromBody({ name: 'Ada' })));
            const metadata = await fetchSafeNftMetadata(uri);
            assert.equal(calls[0].url, expected);
            assert.equal(metadata.name, 'Ada');
        }
    });

    it('rejects unsupported URI schemes before the network', async () => {
        for (const uri of ['ftp://example.com/a.json', 'file:///tmp/a.json', 'ipfs:/QmABC', 'data:application/json,{}', 'QmABC', '']) {
            const calls = installFetch(() => Promise.reject(new Error('fetch should not run')));
            await assert.rejects(fetchSafeNftMetadata(uri), /Unsupported metadata URI/);
            assert.equal(calls.length, 0);
        }
    });

    it('rejects an unsuccessful HTTP status without reading the body', async () => {
        installFetch(() =>
            Promise.resolve({
                ok: false,
                status: 404,
                arrayBuffer() {
                    throw new Error('body should not be read');
                }
            })
        );
        await assert.rejects(fetchSafeNftMetadata('https://example.com/missing.json'), /Metadata request failed/);
    });

    it('rejects a payload larger than 1 MiB and still parses a 1 MiB payload', async () => {
        installFetch(() => Promise.resolve(responseFromBytes(Buffer.alloc(1024 * 1024 + 1, 0x7b))));
        await assert.rejects(fetchSafeNftMetadata('https://example.com/huge.json'), /Metadata response is too large/);

        installFetch(() => Promise.resolve(responseFromBytes(Buffer.alloc(1024 * 1024, 0x7b))));
        await assert.rejects(fetchSafeNftMetadata('https://example.com/exact.json'), (error) => error instanceof SyntaxError);
    });

    it('rejects malformed JSON and metadata that breaks the schema', async () => {
        const rejected = [
            ['{', SyntaxError],
            ['null', /Invalid metadata/],
            ['[]', /Invalid metadata/],
            ['"text"', /Invalid metadata/],
            ['12', /Invalid metadata/],
            ['true', /Invalid metadata/],
            [{ name: 1 }, /Invalid metadata field/],
            [{ description: null }, /Invalid metadata field/],
            [{ imageURI: false }, /Invalid metadata field/],
            [{ identity: 4 }, /Invalid metadata field/],
            [{ metaURI: {} }, /Invalid metadata field/],
            [{ createdBy: [] }, /Invalid metadata field/],
            [{ attributes: {} }, /Invalid metadata attributes/],
            [{ attributes: null }, /Invalid metadata attributes/],
            [{ collection: null }, /Invalid metadata collection/],
            [{ collection: [] }, /Invalid metadata collection/],
            [{ collection: { name: 'Ada', icon: 1 } }, /Invalid metadata collection/],
            [{ collection: { icon: 'icon.png' } }, /Invalid metadata collection/],
            [{ collection: { name: 1, icon: 'icon.png' } }, /Invalid metadata collection/]
        ];
        for (const [body, expected] of rejected) {
            installFetch(() => Promise.resolve(responseFromBody(body)));
            await assert.rejects(fetchSafeNftMetadata('https://example.com/bad.json'), expected);
        }
    });

    it('parses valid metadata, including optional fields and a null collection name', async () => {
        installFetch(() => Promise.resolve(responseFromBody(validMetadata)));
        assert.deepEqual(await fetchSafeNftMetadata('https://example.com/valid.json'), validMetadata);

        installFetch(() => Promise.resolve(responseFromBody({})));
        assert.deepEqual(await fetchSafeNftMetadata('https://example.com/empty.json'), {});

        const collection = { attributes: [1, 'a', null], collection: { name: null, icon: 'icon.png' } };
        installFetch(() => Promise.resolve(responseFromBody(collection)));
        assert.deepEqual(await fetchSafeNftMetadata('https://example.com/collection.json'), collection);
    });
});

describe('readRetry', () => {
    it('shares one execution between concurrent single-flight callers', async () => {
        const gate = deferred();
        let runs = 0;
        const read = () => {
            runs += 1;
            return gate.promise.then(() => 'shared');
        };
        const first = singleFlight('wallet:mainnet', read);
        const second = singleFlight('wallet:mainnet', read);
        assert.equal(first, second);
        await flush();
        assert.equal(runs, 1);
        gate.resolve();
        assert.equal(await first, 'shared');
        assert.equal(await second, 'shared');

        const other = singleFlight('wallet:testnet', async () => {
            runs += 1;
            return 'other';
        });
        assert.equal(await other, 'other');
        assert.equal(runs, 2);
    });

    it('releases the single-flight key after rejection so a later call runs again', async () => {
        const gate = deferred();
        let runs = 0;
        const read = async () => {
            runs += 1;
            await gate.promise;
            throw new Error('shared failure');
        };
        const first = singleFlight('governance', read);
        const second = singleFlight('governance', read);
        gate.resolve();
        await assert.rejects(first, /shared failure/);
        await assert.rejects(second, /shared failure/);
        assert.equal(runs, 1);
        await flush();
        await assert.rejects(
            singleFlight('governance', async () => {
                runs += 1;
                throw new Error('again');
            }),
            /again/
        );
        assert.equal(runs, 2);
        await flush();
        assert.equal(
            await singleFlight('governance', async () => {
                runs += 1;
                return 'recovered';
            }),
            'recovered'
        );
        assert.equal(runs, 3);
    });

    it('waits with capped exponential jitter and honors Retry-After', async () => {
        await withMockTimers(async (delays) => {
            const randomValues = [1, 0.25];
            let randomIndex = 0;
            let calls = 0;
            const pending = retryRead(
                async () => {
                    calls += 1;
                    if (calls < 3) throw Object.assign(new Error('unavailable'), { status: 503 });
                    return 'done';
                },
                {
                    attempts: 3,
                    baseMs: 1000,
                    capMs: 30000,
                    random: () => randomValues[randomIndex++]
                }
            );
            await flush();
            assert.deepEqual(delays, [1000]);
            mock.timers.tick(999);
            await flush();
            assert.equal(calls, 1);
            mock.timers.tick(1);
            await flush();
            assert.deepEqual(delays, [1000, 500]);
            mock.timers.tick(500);
            await flush();
            assert.equal(await pending, 'done');
            assert.equal(calls, 3);
        });

        await withMockTimers(async (delays) => {
            let calls = 0;
            const pending = retryRead(
                async () => {
                    calls += 1;
                    if (calls < 3) throw Object.assign(new Error('busy'), { status: 500 });
                    return 'capped';
                },
                { attempts: 3, baseMs: 10000, capMs: 2500, random: () => 1 }
            );
            await flush();
            mock.timers.tick(2500);
            await flush();
            mock.timers.tick(2500);
            await flush();
            assert.equal(await pending, 'capped');
            assert.deepEqual(delays, [2500, 2500]);
        });

        await withMockTimers(async (delays) => {
            const header = '2';
            let calls = 0;
            const pending = retryRead(
                async () => {
                    calls += 1;
                    if (calls === 1) {
                        throw {
                            response: {
                                status: 429,
                                headers: { get: (name) => (name === 'Retry-After' ? header : null) }
                            }
                        };
                    }
                    return 'later';
                },
                { attempts: 2, baseMs: 1000, capMs: 30000, random: () => 0.1 }
            );
            await flush();
            assert.deepEqual(delays, [2000]);
            mock.timers.tick(2000);
            await flush();
            assert.equal(await pending, 'later');
        });

        await withMockTimers(async (delays) => {
            const now = 1_700_000_000_000;
            Date.now = () => now;
            const header = new Date(now + 5000).toUTCString();
            let calls = 0;
            const pending = retryRead(
                async () => {
                    calls += 1;
                    if (calls === 1) {
                        throw {
                            response: {
                                status: 504,
                                headers: { get: (name) => (name === 'Retry-After' ? header : null) }
                            }
                        };
                    }
                    return 'dated';
                },
                { attempts: 2, baseMs: 1000, capMs: 30000, random: () => 0 }
            );
            await flush();
            assert.deepEqual(delays, [5000]);
            mock.timers.tick(5000);
            await flush();
            assert.equal(await pending, 'dated');
        });

        await withMockTimers(async (delays) => {
            let calls = 0;
            const pending = retryRead(
                async () => {
                    calls += 1;
                    if (calls === 1) {
                        throw {
                            response: {
                                status: 502,
                                headers: { get: () => '90' }
                            }
                        };
                    }
                    return 'capped-after';
                },
                { attempts: 2, baseMs: 1000, capMs: 30000, random: () => 0 }
            );
            await flush();
            assert.deepEqual(delays, [30000]);
            mock.timers.tick(30000);
            await flush();
            assert.equal(await pending, 'capped-after');
        });
    });

    it('retries transient transport failures and stops on non-retryable errors', async () => {
        const transient = [
            () => Object.assign(new TypeError('network down'), {}),
            () => Object.assign(new Error('timeout'), { name: 'TimeoutError' }),
            () => Object.assign(new Error('reset'), { code: 'ECONNRESET' }),
            () => Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }),
            () => Object.assign(new Error('rate'), { status: 429 }),
            () => Object.assign(new Error('server'), { status: 500 }),
            () => Object.assign(new Error('gateway'), { status: 502 }),
            () => Object.assign(new Error('unavailable'), { status: 503 }),
            () => Object.assign(new Error('timeout status'), { status: 504 })
        ];
        for (const createError of transient) {
            await withMockTimers(async (delays) => {
                let calls = 0;
                const pending = retryRead(
                    async () => {
                        calls += 1;
                        if (calls === 1) throw createError();
                        return 'recovered';
                    },
                    { attempts: 2, baseMs: 100, capMs: 1000, random: () => 1 }
                );
                await flush();
                assert.deepEqual(delays, [100]);
                mock.timers.tick(100);
                await flush();
                assert.equal(await pending, 'recovered');
                assert.equal(calls, 2);
            });
        }

        const terminal = [
            () => Object.assign(new Error('bad request'), { status: 400 }),
            () => Object.assign(new TypeError('typed but rejected'), { status: 400 }),
            () => Object.assign(new Error('unauthorized'), { status: 401 }),
            () => Object.assign(new Error('missing'), { status: 404 }),
            () => new Error('permanent'),
            () => Object.assign(new Error('stopped'), { name: 'AbortError' })
        ];
        for (const createError of terminal) {
            const error = createError();
            let calls = 0;
            await assert.rejects(
                retryRead(
                    async () => {
                        calls += 1;
                        throw error;
                    },
                    { attempts: 4, baseMs: 1000, capMs: 30000, random: () => 1 }
                ),
                (caught) => caught === error
            );
            assert.equal(calls, 1);
        }
    });

    it('cancels before the read, during backoff, and when the signal aborts in the read', async () => {
        const already = new AbortController();
        already.abort();
        let calls = 0;
        await assert.rejects(
            retryRead(
                async () => {
                    calls += 1;
                    return 'nope';
                },
                { signal: already.signal, attempts: 3 }
            ),
            (error) => error.name === 'AbortError' && error.message === 'Read aborted'
        );
        assert.equal(calls, 0);

        calls = 0;
        await withMockTimers(async (delays) => {
            const controller = new AbortController();
            const pending = retryRead(
                async () => {
                    calls += 1;
                    throw Object.assign(new Error('rate'), { status: 429 });
                },
                { signal: controller.signal, attempts: 4, baseMs: 5000, capMs: 30000, random: () => 1 }
            );
            const assertion = assert.rejects(pending, (error) => error.name === 'AbortError' && error.message === 'Read aborted');
            await flush();
            assert.equal(calls, 1);
            assert.deepEqual(delays, [5000]);
            controller.abort();
            await assertion;
            assert.equal(calls, 1);
        });

        calls = 0;
        const duringRead = new AbortController();
        const failure = Object.assign(new Error('later'), { status: 503 });
        await assert.rejects(
            retryRead(
                async () => {
                    calls += 1;
                    duringRead.abort();
                    throw failure;
                },
                { signal: duringRead.signal, attempts: 3, baseMs: 1000, random: () => 1 }
            ),
            (error) => error.name === 'AbortError' && error.message === 'Read aborted' && error !== failure
        );
        assert.equal(calls, 1);
    });
});
