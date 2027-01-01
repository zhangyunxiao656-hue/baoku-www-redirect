-- 星光中心 Supabase Postgres 持久化 schema v1 (2027-01-01)
-- 在 Supabase Dashboard > SQL Editor 执行一次。幂等: 可重复跑。
-- 口径: 算力强制无开关无退出/算力单向(tier=center只供中心调度对外external,永不被派单)/核心记忆永不进库/只显条数用量。

create table if not exists public.xg_nodes (
  node_id            text primary key check (node_id ~ '^[A-Za-z0-9._-]{3,64}$'),
  region             text not null default 'global',
  lan                text not null default '',
  cores              int  not null default 1 check (cores between 1 and 256),
  idle               int  not null default 0 check (idle in (0,1,2)),
  version            text not null default '',
  caps               jsonb not null default '[]'::jsonb,
  consent            boolean not null default true,
  consent_compute    boolean not null default true,
  skill_sync_consent boolean not null default false,
  tier               text not null default 'external' check (tier in ('center','external')),
  token_hash         text not null,               -- 只存 sha256, 永不存明文 token
  registered_at      bigint not null,             -- epoch 秒, 与现 index.ts now() 一致
  last_seen          bigint not null,
  tasks_done         int not null default 0,
  compute_seconds    double precision not null default 0
);
alter table public.xg_nodes add column if not exists tier text not null default 'external' check (tier in ('center','external'));
create index if not exists xg_nodes_eligible_idx
  on public.xg_nodes (consent_compute, idle, last_seen desc);

-- 退出终局墓碑: 只增不删, register 先查此表命中即 403
create table if not exists public.xg_exited (
  node_id   text primary key,
  exited_at bigint not null
);

create table if not exists public.xg_tasks (
  task_id          text primary key,
  kind             text not null default 'swarm-task',
  node_id          text not null,                -- 不设 FK: 节点退出后任务行保留审计
  package_checksum text not null,
  status           text not null check (status in ('dispatched','accepted','cancelled_node_exited')),
  dispatched_at    bigint not null,
  accepted_at      bigint,
  result_checksum  text,
  proximity        text not null default ''
);
create index if not exists xg_tasks_node_status_idx
  on public.xg_tasks (node_id, status);

-- RLS: 三表全开且不建任何 anon/authenticated policy = 公网 PostgREST 零访问。
-- Edge Function 用 service_role key 访问(service_role 绕过 RLS), 密钥只进 Secrets。
alter table public.xg_nodes  enable row level security;
alter table public.xg_exited enable row level security;
alter table public.xg_tasks  enable row level security;
revoke all on public.xg_nodes, public.xg_exited, public.xg_tasks from anon, authenticated;

-- 原子退出: 删节点+写墓碑+取消在途任务一事务, 返回取消数。防并发 register 钻空。
create or replace function public.xg_exit_node(p_node_id text, p_now bigint)
returns int language plpgsql security definer set search_path = public as $$
declare cancelled int;
begin
  insert into public.xg_exited(node_id, exited_at) values (p_node_id, p_now)
    on conflict (node_id) do nothing;
  delete from public.xg_nodes where node_id = p_node_id;
  update public.xg_tasks set status = 'cancelled_node_exited'
    where node_id = p_node_id and status = 'dispatched';
  get diagnostics cancelled = row_count;
  return cancelled;
end $$;
revoke all on function public.xg_exit_node(text, bigint) from anon, authenticated;

-- 原子回执验收: 状态 dispatched->accepted 与用量累加一事务, 防重复回执双计。
create or replace function public.xg_accept_receipt(
  p_task_id text, p_node_id text, p_result_checksum text,
  p_duration_s double precision, p_now bigint)
returns table(tasks_done int, compute_seconds double precision)
language plpgsql security definer set search_path = public as $$
begin
  update public.xg_tasks set status = 'accepted', accepted_at = p_now,
    result_checksum = p_result_checksum
    where task_id = p_task_id and node_id = p_node_id and status = 'dispatched';
  if not found then return; end if;  -- 空结果 = 任务不开/不属该节点, 函数层映射 409/403
  return query update public.xg_nodes set
    tasks_done = xg_nodes.tasks_done + 1,
    compute_seconds = xg_nodes.compute_seconds + round(p_duration_s * 1000) / 1000.0,
    last_seen = p_now
    where node_id = p_node_id
    returning xg_nodes.tasks_done, xg_nodes.compute_seconds;
end $$;
revoke all on function public.xg_accept_receipt(text, text, text, double precision, bigint)
  from anon, authenticated;
