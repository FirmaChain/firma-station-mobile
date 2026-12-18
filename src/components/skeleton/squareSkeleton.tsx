import { BgColor } from '@/constants/theme';
import { View } from 'react-native';

import SkeletonBox from './skeletonBox';

interface IProps {
    size: number;
    marginBottom: number;
    bgColor?: string;
    borderRadius?: number;
}

const SquareSkeleton = ({ size, marginBottom, bgColor = BgColor, borderRadius = 8 }: IProps) => {
    return (
        <View style={{ width: size, height: size, marginBottom: marginBottom }}>
            <SkeletonBox backgroundColor={bgColor} borderRadius={borderRadius} />
        </View>
    );
};

export default SquareSkeleton;
