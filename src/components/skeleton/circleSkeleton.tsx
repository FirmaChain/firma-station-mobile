import { BgColor } from '@/constants/theme';
import { View } from 'react-native';

import SkeletonBox from './skeletonBox';

interface IProps {
    size: number;
    marginBottom: number;
    bgColor?: string;
}

const CircleSkeleton = ({ size, marginBottom, bgColor = BgColor }: IProps) => {
    return (
        <View style={{ width: size, height: size, marginBottom: marginBottom }}>
            <SkeletonBox backgroundColor={bgColor} borderRadius={size / 2} />
        </View>
    );
};

export default CircleSkeleton;
