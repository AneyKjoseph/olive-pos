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
      b.shop_id,
      b.created_at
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
      b.shop_id,
      b.created_at
    FROM period_bills AS b
    WHERE p_shop_id IS NULL OR b.shop_id = p_shop_id
  ),
  selected_payments AS (
    SELECT
      b.id,
      b.total_amount,
      b.cash_amount,
      b.upi_amount,
      b.payment_method,
      b.sales_channel,
      b.shop_id,
      b.created_at,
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
      b.shop_id,
      CASE
        WHEN p_start_date = p_end_date
          THEN DATE_TRUNC('hour', b.created_at AT TIME ZONE p_timezone)
        ELSE DATE_TRUNC('day', b.created_at AT TIME ZONE p_timezone)
      END AS bucket_at,
      resolved_category.category_name,
      matched_category.id AS category_id,
      COALESCE(bi.subtotal, 0) AS subtotal,
      COALESCE(bi.quantity, 0) AS quantity,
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
        c.id,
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
      category_id,
      category_name,
      SUM(subtotal) AS total_sales,
      SUM(quantity)::INTEGER AS units_sold,
      SUM(subtotal * expense_percentage / 100) AS expense_amount
    FROM category_lines
    GROUP BY category_id, category_name
  ),
  category_rows AS (
    SELECT
      sales.category_id,
      sales.category_name,
      CASE
        WHEN p_shop_id IS NULL AND sales.total_sales > 0
          THEN ROUND(sales.expense_amount / sales.total_sales * 100, 2)
        ELSE COALESCE(
          shop_expense.expense_percentage,
          category.expense_percentage,
          0
        )
      END AS expense_percentage,
      sales.total_sales,
      sales.units_sold,
      sales.expense_amount,
      sales.total_sales - sales.expense_amount AS net_after_expense
    FROM category_sales AS sales
    LEFT JOIN public.categories AS category ON category.id = sales.category_id
    LEFT JOIN public.shop_category_expenses AS shop_expense
      ON shop_expense.category_id = sales.category_id
      AND shop_expense.shop_id = p_shop_id

    UNION ALL

    SELECT
      category.id AS category_id,
      category.name AS category_name,
      COALESCE(shop_expense.expense_percentage, category.expense_percentage, 0)
        AS expense_percentage,
      0 AS total_sales,
      0 AS units_sold,
      0 AS expense_amount,
      0 AS net_after_expense
    FROM public.categories AS category
    LEFT JOIN public.shop_category_expenses AS shop_expense
      ON shop_expense.category_id = category.id
      AND shop_expense.shop_id = p_shop_id
    WHERE NOT EXISTS (
      SELECT 1
      FROM category_sales AS sales
      WHERE sales.category_name = category.name
    )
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
      ), 0) AS upi_sales,
      COALESCE(stock.total_stock_units, 0) AS total_stock_units
    FROM public.shops AS shop
    LEFT JOIN period_bills AS b ON b.shop_id = shop.id
    LEFT JOIN LATERAL (
      SELECT SUM(ss.stock) AS total_stock_units
      FROM public.shop_stocks AS ss
      WHERE ss.shop_id = shop.id
    ) AS stock ON TRUE
    WHERE p_visible_shop_id IS NULL OR shop.id = p_visible_shop_id
    GROUP BY
      shop.id,
      shop.name,
      shop.sales_profile_name,
      shop.location,
      stock.total_stock_units
  ),
  shop_totals AS (
    SELECT
      COALESCE(SUM(total_sales), 0) AS total_sales,
      COALESCE(SUM(cash_sales), 0) AS cash_sales,
      COALESCE(SUM(upi_sales), 0) AS upi_sales
    FROM shop_rows
  ),
  shop_trend_rows AS (
    SELECT
      bills.bucket_at,
      TO_CHAR(
        bills.bucket_at,
        CASE
          WHEN p_start_date = p_end_date THEN 'YYYY-MM-DD HH24:MI'
          ELSE 'YYYY-MM-DD'
        END
      ) AS bucket,
      bills.shop_id,
      COALESCE(shop.name, 'Unassigned shop') AS shop_name,
      SUM(bills.total_amount) AS total_sales
    FROM (
      SELECT
        b.shop_id,
        b.total_amount,
        CASE
          WHEN p_start_date = p_end_date
            THEN DATE_TRUNC('hour', b.created_at AT TIME ZONE p_timezone)
          ELSE DATE_TRUNC('day', b.created_at AT TIME ZONE p_timezone)
        END AS bucket_at
      FROM selected_bills AS b
    ) AS bills
    LEFT JOIN public.shops AS shop ON shop.id = bills.shop_id
    GROUP BY bills.bucket_at, bills.shop_id, shop.name
  ),
  category_trend_rows AS (
    SELECT
      bucket_at,
      TO_CHAR(
        bucket_at,
        CASE
          WHEN p_start_date = p_end_date THEN 'YYYY-MM-DD HH24:MI'
          ELSE 'YYYY-MM-DD'
        END
      ) AS bucket,
      category_id,
      category_name,
      SUM(subtotal) AS total_sales
    FROM category_lines
    GROUP BY bucket_at, category_id, category_name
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
    'categoryRows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'categoryId', category_id,
        'categoryName', category_name,
        'expensePercentage', expense_percentage,
        'totalSales', total_sales,
        'unitsSold', units_sold,
        'expenseAmount', expense_amount,
        'netAfterExpense', net_after_expense
      ) ORDER BY category_name)
      FROM category_rows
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
        'upiSales', upi_sales,
        'totalStockUnits', total_stock_units
      ) ORDER BY shop_name)
      FROM shop_rows
    ), '[]'::JSONB),
    'shopTrendRows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'bucket', bucket,
        'shopId', shop_id,
        'shopName', shop_name,
        'totalSales', total_sales
      ) ORDER BY bucket_at, shop_name)
      FROM shop_trend_rows
    ), '[]'::JSONB),
    'categoryTrendRows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'bucket', bucket,
        'categoryId', category_id,
        'categoryName', category_name,
        'totalSales', total_sales
      ) ORDER BY bucket_at, category_name)
      FROM category_trend_rows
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
    ), 0),
    'totalAllShopsStock', COALESCE((
      SELECT SUM(stock) FROM public.shop_stocks
    ), 0)
  )
  INTO result;

  RETURN result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_sales_analytics(DATE, DATE, UUID, UUID, TEXT)
  TO anon, authenticated;
