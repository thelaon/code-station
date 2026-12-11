/* Browser-WASI temporary-file adaptation of musl's create/unlink/fdopen pattern.
 * Uses the application's existing /tmp mount and quota-accounted descriptors. */
#define _POSIX_C_SOURCE 200809L
#include <stdio.h>
#include <stdint.h>
#include <limits.h>
#include <string.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/stat.h>
#include <wasi/api.h>

#define CQ_TEMP_TRIES 100
static uint64_t serial;

static int temp_name(char name[L_tmpnam])
{
    static const char hex[]="0123456789abcdef";
    unsigned char random[8];
    uint64_t n;
    unsigned i;
    if (serial==UINT64_MAX) { errno=EEXIST; return -1; }
    if (__wasi_random_get(random,sizeof random)) { errno=EIO; return -1; }
    n=++serial;
    memcpy(name,"/tmp/cq-",8);
    for (i=0;i<16;i++) name[8+i]=hex[(n>>(60-4*i))&15];
    for (i=0;i<8;i++) {
        name[24+2*i]=hex[random[i]>>4];
        name[25+2*i]=hex[random[i]&15];
    }
    name[40]=0;
    return 0;
}

__attribute__((weak)) FILE *tmpfile(void)
{
    char name[L_tmpnam];
    int fd,err;
    unsigned tries;
    FILE *f;
    for (tries=0;tries<CQ_TEMP_TRIES;tries++) {
        if (temp_name(name)) return NULL;
        fd=open(name,O_RDWR|O_CREAT|O_EXCL,0600);
        if (fd<0) {
            if (errno==EEXIST) continue;
            return NULL;
        }
        if (unlink(name)) { err=errno;close(fd);errno=err;return NULL; }
        f=fdopen(fd,"w+b");
        if (!f) { err=errno;close(fd);errno=err; }
        return f;
    }
    errno=EEXIST;
    return NULL;
}

__attribute__((weak)) char *tmpnam(char *buf)
{
    static char internal[L_tmpnam];
    char name[L_tmpnam];
    struct stat st;
    unsigned tries;
    for (tries=0;tries<CQ_TEMP_TRIES;tries++) {
        if (temp_name(name)) return NULL;
        if (!lstat(name,&st)) continue;
        if (errno!=ENOENT) return NULL;
        return strcpy(buf?buf:internal,name);
    }
    errno=EEXIST;
    return NULL;
}

extern __typeof(tmpfile) tmpfile64 __attribute__((weak,alias("tmpfile")));
