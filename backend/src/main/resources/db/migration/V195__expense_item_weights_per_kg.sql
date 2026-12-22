-- "500 g for 32.50" is a price of 65 per kg. Rates per gram rounded to paise mean nothing and can't be compared with kilos.
UPDATE expense_bill_item SET quantity=round(quantity/1000,3), unit=CASE WHEN unit='ml' THEN 'litre' ELSE 'kg' END,
  rate=CASE WHEN amount IS NOT NULL THEN NULLIF(round(amount*1000/quantity,2),0) WHEN rate IS NOT NULL THEN rate*1000 END
WHERE unit IN ('g','gm','gms','gram','grams','ml') AND quantity>=1;
