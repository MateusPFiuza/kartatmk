-- Corrida Atômika: resultados do campeonato (3 fases) e top 10 público.
-- Proposta de migração. NÃO foi aplicada em nenhum projeto: o jogo é estático e hoje não tem login (ver docs/RANKING.md).
-- Requer Supabase Auth: cada pessoa só insere o próprio resultado (user_id = auth.uid()).

create table if not exists public.corrida_atomika_results (
  id            bigint generated always as identity primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 20),
  team          text check (team is null or char_length(team) <= 60),
  character_id  text not null check (character_id ~ '^[a-z0-9-]{1,40}$'),
  total_points  integer not null check (total_points between 0 and 30),
  total_time_ms integer not null check (total_time_ms between 60000 and 1800000),
  created_at    timestamptz not null default now()
);

create index if not exists corrida_atomika_results_rank_idx
  on public.corrida_atomika_results (total_points desc, total_time_ms asc);

alter table public.corrida_atomika_results enable row level security;

-- Inserir: só autenticado e só para si mesmo.
create policy "corrida_atomika_insert_own" on public.corrida_atomika_results
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Ler: cada pessoa lê os próprios resultados. O ranking público sai pela função abaixo (sem user_id).
create policy "corrida_atomika_select_own" on public.corrida_atomika_results
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Ninguém atualiza nem apaga pelo cliente (sem políticas de update/delete).
revoke update, delete on public.corrida_atomika_results from anon, authenticated;

-- Top 10: melhor resultado de cada pessoa, sem expor user_id. Leitura liberada para todos (anon e authenticated).
create or replace function public.corrida_atomika_top10()
returns table (display_name text, team text, character_id text, total_points integer, total_time_ms integer, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.display_name, b.team, b.character_id, b.total_points, b.total_time_ms, b.created_at
  from (
    select distinct on (r.user_id) r.*
    from public.corrida_atomika_results r
    order by r.user_id, r.total_points desc, r.total_time_ms asc, r.created_at asc
  ) b
  order by b.total_points desc, b.total_time_ms asc, b.created_at asc
  limit 10;
$$;

revoke all on function public.corrida_atomika_top10() from public;
grant execute on function public.corrida_atomika_top10() to anon, authenticated;
