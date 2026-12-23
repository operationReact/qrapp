-- Customers an admin saves once and picks when raising a manual invoice. Invoices keep their own copy
-- of these details, so changing or removing a saved customer never alters an existing invoice.
CREATE TABLE manual_invoice_customer (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    phone VARCHAR(40),
    email VARCHAR(254),
    gstin VARCHAR(15),
    address TEXT,
    place_of_supply VARCHAR(120),
    place_of_supply_state_code VARCHAR(2),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(120),
    updated_by VARCHAR(120)
);

-- One live entry per GSTIN; customers without a GSTIN are told apart by name.
CREATE UNIQUE INDEX uq_manual_invoice_customer_gstin
    ON manual_invoice_customer (upper(gstin)) WHERE is_active AND gstin IS NOT NULL;
CREATE UNIQUE INDEX uq_manual_invoice_customer_name
    ON manual_invoice_customer (lower(name)) WHERE is_active AND gstin IS NULL;

INSERT INTO manual_invoice_customer (name, gstin, address, place_of_supply, place_of_supply_state_code, created_by)
VALUES ('Urb Ventures Private Limited', '36AACCU3972A1ZI',
        '10th Floor, Raheja Mindspace, Madhapur, Serilingampally Mandal, Ranga Reddy, Hyderabad, Telangana - 500031',
        'Hyderabad', '36', 'Initial setup');
