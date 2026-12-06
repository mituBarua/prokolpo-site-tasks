-- Trigger functions are never called directly; helpers only for logged-in users.
revoke execute on function public.apply_task_update() from public, anon, authenticated;
revoke execute on function public.guard_report_edit() from public, anon, authenticated;
revoke execute on function public.is_my_project(uuid) from public, anon;
revoke execute on function public.is_staff() from public, anon;
revoke execute on function public.my_role() from public, anon;
revoke execute on function public.mark_report_checked(uuid, boolean) from public, anon;
revoke execute on function public.mistri_summary(date, date) from public, anon;
grant execute on function public.is_my_project(uuid), public.is_staff(), public.my_role(),
  public.mark_report_checked(uuid, boolean), public.mistri_summary(date, date) to authenticated;
