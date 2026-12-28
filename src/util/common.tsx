import { FirmaUtil } from '@firmachain/firma-js';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

export const wait = (timeout: number) => {
    return new Promise<void>((resolve) => setTimeout(() => resolve(), timeout));
};

export const waitForNextFrame = () => {
    return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
};

export const updateArray = (array: Array<any>, oldVal: any, newVal: any) => {
    const index = array.indexOf(oldVal);
    if (index !== -1) {
        array[index] = newVal;
    }
    return array;
};

export const convertNumber = (value: string | number | null | undefined) => {
    if (!Number(value)) return 0;
    return Number(value);
};

export const convertCurrent = (value: number | string) => {
    const val = value.toString().split('.');
    val[0] = val[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return val.join('.');
};

export const convertAmount = ({
    value,
    isUfct = true,
    point = 2,
    decimal = null
}: {
    value: string | number;
    isUfct?: boolean;
    point?: number;
    decimal?: number | null;
}) => {
    if (decimal === null) {
        if (isUfct) return convertCurrent(makeDecimalPoint(convertAmountByDecimal(value, 6), point));
        return convertCurrent(makeDecimalPoint(value, point));
    } else {
        return convertCurrent(makeDecimalPoint(convertAmountByDecimal(value, decimal), point));
    }
};

export const convertAmountByDecimal = (value: string | number, decimalPlaces: number): string => {
    if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 255) throw new Error('Invalid decimal count.');
    const valueStr = value.toString();
    if (decimalPlaces === 0) return valueStr;
    if (valueStr.length <= decimalPlaces) {
        return '0.' + '0'.repeat(decimalPlaces - valueStr.length) + valueStr;
    }

    const integerPart = valueStr.slice(0, valueStr.length - decimalPlaces);
    const decimalPart = valueStr.slice(valueStr.length - decimalPlaces);

    if (decimalPart === '') {
        return integerPart;
    }

    return integerPart + '.' + decimalPart;
};

// Accept unsigned plain decimals with digits on both sides of an optional decimal point.
export const convertAmountByDecimalToTx = (value: string | number, decimal: number): string => {
    if (!Number.isInteger(decimal) || decimal < 0 || decimal > 255) throw new Error('Invalid decimal count.');
    if (typeof value === 'number' && (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(value * 10 ** decimal))) {
        throw new Error('Numeric amount is unsafe; use a decimal string.');
    }
    const amount = String(value);
    if (!/^\d+(?:\.\d+)?$/.test(amount)) throw new Error('Invalid amount.');
    const [integer, fraction = ''] = amount.split('.');
    if (fraction.length > decimal) throw new Error(`The amount has more decimal places than allowed (${decimal})`);
    return (integer + fraction.padEnd(decimal, '0')).replace(/^0+/, '') || '0';
};

export const sumIntegerStrings = (values: string[]): string =>
    values.reduce((sum, value) => sum + BigInt(value), BigInt(0)).toString();

export const convertToFctNumberForInput = (value: number | string) => {
    return makeDecimalPoint(convertToFctNumber(value), 6);
};

export const convertToFctNumber = (value: string | number) => {
    return convertNumber(FirmaUtil.getFCTStringFromUFCT(Number(value)));
};

export const createOrdinal = (value: number) => {
    const number = String(value);
    const length = number.length;
    const end = number.substring(length - 1);
    const teen = length > 1 && number.substring(length - 2, length - 1) === '1';
    let ordinal = 'th';

    if (end === '1' && !teen) {
        ordinal = 'st';
    } else if (end === '2' && !teen) {
        ordinal = 'nd';
    } else if (end === '3' && !teen) {
        ordinal = 'rd';
    }
    return ordinal;
};

export const makeDecimalPoint = (value: string | number, point: number = 2) => {
    if (value === undefined) return '0';
    const text = String(value);
    if (!/^-?\d+(?:\.\d+)?$/.test(text)) return Number(convertNumber(value)).toFixed(point);
    const [integer, fraction = ''] = text.split('.');
    return point === 0 ? integer : `${integer}.${fraction.slice(0, point).padEnd(point, '0')}`;
};

export const handleDecimalPointLimit = (value: string) => {
    const val = value.toString().split('.');

    if (val[1] === undefined) val[1] = '0';
    if (val[1].length > 6) {
        val[1] = val[1].substring(0, 6);
        const result = val[0] + '.' + val[1];
        return result;
    }
    return value;
};

export const convertTime = (time: string | number | Date, fulltime: boolean, addTime?: boolean) => {
    if (time === undefined) return '';

    const GMT = getGMT();
    const format = fulltime || addTime ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD';
    const result = dayjs.utc(time).local().format(format);

    return fulltime ? `${result} (${GMT})` : result;
};

export const convertTimerText = (time: string) => {
    if (time === '') return { diff: 0, time: '00:00:00' };
    const now = new Date();
    const diff = new Date(time).getTime() - now.getTime();

    let diffHour = Math.floor((diff / (1000 * 60 * 60)) % 24);
    let diffMin = Math.floor((diff / (1000 * 60)) % 60);
    let diffSec = Math.floor((diff / 1000) % 60);

    diffHour = diffHour === -1 ? 0 : diffHour;
    diffMin = diffMin === -1 ? 0 : diffMin;
    diffSec = diffSec === -1 ? 0 : diffSec;

    let timeResult = '00:00:00';
    if (diff >= 0) {
        timeResult = `${('00' + diffHour).slice(-2)}:${('00' + diffMin).slice(-2)}:${('00' + diffSec).slice(-2)}`;
    }

    return {
        diff: diff,
        time: timeResult
    };
};

export const getGMT = () => {
    const date = new Date();
    const offset = date.getTimezoneOffset();
    const GMT = offset / 60 < 0 ? '+' + Math.abs(offset / 60) : (offset / 60) * -1;

    return 'GMT' + GMT;
};

export const createDecimalPoint = (value: number) => {
    if (value < 10) {
        return 6;
    } else if (value < 100) {
        return 5;
    } else if (value < 1000) {
        return 4;
    } else if (value < 10000) {
        return 3;
    } else if (value < 100000) {
        return 2;
    } else if (value < 1000000) {
        return 1;
    }
    return 0;
};

export const convertPercentage = (value: string | number) => {
    const percent = convertNumber(value) * 100;

    let result = convertCurrent(makeDecimalPoint(percent));
    if (percent >= 1e3 && percent < 1e6) {
        result = convertCurrent(makeDecimalPoint(percent / 1e3)) + 'K';
    } else if (percent >= 1e6 && percent < 1e9) {
        result = convertCurrent(makeDecimalPoint(percent / 1e6)) + 'M';
    } else if (percent >= 1e9 && percent < 1e12) {
        result = convertCurrent(makeDecimalPoint(percent / 1e9)) + 'B';
    } else if (percent >= 1e12 && percent < 1e15) {
        result = convertCurrent(makeDecimalPoint(percent / 1e12)) + 'T';
    } else if (percent >= 1e15 && percent < 1e18) {
        result = convertCurrent(makeDecimalPoint(percent / 1e15)) + 'q';
    } else if (percent >= 1e18) {
        result = convertCurrent(makeDecimalPoint(percent / 1e18)) + 'Q';
    }

    return result;
};

export const convertDelegateAmount = (amount: number) => {
    if (amount >= 10000) {
        return convertAmount({ value: amount, point: 2 });
    }
    if (amount >= 1000) {
        return convertAmount({ value: amount, point: 3 });
    }
    if (amount >= 100) {
        return convertAmount({ value: amount, point: 4 });
    }
    if (amount >= 10) {
        return convertAmount({ value: amount, point: 5 });
    }
    if (amount >= 0) {
        return convertAmount({ value: amount, point: 6 });
    }
};

export const resizeFontSize = (amount: number, reference: number, initSize: number) => {
    let fontSize = initSize;
    if (amount >= reference) fontSize = initSize - 2;
    if (amount >= reference * 10) fontSize = initSize - 3;
    if (amount >= reference * 100) fontSize = initSize - 4;
    if (amount >= reference * 1000) fontSize = initSize - 5;
    return fontSize;
};

export const getTimeStamp = () => {
    return Math.round(new Date().getTime() / 1000).toString();
};

export const compareBigIntDesc = (left: string, right: string) => {
    const l = BigInt(left);
    const r = BigInt(right);
    if (r > l) return 1;
    if (r < l) return -1;
    return 0;
};
