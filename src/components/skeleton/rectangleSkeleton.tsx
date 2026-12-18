import { BgColor } from '@/constants/theme';
import { View } from 'react-native';

import SkeletonBox from './skeletonBox';

interface IProps {
    width: number | string;
    height: number | string;
    marginBottom?: number;
    bgColor?: string;
}

const RectangleSkeleton = ({ width, height, marginBottom = 0, bgColor = BgColor }: IProps) => {
    return (
        <View style={{ width: width, height: height, marginBottom: marginBottom }}>
            <SkeletonBox backgroundColor={bgColor} />
        </View>
    );
};

export default RectangleSkeleton;
