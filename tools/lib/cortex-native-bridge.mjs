import bridge from './cortex-native-bridge.cjs';

export const {
  parseNativeMode, platformKey, defaultNativeBinDir, hashedBinaryName, verifyPinnedBinary,
  pruneOldNativeBinaries, runNativeCommand, normalizeParityOutput,
} = bridge;
