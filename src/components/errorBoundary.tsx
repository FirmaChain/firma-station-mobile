import React from 'react';
import { BgColor, WhiteColor } from '@/constants/theme';
import { Button, StyleSheet, Text, View } from 'react-native';

type Props = {
    children: React.ReactNode;
    onBack?: () => void;
    allowRetry?: boolean;
};

type State = { failed: boolean };

export default class ErrorBoundary extends React.Component<Props, State> {
    state: State = { failed: false };

    static getDerivedStateFromError(): State {
        return { failed: true };
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <View style={styles.container}>
                <Text style={styles.message}>Something went wrong.</Text>
                {this.props.allowRetry !== false && <Button title="Retry" onPress={() => this.setState({ failed: false })} />}
                {this.props.onBack && <Button title="Back" onPress={this.props.onBack} />}
            </View>
        );
    }
}

const styles = StyleSheet.create({
    container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: BgColor },
    message: { color: WhiteColor, marginBottom: 16 }
});
