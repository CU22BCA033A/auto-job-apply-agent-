-- Some employers only accept applications from a signed-in account. Claude can't sign in,
-- so approving one of those takes the owner straight to the employer's page.
create or replace function public.approve_job(job integer) returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.applications where job_id = job and status in ('new','skipped')) then
    raise exception 'This job was already answered';
  end if;
  insert into public.approvals (job_id, answers, resume, apply_url)
    select b.id, b.all_answers, jsonb_build_object('base', p.resume, 'job', b.resume), b.apply_url
    from public.board b cross join public.profile p where b.id = job
  on conflict (job_id) do update set approved_at = now(), answers = excluded.answers,
    resume = excluded.resume, apply_url = excluded.apply_url;
  update public.applications a set status = case when j.needs_account then 'needs_you' else 'approved' end,
    needs = case when j.needs_account then 'This employer only takes applications from a signed-in account, so this one needs you. Your resume and answers are ready below.' end,
    needs_url = case when j.needs_account then j.apply_url end
    from public.jobs j where j.id = job and a.job_id = job;
  insert into public.activity (who, job_id, what) values ('You', job, 'Approved this application');
end $$;
