import wal from './win32-wal-legacy.cjs';

export const {
  commitWithWal, recoverOrRollbackWal, isolateFile, applyInheritedDacl,
  acquireWalLock, releaseWalLock, protectRunDir, daclOnlyOwner, fsyncDir,
  bridgeSpec, bridgeManifestOk, compileBridgeBytes, SimulatedCrash, walDirFor,
} = wal;
export default wal;
