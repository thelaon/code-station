#define _GNU_SOURCE
#define _WASI_EMULATED_SIGNAL
#include <stdlib.h>
#include <errno.h>
#include <locale.h>
#include <string.h>
#include <signal.h>

/* The host has no command processor. Never report an unexecuted command as success. */
int system(const char *command)
{
    if (!command) return 0;
    errno=ENOSYS;
    return -1;
}

extern void __cq_dispatch_sigabrt(void);
_Noreturn void abort(void)
{
    __cq_dispatch_sigabrt();
    __builtin_trap();
}

extern char *__real_setlocale(int,const char *);
_Static_assert(LC_ALL==6 && LC_CTYPE==0 && LC_MESSAGES==5,"SDK33 locale layout changed");
static const char *const envnames[LC_ALL]={"LC_CTYPE","LC_NUMERIC","LC_TIME","LC_COLLATE","LC_MONETARY","LC_MESSAGES"};

static const char *builtin(const char *s,size_t n)
{
    if (n==1 && !memcmp(s,"C",1)) return "C";
    if (n==5 && !memcmp(s,"POSIX",5)) return "POSIX";
    if (n==7 && !memcmp(s,"C.UTF-8",7)) return "C.UTF-8";
    if (n==6 && !memcmp(s,"C.utf8",6)) return "C.UTF-8";
    return NULL;
}

/* Normalize the real library's six-category query format before any state change. */
static int normalize(const char *name,int category,int environment,char out[128])
{
    const char *p=name,*end,*parts[LC_ALL];
    int n=0;
    do {
        if (n==LC_ALL) return -1;
        end=strchr(p,';');
        parts[n++]=builtin(p,end?(size_t)(end-p):strlen(p));
        if (!parts[n-1]) return -1;
        p=end?end+1:NULL;
    } while(p);
    if (n==1) { strcpy(out,parts[0]);return 0; }
    if (n!=LC_ALL || (category!=LC_ALL && !environment)) return -1;
    if (category!=LC_ALL) {strcpy(out,parts[category]);return 0;}
    out[0]=0;
    for(int i=0;i<LC_ALL;i++) {if(i)strcat(out,";");strcat(out,parts[i]);}
    return 0;
}

char *__wrap_setlocale(int category,const char *name)
{
    char normalized[128],one[128];
    const char *value;
    if ((unsigned)category>LC_ALL) {errno=EINVAL;return NULL;}
    if (!name) return __real_setlocale(category,NULL);
    if (*name) {
        if (normalize(name,category,0,normalized)) {errno=ENOENT;return NULL;}
    } else if ((value=getenv("LC_ALL")) && *value) {
        if (normalize(value,category,1,normalized)) {errno=ENOENT;return NULL;}
    } else if (category==LC_ALL) {
        normalized[0]=0;
        for(int i=0;i<LC_ALL;i++) {
            value=getenv(envnames[i]);
            if (!value || !*value) value=getenv("LANG");
            if (!value || !*value) value="C.UTF-8";
            if (normalize(value,i,0,one)) {errno=ENOENT;return NULL;}
            if(i)strcat(normalized,";");strcat(normalized,one);
        }
    } else {
        value=getenv(envnames[category]);
        if (!value || !*value) value=getenv("LANG");
        if (!value || !*value) value="C.UTF-8";
        if (normalize(value,category,0,normalized)) {errno=ENOENT;return NULL;}
    }
    return __real_setlocale(category,normalized);
}
