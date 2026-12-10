/* 시험 전용 macOS <CommonCrypto/CommonDigest.h> 심(컴파일 확인용 선언만) */
#ifndef SHORTFORM_MACLOCK_SHIM_COMMONDIGEST_H
#define SHORTFORM_MACLOCK_SHIM_COMMONDIGEST_H
#include <stdint.h>
#define CC_SHA256_DIGEST_LENGTH 32
typedef uint32_t CC_LONG;
typedef struct { uint32_t count[2]; uint32_t hash[8]; uint32_t wbuf[16]; } CC_SHA256_CTX;
int CC_SHA256_Init(CC_SHA256_CTX *c);
int CC_SHA256_Update(CC_SHA256_CTX *c, const void *data, CC_LONG len);
int CC_SHA256_Final(unsigned char *md, CC_SHA256_CTX *c);
#endif
