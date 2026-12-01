import Router from '@/navigators/router';
import { persistor, store } from '@/redux/store';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';

import ErrorBoundary from '@/components/errorBoundary';
import NotificationBootstrap from '@/components/notifications/notificationBootstrap';

export default function App() {
    return (
        <ErrorBoundary>
        <SafeAreaProvider>
            <Provider store={store}>
                <PersistGate persistor={persistor}>
                    <NotificationBootstrap>
                        <StatusBar animated barStyle="light-content" />
                        <Router />
                    </NotificationBootstrap>
                </PersistGate>
            </Provider>
        </SafeAreaProvider>
        </ErrorBoundary>
    );
}
