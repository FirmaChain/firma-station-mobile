import { View } from 'react-native';

import SkeletonBox from './skeletonBox';

interface IProps {
    width?: number | string;
    height: number;
}

const TextSkeleton = ({ width = '100%', height }: IProps) => {
    return (
        <View style={{ width: '100%', height: height, alignItems: 'center' }}>
            <SkeletonBox style={{ width, height }} borderRadius={4} />
        </View>
    );
};

export default TextSkeleton;
