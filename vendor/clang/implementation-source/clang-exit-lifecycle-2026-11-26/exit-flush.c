/* Judge-host notification around the matching wasi-libc exit flush. */
__attribute__((import_module("cq_judge"),import_name("begin_exit_flush")))
extern void cq_begin_exit_flush(void);
__attribute__((import_module("cq_judge"),import_name("end_exit_flush")))
extern void cq_end_exit_flush(void);
extern void __real___stdio_exit(void);
void __wrap___stdio_exit(void)
{
    cq_begin_exit_flush();
    __real___stdio_exit();
    cq_end_exit_flush();
}
