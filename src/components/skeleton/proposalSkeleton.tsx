import { Fragment } from 'react';
import { BoxColor } from '@/constants/theme';
import { StyleSheet, View } from 'react-native';

import SkeletonBox from './skeletonBox';

interface IProps {
    volumes: number;
}

const ProposalSkeleton = ({ volumes }: IProps) => {
    const skeleton = Array.from({ length: volumes });
    return (
        <Fragment>
            {skeleton.map((item, index) => {
                return (
                    <View key={index} style={styles.item}>
                        <SkeletonBox style={StyleSheet.absoluteFill} backgroundColor={BoxColor} borderRadius={4} />
                    </View>
                );
            })}
        </Fragment>
    );
};

const styles = StyleSheet.create({
    item: {
        height: 130,
        paddingHorizontal: 20,
        paddingTop: 22,
        paddingBottom: 26,
        backgroundColor: BoxColor,
        borderRadius: 8,
        overflow: 'hidden',
        marginBottom: 12
    }
});

export default ProposalSkeleton;
