create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.sam_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  kind text not null check (kind in ('note', 'question')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table public.replies (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index posts_created_at_idx on public.posts (created_at desc);
create index replies_post_id_created_at_idx on public.replies (post_id, created_at);

create or replace function public.create_sam_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_name text;
begin
  profile_name := nullif(trim(new.raw_user_meta_data ->> 'display_name'), '');
  if profile_name is null then
    profile_name := split_part(coalesce(new.email, 'SAM member'), '@', 1);
  end if;
  insert into public.profiles (user_id, display_name)
  values (new.id, left(profile_name, 80))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_sam_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_sam_profile();
revoke all on function public.create_sam_profile() from public, anon, authenticated;

create or replace function public.is_sam_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sam_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_sam_admin() from public;
grant execute on function public.is_sam_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.sam_admins enable row level security;
alter table public.posts enable row level security;
alter table public.replies enable row level security;

grant select, update on public.profiles to authenticated;
grant select, insert, delete on public.posts to authenticated;
grant select, insert, delete on public.replies to authenticated;

create policy "Members can view member display names"
  on public.profiles for select to authenticated using (true);
create policy "Members can update their own display name"
  on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Members can view posts"
  on public.posts for select to authenticated using (true);
create policy "Members can create posts as themselves"
  on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "Authors and admins can delete posts"
  on public.posts for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_sam_admin()));

create policy "Members can view replies"
  on public.replies for select to authenticated using (true);
create policy "Members can create replies as themselves"
  on public.replies for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.posts where id = post_id)
  );
create policy "Authors and admins can delete replies"
  on public.replies for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_sam_admin()));
