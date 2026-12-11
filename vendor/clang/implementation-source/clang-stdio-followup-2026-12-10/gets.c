/* C99 and older exercise ABI. A student's strong gets definition takes precedence. */
#include <stdio.h>
__attribute__((weak)) char *gets(char *s)
{
    char *p=s;
    int c;
    while ((c=getchar())!=EOF && c!='\n') *p++=(char)c;
    *p=0;
    if (c!= '\n' && (ferror(stdin) || p==s)) return NULL;
    return s;
}
