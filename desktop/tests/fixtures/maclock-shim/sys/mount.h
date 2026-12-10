/* 시험 전용 macOS <sys/mount.h> 심(statfs.f_mntonname만) */
#ifndef SHORTFORM_MACLOCK_SHIM_SYS_MOUNT_H
#define SHORTFORM_MACLOCK_SHIM_SYS_MOUNT_H
struct statfs {
  char f_mntonname[1024];
};
int fstatfs(int fd, struct statfs *buf);
#endif
