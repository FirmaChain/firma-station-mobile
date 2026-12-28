import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

// Transcribed from src/services/notifications/index.ts (normalizeString, resolveTitle, resolveBody).
const normalizeString = (value, fallback) => {
    if (typeof value === 'string') return value;
    if (value == null) return fallback;
    try {
        return JSON.stringify(value) ?? fallback;
    } catch {
        return fallback;
    }
};

const resolveTitle = (remoteMessage) => {
    return normalizeString(remoteMessage.notification?.title ?? remoteMessage.data?.title, 'Notification');
};

const resolveBody = (remoteMessage) => {
    return normalizeString(remoteMessage.notification?.body ?? remoteMessage.data?.body ?? remoteMessage.data?.message, '');
};

// Transcribed from src/organisms/wallet/chainInfoBox.tsx.
const priceChangeSign = (data) => {
    const percentage = Number(data?.market_data?.price_change_percentage_24h);
    const numericPercentage = Number.isFinite(percentage) ? percentage : 0;
    return {
        numericPercentage,
        isMinus: numericPercentage < 0
    };
};

const HISTORY_PAGE_SIZE = 30;

// Transcribed from src/hooks/wallet/hooks.tsx useHistoryData request/commit contract.
function createHistoryController(fetchPage, { network = 'mainnet', walletAddress = 'firma1' } = {}) {
    const state = {
        list: [],
        recentHistory: undefined,
        loading: false,
        hasMore: true,
        error: null
    };
    const volumeWrites = [];
    const hashes = new Set();
    let generation = 0;
    let offsetRef = 0;
    let moreRef = true;
    let active = null;
    let queued = null;
    let currentNetwork = network;
    let currentAddress = walletAddress;
    let identity = JSON.stringify([currentNetwork, currentAddress]);
    let requestPage = () => Promise.resolve();
    let effectCleanup = null;

    const makeRequestPage = (key) => {
        const requestPageForKey = (refresh) => {
            if (!currentAddress) return Promise.resolve();
            if (active) {
                if (!refresh || active.refresh) return active.promise;
                if (!queued) {
                    const pending = active.promise;
                    const currentGeneration = generation;
                    queued = pending.catch(() => {}).then(() => {
                        if (generation === currentGeneration && identity === key) return requestPageForKey(true);
                    }).finally(() => {
                        if (generation === currentGeneration) queued = null;
                    });
                }
                return queued;
            }
            if (!refresh && !moreRef) return Promise.resolve();
            const id = generation;
            const offset = refresh ? 0 : offsetRef + HISTORY_PAGE_SIZE;
            state.loading = true;
            state.error = null;
            const promise = (async () => {
                try {
                    const data = await fetchPage({
                        network: currentNetwork,
                        address: `{${currentAddress}}`,
                        offset,
                        limit: HISTORY_PAGE_SIZE
                    });
                    if (generation !== id || identity !== key) return;
                    const list = data.messagesByAddress.map((value) => ({
                        hash: value.transaction.hash,
                        success: value.transaction.success ? 'Success' : 'Failed',
                        type: value.transaction.messages[0]['@type'],
                        timestamp: value.transaction.block.timestamp,
                        block: value.transaction.block.height
                    }));
                    if (refresh) hashes.clear();
                    const unique = list.filter((item) => {
                        if (hashes.has(item.hash)) return false;
                        hashes.add(item.hash);
                        return true;
                    });
                    offsetRef = offset;
                    moreRef = data.messagesByAddress.length === HISTORY_PAGE_SIZE;
                    state.hasMore = moreRef;
                    state.list = refresh ? unique : [...state.list, ...unique];
                    if (refresh) {
                        state.recentHistory = list[0];
                        volumeWrites.push({ address: currentAddress, count: data.messagesByAddress.length });
                    }
                } catch (failure) {
                    if (generation === id && identity === key) state.error = failure;
                    throw failure;
                } finally {
                    if (generation === id && identity === key) {
                        active = null;
                        state.loading = false;
                    }
                }
            })();
            active = { promise, refresh };
            return promise;
        };
        return requestPageForKey;
    };

    const startEffect = () => {
        if (effectCleanup) effectCleanup();
        offsetRef = 0;
        moreRef = true;
        hashes.clear();
        state.list = [];
        state.recentHistory = undefined;
        state.error = null;
        state.hasMore = true;
        state.loading = false;
        const pending = currentAddress ? requestPage(true) : Promise.resolve();
        effectCleanup = () => {
            generation++;
            active = null;
            queued = null;
        };
        return pending;
    };

    const adoptIdentity = (nextNetwork, nextAddress) => {
        currentNetwork = nextNetwork;
        currentAddress = nextAddress;
        const key = JSON.stringify([currentNetwork, currentAddress]);
        if (identity !== key) {
            identity = key;
            generation++;
            active = null;
            queued = null;
        }
        requestPage = makeRequestPage(key);
        return startEffect();
    };

    requestPage = makeRequestPage(identity);
    const ready = startEffect();

    return {
        state,
        volumeWrites,
        ready,
        get offset() {
            return offsetRef;
        },
        get generation() {
            return generation;
        },
        requestPage: (refresh) => requestPage(refresh),
        handleHistoryOffset: (reset) => requestPage(reset),
        handleHisotyPolling: () => requestPage(true),
        setIdentity: adoptIdentity,
        unmount() {
            if (effectCleanup) effectCleanup();
            effectCleanup = null;
        }
    };
}

// Screen guards transcribed from src/organisms/history/index.tsx.
function createHistoryScreen(controller) {
    let historyRefresh = false;
    return {
        get historyRefresh() {
            return historyRefresh;
        },
        async historyOffsetHandler() {
            if (controller.state.loading || historyRefresh || !controller.state.hasMore) return;
            try {
                await controller.handleHistoryOffset(false);
            } catch (failure) {
                console.error(failure);
            }
        },
        async refreshStates() {
            historyRefresh = true;
            try {
                await controller.handleHisotyPolling();
            } catch (failure) {
                console.error(failure);
            } finally {
                historyRefresh = false;
            }
        },
        onEndReached() {
            if (controller.state.error) return;
            return this.historyOffsetHandler();
        }
    };
}

// Refresh latch transcribed from src/components/parts/refreshScrollView.tsx.
function createRefreshControl(refreshFunc) {
    let refreshing = false;
    let inFlight = false;
    let mounted = true;
    return {
        get refreshing() {
            return refreshing;
        },
        get inFlight() {
            return inFlight;
        },
        unmount() {
            mounted = false;
        },
        async onRefresh() {
            if (inFlight) return;
            inFlight = true;
            refreshing = true;
            try {
                await refreshFunc();
            } catch (error) {
                console.log(error);
            } finally {
                inFlight = false;
                if (mounted) refreshing = false;
            }
        }
    };
}

const TRANSPORT_ERROR = /timeout|timed out|network|fetch|connection|socket|econn|abort|offline/i;
const DAPP_TYPE = 'DAPP';

// Transcribed from src/organisms/transaction/index.tsx executeTransaction status/outcome contract.
async function executeTransaction({
    type = 'SEND',
    walletAddress,
    network,
    getState,
    getRecoverValue,
    recoverWallet,
    send,
    active = true
}) {
    const statuses = [];
    const baseResult = { code: 0, result: '', type };
    let broadcasting = false;
    const updateStatus = (next) => {
        if (active) statuses.push(next);
    };
    const verifyContext = () => {
        const current = getState();
        if (current.storage.network !== network || current.wallet.address !== walletAddress) {
            throw new Error('Network or wallet changed during transaction');
        }
    };
    const beginBroadcast = () => {
        verifyContext();
        broadcasting = true;
        updateStatus('broadcasting');
    };
    try {
        verifyContext();
        updateStatus('unlocking');
        const recoverValue = await getRecoverValue();
        if (recoverValue === null || recoverValue.trim() === '') throw new Error('Wallet recovery value is missing');
        updateStatus('signing');
        const wallet = await recoverWallet(recoverValue);
        if ((await wallet.getAddress()) !== walletAddress) throw new Error('Recovered wallet does not match the selected address');
        verifyContext();
        if (type !== DAPP_TYPE) beginBroadcast();
        if (type === DAPP_TYPE) {
            throw new Error('Invalid DApp request');
        }
        const sendResult = await send(recoverValue);
        return {
            statuses,
            outcome: {
                status: sendResult.code === 0 ? 'confirmed' : 'failed',
                result: {
                    ...baseResult,
                    code: sendResult.code,
                    result: sendResult.transactionHash
                }
            }
        };
    } catch (error) {
        const message = String(error);
        const transportError = TRANSPORT_ERROR.test(message);
        return {
            statuses,
            outcome: {
                status: broadcasting && transportError ? 'unknown' : 'failed',
                result: { ...baseResult, code: -1, result: message }
            }
        };
    }
}

// Module-level execution registry transcribed from the transaction effect guard.
function createExecutionRegistry() {
    const executionKeys = new Set();
    const executions = new Map();
    return {
        executionKeys,
        executions,
        mount(routeKey) {
            let inFlight = false;
            return {
                start(execute) {
                    let execution = executions.get(routeKey);
                    if (!execution && !inFlight && !executionKeys.has(routeKey)) {
                        inFlight = true;
                        executionKeys.add(routeKey);
                        execution = execute();
                        executions.set(routeKey, execution);
                    }
                    if (execution) return { execution, unavailable: false };
                    return {
                        execution: null,
                        unavailable: true,
                        status: 'unknown',
                        result: {
                            code: -1,
                            result: 'Transaction outcome is unavailable. Check the explorer before retrying.'
                        }
                    };
                }
            };
        }
    };
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

function historyMessages(hashes, success = true) {
    return {
        messagesByAddress: hashes.map((hash) => ({
            transaction: {
                hash,
                success,
                messages: [{ '@type': 'MsgSend' }],
                block: { timestamp: '2026-01-01T00:00:00Z', height: 10 }
            }
        }))
    };
}

function sequencedFetch() {
    const calls = [];
    const fetchPage = (args) => {
        const box = deferred();
        calls.push({ args, box });
        return box.promise;
    };
    return { calls, fetchPage };
}

async function flush() {
    await Promise.resolve();
    await Promise.resolve();
}

const silentConsole = async (method, run) => {
    const original = console[method];
    const records = [];
    console[method] = (...args) => {
        records.push(args);
    };
    try {
        await run(records);
    } finally {
        console[method] = original;
    }
};

describe('notification title and body normalization', () => {
    it('keeps string titles and bodies, including empty strings', () => {
        assert.equal(resolveTitle({ notification: { title: 'Proposal opened' } }), 'Proposal opened');
        assert.equal(resolveBody({ notification: { body: 'Vote now' } }), 'Vote now');
        assert.equal(resolveTitle({ notification: { title: '' }, data: { title: 'fallback title' } }), '');
        assert.equal(resolveBody({ notification: { body: '' }, data: { body: 'fallback body', message: 'fallback message' } }), '');
    });

    it('serializes object payloads and falls back when serialization fails', () => {
        assert.equal(resolveTitle({ notification: { title: { alert: 'hello' } } }), '{"alert":"hello"}');
        assert.equal(resolveBody({ data: { body: { kind: 'proposal', id: 7 } } }), '{"kind":"proposal","id":7}');
        const circular = {};
        circular.self = circular;
        assert.equal(resolveTitle({ notification: { title: circular } }), 'Notification');
        assert.equal(resolveBody({ notification: { body: 1n } }), '');
        assert.equal(resolveTitle({ notification: { title: () => 'fn' } }), 'Notification');
    });

    it('uses data fallbacks for missing values and keeps title/body precedence', () => {
        assert.equal(resolveTitle({}), 'Notification');
        assert.equal(resolveBody({}), '');
        assert.equal(resolveTitle({ notification: null, data: { title: 'from-data' } }), 'from-data');
        assert.equal(resolveTitle({ notification: { title: null }, data: { title: 'from-data' } }), 'from-data');
        assert.equal(resolveBody({ data: { message: 'from-message' } }), 'from-message');
        assert.equal(resolveBody({ data: { body: 'from-body', message: 'from-message' } }), 'from-body');
        assert.equal(resolveBody({ notification: { body: null }, data: { message: 'from-message' } }), 'from-message');
        assert.equal(resolveTitle({ data: { title: '' } }), '');
    });
});

describe('numeric price-change sign', () => {
    it('marks only finite negative percentages as down', () => {
        assert.deepEqual(priceChangeSign({ market_data: { price_change_percentage_24h: 1.25 } }), {
            numericPercentage: 1.25,
            isMinus: false
        });
        assert.deepEqual(priceChangeSign({ market_data: { price_change_percentage_24h: -0.01 } }), {
            numericPercentage: -0.01,
            isMinus: true
        });
        assert.deepEqual(priceChangeSign({ market_data: { price_change_percentage_24h: 0 } }), {
            numericPercentage: 0,
            isMinus: false
        });
        assert.equal(priceChangeSign({ market_data: { price_change_percentage_24h: '2.5' } }).isMinus, false);
        assert.equal(priceChangeSign({ market_data: { price_change_percentage_24h: '-3' } }).isMinus, true);
    });

    it('treats NaN and missing percentages as a non-negative zero', () => {
        for (const data of [undefined, {}, { market_data: {} }, { market_data: { price_change_percentage_24h: 'n/a' } }, { market_data: { price_change_percentage_24h: Number.NaN } }, { market_data: { price_change_percentage_24h: Infinity } }]) {
            assert.deepEqual(priceChangeSign(data), { numericPercentage: 0, isMinus: false });
        }
        assert.deepEqual(priceChangeSign({ market_data: { price_change_percentage_24h: null } }), {
            numericPercentage: 0,
            isMinus: false
        });
    });
});

describe('history pagination, refresh, stale generation, and promise propagation', () => {
    it('keeps the request promise pending until fetch completion and then commits offset', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        let settled = false;
        controller.ready.then(() => {
            settled = true;
        }, () => {
            settled = true;
        });
        await flush();
        assert.equal(settled, false);
        assert.equal(controller.state.loading, true);
        assert.equal(calls.length, 1);
        assert.deepEqual(calls[0].args, { network: 'mainnet', address: '{firma1}', offset: 0, limit: 30 });
        calls[0].box.resolve(historyMessages(['a', 'b']));
        await controller.ready;
        assert.equal(settled, true);
        assert.equal(controller.state.loading, false);
        assert.equal(controller.offset, 0);
        assert.equal(controller.state.hasMore, false);
        assert.deepEqual(controller.state.list.map((item) => item.hash), ['a', 'b']);
        assert.equal(controller.state.recentHistory.hash, 'a');
        assert.deepEqual(controller.volumeWrites, [{ address: 'firma1', count: 2 }]);
    });

    it('propagates fetch rejection without committing offset or list', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        const failure = new Error('history unavailable');
        const settled = controller.ready.catch((error) => error);
        calls[0].box.reject(failure);
        assert.equal(await settled, failure);
        assert.equal(controller.state.error, failure);
        assert.equal(controller.state.loading, false);
        assert.equal(controller.offset, 0);
        assert.deepEqual(controller.state.list, []);
        assert.equal(controller.volumeWrites.length, 0);
    });

    it('serializes pagination, retries a failed page at the same offset, and derives hasMore from raw length', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        const firstPage = Array.from({ length: 30 }, (_, index) => `p0-${index}`);
        calls[0].box.resolve(historyMessages(firstPage));
        await controller.ready;

        const firstMore = controller.handleHistoryOffset(false);
        const secondMore = controller.handleHistoryOffset(false);
        assert.equal(firstMore, secondMore);
        await flush();
        assert.equal(calls.length, 2);
        assert.equal(calls[1].args.offset, 30);

        calls[1].box.reject(new Error('page failed'));
        await assert.rejects(firstMore, /page failed/);
        assert.equal(controller.offset, 0);
        assert.equal(controller.state.list.length, 30);
        assert.match(String(controller.state.error), /page failed/);

        const retry = controller.handleHistoryOffset(false);
        await flush();
        assert.equal(calls.length, 3);
        assert.equal(calls[2].args.offset, 30);
        const duplicatePage = Array.from({ length: 30 }, () => 'p0-0');
        calls[2].box.resolve(historyMessages(duplicatePage));
        await retry;
        assert.equal(controller.offset, 30);
        assert.equal(controller.state.hasMore, true);
        assert.equal(controller.state.list.length, 30);
        assert.equal(controller.state.error, null);
        assert.equal(controller.volumeWrites.length, 1);
    });

    it('replaces the list on refresh, deduplicates within a page, and still refreshes when hasMore is false', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        calls[0].box.resolve(historyMessages(['a', 'a', 'b']));
        await controller.ready;
        assert.deepEqual(controller.state.list.map((item) => item.hash), ['a', 'b']);
        assert.equal(controller.state.hasMore, false);
        assert.equal(controller.state.recentHistory.hash, 'a');

        const skipped = controller.handleHistoryOffset(false);
        await skipped;
        assert.equal(calls.length, 1);

        const refresh = controller.handleHisotyPolling();
        await flush();
        assert.equal(calls[1].args.offset, 0);
        calls[1].box.resolve(historyMessages(['c', 'a']));
        await refresh;
        assert.deepEqual(controller.state.list.map((item) => item.hash), ['c', 'a']);
        assert.equal(controller.state.recentHistory.hash, 'c');
        assert.equal(controller.offset, 0);
        assert.deepEqual(controller.volumeWrites.at(-1), { address: 'firma1', count: 2 });
    });

    it('queues one refresh behind an active page and coalesces extra refreshes', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        const page = Array.from({ length: 30 }, (_, index) => `h-${index}`);
        calls[0].box.resolve(historyMessages(page));
        await controller.ready;

        const loadMore = controller.handleHistoryOffset(false);
        const refreshA = controller.handleHisotyPolling();
        const refreshB = controller.handleHisotyPolling();
        assert.equal(refreshA, refreshB);
        assert.notEqual(refreshA, loadMore);
        await flush();
        assert.equal(calls.length, 2);

        const refreshWait = refreshA.then(() => 'refreshed');
        calls[1].box.resolve(historyMessages(Array.from({ length: 30 }, (_, index) => `n-${index}`)));
        await flush();
        assert.equal(calls.length, 3);
        assert.equal(calls[2].args.offset, 0);
        calls[2].box.resolve(historyMessages(['only-new']));
        assert.equal(await refreshWait, 'refreshed');
        assert.deepEqual(controller.state.list.map((item) => item.hash), ['only-new']);
        assert.equal(controller.offset, 0);
        assert.equal(controller.state.hasMore, false);
    });

    it('runs a queued refresh after the active page rejects', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        calls[0].box.resolve(historyMessages(Array.from({ length: 30 }, (_, index) => `h-${index}`)));
        await controller.ready;
        const loadMore = controller.handleHistoryOffset(false);
        const refresh = controller.handleHisotyPolling();
        calls[1].box.reject(new Error('page failed'));
        await assert.rejects(loadMore, /page failed/);
        await flush();
        assert.equal(calls[2].args.offset, 0);
        calls[2].box.resolve(historyMessages(['recovered']));
        await refresh;
        assert.deepEqual(controller.state.list.map((item) => item.hash), ['recovered']);
        assert.equal(controller.state.error, null);
    });

    it('ignores stale successes and failures after wallet or network changes', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage, { network: 'mainnet', walletAddress: 'A' });
        const first = controller.ready;
        const second = controller.setIdentity('mainnet', 'B');
        const third = controller.setIdentity('mainnet', 'A');
        await flush();
        assert.equal(calls.length, 3);
        assert.deepEqual(calls.map((call) => call.args.address), ['{A}', '{B}', '{A}']);
        assert.deepEqual(controller.state.list, []);

        calls[0].box.resolve(historyMessages(['stale-a']));
        calls[1].box.reject(new Error('stale-b'));
        await first.catch((error) => error);
        await assert.rejects(second, /stale-b/);
        await flush();
        assert.deepEqual(controller.state.list, []);
        assert.equal(controller.state.error, null);
        assert.equal(controller.offset, 0);

        calls[2].box.resolve(historyMessages(['fresh-a']));
        await third;
        assert.deepEqual(controller.state.list.map((item) => item.hash), ['fresh-a']);
        assert.equal(controller.state.recentHistory.hash, 'fresh-a');
        assert.equal(controller.volumeWrites.at(-1).address, 'A');
    });

    it('does not let an unmounted page or an empty address mutate committed history', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        calls[0].box.resolve(historyMessages(Array.from({ length: 30 }, (_, index) => `h-${index}`)));
        await controller.ready;
        const loadMore = controller.handleHistoryOffset(false);
        controller.unmount();
        calls[1].box.resolve(historyMessages(['late']));
        await loadMore;
        assert.equal(controller.state.list.length, 30);
        assert.equal(controller.offset, 0);
        assert.equal(controller.state.list.some((item) => item.hash === 'late'), false);

        const { calls: nextCalls, fetchPage: nextFetch } = sequencedFetch();
        const empty = createHistoryController(nextFetch, { walletAddress: '' });
        await empty.ready;
        assert.equal(nextCalls.length, 0);
        assert.deepEqual(empty.state.list, []);
        await empty.requestPage(true);
        assert.equal(nextCalls.length, 0);
    });

    it('holds the screen refresh flag until polling settles and blocks duplicate end reaches', async () => {
        const { calls, fetchPage } = sequencedFetch();
        const controller = createHistoryController(fetchPage);
        calls[0].box.resolve(historyMessages(Array.from({ length: 30 }, (_, index) => `h-${index}`)));
        await controller.ready;
        const screen = createHistoryScreen(controller);

        const load = screen.onEndReached();
        await screen.onEndReached();
        await flush();
        assert.equal(calls.length, 2);
        calls[1].box.reject(new Error('page failed'));
        await silentConsole('error', async () => {
            await load;
        });
        assert.equal(controller.state.list.length, 30);

        await screen.onEndReached();
        assert.equal(calls.length, 2);

        const retry = screen.historyOffsetHandler();
        await flush();
        assert.equal(calls[2].args.offset, 30);
        calls[2].box.resolve(historyMessages(['page-2']));
        await retry;
        assert.deepEqual(controller.state.list.at(-1).hash, 'page-2');

        let sawRefreshing = false;
        const refresh = silentConsole('error', async () => {
            const pending = screen.refreshStates();
            sawRefreshing = screen.historyRefresh;
            await flush();
            calls.at(-1).box.reject(new Error('refresh failed'));
            await pending;
        });
        await refresh;
        assert.equal(sawRefreshing, true);
        assert.equal(screen.historyRefresh, false);
        assert.equal(controller.state.list.at(-1).hash, 'page-2');
    });

    it('awaits refresh work, ignores a duplicate gesture, and skips the flag update after unmount', async () => {
        const box = deferred();
        let calls = 0;
        const control = createRefreshControl(() => {
            calls += 1;
            return box.promise;
        });
        const first = control.onRefresh();
        const second = control.onRefresh();
        assert.equal(calls, 1);
        assert.equal(control.refreshing, true);
        box.resolve();
        await first;
        await second;
        assert.equal(control.refreshing, false);
        assert.equal(control.inFlight, false);

        const failing = deferred();
        const rejecting = createRefreshControl(() => failing.promise);
        const pending = silentConsole('log', async () => {
            const refresh = rejecting.onRefresh();
            rejecting.unmount();
            failing.reject(new Error('refresh failed'));
            await refresh;
        });
        await pending;
        assert.equal(rejecting.refreshing, true);
        assert.equal(rejecting.inFlight, false);
    });
});

describe('transaction state machine and duplicate-execution guard', () => {
    const walletAddress = 'firma1address';
    const network = 'mainnet';

    const baseDeps = (overrides = {}) => {
        const live = { network, address: walletAddress };
        return {
            type: 'SEND',
            walletAddress,
            network,
            getState: () => ({ storage: { network: live.network }, wallet: { address: live.address } }),
            getRecoverValue: async () => 'recover-value',
            recoverWallet: async () => ({ getAddress: async () => walletAddress }),
            send: async () => ({ code: 0, transactionHash: 'ABC' }),
            live,
            ...overrides
        };
    };

    it('moves unlocking to signing to broadcasting and then confirms or fails from the chain code', async () => {
        let sendCalls = 0;
        const confirmed = await executeTransaction(baseDeps({
            send: async () => {
                sendCalls += 1;
                return { code: 0, transactionHash: 'ABC' };
            }
        }));
        assert.deepEqual(confirmed.statuses, ['unlocking', 'signing', 'broadcasting']);
        assert.equal(sendCalls, 1);
        assert.equal(confirmed.outcome.status, 'confirmed');
        assert.deepEqual(confirmed.outcome.result, { code: 0, result: 'ABC', type: 'SEND' });

        const failed = await executeTransaction(baseDeps({
            send: async () => ({ code: 7, transactionHash: 'ABC' })
        }));
        assert.deepEqual(failed.statuses, ['unlocking', 'signing', 'broadcasting']);
        assert.equal(failed.outcome.status, 'failed');
        assert.equal(failed.outcome.result.code, 7);
        assert.equal(failed.outcome.result.result, 'ABC');
    });

    it('fails closed for missing recovery, address mismatch, context change, and unsupported types', async () => {
        const missing = await executeTransaction(baseDeps({ getRecoverValue: async () => null }));
        assert.deepEqual(missing.statuses, ['unlocking']);
        assert.equal(missing.outcome.status, 'failed');
        assert.match(missing.outcome.result.result, /Wallet recovery value is missing/);

        const blank = await executeTransaction(baseDeps({ getRecoverValue: async () => '   ' }));
        assert.equal(blank.outcome.status, 'failed');
        assert.deepEqual(blank.statuses, ['unlocking']);

        let sendCalls = 0;
        const mismatch = await executeTransaction(baseDeps({
            recoverWallet: async () => ({ getAddress: async () => 'other-address' }),
            send: async () => {
                sendCalls += 1;
                return { code: 0, transactionHash: 'ABC' };
            }
        }));
        assert.deepEqual(mismatch.statuses, ['unlocking', 'signing']);
        assert.equal(mismatch.outcome.status, 'failed');
        assert.equal(sendCalls, 0);

        const switched = baseDeps();
        switched.recoverWallet = async () => ({
            getAddress: async () => {
                switched.live.network = 'testnet';
                return walletAddress;
            }
        });
        switched.send = async () => {
            sendCalls += 1;
            return { code: 0, transactionHash: 'ABC' };
        };
        const changed = await executeTransaction(switched);
        assert.deepEqual(changed.statuses, ['unlocking', 'signing']);
        assert.equal(changed.outcome.status, 'failed');
        assert.match(changed.outcome.result.result, /Network or wallet changed/);
        assert.equal(sendCalls, 0);

        const unsupported = await executeTransaction(baseDeps({
            type: 'NOT_A_TYPE',
            send: async () => {
                throw new Error('Unsupported transaction type');
            }
        }));
        assert.deepEqual(unsupported.statuses, ['unlocking', 'signing', 'broadcasting']);
        assert.equal(unsupported.outcome.status, 'failed');
        assert.match(unsupported.outcome.result.result, /Unsupported transaction type/);

        const invalidDapp = await executeTransaction(baseDeps({ type: DAPP_TYPE }));
        assert.deepEqual(invalidDapp.statuses, ['unlocking', 'signing']);
        assert.equal(invalidDapp.outcome.status, 'failed');
        assert.match(invalidDapp.outcome.result.result, /Invalid DApp request/);
    });

    it('returns unknown only when a transport error happens after broadcasting starts', async () => {
        for (const message of ['timeout of 10000ms', 'Timed out', 'Failed to fetch', 'socket hang up', 'ECONNRESET', 'connection abort', 'offline']) {
            const outcome = await executeTransaction(baseDeps({
                send: async () => {
                    throw new Error(message);
                }
            }));
            assert.equal(outcome.outcome.status, 'unknown', message);
            assert.deepEqual(outcome.statuses, ['unlocking', 'signing', 'broadcasting']);
        }

        const beforeBroadcast = await executeTransaction(baseDeps({
            getRecoverValue: async () => {
                throw new Error('network timeout while unlocking');
            }
        }));
        assert.deepEqual(beforeBroadcast.statuses, ['unlocking']);
        assert.equal(beforeBroadcast.outcome.status, 'failed');

        const businessError = await executeTransaction(baseDeps({
            send: async () => {
                throw new Error('insufficient funds');
            }
        }));
        assert.equal(businessError.outcome.status, 'failed');
    });

    it('runs one execution per route key across replay and remount, and reports unknown when the outcome was dropped', async () => {
        const registry = createExecutionRegistry();
        let runs = 0;
        const box = deferred();
        const execute = () => {
            runs += 1;
            return box.promise;
        };
        const firstMount = registry.mount('route-1');
        const replay = firstMount.start(execute);
        const remount = registry.mount('route-1').start(execute);
        assert.equal(runs, 1);
        assert.equal(replay.execution, remount.execution);
        box.resolve({ status: 'confirmed', result: { code: 0, result: 'ABC', type: 'SEND' } });
        assert.deepEqual(await replay.execution, await remount.execution);

        registry.executions.delete('route-1');
        const lost = registry.mount('route-1').start(execute);
        assert.equal(runs, 1);
        assert.equal(lost.unavailable, true);
        assert.equal(lost.status, 'unknown');
        assert.equal(lost.result.code, -1);
        assert.match(lost.result.result, /Check the explorer before retrying/);

        const other = registry.mount('route-2').start(execute);
        assert.equal(runs, 2);
        assert.equal(other.unavailable, false);
    });
});
