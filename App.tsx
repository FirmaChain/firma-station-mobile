import Router from '@/navigators/router';
import { persistor, store } from '@/redux/store';
import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';

import ErrorBoundary from '@/components/errorBoundary';
import NotificationBootstrap from '@/components/notifications/notificationBootstrap';

export default function App() {
    return (
        <ErrorBoundary>
            <GestureHandlerRootView style={styles.root}>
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
            </GestureHandlerRootView>
        </ErrorBoundary>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1
    }
});
