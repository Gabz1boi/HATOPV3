-- HATOP Final, 2026-11-21. Apply AFTER 001, 04, 05 in a STAGING project.
-- Does not modify historical paid/completed orders. A backup and merchant onboarding are required.
-- This migration is intended to run once. SQL Editor may warn about SECURITY DEFINER: review the limited grants.

-- Earlier schema supports one payment per order; enable a new attempt only after an expired attempt.
-- Creation and payment confirmation are serialized by order and session row locks.
alter table public.hatop_qris_sessions drop constraint if exists hatop_qris_sessions_order_id_key;
create unique index if not exists hatop_qris_one_active_per_order
 on public.hatop_qris_sessions(order_id) where status in ('creating','pending','paid');
create index if not exists hatop_qris_latest_by_order
 on public.hatop_qris_sessions(order_id,created_at desc);

-- Only the backend service_role may reserve the selected payment amount.
-- The user's browser must never send arbitrary prices to Midtrans.
drop function if exists public.hatop_qris_prepare(uuid,uuid,text);
create function public.hatop_qris_prepare(
 p_order_id uuid,p_customer_id uuid,p_provider_order_id text,p_selected_amount integer
) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; s public.hatop_qris_sessions%rowtype; min_amount integer;
begin
 select * into o from public.orders where id=p_order_id for update;
 if not found or o.customer_id<>p_customer_id then raise exception 'Pesanan tidak ditemukan'; end if;
 if o.status='dp_verified' then return jsonb_build_object('created',false,'status','paid','amount',o.dp); end if;
 if o.status<>'awaiting_dp' or o.shipping<1 then raise exception 'Ongkir final belum ditetapkan'; end if;
 if not exists(select 1 from public.store_orders where order_id=p_order_id and status in ('accepted','ready'))
  or exists(select 1 from public.store_orders where order_id=p_order_id and status='pending')
 then raise exception 'Konfirmasi toko belum selesai'; end if;
 if exists(select 1 from public.store_orders so join public.stores st on st.id=so.store_id
   where so.order_id=p_order_id and so.status<>'rejected' and (st.demo or not st.approved or st.owner_id is null))
 then raise exception 'Mitra toko belum terverifikasi'; end if;
 if exists(select 1 from public.order_items oi join public.store_orders so on so.id=oi.store_order_id
   join public.store_listings sl on sl.id=oi.listing_id join public.catalog_products cp on cp.id=sl.catalog_id
   where so.order_id=p_order_id and so.status<>'rejected' and not cp.local_verified)
 then raise exception 'Produk belum terverifikasi'; end if;
 min_amount:=o.shipping/2; -- PostgreSQL integer division follows prior proposal model.
 if p_selected_amount is null or p_selected_amount<greatest(min_amount,1) or p_selected_amount>o.total
 then raise exception 'Nominal harus antara 50%% ongkir dan total belanja'; end if;
 select * into s from public.hatop_qris_sessions
  where order_id=p_order_id and status in ('creating','pending','paid')
  order by created_at desc limit 1 for update;
 if found then
   if s.amount<>p_selected_amount then raise exception 'QRIS telah dibuat untuk nominal lain. Gunakan QRIS yang sudah tersedia.'; end if;
   return jsonb_build_object('created',false,'status',s.status,'qr_url',s.qr_url,'amount',s.amount,'provider_order_id',s.provider_order_id);
 end if;
 -- Commit the customer-selected amount before charging; the database owns the authoritative COD.
 update public.orders set dp=p_selected_amount,cod=total-p_selected_amount,updated_at=now() where id=p_order_id;
 update public.payments set amount=p_selected_amount,status='pending',updated_at=now()
   where order_id=p_order_id and kind='shipping_dp';
 if not found then raise exception 'Catatan pembayaran tidak ditemukan'; end if;
 update public.payments set amount=o.total-p_selected_amount,status='pending',updated_at=now()
   where order_id=p_order_id and kind='cod_settlement';
 if not found then raise exception 'Catatan pelunasan tidak ditemukan'; end if;
 insert into public.hatop_qris_sessions(order_id,provider_order_id,amount)
  values(p_order_id,p_provider_order_id,p_selected_amount) returning * into s;
 return jsonb_build_object('created',true,'status',s.status,'amount',s.amount,'provider_order_id',s.provider_order_id);
end $$;
revoke all on function public.hatop_qris_prepare(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.hatop_qris_prepare(uuid,uuid,text,integer) to service_role;

-- Admin can quote small-item delivery, pickup or express based on actual partner terms.
-- 0..20000 rupiah fee per order: configurable to support small orders without obscuring fees.
create or replace function public.hatop_quote_order(p_order_id uuid,p_shipping integer,p_fee integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; v_total integer; v_dp integer;
begin
 if (select auth.uid()) is null or not (select hatop_private.is_role('admin')) then raise exception 'Hanya admin'; end if;
 if p_shipping is null or p_shipping<1000 or p_shipping>5000000 then raise exception 'Ongkir tidak valid'; end if;
 if p_fee is null or p_fee<0 or p_fee>20000 then raise exception 'Biaya layanan 0-20000 rupiah'; end if;
 select * into o from public.orders where id=p_order_id for update;
 if not found or o.status<>'ready_for_quote' or o.pooling_group_id is not null then raise exception 'Pesanan belum siap untuk ongkir tunggal'; end if;
 if exists(select 1 from public.hatop_qris_sessions where order_id=p_order_id and status<>'expired') then raise exception 'Ada pembayaran terkait pesanan'; end if;
 v_total:=o.subtotal+p_shipping+p_fee;v_dp:=p_shipping/2;
 update public.orders set shipping=p_shipping,service_fee=p_fee,total=v_total,dp=v_dp,cod=v_total-v_dp,
 status='awaiting_dp',updated_at=now() where id=p_order_id;
 update public.payments set amount=v_dp where order_id=p_order_id and kind='shipping_dp';
 update public.payments set amount=v_total-v_dp where order_id=p_order_id and kind='cod_settlement';
 insert into public.audit_logs(actor_id,entity,entity_id,action,detail)
 values((select auth.uid()),'orders',p_order_id,'quote_finalized',jsonb_build_object('shipping',p_shipping,'service_fee',p_fee));
 return jsonb_build_object('total',v_total,'min_dp',v_dp);
end $$;
revoke all on function public.hatop_quote_order(uuid,integer,integer) from public,anon;
grant execute on function public.hatop_quote_order(uuid,integer,integer) to authenticated;

create or replace function public.hatop_pool_orders(p_orders uuid[],p_trip_shipping integer,p_fee integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare count_orders integer; max_size integer; first_destination text; first_date date;
 group_id uuid; i integer; v_id uuid; rec record; part integer; v_total integer; v_dp integer;
begin
 if (select auth.uid()) is null or not (select hatop_private.is_role('admin')) then raise exception 'Hanya admin'; end if;
 if p_orders is null or cardinality(p_orders)<2 or cardinality(p_orders)>10
    or (select count(distinct x) from unnest(p_orders) x)<>cardinality(p_orders)
 then raise exception 'Pilih 2-10 pesanan berbeda'; end if;
 if p_trip_shipping is null or p_trip_shipping<1000 or p_trip_shipping>5000000 then raise exception 'Biaya perjalanan tidak valid'; end if;
 if p_fee is null or p_fee<0 or p_fee>20000 then raise exception 'Biaya layanan tidak valid'; end if;
 select max_pool_size into max_size from public.platform_settings where id=1;
 if cardinality(p_orders)>max_size then raise exception 'Melebihi batas pooling'; end if;
 perform 1 from public.orders where id=any(p_orders) order by id for update;
 select count(*),min(destination_key),min(scheduled_date)
 into count_orders,first_destination,first_date
 from public.orders where id=any(p_orders) and status='ready_for_quote' and pooling_group_id is null;
 if count_orders<>cardinality(p_orders) then raise exception 'Ada pesanan tidak siap pooling'; end if;
 if exists(select 1 from public.orders where id=any(p_orders)
    and (destination_key<>first_destination or scheduled_date<>first_date))
 then raise exception 'Tujuan dan tanggal harus sama'; end if;
 if exists(select 1 from public.hatop_qris_sessions where order_id=any(p_orders) and status<>'expired')
 then raise exception 'Pesanan sudah memiliki pembayaran'; end if;
 insert into public.pooling_groups(name,destination_key,scheduled_date,approved_by)
 values('Pooling '||to_char(first_date,'DD Mon YYYY'),first_destination,first_date,(select auth.uid())) returning id into group_id;
 i:=0;
 for rec in select id,subtotal from public.orders where id=any(p_orders) order by id loop
  i:=i+1;v_id:=rec.id;
  part:=p_trip_shipping/cardinality(p_orders)+case when i<=(p_trip_shipping%cardinality(p_orders)) then 1 else 0 end;
  v_total:=rec.subtotal+part+p_fee;v_dp:=part/2;
  update public.orders set pooling_group_id=group_id,shipping=part,service_fee=p_fee,
   dp=v_dp,total=v_total,cod=v_total-v_dp,status='awaiting_dp',updated_at=now() where id=v_id;
  update public.payments set amount=v_dp where order_id=v_id and kind='shipping_dp';
  update public.payments set amount=v_total-v_dp where order_id=v_id and kind='cod_settlement';
 end loop;
 insert into public.audit_logs(actor_id,entity,entity_id,action,detail)
 values((select auth.uid()),'pooling_groups',group_id,'pooling_quoted',jsonb_build_object('trip_shipping',p_trip_shipping,'orders',cardinality(p_orders)));
 return jsonb_build_object('pooling_group_id',group_id);
end $$;
revoke all on function public.hatop_pool_orders(uuid[],integer,integer) from public,anon;
grant execute on function public.hatop_pool_orders(uuid[],integer,integer) to authenticated;

-- Public catalog audit: events only for authenticated users, capped at one visit per user/day.
create table if not exists public.product_view_events (
 listing_id uuid not null references public.store_listings(id) on delete cascade,
 viewer_id uuid not null references auth.users(id) on delete cascade,
 viewed_on date not null default current_date,
 primary key(listing_id,viewer_id,viewed_on)
);
alter table public.product_view_events enable row level security;
revoke all on public.product_view_events from public,anon,authenticated;
grant all on public.product_view_events to service_role;
create table if not exists public.product_view_counts (
 listing_id uuid primary key references public.store_listings(id) on delete cascade,
 view_count integer not null default 0 check(view_count>=0)
);
alter table public.product_view_counts enable row level security;
revoke all on public.product_view_counts from public,anon,authenticated;
grant select on public.product_view_counts to anon,authenticated;
create policy hatop_view_count_read on public.product_view_counts for select to anon,authenticated using(true);
create or replace function public.hatop_view_product(p_listing_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.uid()) is null then return; end if;
 if not exists(select 1 from public.store_listings sl join public.stores st on st.id=sl.store_id
    join public.catalog_products cp on cp.id=sl.catalog_id
    where sl.id=p_listing_id and sl.active and st.approved and not st.demo and cp.local_verified)
 then return; end if;
 insert into public.product_view_events(listing_id,viewer_id)
 values(p_listing_id,(select auth.uid())) on conflict do nothing;
 if found then
   insert into public.product_view_counts(listing_id,view_count) values(p_listing_id,1)
   on conflict(listing_id) do update set view_count=public.product_view_counts.view_count+1;
 end if;
end $$;
revoke all on function public.hatop_view_product(uuid) from public,anon;
grant execute on function public.hatop_view_product(uuid) to authenticated;

-- Admin can add catalog masters without needing to edit SQL for each new product.
create or replace function public.hatop_catalog_create(p_name text,p_category text,p_unit text,p_description text,p_brand text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare new_id text;
begin
 if (select auth.uid()) is null or not (select hatop_private.is_role('admin')) then raise exception 'Hanya admin'; end if;
 if char_length(trim(coalesce(p_name,'')))<3 or char_length(p_name)>120 then raise exception 'Nama produk tidak valid'; end if;
 if not exists(select 1 from public.categories where code=p_category) then raise exception 'Kategori tidak dikenal'; end if;
 if char_length(trim(coalesce(p_unit,'')))<1 or char_length(p_unit)>50 then raise exception 'Satuan tidak valid'; end if;
 new_id:='htp-'||substr(replace(gen_random_uuid()::text,'-',''),1,12);
 insert into public.catalog_products(id,name,category,unit,description,brand,local_verified,price_status)
 values(new_id,trim(p_name),p_category,trim(p_unit),left(coalesce(p_description,''),1200),left(coalesce(p_brand,''),80),true,'store_listed');
 return jsonb_build_object('id',new_id);
end $$;
revoke all on function public.hatop_catalog_create(text,text,text,text,text) from public,anon;
grant execute on function public.hatop_catalog_create(text,text,text,text,text) to authenticated;

-- Route all legacy commands through one entrypoint and retire obsolete quote/payment actions.
-- Existing action implementation continues to own store decisions, stock, roles, shipping, COD.
alter function public.hatop_action(text,jsonb) rename to hatop_action_legacy;
revoke all on function public.hatop_action_legacy(text,jsonb) from public,anon,authenticated;
create function public.hatop_action(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb;v_order uuid;
begin
 if p_action in ('finalize_quote','approve_pool','submit_dp','review_dp','accept_quote') then
  raise exception 'Fitur pembayaran atau ongkir lama tidak tersedia';
 end if;
 v_result:=public.hatop_action_legacy(p_action,p_data);
 -- The old partner-onboarding RPC creates new stores with demo=true by default.
 -- Correct that only AFTER an approved application, while preserving all audit/history rows.
 if p_action='review_partner' and p_data->>'decision'='approved' then
  update public.stores set demo=false
   where owner_id=(select a.user_id from public.partner_applications a
                   where a.id=(p_data->>'id')::uuid and a.status='approved' and a.desired_role='store')
     and approved=true;
 end if;
 -- When the whole order was prepaid, there is no cash for the driver to collect.
 -- Preserve buyer's explicit confirmation of physical receipt.
 if p_action='inspect_goods' then
  v_order:=(p_data->>'order_id')::uuid;
  if v_order is not null then
   update public.orders set status='cod_recorded',updated_at=now()
    where id=v_order and status='cod_pending' and cod=0;
   if found then
    update public.payments set status='confirmed',note='Tagihan lunas melalui QRIS',updated_at=now()
      where order_id=v_order and kind='cod_settlement' and amount=0;
   end if;
  end if;
 end if;
 -- Historical code wrote a simulation-only receipt label; this is a real COD flow.
 if p_action='record_cod' then
  update public.payments set note='COD diterima oleh mitra pickup; menunggu konfirmasi pembeli',updated_at=now()
   where order_id=(p_data->>'order_id')::uuid and kind='cod_settlement';
 end if;
 if p_action='checkout' then
  -- Old checkout used a fixed pickup-trip price. Shipping must instead be quoted per order.
  v_order:=(v_result->>'order_id')::uuid;
  update public.orders set shipping=0,dp=0,total=subtotal+service_fee,
    cod=subtotal+service_fee,updated_at=now()
   where id=v_order and customer_id=(select auth.uid()) and status='awaiting_stores';
  if not found then raise exception 'Pesanan baru tidak valid'; end if;
  update public.payments set amount=0 where order_id=v_order and kind='shipping_dp';
  update public.payments set amount=(select total from public.orders where id=v_order)
    where order_id=v_order and kind='cod_settlement';
 end if;
 return v_result;
end $$;
revoke all on function public.hatop_action(text,jsonb) from public,anon;
grant execute on function public.hatop_action(text,jsonb) to authenticated;

-- Manual finance reconciliation, not an automatic bank transfer facility.
-- COD is collected by pickup, then remitted to HATOP before partner settlements are marked.
create table if not exists public.hatop_money_movements (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.orders(id),
 movement_kind text not null check(movement_kind in ('cod_remitted','store_paid','pickup_paid')),
 store_id uuid references public.stores(id),
 amount integer not null check(amount>0),
 bank_reference text not null check(char_length(bank_reference) between 4 and 150),
 recorded_by uuid not null references auth.users(id),
 recorded_at timestamptz not null default now(),
 unique(order_id,movement_kind,store_id)
);
create unique index if not exists hatop_finance_one_cod_per_order
 on public.hatop_money_movements(order_id) where movement_kind='cod_remitted';
create unique index if not exists hatop_finance_one_pickup_per_order
 on public.hatop_money_movements(order_id) where movement_kind='pickup_paid';
alter table public.hatop_money_movements enable row level security;
revoke all on public.hatop_money_movements from public,anon,authenticated;
grant select on public.hatop_money_movements to authenticated;
create policy hatop_finance_admin_read on public.hatop_money_movements for select to authenticated
 using((select hatop_private.is_role('admin')));

create or replace function public.hatop_record_movement(p_order_id uuid,p_kind text,p_store_id uuid,p_reference text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.orders%rowtype; amount_due integer;
begin
 if (select auth.uid()) is null or not (select hatop_private.is_role('admin')) then raise exception 'Hanya admin'; end if;
 if char_length(trim(coalesce(p_reference,'')))<4 or char_length(p_reference)>150 then raise exception 'Referensi transfer tidak lengkap'; end if;
 select * into o from public.orders where id=p_order_id for update;
 if not found or o.status<>'completed' then raise exception 'Hanya pesanan selesai yang dapat direkonsiliasi'; end if;
 if p_kind='cod_remitted' then
  if p_store_id is not null then raise exception 'ID toko tidak diperlukan'; end if;
  amount_due:=o.cod;
 elsif p_kind='store_paid' then
  if p_store_id is null then raise exception 'Pilih toko'; end if;
  select coalesce(sum(oi.total),0)::integer into amount_due
    from public.order_items oi join public.store_orders so on so.id=oi.store_order_id
    where so.order_id=p_order_id and so.store_id=p_store_id and so.status<>'rejected';
 elsif p_kind='pickup_paid' then
  if p_store_id is not null then raise exception 'ID toko tidak diperlukan'; end if;
  if not exists(select 1 from public.shipment_orders so join public.shipments sh on sh.id=so.shipment_id
   where so.order_id=p_order_id and sh.driver_id is not null) then raise exception 'Mitra pickup belum ditugaskan'; end if;
  amount_due:=o.shipping;
 else raise exception 'Jenis penyelesaian keuangan tidak dikenal'; end if;
 if amount_due<1 then raise exception 'Tidak ada nominal yang perlu dicatat'; end if;
 if p_kind<>'cod_remitted' and o.cod>0 and not exists(
  select 1 from public.hatop_money_movements where order_id=p_order_id and movement_kind='cod_remitted'
 ) then raise exception 'COD harus sudah disetor ke HATOP sebelum pencatatan penyaluran'; end if;
 insert into public.hatop_money_movements(order_id,movement_kind,store_id,amount,bank_reference,recorded_by)
 values(p_order_id,p_kind,p_store_id,amount_due,trim(p_reference),(select auth.uid()));
 insert into public.audit_logs(actor_id,entity,entity_id,action,detail)
 values((select auth.uid()),'orders',p_order_id,'finance_'||p_kind,jsonb_build_object('amount',amount_due,'reference',left(trim(p_reference),50)));
 return jsonb_build_object('ok',true,'amount',amount_due,'kind',p_kind);
end $$;
revoke all on function public.hatop_record_movement(uuid,text,uuid,text) from public,anon;
grant execute on function public.hatop_record_movement(uuid,text,uuid,text) to authenticated;
