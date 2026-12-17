-- Add category and multi-item order snapshots to the existing orders table.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS category_name TEXT,
  ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  ADD COLUMN IF NOT EXISTS order_items JSONB NOT NULL DEFAULT '[]'::JSONB;

UPDATE public.orders
SET category_name = COALESCE(
  NULLIF(category_name, ''),
  NULLIF(substring(order_ref FROM '\[([^\]]+)\]'), ''),
  CASE WHEN order_type = 'Theme' THEN 'Theme Cakes' ELSE 'Cakes' END
)
WHERE category_name IS NULL OR category_name = '';

UPDATE public.orders AS orders
SET category_id = categories.id
FROM public.categories AS categories
WHERE orders.category_id IS NULL
  AND LOWER(TRIM(categories.name)) = LOWER(TRIM(orders.category_name));

UPDATE public.orders
SET order_items = jsonb_build_array(jsonb_build_object(
  'categoryId', category_id,
  'categoryName', category_name,
  'subcategoryId', NULL,
  'flavor', COALESCE(cake_flavor, ''),
  'itemId', NULL,
  'itemName', COALESCE(NULLIF(cake_flavor, ''), order_ref, 'Order item'),
  'size', COALESCE(cake_size, ''),
  'quantity', GREATEST(COALESCE(quantity, 1), 1),
  'unitPrice', CASE
    WHEN GREATEST(COALESCE(quantity, 1), 1) > 0
      THEN COALESCE(total_amount, 0) / GREATEST(COALESCE(quantity, 1), 1)
    ELSE 0
  END,
  'subtotal', COALESCE(total_amount, 0),
  'type', COALESCE(order_type, 'Regular'),
  'themeSpecs', theme_specs,
  'designImageUrl', design_image_url,
  'wishes', wishes_on_cake
))
WHERE order_items IS NULL OR order_items = '[]'::JSONB;

CREATE INDEX IF NOT EXISTS orders_category_date_idx
  ON public.orders (category_name, order_date);
