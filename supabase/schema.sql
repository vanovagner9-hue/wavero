-- WAVERO: схема базы данных для Supabase.
-- Запустите целиком в Supabase → SQL Editor → New query → Run.
-- Скрипт можно запускать повторно: он ничего не удаляет из данных.

create extension if not exists pgcrypto;

-- ---------- таблицы ----------
create table if not exists public.shops (
  id text primary key,
  name text not null,
  cat text not null default 'Другое',
  icon text not null default '🏪',
  h int not null default 220,
  rating numeric not null default 4.8,
  rating_count int not null default 0,
  eta text not null default '30–45 мин',
  fee numeric not null default 25 check (fee >= 0),
  min numeric not null default 100 check (min >= 0),
  address text not null default '',
  x int, y int,
  closed text not null default '',
  photo text not null default '',
  sort int not null default 0
);

create table if not exists public.products (
  id text primary key default ('p' || substr(md5(random()::text), 1, 8)),
  shop text not null references public.shops(id) on delete cascade,
  name text not null,
  unit text not null default '1 шт',
  price numeric not null check (price > 0),
  section text not null default 'Другое',
  icon text not null default '🛍️',
  popular boolean not null default false,
  stock boolean not null default true,
  descr text not null default '',
  photo text not null default ''
);
create index if not exists products_shop_idx on public.products(shop);

create table if not exists public.promos (
  id text primary key default ('pr' || substr(md5(random()::text), 1, 8)),
  code text not null unique,
  title text not null default '',
  type text not null default 'percent' check (type in ('percent', 'fixed', 'delivery')),
  value numeric not null default 0,
  min numeric not null default 0,
  shop text references public.shops(id) on delete set null,
  color text not null default 'blue',
  active boolean not null default true
);

create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin', 'store', 'courier')),
  shop text references public.shops(id) on delete set null,
  name text not null default ''
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  phone text not null default '',
  addresses jsonb not null default '[]',
  addr_id text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  num bigint generated always as identity (start with 1001),
  shop text not null references public.shops(id),
  shop_name text not null,
  items jsonb not null,
  subtotal numeric not null, delivery numeric not null, service numeric not null,
  tip numeric not null default 0, discount numeric not null default 0, promo text not null default '',
  total numeric not null,
  address text not null,
  from_xy jsonb, to_xy jsonb,
  pay text not null check (pay in ('card', 'cash')),
  comment text not null default '',
  status text not null default 'new' check (status in ('new', 'accepted', 'ready', 'picked', 'delivered', 'cancelled')),
  t jsonb not null default '{}',
  created_at timestamptz not null default now(),
  courier text not null default '',
  courier_id uuid references auth.users(id),
  customer_id uuid not null references auth.users(id),
  customer_name text not null,
  customer_phone text not null,
  rating int not null default 0 check (rating between 0 and 5),
  review text not null default '',
  tags jsonb not null default '[]'
);
create index if not exists orders_shop_idx on public.orders(shop, created_at desc);
create index if not exists orders_customer_idx on public.orders(customer_id, created_at desc);

-- ---------- роли ----------
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as
$$ select role from public.staff where user_id = auth.uid() $$;
create or replace function public.my_shop() returns text language sql stable security definer set search_path = public as
$$ select shop from public.staff where user_id = auth.uid() $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select role = 'admin' from public.staff where user_id = auth.uid()), false) $$;
create or replace function public.now_ms() returns bigint language sql stable as
$$ select (extract(epoch from now()) * 1000)::bigint $$;

-- ---------- права (RLS) ----------
alter table public.shops enable row level security;
alter table public.products enable row level security;
alter table public.promos enable row level security;
alter table public.staff enable row level security;
alter table public.profiles enable row level security;
alter table public.orders enable row level security;

drop policy if exists shops_read on public.shops;
create policy shops_read on public.shops for select using (true);
drop policy if exists shops_admin on public.shops;
create policy shops_admin on public.shops for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists products_read on public.products;
create policy products_read on public.products for select using (true);
drop policy if exists products_admin on public.products;
create policy products_admin on public.products for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists promos_read on public.promos;
create policy promos_read on public.promos for select using (active or public.is_admin());
drop policy if exists promos_admin on public.promos;
create policy promos_admin on public.promos for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists staff_admin on public.staff;
create policy staff_admin on public.staff for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists profiles_own on public.profiles;
create policy profiles_own on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders for select using (
  customer_id = auth.uid()
  or public.is_admin()
  or (public.my_role() = 'store' and shop = public.my_shop())
  or (public.my_role() = 'courier' and (courier_id = auth.uid() or (courier_id is null and status in ('accepted', 'ready'))))
);
-- Заказы создаются и меняются только через функции ниже.

-- ---------- функции ----------
create or replace function public.place_order(
  p_shop text, p_items jsonb, p_promo text, p_tip numeric, p_pay text, p_comment text,
  p_address text, p_to jsonb, p_name text, p_phone text
) returns public.orders language plpgsql security definer set search_path = public as $$
declare
  s public.shops; pr public.promos; it jsonb; p public.products;
  items jsonb := '[]'; sub numeric := 0; disc numeric := 0; fee numeric; svc numeric; o public.orders;
begin
  if auth.uid() is null then raise exception 'Нужно войти'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_phone), '') = '' then raise exception 'Укажите имя и телефон'; end if;
  if coalesce(trim(p_address), '') = '' then raise exception 'Укажите адрес'; end if;
  if p_pay not in ('card', 'cash') then raise exception 'Неверный способ оплаты'; end if;
  if coalesce(p_tip, 0) not in (0, 5, 10, 20) then raise exception 'Неверные чаевые'; end if;
  select * into s from public.shops where id = p_shop;
  if not found then raise exception 'Магазин не найден'; end if;
  if s.closed <> '' then raise exception 'Магазин закрыт: %', s.closed; end if;
  if jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 60 then raise exception 'Пустая корзина'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into p from public.products where id = it->>'pid' and shop = p_shop;
    if not found then raise exception 'Товар не найден'; end if;
    if not p.stock then raise exception 'Нет в наличии: %', p.name; end if;
    if (it->>'qty')::int not between 1 and 50 then raise exception 'Неверное количество'; end if;
    items := items || jsonb_build_object('pid', p.id, 'name', p.name, 'price', p.price, 'qty', (it->>'qty')::int);
    sub := sub + p.price * (it->>'qty')::int;
  end loop;
  if sub < s.min then raise exception 'Минимальный заказ: % лей', s.min; end if;
  fee := s.fee; svc := greatest(3, round(sub * 0.03));
  if coalesce(p_promo, '') <> '' then
    select * into pr from public.promos where code = upper(p_promo) and active;
    if found and (pr.shop is null or pr.shop = p_shop) and sub >= pr.min then
      disc := case pr.type when 'percent' then round(sub * pr.value / 100) when 'fixed' then least(sub, pr.value) else fee end;
    end if;
  end if;
  insert into public.orders (shop, shop_name, items, subtotal, delivery, service, tip, discount, promo, total, address,
    from_xy, to_xy, pay, comment, status, t, customer_id, customer_name, customer_phone)
  values (s.id, s.name, items, sub, fee, svc, coalesce(p_tip, 0), disc, case when disc > 0 then pr.code else '' end,
    sub + fee + svc + coalesce(p_tip, 0) - disc, left(p_address, 200),
    case when s.x is not null then jsonb_build_object('x', s.x, 'y', s.y) end,
    case when p_to ? 'x' then jsonb_build_object('x', (p_to->>'x')::int, 'y', (p_to->>'y')::int) end,
    p_pay, left(coalesce(p_comment, ''), 300), 'new', jsonb_build_object('new', public.now_ms()),
    auth.uid(), left(p_name, 40), left(p_phone, 20))
  returning * into o;
  return o;
end $$;

create or replace function public.set_order_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare o public.orders; r text := public.my_role(); ok boolean := false;
begin
  select * into o from public.orders where id = p_id for update;
  if not found then raise exception 'Заказ не найден'; end if;
  if (r = 'admin' or (r = 'store' and o.shop = public.my_shop())) and (
       (o.status = 'new' and p_status in ('accepted', 'cancelled')) or (o.status = 'accepted' and p_status in ('ready', 'cancelled'))) then ok := true; end if;
  if (r = 'admin' or (r = 'courier' and o.courier_id = auth.uid())) and (
       (o.status = 'ready' and p_status = 'picked') or (o.status = 'picked' and p_status = 'delivered')) then ok := true; end if;
  if not ok then raise exception 'Нельзя перевести заказ из «%» в «%»', o.status, p_status; end if;
  update public.orders set status = p_status, t = t || jsonb_build_object(p_status, public.now_ms()) where id = p_id;
end $$;

create or replace function public.take_order(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n text;
begin
  if public.my_role() not in ('courier', 'admin') then raise exception 'Только для курьеров'; end if;
  if exists (select 1 from public.orders where courier_id = auth.uid() and status in ('accepted', 'ready', 'picked')) then raise exception 'Сначала завершите текущую доставку'; end if;
  select name into n from public.staff where user_id = auth.uid();
  update public.orders set courier_id = auth.uid(), courier = coalesce(nullif(n, ''), 'Курьер'), t = t || jsonb_build_object('courier', public.now_ms())
   where id = p_id and courier_id is null and status in ('accepted', 'ready');
  if not found then raise exception 'Заказ уже взял другой курьер'; end if;
end $$;

create or replace function public.rate_order(p_id uuid, p_rating int, p_review text, p_tags jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_rating not between 1 and 5 then raise exception 'Оценка от 1 до 5'; end if;
  update public.orders set rating = p_rating, review = left(coalesce(p_review, ''), 500), tags = coalesce(p_tags, '[]')
   where id = p_id and customer_id = auth.uid() and status = 'delivered';
  if not found then raise exception 'Можно оценить только свой доставленный заказ'; end if;
end $$;

create or replace function public.set_stock(p_pid text, p_stock boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.products set stock = p_stock
   where id = p_pid and (public.is_admin() or (public.my_role() = 'store' and shop = public.my_shop()));
  if not found then raise exception 'Нет прав на этот товар'; end if;
end $$;

-- Назначить сотрудника по email (только админ). Сотрудник сначала регистрируется на сайте.
create or replace function public.add_staff(p_email text, p_role text, p_shop text, p_name text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not public.is_admin() then raise exception 'Только для админа'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'Пользователь с таким email не зарегистрирован'; end if;
  insert into public.staff (user_id, role, shop, name) values (uid, p_role, nullif(p_shop, ''), p_name)
  on conflict (user_id) do update set role = excluded.role, shop = excluded.shop, name = excluded.name;
end $$;

create or replace function public.staff_list() returns table (user_id uuid, email text, role text, shop text, name text)
language sql stable security definer set search_path = public, auth as $$
  select s.user_id, u.email::text, s.role, s.shop, s.name from public.staff s join auth.users u on u.id = s.user_id where public.is_admin()
$$;

-- Первый зарегистрированный сотрудник может стать админом, пока админа нет.
create or replace function public.claim_admin(p_name text) returns boolean
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null or exists (select 1 from public.staff where role = 'admin') then return false; end if;
  if not exists (select 1 from auth.users where id = auth.uid() and email is not null) then return false; end if;
  insert into public.staff (user_id, role, name) values (auth.uid(), 'admin', coalesce(p_name, ''))
  on conflict (user_id) do update set role = 'admin';
  return true;
end $$;

revoke execute on function public.place_order, public.set_order_status, public.take_order, public.rate_order, public.set_stock, public.add_staff, public.staff_list, public.claim_admin from public, anon;
grant execute on function public.place_order, public.set_order_status, public.take_order, public.rate_order, public.set_stock, public.add_staff, public.staff_list, public.claim_admin to authenticated;

-- ---------- живые обновления ----------
do $$ begin
  begin alter publication supabase_realtime add table public.orders; exception when others then null; end;
  begin alter publication supabase_realtime add table public.products; exception when others then null; end;
  begin alter publication supabase_realtime add table public.shops; exception when others then null; end;
  begin alter publication supabase_realtime add table public.promos; exception when others then null; end;
end $$;

-- ---------- хранилище фото ----------
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;
drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects for select using (bucket_id = 'photos');
drop policy if exists photos_admin_write on storage.objects;
create policy photos_admin_write on storage.objects for insert with check (bucket_id = 'photos' and public.is_admin());
drop policy if exists photos_admin_update on storage.objects;
create policy photos_admin_update on storage.objects for update using (bucket_id = 'photos' and public.is_admin());

-- ---------- публичные отзывы (без телефонов и адресов) ----------
create or replace view public.public_reviews as
  select id, shop, shop_name, rating, review, tags, created_at, split_part(customer_name, ' ', 1) as name, num
  from public.orders where rating > 0;
grant select on public.public_reviews to anon, authenticated;

-- ---------- доступ API к таблицам (в новых проектах Supabase его нужно выдать явно) ----------
-- Что именно можно делать, всё равно решают правила RLS выше.
grant usage on schema public to anon, authenticated;
grant select on public.shops, public.products, public.promos to anon, authenticated;
grant insert, update, delete on public.shops, public.products, public.promos to authenticated;
grant select on public.orders to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.staff to authenticated;
grant select on public.public_reviews to anon, authenticated;
grant execute on function public.my_role(), public.my_shop(), public.is_admin(), public.now_ms() to anon, authenticated;
