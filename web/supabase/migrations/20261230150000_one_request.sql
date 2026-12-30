-- When the employer or a job site first showed the job. Empty when nobody says.
alter table public.jobs add column posted date;

-- Everything the website shows, in one request. It runs with the visitor's own rights, so anyone but the owner gets nothing.
create function public.desk() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'profile', (select jsonb_build_object('details', p.details, 'resume', p.resume) from public.profile p),
    'jobs', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('posted', j.posted,
        'approved_resume', a.resume -> 'job',
        -- The shared resume parts are repeated only if they changed after the approval.
        'approved_base', case when a.resume -> 'base' is distinct from p.resume then a.resume -> 'base' end) order by b.id desc), '[]')
      from public.board b join public.jobs j on j.id = b.id cross join public.profile p left join public.approvals a on a.job_id = b.id),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'job_id', q.job_id, 'question', q.question, 'hint', q.hint, 'answer', q.answer) order by q.sort, q.id), '[]') from public.questions q),
    'activity', (select coalesce(jsonb_agg(to_jsonb(e) order by e.at desc, e.id desc), '[]') from (select * from public.activity order by at desc, id desc limit 400) e),
    'search', (select jsonb_build_object('at', s.at, 'looked_at', s.looked_at, 'added', s.added, 'note', s.note) from public.searches s order by s.at desc limit 1),
    'leads', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'url', l.url, 'status', l.status, 'reason', l.reason) order by l.id desc), '[]') from (select * from public.leads order by id desc limit 10) l))
$$;
revoke all on function public.desk() from public, anon;
grant execute on function public.desk() to authenticated;
