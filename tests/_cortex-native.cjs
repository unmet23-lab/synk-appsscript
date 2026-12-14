'use strict';

const bridge = require('../tools/lib/cortex-native-bridge.cjs');
const pin = bridge.verifyPinnedBinary();
// 자동 모드의 미설치만 제외한다. 잘못된 핀이나 설치 파일 손상은 시험에서 드러나야 한다.
const missing = pin.reason === 'BINARY_NOT_FOUND' || pin.reason === 'PIN_NOT_CONFIGURED';
const native = { skip: !pin.available && missing && bridge.parseNativeMode() === 'auto' && pin.reason };

module.exports = { pin, native };
