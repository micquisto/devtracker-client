alter table public.sprint_backlog_list
  add column if not exists trello_card_url text,
  add column if not exists custom_fields jsonb,
  add column if not exists developer_field_id text,
  add column if not exists developer_field_type text,
  add column if not exists developer_options jsonb;
