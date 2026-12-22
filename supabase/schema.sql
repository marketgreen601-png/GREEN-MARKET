-- GREEN MARKET — Supabase sxemasi
-- Barcha jadvallarda RLS yoqilgan va hech qanday ochiq siyosat yo'q:
-- ma'lumotlarga faqat server (secret kalit bilan) kira oladi.

create extension if not exists pgcrypto;

-- ---------- Foydalanuvchilar ----------
create table public.users (
  telegram_id bigint primary key,
  first_name text,
  last_name text,
  username text,
  phone text,
  language_code text,
  is_blocked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id bigint not null references public.users(telegram_id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  phone text not null check (phone ~ '^\+?[0-9]{9,15}$'),
  address text not null check (char_length(address) between 3 and 300),
  note text check (note is null or char_length(note) <= 300),
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  is_default boolean not null default true,
  created_at timestamptz not null default now()
);
create index addresses_user_idx on public.addresses(user_id);

-- ---------- Katalog ----------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  subtitle text,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  description text,
  barcode text,
  price bigint not null check (price > 0),              -- so'mda
  stock int not null default 0 check (stock >= 0),
  image_url text,
  ikpu_code text,                                       -- MXIK (ИКПУ)
  package_code text,
  units int,
  vat_percent int not null default 12 check (vat_percent between 0 and 100),
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_idx on public.products(category_id) where active;
create index products_name_trgm on public.products using gin (to_tsvector('simple', name));

create table public.stories (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 60),
  product_id uuid references public.products(id) on delete cascade,
  slides text[] not null default '{}',                  -- rasm URL'lari
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.banners (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  title text,
  link_category uuid references public.categories(id) on delete set null,
  sort int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.wishlist (
  user_id bigint not null references public.users(telegram_id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ---------- Sozlamalar (bitta qator) ----------
create table public.settings (
  id int primary key default 1 check (id = 1),
  store_name text not null default 'GREEN MARKET',
  support_phone text not null default '+998000000000',
  min_order bigint not null default 0,
  delivery_base_fee bigint not null default 10000,
  delivery_per_km bigint not null default 2000,
  free_delivery_from bigint not null default 0,         -- 0 = o'chirilgan
  max_delivery_km numeric not null default 30,
  store_lat double precision,
  store_lng double precision,
  cash_enabled boolean not null default true,
  payme_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1);

-- ---------- Buyurtmalar ----------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  user_id bigint not null references public.users(telegram_id),
  status text not null default 'new'
    check (status in ('awaiting_payment','new','in_progress','delivering','done','cancelled')),
  payment_method text not null check (payment_method in ('payme','cash')),
  payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid','paid','refunded')),
  subtotal bigint not null check (subtotal >= 0),
  delivery_fee bigint not null default 0 check (delivery_fee >= 0),
  delivery_km numeric,
  total bigint not null check (total > 0),
  address jsonb not null,
  comment text check (comment is null or char_length(comment) <= 500),
  receipt_token uuid not null default gen_random_uuid() unique,
  stock_returned boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_idx on public.orders(user_id, created_at desc);
create index orders_status_idx on public.orders(status, created_at desc);

create table public.order_items (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  title text not null,
  barcode text,
  price bigint not null,
  qty int not null check (qty > 0),
  ikpu_code text,
  package_code text,
  units int,
  vat_percent int not null default 12
);
create index order_items_order_idx on public.order_items(order_id);

-- ---------- Payme tranzaksiyalari ----------
create table public.payme_transactions (
  id text primary key,                                  -- Payme tranzaksiya ID
  order_id uuid not null references public.orders(id),
  amount bigint not null,                               -- tiyinda
  state int not null,                                   -- 1, 2, -1, -2
  reason int,
  payme_time bigint not null,                           -- Payme yaratgan vaqt (ms)
  create_time bigint not null,
  perform_time bigint not null default 0,
  cancel_time bigint not null default 0,
  account jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index payme_tx_order_idx on public.payme_transactions(order_id);
create index payme_tx_time_idx on public.payme_transactions(payme_time);
-- bitta buyurtmada bir vaqtda faqat bitta faol tranzaksiya
create unique index payme_tx_one_active on public.payme_transactions(order_id) where state in (1, 2);

-- ---------- Admin sessiyalari ----------
create table public.admin_sessions (
  telegram_id bigint primary key,
  authed_until timestamptz,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  awaiting_password boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id bigserial primary key,
  actor bigint,
  action text not null,
  details jsonb,
  created_at timestamptz not null default now()
);

-- ---------- RLS: hamma joyda yoqilgan, siyosatlarsiz ----------
alter table public.users enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.stories enable row level security;
alter table public.banners enable row level security;
alter table public.wishlist enable row level security;
alter table public.settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payme_transactions enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.audit_log enable row level security;

-- ---------- Atomik buyurtma yaratish (zaxirani band qiladi) ----------
create or replace function public.place_order(
  p_user bigint,
  p_items jsonb,            -- [{"product_id": "...", "qty": 2}, ...]
  p_payment text,
  p_address jsonb,
  p_delivery_fee bigint,
  p_delivery_km numeric,
  p_comment text
) returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_prod public.products;
  v_qty int;
  v_subtotal bigint := 0;
  v_order public.orders;
  v_number text;
  v_min bigint;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'EMPTY_CART';
  end if;

  v_number := 'GM' || to_char(now() at time zone 'Asia/Tashkent', 'YYMMDD')
              || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into public.orders (number, user_id, status, payment_method, subtotal, delivery_fee, delivery_km, total, address, comment)
  values (v_number, p_user,
          case when p_payment = 'payme' then 'awaiting_payment' else 'new' end,
          p_payment, 0, p_delivery_fee, p_delivery_km, 1, p_address, p_comment)
  returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 999 then
      raise exception 'BAD_QTY';
    end if;

    select * into v_prod from public.products
      where id = (v_item->>'product_id')::uuid and active
      for update;
    if not found then
      raise exception 'PRODUCT_NOT_FOUND';
    end if;
    if v_prod.stock < v_qty then
      raise exception 'OUT_OF_STOCK:%', v_prod.name;
    end if;

    update public.products set stock = stock - v_qty, updated_at = now() where id = v_prod.id;

    insert into public.order_items (order_id, product_id, title, barcode, price, qty, ikpu_code, package_code, units, vat_percent)
    values (v_order.id, v_prod.id, v_prod.name, v_prod.barcode, v_prod.price, v_qty,
            v_prod.ikpu_code, v_prod.package_code, v_prod.units, v_prod.vat_percent);

    v_subtotal := v_subtotal + v_prod.price * v_qty;
  end loop;

  select min_order into v_min from public.settings where id = 1;
  if v_subtotal < coalesce(v_min, 0) then
    raise exception 'MIN_ORDER:%', v_min;
  end if;

  update public.orders
     set subtotal = v_subtotal, total = v_subtotal + p_delivery_fee
   where id = v_order.id
   returning * into v_order;

  return v_order;
end;
$$;

-- ---------- Bekor qilish: zaxirani qaytaradi (faqat bir marta) ----------
create or replace function public.cancel_order(p_order uuid)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if not v_order.stock_returned then
    update public.products p
       set stock = p.stock + oi.qty, updated_at = now()
      from public.order_items oi
     where oi.order_id = p_order and oi.product_id = p.id;
  end if;

  update public.orders
     set status = 'cancelled', stock_returned = true, updated_at = now()
   where id = p_order
   returning * into v_order;
  return v_order;
end;
$$;

revoke all on function public.place_order(bigint, jsonb, text, jsonb, bigint, numeric, text) from public, anon, authenticated;
revoke all on function public.cancel_order(uuid) from public, anon, authenticated;
grant execute on function public.place_order(bigint, jsonb, text, jsonb, bigint, numeric, text) to service_role;
grant execute on function public.cancel_order(uuid) to service_role;

-- ---------- Rasmlar uchun ochiq bucket (yuklash faqat server orqali) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- ---------- Huquqlar: faqat service_role ----------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

-- ---------- Yetkazib berish usullari (do'kon / Yandex Go) ----------
alter table public.settings
  add column if not exists store_address text,
  add column if not exists store_delivery_min bigint not null default 100000 check (store_delivery_min >= 0),
  add column if not exists store_delivery_fee bigint not null default 0 check (store_delivery_fee >= 0),
  add column if not exists yandex_enabled boolean not null default true,
  add column if not exists yandex_class text not null default 'express' check (yandex_class in ('courier','express'));
alter table public.orders
  add column if not exists delivery_method text not null default 'store' check (delivery_method in ('store','yandex')),
  add column if not exists yandex_claim_id text,
  add column if not exists yandex_status text,
  add column if not exists yandex_price numeric(14,2);
alter table public.settings add column if not exists taxi_class text not null default 'econom' check (taxi_class in ('econom','business','comfortplus','minivan'));
alter table public.settings
  add column if not exists open_time time not null default '08:00',
  add column if not exists close_time time not null default '23:00',
  add column if not exists orders_paused boolean not null default false;
