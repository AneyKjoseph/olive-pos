-- Install this function in the Supabase SQL Editor before using the Analytics tab.
CREATE OR REPLACE FUNCTION public.get_sales_analytics(
  p_start_date DATE,
  p_end_date DATE,
  p_shop_id UUID DEFAULT NULL,
  p_visible_shop_id UUID DEFAULT NULL,
  p_timezone TEXT DEFAULT 'UTC'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  result JSONB;
BEGIN
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN
    RAISE EXCEPTION 'A valid analytics date range is required';
  END IF;

  WITH period_bills AS (
    SELECT
      b.id,
      b.total_amount,
      b.cash_amount,
      b.upi_amount,
      b.payment_method,
      b.sales_channel,
      b.shop_id
    FROM public.bills AS b
    WHERE b.created_at >= (p_start_date::TIMESTAMP AT TIME ZONE p_timezone)
      AND b.created_at < ((p_end_date + 1)::TIMESTAMP AT TIME ZONE p_timezone)
  ),
  selected_bills AS (
    SELECT
      b.id,
      b.total_amount,
      b.cash_amount,
      b.upi_amount,
      b.payment_method,
      b.sales_channel,
      b.shop_id
    FROM period_bills AS b
    WHERE p_shop_id IS NULL OR b.shop_id = p_shop_id
  ),
  selected_payments AS (
    SELECT
      b.id,
      b.total_amount,
      b.payment_method,
      CASE
        WHEN b.sales_channel IN ('zomato', 'swiggy') THEN 0
        WHEN COALESCE(b.cash_amount, 0) > 0 OR COALESCE(b.upi_amount, 0) > 0
          THEN COALESCE(b.cash_amount, 0)
        WHEN COALESCE(b.payment_method, 'Cash') = 'UPI' THEN 0
        ELSE COALESCE(b.total_amount, 0)
      END AS cash_sales,
      CASE
        WHEN b.sales_channel IN ('zomato', 'swiggy') THEN 0
        WHEN COALESCE(b.cash_amount, 0) > 0 OR COALESCE(b.upi_amount, 0) > 0
          THEN COALESCE(b.upi_amount, 0)
        WHEN COALESCE(b.payment_method, 'Cash') = 'UPI'
          THEN COALESCE(b.total_amount, 0)
        ELSE 0
      END AS upi_sales,
      CASE
        WHEN b.sales_channel IN ('zomato', 'swiggy') THEN b.sales_channel
        ELSE 'shop_pos'
      END AS normalized_channel
    FROM selected_bills AS b
  ),
  channel_rows AS (
    SELECT
      channels.id,
      channels.label,
      COUNT(b.id)::INTEGER AS bill_count,
      COALESCE(SUM(b.total_amount), 0) AS total_sales
    FROM (
      VALUES
        ('shop_pos', 'Shop POS'),
        ('zomato', 'Zomato'),
        ('swiggy', 'Swiggy')
    ) AS channels(id, label)
    LEFT JOIN selected_payments AS b
      ON b.normalized_channel = channels.id
    GROUP BY channels.id, channels.label
  ),
  category_lines AS (
    SELECT
      COALESCE(bi.subtotal, 0) AS subtotal,
      COALESCE(matched_category.effective_expense_percentage, 0) AS expense_percentage
    FROM selected_bills AS b
    JOIN public.bill_items AS bi ON bi.bill_id = b.id
    LEFT JOIN LATERAL (
      SELECT
        o.id,
        o.category_name
      FROM public.orders AS o
      WHERE o.shop_id IS NOT DISTINCT FROM b.shop_id
        AND (
          o.advance_bill_id = b.id
          OR o.balance_bill_id = b.id
          OR LOWER(COALESCE(bi.item_name, '')) IN (
            LOWER('Order Advance - ' || COALESCE(o.order_ref, '')),
            LOWER('Order Balance - ' || COALESCE(o.order_ref, ''))
          )
        )
      ORDER BY CASE
        WHEN o.advance_bill_id = b.id OR o.balance_bill_id = b.id THEN 0
        ELSE 1
      END
      LIMIT 1
    ) AS linked_order ON TRUE
    CROSS JOIN LATERAL (
      SELECT CASE
        WHEN linked_order.id IS NULL
          THEN COALESCE(NULLIF(bi.category_name, ''), 'Uncategorized')
        ELSE COALESCE(NULLIF(linked_order.category_name, ''), 'Uncategorized')
      END AS category_name
    ) AS resolved_category
    LEFT JOIN LATERAL (
      SELECT
        COALESCE(sce.expense_percentage, c.expense_percentage, 0) AS effective_expense_percentage
      FROM public.categories AS c
      LEFT JOIN public.shop_category_expenses AS sce
        ON sce.category_id = c.id
        AND sce.shop_id = b.shop_id
      WHERE LOWER(TRIM(c.name)) = LOWER(TRIM(resolved_category.category_name))
      ORDER BY c.id
      LIMIT 1
    ) AS matched_category ON TRUE
  ),
  category_sales AS (
    SELECT
      SUM(subtotal) AS total_sales,
      SUM(subtotal * expense_percentage / 100) AS expense_amount
    FROM category_lines
  ),
  shop_rows AS (
    SELECT
      shop.id AS shop_id,
      shop.name AS shop_name,
      shop.sales_profile_name,
      shop.location,
      COUNT(b.id)::INTEGER AS bill_count,
      COALESCE(SUM(b.total_amount), 0) AS total_sales,
      COALESCE(SUM(
        CASE
          WHEN b.sales_channel IN ('zomato', 'swiggy') THEN 0
          WHEN COALESCE(b.cash_amount, 0) > 0 OR COALESCE(b.upi_amount, 0) > 0
            THEN COALESCE(b.cash_amount, 0)
          WHEN COALESCE(b.payment_method, 'Cash') = 'UPI' THEN 0
          ELSE COALESCE(b.total_amount, 0)
        END
      ), 0) AS cash_sales,
      COALESCE(SUM(
        CASE
          WHEN b.sales_channel IN ('zomato', 'swiggy') THEN 0
          WHEN COALESCE(b.cash_amount, 0) > 0 OR COALESCE(b.upi_amount, 0) > 0
            THEN COALESCE(b.upi_amount, 0)
          WHEN COALESCE(b.payment_method, 'Cash') = 'UPI'
            THEN COALESCE(b.total_amount, 0)
          ELSE 0
        END
      ), 0) AS upi_sales
    FROM public.shops AS shop
    LEFT JOIN period_bills AS b ON b.shop_id = shop.id
    WHERE p_visible_shop_id IS NULL OR shop.id = p_visible_shop_id
    GROUP BY
      shop.id,
      shop.name,
      shop.sales_profile_name,
      shop.location
  ),
  shop_totals AS (
    SELECT
      COALESCE(SUM(total_sales), 0) AS total_sales,
      COALESCE(SUM(cash_sales), 0) AS cash_sales,
      COALESCE(SUM(upi_sales), 0) AS upi_sales
    FROM shop_rows
  )
  SELECT jsonb_build_object(
    'filteredBillCount', (SELECT COUNT(*)::INTEGER FROM selected_bills),
    'channelRows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'label', label,
        'billCount', bill_count,
        'totalSales', total_sales
      ) ORDER BY id)
      FROM channel_rows
    ), '[]'::JSONB),
    'shopRows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'shopId', shop_id,
        'shopName', shop_name,
        'salesProfileName', sales_profile_name,
        'location', location,
        'billCount', bill_count,
        'totalSales', total_sales,
        'cashSales', cash_sales,
        'upiSales', upi_sales
      ) ORDER BY shop_name)
      FROM shop_rows
    ), '[]'::JSONB),
    'allShopsCombinedSales', (SELECT total_sales FROM shop_totals),
    'allShopsCombinedCash', (SELECT cash_sales FROM shop_totals),
    'allShopsCombinedUpi', (SELECT upi_sales FROM shop_totals),
    'totalCashSales', COALESCE((
      SELECT SUM(cash_sales) FROM selected_payments
    ), 0),
    'totalUpiSales', COALESCE((
      SELECT SUM(upi_sales) FROM selected_payments
    ), 0),
    'totalOnlineSales', COALESCE((
      SELECT SUM(total_amount)
      FROM selected_payments
      WHERE normalized_channel IN ('zomato', 'swiggy')
        OR payment_method = 'Online'
    ), 0),
    'grandTotalSales', COALESCE((
      SELECT SUM(total_sales) FROM category_sales
    ), 0),
    'grandTotalExpense', COALESCE((
      SELECT SUM(expense_amount) FROM category_sales
    ), 0),
    'grandNetRevenue', COALESCE((
      SELECT SUM(total_sales - expense_amount) FROM category_sales
    ), 0)
  )
  INTO result;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_sales_analytics(DATE, DATE, UUID, UUID, TEXT)
  TO anon, authenticated;
