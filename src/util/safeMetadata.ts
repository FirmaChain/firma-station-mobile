import { Buffer } from 'buffer';
import { readQueue } from './readQueue';

export interface NftMetadata {
    name?: string;
    description?: string;
    imageURI?: string;
    identity?: string;
    metaURI?: string;
    createdBy?: string;
    attributes?: Array<unknown>;
    collection?: { name: string | null; icon: string };
}

export const fetchSafeNftMetadata = (uri: string, signal?: AbortSignal): Promise<NftMetadata> => readQueue(async () => {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) throw new Error('Metadata request cancelled');
    signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, 10000);
    try {
        const normalized = uri.replace(/^ipfs:\/\/(?:ipfs\/)?/i, 'https://ipfs.io/ipfs/');
        if (!/^https?:\/\//i.test(normalized)) throw new Error('Unsupported metadata URI');
        const response = await fetch(normalized, { signal: controller.signal });
        if (!response.ok) throw new Error('Metadata request failed');
        const bytes = await response.arrayBuffer();
        if (bytes.byteLength > 1024 * 1024) throw new Error('Metadata response is too large');
        const text = Buffer.from(bytes).toString('utf8');
        const value: unknown = JSON.parse(text);
        if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid metadata');
        const metadata = value as Record<string, unknown>;
        for (const key of ['name', 'description', 'imageURI', 'identity', 'metaURI', 'createdBy']) {
            if (metadata[key] !== undefined && typeof metadata[key] !== 'string') throw new Error('Invalid metadata field');
        }
        if (metadata.attributes !== undefined && !Array.isArray(metadata.attributes)) throw new Error('Invalid metadata attributes');
        if (metadata.collection !== undefined) {
            const collection = metadata.collection;
            if (collection === null || typeof collection !== 'object' || Array.isArray(collection)) throw new Error('Invalid metadata collection');
            const fields = collection as Record<string, unknown>;
            if ((fields.name !== null && typeof fields.name !== 'string') || typeof fields.icon !== 'string') throw new Error('Invalid metadata collection');
        }
        if (controller.signal.aborted) throw new Error('Metadata request cancelled');
        return metadata as NftMetadata;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
    }
});
