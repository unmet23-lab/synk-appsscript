import bridge from './cortex-native-bridge.cjs';

export const {
  timeNextWalCommit, parseNativeMode, platformKey, defaultNativeBinDir, hashedBinaryName, verifyPinnedBinary,
  pruneOldNativeBinaries, prepareWalProcess, runNativeCommand, runNativeCommandSync, normalizeParityOutput, nativeResult,
  openIsolationStream, getNativeUsageStats, verifyForCommand, resolveWalTelemetryDir, recordWalTelemetry,
  staleScan, retiredPathsScan, docGraphScan, repoInventory, reviewBundles,
} = bridge;

// Keep the same row decoder and fallback for the single modes and "both".
export const marketingScan = bridge.marketingScan;
