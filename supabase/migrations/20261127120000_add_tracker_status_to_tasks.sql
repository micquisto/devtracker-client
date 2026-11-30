do $$
begin
  if to_regclass('public.tasks') is null then
    return;
  end if;

  alter table public.tasks
  add column if not exists tracker_status text;

  alter table public.tasks
  drop constraint if exists tasks_tracker_status_allowed_values;

  alter table public.tasks
  add constraint tasks_tracker_status_allowed_values
  check (
    tracker_status is null
    or tracker_status in (
      'To Do',
      'In Progress',
      'Pending',
      'For Dev Deployment',
      'On Dev Environment',
      'For Live Deployment',
      'Review',
      'On Live',
      'Done'
    )
  );

  update public.tasks
  set tracker_status = case
    when lower(trim(coalesce(trello_list_name, ''))) = 'current sprint' then 'To Do'
    when lower(trim(coalesce(trello_list_name, ''))) in ('in development', 'in dev') then 'In Progress'
    when lower(trim(coalesce(trello_list_name, ''))) = 'for dev deployment' then 'For Dev Deployment'
    when lower(trim(coalesce(trello_list_name, ''))) = 'on dev environment' then 'On Dev Environment'
    when lower(trim(coalesce(trello_list_name, ''))) = 'for live deployment' then 'For Live Deployment'
    when lower(trim(coalesce(trello_list_name, ''))) in ('on live', 'on live🎉', 'live') then 'On Live'
    when lower(trim(coalesce(trello_list_name, ''))) in ('done sprint', 'donesprint', 'done') then 'Done'
    else tracker_status
  end
  where tracker_status is null;
end $$;
