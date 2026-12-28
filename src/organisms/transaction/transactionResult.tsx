import { CHAIN_NETWORK } from '@/../config';
import { BgColor, Lato, PointLightColor, TextAddressColor, TextColor, TextGrayColor, TextWarnColor } from '@/constants/theme';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import Button from '@/components/button/button';
import { FailCircle, SuccessCircle } from '@/components/icon/icon';

import { IResultState } from '.';

interface IProps {
    status: 'confirmed' | 'failed' | 'unknown';
    result: IResultState;
    network: string;
    handleExplorer: (uri: string) => void;
    handleBack: () => void;
}

const TransactionResult = ({ status, result, network, handleExplorer, handleBack }: IProps) => {
    const isSignature = result.code === 1 && result.result === 'Signature is completed.';
    const isSuccess = status === 'confirmed';
    const hasHash = isSuccess && !isSignature && !!result.result;
    const resultText =
        status === 'unknown'
            ? 'Transaction Status Unknown'
            : status === 'failed'
              ? 'Transaction Failed'
              : isSignature
                ? 'Sign Success'
                : 'Transaction Success';

    return (
        <View style={styles.container}>
            <View style={[styles.resultBox, { flex: 1, justifyContent: 'center', alignItems: 'center' }]}>
                {!isSuccess ? <FailCircle size={45} color={TextWarnColor} /> : <SuccessCircle size={45} color={PointLightColor} />}
                <Text style={[styles.result, { color: !isSuccess ? TextWarnColor : PointLightColor }]}>{resultText}</Text>
                {status === 'unknown' && (
                    <Text style={styles.hash}>The transaction may have been broadcast. Check the explorer before retrying.</Text>
                )}
                <View style={styles.resultWrapper}>
                    {hasHash && <Text style={[styles.hash, { color: TextGrayColor }]}>HASH: </Text>}
                    <TouchableOpacity
                        disabled={!hasHash}
                        onPress={() => handleExplorer(CHAIN_NETWORK[network].EXPLORER + '/transactions/' + result.result)}
                    >
                        <Text
                            numberOfLines={!isSuccess ? 10 : 1}
                            ellipsizeMode={'middle'}
                            style={[styles.hash, { color: hasHash ? TextAddressColor : TextColor, paddingHorizontal: 5 }]}
                        >
                            {result.result}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
            <View style={[styles.resultBox, { justifyContent: 'flex-end' }]}>
                <Button title={'OK'} active={true} onPressEvent={handleBack} />
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        alignItems: 'center',
        backgroundColor: BgColor,
        paddingHorizontal: 20
    },
    resultBox: {
        width: '100%'
    },
    resultWrapper: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 20
    },
    result: {
        fontFamily: Lato,
        fontSize: 22,
        fontWeight: '600',
        textAlign: 'center',
        color: PointLightColor,
        paddingTop: 10,
        paddingBottom: 20
    },
    hash: {
        fontFamily: Lato,
        fontSize: 14,
        textAlign: 'center',
        paddingBottom: 20
    }
});

export default TransactionResult;
