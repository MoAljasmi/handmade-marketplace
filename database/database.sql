-- =====================================================================
--  Baytna (بيتنا) - Handmade Products Marketplace
--  INT424 Final Project - Supabase (PostgreSQL) database script
--  The website is in Arabic and English, so the catalogue keeps both:
--  name / name_ar, description / description_ar, and so on.
--  Home businesses register on the website, an administrator approves
--  them, and then they add and manage their own products.
--
--  How to use:
--    Supabase Dashboard -> SQL Editor -> New query -> paste this whole
--    file -> Run.  Running it again resets every table and sample row.
--
--  Contents
--    0. Reset
--    1. Tables (category, customers, businesses, product, orders,
--       order_items, reviews)
--    2. Indexes
--    3. View used by the shop and smart search (product_catalog)
--    4. Functions and triggers (business rules enforced by the database)
--    5. Row Level Security (RLS) policies
--    6. Privileges (which columns each role may touch)
--    7. Analytics and order functions (administrators and sellers)
--    8. Product photo storage (Supabase Storage)
--    9. Sample data
--   10. Useful queries (admin account, smart search examples)
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. Reset
-- ---------------------------------------------------------------------
drop trigger  if exists on_auth_user_created on auth.users;
drop view     if exists public.product_catalog;
drop table    if exists public.reviews     cascade;
drop table    if exists public.order_items cascade;
drop table    if exists public.orders      cascade;
drop table    if exists public.customers   cascade;
drop table    if exists public.product     cascade;
drop table    if exists public.businesses  cascade;
drop table    if exists public.category    cascade;
drop function if exists public.handle_new_user()         cascade;
drop function if exists public.is_admin()                cascade;
drop function if exists public.prepare_order_item()      cascade;
drop function if exists public.recalculate_order_total() cascade;
drop function if exists public.restore_stock_on_cancel() cascade;
drop function if exists public.set_review_fields()       cascade;
drop function if exists public.get_dashboard_stats()     cascade;
drop function if exists public.can_see_business(bigint)  cascade;
drop function if exists public.owns_business(bigint)     cascade;
drop function if exists public.has_approved_business()   cascade;
drop function if exists public.business_before_update()  cascade;
drop function if exists public.review_business(bigint, boolean) cascade;
drop function if exists public.get_seller_stats()        cascade;
drop function if exists public.get_seller_orders()       cascade;
drop function if exists public.check_order_status()      cascade;
drop function if exists public.mark_order_ready(bigint)  cascade;
drop function if exists public.confirm_pickup(bigint, bigint) cascade;
drop policy   if exists "Sellers upload photos to their own folder" on storage.objects;
drop policy   if exists "Sellers can see their own photos"          on storage.objects;
drop policy   if exists "Sellers can delete their own photos"       on storage.objects;


-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

-- Product categories (jewelry, candles, ...)
create table public.category (
    category_id  bigint generated always as identity primary key,
    name            varchar(60)  not null unique,      -- English
    name_ar         varchar(60),                        -- Arabic
    slug            varchar(60)  not null unique,
    description     text,
    description_ar  text,
    image_url       text
);

-- One row per registered user (linked 1-to-1 with Supabase Auth users)
create table public.customers (
    customer_id  uuid          primary key references auth.users (id) on delete cascade,
    full_name    varchar(100)  not null,
    email        varchar(255)  not null unique,
    phone        varchar(20),
    city         varchar(60),
    address      text,
    is_admin     boolean       not null default false,
    created_at   timestamptz   not null default now()
);

-- Home businesses (makers) that sell on Baytna. Any registered customer
-- can open one business; it appears in the shop after an administrator
-- approves it. The sample businesses have no owner account.
create table public.businesses (
    business_id     bigint generated always as identity primary key,
    owner_id        uuid          unique default auth.uid()
                                  references public.customers (customer_id) on delete set null,
    name            varchar(80)   not null check (char_length(trim(name)) >= 2),     -- English
    name_ar         varchar(80)   not null check (char_length(trim(name_ar)) >= 2), -- Arabic
    description     text          check (char_length(description) <= 600),
    description_ar  text          check (char_length(description_ar) <= 600),
    city            varchar(60)   not null
                    check (city in ('Abu Dhabi', 'Dubai', 'Sharjah', 'Ajman',
                                    'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah')),
    status          varchar(20)   not null default 'pending'
                    check (status in ('pending', 'approved', 'rejected')),
    created_at      timestamptz   not null default now(),
    reviewed_at     timestamptz                                      -- when an admin decided
);

-- Handmade products sold on the marketplace (each one belongs to a home business)
create table public.product (
    product_id   bigint generated always as identity primary key,
    category_id  bigint        not null references public.category (category_id) on delete restrict,
    business_id  bigint        not null references public.businesses (business_id) on delete restrict,
    name            varchar(120)  not null check (char_length(trim(name)) >= 2),   -- English
    name_ar         varchar(120),                                                   -- Arabic
    description     text          not null check (char_length(description) <= 2000),
    description_ar  text          check (char_length(description_ar) <= 2000),
    price           numeric(10,2) not null check (price > 0 and price <= 100000),  -- AED, VAT included
    stock           integer       not null default 0 check (stock between 0 and 10000),
    materials       varchar(160),
    materials_ar    varchar(160),
    image_url       text          check (image_url ~ '^(https://|images/)'),        -- product photo
    is_featured  boolean       not null default false,
    created_at   timestamptz   not null default now()
);

-- Orders placed at checkout
create table public.orders (
    order_id          bigint generated always as identity primary key,
    customer_id       uuid          not null default auth.uid()
                                    references public.customers (customer_id) on delete cascade,
    order_date        timestamptz   not null default now(),
    status            varchar(20)   not null default 'pending'
                      check (status in ('pending', 'processing', 'shipped', 'delivered', 'cancelled')),
    shipping_name     varchar(100)  not null,
    shipping_phone    varchar(20)   not null,
    shipping_city     varchar(60)   not null,
    shipping_address  text          not null,
    payment_method    varchar(30)   not null
                      check (payment_method in ('cash_on_delivery', 'card_on_delivery')),
    notes             text          check (char_length(notes) <= 500),
    subtotal          numeric(10,2) not null default 0,   -- sum of items (VAT included)
    delivery_fee      numeric(10,2) not null default 0,
    vat               numeric(10,2) not null default 0,   -- 5% VAT contained in the total
    total             numeric(10,2) not null default 0
);

-- Products inside each order
create table public.order_items (
    order_item_id  bigint generated always as identity primary key,
    order_id       bigint        not null references public.orders (order_id) on delete cascade,
    product_id     bigint        not null references public.product (product_id) on delete restrict,
    quantity       integer       not null check (quantity between 1 and 20),
    unit_price     numeric(10,2) not null check (unit_price > 0),   -- copied from product by trigger
    ready_at       timestamptz,     -- the home business has it ready for pickup
    picked_up_at   timestamptz,     -- Baytna picked it up from the home business
    unique (order_id, product_id),
    constraint order_items_pickup_after_ready check (picked_up_at is null or ready_at is not null)
);

-- Product reviews and ratings (additional feature of Project 3)
create table public.reviews (
    review_id      bigint generated always as identity primary key,
    product_id     bigint        not null references public.product (product_id) on delete cascade,
    customer_id    uuid          not null default auth.uid()
                                 references public.customers (customer_id) on delete cascade,
    reviewer_name  varchar(100)  not null,                     -- filled by trigger, e.g. "Mariam K."
    rating         smallint      not null check (rating between 1 and 5),
    comment        text          check (char_length(comment) <= 1000),
    created_at     timestamptz   not null default now(),
    updated_at     timestamptz,
    unique (product_id, customer_id)                           -- one review per customer per product
);


-- ---------------------------------------------------------------------
-- 2. Indexes (speed up filtering, joins and sorting)
-- ---------------------------------------------------------------------
create index product_category_idx    on public.product (category_id);
create index product_business_idx    on public.product (business_id);
create unique index businesses_name_idx on public.businesses (lower(name));   -- no two shops with the same name
create index product_price_idx       on public.product (price);
create index orders_customer_idx     on public.orders (customer_id);
create index order_items_order_idx   on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);
create index reviews_product_idx     on public.reviews (product_id);


-- ---------------------------------------------------------------------
-- 3. View: product + category + home business + average rating
--    Used by the shop pages and the smart search (Arabic and English).
--    "artisan" is the name of the home business that made the product.
--    security_invoker = true means the caller's RLS rules still apply,
--    so products of businesses that are not approved stay hidden.
-- ---------------------------------------------------------------------
create view public.product_catalog
with (security_invoker = true) as
select
    p.product_id,
    p.name,
    p.description,
    p.price,
    p.stock,
    b.name                                         as artisan,
    p.materials,
    p.image_url,
    p.is_featured,
    p.created_at,
    p.category_id,
    c.name                                         as category_name,
    c.slug                                         as category_slug,
    coalesce(round(avg(r.rating)::numeric, 1), 0)  as avg_rating,
    count(r.review_id)                             as review_count,
    p.name_ar,
    p.description_ar,
    b.name_ar                                      as artisan_ar,
    p.materials_ar,
    c.name_ar                                      as category_name_ar,
    p.business_id,
    b.city                                         as business_city
from public.product p
join public.category c     on c.category_id = p.category_id
join public.businesses b   on b.business_id = p.business_id
left join public.reviews r on r.product_id  = p.product_id
group by p.product_id, c.category_id, b.business_id;


-- ---------------------------------------------------------------------
-- 4. Functions and triggers
-- ---------------------------------------------------------------------

-- 4.1 Create a customers row automatically when someone registers
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.customers (customer_id, email, full_name, phone)
    values (
        new.id,
        coalesce(new.email, ''),
        coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
        nullif(trim(new.raw_user_meta_data ->> 'phone'), '')
    )
    on conflict (customer_id) do nothing;
    return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Users who registered before this script was run also get a customers row
insert into public.customers (customer_id, email, full_name, phone)
select id,
       coalesce(email, ''),
       coalesce(nullif(trim(raw_user_meta_data ->> 'full_name'), ''), split_part(email, '@', 1)),
       nullif(trim(raw_user_meta_data ->> 'phone'), '')
from auth.users
on conflict (customer_id) do nothing;

-- 4.2 Is the logged-in user an administrator?
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(
        (select c.is_admin from public.customers c where c.customer_id = auth.uid()),
        false
    );
$$;

-- 4.3 Before an order item is saved:
--     * take the real price from the product table (the browser cannot change prices)
--     * check the stock and reduce it in the same transaction
create function public.prepare_order_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_price numeric(10,2);
    v_name  text;
begin
    update public.product
       set stock = stock - new.quantity
     where product_id = new.product_id
       and stock >= new.quantity
    returning price into v_price;

    if not found then
        select name into v_name from public.product where product_id = new.product_id;
        raise exception 'Not enough stock for "%"', coalesce(v_name, 'this product');
    end if;

    new.unit_price := v_price;
    return new;
end;
$$;

create trigger order_items_before_insert
before insert on public.order_items
for each row execute function public.prepare_order_item();

-- 4.4 After items are added: recalculate the order totals on the server
--     Prices include 5% VAT; delivery is AED 15, free from AED 200.
create function public.recalculate_order_total()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_subtotal numeric(10,2);
    v_delivery numeric(10,2);
begin
    select coalesce(sum(quantity * unit_price), 0)
      into v_subtotal
      from public.order_items
     where order_id = new.order_id;

    v_delivery := case when v_subtotal >= 200 then 0 else 15 end;

    update public.orders
       set subtotal     = v_subtotal,
           delivery_fee = v_delivery,
           total        = v_subtotal + v_delivery,
           vat          = round((v_subtotal + v_delivery) * 5 / 105, 2)
     where order_id = new.order_id;

    return null;
end;
$$;

create trigger order_items_after_insert
after insert on public.order_items
for each row execute function public.recalculate_order_total();

-- 4.5 When an order is cancelled, put its products back in stock
create function public.restore_stock_on_cancel()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.status = 'cancelled' and old.status <> 'cancelled' then
        update public.product p
           set stock = p.stock + oi.quantity
          from public.order_items oi
         where oi.order_id = new.order_id
           and oi.product_id = p.product_id;
    end if;
    return null;
end;
$$;

create trigger orders_after_status_update
after update of status on public.orders
for each row execute function public.restore_stock_on_cancel();

-- 4.6 Reviews: show a short reviewer name ("Mariam K.") taken from the
--     customer's profile, so nobody can post under someone else's name
create function public.set_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_full  text;
    v_parts text[];
begin
    if tg_op = 'INSERT' then
        select trim(full_name) into v_full from public.customers where customer_id = new.customer_id;
        v_parts := regexp_split_to_array(coalesce(nullif(v_full, ''), 'Customer'), '\s+');
        new.reviewer_name := v_parts[1]
            || case when array_length(v_parts, 1) > 1
                    then ' ' || left(v_parts[array_length(v_parts, 1)], 1) || '.'
                    else '' end;
        new.created_at := now();
    else
        new.updated_at := now();
    end if;
    return new;
end;
$$;

create trigger reviews_before_write
before insert or update on public.reviews
for each row execute function public.set_review_fields();

-- 4.7 Helpers used by the RLS policies on product and storage.
--     security definer lets them read businesses.owner_id without
--     giving visitors access to that column.
create function public.can_see_business(p_business_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.businesses b
         where b.business_id = p_business_id
           and (b.status = 'approved' or b.owner_id = auth.uid())
    );
$$;

-- true when the logged-in user owns this business and it is approved
create function public.owns_business(p_business_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.businesses b
         where b.business_id = p_business_id
           and b.owner_id = auth.uid()
           and b.status = 'approved'
    );
$$;

create function public.has_approved_business()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.businesses b
         where b.owner_id = auth.uid() and b.status = 'approved'
    );
$$;

-- 4.8 When the owner edits a rejected request, it goes back for review
--     (also when the owner is an administrator)
create function public.business_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if old.status = 'rejected' and new.status = 'rejected' and old.owner_id = auth.uid() then
        new.status      := 'pending';
        new.reviewed_at := null;
    end if;
    return new;
end;
$$;

create trigger businesses_before_update
before update on public.businesses
for each row execute function public.business_before_update();

-- 4.9 Administrators approve or reject a pending home business
create function public.review_business(p_business_id bigint, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not public.is_admin() then
        raise exception 'Access denied: administrators only' using errcode = '42501';
    end if;

    update public.businesses
       set status      = case when p_approve then 'approved' else 'rejected' end,
           reviewed_at = now()
     where business_id = p_business_id
       and status = 'pending';

    if not found then
        raise exception 'This request was already reviewed' using errcode = 'P0002';
    end if;
end;
$$;

-- 4.10 An order's status only moves forward:
--      pending -> processing -> shipped (out for delivery) -> delivered,
--      and it can be cancelled until it is out for delivery. It is
--      processing once a home business has its products ready, and out
--      for delivery only when Baytna has picked up every product.
create function public.check_order_status()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if new.status is not distinct from old.status then
        return new;
    end if;
    if not (
           (old.status = 'pending'    and new.status in ('processing', 'cancelled'))
        or (old.status = 'processing' and new.status in ('shipped', 'cancelled'))
        or (old.status = 'shipped'    and new.status = 'delivered')
    ) then
        raise exception 'Order status cannot change from % to %', old.status, new.status
            using errcode = '23514';
    end if;
    if new.status = 'processing' and not exists (
        select 1 from public.order_items where order_id = new.order_id and ready_at is not null
    ) then
        raise exception 'No home business has this order ready yet' using errcode = '23514';
    end if;
    if new.status = 'shipped' and exists (
        select 1 from public.order_items where order_id = new.order_id and picked_up_at is null
    ) then
        raise exception 'Baytna has not picked up every product of this order yet' using errcode = '23514';
    end if;
    return new;
end;
$$;

create trigger orders_before_status_update
before update of status on public.orders
for each row execute function public.check_order_status();


-- ---------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------
alter table public.category    enable row level security;
alter table public.businesses  enable row level security;
alter table public.product     enable row level security;
alter table public.customers   enable row level security;
alter table public.orders      enable row level security;
alter table public.order_items enable row level security;
alter table public.reviews     enable row level security;

-- category: public catalogue
create policy "Anyone can view categories"
    on public.category for select
    to anon, authenticated
    using (true);

-- businesses: approved shops are public; owners see and edit their own;
--             administrators see every request (approval: review_business)
create policy "Anyone can view approved businesses, owners their own"
    on public.businesses for select
    to anon, authenticated
    using (status = 'approved' or owner_id = auth.uid() or public.is_admin());

create policy "Customers can open one business for themselves"
    on public.businesses for insert
    to authenticated
    with check (owner_id = auth.uid() and status = 'pending');

create policy "Owners can edit their own business"
    on public.businesses for update
    to authenticated
    using (owner_id = auth.uid())
    with check (owner_id = auth.uid());

-- product: everyone browses the products of approved businesses; the owner
--          of an approved business manages its own products; admins manage all
create policy "Anyone can view products of approved businesses"
    on public.product for select
    to anon, authenticated
    using (public.can_see_business(business_id) or public.is_admin());

create policy "Sellers and admins can add products"
    on public.product for insert
    to authenticated
    with check (public.owns_business(business_id) or public.is_admin());

create policy "Sellers and admins can update products"
    on public.product for update
    to authenticated
    using (public.owns_business(business_id) or public.is_admin())
    with check (public.owns_business(business_id) or public.is_admin());

create policy "Sellers and admins can delete products"
    on public.product for delete
    to authenticated
    using (public.owns_business(business_id) or public.is_admin());

-- customers: each user sees and edits only their own profile
create policy "Customers can view their own profile"
    on public.customers for select
    to authenticated
    using (customer_id = auth.uid() or public.is_admin());

create policy "Customers can update their own profile"
    on public.customers for update
    to authenticated
    using (customer_id = auth.uid())
    with check (customer_id = auth.uid());

-- orders: each user sees, places and cancels only their own orders
create policy "Customers can view their own orders"
    on public.orders for select
    to authenticated
    using (customer_id = auth.uid() or public.is_admin());

create policy "Customers can place their own orders"
    on public.orders for insert
    to authenticated
    with check (customer_id = auth.uid() and status = 'pending');

create policy "Customers can cancel their own pending orders"
    on public.orders for update
    to authenticated
    using (customer_id = auth.uid() and status = 'pending')
    with check (customer_id = auth.uid() and status in ('pending', 'cancelled'));

-- Administrators mark orders delivered or cancel them (the trigger in 4.10
-- checks each step; the column privileges below limit updates to the status)
create policy "Administrators can update order status"
    on public.orders for update
    to authenticated
    using (public.is_admin())
    with check (public.is_admin());

-- order_items: visible and insertable only through the customer's own orders
create policy "Customers can view items of their own orders"
    on public.order_items for select
    to authenticated
    using (exists (
        select 1 from public.orders o
         where o.order_id = order_items.order_id
           and (o.customer_id = auth.uid() or public.is_admin())
    ));

create policy "Customers can add items to their own pending orders"
    on public.order_items for insert
    to authenticated
    with check (exists (
        select 1 from public.orders o
         where o.order_id = order_items.order_id
           and o.customer_id = auth.uid()
           and o.status = 'pending'
    ));

-- reviews: public to read; only verified buyers can write; owners edit/delete
create policy "Anyone can read reviews"
    on public.reviews for select
    to anon, authenticated
    using (true);

create policy "Verified buyers can review products they bought"
    on public.reviews for insert
    to authenticated
    with check (
        customer_id = auth.uid()
        and exists (
            select 1
              from public.order_items oi
              join public.orders o on o.order_id = oi.order_id
             where o.customer_id = auth.uid()
               and oi.product_id = reviews.product_id
               and o.status <> 'cancelled'
        )
    );

create policy "Customers can edit their own reviews"
    on public.reviews for update
    to authenticated
    using (customer_id = auth.uid())
    with check (customer_id = auth.uid());

create policy "Customers can delete their own reviews, admins can moderate"
    on public.reviews for delete
    to authenticated
    using (customer_id = auth.uid() or public.is_admin());


-- ---------------------------------------------------------------------
-- 6. Privileges
--    RLS decides WHICH ROWS a user can reach; these grants decide WHICH
--    COLUMNS. Example: a customer may update their phone number but can
--    never set is_admin, change an order total or edit a unit price.
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

revoke all on public.category, public.businesses, public.product, public.customers,
              public.orders, public.order_items, public.reviews
         from anon, authenticated;

-- Public catalogue
grant select on public.category, public.product, public.reviews, public.product_catalog
   to anon, authenticated;

-- Home businesses: visitors see the shop profile but not who owns it;
-- owners can never set status (only review_business() can)
grant select (business_id, name, name_ar, description, description_ar, city, status, created_at)
   on public.businesses to anon;
grant select on public.businesses to authenticated;
grant insert (name, name_ar, description, description_ar, city) on public.businesses to authenticated;
grant update (name, name_ar, description, description_ar, city) on public.businesses to authenticated;

-- Products (RLS: the owner of an approved business, or an administrator).
-- is_featured stays with the administrators; a product never changes business.
grant insert (category_id, business_id, name, name_ar, description, description_ar,
              price, stock, materials, materials_ar, image_url) on public.product to authenticated;
grant update (category_id, name, name_ar, description, description_ar,
              price, stock, materials, materials_ar, image_url) on public.product to authenticated;
grant delete on public.product to authenticated;

-- Customer profile
grant select on public.customers to authenticated;
grant update (full_name, phone, city, address) on public.customers to authenticated;

-- Orders
grant select on public.orders to authenticated;
grant insert (shipping_name, shipping_phone, shipping_city, shipping_address, payment_method, notes)
   on public.orders to authenticated;
grant update (status) on public.orders to authenticated;

-- Order items (unit_price is set by the trigger, never by the browser)
grant select on public.order_items to authenticated;
grant insert (order_id, product_id, quantity) on public.order_items to authenticated;

-- Reviews
grant insert (product_id, rating, comment) on public.reviews to authenticated;
grant update (rating, comment) on public.reviews to authenticated;
grant delete on public.reviews to authenticated;

grant usage on all sequences in schema public to authenticated;

-- Functions callable from the website and used by the RLS policies
revoke execute on function public.is_admin()                  from public;
revoke execute on function public.can_see_business(bigint)    from public;
revoke execute on function public.owns_business(bigint)       from public;
revoke execute on function public.has_approved_business()     from public;
revoke execute on function public.review_business(bigint, boolean) from public;
grant  execute on function public.is_admin()                  to anon, authenticated;
grant  execute on function public.can_see_business(bigint)    to anon, authenticated;
grant  execute on function public.owns_business(bigint)       to authenticated;
grant  execute on function public.has_approved_business()     to authenticated;
grant  execute on function public.review_business(bigint, boolean) to authenticated;


-- ---------------------------------------------------------------------
-- 7. Analytics and orders
-- 7.1 Dashboard for administrators: totals only, never customer names,
--     e-mails or addresses.
-- ---------------------------------------------------------------------
create function public.get_dashboard_stats()
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    result json;
begin
    if not public.is_admin() then
        raise exception 'Access denied: administrators only' using errcode = '42501';
    end if;

    select json_build_object(
        'total_products',    (select count(*) from product),
        'total_stock_units', (select coalesce(sum(stock), 0) from product),
        'total_customers',   (select count(*) from customers),
        'total_orders',      (select count(*) from orders where status <> 'cancelled' and total > 0),
        'cancelled_orders',  (select count(*) from orders where status = 'cancelled'),
        'total_sales',       (select coalesce(sum(total), 0) from orders where status <> 'cancelled' and total > 0),
        'avg_order_value',   (select coalesce(round(avg(total), 2), 0) from orders where status <> 'cancelled' and total > 0),
        'total_reviews',     (select count(*) from reviews),
        'avg_rating',        (select coalesce(round(avg(rating), 1), 0) from reviews),
        'total_businesses',  (select count(*) from businesses where status = 'approved'),
        'pending_businesses',(select count(*) from businesses where status = 'pending'),

        'top_products', (
            select coalesce(json_agg(t), '[]'::json) from (
                select p.product_id, p.name, p.name_ar,
                       sum(oi.quantity)                 as units_sold,
                       sum(oi.quantity * oi.unit_price) as revenue
                  from order_items oi
                  join orders  o on o.order_id   = oi.order_id
                  join product p on p.product_id = oi.product_id
                 where o.status <> 'cancelled'
                 group by p.product_id, p.name, p.name_ar
                 order by units_sold desc, revenue desc
                 limit 5
            ) t),

        'top_rated', (
            select coalesce(json_agg(t), '[]'::json) from (
                select product_id, name, name_ar, avg_rating, review_count
                  from product_catalog
                 where review_count > 0
                 order by avg_rating desc, review_count desc
                 limit 5
            ) t),

        'low_stock', (
            select coalesce(json_agg(t), '[]'::json) from (
                select product_id, name, name_ar, stock
                  from product
                 where stock <= 5
                 order by stock, name
            ) t),

        'sales_by_category', (
            select coalesce(json_agg(t), '[]'::json) from (
                select c.name as category, c.name_ar as category_ar,
                       coalesce(sum(s.quantity * s.unit_price), 0) as revenue,
                       coalesce(sum(s.quantity), 0)                as units
                  from category c
                  left join (
                        select p.category_id, oi.quantity, oi.unit_price
                          from order_items oi
                          join orders  o on o.order_id   = oi.order_id
                          join product p on p.product_id = oi.product_id
                         where o.status <> 'cancelled'
                  ) s on s.category_id = c.category_id
                 group by c.category_id, c.name, c.name_ar
                 order by revenue desc, c.name
            ) t),

        'orders_by_status', (
            select coalesce(json_agg(t), '[]'::json) from (
                select status, count(*) as orders
                  from orders
                 where total > 0
                 group by status
                 order by orders desc
            ) t),

        'sales_last_14_days', (
            select coalesce(json_agg(t order by t.day), '[]'::json) from (
                select d::date                   as day,
                       coalesce(sum(o.total), 0) as revenue,
                       count(o.order_id)         as orders
                  from generate_series(current_date - 13, current_date, interval '1 day') d
                  left join orders o
                         on o.order_date::date = d::date
                        and o.status <> 'cancelled'
                        and o.total > 0
                 group by d
            ) t)
    ) into result;

    return result;
end;
$$;

revoke execute on function public.get_dashboard_stats() from public, anon;
grant  execute on function public.get_dashboard_stats() to authenticated;

-- 7.2 Sales of the logged-in seller's own products (no customer details)
create function public.get_seller_stats()
returns table (product_id bigint, units_sold bigint, revenue numeric)
language sql
stable
security definer
set search_path = public
as $$
    select p.product_id,
           coalesce(sum(s.quantity), 0)::bigint,
           coalesce(sum(s.quantity * s.unit_price), 0)
      from public.product p
      join public.businesses b on b.business_id = p.business_id
      left join (
            select oi.product_id, oi.quantity, oi.unit_price
              from public.order_items oi
              join public.orders o on o.order_id = oi.order_id
             where o.status <> 'cancelled'
      ) s on s.product_id = p.product_id
     where b.owner_id = auth.uid()
     group by p.product_id;
$$;

revoke execute on function public.get_seller_stats() from public, anon;
grant  execute on function public.get_seller_stats() to authenticated;

-- 7.3 The order lines of the logged-in seller's products, with the time
--     they were ready and picked up. No customer name, phone or address:
--     Baytna delivers.
create function public.get_seller_orders()
returns table (order_id bigint, order_date timestamptz, status varchar, shipping_city varchar,
               product_id bigint, name varchar, name_ar varchar, quantity integer, unit_price numeric,
               ready_at timestamptz, picked_up_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
    select o.order_id, o.order_date, o.status, o.shipping_city,
           p.product_id, p.name, p.name_ar, oi.quantity, oi.unit_price,
           oi.ready_at, oi.picked_up_at
      from public.order_items oi
      join public.orders o     on o.order_id = oi.order_id
      join public.product p    on p.product_id = oi.product_id
      join public.businesses b on b.business_id = p.business_id
     where b.owner_id = auth.uid()
     order by o.order_date desc, o.order_id desc, p.name;
$$;

revoke execute on function public.get_seller_orders() from public, anon;
grant  execute on function public.get_seller_orders() to authenticated;

-- 7.4 A home business marks all its products in an order as ready for
--     pickup. The first business to do so moves the order to processing.
create function public.mark_order_ready(p_order_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_status varchar(20);
begin
    -- lock the order so a pickup or a cancel cannot happen at the same moment
    select status into v_status from public.orders where order_id = p_order_id for update;

    if not exists (
        select 1
          from public.order_items oi
          join public.product p    on p.product_id = oi.product_id
          join public.businesses b on b.business_id = p.business_id
         where oi.order_id = p_order_id
           and b.owner_id = auth.uid()
    ) then
        raise exception 'This order has none of your products' using errcode = '42501';
    end if;
    if v_status not in ('pending', 'processing') then
        raise exception 'This order can no longer be prepared' using errcode = 'P0001';
    end if;

    update public.order_items oi
       set ready_at = now()
      from public.product p, public.businesses b
     where oi.order_id = p_order_id
       and p.product_id = oi.product_id
       and b.business_id = p.business_id
       and b.owner_id = auth.uid()
       and oi.ready_at is null;

    if v_status = 'pending' then
        update public.orders set status = 'processing' where order_id = p_order_id;
    end if;
end;
$$;

-- 7.5 An administrator records that Baytna picked up one home business's
--     products. A business with no owner account (the sample businesses)
--     is handled by the Baytna team, so it skips the ready step. When every
--     product is picked up the order is out for delivery (shipped).
--     Returns the order's new status.
create function public.confirm_pickup(p_order_id bigint, p_business_id bigint)
returns varchar
language plpgsql
security definer
set search_path = public
as $$
declare
    v_status    varchar(20);
    v_has_owner boolean;
    v_lines     integer;
begin
    if not public.is_admin() then
        raise exception 'Only administrators can confirm a pickup' using errcode = '42501';
    end if;

    select status into v_status from public.orders where order_id = p_order_id for update;
    if v_status is null or v_status not in ('pending', 'processing') then
        raise exception 'This order can no longer be picked up' using errcode = 'P0001';
    end if;

    select owner_id is not null into v_has_owner
      from public.businesses where business_id = p_business_id;

    update public.order_items oi
       set ready_at     = coalesce(oi.ready_at, now()),
           picked_up_at = now()
      from public.product p
     where oi.order_id = p_order_id
       and p.product_id = oi.product_id
       and p.business_id = p_business_id
       and oi.picked_up_at is null
       and (oi.ready_at is not null or not v_has_owner);
    get diagnostics v_lines = row_count;
    if v_lines = 0 then
        raise exception 'Nothing is ready to pick up from this home business' using errcode = 'P0001';
    end if;

    if v_status = 'pending' then
        update public.orders set status = 'processing' where order_id = p_order_id;
        v_status := 'processing';
    end if;
    if not exists (select 1 from public.order_items where order_id = p_order_id and picked_up_at is null) then
        update public.orders set status = 'shipped' where order_id = p_order_id;
        v_status := 'shipped';
    end if;
    return v_status;
end;
$$;

revoke execute on function public.mark_order_ready(bigint)       from public, anon;
revoke execute on function public.confirm_pickup(bigint, bigint) from public, anon;
grant  execute on function public.mark_order_ready(bigint)       to authenticated;
grant  execute on function public.confirm_pickup(bigint, bigint) to authenticated;


-- ---------------------------------------------------------------------
-- 8. Product photo storage (Supabase Storage)
--    Public bucket: anyone can view the photos. Only the owner of an
--    approved business can upload, and only into a folder named after
--    their own user id (e.g. 5f1c.../1733241234.jpg). 2 MB, JPG/PNG/WebP.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
   set public             = excluded.public,
       file_size_limit    = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types;

create policy "Sellers upload photos to their own folder"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'product-images'
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.has_approved_business()
    );

create policy "Sellers can see their own photos"
    on storage.objects for select
    to authenticated
    using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "Sellers can delete their own photos"
    on storage.objects for delete
    to authenticated
    using (bucket_id = 'product-images' and (storage.foldername(name))[1] = auth.uid()::text);


-- ---------------------------------------------------------------------
-- 9. Sample data (English and Arabic)
-- ---------------------------------------------------------------------
insert into public.category (name, name_ar, slug, description, description_ar, image_url) values
    ('Handmade Jewelry', 'مجوهرات يدوية', 'jewelry',
     'Rings, necklaces and bracelets shaped by hand by local makers.',
     'خواتم وقلائد وأساور يشكّلها صنّاع محليون بأيديهم.',
     'images/categories/jewelry.svg'),
    ('Decorations', 'ديكور', 'decorations',
     'Pottery, palm-leaf weaving and wall art for a warmer home.',
     'فخار وسعفيات ولوحات جدارية تمنح بيتك دفئًا.',
     'images/categories/decorations.svg'),
    ('Candles', 'شموع', 'candles',
     'Hand-poured soy and beeswax candles with scents of the region.',
     'شموع من الصويا وشمع العسل مصبوبة يدويًا بروائح من المنطقة.',
     'images/categories/candles.svg'),
    ('Accessories', 'إكسسوارات', 'accessories',
     'Bags, wallets and scarves stitched and dyed by hand.',
     'حقائب ومحافظ وأوشحة مخيطة ومصبوغة يدويًا.',
     'images/categories/accessories.svg'),
    ('Gifts', 'هدايا', 'gifts',
     'Gift sets and keepsakes for Eid, Ramadan and every celebration.',
     'أطقم هدايا وتذكارات للعيد ورمضان وكل مناسبة.',
     'images/categories/gifts.svg');

-- The sample home businesses are already approved and have no owner account.
insert into public.businesses (name, name_ar, city, description, description_ar, status, reviewed_at) values
    ('Mariam Al Ketbi', 'مريم الكتبي', 'Sharjah',
     'Silver and brass jewellery engraved by hand with Emirati patterns.',
     'مجوهرات من الفضة والنحاس محفورة يدويًا بنقوش إماراتية.', 'approved', now()),
    ('Noura Jewels', 'مجوهرات نورة', 'Abu Dhabi',
     'Pearl jewellery inspired by the pearl-diving heritage of the Gulf.',
     'مجوهرات لؤلؤ مستوحاة من تراث الغوص في الخليج.', 'approved', now()),
    ('Layla Crafts', 'مشغولات ليلى', 'Ajman',
     'Colourful beadwork strung by hand: bracelets, phone straps and small gifts.',
     'مشغولات خرز ملونة منظومة يدويًا: أساور وعلّاقات هواتف وهدايا صغيرة.', 'approved', now()),
    ('Al Hajar Pottery', 'فخار الحجر', 'Ras Al Khaimah',
     'Wheel-thrown pottery and stoneware glazed in desert tones.',
     'فخار مشكّل على العجلة ومطلي بألوان الصحراء.', 'approved', now()),
    ('Fatima Khoos Studio', 'استوديو فاطمة للخوص', 'Fujairah',
     'Palm-leaf (khoos) weaving and Sadu textiles made the traditional way.',
     'سعفيات الخوص ونسيج السدو بالطريقة التقليدية.', 'approved', now()),
    ('Hamad Ink', 'حبر حمد', 'Dubai',
     'Original Arabic calligraphy written with a reed pen.',
     'لوحات خط عربي أصلية مكتوبة بقلم القصب.', 'approved', now()),
    ('Knot & Loom', 'عقدة ونول', 'Dubai',
     'Macrame and woven wall hangings knotted by hand.',
     'معلّقات مكرمية ونسيج معقودة يدويًا.', 'approved', now()),
    ('Bukhoor Light Co.', 'نور البخور', 'Sharjah',
     'Soy candles with oud, amber, rose and saffron scents.',
     'شموع صويا بروائح العود والعنبر والورد والزعفران.', 'approved', now()),
    ('Hive & Wick', 'خلية وفتيل', 'Umm Al Quwain',
     'Pure beeswax candles and goat-milk soap.',
     'شموع من شمع العسل الخالص وصابون بحليب الماعز.', 'approved', now()),
    ('Saif Leatherworks', 'جلديات سيف', 'Abu Dhabi',
     'Full-grain leather goods stitched by hand.',
     'مصنوعات من الجلد الطبيعي مخيطة يدويًا.', 'approved', now()),
    ('Indigo Atelier', 'مشغل النيلي', 'Abu Dhabi',
     'Silk and cotton dyed by hand with natural indigo and pomegranate.',
     'حرير وقطن مصبوغ يدويًا بالنيلة والرمان.', 'approved', now()),
    ('Baytna Studio', 'استوديو بيتنا', 'Dubai',
     'Gift sets put together by the Baytna team from our makers'' products.',
     'أطقم هدايا يجهّزها فريق بيتنا من منتجات صنّاعنا.', 'approved', now()),
    ('Timber Tales', 'حكايات الخشب', 'Ajman',
     'Wooden name plates and keepsakes carved by hand.',
     'لوحات أسماء وتذكارات خشبية محفورة يدويًا.', 'approved', now());

insert into public.product (category_id, business_id, name, name_ar, description, description_ar,
                            price, stock, materials, materials_ar, image_url, is_featured)
select c.category_id, b.business_id, v.name, v.name_ar, v.description, v.description_ar,
       v.price, v.stock, v.materials, v.materials_ar,
       'https://images.unsplash.com/photo-' || v.photo || '?auto=format&fit=crop&w=800&h=1000&q=80',
       v.featured
from (values
    -- Handmade Jewelry
    ('jewelry', 'Sadu Pattern Silver Ring', 'خاتم فضة بنقشة السدو',
     'A sterling silver band engraved by hand with a geometric pattern inspired by traditional Sadu weaving. Polished to a soft satin finish.',
     'خاتم من الفضة الإسترلينية محفور يدويًا بنقشة هندسية مستوحاة من نسيج السدو التقليدي، بلمسة نهائية ناعمة.',
     145.00, 12, 'Mariam Al Ketbi',
     '925 sterling silver', 'فضة إسترلينية عيار 925', true, '1589674781759-c21c37956a44'),
    ('jewelry', 'Pearl Drop Necklace', 'قلادة اللؤلؤة',
     'A single freshwater pearl on a fine gold-plated chain, a tribute to the pearl-diving heritage of the Gulf. Chain length 45 cm.',
     'لؤلؤة مياه عذبة واحدة على سلسلة رفيعة مطلية بالذهب، تحية لتراث الغوص على اللؤلؤ في الخليج. طول السلسلة 45 سم.',
     260.00, 6, 'Noura Jewels',
     'Freshwater pearl, gold-plated brass chain', 'لؤلؤ مياه عذبة، سلسلة نحاس مطلية بالذهب', true, '1682629846138-7db022565bd5'),
    ('jewelry', 'Beaded Desert Bracelet', 'سوار خرز الصحراء',
     'Sand, terracotta and turquoise glass beads strung by hand on a strong stretch cord. One size fits most wrists.',
     'خرز زجاجي بألوان الرمل والطين والفيروز منظوم يدويًا على خيط مطاطي متين. مقاس واحد يناسب معظم المعاصم.',
     75.00, 25, 'Layla Crafts',
     'Glass beads, elastic cord', 'خرز زجاجي، خيط مطاطي', false, '1638768892257-8aec93a524e5'),
    ('jewelry', 'Hammered Brass Earrings', 'أقراط نحاس مطروق',
     'Lightweight drop earrings hammered by hand so each pair catches the light differently. Hypoallergenic hooks.',
     'أقراط خفيفة مطروقة يدويًا، فيلمع كل زوج بطريقة مختلفة. خطافات لا تسبب الحساسية.',
     95.00, 4, 'Mariam Al Ketbi',
     'Hammered brass, hypoallergenic steel hooks', 'نحاس مطروق، خطافات فولاذ مضادة للحساسية', false, '1708220040828-9ab1673681d3'),
    -- Decorations
    ('decorations', 'Hand-Thrown Clay Vase', 'مزهرية فخار مشكّلة يدويًا',
     'Thrown on the wheel and finished with a natural sand-coloured glaze. Every vase has small differences in shape and tone. Height 24 cm.',
     'مشكّلة على عجلة الفخار ومطلية بطلاء طبيعي بلون الرمل. لكل مزهرية اختلافات بسيطة في الشكل واللون. الارتفاع 24 سم.',
     180.00, 8, 'Al Hajar Pottery',
     'Stoneware clay, natural glaze', 'طين حجري، طلاء طبيعي', true, '1677761640321-b80251be00ca'),
    ('decorations', 'Palm Leaf Khoos Basket', 'سلة خوص من سعف النخيل',
     'Woven from dried palm leaves using the traditional Khoos technique. Perfect for fruit, dates or as a planter cover. Diameter 30 cm.',
     'منسوجة من سعف النخيل المجفف بطريقة الخوص التقليدية. مناسبة للفواكه والتمر أو غطاءً لأصيص النبات. القطر 30 سم.',
     120.00, 15, 'Fatima Khoos Studio',
     'Dried palm leaves', 'سعف نخيل مجفف', false, '1687398208176-d31e7fa47606'),
    ('decorations', 'Arabic Calligraphy Wall Art', 'لوحة خط عربي',
     'An original calligraphy piece written with a reed pen on handmade cotton paper and framed in oak. Size 40 x 50 cm.',
     'لوحة خط أصلية مكتوبة بقلم القصب على ورق قطني مصنوع يدويًا، في إطار من خشب البلوط. المقاس 40 × 50 سم.',
     220.00, 3, 'Hamad Ink',
     'Ink on cotton paper, oak frame', 'حبر على ورق قطني، إطار بلوط', false, '1700306692751-1fd5f2b88443'),
    ('decorations', 'Macrame Wall Hanging', 'معلّقة مكرمية جدارية',
     'A soft cotton rope wall hanging knotted by hand on a piece of driftwood. Adds texture to bedrooms and living rooms. Width 45 cm.',
     'معلّقة جدارية من حبال القطن الناعمة معقودة يدويًا على قطعة خشب. تضيف لمسة دافئة لغرف النوم والجلوس. العرض 45 سم.',
     135.00, 0, 'Knot & Loom',
     'Cotton rope, driftwood', 'حبال قطن، خشب طبيعي', false, '1619808799783-db68de98fbe0'),
    -- Candles
    ('candles', 'Oud & Amber Soy Candle', 'شمعة صويا بالعود والعنبر',
     'A hand-poured soy wax candle with warm notes of oud and amber. Cotton wick, around 45 hours of burn time.',
     'شمعة من شمع الصويا مصبوبة يدويًا بنفحات دافئة من العود والعنبر. فتيل قطني ومدة اشتعال نحو 45 ساعة.',
     85.00, 30, 'Bukhoor Light Co.',
     'Soy wax, cotton wick, oud fragrance oil', 'شمع صويا، فتيل قطني، زيت عطري بالعود', true, '1714228499605-367154d9bdb2'),
    ('candles', 'Rose & Saffron Candle', 'شمعة الورد والزعفران',
     'Delicate Taif rose with a touch of saffron, poured in a reusable amber glass jar. Around 40 hours of burn time.',
     'ورد طائفي رقيق مع لمسة زعفران، مصبوبة في برطمان زجاجي يمكن إعادة استخدامه. مدة اشتعال نحو 40 ساعة.',
     90.00, 22, 'Bukhoor Light Co.',
     'Soy wax, rose oil, saffron', 'شمع صويا، زيت ورد، زعفران', false, '1638633552021-c846610e6467'),
    ('candles', 'Beeswax Pillar Candles (Set of 3)', 'شموع أعمدة من شمع العسل (3 قطع)',
     'Three pure beeswax pillars rolled by hand. Beeswax burns slowly and cleanly with a gentle honey scent.',
     'ثلاث شموع أعمدة من شمع العسل الخالص ملفوفة يدويًا. يشتعل شمع العسل ببطء ونظافة مع رائحة عسل خفيفة.',
     110.00, 5, 'Hive & Wick',
     'Pure beeswax, cotton wick', 'شمع عسل خالص، فتيل قطني', false, '1636714528228-f469eefb3eef'),
    ('candles', 'Date Palm Candle in Clay Pot', 'شمعة التمر في وعاء فخار',
     'A sweet date and cardamom scented candle poured into a small handmade clay pot that you can reuse after the candle ends.',
     'شمعة بعطر التمر والهيل مصبوبة في وعاء فخاري صغير مصنوع يدويًا، يمكنك استخدامه بعد انتهاء الشمعة.',
     70.00, 18, 'Al Hajar Pottery',
     'Soy wax, handmade clay pot', 'شمع صويا، وعاء فخار مصنوع يدويًا', false, '1739769928048-8132c48aae2e'),
    -- Accessories
    ('accessories', 'Embroidered Leather Wallet', 'محفظة جلد مطرزة',
     'A slim full-grain leather wallet stitched by hand, with a small embroidered pattern on the front. Six card slots.',
     'محفظة نحيفة من الجلد الطبيعي مخيطة يدويًا، بنقشة تطريز صغيرة على الواجهة. ست فتحات للبطاقات.',
     160.00, 10, 'Saif Leatherworks',
     'Full-grain leather, waxed cotton thread', 'جلد طبيعي، خيط قطني مشمّع', false, '1628483211662-9bcc692c46dc'),
    ('accessories', 'Sadu Woven Tote Bag', 'حقيبة من نسيج السدو',
     'A sturdy everyday tote made from hand-woven Sadu fabric with a cotton lining and an inner pocket.',
     'حقيبة يومية متينة من قماش السدو المنسوج يدويًا، مع بطانة قطنية وجيب داخلي.',
     195.00, 7, 'Fatima Khoos Studio',
     'Wool Sadu weave, cotton lining', 'نسيج سدو من الصوف، بطانة قطنية', true, '1660695828417-9cc2724bf656'),
    ('accessories', 'Hand-Dyed Silk Scarf', 'وشاح حرير مصبوغ يدويًا',
     'A lightweight silk scarf dyed by hand with natural indigo and pomegranate dyes. Size 180 x 70 cm.',
     'وشاح حرير خفيف مصبوغ يدويًا بصبغات طبيعية من النيلة والرمان. المقاس 180 × 70 سم.',
     140.00, 9, 'Indigo Atelier',
     '100% silk, natural dyes', 'حرير 100%، صبغات طبيعية', false, '1517472292914-9570a594783b'),
    ('accessories', 'Beaded Phone Strap', 'علّاقة هاتف من الخرز',
     'A colourful hand-beaded strap that clips to most phone cases, so your phone is always within reach.',
     'علّاقة ملونة من الخرز المنظوم يدويًا تُثبَّت في معظم أغطية الهواتف، ليبقى هاتفك في متناول يدك.',
     45.00, 40, 'Layla Crafts',
     'Glass beads, nylon cord', 'خرز زجاجي، خيط نايلون', false, '1590338998338-9ec09a3e351d'),
    -- Gifts
    ('gifts', 'Ramadan Lantern Gift Box', 'صندوق هدية فانوس رمضان',
     'A small hand-finished brass lantern with a beeswax tea light and a box of premium dates. Ready to give.',
     'فانوس نحاسي صغير مشغول يدويًا مع شمعة صغيرة من شمع العسل وعلبة تمر فاخر. جاهز للإهداء.',
     240.00, 6, 'Baytna Studio',
     'Brass lantern, beeswax, dates', 'فانوس نحاس، شمع عسل، تمر', true, '1792187907220-9c8ed3fcec46'),
    ('gifts', 'Personalised Wooden Name Plate', 'لوحة اسم خشبية مخصصة',
     'A hand-carved acacia wood name plate in Arabic or English. Add the name in the order notes at checkout.',
     'لوحة اسم من خشب الأكاسيا محفورة يدويًا بالعربية أو الإنجليزية. اكتب الاسم في ملاحظات الطلب عند إتمامه.',
     125.00, 14, 'Timber Tales',
     'Acacia wood, natural oil finish', 'خشب أكاسيا، تشطيب بزيت طبيعي', false, '1624207827378-6d2e3d1a2a37'),
    ('gifts', 'Handmade Soap & Candle Set', 'طقم صابون وشموع يدوي',
     'Two goat-milk soaps and four beeswax tea lights wrapped in a reusable cotton pouch.',
     'قطعتا صابون بحليب الماعز وأربع شموع صغيرة من شمع العسل في كيس قطني يمكن إعادة استخدامه.',
     99.00, 20, 'Hive & Wick',
     'Goat milk soap, beeswax, cotton pouch', 'صابون حليب الماعز، شمع عسل، كيس قطني', false, '1600857544200-b2f666a9a2ec'),
    ('gifts', 'Finjan Coffee Cups (Set of 4)', 'فناجين قهوة (4 قطع)',
     'Four small stoneware cups for Arabic coffee, glazed by hand in desert sand and turquoise tones.',
     'أربعة فناجين صغيرة من الفخار الحجري للقهوة العربية، مطلية يدويًا بدرجات الرمل والفيروز.',
     150.00, 2, 'Al Hajar Pottery',
     'Glazed stoneware', 'فخار حجري مطلي', false, '1615110675073-6502b7f3a925')
) as v(slug, name, name_ar, description, description_ar, price, stock,
        business, materials, materials_ar, featured, photo)
join public.category   c on c.slug = v.slug
join public.businesses b on b.name = v.business;


-- ---------------------------------------------------------------------
-- 10. Useful queries (run them separately when you need them)
-- ---------------------------------------------------------------------

-- 10.1 Make your own account an administrator (opens the dashboard page):
-- update public.customers set is_admin = true where email = 'your-email@example.com';

-- 10.2 Smart search examples (the website builds the same queries through the REST API):
-- select name, price, stock, avg_rating from public.product_catalog
--  where category_slug = 'candles' and price between 50 and 100 and stock > 0
--  order by price;
--
-- select name, name_ar, price from public.product_catalog
--  where (name ilike '%silver%' or name_ar ilike '%فضة%')
--    and (name ilike '%ring%'   or name_ar ilike '%خاتم%');

-- 10.3 Check the RLS policies:
-- select tablename, policyname, cmd, roles from pg_policies where schemaname = 'public' order by tablename;

-- 10.4 Home business requests waiting for approval (the dashboard shows the same list):
-- select b.name, b.name_ar, b.city, c.full_name, c.email, b.created_at
--   from public.businesses b join public.customers c on c.customer_id = b.owner_id
--  where b.status = 'pending' order by b.created_at;
