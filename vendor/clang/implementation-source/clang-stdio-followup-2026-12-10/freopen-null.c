#define _GNU_SOURCE
#include <errno.h>
#include <string.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/stat.h>
#define hidden __attribute__((visibility("hidden")))
#include "stdio_impl.h"

/* Only NULL-name regular-file mode changes are local policy. Named reopen stays upstream. */
extern FILE *__real_freopen(const char *restrict,const char *restrict,FILE *restrict);
FILE *__wrap_freopen(const char *restrict name,const char *restrict mode,FILE *restrict f)
{
    if (name) return __real_freopen(name,mode,f);
    struct stat st;
    int saved,fl;
    if (!*mode || (*mode!='r' && *mode!='w' && *mode!='a')) {errno=EINVAL;goto fail;}
    if (strchr(mode,'x')) {errno=EEXIST;goto fail;}
    if (fflush(f)==EOF) goto fail;
    if (fstat(f->fd,&st)<0) goto fail;
    if (!S_ISREG(st.st_mode)) {errno=ENOTSUP;goto fail;}
    fl=__fmodeflags(mode);
    if (fcntl(f->fd,F_SETFL,fl&O_APPEND)<0) goto fail;
    if (*mode=='w' && ftruncate(f->fd,0)<0) goto fail;
    if (fseeko(f,0,*mode=='a' && !strchr(mode,'+')?SEEK_END:SEEK_SET)<0) goto fail;
    f->flags &= ~(F_NORD|F_NOWR|F_EOF|F_ERR|F_APP);
    if (!strchr(mode,'+')) f->flags |= *mode=='r'?F_NOWR:F_NORD;
    if (*mode=='a') f->flags |= F_APP;
    f->mode=0;
    f->locale=0;
    return f;
fail:
    saved=errno;
    fclose(f);
    errno=saved;
    return NULL;
}
extern __typeof(__wrap_freopen) __wrap_freopen64 __attribute__((alias("__wrap_freopen")));
