-- Respuestas a comentarios enviadas desde la app (versión de prueba): sirven para el tope diario
-- y para saber cuáles salieron de un borrador con IA. Se puede ejecutar más de una vez.
create table if not exists comment_replies (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references users (id) on delete cascade,
  comment_id       text not null,
  reply_id         text not null,
  video_id         text not null,
  text             text not null,
  drafted_with_ai  boolean not null default false,
  created_at       timestamptz not null default now()
);

create index if not exists comment_replies_user_time on comment_replies (user_id, created_at desc);

alter table comment_replies enable row level security;
grant select, insert, update, delete on table public.comment_replies to service_role;
