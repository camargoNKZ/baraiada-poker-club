-- Áudio de despedida na auto-eliminação (até ~20 s). Bucket público: o painel toca direto pela URL.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('farewell-audio', 'farewell-audio', true, 3145728, array['audio/webm','audio/mp4','audio/ogg','audio/mpeg','audio/aac','audio/x-m4a','audio/wav'])
on conflict (id) do nothing;
alter table public.players add column if not exists farewell_audio text;
alter table public.tournaments add column if not exists last_elimination_audio text;
