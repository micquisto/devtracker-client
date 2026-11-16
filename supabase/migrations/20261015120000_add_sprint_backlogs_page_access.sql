-- Give Sprint Backlogs the same access already granted for Tasks List.
insert into public.access_control_lists (role, page_id, page_label, can_access)
select role, 'scrum-sprint-backlogs', 'Sprint Backlogs', can_access
from public.access_control_lists
where page_id = 'scrum-tasks-list'
on conflict (role, page_id) do update
set
  page_label = excluded.page_label,
  can_access = excluded.can_access,
  updated_at = now();
