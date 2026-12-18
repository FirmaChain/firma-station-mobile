import { BoxColor } from '@/constants/theme';
import { StyleSheet, View } from 'react-native';

import SkeletonBox from './skeletonBox';

interface IProps {
    size: number;
}

const DappsSkeleton = ({ size }: IProps) => {
    return (
        <View style={styles.contentWrap}>
            <View style={{ paddingHorizontal: 10, height: size - 20 }}>
                <SkeletonBox backgroundColor={BoxColor} />
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    contentWrap: {
        width: '50%',
        flexShrink: 0,
        marginBottom: 52
    }
});

export default DappsSkeleton;
