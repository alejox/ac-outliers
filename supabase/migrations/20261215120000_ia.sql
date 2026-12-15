-- Pedidos a la IA (borradores y asistente), para el tope diario por persona. Se puede ejecutar más de una vez.
create table if not exists ai_requests (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users (id) on delete cascade,
  kind        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists ai_requests_user_time on ai_requests (user_id, created_at desc);

alter table ai_requests enable row level security;
grant select, insert, update, delete on table public.ai_requests to service_role;
