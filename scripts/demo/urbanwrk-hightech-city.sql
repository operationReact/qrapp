-- Explicitly executed demo fixture. Never run as a Flyway production migration.
-- All synthetic business rows live in urbanwrk_demo, never public.
-- This initial seed fails closed if the schema already exists. Transactional DDL/data.
DO $demo$
DECLARE
    v_partner_id bigint;
    v_partner_code text := 'URBANWRK-E69AB3F33DDF4762B940';
    v_location_id bigint := 900001;
    v_today date := (current_timestamp AT TIME ZONE 'Asia/Kolkata')::date;
    v_now timestamp := current_timestamp AT TIME ZONE 'Asia/Kolkata';
    v_start date := v_today - 119;
    t record;
BEGIN
    PERFORM pg_advisory_xact_lock(90261204);
    SELECT id INTO STRICT v_partner_id FROM public.partner
    WHERE partner_code = v_partner_code AND status = 'ACTIVE';
    IF NOT EXISTS (SELECT 1 FROM public.partner_user pu JOIN public.users u ON u.id=pu.user_id
                   WHERE pu.partner_id=v_partner_id AND pu.active AND u.active
                     AND u.role IN ('PARTNER_ADMIN','PARTNER_USER')) THEN
        RAISE EXCEPTION 'No active UrbanWrk partner account';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='urbanwrk_demo') THEN
        RAISE EXCEPTION 'Demo schema already exists; use reviewed reset procedure, never overwrite';
    END IF;
    CREATE SCHEMA urbanwrk_demo;
    REVOKE ALL ON SCHEMA urbanwrk_demo FROM PUBLIC;
    -- Clone structure only. No live orders, users, credentials, payments, bank details or triggers copied.
    -- Empty supporting tables let existing read-only ORM queries resolve without a public fallback.
    FOR t IN SELECT table_name FROM information_schema.tables
             WHERE table_schema='public' AND table_type='BASE TABLE'
               AND table_name <> 'flyway_schema_history'
    LOOP
        EXECUTE format('CREATE TABLE urbanwrk_demo.%I AS SELECT * FROM public.%I WITH NO DATA', t.table_name,t.table_name);
    END LOOP;
    CREATE TABLE urbanwrk_demo.demo_metadata (
        dataset_key text PRIMARY KEY, partner_id bigint NOT NULL, partner_code text NOT NULL,
        location_id bigint NOT NULL, from_date date NOT NULL, seeded_at timestamptz NOT NULL,
        enabled boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO urbanwrk_demo.demo_metadata(dataset_key,partner_id,partner_code,location_id,from_date,seeded_at)
    VALUES ('urbanwrk-hightech-v1',v_partner_id,v_partner_code,v_location_id,v_start,now());
    INSERT INTO urbanwrk_demo.partner
        (id,partner_code,legal_name,display_name,status,primary_contact_name,primary_contact_email,primary_contact_phone,
         business_type,country,gst_registered,logo_url,created_at,updated_at,created_by,updated_by,version)
    SELECT id,partner_code,legal_name,display_name,'ACTIVE','Demo contact','demo@example.invalid','DEMO ONLY',
           'Synthetic demonstration','India',false,logo_url,now(),now(),'DEMO_ONLY','DEMO_ONLY',0
    FROM public.partner WHERE id=v_partner_id;
    INSERT INTO urbanwrk_demo.locations
        (id,code,name,address,city,state_ut,country,is_active,created_at,code_manually_edited)
    VALUES (v_location_id,'DEMO_HIGHTECH_CITY','Hightech City','Synthetic demonstration location — not a real food court',
            'Hyderabad','Telangana','India',true,now(),true);
    INSERT INTO urbanwrk_demo.partner_location
        (id,partner_id,location_id,relationship_type,status,effective_from,created_at,updated_at,created_by,updated_by)
    VALUES (1,v_partner_id,v_location_id,'PRIMARY','ACTIVE',v_start,now(),now(),'DEMO_ONLY','DEMO_ONLY');
    INSERT INTO urbanwrk_demo.customer_companies(id,name,is_active,created_at,updated_at)
    VALUES (900001,'Demo Technology',true,now(),now()),(900002,'Demo Business Services',true,now(),now()),
           (900003,'Demo Digital Labs',true,now(),now());
    INSERT INTO urbanwrk_demo.location_customer_company(id,location_id,customer_company_id,created_at)
    SELECT id,v_location_id,id,now() FROM urbanwrk_demo.customer_companies;
    -- Only the authenticated account identity needed by existing partner authorization is mirrored.
    -- No password hash, bearer token, social identity or payment data is copied.
    INSERT INTO urbanwrk_demo.users(id,phone,password,name,role,active,is_admin,is_super_user,terms_accepted,must_change_password,created_at)
    SELECT u.id,u.phone,'DEMO_DISABLED_LOGIN','UrbanWrk demo viewer',u.role,true,false,false,false,false,now()
    FROM public.users u JOIN public.partner_user pu ON pu.user_id=u.id
    WHERE pu.partner_id=v_partner_id AND pu.active AND u.active AND u.role IN ('PARTNER_ADMIN','PARTNER_USER');
    INSERT INTO urbanwrk_demo.partner_user(id,partner_id,user_id,active,created_at,updated_at,created_by,updated_by)
    SELECT pu.id,v_partner_id,pu.user_id,true,now(),now(),'DEMO_ONLY','DEMO_ONLY'
    FROM public.partner_user pu JOIN urbanwrk_demo.users u ON u.id=pu.user_id
    WHERE pu.partner_id=v_partner_id AND pu.active;
    INSERT INTO urbanwrk_demo.users
        (id,phone,password,name,role,active,is_admin,is_super_user,default_location_id,customer_company_id,
         terms_accepted,must_change_password,created_at)
    SELECT 9200000+n,'DEMO-HC-'||lpad(n::text,4,'0'),'DEMO_DISABLED_LOGIN','Demo Employee '||lpad(n::text,3,'0'),
           'CUSTOMER',true,false,false,v_location_id,900001+(n%3),false,false,v_start::timestamp
    FROM generate_series(1,240) n;
    INSERT INTO urbanwrk_demo.user_location_access(id,user_id,location_id,active,role,created_at)
    SELECT id,id,v_location_id,true,'CUSTOMER',v_start::timestamp FROM urbanwrk_demo.users WHERE role='CUSTOMER';
    INSERT INTO urbanwrk_demo.users(id,phone,password,name,role,active,is_admin,is_super_user,terms_accepted,must_change_password,created_at)
    VALUES (9300001,'DEMO-PARTNER-01','DEMO_DISABLED_LOGIN','Demo Operations Manager','PARTNER_USER',true,false,false,false,false,now()),
           (9300002,'DEMO-PARTNER-02','DEMO_DISABLED_LOGIN','Demo Finance Viewer','PARTNER_USER',true,false,false,false,false,now());
    INSERT INTO urbanwrk_demo.partner_user(id,partner_id,user_id,active,created_at,updated_at,created_by,updated_by)
    VALUES (9300001,v_partner_id,9300001,true,now(),now(),'DEMO_ONLY','DEMO_ONLY'),
           (9300002,v_partner_id,9300002,true,now(),now(),'DEMO_ONLY','DEMO_ONLY');
    INSERT INTO urbanwrk_demo.user_location_access(id,user_id,location_id,active,role,created_at)
    SELECT id,id,v_location_id,true,role,now() FROM urbanwrk_demo.users WHERE role IN ('PARTNER_ADMIN','PARTNER_USER');
    INSERT INTO urbanwrk_demo.vendor(id,vendor_name,phone_number,created_at,updated_at,version)
    VALUES (1,'Demo South Kitchen','DEMO-VENDOR-01',v_start::timestamp,v_start::timestamp,0),
           (2,'Demo Rice & Curry','DEMO-VENDOR-02',v_start::timestamp,v_start::timestamp,0),
           (3,'Demo Chaat Corner','DEMO-VENDOR-03',v_start::timestamp,v_start::timestamp,0),
           (4,'Demo Coffee Bar','DEMO-VENDOR-04',v_start::timestamp,v_start::timestamp,0);
    INSERT INTO urbanwrk_demo.category(id,name,description,is_deleted,location_id,display_order,ai_generated_image,category_type)
    SELECT n,name,'Demonstration menu category',false,v_location_id,n,false,'MENU'
    FROM (VALUES (1,'Breakfast'),(2,'Meals'),(3,'Snacks'),(4,'Beverages')) c(n,name);
    CREATE TEMP TABLE hc_seed_menu(id bigint,category_id bigint,vendor_id bigint,name text,price numeric,cost numeric,veg boolean) ON COMMIT DROP;
    INSERT INTO hc_seed_menu VALUES
        (1,1,1,'Idli Sambar',60,29,true),(2,1,1,'Masala Dosa',95,45,true),
        (3,1,1,'Upma',55,24,true),(4,1,1,'Poori Bhaji',80,36,true),
        (5,2,2,'Veg Thali',145,76,true),(6,2,2,'Chicken Biryani',185,103,false),
        (7,2,2,'Paneer Rice Bowl',155,78,true),(8,2,2,'Dal Rice',105,49,true),
        (9,3,3,'Samosa',35,16,true),(10,3,3,'Pav Bhaji',95,45,true),
        (11,3,3,'Veg Sandwich',85,38,true),(12,3,3,'Chicken Roll',120,61,false),
        (13,4,4,'Filter Coffee',45,17,true),(14,4,4,'Masala Chai',30,11,true),
        (15,4,4,'Fresh Lime Soda',55,20,true),(16,4,4,'Cold Coffee',95,39,true);
    INSERT INTO urbanwrk_demo.menu_item
        (id,name,category_id,vendor_id,location_id,description,available,is_hidden,is_deleted,is_veg,recommended,
         inventory_mode,fulfillment_type,product_type,estimated_cost,created_at,updated_at,ai_generated_image,sku_code)
    SELECT id,name,category_id,vendor_id,v_location_id,'Synthetic menu item',true,false,false,veg,(id%3=0),
           'UNLIMITED','SELF_PREPARED','PREPARED_FOOD',cost,v_start::timestamp,now(),false,'DEMO-HC-'||id
    FROM hc_seed_menu;
    INSERT INTO urbanwrk_demo.menu_item_selling_price_history
        (id,menu_item_id,selling_price,effective_from,effective_to,reason,created_at)
    SELECT id,id,price,v_start::timestamp,NULL,'Synthetic demonstration price',now() FROM hc_seed_menu;
    -- Deterministic variation by weekday, hour and customer. No future-dated orders.
    INSERT INTO urbanwrk_demo.orders
        (id,order_number,location_id,location_code,user_id,phone,status,payment_status,payment_method,
         pre_order,created_at,completed_at,last_status_changed_at,subtotal,coupon_discount,tax,grand_total,
         priority,admin_note,version,cancelled_at,cancel_reason,refund_amount)
    WITH days AS (
        SELECT d,v_start+d AS business_day,
          (CASE WHEN extract(isodow FROM v_start+d) IN (6,7) THEN 22 ELSE 58 END)+((d*17)%29)+(d/12) AS volume
        FROM generate_series(0,119) d
    ), events AS (
        SELECT d,business_day,n,business_day::timestamp+make_interval(hours => CASE n%10 WHEN 0 THEN 8 WHEN 1 THEN 9 WHEN 2 THEN 10
          WHEN 3 THEN 12 WHEN 4 THEN 12 WHEN 5 THEN 13 WHEN 6 THEN 13 WHEN 7 THEN 14 WHEN 8 THEN 16 ELSE 17 END,
          mins => (d*19+n*7)%60) AS ts,
          9200001+((d*11+n*13)%(70+(d*110/119))) AS uid
        FROM days CROSS JOIN LATERAL generate_series(1,volume) n
    ), classified AS (
        SELECT *,CASE WHEN n%17=0 THEN 'CANCELLED' WHEN d=119 AND n%13=0 THEN 'READY'
          WHEN d=119 AND n%19=0 THEN 'PREPARING' WHEN n%31=0 THEN 'DELIVERED' ELSE 'COMPLETED' END AS st
        FROM events WHERE ts+interval '30 minutes'<=v_now
    )
    SELECT 9100000+d*1000+n,'DEMO_HIGHTECH-'||to_char(business_day,'YYYYMMDD')||'-'||lpad(n::text,4,'0'),
           v_location_id,'DEMO_HIGHTECH_CITY',uid,u.phone,st,
           CASE WHEN st='CANCELLED' THEN 'FAILED' WHEN st IN ('READY','PREPARING') THEN 'PENDING' ELSE 'PAID' END,
           CASE WHEN n%10<6 THEN 'RAZORPAY' WHEN n%10<9 THEN 'WALLET' ELSE 'PAY_AT_STALL' END,
           n%11=0,ts,CASE WHEN st='COMPLETED' THEN ts+make_interval(mins => 8+(n%13)) END,
           ts+make_interval(mins => 5+(n%10)),0,0,0,0,'NORMAL','DEMO ONLY — no payment or fulfilment',0,
           CASE WHEN st='CANCELLED' THEN ts+interval '4 minutes' END,
           CASE WHEN st='CANCELLED' THEN 'Synthetic cancellation' END,0
    FROM classified JOIN urbanwrk_demo.users u ON u.id=classified.uid;
    INSERT INTO urbanwrk_demo.order_item
        (id,order_id,item_id,quantity,selling_price_snapshot,cost_price_snapshot,profit_snapshot,line_total,created_at,
         unit_base_price,gross_base_amount,discount_amount,taxable_amount,gst_rate,cgst_rate,cgst_amount,
         sgst_rate,sgst_amount,igst_rate,igst_amount,total_tax,unit_customer_price,total_customer_price)
    WITH selected AS (
        SELECT o.id AS oid,o.created_at,k,m.*,1+CASE WHEN (o.id+k)%7=0 THEN 1 ELSE 0 END AS qty
        FROM urbanwrk_demo.orders o CROSS JOIN LATERAL generate_series(1,1+(o.id%3)::integer) k
        JOIN hc_seed_menu m ON m.id=1+((o.id*7+k*5)%16)
    ), base AS (
        SELECT *,price*qty AS gross,CASE WHEN oid%9=0 THEN round(price*qty*.05,2) ELSE 0 END AS disc FROM selected
    ), calc AS (
        SELECT *,gross-disc AS net,round((gross-disc)*.025,2) AS tax_half FROM base
    )
    SELECT oid*10+k,oid,id,qty,price,cost,net-cost*qty,net+2*tax_half,created_at,
           price,gross,disc,net,5,2.5,tax_half,2.5,tax_half,0,0,2*tax_half,
           round((net+2*tax_half)/qty,2),net+2*tax_half FROM calc;
    UPDATE urbanwrk_demo.orders o SET subtotal=x.gross,coupon_discount=x.disc,tax=x.tax,grand_total=x.total
    FROM (SELECT order_id,sum(gross_base_amount) gross,sum(discount_amount) disc,sum(total_tax) tax,sum(line_total) total
          FROM urbanwrk_demo.order_item GROUP BY order_id) x WHERE o.id=x.order_id;
    INSERT INTO urbanwrk_demo.analytics_daily_sales
        (id,sales_date,location_id,total_orders,completed_orders,cancelled_orders,total_revenue,net_revenue,total_discount,
         average_order_value,unique_customers,new_customers,total_items_sold,wallet_revenue,online_revenue,cod_revenue,
         total_estimated_cost,total_estimated_profit,avg_profit_margin,created_at,updated_at)
    WITH items AS (SELECT order_id,sum(quantity) qty,sum(quantity*cost_price_snapshot) cost FROM urbanwrk_demo.order_item GROUP BY order_id),
         first_order AS (SELECT user_id,min(created_at::date) first_day FROM urbanwrk_demo.orders WHERE status='COMPLETED' GROUP BY user_id),
         daily AS (
           SELECT o.created_at::date business_day,count(*) n,count(*) FILTER(WHERE status='COMPLETED') done,
                  count(*) FILTER(WHERE status='CANCELLED') cancelled,
                  coalesce(sum(grand_total) FILTER(WHERE status='COMPLETED'),0) revenue,
                  coalesce(sum(grand_total-tax) FILTER(WHERE status='COMPLETED'),0) net,
                  coalesce(sum(coupon_discount) FILTER(WHERE status='COMPLETED'),0) discount,
                  count(DISTINCT o.user_id) FILTER(WHERE status='COMPLETED') customers,
                  count(DISTINCT o.user_id) FILTER(WHERE status='COMPLETED' AND f.first_day=o.created_at::date) new_customers,
                  coalesce(sum(i.qty) FILTER(WHERE status='COMPLETED'),0) qty,
                  coalesce(sum(grand_total) FILTER(WHERE status='COMPLETED' AND payment_method='WALLET'),0) wallet,
                  coalesce(sum(grand_total) FILTER(WHERE status='COMPLETED' AND payment_method='RAZORPAY'),0) online,
                  coalesce(sum(grand_total) FILTER(WHERE status='COMPLETED' AND payment_method='PAY_AT_STALL'),0) cod,
                  coalesce(sum(i.cost) FILTER(WHERE status='COMPLETED'),0) cost
           FROM urbanwrk_demo.orders o JOIN items i ON i.order_id=o.id LEFT JOIN first_order f ON f.user_id=o.user_id GROUP BY 1
         )
    SELECT row_number() OVER(ORDER BY business_day),business_day,v_location_id,n,done,cancelled,revenue,net,discount,
           coalesce(round(revenue/nullif(done,0),2),0),customers,new_customers,qty,wallet,online,cod,cost,net-cost,
           coalesce(round((net-cost)*100/nullif(net,0),4),0),now(),now() FROM daily;
    INSERT INTO urbanwrk_demo.analytics_menu_item
        (id,menu_item_id,menu_item_name,category_id,category_name,snapshot_date,location_id,total_qty_sold,total_revenue,
         order_count,avg_selling_price,revenue_rank,qty_rank,total_cost,total_profit,avg_cost_price,avg_profit_margin,created_at,updated_at)
    WITH a AS (
        SELECT o.created_at::date business_day,m.id,m.name,m.category_id,c.name category_name,sum(i.quantity) qty,sum(i.line_total) revenue,
               count(DISTINCT o.id) n,sum(i.quantity*i.cost_price_snapshot) cost,sum(i.profit_snapshot) profit
        FROM urbanwrk_demo.orders o JOIN urbanwrk_demo.order_item i ON i.order_id=o.id
        JOIN urbanwrk_demo.menu_item m ON m.id=i.item_id JOIN urbanwrk_demo.category c ON c.id=m.category_id
        WHERE o.status='COMPLETED' GROUP BY 1,2,3,4,5
    )
    SELECT row_number() OVER(ORDER BY business_day,id),id,name,category_id,category_name,business_day,v_location_id,qty,revenue,n,
           round(revenue/nullif(qty,0),2),rank() OVER(PARTITION BY business_day ORDER BY revenue DESC),
           rank() OVER(PARTITION BY business_day ORDER BY qty DESC),cost,profit,round(cost/nullif(qty,0),2),
           coalesce(round(profit*100/nullif(revenue,0),4),0),now(),now() FROM a;
    INSERT INTO urbanwrk_demo.analytics_hourly_orders
        (id,order_date,location_id,hour_of_day,day_of_week,order_count,completed_count,hour_revenue,avg_fulfilment_minutes,created_at,updated_at)
    SELECT row_number() OVER(ORDER BY created_at::date,extract(hour FROM created_at)),
           created_at::date,v_location_id,extract(hour FROM created_at)::integer,extract(isodow FROM created_at)::integer,
           count(*),count(*) FILTER(WHERE status='COMPLETED'),
           coalesce(sum(grand_total) FILTER(WHERE status='COMPLETED'),0),
           avg(extract(epoch FROM(completed_at-created_at))/60) FILTER(WHERE status='COMPLETED'),now(),now()
    FROM urbanwrk_demo.orders GROUP BY created_at::date,extract(hour FROM created_at),extract(isodow FROM created_at);
    -- Simulated agreement and closed-month settlements, only in the demo schema.
    INSERT INTO urbanwrk_demo.partner_commission_agreement
        (id,partner_id,commission_type,commission_basis,rate_percent,effective_from,tax_treatment,status,notes,created_by,updated_by,created_at,updated_at,version)
    VALUES (1,v_partner_id,'PERCENTAGE','ELIGIBLE_SALES',5,v_start,'DEFERRED','ACTIVE',
            'DEMO ONLY — illustrative 5% rate, not an UrbanWrk contract','DEMO_ONLY','DEMO_ONLY',now(),now(),0);
    INSERT INTO urbanwrk_demo.partner_settlement
        (id,partner_id,period_start,period_end,status,partner_name_snapshot,tax_treatment,order_count,eligible_order_count,
         gross_sales,discount_total,tax_total,refund_total,order_grand_total,net_sales,eligible_sales,commission_basis_total,
         commission_amount,adjustment_total,net_payable,refund_data_available,calculation_count,calculated_at,created_at,updated_at,created_by,version)
    WITH m AS (
        SELECT date_trunc('month',completed_at)::date AS settlement_month,count(*) n,count(*) FILTER(WHERE NOT pre_order) eligible,
            sum(subtotal) gross,sum(coupon_discount) discount,sum(tax) tax,sum(grand_total) total,sum(grand_total-tax) net,
            coalesce(sum(grand_total-tax) FILTER(WHERE NOT pre_order),0) eligible_net,
            coalesce(sum(round((grand_total-tax)*.05,2)) FILTER(WHERE NOT pre_order),0) commission
        FROM urbanwrk_demo.orders WHERE status='COMPLETED' AND completed_at<date_trunc('month',v_today)
          AND date_trunc('month',completed_at)::date>=v_start GROUP BY 1
    )
    SELECT row_number() OVER(ORDER BY settlement_month),v_partner_id,settlement_month,(settlement_month+interval '1 month')::date-1,
           'CALCULATED','UrbanWrk — DEMO ONLY','DEFERRED',n,eligible,gross,discount,tax,0,total,net,eligible_net,
           eligible_net,commission,0,commission,false,1,now(),now(),now(),'DEMO_ONLY',0 FROM m;
    INSERT INTO urbanwrk_demo.partner_settlement_line_item
        (id,settlement_id,partner_id,order_id,order_number,location_id,location_code,location_name,completed_at,agreement_id,
         commission_basis,rate_percent,gross_amount,discount_amount,tax_amount,grand_total,refund_amount,refund_net_amount,
         net_amount,eligible,exclusion_reason,basis_amount,commission_amount,created_at)
    SELECT o.id,s.id,v_partner_id,o.id,o.order_number,v_location_id,'DEMO_HIGHTECH_CITY','Hightech City',o.completed_at,1,
           'ELIGIBLE_SALES',5,o.subtotal,o.coupon_discount,o.tax,o.grand_total,0,0,o.grand_total-o.tax,NOT o.pre_order,
           CASE WHEN o.pre_order THEN 'PRE_ORDER' END,CASE WHEN o.pre_order THEN 0 ELSE o.grand_total-o.tax END,
           CASE WHEN o.pre_order THEN 0 ELSE round((o.grand_total-o.tax)*.05,2) END,now()
    FROM urbanwrk_demo.orders o JOIN urbanwrk_demo.partner_settlement s ON o.completed_at::date BETWEEN s.period_start AND s.period_end
    WHERE o.status='COMPLETED';
    INSERT INTO urbanwrk_demo.partner_finance_audit(id,partner_id,entity_type,entity_id,action,actor_name,actor_role,new_value,reason,created_at)
    SELECT id,v_partner_id,'SETTLEMENT',id,'CALCULATED','DEMO ONLY','PARTNER_ADMIN','status=CALCULATED','Synthetic demonstration',now()
    FROM urbanwrk_demo.partner_settlement;
    CREATE UNIQUE INDEX hc_users_id ON urbanwrk_demo.users(id);
    CREATE UNIQUE INDEX hc_users_phone ON urbanwrk_demo.users(phone);
    CREATE UNIQUE INDEX hc_orders_id ON urbanwrk_demo.orders(id);
    CREATE INDEX hc_orders_location_date ON urbanwrk_demo.orders(location_id,created_at);
    CREATE INDEX hc_order_items_order ON urbanwrk_demo.order_item(order_id);
    CREATE INDEX hc_daily_date ON urbanwrk_demo.analytics_daily_sales(location_id,sales_date);
    CREATE INDEX hc_menu_date ON urbanwrk_demo.analytics_menu_item(location_id,snapshot_date);
    CREATE INDEX hc_hourly_date ON urbanwrk_demo.analytics_hourly_orders(location_id,order_date);
    -- Reconcile all financial totals before commit.
    IF EXISTS (
        SELECT 1 FROM urbanwrk_demo.orders o JOIN
        (SELECT order_id,sum(line_total) total FROM urbanwrk_demo.order_item GROUP BY order_id) i ON i.order_id=o.id
        WHERE o.grand_total<>i.total
    ) OR (SELECT coalesce(sum(total_revenue),0) FROM urbanwrk_demo.analytics_daily_sales)
        <> (SELECT coalesce(sum(grand_total),0) FROM urbanwrk_demo.orders WHERE status='COMPLETED')
      OR (SELECT coalesce(sum(total_revenue),0) FROM urbanwrk_demo.analytics_menu_item)
        <> (SELECT coalesce(sum(grand_total),0) FROM urbanwrk_demo.orders WHERE status='COMPLETED')
      OR EXISTS (SELECT 1 FROM urbanwrk_demo.partner_settlement s
                 JOIN (SELECT settlement_id,sum(commission_amount) total FROM urbanwrk_demo.partner_settlement_line_item GROUP BY settlement_id) l
                 ON l.settlement_id=s.id WHERE s.commission_amount<>l.total)
    THEN RAISE EXCEPTION 'Demo data reconciliation failed'; END IF;
    IF (SELECT count(*) FROM urbanwrk_demo.orders)<4000 THEN RAISE EXCEPTION 'Insufficient demo order history'; END IF;
END
$demo$;
