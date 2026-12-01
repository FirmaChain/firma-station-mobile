const inFlight = new Map<string, Promise<unknown>>();

/** Coalesce concurrent reads with the same key until the operation settles. */
export function singleFlight<T>(key: string, read: () => Promise<T>): Promise<T> {
    const existing = inFlight.get(key);
    if (existing) return existing as Promise<T>;
    const promise = Promise.resolve().then(read);
    inFlight.set(key, promise);
    void promise.then(
        () => { if (inFlight.get(key) === promise) inFlight.delete(key); },
        () => { if (inFlight.get(key) === promise) inFlight.delete(key); }
    );
    return promise;
}

interface ReadRetryOptions {
    signal?: AbortSignal;
    attempts?: number;
    baseMs?: number;
    capMs?: number;
    random?: () => number;
}

function abortError(): Error {
    const error = new Error('Read aborted');
    error.name = 'AbortError';
    return error;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(abortError());
            return;
        }
        const onAbort = () => {
            clearTimeout(timer);
            reject(abortError());
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        signal?.addEventListener('abort', onAbort, { once: true });
    });
}

/** Retry transient read failures only. Never use this for signing or broadcasting. */
export async function retryRead<T>(read: (signal?: AbortSignal) => Promise<T>, options: ReadRetryOptions = {}): Promise<T> {
    const { signal, attempts = 3, baseMs = 1000, capMs = 30000, random = Math.random } = options;
    for (let attempt = 0; ; attempt++) {
        if (signal?.aborted) throw abortError();
        try {
            return await read(signal);
        } catch (error) {
            if (signal?.aborted) throw abortError();
            const failure = error as { name?: string; status?: number; response?: { status?: number; headers?: { get: (name: string) => string | null } }; code?: string };
            const status = failure?.response?.status ?? failure?.status;
            const transient = status === 429 || status === 500 || status === 502 || status === 503 || status === 504 ||
                (status === undefined && (failure?.name === 'TypeError' || failure?.name === 'TimeoutError' || failure?.code === 'ETIMEDOUT' || failure?.code === 'ECONNRESET'));
            if (failure?.name === 'AbortError' || !transient || attempt + 1 >= attempts) throw error;
            const retryAfter = failure?.response?.headers?.get('Retry-After');
            const seconds = retryAfter ? Number(retryAfter) : NaN;
            const date = retryAfter ? Date.parse(retryAfter) : NaN;
            const minimum = Number.isFinite(seconds) ? seconds * 1000 : Number.isFinite(date) ? date - Date.now() : 0;
            const jitter = random() * Math.min(capMs, baseMs * 2 ** attempt);
            await sleep(Math.min(capMs, Math.max(0, minimum, jitter)), signal);
        }
    }
}
