-- One row per item on a bill, so items can be corrected, searched and compared over time.
CREATE TABLE expense_bill_item (
 id BIGSERIAL PRIMARY KEY,
 bill_id BIGINT NOT NULL REFERENCES expense_bill(id) ON DELETE CASCADE,
 position INTEGER NOT NULL,
 name VARCHAR(120) NOT NULL CHECK (length(trim(name)) > 0),
 -- Groups "Apples", "apple" and "APPLE" as one item.
 name_key VARCHAR(140) GENERATED ALWAYS AS (COALESCE(NULLIF(trim(regexp_replace(regexp_replace(regexp_replace(lower(name),'[^[:alnum:]]+',' ','g'),
   '([^ ]{2,})oes( |$)','\1o\2','g'),'([^ ]{2,}[^s ])s( |$)','\1\2','g')),''),lower(name))) STORED,
 quantity NUMERIC(12,3) CHECK (quantity > 0),
 unit VARCHAR(20),
 rate NUMERIC(14,2) CHECK (rate > 0),
 amount NUMERIC(14,2) CHECK (amount > 0),
 UNIQUE (bill_id, position)
);
CREATE INDEX idx_expense_bill_item_key ON expense_bill_item(name_key, bill_id);
CREATE INDEX idx_expense_bill_approved ON expense_bill(location_id, bill_date DESC) WHERE status='APPROVED';

-- Bills read before this change kept their items as text, with quantity and unit together ("2 kg").
INSERT INTO expense_bill_item(bill_id,position,name,quantity,unit,rate,amount)
SELECT id,n,name,quantity,
  CASE WHEN unit IN ('kgs','kilo','kilos') THEN 'kg' WHEN unit IN ('dozens','doz') THEN 'dozen' WHEN unit IN ('pcs','piece','pieces','nos','no') THEN 'pc'
       WHEN unit IN ('l','ltr','ltrs','litre','litres','liter','liters') THEN 'litre' ELSE NULLIF(unit,'') END,
  CASE WHEN quantity > 0 AND amount > 0 THEN NULLIF(round(amount/quantity,2),0) END, amount
FROM (SELECT b.id,(e.n)::int AS n,left(trim(e.i->>'name'),120) AS name,
        NULLIF(round(substring(e.i->>'quantity' FROM '^\s*([0-9]{1,8}(?:\.[0-9]+)?)')::numeric,3),0) AS quantity,
        left(trim(both ' .' FROM lower(regexp_replace(COALESCE(e.i->>'quantity',''),'^\s*[0-9.]+\s*',''))),20) AS unit,
        NULLIF((e.i->>'amount')::numeric,0) AS amount
      FROM expense_bill b CROSS JOIN LATERAL jsonb_array_elements(b.line_items::jsonb) WITH ORDINALITY AS e(i,n)) s
WHERE name <> '';
