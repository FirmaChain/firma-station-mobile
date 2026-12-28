import React, { useEffect, useRef, useState } from 'react';
import { CHAIN_NETWORK } from '@/../config';
import { TRANSACTION_TYPE } from '@/constants/common';
import { BgColor } from '@/constants/theme';
import { Screens, StackParamList } from '@/navigators/appRoutes';
import { useAppSelector } from '@/redux/hooks';
import { store } from '@/redux/store';
import ConnectClient from '@/util/connectClient';
import {
    delegate,
    grant,
    recoverWallet,
    redelegate,
    revoke,
    sendCW20,
    sendCW721NFT,
    sendFCT,
    sendIBC,
    sendToken,
    undelegate,
    voting,
    withdrawAllRewards,
    withdrawRewards
} from '@/util/firma';
import { getRecoverValue } from '@/util/wallet';
import { useNavigation, useRoute } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';

import ViewContainer from '@/components/parts/containers/viewContainer';

import ProgressTransaction from './progressTransaction';
import TransactionResult from './transactionResult';

type ScreenNavgationProps = StackNavigationProp<StackParamList, Screens.Transaction>;

interface IProps {
    state: any;
}

export interface IResultState {
    code: number;
    result: any;
    type: string;
}

export type TransactionStatus = 'idle' | 'unlocking' | 'signing' | 'broadcasting' | 'confirmed' | 'failed' | 'unknown';
type TerminalStatus = 'confirmed' | 'failed' | 'unknown';
type Outcome = { status: TerminalStatus; result: IResultState };

// A route represents one user-approved execution, including across component remounts.
const executionKeys = new Set<string>();
const executions = new Map<string, Promise<Outcome>>();

const Transaction = ({ state }: IProps) => {
    const navigation: ScreenNavgationProps = useNavigation();

    const { name: walletName, address: walletAddress } = useAppSelector((state) => state.wallet);
    const { network } = useAppSelector((state) => state.storage);
    const route = useRoute();
    const [snapshot] = useState(() => ({ network, walletName, walletAddress, state }));
    const { network: executionNetwork } = snapshot;
    const inFlight = useRef(false);
    const [status, setStatus] = useState<TransactionStatus>('idle');
    const [transactionResult, setTransactionResult] = useState<IResultState>({ code: 0, result: '', type: state.type });

    useEffect(() => {
        let active = true;
        const executionKey = route.key;
        const executeTransaction = async (): Promise<Outcome> => {
            const { network: executionNetwork, walletName, walletAddress, state } = snapshot;
            const baseResult = { code: 0, result: '', type: state.type };
            let broadcasting = false;
            const updateStatus = (next: TransactionStatus) => {
                if (active) setStatus(next);
            };
            const verifyContext = () => {
                const current = store.getState();
                if (current.storage.network !== executionNetwork || current.wallet.address !== walletAddress) {
                    throw new Error('Network or wallet changed during transaction');
                }
            };
            const beginBroadcast = () => {
                verifyContext();
                broadcasting = true;
                updateStatus('broadcasting');
            };
            try {
                const connectClient = new ConnectClient(CHAIN_NETWORK[executionNetwork].RELAY_HOST);
                verifyContext();
                updateStatus('unlocking');
                const recoverValue = await getRecoverValue(walletName, state.password);
                if (recoverValue === null || recoverValue.trim() === '') throw new Error('Wallet recovery value is missing');
                updateStatus('signing');
                const wallet = await recoverWallet(recoverValue);
                if ((await wallet.getAddress()) !== walletAddress) throw new Error('Recovered wallet does not match the selected address');
                verifyContext();
                // Most SDK helpers combine signing and broadcasting in a single call.
                if (state.type !== TRANSACTION_TYPE.DAPP) beginBroadcast();
                switch (state.type) {
                    case TRANSACTION_TYPE.SEND: {
                        const sendResult = await sendFCT(recoverValue, state.targetAddress, state.amount, state.gas, state.memo);
                        return {
                            status: sendResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: sendResult.code,
                                result: sendResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.SEND_TOKEN: {
                        const sendTokenResult = await sendToken(
                            recoverValue,
                            state.targetAddress,
                            state.amount,
                            state.tokenId,
                            state.decimal,
                            state.gas,
                            state.memo
                        );
                        return {
                            status: sendTokenResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: sendTokenResult.code,
                                result: sendTokenResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.SEND_IBC: {
                        const sendIBCResult = await sendIBC(
                            recoverValue,
                            'transfer',
                            state.channel,
                            state.denom,
                            state.targetAddress,
                            state.amount,
                            state.decimal,
                            state.gas,
                            state.memo
                        );
                        return {
                            status: sendIBCResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: sendIBCResult.code,
                                result: sendIBCResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.DELEGATE: {
                        const delegateResult = await delegate(recoverValue, state.operatorAddressDst, state.amount, state.gas);
                        return {
                            status: delegateResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: delegateResult.code,
                                result: delegateResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.REDELEGATE: {
                        const redelegateResult = await redelegate(
                            recoverValue,
                            state.operatorAddressSrc,
                            state.operatorAddressDst,
                            state.amount,
                            state.gas,
                            state.validatorAddressList
                        );
                        return {
                            status: redelegateResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: redelegateResult.code,
                                result: redelegateResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.UNDELEGATE: {
                        const undelegateResult = await undelegate(recoverValue, state.operatorAddressDst, state.amount, state.gas);
                        return {
                            status: undelegateResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: undelegateResult.code,
                                result: undelegateResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.GRANT: {
                        const grantResult = await grant(recoverValue, state.validatorAddressList, state.maxTokens, state.gas);
                        return {
                            status: grantResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: grantResult.code,
                                result: grantResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.REVOKE: {
                        const revokeResult = await revoke(recoverValue, state.gas);
                        return {
                            status: revokeResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: revokeResult.code,
                                result: revokeResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.WITHDRAW: {
                        const withdrawResult = await withdrawRewards(recoverValue, state.operatorAddress, state.gas);
                        return {
                            status: withdrawResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: withdrawResult.code,
                                result: withdrawResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.WITHDRAW_ALL: {
                        const withdrawAllResult = await withdrawAllRewards(recoverValue, state.gas);
                        return {
                            status: withdrawAllResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: withdrawAllResult.code,
                                result: withdrawAllResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.VOTING: {
                        const votingResult = await voting(recoverValue, state.proposalId, state.votingOpt, state.gas);
                        return {
                            status: votingResult.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: votingResult.code,
                                result: votingResult.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.DAPP: {
                        const Wallet = wallet;
                        if ((await Wallet.getAddress()) !== walletAddress)
                            throw new Error('Recovered wallet does not match the selected address');
                        if (!state.data?.signParams || !state.data?.requestKey || !state.session) throw new Error('Invalid DApp request');
                        let rawData = '';

                        let code = 0;
                        let resultMessage = '';

                        if (connectClient.isDirectSign(state.data)) {
                            const { signature, txRaw } = await connectClient.getDirectSignRawData(Wallet, state.data);
                            const session = JSON.parse(state.session);

                            if (!(await connectClient.verifySign(session, state.data, signature)))
                                throw new Error('Signature verification failed');
                            {
                                if (state.data.qrType === 1) {
                                    verifyContext();
                                    await connectClient.approve(session, state.data, {
                                        address: walletAddress,
                                        chainId: state.chainId,
                                        rawData: rawData
                                    });

                                    beginBroadcast();
                                    rawData = await connectClient.broadcast(Wallet, txRaw);
                                } else {
                                    beginBroadcast();
                                    rawData = await connectClient.broadcast(Wallet, txRaw);

                                    await connectClient.approve(JSON.parse(state.session), state.data, {
                                        address: walletAddress,
                                        chainId: state.chainId,
                                        rawData: rawData
                                    });
                                }
                                const broadcastResult = JSON.parse(rawData, (_, value) => {
                                    if (typeof value === 'string' && /^\d{16,}$/.test(value)) {
                                        return BigInt(value);
                                    }
                                    return value;
                                });
                                code = broadcastResult.code ?? 0;
                                resultMessage = broadcastResult.transactionHash;
                            }
                        } else {
                            rawData = await connectClient.getArbitarySignRawData(Wallet, state.data);
                            code = 1;
                            resultMessage = 'Signature is completed.';

                            verifyContext();
                            await connectClient.approve(JSON.parse(state.session), state.data, {
                                address: walletAddress,
                                chainId: state.chainId,
                                rawData: rawData
                            });
                        }

                        return {
                            status: code === 0 || (code === 1 && resultMessage === 'Signature is completed.') ? 'confirmed' : 'failed',
                            result: { ...baseResult, code, result: resultMessage }
                        };
                    }
                    case TRANSACTION_TYPE.SEND_CW20: {
                        const sendCW20Result = await sendCW20(
                            recoverValue,
                            state.targetAddress,
                            state.amount,
                            state.gas,
                            state.contractAddress,
                            state.memo
                        );
                        return {
                            status: sendCW20Result.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: sendCW20Result.code,
                                result: sendCW20Result.transactionHash
                            }
                        };
                    }
                    case TRANSACTION_TYPE.SEND_CW721: {
                        const sendCW721Result = await sendCW721NFT(
                            recoverValue,
                            state.targetAddress,
                            state.tokenId,
                            state.gas,
                            state.contractAddress,
                            state.memo
                        );
                        return {
                            status: sendCW721Result.code === 0 ? 'confirmed' : 'failed',
                            result: {
                                ...baseResult,
                                code: sendCW721Result.code,
                                result: sendCW721Result.transactionHash
                            }
                        };
                    }
                    default:
                        throw new Error('Unsupported transaction type');
                }
            } catch (error) {
                // Once a broadcast starts, a transport failure cannot establish its outcome.
                const message = String(error);
                const transportError = /timeout|timed out|network|fetch|connection|socket|econn|abort|offline/i.test(message);
                return {
                    status: broadcasting && transportError ? 'unknown' : 'failed',
                    result: { ...baseResult, code: -1, result: message }
                };
            }
        };

        let execution = executions.get(executionKey);
        if (!execution && !inFlight.current && !executionKeys.has(executionKey)) {
            inFlight.current = true;
            executionKeys.add(executionKey);
            execution = executeTransaction();
            executions.set(executionKey, execution);
        }
        if (execution) {
            execution.then((outcome) => {
                if (active) {
                    setTransactionResult(outcome.result);
                    setStatus(outcome.status);
                }
            });
        } else {
            setTransactionResult({
                code: -1,
                result: 'Transaction outcome is unavailable. Check the explorer before retrying.',
                type: snapshot.state.type
            });
            setStatus('unknown');
        }
        return () => {
            active = false;
        };
    }, [route.key, snapshot]);

    const handleMoveToWeb = (uri: string) => {
        navigation.navigate(Screens.WebScreen, { uri: uri });
    };

    const handleBack = () => {
        switch (state.type) {
            case TRANSACTION_TYPE.SEND:
            case TRANSACTION_TYPE.SEND_TOKEN:
            case TRANSACTION_TYPE.SEND_IBC:
                navigation.reset({ routes: [{ name: Screens.Home }] });
                break;
            case TRANSACTION_TYPE.DELEGATE:
            case TRANSACTION_TYPE.REDELEGATE:
            case TRANSACTION_TYPE.UNDELEGATE:
                navigation.pop(2);
                break;
            case TRANSACTION_TYPE.GRANT:
            case TRANSACTION_TYPE.REVOKE:
                navigation.pop(2);
                break;
            case TRANSACTION_TYPE.SEND_CW20:
            case TRANSACTION_TYPE.SEND_CW721:
                navigation.navigate(Screens.DappDetail);
                break;
            default:
                navigation.goBack();
                break;
        }
    };

    return (
        <ViewContainer full={true} bgColor={BgColor}>
            {status === 'confirmed' || status === 'failed' || status === 'unknown' ? (
                <TransactionResult
                    status={status}
                    result={transactionResult}
                    network={executionNetwork}
                    handleExplorer={handleMoveToWeb}
                    handleBack={handleBack}
                />
            ) : (
                <ProgressTransaction />
            )}
        </ViewContainer>
    );
};

export default Transaction;
