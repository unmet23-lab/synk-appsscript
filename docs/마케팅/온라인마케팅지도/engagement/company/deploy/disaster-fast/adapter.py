"""Optional Linux gzip adapter for the assembled host helper."""
import gzip
import io
import sys
from contextlib import contextmanager
from pathlib import Path
try:
    import ctypes
except ImportError:
    ctypes = None


def open_native_library(expected_sha256):
    """Load a sealed Linux snapshot of the hash-checked bytes from the build sibling."""
    if ctypes is None or not sys.platform.startswith("linux") or not globals().get("__file__"):
        return None
    candidate = Path(__file__).resolve().with_name("libsynk_disaster_gzip.so")
    try:
        import fcntl
        fd = os.open(candidate, os.O_RDONLY | os.O_CLOEXEC | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "rb") as binary:
            info = os.fstat(binary.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_size != NATIVE_LIBRARY_SIZE:
                return None
            image = binary.read(NATIVE_LIBRARY_SIZE + 1)
            if len(image) != NATIVE_LIBRARY_SIZE or hashlib.sha256(image).hexdigest() != expected_sha256:
                return None
        flags = os.MFD_CLOEXEC | os.MFD_ALLOW_SEALING
        with os.fdopen(os.memfd_create(candidate.name, flags), "w+b") as snapshot:
            snapshot.write(image)
            snapshot.flush()
            seals = fcntl.F_SEAL_SEAL | fcntl.F_SEAL_WRITE | fcntl.F_SEAL_GROW | fcntl.F_SEAL_SHRINK
            fcntl.fcntl(snapshot, fcntl.F_ADD_SEALS, seals)
            library = ctypes.CDLL("/proc/self/fd/" + str(snapshot.fileno()))
        library.dr_abi_version.argtypes = []
        library.dr_abi_version.restype = ctypes.c_uint32
        if library.dr_abi_version() != 1:
            return None
        library.dr_open.argtypes = [ctypes.c_int]
        library.dr_open.restype = ctypes.c_void_p
        library.dr_read.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]
        library.dr_read.restype = ctypes.c_int64
        library.dr_seek.argtypes = [ctypes.c_void_p, ctypes.c_uint64]
        library.dr_seek.restype = ctypes.c_int64
        library.dr_close.argtypes = [ctypes.c_void_p]
        library.dr_close.restype = None
        return library
    except (OSError, AttributeError, ImportError):
        return None


class NativeGzipStream(io.RawIOBase):
    """Use the original Python decoder from the last delivered byte if the fast codec rejects input."""

    def __init__(self, path, library):
        super().__init__()
        self.library = library
        self.handle = None
        self.standard = None
        self.position = 0
        self.source = open(path, "rb")
        try:
            self.handle = library.dr_open(self.source.fileno())
            if not self.handle:
                self.standard_reader()
        except BaseException:
            self.close()
            raise

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.position

    def release_native(self):
        if self.handle:
            self.library.dr_close(self.handle)
            self.handle = None

    def standard_reader(self):
        if self.standard is None:
            self.release_native()
            self.source.seek(0)
            self.standard = gzip.GzipFile(fileobj=self.source, mode="rb")
            self.standard.seek(self.position)
        return self.standard

    def readinto(self, buffer):
        if not buffer:
            return 0
        if self.handle:
            memory = (ctypes.c_ubyte * len(buffer)).from_buffer(buffer)
            count = self.library.dr_read(self.handle, memory, len(buffer))
            if count >= 0:
                self.position += count
                return count
        count = self.standard_reader().readinto(buffer)
        self.position += count
        return count

    def seek(self, offset, whence=os.SEEK_SET):
        if whence == os.SEEK_CUR:
            offset += self.position
        elif whence != os.SEEK_SET:
            self.position = self.standard_reader().seek(offset, whence)
            return self.position
        offset = max(offset, 0)
        if self.handle and offset <= (1 << 63) - 1:
            result = self.library.dr_seek(self.handle, offset)
            if result >= 0:
                self.position = result
                return result
        self.position = self.standard_reader().seek(offset)
        return self.position

    def close(self):
        try:
            self.release_native()
            if self.standard is not None:
                self.standard.close()
            if getattr(self, "source", None) is not None:
                self.source.close()
        finally:
            super().close()


@contextmanager
def opened_gzip_archive(path, library):
    with io.BufferedReader(NativeGzipStream(path, library), buffer_size=128 * 1024) as stream:
        with tarfile.open(fileobj=stream, mode="r:") as archive:
            yield archive


def choose_gzip_reader(expected_sha256):
    library = open_native_library(expected_sha256)
    if library is None:
        return tarfile.open
    return lambda path, mode: opened_gzip_archive(path, library)
