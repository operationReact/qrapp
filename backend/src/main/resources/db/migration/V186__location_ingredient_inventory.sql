-- Separate raw materials from sellable menu-item stock. Quantities use each ingredient's fixed unit.
CREATE TABLE location_ingredient (
 id BIGSERIAL PRIMARY KEY,
 location_id BIGINT NOT NULL REFERENCES locations(id),
 operator_id BIGINT REFERENCES food_court_operator(id),
 name VARCHAR(120) NOT NULL CHECK(length(trim(name))>0),
 unit VARCHAR(12) NOT NULL CHECK(unit IN ('KG','G','L','ML','UNIT')),
 on_hand NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK(on_hand>=0),
 low_threshold NUMERIC(18,3) NOT NULL DEFAULT 0 CHECK(low_threshold>=0),
 average_unit_cost NUMERIC(18,6) NOT NULL DEFAULT 0 CHECK(average_unit_cost>=0),
 created_by BIGINT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_location_ingredient_name ON location_ingredient(location_id,coalesce(operator_id,0),lower(trim(name)));
CREATE TABLE location_ingredient_recipe (
 menu_item_id BIGINT NOT NULL REFERENCES menu_item(id) ON DELETE RESTRICT,
 ingredient_id BIGINT NOT NULL REFERENCES location_ingredient(id) ON DELETE RESTRICT,
 quantity NUMERIC(18,3) NOT NULL CHECK(quantity>0),
 updated_by BIGINT NOT NULL REFERENCES users(id),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(menu_item_id,ingredient_id)
);
CREATE TABLE location_ingredient_consumption (
 order_id BIGINT PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
 location_id BIGINT NOT NULL REFERENCES locations(id),
 operator_id BIGINT REFERENCES food_court_operator(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 configured_item_lines INTEGER NOT NULL DEFAULT 0 CHECK(configured_item_lines>=0),
 unconfigured_item_lines INTEGER NOT NULL DEFAULT 0 CHECK(unconfigured_item_lines>=0),
 applied_at TIMESTAMPTZ,
 applied_by BIGINT REFERENCES users(id)
);
CREATE TABLE location_ingredient_consumption_line (
 order_id BIGINT NOT NULL REFERENCES location_ingredient_consumption(order_id) ON DELETE RESTRICT,
 ingredient_id BIGINT NOT NULL REFERENCES location_ingredient(id) ON DELETE RESTRICT,
 quantity NUMERIC(18,3) NOT NULL CHECK(quantity>0),
 PRIMARY KEY(order_id,ingredient_id)
);
CREATE TABLE location_ingredient_movement (
 id BIGSERIAL PRIMARY KEY,
 ingredient_id BIGINT NOT NULL REFERENCES location_ingredient(id),
 movement_type VARCHAR(20) NOT NULL CHECK(movement_type IN ('PURCHASE','WASTAGE','ADJUSTMENT','CONSUMPTION')),
 old_quantity NUMERIC(18,3) NOT NULL,
 new_quantity NUMERIC(18,3) NOT NULL CHECK(new_quantity>=0),
 unit_cost NUMERIC(18,6) NOT NULL CHECK(unit_cost>=0),
 movement_cost NUMERIC(24,2) NOT NULL,
 reason VARCHAR(240) NOT NULL,
 order_id BIGINT REFERENCES orders(id),
 actor_id BIGINT NOT NULL REFERENCES users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_ingredient_order_consumption ON location_ingredient_movement(order_id,ingredient_id) WHERE movement_type='CONSUMPTION';
CREATE INDEX idx_ingredient_movement_history ON location_ingredient_movement(ingredient_id,created_at DESC);
-- Snapshot configured recipe quantities when an order first completes. Stock application
-- is reviewed separately so incomplete recipes or shortages never interrupt checkout.
CREATE FUNCTION queue_location_ingredient_consumption() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status IN ('COMPLETED','DELIVERED') AND OLD.status IS DISTINCT FROM NEW.status THEN
   INSERT INTO location_ingredient_consumption(order_id,location_id,operator_id)
   SELECT NEW.id,NEW.location_id,r.operator_id
   FROM operating_order_attribution a JOIN location_operating_model_revision r ON r.id=a.revision_id
   WHERE a.order_id=NEW.id AND r.location_id=NEW.location_id
   AND EXISTS(SELECT 1 FROM order_item oi JOIN location_ingredient_recipe rec ON rec.menu_item_id=oi.item_id
    JOIN location_ingredient i ON i.id=rec.ingredient_id WHERE oi.order_id=NEW.id AND i.location_id=NEW.location_id AND i.operator_id IS NOT DISTINCT FROM r.operator_id)
   ON CONFLICT(order_id) DO NOTHING;
   IF FOUND THEN
    UPDATE location_ingredient_consumption c SET
     configured_item_lines=(SELECT count(*) FROM order_item oi WHERE oi.order_id=NEW.id AND EXISTS(
      SELECT 1 FROM location_ingredient_recipe rec JOIN location_ingredient i ON i.id=rec.ingredient_id
      WHERE rec.menu_item_id=oi.item_id AND i.location_id=c.location_id AND i.operator_id IS NOT DISTINCT FROM c.operator_id)),
     unconfigured_item_lines=(SELECT count(*) FROM order_item oi WHERE oi.order_id=NEW.id AND NOT EXISTS(
      SELECT 1 FROM location_ingredient_recipe rec JOIN location_ingredient i ON i.id=rec.ingredient_id
      WHERE rec.menu_item_id=oi.item_id AND i.location_id=c.location_id AND i.operator_id IS NOT DISTINCT FROM c.operator_id))
    WHERE c.order_id=NEW.id;
    INSERT INTO location_ingredient_consumption_line(order_id,ingredient_id,quantity)
    SELECT NEW.id,i.id,sum(oi.quantity*rec.quantity)
    FROM order_item oi JOIN location_ingredient_recipe rec ON rec.menu_item_id=oi.item_id
    JOIN location_ingredient i ON i.id=rec.ingredient_id JOIN location_ingredient_consumption c ON c.order_id=NEW.id
    WHERE oi.order_id=NEW.id AND i.location_id=c.location_id AND i.operator_id IS NOT DISTINCT FROM c.operator_id
    GROUP BY i.id HAVING sum(oi.quantity*rec.quantity)>0;
   END IF;
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER trg_location_ingredient_consumption AFTER UPDATE OF status ON orders FOR EACH ROW EXECUTE FUNCTION queue_location_ingredient_consumption();
