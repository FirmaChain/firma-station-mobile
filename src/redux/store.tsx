import AsyncStorage from '@react-native-async-storage/async-storage';
import { configureStore } from '@reduxjs/toolkit';
import { FLUSH, PAUSE, PERSIST, PURGE, REGISTER, REHYDRATE, persistReducer, persistStore } from 'redux-persist';
import { PersistedState } from 'redux-persist/es/types';

import { isSerializedPersistState, sanitizeStorage } from './persistSanitizer';
import reducers from './reducers';

const persistKey = 'persist:root';
const safeStorage = {
    ...AsyncStorage,
    getItem: async (key: string) => {
        if (key !== persistKey) return AsyncStorage.getItem(key);
        try {
            const value = await AsyncStorage.getItem(key);
            return value === null || isSerializedPersistState(value) ? value : null;
        } catch {
            return null;
        }
    }
};

const persistConfig = {
    key: 'root',
    version: 1,
    storage: safeStorage,
    whitelist: ['storage'],
    // Unversioned and current-version caches both pass through the same sanitizer.
    migrate: async (state: PersistedState) => ({
        storage: sanitizeStorage((state as unknown as { storage?: unknown } | undefined)?.storage),
        _persist: { version: 1, rehydrated: false }
    })
};

const persistedReducer = persistReducer(persistConfig, reducers);

const store = configureStore({
    reducer: persistedReducer,
    middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware({
            serializableCheck: { ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER] }
        })
});

const persistor = persistStore(store);
export { store, persistor };
