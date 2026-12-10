/* 시험 전용 macOS <sys/attr.h> 심(컴파일 확인용 선언만) */
#ifndef SHORTFORM_MACLOCK_SHIM_SYS_ATTR_H
#define SHORTFORM_MACLOCK_SHIM_SYS_ATTR_H
#include <stdint.h>
#include <stddef.h>
struct attrlist {
  unsigned short bitmapcount;
  uint16_t reserved;
  uint32_t commonattr;
  uint32_t volattr;
  uint32_t dirattr;
  uint32_t fileattr;
  uint32_t forkattr;
};
#define ATTR_BIT_MAP_COUNT 5
#define ATTR_VOL_INFO 0x80000000u
#define ATTR_VOL_CAPABILITIES 0x00020000u
#define VOL_CAPABILITIES_FORMAT 0
#define VOL_CAPABILITIES_INTERFACES 1
#define VOL_CAP_FMT_NO_IMMUTABLE_FILES 0x00200000u
typedef uint32_t vol_capabilities_set_t[4];
typedef struct {
  vol_capabilities_set_t capabilities;
  vol_capabilities_set_t valid;
} vol_capabilities_attr_t;
int fgetattrlist(int fd, struct attrlist *al, void *buf, size_t size, unsigned int options);
int getattrlist(const char *path, struct attrlist *al, void *buf, size_t size, unsigned int options);
#endif
