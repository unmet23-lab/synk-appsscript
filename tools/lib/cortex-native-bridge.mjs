import bridge from './cortex-native-bridge.cjs';

export const {
  timeNextWalCommit, parseNativeMode, platformKey, defaultNativeBinDir, hashedBinaryName, verifyPinnedBinary,
  pruneOldNativeBinaries, prepareWalProcess, runNativeCommand, runNativeCommandSync, normalizeParityOutput, nativeResult,
  openIsolationStream, getNativeUsageStats, verifyForCommand, resolveWalTelemetryDir, recordWalTelemetry, staleScan, retiredPathsScan, docGraphScan, repoInventory, marketingScan, reviewBundles,
} = bridge;
