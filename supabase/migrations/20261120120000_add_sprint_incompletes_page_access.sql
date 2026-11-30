-- Give Sprint Incompletes the same access already granted for Sprint Backlogs.
insert into public.access_control_lists (role, page_id, page_label, can_access)
select role, 'scrum-sprint-incompletes', 'Sprint Incompletes', can_access
from public.access_control_lists
where page_id = 'scrum-sprint-backlogs'
on conflict (role, page_id) do update
set
  page_label = excluded.page_label,
  can_access = excluded.can_access,
  updated_at = now();
