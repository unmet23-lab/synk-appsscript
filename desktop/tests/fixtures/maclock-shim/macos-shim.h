/*
 * 시험 전용: shortform-maclock.c를 macOS가 아닌 곳(리눅스 cc · clang)에서 -std=c99 -Wall -Wextra -Werror로 컴파일만 확인하는 심.
 * -include로 맨 먼저 읽힌다. 링크 · 실행은 하지 않는다(선언만 있고 구현은 없다).
 */
#ifndef SHORTFORM_MACLOCK_MACOS_SHIM_H
#define SHORTFORM_MACLOCK_MACOS_SHIM_H
#define _DEFAULT_SOURCE 1
#include <stdint.h>
#include <sys/types.h>
#include <sys/stat.h>
/* macOS struct stat의 st_flags 칸 자리(glibc에는 없어 정수 칸 하나로 대신한다) */
#define st_flags st_rdev
#define UF_IMMUTABLE 0x00000002u
#define F_FULLFSYNC 51
#define F_GETPATH 50
int fchflags(int fd, unsigned int flags);
#endif
