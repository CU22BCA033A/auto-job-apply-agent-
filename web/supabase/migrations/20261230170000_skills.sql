-- Keywords that jobs ask for and the profile doesn't show. Only the owner says which ones are true.
-- An entry of jobs.missing can name alternatives, such as 'Docker / Kubernetes': one of them is enough.
create table public.skills (
  name text primary key check (name <> '' and name !~ ' / '),
  kind text not null default 'skill' check (kind in ('skill', 'cert', 'fact')), -- a fact, such as years of work, is never asked
  level text check (level in ('use', 'basics', 'no')),
  answered_at timestamptz
);
alter table public.skills enable row level security;
create policy "owner reads" on public.skills for select to authenticated using ((select private.is_owner()));
create policy "owner answers" on public.skills for update to authenticated using ((select private.is_owner())) with check ((select private.is_owner()));
revoke all on public.skills from anon, authenticated;
grant select on public.skills to authenticated;
grant update (level, answered_at) on public.skills to authenticated;

create function private.list_skills() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.skills (name) select distinct n from unnest(new.missing) m, unnest(string_to_array(m, ' / ')) n on conflict do nothing;
  return new;
end $$;
revoke all on function private.list_skills() from public, anon, authenticated;
create trigger list_skills after insert or update of missing on public.jobs for each row execute function private.list_skills();

create function public.answer_skill(skill text, answer text) returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.skills set level = answer, answered_at = case when answer is null then null else now() end where name = skill;
  if not found then raise exception 'That skill is no longer on the list'; end if;
end $$;
revoke all on function public.answer_skill(text, text) from public, anon;
grant execute on function public.answer_skill(text, text) to authenticated;

-- A confirmed skill moves from missing to covered, and onto the resume, in every job that asks for it.
create or replace view public.board with (security_invoker = true) as
  select j.id, j.company, j.role, j.location, j.apply_url, j.closes, j.gap, j.answers,
    j.covered || coalesce(k.names, '{}') as covered,
    coalesce((select array_agg(m order by o) from unnest(j.missing) with ordinality u(m, o)
      where not (string_to_array(m, ' / ') && coalesce(k.names, '{}'))), '{}') as missing,
    j.keyword_source, j.status_checked, j.needs_account,
    j.resume || jsonb_strip_nulls(jsonb_build_object('have', k.have, 'basics', k.basics, 'certs', k.certs)) as resume,
    j.file_name, j.earlier_yes, j.found_at,
    a.status, a.by_owner, a.needs, a.needs_url, a.proof, a.submitted_at, a.stage, a.follow_up, a.note, a.updated_at,
    p.approved_at, p.answers as approved_answers,
    jsonb_strip_nulls((select coalesce(jsonb_object_agg(q.question, q.answer), '{}') from public.questions q
      where q.answer <> '' and (q.job_id is null or q.job_id = j.id)) || j.answers) as all_answers
  from public.jobs j join public.applications a on a.job_id = j.id left join public.approvals p on p.job_id = j.id
  left join lateral (
    select array_agg(name order by o) as names,
      jsonb_agg(name order by o) filter (where kind = 'skill' and level = 'use') as have,
      jsonb_agg(name order by o) filter (where kind = 'skill' and level = 'basics') as basics,
      jsonb_agg(name order by o) filter (where kind = 'cert') as certs
    from (select s.name, s.kind, s.level, min(u.o) as o from unnest(j.missing) with ordinality u(m, o)
      join public.skills s on s.name = any (string_to_array(u.m, ' / '))
      where s.level in ('use', 'basics') and s.kind <> 'fact' group by s.name, s.kind, s.level) x
  ) k on true;

-- The owner swaps the resume of an approved job for the newer one. Nothing else in the approval changes.
create function public.approve_new_resume(job integer) returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.approvals v set approved_at = now(), resume = jsonb_build_object('base', p.resume, 'job', b.resume)
    from public.board b cross join public.profile p
    where v.job_id = job and b.id = job and b.status in ('approved', 'needs_you');
  if not found then raise exception 'The resume of this job can no longer be changed'; end if;
  insert into public.activity (who, job_id, what) values ('You', job, 'Approved the improved resume');
end $$;
revoke all on function public.approve_new_resume(integer) from public, anon;
grant execute on function public.approve_new_resume(integer) to authenticated;

-- The website also gets the skills.
create or replace function public.desk() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'profile', (select jsonb_build_object('details', p.details, 'resume', p.resume) from public.profile p),
    'jobs', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('posted', j.posted,
        'approved_resume', a.resume -> 'job',
        -- The shared resume parts are repeated only if they changed after the approval.
        'approved_base', case when a.resume -> 'base' is distinct from p.resume then a.resume -> 'base' end) order by b.id desc), '[]')
      from public.board b join public.jobs j on j.id = b.id cross join public.profile p left join public.approvals a on a.job_id = b.id),
    'skills', (select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'kind', s.kind, 'level', s.level) order by s.name), '[]') from public.skills s where s.kind <> 'fact'),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'job_id', q.job_id, 'question', q.question, 'hint', q.hint, 'answer', q.answer) order by q.sort, q.id), '[]') from public.questions q),
    'activity', (select coalesce(jsonb_agg(to_jsonb(e) order by e.at desc, e.id desc), '[]') from (select * from public.activity order by at desc, id desc limit 400) e),
    'search', (select jsonb_build_object('at', s.at, 'looked_at', s.looked_at, 'added', s.added, 'note', s.note) from public.searches s order by s.at desc limit 1),
    'leads', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'url', l.url, 'status', l.status, 'reason', l.reason) order by l.id desc), '[]') from (select * from public.leads order by id desc limit 10) l))
$$;
