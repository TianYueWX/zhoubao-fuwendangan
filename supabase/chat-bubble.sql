-- 聊天泡泡：预制头像表。
-- 图片放在 Storage 的 RIFTBOUND/CuteAvatar/ 下，表里只存 public URL。
-- 在 Supabase SQL Editor 执行；可重复执行，不会覆盖已有预设。
begin;

create table if not exists public.chat_bubble_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  -- Supabase Storage 的公开地址，例如
  -- https://<project-ref>.supabase.co/storage/v1/object/public/RIFTBOUND/CuteAvatar/jinx.webp
  avatar_url text not null unique check (avatar_url ~ '^https?://'),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 工具页的查询：is_active = true，按 sort_order、创建时间排序
create index if not exists chat_bubble_presets_active_sort_idx
  on public.chat_bubble_presets (is_active, sort_order, created_at);

alter table public.chat_bubble_presets enable row level security;

-- 先收回默认权限，再按需授予
revoke all on public.chat_bubble_presets from public, anon, authenticated;
grant select on public.chat_bubble_presets to anon, authenticated;
grant insert, update, delete on public.chat_bubble_presets to authenticated;
grant all on public.chat_bubble_presets to service_role;

-- 公开读取：所有访问者都能拿到预设（前端自行过滤 is_active）
drop policy if exists "chat_bubble_presets public read" on public.chat_bubble_presets;
create policy "chat_bubble_presets public read"
  on public.chat_bubble_presets
  for select
  to anon, authenticated
  using (true);

-- 管理员写入：复用站内已有的 is_card_admin()，只允许 app_metadata.role = 'admin'
drop policy if exists "chat_bubble_presets admin write" on public.chat_bubble_presets;
create policy "chat_bubble_presets admin write"
  on public.chat_bubble_presets
  for all
  to authenticated
  using (public.is_card_admin())
  with check (public.is_card_admin());

comment on table public.chat_bubble_presets is
  '聊天泡泡的预制头像；图片存 Supabase Storage，表里只存公开 URL。';
comment on column public.chat_bubble_presets.avatar_url is
  'Storage 公开地址，前端直接作为 <img> / Canvas 图片源。';
comment on column public.chat_bubble_presets.sort_order is
  '越小越靠前；相同值时按 created_at 排序。';
comment on column public.chat_bubble_presets.is_active is
  '是否在工具页展示；前端只读取 true。';

-- 可选种子：按你已上传的 4 个文件名先填好；名称可以按需改。
-- 如果不需要，整段删除即可。重复执行不会覆盖你后来改过的名称/排序。
insert into public.chat_bubble_presets (name, avatar_url, sort_order)
values
  ('金克丝', 'https://nibzqrneyjrvvzffschp.supabase.co/storage/v1/object/public/RIFTBOUND/CuteAvatar/jinx.webp', 10),
  ('卡莎',   'https://nibzqrneyjrvvzffschp.supabase.co/storage/v1/object/public/RIFTBOUND/CuteAvatar/kaisa.webp', 20),
  ('蕾欧娜', 'https://nibzqrneyjrvvzffschp.supabase.co/storage/v1/object/public/RIFTBOUND/CuteAvatar/leona.webp', 30),
  ('沃利贝尔', 'https://nibzqrneyjrvvzffschp.supabase.co/storage/v1/object/public/RIFTBOUND/CuteAvatar/volibear.webp', 40)
on conflict (avatar_url) do nothing;

commit;

-- 回滚（确认不再需要时手动执行）：
-- drop table if exists public.chat_bubble_presets;
