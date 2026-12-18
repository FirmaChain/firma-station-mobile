import { Fragment } from 'react';
import { BoxColor, Lato, TextDarkGrayColor } from '@/constants/theme';
import { getGMT } from '@/util/common';
import { StyleSheet, Text, View } from 'react-native';

import SkeletonBox from './skeletonBox';

const RecentHistorySkeleton = () => {
    const skeleton = () => {
        return (
            <View style={styles.placeholder}>
                <SkeletonBox style={styles.bar} backgroundColor={BoxColor} borderRadius={4} />
            </View>
        );
    };

    return (
        <Fragment>
            <View
                style={[
                    styles.wrapperH,
                    styles.wrapper,
                    { justifyContent: 'flex-start', alignItems: 'flex-start', paddingTop: 18, flex: 3 }
                ]}
            >
                <View style={[styles.historyWrapper, { flex: 1 }]}>
                    <Text style={[styles.contentTitle, { fontSize: 14 }]}>Block</Text>
                    {skeleton()}
                </View>
                <View style={[styles.historyWrapper, { flex: 1.5 }]}>
                    <Text style={[styles.contentTitle, { fontSize: 14 }]}>Type</Text>
                    {skeleton()}
                </View>
            </View>
            <View style={[styles.wrapperH, styles.wrapper, { justifyContent: 'flex-start', alignItems: 'flex-start', flex: 3 }]}>
                <View style={[styles.historyWrapper, { flex: 1 }]}>
                    <Text style={[styles.contentTitle, { fontSize: 14 }]}>Result</Text>

                    {skeleton()}
                </View>
                <View style={[styles.historyWrapper, { flex: 1.5 }]}>
                    <Text style={[styles.contentTitle, { fontSize: 14 }]}>{'Time (' + getGMT() + ')'}</Text>
                    {skeleton()}
                </View>
            </View>

            <View style={[styles.wrapper, { paddingBottom: 0 }]}>
                <View style={styles.historyWrapper}>
                    <Text style={[styles.contentTitle, { fontSize: 14 }]}>Hash</Text>
                    {skeleton()}
                </View>
            </View>
        </Fragment>
    );
};

const styles = StyleSheet.create({
    placeholder: {
        width: '100%',
        marginTop: 6,
        paddingVertical: 5
    },
    bar: {
        height: 14
    },
    historyWrapper: {
        flex: 1,
        justifyContent: 'space-between',
        alignItems: 'flex-start'
    },
    wrapperH: {
        flexDirection: 'row'
    },
    wrapper: {
        paddingBottom: 20
    },
    contentTitle: {
        fontFamily: Lato,
        fontSize: 14,
        fontWeight: 'normal',
        color: TextDarkGrayColor
    }
});

export default RecentHistorySkeleton;
