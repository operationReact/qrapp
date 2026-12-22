-- Menu supplied by the owner on 22 Dec 2026 for Meenakshi Towers. Adds rows only; existing items are untouched.
DO $$
DECLARE
  loc BIGINT;
  r RECORD;
  cat BIGINT;
  prod BIGINT;
  assigned BIGINT;
  item BIGINT;
  first_order INTEGER;
BEGIN
  SELECT id INTO loc FROM locations WHERE code='MEENAKSHI_TOWERS';
  IF loc IS NULL THEN RAISE EXCEPTION 'MEENAKSHI_TOWERS location not found'; END IF;

  SELECT COALESCE(max(display_order),0) INTO first_order FROM category WHERE location_id=loc;
  INSERT INTO category(name,location_id,is_deleted,display_order,ai_generated_image,category_type)
  SELECT c.name,loc,FALSE,first_order+c.n,FALSE,c.kind
  FROM (VALUES (1,'Breakfast','MENU'),(2,'Flavoured Rice & Sides','MENU'),(3,'Meals, Biryani & Paratha','MENU'),(4,'Juice','MENU'),
               (5,'Snacks & Chocolates','MRP_PRODUCT'),(6,'Cold Drinks','MRP_PRODUCT')) AS c(n,name,kind)
  ON CONFLICT (location_id,name,category_type) DO UPDATE SET is_deleted=FALSE;

  FOR r IN SELECT * FROM (VALUES
    ('Breakfast','Plain Dosa',39),('Breakfast','Masala Dosa',59),('Breakfast','Karam Dosa',49),('Breakfast','Ghee Dosa',49),
    ('Breakfast','Ghee Karam Dosa',59),('Breakfast','Uthappam',69),('Breakfast','Cheese Dosa',89),('Breakfast','Paneer Dosa',99),
    ('Breakfast','Onion Dosa',49),('Breakfast','Ghee Karam Onion Dosa',79),('Breakfast','Upma Dosa',59),('Breakfast','Upma',49),
    ('Breakfast','Uggani',39),('Breakfast','Mysore Bajji',49),('Breakfast','Puri',49),('Breakfast','Idly',49),
    ('Breakfast','Ghee Idly',59),('Breakfast','Ghee Karam Idly',69),('Breakfast','Maggi',59),('Breakfast','Veg Sandwich',59),
    ('Breakfast','Veg Cheese Sandwich',69),('Breakfast','Corn Sandwich',69),('Breakfast','Corn Cheese Sandwich',79),
    ('Breakfast','Paneer Cheese Sandwich',89),('Breakfast','White Sauce Pasta',99),('Breakfast','Red Sauce Pasta',99),
    ('Flavoured Rice & Sides','Jeera Rice',99),('Flavoured Rice & Sides','Tomato Rice',99),('Flavoured Rice & Sides','Lemon Rice',99),
    ('Flavoured Rice & Sides','Aloo Rice',99),('Flavoured Rice & Sides','Pudina Rice',99),('Flavoured Rice & Sides','Kothimeera Rice',99),
    ('Flavoured Rice & Sides','Pulihora',99),('Flavoured Rice & Sides','Chapathi Combo',99),('Flavoured Rice & Sides','Single Chapathi',20),
    ('Flavoured Rice & Sides','Curry',30),('Flavoured Rice & Sides','Dal',20),('Flavoured Rice & Sides','Curd',20),
    ('Meals, Biryani & Paratha','Mini Meals',129),('Meals, Biryani & Paratha','Full Meals',159),('Meals, Biryani & Paratha','Veg Biryani',149),
    ('Meals, Biryani & Paratha','Paneer Biryani',159),('Meals, Biryani & Paratha','Aloo Paratha',89),('Meals, Biryani & Paratha','Aloo Methi Paratha',99),
    ('Meals, Biryani & Paratha','Paneer Paratha',99),('Meals, Biryani & Paratha','Paneer Methi Paratha',109),
    ('Juice','Butter Milk',25),('Juice','Lemon Soda',25),('Juice','Watermelon Juice',40),('Juice','Muskmelon Juice',40),
    ('Juice','Pineapple Juice',49),('Juice','Apple Juice',49)
  ) AS m(category,name,price)
  LOOP
    SELECT id INTO STRICT cat FROM category WHERE location_id=loc AND name=r.category AND category_type='MENU';
    INSERT INTO menu_item(name,location_id,category_id,product_type,ordering_availability,fulfillment_type,inventory_mode,is_veg,available,is_hidden,is_deleted,recommended)
    VALUES(r.name,loc,cat,'PREPARED_FOOD','REGULAR_ONLY','SELF_PREPARED','UNLIMITED',TRUE,TRUE,FALSE,FALSE,FALSE) RETURNING id INTO item;
    INSERT INTO menu_item_selling_price_history(menu_item_id,selling_price,effective_from,reason) VALUES(item,r.price,now(),'Owner menu 22 Dec 2026');
  END LOOP;

  -- Packaged products live in the shared catalogue; each also has the menu row that ordering uses, as ProductCatalogService creates it.
  -- Stock starts at zero because the owner gave no counts.
  FOR r IN SELECT * FROM (VALUES
    ('Snacks & Chocolates','Maska Chaska',30),('Snacks & Chocolates','Bingo',50),('Snacks & Chocolates','Chips',50),
    ('Snacks & Chocolates','Zero Oil Mixture',60),('Snacks & Chocolates','Tedhe Medhe',20),('Snacks & Chocolates','Dark Fantasy',30),
    ('Snacks & Chocolates','Bourbon',30),('Snacks & Chocolates','Snickers (Yellow)',75),('Snacks & Chocolates','Snickers (Brown)',45),
    ('Snacks & Chocolates','Dairy Milk 112g',130),('Snacks & Chocolates','Yoga Bar',60),('Snacks & Chocolates','Makhana Chikki Bar',20),
    ('Snacks & Chocolates','Peanut Chikki Bar',20),('Snacks & Chocolates','Badam',30),
    ('Cold Drinks','Limca',20),('Cold Drinks','Sprite',20),('Cold Drinks','Pulpy Orange',20),('Cold Drinks','Maaza',20),
    ('Cold Drinks','Mountain Dew',20),('Cold Drinks','Coconut Water',65),('Cold Drinks','Sting',20),('Cold Drinks','Fanta',20),
    ('Cold Drinks','Jeera Soda',15),('Cold Drinks','Lime Soda',15),('Cold Drinks','Apple Soda',15)
  ) AS m(category,name,price)
  LOOP
    SELECT id INTO STRICT cat FROM category WHERE location_id=loc AND name=r.category AND category_type='MRP_PRODUCT';
    INSERT INTO product_master(name,variant_identity,is_active,is_veg) VALUES(r.name,'DEFAULT',TRUE,TRUE) RETURNING id INTO prod;
    INSERT INTO location_product(product_id,location_id,selling_price,mrp,cost_price,category_name,is_visible,is_available)
    VALUES(prod,loc,r.price,r.price,0,r.category,TRUE,TRUE) RETURNING id INTO assigned;
    INSERT INTO product_inventory(location_product_id,available_quantity,low_stock_threshold) VALUES(assigned,0,5);
    INSERT INTO menu_item(name,location_id,category_id,product_id,sku_code,product_type,ordering_availability,fulfillment_type,inventory_mode,is_veg,available,is_hidden,is_deleted,recommended,mrp,purchase_cost,estimated_cost)
    VALUES(r.name,loc,cat,prod,'CATALOG-'||prod||'-'||loc,'RETAIL_PRODUCT','REGULAR_ONLY','SELF_PREPARED','LIMITED',TRUE,TRUE,FALSE,FALSE,FALSE,r.price,0,0) RETURNING id INTO item;
    INSERT INTO menu_item_selling_price_history(menu_item_id,selling_price,effective_from,reason) VALUES(item,r.price,now(),'Catalog MRP');
    INSERT INTO inventory(menu_item_id,available_quantity,reserved_quantity,low_stock_threshold,last_updated_at) VALUES(item,0,0,5,now());
  END LOOP;
END $$;
