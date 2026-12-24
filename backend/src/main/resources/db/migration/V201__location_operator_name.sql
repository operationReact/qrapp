-- Vendor credited as running a food court, shown to customers ("Operated by ..."). NULL = none.
ALTER TABLE locations ADD COLUMN operator_name VARCHAR(60);
