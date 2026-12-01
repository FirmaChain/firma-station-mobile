export const createReadQueue = (concurrency = 6) => {
    if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('Concurrency must be a positive integer');
    let active = 0;
    const pending: Array<() => void> = [];
    const next = () => {
        while (active < concurrency && pending.length > 0) {
            active++;
            pending.shift()?.();
        }
    };
    return <T>(task: () => Promise<T>): Promise<T> => new Promise((resolve, reject) => {
        pending.push(() => {
            Promise.resolve().then(task).then(resolve, reject).finally(() => {
                active--;
                next();
            });
        });
        next();
    });
};

export const readQueue = createReadQueue();
