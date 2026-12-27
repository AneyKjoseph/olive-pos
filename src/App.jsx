import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ShoppingCart,
  Package,
  BarChart3,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  ShieldCheck,
  Receipt,
  Calendar,
  TrendingUp,
  Percent,
  Search,
  Layers,
  IndianRupee,
  Lock,
  LogOut,
  Banknote,
  QrCode,
  Users,
  UserPlus,
  Store,
  ArrowRightLeft,
  ImagePlus,
  FolderTree,
  X,
  Loader2,
  Save,
  ClipboardList,
  Clock,
  Phone,
  Sparkles,
  Globe,
  Edit3,
  Printer
} from 'lucide-react';
import MenuItemEditor from './components/MenuItemEditor.jsx';
import SearchableSelect from './components/SearchableSelect.jsx';
import StockItemEditor from './components/StockItemEditor.jsx';

const compressImageToDataUrl = (file, maxDimension = 480) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const image = new Image();
      image.onload = () => {
        let { width, height } = image;
        if (width > height && width > maxDimension) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else if (height > maxDimension) {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      image.onerror = reject;
      image.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

class SupabaseService {
  constructor(url, anonKey) {
    this.url = url?.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
    this.key = anonKey?.trim();
  }

  isConfigured() {
    return Boolean(this.url && this.key && this.url.startsWith('http'));
  }

  async request(path, options = {}) {
    if (!this.isConfigured()) throw new Error('Supabase credentials not configured');
    const cleanPath = path.replace(/^\/+/, '');
    const res = await fetch(`${this.url}/rest/v1/${cleanPath}`, {
      cache: 'no-store',
      ...options,
      headers: {
        apikey: this.key,
        Authorization: `Bearer ${this.key}`,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
        Prefer: options.prefer || 'return=representation',
        ...(options.headers || {})
      }
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Supabase Error (${res.status}): ${errText}`);
    }
    if (res.status === 204) return null;
    return res.json();
  }
}

const AUTH_SESSION_STORAGE_KEY = 'olive_pos_auth_session';
const SESSION_DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours
const COMMON_ERROR_MESSAGE = 'An error occured Contact Admin';
const ORDERS_FALLBACK_STORAGE_KEY = 'olive_pos_orders_fallback';
const BILL_SALES_CHANNELS = [
  { id: 'shop_pos', label: 'Shop POS' },
  { id: 'zomato', label: 'Zomato' },
  { id: 'swiggy', label: 'Swiggy' }
];
const createEmptyAnalyticsData = () => ({
  filteredBillCount: 0,
  channelRows: BILL_SALES_CHANNELS.map((channel) => ({
    ...channel,
    billCount: 0,
    totalSales: 0
  })),
  categoryRows: [],
  shopRows: [],
  shopTrendRows: [],
  categoryTrendRows: [],
  allShopsCombinedSales: 0,
  allShopsCombinedCash: 0,
  allShopsCombinedUpi: 0,
  totalCashSales: 0,
  totalUpiSales: 0,
  totalOnlineSales: 0,
  grandTotalSales: 0,
  grandTotalExpense: 0,
  grandNetRevenue: 0,
  totalAllShopsStock: 0
});
const createEmptyAnalyticsTrendData = () => ({
  shopTrendRows: [],
  categoryTrendRows: []
});
const getBillSalesChannel = (bill) =>
  BILL_SALES_CHANNELS.some((channel) => channel.id === bill?.sales_channel)
    ? bill.sales_channel
    : 'shop_pos';
const getBillSalesChannelLabel = (bill) =>
  BILL_SALES_CHANNELS.find((channel) => channel.id === getBillSalesChannel(bill))?.label ||
  'Shop POS';
const isPlatformSale = (bill) =>
  bill?.payment_method === 'Online' || getBillSalesChannel(bill) !== 'shop_pos';
const isCakeCategoryName = (name) =>
  ['cake', 'cakes', 'theme cake', 'theme cakes'].includes((name || '').trim().toLowerCase());
const getOrderItems = (order) => {
  if (Array.isArray(order?.order_items) && order.order_items.length > 0) {
    return order.order_items;
  }
  const categoryFromRef = order?.order_ref?.match(/\[([^\]]+)\]/)?.[1];
  const quantity = Math.max(1, Number(order?.quantity) || 1);
  const total = Number(order?.total_amount) || 0;
  return [
    {
      categoryId: order?.category_id || null,
      categoryName:
        order?.category_name ||
        categoryFromRef ||
        (order?.order_type === 'Theme' ? 'Theme Cakes' : 'Cakes'),
      flavor: order?.cake_flavor || '',
      itemName: order?.cake_flavor || order?.order_ref || 'Order item',
      size: order?.cake_size || '',
      quantity,
      unitPrice: total / quantity,
      subtotal: total,
      type: order?.order_type || 'Regular',
      themeSpecs: order?.theme_specs || null,
      designImageUrl: order?.design_image_url || null,
      wishes: order?.wishes_on_cake || null
    }
  ];
};
const isItemDisplayed = (item) => item?.is_displayed !== false;
const isItemAvailableAtShop = (item, shopId) =>
  !shopId ||
  !Array.isArray(item?.available_shop_ids) ||
  item.available_shop_ids.some((availableShopId) => String(availableShopId) === String(shopId));
const getAssortedBoxSize = (item, subcategories) => {
  const subcategory = subcategories.find(
    (entry) => String(entry.id) === String(item?.subcategory_id)
  );
  if (subcategory?.name.trim().toLowerCase() !== 'assorted box') return null;
  const itemType = String(item?.name ?? '').trim();
  if (!/^\d+$/.test(itemType)) return null;
  const size = Number.parseInt(itemType, 10);
  return Number.isSafeInteger(size) && size > 0 ? size : null;
};
const getCartStockDeductions = (entries) => {
  const deductions = new Map();
  entries.forEach((entry) => {
    const stockItems = entry.assortedItems || [entry.item];
    stockItems.forEach((stockItem) => {
      deductions.set(
        stockItem.id,
        (deductions.get(stockItem.id) || 0) + entry.quantity
      );
    });
  });
  return deductions;
};

const getLocalDateStr = (dateObj = new Date()) => {
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

const formatTime12Hour = (timeStr) => {
  if (!timeStr) return '--:--';
  const [hRaw, mRaw] = timeStr.split(':');
  const h = parseInt(hRaw, 10);
  if (isNaN(h)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${mRaw || '00'} ${suffix}`;
};

const formatLongDate = (dateStr, shortMonth = false) => {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    month: shortMonth ? 'short' : 'long',
    day: 'numeric',
    year: 'numeric'
  });
};

const loadFallbackOrders = () => {
  try {
    const raw = localStorage.getItem(ORDERS_FALLBACK_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveFallbackOrders = (ordersList) => {
  try {
    localStorage.setItem(ORDERS_FALLBACK_STORAGE_KEY, JSON.stringify(ordersList));
  } catch {
    // Ignore storage quota errors
  }
};

const loadActiveSession = () => {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.user && parsed?.expiresAt && Date.now() < parsed.expiresAt) {
      return parsed;
    }
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    return null;
  } catch {
    localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    return null;
  }
};

const SALES_TREND_COLORS = [
  '#6d28d9',
  '#d97706',
  '#059669',
  '#2563eb',
  '#e11d48',
  '#0891b2',
  '#65a30d',
  '#9333ea'
];

function ShopSalesTrendChart({ rows, buckets, granularity }) {
  const seriesMap = new Map();
  rows.forEach((row) => {
    const key = String(row.shopId ?? row.shopName);
    if (!seriesMap.has(key)) {
      seriesMap.set(key, { key, label: row.shopName || 'Unassigned shop', values: new Map() });
    }
    const series = seriesMap.get(key);
    const dateBucket = row.bucket.slice(0, 10);
    const bucket =
      granularity === 'hourly'
        ? row.bucket
        : granularity === 'daily'
        ? dateBucket
        : granularity === 'monthly'
        ? dateBucket.slice(0, 7)
        : dateBucket.slice(0, 4);
    series.values.set(
      bucket,
      (series.values.get(bucket) || 0) + (Number(row.totalSales) || 0)
    );
  });
  const series = Array.from(seriesMap.values());

  if (buckets.length === 0 || series.length === 0) {
    return (
      <div className="rounded-2xl border border-purple-100 bg-white p-5">
        <h3 className="text-sm font-bold text-purple-950">Shop-wise Sales</h3>
        <p className="mt-4 text-xs text-slate-400">No sales data for this period.</p>
      </div>
    );
  }

  const padding = { top: 18, right: 24, bottom: 46, left: 82 };
  const width = Math.max(
    900,
    padding.left + padding.right + Math.max(0, buckets.length - 1) * 80
  );
  const height = 300;
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxSales = series.reduce(
    (max, entry) =>
      buckets.reduce(
        (seriesMax, bucket) => Math.max(seriesMax, entry.values.get(bucket) || 0),
        max
      ),
    0
  );
  const yMax = maxSales > 0 ? maxSales : 1;
  const y = (value) => padding.top + plotHeight - (value / yMax) * plotHeight;
  const tickStep = Math.max(1, Math.ceil(buckets.length / 8));
  const visibleTicks = buckets
    .map((bucket, index) => ({ bucket, index }))
    .filter(({ index }) => index % tickStep === 0 || index === buckets.length - 1);
  const formatBucket = (bucket) => {
    if (granularity === 'hourly') return bucket.slice(-5);
    if (granularity === 'daily') return bucket.slice(5, 10);
    if (granularity === 'monthly') return `${bucket.slice(5, 7)}/${bucket.slice(2, 4)}`;
    return bucket;
  };
  const formatAmount = (value) => `₹${Math.round(value).toLocaleString('en-IN')}`;
  const x = (index) =>
    padding.left +
    (buckets.length === 1 ? plotWidth / 2 : (index / (buckets.length - 1)) * plotWidth);

  return (
    <div className="min-w-0 rounded-2xl border border-purple-100 bg-white p-5">
      <h3 className="text-sm font-bold text-purple-950">Shop-wise Sales</h3>
      <div className="mt-3 w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Shop-wise sales trend by ${granularity}`}
          className="h-64"
          style={{ width, minWidth: '100%' }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
            const value = yMax * fraction;
            const gridY = y(value);
            return (
              <g key={fraction}>
                <line
                  x1={padding.left}
                  x2={width - padding.right}
                  y1={gridY}
                  y2={gridY}
                  stroke="#e9d5ff"
                  strokeDasharray="3 4"
                />
                <text
                  x={padding.left - 10}
                  y={gridY + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748b"
                >
                  {formatAmount(value)}
                </text>
              </g>
            );
          })}
          {series.map((entry, seriesIndex) => {
            const points = buckets.map((bucket, index) => ({
              x: x(index),
              y: y(entry.values.get(bucket) || 0),
              value: entry.values.get(bucket) || 0,
              bucket
            }));
            const path = points
              .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
              .join(' ');
            const color = SALES_TREND_COLORS[seriesIndex % SALES_TREND_COLORS.length];
            return (
              <g key={entry.key}>
                <path
                  d={path}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {points.length <= 60 &&
                  points.map((point) => (
                    <circle
                      key={point.bucket}
                      cx={point.x}
                      cy={point.y}
                      r="3"
                      fill={color}
                    >
                      <title>
                        {entry.label} · {point.bucket}: {formatAmount(point.value)}
                      </title>
                    </circle>
                  ))}
              </g>
            );
          })}
          {visibleTicks.map(({ bucket, index }) => (
            <text
              key={bucket}
              x={x(index)}
              y={height - 12}
              textAnchor="middle"
              fontSize="11"
              fill="#64748b"
            >
              {formatBucket(bucket)}
            </text>
          ))}
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
        {series.map((entry, index) => (
          <span key={entry.key} className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: SALES_TREND_COLORS[index % SALES_TREND_COLORS.length] }}
            />
            {entry.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function CategorySalesPieChart({ rows }) {
  const categoryMap = new Map();
  rows.forEach((row) => {
    const key = String(row.categoryId ?? row.categoryName);
    const existing = categoryMap.get(key);
    if (existing) {
      existing.totalSales += Number(row.totalSales) || 0;
    } else {
      categoryMap.set(key, {
        key,
        label: row.categoryName || 'Uncategorized',
        totalSales: Number(row.totalSales) || 0
      });
    }
  });
  const categories = Array.from(categoryMap.values())
    .filter((category) => category.totalSales > 0)
    .sort((a, b) => b.totalSales - a.totalSales);
  const totalSales = categories.reduce((total, category) => total + category.totalSales, 0);

  if (categories.length === 0 || totalSales <= 0) {
    return (
      <div className="rounded-2xl border border-purple-100 bg-white p-5">
        <h3 className="text-sm font-bold text-purple-950">Category-wise Sales</h3>
        <p className="mt-4 text-xs text-slate-400">No sales data for this period.</p>
      </div>
    );
  }

  const center = 110;
  const radius = 96;
  let currentAngle = -Math.PI / 2;
  const slices = categories.map((category, index) => {
    const angle = (category.totalSales / totalSales) * Math.PI * 2;
    const startAngle = currentAngle;
    const endAngle = currentAngle + angle;
    currentAngle = endAngle;
    const startX = center + radius * Math.cos(startAngle);
    const startY = center + radius * Math.sin(startAngle);
    const endX = center + radius * Math.cos(endAngle);
    const endY = center + radius * Math.sin(endAngle);
    const largeArc = angle > Math.PI ? 1 : 0;
    return {
      ...category,
      color: SALES_TREND_COLORS[index % SALES_TREND_COLORS.length],
      percentage: (category.totalSales / totalSales) * 100,
      path:
        categories.length === 1
          ? null
          : `M ${center} ${center} L ${startX} ${startY} A ${radius} ${radius} 0 ${largeArc} 1 ${endX} ${endY} Z`
    };
  });
  const formatAmount = (value) => `₹${Math.round(value).toLocaleString('en-IN')}`;

  return (
    <div className="min-w-0 rounded-2xl border border-purple-100 bg-white p-5">
      <h3 className="text-sm font-bold text-purple-950">Category-wise Sales</h3>
      <div className="mt-3 grid grid-cols-1 items-center gap-4 sm:grid-cols-[230px_minmax(0,1fr)]">
        <svg
          viewBox="0 0 220 220"
          role="img"
          aria-label="Category-wise sales pie chart"
          className="mx-auto h-56 w-56"
        >
          {slices.map((slice) =>
            slice.path ? (
              <path key={slice.key} d={slice.path} fill={slice.color} stroke="white" strokeWidth="2">
                <title>
                  {slice.label}: {formatAmount(slice.totalSales)} ({slice.percentage.toFixed(1)}%)
                </title>
              </path>
            ) : (
              <circle key={slice.key} cx={center} cy={center} r={radius} fill={slice.color}>
                <title>
                  {slice.label}: {formatAmount(slice.totalSales)} (100%)
                </title>
              </circle>
            )
          )}
        </svg>
        <div className="max-h-56 space-y-2 overflow-y-auto">
          {slices.map((slice) => (
            <div key={slice.key} className="flex items-start justify-between gap-3 text-xs">
              <span className="inline-flex min-w-0 items-center gap-2 text-slate-600">
                <span
                  className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="break-words">{slice.label}</span>
              </span>
              <span className="shrink-0 text-right font-semibold text-slate-700">
                {formatAmount(slice.totalSales)} · {slice.percentage.toFixed(1)}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const initialSession = useMemo(() => loadActiveSession(), []);

  // Navigation & Authentication State
  const [activeRole, setActiveRole] = useState('sales');
  const [adminTab, setAdminTab] = useState('analytics');
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(() => Boolean(initialSession?.user));
  const [loginUserInput, setLoginUserInput] = useState('');
  const [loginPassInput, setLoginPassInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [currentLoggedInUser, setCurrentLoggedInUser] = useState(() => initialSession?.user || null);
  const [dbUsers, setDbUsers] = useState([]);
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState('shop-admin');
  const [newUserShopId, setNewUserShopId] = useState('');

  // Multi-Shop & Shop Stock States
  const [shops, setShops] = useState([]);
  const [shopStocks, setShopStocks] = useState([]);
  const [shopCategoryExpenses, setShopCategoryExpenses] = useState([]);
  const [activeShopId, setActiveShopId] = useState(() => initialSession?.user?.shop_id || '');
  const [adminSelectedShopFilter, setAdminSelectedShopFilter] = useState('ALL');
  const [newShopName, setNewShopName] = useState('');
  const [newShopSalesProfile, setNewShopSalesProfile] = useState('');
  const [newShopLocation, setNewShopLocation] = useState('');

  // Stock Assignment Cascading Dropdown States (Shop -> Category -> Flavour -> Item Type -> Count)
  const [assignShopId, setAssignShopId] = useState('');
  const [assignCategoryId, setAssignCategoryId] = useState('');
  const [assignSubcategoryId, setAssignSubcategoryId] = useState('');
  const [assignItemId, setAssignItemId] = useState('');
  const [assignStockQty, setAssignStockQty] = useState('');

  // Stock Transfer Cascading Dropdown States (From Shop -> To Shop -> Category -> Flavour -> Item Type -> Qty)
  const [transferFromShopId, setTransferFromShopId] = useState('');
  const [transferToShopId, setTransferToShopId] = useState('');
  const [transferCategoryId, setTransferCategoryId] = useState('');
  const [transferSubcategoryId, setTransferSubcategoryId] = useState('');
  const [transferItemId, setTransferItemId] = useState('');
  const [transferQty, setTransferQty] = useState('');

  // Unified Stock Management Filters & Add-Stock Draft Map
  const [stockAlertStatusFilter, setStockAlertStatusFilter] = useState('ALL');
  const [stockUpdateShopFilter, setStockUpdateShopFilter] = useState('ALL');
  const [stockUpdateCategoryFilter, setStockUpdateCategoryFilter] = useState('ALL');
  const [stockGlanceFlavourFilter, setStockGlanceFlavourFilter] = useState('ALL');
  const [stockGlanceItemTypeFilter, setStockGlanceItemTypeFilter] = useState('ALL');
  const [stockUpdateSearchQuery, setStockUpdateSearchQuery] = useState('');
  const [menuEditorSearchQuery, setMenuEditorSearchQuery] = useState('');
  const [menuEditorCategoryFilter, setMenuEditorCategoryFilter] = useState('ALL');
  const [menuEditorSubcategoryFilter, setMenuEditorSubcategoryFilter] = useState('ALL');
  const [menuEditorItemFilter, setMenuEditorItemFilter] = useState('ALL');
  const [menuItemDrafts, setMenuItemDrafts] = useState({});
  const [savingMenuCategoryIds, setSavingMenuCategoryIds] = useState(() => new Set());
  const [stockDrafts, setStockDrafts] = useState({});
  const [stockUpdatePreview, setStockUpdatePreview] = useState(null);
  const handleMenuItemDraftChange = useCallback((itemId, draft) => {
    setMenuItemDrafts((current) => {
      if (draft == null) {
        if (!Object.prototype.hasOwnProperty.call(current, itemId)) return current;
        const next = { ...current };
        delete next[itemId];
        return next;
      }
      return { ...current, [itemId]: draft };
    });
  }, []);

  // Supabase Connection State
  const [sbUrl] = useState(() => {
    try {
      return (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || localStorage.getItem('olive_pos_sb_url') || '';
    } catch {
      return localStorage.getItem('olive_pos_sb_url') || '';
    }
  });
  const [sbKey] = useState(() => {
    try {
      return (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_ANON_KEY) || localStorage.getItem('olive_pos_sb_key') || '';
    } catch {
      return localStorage.getItem('olive_pos_sb_key') || '';
    }
  });

  const supabase = useMemo(() => new SupabaseService(sbUrl, sbKey), [sbUrl, sbKey]);
  const [isLiveSupabase, setIsLiveSupabase] = useState(false);
  const [databaseConnectionStatus, setDatabaseConnectionStatus] = useState('checking');

  useEffect(() => {
    if (isAdminAuthenticated) return undefined;

    let isCurrentCheck = true;
    if (!supabase.isConfigured()) {
      setDatabaseConnectionStatus('disconnected');
      return () => {
        isCurrentCheck = false;
      };
    }

    setDatabaseConnectionStatus('checking');
    supabase
      .request('app_users?select=id&limit=1')
      .then(() => {
        if (isCurrentCheck) setDatabaseConnectionStatus('connected');
      })
      .catch((error) => {
        console.error('Unable to verify database connection:', error);
        if (isCurrentCheck) setDatabaseConnectionStatus('disconnected');
      });

    return () => {
      isCurrentCheck = false;
    };
  }, [supabase, isAdminAuthenticated]);

  // Core Shared Catalog Data States (Common to all shops)
  const [categories, setCategories] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [items, setItems] = useState([]);
  const [bills, setBills] = useState([]);

  // Sales POS Orders State (Accept Order + Advance Billing + Due Billing on Order Date)
  const [orders, setOrders] = useState(() => loadFallbackOrders());
  const [isOrdersTableAvailable, setIsOrdersTableAvailable] = useState(false);
  const [ordersSyncError, setOrdersSyncError] = useState('');
  const [dueOrdersDate, setDueOrdersDate] = useState(() => getLocalDateStr());
  const [orderCustomerNameInput, setOrderCustomerNameInput] = useState('');
  const [orderContactPhoneInput, setOrderContactPhoneInput] = useState('');
  const [orderDateTimeInput, setOrderDateTimeInput] = useState(() => `${getLocalDateStr()}T18:00`);
  const [orderCategoryId, setOrderCategoryId] = useState('');
  const [orderCakeTypeInput, setOrderCakeTypeInput] = useState('Regular');
  const [orderCakeFlavorInput, setOrderCakeFlavorInput] = useState('');
  const [orderCustomFlavorInput, setOrderCustomFlavorInput] = useState('');
  const [orderCakeSizeInput, setOrderCakeSizeInput] = useState('');
  const [orderCustomSizeInput, setOrderCustomSizeInput] = useState('');
  const [orderThemeSpecsInput, setOrderThemeSpecsInput] = useState('');
  const [orderDesignImageUrl, setOrderDesignImageUrl] = useState('');
  const [orderWishesInput, setOrderWishesInput] = useState('');
  const [orderTotalInput, setOrderTotalInput] = useState('');
  const [orderAdvanceInput, setOrderAdvanceInput] = useState('');
  const [orderAdvancePaymentMethod, setOrderAdvancePaymentMethod] = useState('Cash');
  const [orderSplitCashAmount, setOrderSplitCashAmount] = useState('');
  const [orderSplitUpiAmount, setOrderSplitUpiAmount] = useState('');
  const [orderLineSubcategoryId, setOrderLineSubcategoryId] = useState('');
  const [orderLineItemId, setOrderLineItemId] = useState('');
  const [orderLineQuantity, setOrderLineQuantity] = useState('1');
  const [orderCustomItemSize, setOrderCustomItemSize] = useState('');
  const [orderCustomItemPrice, setOrderCustomItemPrice] = useState('');
  const [orderOtherDescriptionInput, setOrderOtherDescriptionInput] = useState('');

  // Admin Orders Dashboard State
  const [adminOrdersDate, setAdminOrdersDate] = useState(() => getLocalDateStr());
  const [adminOrdersShopFilter, setAdminOrdersShopFilter] = useState('ALL');
  const [otherOrdersShopFilter, setOtherOrdersShopFilter] = useState('ALL');
  const [otherOrdersDateMode, setOtherOrdersDateMode] = useState('today');
  const [otherOrdersLastDays, setOtherOrdersLastDays] = useState('7');
  const [otherOrdersStartDate, setOtherOrdersStartDate] = useState(() => getLocalDateStr());
  const [otherOrdersEndDate, setOtherOrdersEndDate] = useState(() => getLocalDateStr());
  const [otherOrdersCategoryFilter, setOtherOrdersCategoryFilter] = useState('ALL');
  const [otherOrdersFlavorFilter, setOtherOrdersFlavorFilter] = useState('ALL');
  const [otherOrdersSort, setOtherOrdersSort] = useState('date-desc');
  const [printReportCategoryFilter, setPrintReportCategoryFilter] = useState('ALL');
  const [editingOrder, setEditingOrder] = useState(null);
  const [editingOtherOrder, setEditingOtherOrder] = useState(null);
  const [ordersToPrint, setOrdersToPrint] = useState([]);
  const [isSavingOrderEdit, setIsSavingOrderEdit] = useState(false);
  const [isSavingOtherOrderEdit, setIsSavingOtherOrderEdit] = useState(false);

  // Sales POS Cart State
  const [cart, setCart] = useState([]);
  const [assortedBoxItem, setAssortedBoxItem] = useState(null);
  const [assortedSelections, setAssortedSelections] = useState({});
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [salesChannel, setSalesChannel] = useState('shop_pos');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [splitCashAmount, setSplitCashAmount] = useState('');
  const [splitUpiAmount, setSplitUpiAmount] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('ALL');
  const [selectedSubcategoryFilter, setSelectedSubcategoryFilter] = useState('ALL');
  const [selectedPosItemTypeFilter, setSelectedPosItemTypeFilter] = useState('ALL');
  const [latestGeneratedBill, setLatestGeneratedBill] = useState(null);

  // Admin Shared Catalog Form States
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('');
  const [newItemSubcategory, setNewItemSubcategory] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newSubcategoryParentId, setNewSubcategoryParentId] = useState('');
  const [newSubcategoryName, setNewSubcategoryName] = useState('');
  const [expenseConfigShopId, setExpenseConfigShopId] = useState('');
  const [expenseConfigCategoryId, setExpenseConfigCategoryId] = useState('');
  const [expenseConfigRate, setExpenseConfigRate] = useState('15');

  // Admin Sales Analytics & Generated Bills Tab Filters
  const [salesReportPeriod, setSalesReportPeriod] = useState('daily');
  const [analyticsTrendGranularity, setAnalyticsTrendGranularity] = useState('auto');
  const [analyticsTrendPeriod, setAnalyticsTrendPeriod] = useState('30');
  const [analyticsDate, setAnalyticsDate] = useState(() => {
    return getLocalDateStr();
  });
  const [analyticsTrendStartDate, setAnalyticsTrendStartDate] = useState(() => {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 29);
    return getLocalDateStr(startDate);
  });
  const [analyticsTrendEndDate, setAnalyticsTrendEndDate] = useState(() => getLocalDateStr());
  const [analyticsStartDate, setAnalyticsStartDate] = useState(() => {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 6);
    return getLocalDateStr(startDate);
  });
  const [analyticsEndDate, setAnalyticsEndDate] = useState(() => getLocalDateStr());
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');
  const [analyticsData, setAnalyticsData] = useState(createEmptyAnalyticsData);
  const [analyticsTrendLoading, setAnalyticsTrendLoading] = useState(false);
  const [analyticsTrendError, setAnalyticsTrendError] = useState('');
  const [analyticsTrendData, setAnalyticsTrendData] = useState(createEmptyAnalyticsTrendData);
  const [billDateFilter, setBillDateFilter] = useState(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  });
  const [billSearchQuery, setBillSearchQuery] = useState('');
  const [billPaymentFilter, setBillPaymentFilter] = useState('ALL');
  const [billSalesChannelFilter, setBillSalesChannelFilter] = useState('ALL');
  const [billShopFilter, setBillShopFilter] = useState('ALL');
  const [editingBillDateId, setEditingBillDateId] = useState(null);
  const [billDateDraft, setBillDateDraft] = useState('');
  const [processingBillAction, setProcessingBillAction] = useState(null);

  // UI Feedback State
  const [toast, setToast] = useState(null);

  // Submit / Action Loading States (prevent duplicate clicks)
  const [isGeneratingBill, setIsGeneratingBill] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [isCreatingShop, setIsCreatingShop] = useState(false);
  const [isAssigningStock, setIsAssigningStock] = useState(false);
  const [isTransferringStock, setIsTransferringStock] = useState(false);
  const [isCreatingItem, setIsCreatingItem] = useState(false);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [isSavingExpenseConfig, setIsSavingExpenseConfig] = useState(false);
  const [isAddingSubcategory, setIsAddingSubcategory] = useState(false);
  const [updatingBatchKey, setUpdatingBatchKey] = useState(null);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const handlePrintReportSection = (sectionKey) => {
    document.body.dataset.printReport = sectionKey;
    try {
      window.print();
    } finally {
      delete document.body.dataset.printReport;
    }
  };

  const handlePrintOrders = (ordersToPrintNow) => {
    if (!ordersToPrintNow?.length) {
      showToast('There are no orders to print for this date.', 'error');
      return;
    }
    setOrdersToPrint(ordersToPrintNow);
    window.setTimeout(() => window.print(), 100);
  };

  useEffect(() => {
    if (ordersToPrint.length === 0) return undefined;
    const clearPrintedOrders = () => setOrdersToPrint([]);
    window.addEventListener('afterprint', clearPrintedOrders);
    return () => window.removeEventListener('afterprint', clearPrintedOrders);
  }, [ordersToPrint]);

  // Keep active session valid for 2 hours across reloads and auto-expire when elapsed
  useEffect(() => {
    if (!isAdminAuthenticated) return;

    const checkSessionValidity = () => {
      const activeSession = loadActiveSession();
      if (!activeSession) {
        setIsAdminAuthenticated(false);
        setCurrentLoggedInUser(null);
        setActiveRole('sales');
        setCart([]);
        setLatestGeneratedBill(null);
        showToast('Your 2-hour session has expired. Please sign in again.', 'error');
      }
    };

    const intervalId = setInterval(checkSessionValidity, 60 * 1000);
    return () => clearInterval(intervalId);
  }, [isAdminAuthenticated]);

  // Fetch Data from Supabase if configured
  const syncFromSupabase = async (silent = false) => {
    if (!supabase.isConfigured()) {
      setIsLiveSupabase(false);
      return;
    }
    try {
      const categoriesPromise = supabase.request(
        'categories?select=id,name,expense_percentage&order=name.asc'
      );
      const itemsPromise = supabase.request(
        'items?select=id,name,category_id,subcategory_id,price,stock,is_displayed,available_shop_ids,updated_at&order=name.asc'
      );
      const billsPromise = supabase.request(
        'bills?select=id,bill_number,total_amount,payment_method,sales_channel,shop_id,created_at,cash_amount,upi_amount&order=created_at.desc&limit=500'
      );
      const billItemsPromise = supabase.request(
        'bill_items?select=id,bill_id,item_id,item_name,category_name,subcategory_name,quantity,unit_price,subtotal&order=created_at.desc&limit=2500'
      );

      const subcategoriesPromise = supabase
        .request('subcategories?select=id,category_id,name&order=name.asc')
        .catch(() => null);
      const shopsPromise = supabase
        .request('shops?select=id,name,sales_profile_name,location&order=name.asc')
        .catch(() => null);
      const shopStocksPath =
        currentLoggedInUser?.role === 'shop-admin' && currentLoggedInUser.shop_id
          ? `shop_stocks?select=id,shop_id,item_id,stock&shop_id=eq.${encodeURIComponent(currentLoggedInUser.shop_id)}`
          : 'shop_stocks?select=id,shop_id,item_id,stock';
      const shopStocksPromise = supabase.request(shopStocksPath).catch(() => null);
      const isCurrentUserShopAdmin = currentLoggedInUser?.role === 'shop-admin';
      const shopCategoryExpensesPromise = supabase
        .request('shop_category_expenses?select=id,shop_id,category_id,expense_percentage')
        .catch(() => null);
      const usersPromise = supabase
        .request('app_users?select=id,username,password,role,shop_id&order=created_at.asc')
        .catch(() => null);
      const ordersPromise = supabase
        .request(
          'orders?select=id,order_ref,order_type,customer_name,contact_phone,order_date,order_time,cake_flavor,cake_size,theme_specs,design_image_url,wishes_on_cake,total_amount,advance_paid,balance_due,status,shop_id,advance_bill_id,category_id,category_name,quantity,order_items,created_at&order=order_date.asc,created_at.desc'
        )
        .catch((error) => {
          console.error('Unable to load orders. Check the orders schema migration:', error);
          return null;
        });

      const [catsData, itemsData, shopsData, shopStocksData] = await Promise.all([
        categoriesPromise,
        itemsPromise,
        shopsPromise,
        shopStocksPromise
      ]);
      setCategories(catsData || []);
      setItems(itemsData || []);
      if (shopsData !== null) setShops(shopsData);
      if (shopStocksData !== null) setShopStocks(shopStocksData);
      setIsLiveSupabase(true);

      if (!itemsData || itemsData.length === 0) {
        setCart([]);
        setLatestGeneratedBill(null);
        setAssignItemId('');
      }

      if (!isCurrentUserShopAdmin && (!shopsData || shopsData.length === 0)) {
        setActiveShopId('');
        setAssignShopId('');
        setNewUserShopId('');
        setExpenseConfigShopId('');
      }

      const [
        billsData,
        billItemsData,
        subcatsData,
        shopCatExpData,
        usersData,
        ordersData
      ] = await Promise.all([
        billsPromise,
        billItemsPromise,
        subcategoriesPromise,
        shopCategoryExpensesPromise,
        usersPromise,
        ordersPromise
      ]);
      const billItemsByBillId = new Map();
      (billItemsData || []).forEach((billItem) => {
        const billItems = billItemsByBillId.get(billItem.bill_id);
        if (billItems) {
          billItems.push(billItem);
        } else {
          billItemsByBillId.set(billItem.bill_id, [billItem]);
        }
      });
      const billsWithItems = (billsData || []).map((b) => ({
        ...b,
        items: billItemsByBillId.get(b.id) || []
      }));

      setBills(billsWithItems);
      setSubcategories(subcatsData || []);
      setShopCategoryExpenses(shopCatExpData || []);
      setDbUsers(usersData || []);

      if (currentLoggedInUser) {
        const refreshedUser = (usersData || []).find(
          (user) => String(user.id) === String(currentLoggedInUser.id)
        );
        const userChanged =
          refreshedUser &&
          Object.keys(refreshedUser).some(
            (key) => refreshedUser[key] !== currentLoggedInUser[key]
          );

        if (userChanged) {
          setCurrentLoggedInUser(refreshedUser);
          if (refreshedUser.shop_id && refreshedUser.shop_id !== currentLoggedInUser.shop_id) {
            setActiveShopId(refreshedUser.shop_id);
          }
          const activeSession = loadActiveSession();
          if (activeSession) {
            try {
              localStorage.setItem(
                AUTH_SESSION_STORAGE_KEY,
                JSON.stringify({
                  user: refreshedUser,
                  expiresAt: activeSession.expiresAt
                })
              );
            } catch {
              // Ignore storage quota errors
            }
          }
        }
      }

      if (ordersData !== null) {
        setOrders(ordersData || []);
        setIsOrdersTableAvailable(true);
        setOrdersSyncError('');
      } else {
        setIsOrdersTableAvailable(false);
        setOrders(loadFallbackOrders());
        setOrdersSyncError(
          'Online order storage is unavailable. Ensure the orders table exists and run supabase_order_items_migration.sql.'
        );
      }

      if (!catsData || catsData.length === 0) {
        setNewItemCategory('');
        setNewSubcategoryParentId('');
        setExpenseConfigCategoryId('');
        setAssignCategoryId('');
      } else {
        setNewItemCategory((prev) =>
          catsData.some((c) => String(c.id) === String(prev)) ? prev : catsData[0].id
        );
        setNewSubcategoryParentId((prev) =>
          catsData.some((c) => String(c.id) === String(prev)) ? prev : catsData[0].id
        );
      }
      if (!silent) showToast('Synced live data from Supabase!');
    } catch (err) {
      console.error(err);
      setIsLiveSupabase(false);
      if (!silent) showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  const syncFromSupabaseRef = useRef(syncFromSupabase);
  syncFromSupabaseRef.current = syncFromSupabase;
  const hasSyncedForAuthSessionRef = useRef(false);

  useEffect(() => {
    if (!isAdminAuthenticated) {
      hasSyncedForAuthSessionRef.current = false;
      return;
    }
    if (!supabase.isConfigured()) return;
    if (!hasSyncedForAuthSessionRef.current) {
      hasSyncedForAuthSessionRef.current = true;
      syncFromSupabaseRef.current(true);
    }
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncFromSupabaseRef.current(true);
      }
    };

    window.addEventListener('focus', handleFocusOrVisible);
    document.addEventListener('visibilitychange', handleFocusOrVisible);

    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncFromSupabaseRef.current(true);
      }
    }, 30000);

    return () => {
      window.removeEventListener('focus', handleFocusOrVisible);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
      clearInterval(pollInterval);
    };
  }, [isAdminAuthenticated, supabase]);

  useEffect(() => {
    if (categories.length > 0) {
      if (!categories.some((c) => c.id === newItemCategory)) {
        setNewItemCategory(categories[0].id);
      }
      if (!categories.some((c) => c.id === newSubcategoryParentId)) {
        setNewSubcategoryParentId(categories[0].id);
      }
      if (!categories.some((c) => c.id === expenseConfigCategoryId)) {
        setExpenseConfigCategoryId(categories[0].id);
      }
      if (!categories.some((c) => c.id === assignCategoryId)) {
        setAssignCategoryId(categories[0].id);
      }
      if (!categories.some((c) => c.id === transferCategoryId)) {
        setTransferCategoryId(categories[0].id);
      }
    }
  }, [categories, newItemCategory, newSubcategoryParentId, expenseConfigCategoryId, assignCategoryId, transferCategoryId]);

  useEffect(() => {
    if (shops.length > 0) {
      if ((currentLoggedInUser?.role === 'shop-admin' || currentLoggedInUser?.role === 'staff') && currentLoggedInUser.shop_id) {
        setActiveShopId(currentLoggedInUser.shop_id);
      } else if (!activeShopId || !shops.some((s) => s.id === activeShopId)) {
        setActiveShopId(shops[0].id);
      }
      if (!assignShopId || !shops.some((s) => s.id === assignShopId)) {
        setAssignShopId(shops[0].id);
      }
      if (!transferFromShopId || !shops.some((s) => s.id === transferFromShopId)) {
        setTransferFromShopId(shops[0].id);
      }
      if (
        !transferToShopId ||
        !shops.some((s) => s.id === transferToShopId) ||
        (shops.length > 1 && transferToShopId === transferFromShopId)
      ) {
        const otherShop = shops.find((s) => s.id !== (transferFromShopId || shops[0].id));
        setTransferToShopId(otherShop ? otherShop.id : shops[0].id);
      }
      if (!newUserShopId || !shops.some((s) => s.id === newUserShopId)) {
        setNewUserShopId(shops[0].id);
      }
      if (!expenseConfigShopId || !shops.some((s) => s.id === expenseConfigShopId)) {
        setExpenseConfigShopId(shops[0].id);
      }
    }
  }, [shops, currentLoggedInUser, activeShopId, assignShopId, transferFromShopId, transferToShopId, newUserShopId, expenseConfigShopId]);

  // Keep Stock Assignment cascading dropdowns (Category -> Flavour -> Item Type) synchronized
  const getDistinctByName = (list = []) => {
    const seen = new Set();
    return list.filter((entry) => {
      const key = (entry?.name || '').trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  const distinctShops = useMemo(() => getDistinctByName(shops), [shops]);
  const distinctCategories = useMemo(() => getDistinctByName(categories), [categories]);
  const orderFormCategories = useMemo(
    () =>
      distinctCategories.filter(
        (category) =>
          !['theme cake', 'theme cakes'].includes((category.name || '').trim().toLowerCase())
      ),
    [distinctCategories]
  );

  const assignCategorySubcategories = useMemo(() => {
    if (!assignCategoryId) return [];
    return getDistinctByName(
      subcategories.filter((sc) => sc.category_id === assignCategoryId)
    );
  }, [subcategories, assignCategoryId]);

  const assignFilteredItems = useMemo(() => {
    return items.filter((it) => {
      if (!isItemDisplayed(it) || !isItemAvailableAtShop(it, assignShopId)) return false;
      if (!assignCategoryId) return true;
      if (it.category_id !== assignCategoryId) return false;
      if (assignSubcategoryId === 'GENERAL') {
        return !it.subcategory_id;
      }
      if (assignSubcategoryId) {
        return it.subcategory_id === assignSubcategoryId;
      }
      return true;
    });
  }, [items, assignCategoryId, assignSubcategoryId, assignShopId]);

  useEffect(() => {
    if (assignFilteredItems.length > 0) {
      if (!assignFilteredItems.some((i) => i.id === assignItemId)) {
        setAssignItemId(assignFilteredItems[0].id);
      }
    } else {
      setAssignItemId('');
    }
  }, [assignFilteredItems, assignItemId]);

  // Keep Stock Transfer cascading dropdowns (Category -> Flavour -> Item Type) synchronized
  const transferCategorySubcategories = useMemo(() => {
    if (!transferCategoryId) return [];
    return getDistinctByName(
      subcategories.filter((sc) => sc.category_id === transferCategoryId)
    );
  }, [subcategories, transferCategoryId]);

  const transferFilteredItems = useMemo(() => {
    return items.filter((it) => {
      if (
        !isItemDisplayed(it) ||
        !isItemAvailableAtShop(it, transferFromShopId) ||
        !isItemAvailableAtShop(it, transferToShopId)
      ) {
        return false;
      }
      if (!transferCategoryId) return true;
      if (it.category_id !== transferCategoryId) return false;
      if (transferSubcategoryId === 'GENERAL') {
        return !it.subcategory_id;
      }
      if (transferSubcategoryId) {
        return it.subcategory_id === transferSubcategoryId;
      }
      return true;
    });
  }, [items, transferCategoryId, transferSubcategoryId, transferFromShopId, transferToShopId]);

  useEffect(() => {
    if (transferFilteredItems.length > 0) {
      if (!transferFilteredItems.some((i) => i.id === transferItemId)) {
        setTransferItemId(transferFilteredItems[0].id);
      }
    } else {
      setTransferItemId('');
    }
  }, [transferFilteredItems, transferItemId]);

  const transferSourceAvailableStock = useMemo(() => {
    if (!transferFromShopId || !transferItemId) return 0;
    const alloc = shopStocks.find(
      (ss) => ss.shop_id === transferFromShopId && ss.item_id === transferItemId
    );
    return alloc ? Number(alloc.stock) : 0;
  }, [shopStocks, transferFromShopId, transferItemId]);

  const isSuperAdmin = currentLoggedInUser?.role === 'superadmin';
  const isAdmin = isSuperAdmin || currentLoggedInUser?.role === 'admin';
  const isShopAdmin = currentLoggedInUser?.role === 'shop-admin';
  const canSetShopStock = isAdmin || isShopAdmin;
  const currentActiveShop = useMemo(
    () => shops.find((s) => s.id === activeShopId) || null,
    [shops, activeShopId]
  );

  // ============================================================================
  // AUTHENTICATION & DATABASE USER MANAGEMENT HANDLERS
  // ============================================================================
  const handleAdminLogin = async (e) => {
    e.preventDefault();
    const enteredUser = loginUserInput.trim();
    if (!enteredUser || !loginPassInput) {
      setLoginError('Please enter both username and password.');
      return;
    }

    setIsLoggingIn(true);
    setLoginError('');
    try {
      let usersList = dbUsers;
      if (supabase.isConfigured()) {
        const freshUsers = await supabase.request(
          'app_users?select=id,username,password,role,shop_id&order=created_at.asc'
        );
        if (freshUsers) {
          usersList = freshUsers;
          setDbUsers(freshUsers);
        }
      }

      const matchedDbUser = usersList.find(
        (u) => u.username.toLowerCase() === enteredUser.toLowerCase() && u.password === loginPassInput
      );

      if (matchedDbUser) {
        if ((matchedDbUser.role === 'shop-admin' || matchedDbUser.role === 'staff') && !matchedDbUser.shop_id && shops.length > 0) {
          setLoginError('This account has no shop assigned yet. Contact Admin.');
          setIsLoggingIn(false);
          return;
        }
        setIsAdminAuthenticated(true);
        setCurrentLoggedInUser(matchedDbUser);
        try {
          localStorage.setItem(
            AUTH_SESSION_STORAGE_KEY,
            JSON.stringify({
              user: matchedDbUser,
              expiresAt: Date.now() + SESSION_DURATION_MS
            })
          );
        } catch {
          // Ignore storage quota errors
        }
        if (matchedDbUser.shop_id) {
          setActiveShopId(matchedDbUser.shop_id);
        }
        setActiveRole('sales');
        setAdminTab('analytics');
        setLoginUserInput('');
        setLoginPassInput('');
        setLoginError('');
        setCart([]);
        showToast(`Welcome, ${matchedDbUser.username} (${matchedDbUser.role})!`);
      } else {
        setLoginError('Invalid database username or password.');
      }
    } catch (err) {
      console.error(err);
      setLoginError(COMMON_ERROR_MESSAGE);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleAdminLogout = () => {
    try {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    setIsAdminAuthenticated(false);
    setCurrentLoggedInUser(null);
    setActiveRole('sales');
    setCart([]);
    setLatestGeneratedBill(null);
    showToast('Logged out successfully.');
  };

  const handleAddDbUser = async (e) => {
    e.preventDefault();
    if (isAddingUser) return;
    if (newUserRole === 'superadmin' && !isSuperAdmin) {
      showToast('Only a Super Admin can create a Super Admin account.', 'error');
      return;
    }
    const cleanUser = newUserUsername.trim();
    const cleanPass = newUserPassword.trim();
    if (!cleanUser || cleanPass.length < 4) {
      showToast('Enter a username and a password with at least 4 characters.', 'error');
      return;
    }
    if ((newUserRole === 'shop-admin' || newUserRole === 'staff') && !newUserShopId) {
      showToast('Please select a shop to assign this user to.', 'error');
      return;
    }

    const assignedShop = newUserRole === 'shop-admin' || newUserRole === 'staff' ? newUserShopId : null;

    setIsAddingUser(true);
    try {
      if (isLiveSupabase) {
        await supabase.request('app_users', {
          method: 'POST',
          body: JSON.stringify({
            username: cleanUser,
            password: cleanPass,
            role: newUserRole,
            shop_id: assignedShop
          })
        });
        await syncFromSupabase(true);
      } else {
        if (dbUsers.some((u) => u.username.toLowerCase() === cleanUser.toLowerCase())) {
          showToast('Username already exists.', 'error');
          return;
        }
        setDbUsers((prev) => [
          ...prev,
          {
            id: `user-${Date.now()}`,
            username: cleanUser,
            password: cleanPass,
            role: newUserRole,
            shop_id: assignedShop
          }
        ]);
      }
      setNewUserUsername('');
      setNewUserPassword('');
      setNewUserRole('shop-admin');
      showToast(`User "${cleanUser}" (${newUserRole}) saved successfully!`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsAddingUser(false);
    }
  };

  const handleUpdateDbUserPassword = async (userId, updatedPass) => {
    if (!updatedPass || updatedPass.trim().length < 4) {
      showToast('Password must be at least 4 characters.', 'error');
      return;
    }
    try {
      if (isLiveSupabase) {
        await supabase.request(`app_users?id=eq.${userId}`, {
          method: 'PATCH',
          body: JSON.stringify({ password: updatedPass.trim() })
        });
        await syncFromSupabase(true);
      } else {
        setDbUsers((prev) =>
          prev.map((u) => (u.id === userId ? { ...u, password: updatedPass.trim() } : u))
        );
      }
      showToast('User password updated successfully!');
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  const handleUpdateDbUserRole = async (userId, updatedRole, selectedShopId) => {
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can change user roles.', 'error');
      return;
    }
    if (String(userId) === String(currentLoggedInUser?.id)) {
      showToast('You cannot change your own role.', 'error');
      return;
    }

    const validRoles = ['staff', 'shop-admin', 'admin', 'superadmin'];
    if (!validRoles.includes(updatedRole)) {
      showToast('Select a valid user role.', 'error');
      return;
    }
    const roleNeedsShop = updatedRole === 'staff' || updatedRole === 'shop-admin';
    const assignedShopExists = shops.some(
      (shop) => String(shop.id) === String(selectedShopId)
    );
    if (roleNeedsShop && !assignedShopExists) {
      showToast('Select a shop for this user role.', 'error');
      return;
    }

    try {
      if (isLiveSupabase) {
        const updatedUsers = await supabase.request(
          `app_users?id=eq.${encodeURIComponent(userId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              role: updatedRole,
              shop_id: roleNeedsShop ? selectedShopId : null
            })
          }
        );
        if (!updatedUsers?.[0]) throw new Error('User role was not updated.');
        await syncFromSupabase(true);
      } else {
        setDbUsers((previousUsers) =>
          previousUsers.map((user) =>
            user.id === userId
              ? {
                  ...user,
                  role: updatedRole,
                  shop_id: roleNeedsShop ? selectedShopId : null
                }
              : user
          )
        );
      }
      showToast('User role updated. They must sign in again for it to take effect.');
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  const handleDeleteDbUser = async (user) => {
    try {
      if (isLiveSupabase) {
        await supabase.request(`app_users?id=eq.${user.id}`, {
          method: 'DELETE'
        });
        await syncFromSupabase(true);
      } else {
        setDbUsers((prev) => prev.filter((u) => u.id !== user.id));
      }
      showToast(`User "${user.username}" removed successfully.`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  const handleSaveBillDate = async (bill) => {
    if (!isSuperAdmin || processingBillAction || !billDateDraft) return;

    const originalDate = new Date(bill.created_at);
    const [year, month, day] = billDateDraft.split('-').map(Number);
    const updatedDate = new Date(originalDate);
    updatedDate.setFullYear(year, month - 1, day);
    if (
      Number.isNaN(originalDate.getTime()) ||
      Number.isNaN(updatedDate.getTime()) ||
      getLocalDateStr(updatedDate) !== billDateDraft
    ) {
      showToast('Choose a valid bill date.', 'error');
      return;
    }

    setProcessingBillAction({ id: bill.id, action: 'date' });
    try {
      let updatedAt = updatedDate.toISOString();
      if (isLiveSupabase) {
        const updatedBills = await supabase.request(
          `bills?id=eq.${encodeURIComponent(bill.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ created_at: updatedAt })
          }
        );
        if (!updatedBills?.[0]) throw new Error('Bill was not updated.');
        updatedAt = updatedBills[0].created_at;
      }

      setBills((previousBills) =>
        previousBills.map((currentBill) =>
          currentBill.id === bill.id ? { ...currentBill, created_at: updatedAt } : currentBill
        )
      );
      setEditingBillDateId(null);
      setBillDateDraft('');
      showToast(`Bill ${bill.bill_number} date updated.`);
    } catch (err) {
      console.error(err);
      showToast('Could not update the bill date. Please try again.', 'error');
    } finally {
      setProcessingBillAction(null);
    }
  };

  const handleDeleteBill = async (bill) => {
    if (!isSuperAdmin || processingBillAction) return;
    const confirmed = window.confirm(
      `Delete bill ${bill.bill_number} and its line items? Stock and linked order records will not change.`
    );
    if (!confirmed) return;

    setProcessingBillAction({ id: bill.id, action: 'delete' });
    try {
      if (isLiveSupabase) {
        const deletedBills = await supabase.request(
          `bills?id=eq.${encodeURIComponent(bill.id)}`,
          { method: 'DELETE' }
        );
        if (!deletedBills?.length) throw new Error('Bill was not deleted.');
      }

      setBills((previousBills) => previousBills.filter((currentBill) => currentBill.id !== bill.id));
      if (editingBillDateId === bill.id) {
        setEditingBillDateId(null);
        setBillDateDraft('');
      }
      showToast(`Bill ${bill.bill_number} deleted.`);
    } catch (err) {
      console.error(err);
      showToast('Could not delete the bill. Please try again.', 'error');
    } finally {
      setProcessingBillAction(null);
    }
  };

  // ============================================================================
  // SHOP CREATION & STOCK ALLOCATION HANDLERS (ADMIN)
  // ============================================================================
  const handleCreateShop = async (e) => {
    e.preventDefault();
    if (isCreatingShop) return;
    const cleanShop = newShopName.trim();
    const cleanProfile = newShopSalesProfile.trim();
    if (!cleanShop || !cleanProfile) {
      showToast('Please enter both Shop Name and its unique Sales Profile Name.', 'error');
      return;
    }

    if (
      shops.some(
        (s) =>
          s.name.toLowerCase() === cleanShop.toLowerCase() ||
          s.sales_profile_name.toLowerCase() === cleanProfile.toLowerCase()
      )
    ) {
      showToast('Shop Name and Sales Profile Name must be unique (1 profile per shop).', 'error');
      return;
    }

    setIsCreatingShop(true);
    try {
      if (isLiveSupabase) {
        await supabase.request('shops', {
          method: 'POST',
          body: JSON.stringify({
            name: cleanShop,
            sales_profile_name: cleanProfile,
            location: newShopLocation.trim()
          })
        });
        await syncFromSupabase(true);
      } else {
        const created = {
          id: `shop-${Date.now()}`,
          name: cleanShop,
          sales_profile_name: cleanProfile,
          location: newShopLocation.trim()
        };
        setShops((prev) => [...prev, created]);
        if (!activeShopId) setActiveShopId(created.id);
      }
      setNewShopName('');
      setNewShopSalesProfile('');
      setNewShopLocation('');
      showToast(`Shop "${cleanShop}" created successfully!`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsCreatingShop(false);
    }
  };

  const handleAssignStockToShop = async (e) => {
    e.preventDefault();
    if (isAssigningStock) return;
    if (!assignShopId || !assignItemId) {
      showToast('Select Shop, Flavour / Item, and Item Type.', 'error');
      return;
    }
    const qtyToAdd = parseInt(assignStockQty, 10);
    if (isNaN(qtyToAdd) || qtyToAdd <= 0) {
      showToast('Enter a valid stock quantity greater than 0.', 'error');
      return;
    }

    const masterItem = items.find((i) => i.id === assignItemId);
    if (!masterItem) return;
    if (!isItemDisplayed(masterItem) || !isItemAvailableAtShop(masterItem, assignShopId)) {
      showToast('This item is hidden or unavailable for the selected shop.', 'error');
      return;
    }

    const existingAllocation = shopStocks.find(
      (ss) => ss.shop_id === assignShopId && ss.item_id === assignItemId
    );
    const nextShopStock = (existingAllocation ? Number(existingAllocation.stock) : 0) + qtyToAdd;

    setIsAssigningStock(true);
    try {
      if (isLiveSupabase) {
        if (existingAllocation) {
          await supabase.request(`shop_stocks?id=eq.${existingAllocation.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              stock: nextShopStock,
              updated_at: new Date().toISOString()
            })
          });
        } else {
          await supabase.request('shop_stocks', {
            method: 'POST',
            body: JSON.stringify({
              shop_id: assignShopId,
              item_id: assignItemId,
              stock: nextShopStock
            })
          });
        }
        await syncFromSupabase(true);
      } else {
        if (existingAllocation) {
          setShopStocks((prev) =>
            prev.map((ss) =>
              ss.id === existingAllocation.id ? { ...ss, stock: nextShopStock } : ss
            )
          );
        } else {
          setShopStocks((prev) => [
            ...prev,
            {
              id: `ss-${Date.now()}`,
              shop_id: assignShopId,
              item_id: assignItemId,
              stock: nextShopStock
            }
          ]);
        }
      }
      setAssignStockQty('');
      const targetShop = shops.find((s) => s.id === assignShopId);
      showToast(`Assigned +${qtyToAdd} units of "${masterItem.name}" to ${targetShop?.name || 'Shop'} successfully!`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsAssigningStock(false);
    }
  };

  const handleTransferStockBetweenShops = async (e) => {
    e.preventDefault();
    if (isTransferringStock) return;
    if (!transferFromShopId || !transferToShopId || !transferItemId) {
      showToast('Select From Shop, To Shop, and Item Type.', 'error');
      return;
    }
    if (transferFromShopId === transferToShopId) {
      showToast('Source and destination shops must be different.', 'error');
      return;
    }
    const qtyToTransfer = parseInt(transferQty, 10);
    if (isNaN(qtyToTransfer) || qtyToTransfer <= 0) {
      showToast('Enter a valid transfer quantity greater than 0.', 'error');
      return;
    }

    const masterItem = items.find((i) => i.id === transferItemId);
    if (!masterItem) return;
    if (
      !isItemDisplayed(masterItem) ||
      !isItemAvailableAtShop(masterItem, transferFromShopId) ||
      !isItemAvailableAtShop(masterItem, transferToShopId)
    ) {
      showToast('This item is hidden or unavailable in one of the selected shops.', 'error');
      return;
    }

    const fromAlloc = shopStocks.find(
      (ss) => ss.shop_id === transferFromShopId && ss.item_id === transferItemId
    );
    const currentFromStock = fromAlloc ? Number(fromAlloc.stock) : 0;
    if (qtyToTransfer > currentFromStock) {
      showToast(
        `Only ${currentFromStock} units available in the source shop to transfer.`,
        'error'
      );
      return;
    }

    const toAlloc = shopStocks.find(
      (ss) => ss.shop_id === transferToShopId && ss.item_id === transferItemId
    );
    const nextFromStock = currentFromStock - qtyToTransfer;
    const nextToStock = (toAlloc ? Number(toAlloc.stock) : 0) + qtyToTransfer;
    const timestamp = new Date().toISOString();

    setIsTransferringStock(true);
    try {
      if (isLiveSupabase) {
        await supabase.request(`shop_stocks?id=eq.${fromAlloc.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            stock: nextFromStock,
            updated_at: timestamp
          })
        });

        if (toAlloc) {
          await supabase.request(`shop_stocks?id=eq.${toAlloc.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              stock: nextToStock,
              updated_at: timestamp
            })
          });
        } else {
          await supabase.request('shop_stocks', {
            method: 'POST',
            body: JSON.stringify({
              shop_id: transferToShopId,
              item_id: transferItemId,
              stock: nextToStock
            })
          });
        }
        await syncFromSupabase(true);
      } else {
        setShopStocks((prev) => {
          const updated = prev.map((ss) => {
            if (ss.shop_id === transferFromShopId && ss.item_id === transferItemId) {
              return { ...ss, stock: nextFromStock };
            }
            if (ss.shop_id === transferToShopId && ss.item_id === transferItemId) {
              return { ...ss, stock: nextToStock };
            }
            return ss;
          });
          if (!toAlloc) {
            updated.push({
              id: `ss-${Date.now()}`,
              shop_id: transferToShopId,
              item_id: transferItemId,
              stock: nextToStock
            });
          }
          return updated;
        });
      }

      setTransferQty('');
      const fromShop = shops.find((s) => s.id === transferFromShopId);
      const toShop = shops.find((s) => s.id === transferToShopId);
      showToast(
        `Transferred ${qtyToTransfer} units of "${masterItem.name}" from ${fromShop?.name || 'Shop'} to ${toShop?.name || 'Shop'} successfully!`
      );
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsTransferringStock(false);
    }
  };

  const handleUpdateShopStockDirect = async (shopId, itemId, exactStock) => {
    const parsed = Math.max(0, parseInt(exactStock, 10) || 0);
    const existing = shopStocks.find((ss) => ss.shop_id === shopId && ss.item_id === itemId);

    try {
      if (isLiveSupabase) {
        if (existing) {
          await supabase.request(`shop_stocks?id=eq.${existing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              stock: parsed,
              updated_at: new Date().toISOString()
            })
          });
        } else {
          await supabase.request('shop_stocks', {
            method: 'POST',
            body: JSON.stringify({
              shop_id: shopId,
              item_id: itemId,
              stock: parsed
            })
          });
        }
        await syncFromSupabase(true);
      } else {
        if (existing) {
          setShopStocks((prev) =>
            prev.map((ss) => (ss.id === existing.id ? { ...ss, stock: parsed } : ss))
          );
        } else {
          setShopStocks((prev) => [
            ...prev,
            { id: `ss-${Date.now()}`, shop_id: shopId, item_id: itemId, stock: parsed }
          ]);
        }
      }
      showToast('Shop stock updated successfully!');
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  const handleBatchUpdateShopStock = async (updates, draftTarget = 'stock', batchKey = 'default') => {
    if (!updates || updates.length === 0 || updatingBatchKey) return;
    if (!canSetShopStock) {
      showToast('You do not have permission to update shop stock.', 'error');
      return;
    }
    if (
      isShopAdmin &&
      updates.some(
        (update) => String(update.shopId) !== String(currentLoggedInUser?.shop_id)
      )
    ) {
      showToast('You can only update stock for your assigned shop.', 'error');
      return;
    }

    const timestamp = new Date().toISOString();
    setUpdatingBatchKey(batchKey);
    try {
      if (isLiveSupabase) {
        await Promise.all(
          updates.map(({ shopId, itemId, stock }) => {
            const parsed = Math.max(0, parseInt(stock, 10) || 0);
            const existing = shopStocks.find(
              (ss) => ss.shop_id === shopId && ss.item_id === itemId
            );
            if (existing) {
              return supabase.request(`shop_stocks?id=eq.${existing.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                  stock: parsed,
                  updated_at: timestamp
                })
              });
            }
            return supabase.request('shop_stocks', {
              method: 'POST',
              body: JSON.stringify({
                shop_id: shopId,
                item_id: itemId,
                stock: parsed
              })
            });
          })
        );
        await syncFromSupabase(true);
      } else {
        setShopStocks((prev) => {
          const next = [...prev];
          updates.forEach(({ shopId, itemId, stock }) => {
            const parsed = Math.max(0, parseInt(stock, 10) || 0);
            const idx = next.findIndex(
              (ss) => ss.shop_id === shopId && ss.item_id === itemId
            );
            if (idx >= 0) {
              next[idx] = { ...next[idx], stock: parsed };
            } else {
              next.push({
                id: `ss-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                shop_id: shopId,
                item_id: itemId,
                stock: parsed
              });
            }
          });
          return next;
        });
      }

      const clearDrafts = (prev) => {
        const next = { ...prev };
        updates.forEach(({ shopId, itemId }) => {
          delete next[`${shopId}::${itemId}`];
        });
        return next;
      };
      setStockDrafts(clearDrafts);

      showToast(
        `Stock updated successfully for ${updates.length} ${updates.length === 1 ? 'item' : 'items'}!`
      );
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setUpdatingBatchKey(null);
    }
  };

  // ============================================================================
  // SALES USER OPERATIONS (SHOP-SCOPED STOCK, CART EDIT, DELETE, CHECKOUT)
  // ============================================================================
  const shopCatalogItems = useMemo(() => {
    const displayedItems = items.filter(isItemDisplayed);
    if (!activeShopId) return displayedItems;
    const stockByItemId = new Map(
      shopStocks
        .filter((stock) => stock.shop_id === activeShopId)
        .map((stock) => [stock.item_id, stock])
    );
    return displayedItems
      .filter((it) => isItemAvailableAtShop(it, activeShopId))
      .map((it) => {
        const alloc = stockByItemId.get(it.id);
        return {
          ...it,
          stock: alloc ? Number(alloc.stock) : 0,
          shop_stock_id: alloc?.id || null
        };
      });
  }, [items, shopStocks, activeShopId]);

  const isAssortedBoxItem = useCallback(
    (item) => getAssortedBoxSize(item, subcategories) !== null,
    [subcategories]
  );

  const reservedStockByItemId = useMemo(() => {
    return getCartStockDeductions(cart);
  }, [cart]);

  const addToCart = (item) => {
    if (shops.length > 0 && !activeShopId) {
      showToast('Please select a Shop Sales Profile first.', 'error');
      return;
    }
    if (isAssortedBoxItem(item)) {
      setAssortedBoxItem(item);
      setAssortedSelections({});
      return;
    }
    if (item.stock <= 0) {
      showToast(`"${item.name}" is out of stock in this shop!`, 'error');
      return;
    }
    const availableStock = item.stock - (reservedStockByItemId.get(item.id) || 0);
    if (availableStock <= 0) {
      showToast(`All available stock of "${item.name}" is already in this bill.`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((c) => (c.cartKey || c.item.id) === item.id);
      if (existing) return prev.map((c) =>
        (c.cartKey || c.item.id) === item.id ? { ...c, quantity: c.quantity + 1 } : c
      );
      return [...prev, { item, quantity: 1, cartKey: item.id }];
    });
  };

  const addAssortedBoxToCart = () => {
    if (!assortedBoxItem) return;
    const boxSize = getAssortedBoxSize(assortedBoxItem, subcategories);
    const selectedItems = Object.values(assortedSelections);
    if (!boxSize || selectedItems.length !== boxSize) {
      showToast(`Select exactly ${boxSize || 'the required number of'} different flavours.`, 'error');
      return;
    }
    const selectedFlavours = selectedItems.map((item) => item.subcategory_id);
    if (new Set(selectedFlavours).size !== selectedItems.length) {
      showToast('Select only one item from each flavour.', 'error');
      return;
    }
    const unavailableItem = selectedItems.find((item) => {
      const currentItem = shopCatalogItems.find((entry) => entry.id === item.id);
      return (
        !currentItem ||
        Number(currentItem.stock) <= (reservedStockByItemId.get(item.id) || 0) ||
        !isItemDisplayed(currentItem) ||
        !isItemAvailableAtShop(currentItem, activeShopId)
      );
    });
    if (unavailableItem) {
      showToast(`"${unavailableItem.name}" no longer has enough stock for this box.`, 'error');
      return;
    }
    const cartKey = `${assortedBoxItem.id}:${selectedItems
      .map((item) => item.id)
      .sort()
      .join(',')}`;
    setCart((prev) => {
      const existing = prev.find((entry) => (entry.cartKey || entry.item.id) === cartKey);
      if (existing) {
        return prev.map((entry) =>
          (entry.cartKey || entry.item.id) === cartKey
            ? { ...entry, quantity: entry.quantity + 1 }
            : entry
        );
      }
      return [
        ...prev,
        {
          item: assortedBoxItem,
          quantity: 1,
          assortedItems: selectedItems,
          cartKey
        }
      ];
    });
    setAssortedBoxItem(null);
    setAssortedSelections({});
  };

  const getCartEntryMaxQuantity = (entry) => {
    const cartKey = entry.cartKey || entry.item.id;
    const otherDeductions = getCartStockDeductions(
      cart.filter((candidate) => (candidate.cartKey || candidate.item.id) !== cartKey)
    );
    return (entry.assortedItems || [entry.item]).reduce((maxQuantity, stockItem) => {
      const currentItem = shopCatalogItems.find((item) => item.id === stockItem.id);
      const available = Math.max(
        0,
        Number(currentItem?.stock || 0) - (otherDeductions.get(stockItem.id) || 0)
      );
      return Math.min(maxQuantity, available);
    }, Number.POSITIVE_INFINITY);
  };

  const updateCartQty = (cartKey, delta) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if ((c.cartKey || c.item.id) !== cartKey) return c;
          const nextQty = c.quantity + delta;
          if (nextQty > getCartEntryMaxQuantity(c)) {
            showToast('Not enough stock is available for that quantity.', 'error');
            return c;
          }
          return { ...c, quantity: nextQty };
        })
        .filter((c) => c.quantity > 0)
    );
  };

  const setExactCartQty = (cartKey, rawValue) => {
    const parsed = parseInt(rawValue, 10);
    if (isNaN(parsed) || parsed <= 0) {
      removeFromCart(cartKey);
      return;
    }
    setCart((prev) =>
      prev.map((c) => {
        if ((c.cartKey || c.item.id) !== cartKey) return c;
        const maxQuantity = getCartEntryMaxQuantity(c);
        if (parsed > maxQuantity) {
          showToast(`Only ${maxQuantity} unit(s) are available for this item.`, 'error');
          return { ...c, quantity: maxQuantity };
        }
        return { ...c, quantity: parsed };
      })
    );
  };

  const removeFromCart = (cartKey) => {
    setCart((prev) =>
      prev.filter((entry) => (entry.cartKey || entry.item.id) !== cartKey)
    );
  };

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.item.price * entry.quantity, 0),
    [cart]
  );

  const handleSplitCashChange = (val) => {
    setSplitCashAmount(val);
    if (val === '') {
      setSplitUpiAmount('');
      return;
    }
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= cartSubtotal) {
      setSplitUpiAmount(Math.max(0, cartSubtotal - parsed).toFixed(2));
    }
  };

  const handleSplitUpiChange = (val) => {
    setSplitUpiAmount(val);
    if (val === '') {
      setSplitCashAmount('');
      return;
    }
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= cartSubtotal) {
      setSplitCashAmount(Math.max(0, cartSubtotal - parsed).toFixed(2));
    }
  };

  // Generate Live Digital Bill (No Printing) & Deduct Active Shop's Stock
  const handleGenerateBill = async () => {
    if (cart.length === 0 || isGeneratingBill) return;

    const unavailableCartEntry = cart.find((entry) =>
      (entry.assortedItems || [entry.item]).some((cartItem) => {
        const currentItem =
          items.find((catalogItem) => catalogItem.id === cartItem.id) || cartItem;
        return (
          !isItemDisplayed(currentItem) ||
          !isItemAvailableAtShop(currentItem, activeShopId)
        );
      })
    );
    if (unavailableCartEntry) {
      showToast('A selected item is hidden or unavailable for the selected shop.', 'error');
      return;
    }

    const stockDeductions = getCartStockDeductions(cart);
    const insufficientStock = Array.from(stockDeductions.entries()).find(([itemId, quantity]) => {
      const currentItem = shopCatalogItems.find((item) => item.id === itemId);
      return !currentItem || Number(currentItem.stock) < quantity;
    });
    if (insufficientStock) {
      const currentItem = shopCatalogItems.find((item) => item.id === insufficientStock[0]);
      showToast(
        `Not enough stock for "${currentItem?.name || 'a selected item'}". Update the cart and try again.`,
        'error'
      );
      return;
    }

    const timestamp = new Date().toISOString();
    const billNumber = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const totalAmount = cartSubtotal;
    const targetShopId = activeShopId || null;

    const isOnlineSale = salesChannel !== 'shop_pos';
    let finalPaymentMethod = isOnlineSale ? 'Online' : paymentMethod;
    let cashAmount =
      !isOnlineSale && paymentMethod === 'Cash' ? Number(totalAmount.toFixed(2)) : 0;
    let upiAmount =
      !isOnlineSale && paymentMethod === 'UPI' ? Number(totalAmount.toFixed(2)) : 0;

    if (!isOnlineSale && paymentMethod === 'Split') {
      const cashAmt = parseFloat(splitCashAmount);
      const upiAmt = parseFloat(splitUpiAmount);
      if (
        isNaN(cashAmt) ||
        isNaN(upiAmt) ||
        cashAmt <= 0 ||
        upiAmt <= 0 ||
        Math.abs(cashAmt + upiAmt - totalAmount) > 0.01
      ) {
        showToast(
          `Split amounts (Cash + UPI) must both be greater than ₹0 and equal ₹${totalAmount.toFixed(2)}.`,
          'error'
        );
        return;
      }
      finalPaymentMethod = 'Split';
      cashAmount = Number(cashAmt.toFixed(2));
      upiAmount = Number(upiAmt.toFixed(2));
    }

    const lineItemsPayload = cart.map((entry) => {
      const cat = categories.find((c) => c.id === entry.item.category_id);
      const subcat = subcategories.find((sc) => sc.id === entry.item.subcategory_id);
      const boxSize = getAssortedBoxSize(entry.item, subcategories);
      const itemName = boxSize
        ? `Assorted Box of ${boxSize} (${entry.assortedItems
            .map((item) => {
              const flavour = subcategories.find(
                (subcategory) =>
                  String(subcategory.id) === String(item.subcategory_id)
              );
              return flavour ? flavour.name : item.name;
            })
            .join(', ')})`
        : entry.item.name;
      return {
        item_id: entry.item.id,
        item_name: itemName,
        category_name: cat ? cat.name : 'Uncategorized',
        subcategory_name: boxSize ? '' : subcat ? subcat.name : '',
        quantity: entry.quantity,
        unit_price: Number(entry.item.price),
        subtotal: Number(entry.item.price) * entry.quantity
      };
    });

    setIsGeneratingBill(true);
    try {
      if (isLiveSupabase) {
        const [insertedBill] = await supabase.request('bills', {
          method: 'POST',
          body: JSON.stringify({
            bill_number: billNumber,
            total_amount: totalAmount,
            payment_method: finalPaymentMethod,
            sales_channel: salesChannel,
            cash_amount: cashAmount,
            upi_amount: upiAmount,
            shop_id: targetShopId,
            created_at: timestamp
          })
        });

        await supabase.request('bill_items', {
          method: 'POST',
          body: JSON.stringify(
            lineItemsPayload.map((lineItem) => ({
              ...lineItem,
              bill_id: insertedBill.id,
              created_at: timestamp
            }))
          )
        });

        await Promise.all(
          Array.from(stockDeductions.entries()).map(([itemId, quantity]) => {
            const catalogItem = items.find((item) => item.id === itemId);
            if (!catalogItem) {
              throw new Error(`Catalog item ${itemId} was not found for stock deduction.`);
            }
            const allocation = targetShopId
              ? shopStocks.find(
                  (stock) => stock.shop_id === targetShopId && stock.item_id === itemId
                )
              : null;
            if (allocation) {
              return supabase.request(`shop_stocks?id=eq.${allocation.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                  stock: Math.max(0, Number(allocation.stock) - quantity),
                  updated_at: timestamp
                })
              });
            }
            return supabase.request(`items?id=eq.${itemId}`, {
              method: 'PATCH',
              body: JSON.stringify({
                stock: Math.max(0, Number(catalogItem.stock) - quantity),
                updated_at: timestamp
              })
            });
          })
        );

        await syncFromSupabase(true);
        setLatestGeneratedBill({
          ...insertedBill,
          payment_method: finalPaymentMethod,
          sales_channel: salesChannel,
          cash_amount: cashAmount,
          upi_amount: upiAmount,
          shop_id: targetShopId,
          items: lineItemsPayload
        });
      } else {
        const newBill = {
          id: `bill-${Date.now()}`,
          bill_number: billNumber,
          total_amount: totalAmount,
          payment_method: finalPaymentMethod,
          sales_channel: salesChannel,
          cash_amount: cashAmount,
          upi_amount: upiAmount,
          shop_id: targetShopId,
          created_at: timestamp,
          items: lineItemsPayload
        };

        setBills((prev) => [newBill, ...prev]);
        if (targetShopId) {
          setShopStocks((prev) =>
            prev.map((ss) => {
              const quantity = ss.shop_id === targetShopId ? stockDeductions.get(ss.item_id) : 0;
              return quantity
                ? { ...ss, stock: Math.max(0, Number(ss.stock) - quantity) }
                : ss;
            })
          );
        } else {
          setItems((prevItems) =>
            prevItems.map((it) => {
              const quantity = stockDeductions.get(it.id);
              return quantity
                ? { ...it, stock: Math.max(0, Number(it.stock) - quantity) }
                : it;
            })
          );
        }
        setLatestGeneratedBill(newBill);
      }

      setCart([]);
      setSplitCashAmount('');
      setSplitUpiAmount('');
      setSalesChannel('shop_pos');
      showToast(`Bill ${billNumber} successfully created!`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsGeneratingBill(false);
    }
  };

  // ============================================================================
  // SALES POS ORDER ACCEPTANCE, ADVANCE BILLING & ORDER-DATE DUE BILLING
  // ============================================================================
  // Flavors filtered by selected Category in the Order form
  const availableCakeFlavors = useMemo(() => {
    const seen = new Set();
    const list = [];
    subcategories.forEach((sc) => {
      if (orderCategoryId && String(sc.category_id) !== String(orderCategoryId)) {
        return;
      }
      const clean = (sc?.name || '').trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    });
    return list.sort((a, b) => a.localeCompare(b));
  }, [subcategories, orderCategoryId]);
  const selectedOrderCategory = categories.find(
    (category) => String(category.id) === String(orderCategoryId)
  );
  const isCakeOrderMode =
    isCakeCategoryName(selectedOrderCategory?.name) || categories.length === 0;
  const isThemeCakeOrder = orderCakeTypeInput === 'Theme';
  const orderTypeInput = orderCakeTypeInput;
  const orderLineCatalogItems = items.filter(
    (item) =>
      (!orderCategoryId || String(item.category_id) === String(orderCategoryId)) &&
      (!orderLineSubcategoryId ||
        String(item.subcategory_id) === String(orderLineSubcategoryId))
  );
  const orderLineFlavors = subcategories.filter(
    (subcategory) => String(subcategory.category_id) === String(orderCategoryId)
  );
  const selectedOrderLineItem = orderLineCatalogItems.find(
    (item) => String(item.id) === String(orderLineItemId)
  );
  const isCustomOrderItem = orderLineItemId === '__CUSTOM__';

  // Item Types (Quantity / Size) filtered by selected Category (and Flavor if chosen from catalog)
  const orderAvailableSizes = useMemo(() => {
    const catItems = orderCategoryId
      ? items.filter((it) => String(it.category_id) === String(orderCategoryId))
      : items;

    let scopedItems = catItems;
    if (orderCakeFlavorInput && orderCakeFlavorInput !== '__CUSTOM__') {
      const flavorMatched = catItems.filter((it) => {
        const sub = subcategories.find((sc) => String(sc.id) === String(it.subcategory_id));
        return (sub?.name || '').trim().toLowerCase() === orderCakeFlavorInput.trim().toLowerCase();
      });
      if (flavorMatched.length > 0) {
        scopedItems = flavorMatched;
      }
    }

    const seen = new Set();
    const list = [];
    scopedItems.forEach((it) => {
      const clean = (it?.name || '').trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        list.push(clean);
      }
    });
    return list;
  }, [items, subcategories, orderCategoryId, orderCakeFlavorInput]);

  // All known sizes for the Edit Order modal datalist
  const availableCakeSizes = useMemo(() => {
    const defaults = ['Small', 'Medium', 'Large', '0.5 Kg', '1 Kg', '1.5 Kg', '2 Kg', '3 Kg'];
    const seen = new Set(defaults.map((d) => d.toLowerCase()));
    const merged = [...defaults];
    items.forEach((it) => {
      const clean = (it?.name || '').trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        merged.push(clean);
      }
    });
    return merged;
  }, [items]);

  const getOrderSizeUnitPrice = (size, customWeight = '') => {
    const targetSize = size === '__CUSTOM__' ? 'Large' : size;
    const matchingItems = items.filter((item) => {
      if (orderCategoryId && String(item.category_id) !== String(orderCategoryId)) return false;
      if ((item.name || '').trim().toLowerCase() !== targetSize.trim().toLowerCase()) return false;
      if (orderCakeFlavorInput && orderCakeFlavorInput !== '__CUSTOM__') {
        const subcategory = subcategories.find(
          (entry) => String(entry.id) === String(item.subcategory_id)
        );
        return (subcategory?.name || '').trim().toLowerCase() ===
          orderCakeFlavorInput.trim().toLowerCase();
      }
      return true;
    });
    const unitPrice = Number(matchingItems[0]?.price) || 0;
    if (size === '__CUSTOM__') {
      return unitPrice * (Number.parseFloat(customWeight) || 0);
    }
    return unitPrice;
  };

  const getOtherCategoryCustomSizePrice = (weight) => {
    const largeItem = items.find(
      (item) =>
        String(item.category_id) === String(orderCategoryId) &&
        (!orderLineSubcategoryId ||
          String(item.subcategory_id) === String(orderLineSubcategoryId)) &&
        (item.name || '').trim().toLowerCase() === 'large'
    );
    return (Number(largeItem?.price) || 0) * (Number.parseFloat(weight) || 0);
  };

  const handleOrderSizeSelect = (selectedSize) => {
    setOrderCakeSizeInput(selectedSize);
    setOrderCustomSizeInput('');
    if (!selectedSize) return;
    if (selectedSize === '__CUSTOM__') {
      setOrderTotalInput('');
      return;
    }
    const unitPrice = getOrderSizeUnitPrice(selectedSize);
    if (unitPrice > 0) {
      setOrderTotalInput(
        String(unitPrice * (Number(orderLineQuantity) || 1))
      );
    }
  };

  const handleOrderSplitCashChange = (val) => {
    setOrderSplitCashAmount(val);
    const advTotal = parseFloat(orderAdvanceInput) || 0;
    if (val === '') {
      setOrderSplitUpiAmount('');
      return;
    }
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= advTotal) {
      setOrderSplitUpiAmount(Math.max(0, advTotal - parsed).toFixed(2));
    }
  };

  const handleOrderSplitUpiChange = (val) => {
    setOrderSplitUpiAmount(val);
    const advTotal = parseFloat(orderAdvanceInput) || 0;
    if (val === '') {
      setOrderSplitCashAmount('');
      return;
    }
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= advTotal) {
      setOrderSplitCashAmount(Math.max(0, advTotal - parsed).toFixed(2));
    }
  };

  const handleOrderDesignImageUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      setOrderDesignImageUrl(await compressImageToDataUrl(file));
    } catch (err) {
      console.error('Unable to process order design image.', err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      event.target.value = '';
    }
  };

  const handleAcceptOrder = async (e) => {
    e.preventDefault();
    if (isSubmittingOrder) return;

    const cleanCustomerName = orderCustomerNameInput.trim();
    const cleanPhone = orderContactPhoneInput.trim();
    const resolvedFlavor =
      orderCakeFlavorInput === '__CUSTOM__'
        ? orderCustomFlavorInput.trim()
        : orderCakeFlavorInput.trim();
    const resolvedSize =
      orderCakeSizeInput === '__CUSTOM__'
        ? `${orderCustomSizeInput.trim()} Kg (Custom)`
        : orderCakeSizeInput.trim();
    const cleanThemeSpecs = orderThemeSpecsInput.trim();
    const cleanWishes = orderWishesInput.trim();
    const [parsedOrderDate = '', parsedOrderTime = ''] = (orderDateTimeInput || '').split('T');

    let totalAmt = Number.parseFloat(orderTotalInput);
    const advanceAmt = orderAdvanceInput === '' ? 0 : parseFloat(orderAdvanceInput);
    const quantity = Number(orderLineQuantity);
    let submittedOrderItems = [];

    if (!cleanCustomerName) {
      showToast('Please enter Customer Name.', 'error');
      return;
    }
    if (!cleanPhone) {
      showToast('Please enter Contact Phone No.', 'error');
      return;
    }
    if (!parsedOrderDate) {
      showToast('Please select Order Date & Time.', 'error');
      return;
    }
    if (distinctCategories.length > 0 && !orderCategoryId) {
      showToast('Please choose a Category.', 'error');
      return;
    }
    if (isCakeOrderMode) {
      if (!resolvedFlavor) {
        showToast('Please choose or enter a Flavor.', 'error');
        return;
      }
      if (
        !resolvedSize ||
        (orderCakeSizeInput === '__CUSTOM__' &&
          (!(Number.parseFloat(orderCustomSizeInput) > 0) ||
            !(getOrderSizeUnitPrice('__CUSTOM__', orderCustomSizeInput) > 0)))
      ) {
        showToast(
          orderCakeSizeInput === '__CUSTOM__'
            ? 'Enter a custom weight in kg and make sure the Large cake price is set.'
            : 'Please choose or enter a Quantity / Size.',
          'error'
        );
        return;
      }
      if (isThemeCakeOrder && !cleanThemeSpecs) {
        showToast('Please enter Theme Design Specifications.', 'error');
        return;
      }
      if (isThemeCakeOrder && !orderDesignImageUrl) {
        showToast('Please attach a design reference image for Theme Cakes.', 'error');
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        showToast('Cake quantity must be at least 1.', 'error');
        return;
      }
      const categoryName = orderTypeInput === 'Theme' ? 'Theme Cakes' : 'Cakes';
      const mappedCategory = categories.find(
        (category) => category.name.trim().toLowerCase() === categoryName.toLowerCase()
      );
      const unitPrice = totalAmt / quantity;
      submittedOrderItems = [
        {
          categoryId: mappedCategory?.id || null,
          categoryName,
          subcategoryId:
            orderCakeFlavorInput === '__CUSTOM__'
              ? null
              : subcategories.find(
                  (entry) =>
                    String(entry.category_id) === String(mappedCategory?.id || orderCategoryId) &&
                    entry.name.trim().toLowerCase() === resolvedFlavor.toLowerCase()
                )?.id || null,
          flavor: resolvedFlavor,
          itemId: null,
          itemName: resolvedFlavor,
          size: resolvedSize,
          quantity,
          unitPrice: Number(unitPrice.toFixed(2)),
          subtotal: Number(totalAmt.toFixed(2)),
          weightKg:
            orderCakeSizeInput === '__CUSTOM__'
              ? Number.parseFloat(orderCustomSizeInput)
              : null,
          type: orderTypeInput,
          themeSpecs: cleanThemeSpecs || null,
          designImageUrl: orderDesignImageUrl || null,
          wishes: cleanWishes || null
        }
      ];
    } else {
      if (!selectedOrderCategory || (!isCustomOrderItem && !selectedOrderLineItem)) {
        showToast('Choose a category and item before submitting the order.', 'error');
        return;
      }
      if (isCustomOrderItem && !(Number.parseFloat(orderCustomItemSize) > 0)) {
        showToast('Enter a custom size weight greater than 0 kg.', 'error');
        return;
      }
      if (isCustomOrderItem && !(Number(orderCustomItemPrice) > 0)) {
        showToast(
          'A Large (1 kg) price must be set for the selected category and flavor to calculate custom sizes.',
          'error'
        );
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        showToast('Item quantity must be at least 1.', 'error');
        return;
      }
      const subcategory = subcategories.find(
        (entry) =>
          String(entry.id) ===
          String(selectedOrderLineItem?.subcategory_id || orderLineSubcategoryId)
      );
      const unitPrice = isCustomOrderItem
        ? Number(orderCustomItemPrice)
        : Number(selectedOrderLineItem.price) || 0;
      const itemName = isCustomOrderItem
        ? `${Number.parseFloat(orderCustomItemSize)} Kg (Custom)`
        : selectedOrderLineItem.name;
      totalAmt = Number((unitPrice * quantity).toFixed(2));
      submittedOrderItems = [
        {
          categoryId: selectedOrderCategory.id,
          categoryName: selectedOrderCategory.name,
          subcategoryId: selectedOrderLineItem?.subcategory_id || orderLineSubcategoryId || null,
          flavor: subcategory?.name || '',
          itemId: selectedOrderLineItem?.id || null,
          itemName,
          size: itemName,
          quantity,
          unitPrice,
          subtotal: totalAmt,
          weightKg: isCustomOrderItem ? Number.parseFloat(orderCustomItemSize) : null,
          description: orderOtherDescriptionInput.trim() || null,
          type: null
        }
      ];
    }
    if (isNaN(totalAmt) || totalAmt <= 0) {
      showToast('Please enter a valid total order amount greater than ₹0.', 'error');
      return;
    }
    if (isNaN(advanceAmt) || advanceAmt < 0 || advanceAmt > totalAmt) {
      showToast('Advance paid must be between ₹0 and the total order amount.', 'error');
      return;
    }

    let finalPayMethod = orderAdvancePaymentMethod;
    let cashAmount = 0;
    let upiAmount = 0;

    if (advanceAmt > 0) {
      cashAmount = orderAdvancePaymentMethod === 'Cash' ? Number(advanceAmt.toFixed(2)) : 0;
      upiAmount = orderAdvancePaymentMethod === 'UPI' ? Number(advanceAmt.toFixed(2)) : 0;

      if (orderAdvancePaymentMethod === 'Split') {
        const cashVal = parseFloat(orderSplitCashAmount);
        const upiVal = parseFloat(orderSplitUpiAmount);
        if (
          isNaN(cashVal) ||
          isNaN(upiVal) ||
          cashVal <= 0 ||
          upiVal <= 0 ||
          Math.abs(cashVal + upiVal - advanceAmt) > 0.01
        ) {
          showToast(
            `Split amounts (Cash + UPI) must both be greater than ₹0 and equal ₹${advanceAmt.toFixed(2)}.`,
            'error'
          );
          return;
        }
        finalPayMethod = 'Split';
        cashAmount = Number(cashVal.toFixed(2));
        upiAmount = Number(upiVal.toFixed(2));
      }
    }

    const balanceDue = Number(Math.max(0, totalAmt - advanceAmt).toFixed(2));
    const status = balanceDue <= 0 ? 'Settled' : 'Pending';
    const timestamp = new Date().toISOString();
    const targetShopId = activeShopId || null;
    const firstItem = submittedOrderItems[0];
    const selectedCategoryName = firstItem.categoryName;
    const cakeItems = submittedOrderItems.filter((line) =>
      isCakeCategoryName(line.categoryName)
    );
    const cleanRef = `${cleanCustomerName} - ${firstItem.itemName}${
      firstItem.size ? ` (${firstItem.size})` : ''
    } × ${firstItem.quantity}`;

    setIsSubmittingOrder(true);
    try {
      let advanceBillId = null;
      let createdAdvanceBill = null;

      if (advanceAmt > 0) {
        const billNumber = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const lineItem = {
          item_name: `Order Advance - ${cleanRef}`,
          category_name: 'Orders',
          subcategory_name: `Order Date: ${parsedOrderDate}${parsedOrderTime ? ` ${formatTime12Hour(parsedOrderTime)}` : ''}`,
          quantity: 1,
          unit_price: Number(advanceAmt.toFixed(2)),
          subtotal: Number(advanceAmt.toFixed(2))
        };

        if (isLiveSupabase) {
          const [insertedBill] = await supabase.request('bills', {
            method: 'POST',
            body: JSON.stringify({
              bill_number: billNumber,
              total_amount: Number(advanceAmt.toFixed(2)),
              payment_method: finalPayMethod,
              cash_amount: cashAmount,
              upi_amount: upiAmount,
              shop_id: targetShopId,
              created_at: timestamp
            })
          });

          await supabase.request('bill_items', {
            method: 'POST',
            body: JSON.stringify([
              {
                ...lineItem,
                bill_id: insertedBill.id,
                created_at: timestamp
              }
            ])
          });

          advanceBillId = insertedBill.id;
          createdAdvanceBill = {
            ...insertedBill,
            payment_method: finalPayMethod,
            cash_amount: cashAmount,
            upi_amount: upiAmount,
            shop_id: targetShopId,
            items: [lineItem]
          };
        } else {
          const localBill = {
            id: `bill-${Date.now()}`,
            bill_number: billNumber,
            total_amount: Number(advanceAmt.toFixed(2)),
            payment_method: finalPayMethod,
            cash_amount: cashAmount,
            upi_amount: upiAmount,
            shop_id: targetShopId,
            created_at: timestamp,
            items: [lineItem]
          };
          setBills((prev) => [localBill, ...prev]);
          advanceBillId = localBill.id;
          createdAdvanceBill = localBill;
        }
      }

      const orderPayload = {
        order_ref: cleanRef,
        order_type: cakeItems[0]?.type || 'Regular',
        customer_name: cleanCustomerName,
        contact_phone: cleanPhone,
        order_date: parsedOrderDate,
        order_time: parsedOrderTime || null,
        cake_flavor: cakeItems[0]?.flavor || null,
        cake_size: cakeItems[0]?.size || null,
        theme_specs: cakeItems[0]?.themeSpecs || null,
        design_image_url: cakeItems[0]?.designImageUrl || null,
        wishes_on_cake: cakeItems[0]?.wishes || null,
        total_amount: Number(totalAmt.toFixed(2)),
        advance_paid: Number(advanceAmt.toFixed(2)),
        balance_due: balanceDue,
        status,
        shop_id: targetShopId,
        advance_bill_id: advanceBillId,
        category_id: firstItem.categoryId || null,
        category_name: selectedCategoryName,
        quantity: submittedOrderItems.reduce(
          (sum, line) => sum + (Number(line.quantity) || 1),
          0
        ),
        order_items: submittedOrderItems,
        created_at: timestamp
      };

      if (isLiveSupabase && isOrdersTableAvailable) {
        await supabase.request('orders', {
          method: 'POST',
          body: JSON.stringify(orderPayload)
        });
        await syncFromSupabase(true);
      } else {
        const localOrder = {
          id: `order-${Date.now()}`,
          ...orderPayload
        };
        setOrders((prev) => {
          const updated = [localOrder, ...prev];
          saveFallbackOrders(updated);
          return updated;
        });
        if (isLiveSupabase && advanceAmt > 0) {
          await syncFromSupabase(true);
        }
      }

      if (createdAdvanceBill) {
        setLatestGeneratedBill(createdAdvanceBill);
      }

      setOrderCustomerNameInput('');
      setOrderContactPhoneInput('');
      setOrderCategoryId('');
      setOrderCakeTypeInput('Regular');
      setOrderCakeFlavorInput('');
      setOrderCustomFlavorInput('');
      setOrderCakeSizeInput('');
      setOrderCustomSizeInput('');
      setOrderThemeSpecsInput('');
      setOrderDesignImageUrl('');
      setOrderWishesInput('');
      setOrderTotalInput('');
      setOrderAdvanceInput('');
      setOrderAdvancePaymentMethod('Cash');
      setOrderSplitCashAmount('');
      setOrderSplitUpiAmount('');
      setOrderLineSubcategoryId('');
      setOrderLineItemId('');
      setOrderLineQuantity('1');
      setOrderCustomItemSize('');
      setOrderCustomItemPrice('');
      setOrderOtherDescriptionInput('');

      showToast(
        createdAdvanceBill
          ? `Order for "${cleanCustomerName}" submitted & Advance Bill ${createdAdvanceBill.bill_number} created!`
          : `Order for "${cleanCustomerName}" submitted! Balance ₹${balanceDue.toFixed(2)} due on ${parsedOrderDate}.`
      );
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleUpdateOrderDetails = async (e) => {
    e.preventDefault();
    if (!editingOrder || isSavingOrderEdit) return;

    const cleanCustomerName = (editingOrder.customer_name || '').trim();
    const cleanPhone = (editingOrder.contact_phone || '').trim();
    const cleanFlavor = (editingOrder.cake_flavor || '').trim();
    const cleanSize = (editingOrder.cake_size || '').trim();
    const totalAmt = parseFloat(editingOrder.total_amount);
    const advAmt = parseFloat(editingOrder.advance_paid) || 0;

    if (!cleanCustomerName || !editingOrder.order_date || !cleanFlavor || !cleanSize || isNaN(totalAmt) || totalAmt <= 0) {
      showToast('Please fill in all required order fields.', 'error');
      return;
    }
    if (editingOrder.order_type === 'Theme' && !(editingOrder.theme_specs || '').trim()) {
      showToast('Theme Design Specifications are required for Theme/Designer cakes.', 'error');
      return;
    }

    const nextBalanceDue =
      editingOrder.status === 'Settled'
        ? 0
        : Number(Math.max(0, totalAmt - advAmt).toFixed(2));
    const nextStatus = nextBalanceDue <= 0 ? 'Settled' : 'Pending';
    const nextRef = `${cleanCustomerName} - ${cleanFlavor} (${cleanSize})`;
    const nextOrderType = editingOrder.order_type || 'Regular';
    const nextCategoryName = nextOrderType === 'Theme' ? 'Theme Cakes' : 'Cakes';
    const nextCategoryId =
      categories.find(
        (category) => category.name.trim().toLowerCase() === nextCategoryName.toLowerCase()
      )?.id || null;
    let updatedOrderItems = getOrderItems(editingOrder);
    const firstCakeLineIndex = updatedOrderItems.findIndex((line) =>
      isCakeCategoryName(line.categoryName)
    );
    if (firstCakeLineIndex >= 0) {
      updatedOrderItems = updatedOrderItems.map((line, index) =>
        index === firstCakeLineIndex
          ? {
              ...line,
              categoryId: nextCategoryId,
              categoryName: nextCategoryName,
              flavor: cleanFlavor,
              itemName: cleanFlavor,
              size: cleanSize,
              type: nextOrderType,
              themeSpecs: (editingOrder.theme_specs || '').trim() || null,
              designImageUrl: editingOrder.design_image_url || null,
              wishes: (editingOrder.wishes_on_cake || '').trim() || null
            }
          : line
      );
    }
    const nextCategoryNames = [
      ...new Set(updatedOrderItems.map((line) => line.categoryName).filter(Boolean))
    ];

    const updateBody = {
      order_ref: nextRef,
      order_type: nextOrderType,
      customer_name: cleanCustomerName,
      contact_phone: cleanPhone,
      order_date: editingOrder.order_date,
      order_time: editingOrder.order_time || null,
      cake_flavor: cleanFlavor,
      cake_size: cleanSize,
      theme_specs: (editingOrder.theme_specs || '').trim() || null,
      design_image_url: editingOrder.design_image_url || null,
      wishes_on_cake: (editingOrder.wishes_on_cake || '').trim() || null,
      category_id: nextCategoryNames.length === 1 ? nextCategoryId : null,
      category_name:
        nextCategoryNames.length === 1 ? nextCategoryNames[0] : 'Multiple categories',
      order_items: updatedOrderItems,
      total_amount: Number(totalAmt.toFixed(2)),
      advance_paid: Number(advAmt.toFixed(2)),
      balance_due: nextBalanceDue,
      status: nextStatus
    };

    setIsSavingOrderEdit(true);
    try {
      if (isLiveSupabase && isOrdersTableAvailable) {
        await supabase.request(`orders?id=eq.${editingOrder.id}`, {
          method: 'PATCH',
          body: JSON.stringify(updateBody)
        });
        await syncFromSupabase(true);
      } else {
        setOrders((prev) => {
          const updated = prev.map((o) =>
            o.id === editingOrder.id ? { ...o, ...updateBody } : o
          );
          saveFallbackOrders(updated);
          return updated;
        });
      }
      setEditingOrder(null);
      showToast('Order details updated successfully!');
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsSavingOrderEdit(false);
    }
  };

  const handleDeleteOrder = async (order) => {
    if (!order?.id) return;
    try {
      if (isLiveSupabase && isOrdersTableAvailable) {
        await supabase.request(`orders?id=eq.${order.id}`, {
          method: 'DELETE'
        });
        await syncFromSupabase(true);
      } else {
        setOrders((prev) => {
          const updated = prev.filter((o) => o.id !== order.id);
          saveFallbackOrders(updated);
          return updated;
        });
      }
      showToast(`Order "${order.customer_name || order.order_ref}" deleted.`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  const openOtherOrderEditor = (order) => {
    const orderItems = getOrderItems(order);
    const visibleItem = order.visibleOrderItems?.[0];
    const editLineIndex = Math.max(
      0,
      orderItems.findIndex(
        (line) =>
          line.categoryName === visibleItem?.categoryName &&
          line.itemName === visibleItem?.itemName &&
          line.itemId === visibleItem?.itemId
      )
    );
    const line = orderItems[editLineIndex] || {};
    setEditingOtherOrder({
      ...order,
      editLineIndex,
      editCategoryName: line.categoryName || '',
      editItemName: line.itemName || line.flavor || '',
      editFlavor: line.flavor || '',
      editSize: line.size || '',
      editQuantity: String(line.quantity || 1),
      editDescription: line.description || '',
      total_amount: String(order.total_amount ?? line.subtotal ?? ''),
      advance_paid: String(order.advance_paid ?? 0)
    });
  };

  const handleUpdateOtherOrder = async (event) => {
    event.preventDefault();
    if (!editingOtherOrder || isSavingOtherOrderEdit) return;

    const cleanCustomerName = (editingOtherOrder.customer_name || '').trim();
    const cleanPhone = (editingOtherOrder.contact_phone || '').trim();
    const cleanCategoryName = (editingOtherOrder.editCategoryName || '').trim();
    const cleanItemName = (editingOtherOrder.editItemName || '').trim();
    const cleanFlavor = (editingOtherOrder.editFlavor || '').trim();
    const cleanSize = (editingOtherOrder.editSize || '').trim();
    const quantity = Number(editingOtherOrder.editQuantity);
    const totalAmount = Number(editingOtherOrder.total_amount);
    const advancePaid =
      editingOtherOrder.advance_paid === '' ? 0 : Number(editingOtherOrder.advance_paid);

    if (
      !cleanCustomerName ||
      !cleanPhone ||
      !editingOtherOrder.order_date ||
      !cleanCategoryName ||
      !cleanItemName ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      !Number.isFinite(totalAmount) ||
      totalAmount <= 0 ||
      !Number.isFinite(advancePaid) ||
      advancePaid < 0 ||
      advancePaid > totalAmount
    ) {
      showToast('Check the customer, item, quantity, and payment details.', 'error');
      return;
    }

    const currentItems = getOrderItems(editingOtherOrder);
    const editLineIndex = Number(editingOtherOrder.editLineIndex) || 0;
    const otherItemsTotal = currentItems.reduce(
      (sum, line, index) =>
        index === editLineIndex ? sum : sum + (Number(line.subtotal) || 0),
      0
    );
    const lineSubtotal = Number((totalAmount - otherItemsTotal).toFixed(2));
    if (lineSubtotal <= 0) {
      showToast('The order total must be greater than the other item totals.', 'error');
      return;
    }

    const selectedCategory = categories.find(
      (category) => category.name.trim().toLowerCase() === cleanCategoryName.toLowerCase()
    );
    const updatedOrderItems = currentItems.map((line, index) =>
      index === editLineIndex
        ? {
            ...line,
            categoryId: selectedCategory?.id || null,
            categoryName: cleanCategoryName,
            flavor: cleanFlavor,
            itemName: cleanItemName,
            size: cleanSize,
            quantity,
            unitPrice: Number((lineSubtotal / quantity).toFixed(2)),
            subtotal: lineSubtotal,
            description: (editingOtherOrder.editDescription || '').trim() || null
          }
        : line
    );
    const categoryNames = [
      ...new Set(updatedOrderItems.map((line) => line.categoryName).filter(Boolean))
    ];
    const nextBalanceDue = Number(Math.max(0, totalAmount - advancePaid).toFixed(2));
    const updateBody = {
      customer_name: cleanCustomerName,
      contact_phone: cleanPhone,
      order_date: editingOtherOrder.order_date,
      order_time: editingOtherOrder.order_time || null,
      category_id:
        categoryNames.length === 1
          ? categories.find(
              (category) => category.name.trim().toLowerCase() === categoryNames[0].toLowerCase()
            )?.id || null
          : null,
      category_name: categoryNames.length === 1 ? categoryNames[0] : 'Multiple categories',
      quantity: updatedOrderItems.reduce((sum, line) => sum + (Number(line.quantity) || 1), 0),
      order_items: updatedOrderItems,
      total_amount: Number(totalAmount.toFixed(2)),
      advance_paid: Number(advancePaid.toFixed(2)),
      balance_due: nextBalanceDue,
      status: nextBalanceDue <= 0 ? 'Settled' : 'Pending'
    };

    setIsSavingOtherOrderEdit(true);
    try {
      if (isLiveSupabase && isOrdersTableAvailable) {
        await supabase.request(`orders?id=eq.${editingOtherOrder.id}`, {
          method: 'PATCH',
          body: JSON.stringify(updateBody)
        });
        await syncFromSupabase(true);
      } else {
        setOrders((prev) => {
          const updated = prev.map((order) =>
            order.id === editingOtherOrder.id ? { ...order, ...updateBody } : order
          );
          saveFallbackOrders(updated);
          return updated;
        });
      }
      setEditingOtherOrder(null);
      showToast('Other item order updated successfully!');
    } catch (error) {
      console.error(error);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsSavingOtherOrderEdit(false);
    }
  };

  const handleSettleOrderDue = async (
    order,
    payMethod,
    splitCash,
    splitUpi,
    stockItemId = null
  ) => {
    const dueAmount = Number(order.balance_due) || 0;
    if (dueAmount <= 0) return false;

    const targetShopId = order.shop_id || activeShopId || null;
    const stockItem = stockItemId
      ? items.find((item) => String(item.id) === String(stockItemId))
      : null;
    const stockAllocation = stockItem && targetShopId
      ? shopStocks.find(
          (stock) =>
            String(stock.shop_id) === String(targetShopId) &&
            String(stock.item_id) === String(stockItem.id)
        )
      : null;
    if (stockItemId) {
      const availableStock = targetShopId
        ? Number(stockAllocation?.stock) || 0
        : Number(stockItem?.stock) || 0;
      if (!stockItem || availableStock < 1) {
        showToast(
          stockItem
            ? `Not enough stock for "${stockItem.name}" in this shop.`
            : 'The selected stock item could not be found.',
          'error'
        );
        return false;
      }
    }

    let finalPayMethod = payMethod || 'Cash';
    let cashAmount = finalPayMethod === 'Cash' ? Number(dueAmount.toFixed(2)) : 0;
    let upiAmount = finalPayMethod === 'UPI' ? Number(dueAmount.toFixed(2)) : 0;

    if (finalPayMethod === 'Split') {
      const cashVal = parseFloat(splitCash);
      const upiVal = parseFloat(splitUpi);
      if (
        isNaN(cashVal) ||
        isNaN(upiVal) ||
        cashVal <= 0 ||
        upiVal <= 0 ||
        Math.abs(cashVal + upiVal - dueAmount) > 0.01
      ) {
        showToast(
          `Split amounts (Cash + UPI) must both be greater than ₹0 and equal ₹${dueAmount.toFixed(2)}.`,
          'error'
        );
        return false;
      }
      cashAmount = Number(cashVal.toFixed(2));
      upiAmount = Number(upiVal.toFixed(2));
    }

    const timestamp = new Date().toISOString();
    const billNumber = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const lineItem = {
      item_name: `Order Balance - ${order.order_ref}`,
      category_name: 'Orders',
      subcategory_name: `Order Date: ${order.order_date}`,
      quantity: 1,
      unit_price: Number(dueAmount.toFixed(2)),
      subtotal: Number(dueAmount.toFixed(2))
    };

    try {
      let createdDueBill = null;

      if (isLiveSupabase) {
        const [insertedBill] = await supabase.request('bills', {
          method: 'POST',
          body: JSON.stringify({
            bill_number: billNumber,
            total_amount: Number(dueAmount.toFixed(2)),
            payment_method: finalPayMethod,
            cash_amount: cashAmount,
            upi_amount: upiAmount,
            shop_id: targetShopId,
            created_at: timestamp
          })
        });

        await supabase.request('bill_items', {
          method: 'POST',
          body: JSON.stringify([
            {
              ...lineItem,
              bill_id: insertedBill.id,
              created_at: timestamp
            }
          ])
        });

        if (stockItemId) {
          if (targetShopId && stockAllocation) {
            await supabase.request(`shop_stocks?id=eq.${stockAllocation.id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                stock: Math.max(0, Number(stockAllocation.stock) - 1),
                updated_at: timestamp
              })
            });
          } else if (stockItem) {
            await supabase.request(`items?id=eq.${stockItem.id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                stock: Math.max(0, Number(stockItem.stock) - 1),
                updated_at: timestamp
              })
            });
          }
        }

        if (isOrdersTableAvailable) {
          await supabase.request(`orders?id=eq.${order.id}`, {
            method: 'PATCH',
            body: JSON.stringify({
              balance_due: 0,
              status: 'Settled',
              balance_bill_id: insertedBill.id,
              settled_at: timestamp
            })
          });
        } else {
          setOrders((prev) => {
            const updated = prev.map((o) =>
              o.id === order.id
                ? {
                    ...o,
                    balance_due: 0,
                    status: 'Settled',
                    balance_bill_id: insertedBill.id,
                    settled_at: timestamp
                  }
                : o
            );
            saveFallbackOrders(updated);
            return updated;
          });
        }

        await syncFromSupabase(true);
        createdDueBill = {
          ...insertedBill,
          payment_method: finalPayMethod,
          cash_amount: cashAmount,
          upi_amount: upiAmount,
          shop_id: targetShopId,
          items: [lineItem]
        };
      } else {
        const localBill = {
          id: `bill-${Date.now()}`,
          bill_number: billNumber,
          total_amount: Number(dueAmount.toFixed(2)),
          payment_method: finalPayMethod,
          cash_amount: cashAmount,
          upi_amount: upiAmount,
          shop_id: targetShopId,
          created_at: timestamp,
          items: [lineItem]
        };
        setBills((prev) => [localBill, ...prev]);
        if (stockItemId && stockItem) {
          if (targetShopId && stockAllocation) {
            setShopStocks((prev) =>
              prev.map((allocation) =>
                allocation.id === stockAllocation.id
                  ? { ...allocation, stock: Math.max(0, Number(allocation.stock) - 1) }
                  : allocation
              )
            );
          } else if (!targetShopId) {
            setItems((prev) =>
              prev.map((item) =>
                String(item.id) === String(stockItem.id)
                  ? { ...item, stock: Math.max(0, Number(item.stock) - 1) }
                  : item
              )
            );
          }
        }
        setOrders((prev) => {
          const updated = prev.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  balance_due: 0,
                  status: 'Settled',
                  balance_bill_id: localBill.id,
                  settled_at: timestamp
                }
              : o
          );
          saveFallbackOrders(updated);
          return updated;
        });
        createdDueBill = localBill;
      }

      if (createdDueBill) {
        setLatestGeneratedBill(createdDueBill);
      }

      showToast(
        `Balance Bill ${billNumber} for "${order.order_ref}" successfully created!`
      );
      return true;
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
      return false;
    }
  };

  // Shop-scoped pending orders for today's sales-staff view and the date-filtered admin view
  const shopOrdersSummary = useMemo(() => {
    const todayStr = getLocalDateStr();
    const shopScoped = orders.filter((o) => {
      if (activeShopId && o.shop_id && String(o.shop_id) !== String(activeShopId)) {
        return false;
      }
      return true;
    });

    const scopedPending = shopScoped.filter(
      (o) => o.status !== 'Settled' && Number(o.balance_due) > 0
    );

    const dueToday = scopedPending
      .filter((o) => o.order_date === todayStr)
      .sort((a, b) => (a.order_time || '99:99').localeCompare(b.order_time || '99:99'));

    return {
      todayStr,
      shopScoped,
      dueToday,
      totalDueTodayAmount: dueToday.reduce(
        (sum, o) => sum + (Number(o.balance_due) || 0),
        0
      )
    };
  }, [orders, activeShopId]);

  const canSelectDueOrderDate = isAdmin || isShopAdmin;
  const dueOrdersForView = useMemo(() => {
    const matchingOrders = canSelectDueOrderDate
      ? shopOrdersSummary.shopScoped.filter((order) => order.order_date === dueOrdersDate)
      : shopOrdersSummary.dueToday;
    return [...matchingOrders].sort((a, b) =>
      (a.order_time || '99:99').localeCompare(b.order_time || '99:99')
    );
  }, [canSelectDueOrderDate, shopOrdersSummary, dueOrdersDate]);
  const dueOrdersForViewPending = dueOrdersForView.filter(
    (order) => order.status !== 'Settled' && Number(order.balance_due) > 0
  );
  const dueOrdersForViewOutstanding = dueOrdersForViewPending.reduce(
    (sum, order) => sum + (Number(order.balance_due) || 0),
    0
  );

  // Admin Orders Dashboard Data (Scheduled Cakes for Selected Delivery Date + Flavor/Size Breakdown)
  const adminOrdersDashboardData = useMemo(() => {
    const roleScopedOrders = orders.filter((o) => {
      if (isShopAdmin) {
        return !o.shop_id || String(o.shop_id) === String(currentLoggedInUser?.shop_id);
      }
      if (isAdmin && adminOrdersShopFilter !== 'ALL') {
        return String(o.shop_id) === String(adminOrdersShopFilter);
      }
      return true;
    });

    const cakeOrders = roleScopedOrders.filter((order) =>
      getOrderItems(order).some((line) => isCakeCategoryName(line.categoryName))
    );
    const targetDateOrders = cakeOrders
      .filter((o) => (o.order_date || '') === adminOrdersDate)
      .sort((a, b) => (a.order_time || '99:99').localeCompare(b.order_time || '99:99'));

    const breakdownMap = new Map();
    targetDateOrders.forEach((o) => {
      getOrderItems(o)
        .filter((line) => isCakeCategoryName(line.categoryName))
        .forEach((line) => {
          const flavor = (line.flavor || line.itemName || o.order_ref || 'Unspecified Flavor').trim();
          const size = (line.size || 'Standard').trim();
          const key = flavor.toLowerCase();
          if (!breakdownMap.has(key)) {
            breakdownMap.set(key, {
              flavor,
              totalCount: 0,
              sizes: {}
            });
          }
          const entry = breakdownMap.get(key);
          const quantity = Math.max(1, Number(line.quantity) || 1);
          entry.totalCount += quantity;
          entry.sizes[size] = (entry.sizes[size] || 0) + quantity;
        });
    });

    const flavorBreakdown = Array.from(breakdownMap.values()).sort((a, b) =>
      a.flavor.localeCompare(b.flavor)
    );

    return {
      allTimeCount: cakeOrders.length,
      targetDateOrders,
      flavorBreakdown,
      roleScopedOrders
    };
  }, [orders, adminOrdersDate, adminOrdersShopFilter, isAdmin, isShopAdmin, currentLoggedInUser]);

  const otherOrdersRoleScopedOrders = useMemo(
    () =>
      orders.filter((order) => {
        if (isShopAdmin) {
          return (
            !order.shop_id ||
            String(order.shop_id) === String(currentLoggedInUser?.shop_id)
          );
        }
        if (isAdmin && otherOrdersShopFilter !== 'ALL') {
          return String(order.shop_id) === String(otherOrdersShopFilter);
        }
        return true;
      }),
    [orders, isAdmin, isShopAdmin, currentLoggedInUser?.shop_id, otherOrdersShopFilter]
  );
  const otherOrdersDashboardData = useMemo(() => {
    let matchingOrders = otherOrdersRoleScopedOrders
      .map((order) => ({
        ...order,
        visibleOrderItems: getOrderItems(order).filter(
          (line) => !isCakeCategoryName(line.categoryName)
        )
      }))
      .filter((order) => order.visibleOrderItems.length > 0);

    const today = getLocalDateStr();
    let startDate = '';
    let endDate = '';
    if (otherOrdersDateMode === 'today') {
      startDate = today;
      endDate = today;
    } else if (otherOrdersDateMode === 'last-n-days') {
      const days = Number.parseInt(otherOrdersLastDays, 10);
      const firstDay = new Date(`${today}T00:00:00`);
      if (Number.isInteger(days) && days > 0) {
        firstDay.setDate(firstDay.getDate() - days + 1);
        startDate = getLocalDateStr(firstDay);
      } else {
        startDate = today;
      }
      endDate = today;
    } else if (otherOrdersDateMode === 'custom-range') {
      startDate = otherOrdersStartDate;
      endDate = otherOrdersEndDate;
    }

    if (startDate) {
      matchingOrders = matchingOrders.filter(
        (order) => (order.order_date || '') >= startDate
      );
    }
    if (endDate) {
      matchingOrders = matchingOrders.filter(
        (order) => (order.order_date || '') <= endDate
      );
    }
    if (otherOrdersCategoryFilter !== 'ALL') {
      matchingOrders = matchingOrders
        .map((order) => ({
          ...order,
          visibleOrderItems: order.visibleOrderItems.filter(
            (line) => line.categoryName === otherOrdersCategoryFilter
          )
        }))
        .filter((order) => order.visibleOrderItems.length > 0);
    }
    if (otherOrdersFlavorFilter !== 'ALL') {
      matchingOrders = matchingOrders
        .map((order) => ({
          ...order,
          visibleOrderItems: order.visibleOrderItems.filter(
            (line) => (line.flavor || line.itemName) === otherOrdersFlavorFilter
          )
        }))
        .filter((order) => order.visibleOrderItems.length > 0);
    }

    const sorters = {
      'date-asc': (a, b) =>
        `${a.order_date || ''} ${a.order_time || ''}`.localeCompare(
          `${b.order_date || ''} ${b.order_time || ''}`
        ),
      'date-desc': (a, b) =>
        `${b.order_date || ''} ${b.order_time || ''}`.localeCompare(
          `${a.order_date || ''} ${a.order_time || ''}`
        ),
      category: (a, b) =>
        (a.visibleOrderItems[0]?.categoryName || '').localeCompare(
          b.visibleOrderItems[0]?.categoryName || ''
        ),
      flavor: (a, b) =>
        (a.visibleOrderItems[0]?.flavor || a.visibleOrderItems[0]?.itemName || '').localeCompare(
          b.visibleOrderItems[0]?.flavor || b.visibleOrderItems[0]?.itemName || ''
        )
    };
    matchingOrders.sort(sorters[otherOrdersSort]);
    return matchingOrders;
  }, [
    otherOrdersRoleScopedOrders,
    otherOrdersDateMode,
    otherOrdersLastDays,
    otherOrdersStartDate,
    otherOrdersEndDate,
    otherOrdersCategoryFilter,
    otherOrdersFlavorFilter,
    otherOrdersSort
  ]);
  const otherOrderSizeBreakdown = useMemo(() => {
    const breakdown = new Map();
    otherOrdersDashboardData.forEach((order) => {
      order.visibleOrderItems.forEach((line) => {
        const category = (line.categoryName || 'Uncategorized').trim();
        const itemGroup = (line.flavor || line.itemName || 'Unspecified Item').trim();
        const size = (line.size || line.itemName || 'Standard').trim();
        const key = JSON.stringify([category.toLowerCase(), itemGroup.toLowerCase()]);
        if (!breakdown.has(key)) {
          breakdown.set(key, {
            category,
            itemGroup,
            totalCount: 0,
            sizes: new Map()
          });
        }
        const entry = breakdown.get(key);
        const quantity = Math.max(1, Number(line.quantity) || 1);
        entry.totalCount += quantity;
        entry.sizes.set(size, (entry.sizes.get(size) || 0) + quantity);
      });
    });

    return Array.from(breakdown.values())
      .map((entry) => ({
        ...entry,
        sizes: Array.from(entry.sizes, ([size, count]) => ({ size, count }))
      }))
      .sort(
        (a, b) =>
          a.category.localeCompare(b.category) || a.itemGroup.localeCompare(b.itemGroup)
      );
  }, [otherOrdersDashboardData]);
  const otherOrderCategoryOptions = useMemo(
    () =>
      [
        ...new Set(
          otherOrdersRoleScopedOrders
            .flatMap((order) => getOrderItems(order))
            .filter((line) => !isCakeCategoryName(line.categoryName))
            .map((line) => line.categoryName)
            .filter(Boolean)
        )
      ].sort((a, b) => a.localeCompare(b)),
    [otherOrdersRoleScopedOrders]
  );
  const otherOrderFlavorOptions = useMemo(
    () =>
      [
        ...new Set(
          otherOrdersRoleScopedOrders
            .flatMap((order) => getOrderItems(order))
            .filter(
              (line) =>
                !isCakeCategoryName(line.categoryName) &&
                (otherOrdersCategoryFilter === 'ALL' ||
                  line.categoryName === otherOrdersCategoryFilter)
            )
            .map((line) => line.flavor || line.itemName)
            .filter(Boolean)
        )
      ].sort((a, b) => a.localeCompare(b)),
    [otherOrdersRoleScopedOrders, otherOrdersCategoryFilter]
  );

  // ============================================================================
  // SHARED CATALOG OPERATIONS (CATEGORY -> FLAVOUR -> TYPE / PRODUCT)
  // ============================================================================
  const handleCreateItem = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit the menu.', 'error');
      return;
    }
    if (isCreatingItem) return;
    if (!newItemCategory) {
      showToast('Please create and select a category first.', 'error');
      return;
    }
    const price = parseFloat(newItemPrice);
    const matchingSubcategory = subcategories.find(
      (subcategory) =>
        String(subcategory.id) === String(newItemSubcategory) &&
        String(subcategory.category_id) === String(newItemCategory)
    );
    const isAssortedBox =
      matchingSubcategory?.name.trim().toLowerCase() === 'assorted box';
    const parsedBoxSize = Number.parseInt(newItemName.trim(), 10);
    if (
      !newItemName.trim() ||
      isNaN(price) ||
      price < 0 ||
      (isAssortedBox &&
        (!/^\d+$/.test(newItemName.trim()) ||
          !Number.isSafeInteger(parsedBoxSize) ||
          parsedBoxSize <= 0))
    ) {
      showToast('Please enter a valid product/type name and unit price.', 'error');
      return;
    }
    const cleanItemName = isAssortedBox ? String(parsedBoxSize) : newItemName.trim();

    const validSubcatId =
      newItemSubcategory &&
      subcategories.some(
        (sc) => sc.id === newItemSubcategory && sc.category_id === newItemCategory
      )
        ? newItemSubcategory
        : null;

    setIsCreatingItem(true);
    try {
      if (isLiveSupabase) {
        await supabase.request('items', {
          method: 'POST',
          body: JSON.stringify({
            name: cleanItemName,
            category_id: newItemCategory,
            subcategory_id: validSubcatId,
            price,
            stock: 0,
            is_displayed: true,
            available_shop_ids: null
          })
        });
        await syncFromSupabase(true);
      } else {
        const created = {
          id: `item-${Date.now()}`,
          name: cleanItemName,
          category_id: newItemCategory,
          subcategory_id: validSubcatId,
          price,
          stock: 0,
          is_displayed: true,
          available_shop_ids: null
        };
        setItems((prev) => [...prev, created]);
      }

      setNewItemName('');
      setNewItemSubcategory('');
      setNewItemPrice('');
      showToast('New item added to menu successfully!');
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsCreatingItem(false);
    }
  };

  // Auto-resolve price when Category, Flavour, or Item - Type / Product changes
  const getMatchingCombinationPrice = (categoryId, subcategoryId, typeName) => {
    const cleanType = (typeName || '').trim().toLowerCase();
    const cleanSub = subcategoryId || '';
    if (!categoryId || !cleanType) return null;

    const exactMatch = items.find(
      (it) =>
        it.category_id === categoryId &&
        (it.subcategory_id || '') === cleanSub &&
        it.name.trim().toLowerCase() === cleanType
    );
    if (exactMatch) return Number(exactMatch.price);

    const categoryTypeMatch = items.find(
      (it) =>
        it.category_id === categoryId &&
        it.name.trim().toLowerCase() === cleanType
    );
    return categoryTypeMatch ? Number(categoryTypeMatch.price) : null;
  };

  useEffect(() => {
    const matchedPrice = getMatchingCombinationPrice(
      newItemCategory,
      newItemSubcategory,
      newItemName
    );
    if (matchedPrice !== null) {
      setNewItemPrice(String(matchedPrice));
    }
  }, [newItemCategory, newItemSubcategory, newItemName, items]);

  // Track which items already exist in generated bills.
  const billedItemIds = useMemo(() => {
    const ids = new Set();
    bills.forEach((bill) => {
      (bill.items || []).forEach((line) => {
        if (line.item_id) ids.add(line.item_id);
      });
    });
    return ids;
  }, [bills]);

  const handleUpdateCatalogItem = async (
    itemId,
    newPrice,
    newCategoryId,
    newSubcategoryId,
    newTypeName,
    isDisplayed,
    availableShopIds,
    suppressSuccessToast = false
  ) => {
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit menu items.', 'error');
      return false;
    }
    const parsedPrice = Math.max(0, Number(newPrice) || 0);
    const targetItem = items.find((i) => i.id === itemId);
    const isItemBilled = billedItemIds.has(itemId);
    const finalCategoryId =
      isItemBilled && !isSuperAdmin && targetItem
        ? targetItem.category_id
        : newCategoryId || targetItem?.category_id;
    const cleanSubcatId =
      finalCategoryId === targetItem?.category_id ? newSubcategoryId || null : null;
    let cleanTypeName = (newTypeName ?? targetItem?.name ?? '').trim() || targetItem?.name;
    const finalIsDisplayed = isDisplayed ?? targetItem?.is_displayed ?? true;
    const finalAvailableShopIds =
      availableShopIds ?? targetItem?.available_shop_ids ?? null;
    const finalSubcategory = subcategories.find(
      (subcategory) => String(subcategory.id) === String(cleanSubcatId)
    );
    if (finalSubcategory?.name.trim().toLowerCase() === 'assorted box') {
      const boxSize = Number.parseInt(cleanTypeName, 10);
      if (
        !/^\d+$/.test(cleanTypeName) ||
        !Number.isSafeInteger(boxSize) ||
        boxSize <= 0
      ) {
        showToast('Assorted Box item types must be a positive whole number.', 'error');
        return false;
      }
      cleanTypeName = String(boxSize);
    }

    if (
      isItemBilled &&
      !isSuperAdmin &&
      newCategoryId &&
      targetItem &&
      newCategoryId !== targetItem.category_id
    ) {
      showToast('Category cannot be changed for billed items. Only price/name can be updated.', 'error');
      return false;
    }

    try {
      if (isLiveSupabase) {
        await supabase.request(`items?id=eq.${itemId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: cleanTypeName,
            price: parsedPrice,
            category_id: finalCategoryId,
            subcategory_id: cleanSubcatId,
            is_displayed: finalIsDisplayed,
            available_shop_ids: finalAvailableShopIds,
            updated_at: new Date().toISOString()
          })
        });
        await syncFromSupabase(true);
      } else {
        setItems((prev) =>
          prev.map((it) =>
            it.id === itemId
              ? {
                  ...it,
                  name: cleanTypeName,
                  price: parsedPrice,
                  category_id: finalCategoryId,
                  subcategory_id: cleanSubcatId,
                  is_displayed: finalIsDisplayed,
                  available_shop_ids: finalAvailableShopIds
                }
              : it
          )
        );
      }
      const noLongerSellable =
        !isItemDisplayed({
          is_displayed: finalIsDisplayed,
          available_shop_ids: finalAvailableShopIds
        }) ||
        !isItemAvailableAtShop(
          { available_shop_ids: finalAvailableShopIds },
          activeShopId
        );
      const itemWasInCart = cart.some((entry) => entry.item.id === itemId);
      if (noLongerSellable && itemWasInCart) {
        setCart((prev) => prev.filter((entry) => entry.item.id !== itemId));
        showToast(`"${cleanTypeName}" was removed from the current cart because it is hidden or unavailable.`);
      } else if (!suppressSuccessToast) {
        showToast('Price & category updated successfully!');
      }
      return true;
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
      return false;
    }
  };

  const handleSaveMenuCategory = async (categoryId, categoryName, categoryItems) => {
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit menu items.', 'error');
      return;
    }
    if (savingMenuCategoryIds.has(categoryId)) return;
    const pendingUpdates = categoryItems
      .map((item) => ({ item, draft: menuItemDrafts[item.id] }))
      .filter(({ draft }) => draft);
    if (pendingUpdates.length === 0) return;

    setSavingMenuCategoryIds((current) => new Set(current).add(categoryId));
    let savedCount = 0;
    try {
      for (const { item, draft } of pendingUpdates) {
        const allShopsSelected =
          draft.availableShopIds.length === shops.length &&
          shops.every((shop) => draft.availableShopIds.includes(shop.id));
        const savedShopIds =
          item.available_shop_ids == null && allShopsSelected
            ? null
            : draft.availableShopIds;
        const saved = await handleUpdateCatalogItem(
          item.id,
          draft.price,
          draft.categoryId,
          draft.categoryId === item.category_id ? item.subcategory_id : null,
          draft.typeName,
          draft.isDisplayed,
          savedShopIds,
          true
        );
        if (saved) savedCount += 1;
      }
      if (savedCount > 0) {
        showToast(`${savedCount} ${savedCount === 1 ? 'item' : 'items'} saved in ${categoryName}.`);
      }
    } finally {
      setSavingMenuCategoryIds((current) => {
        const next = new Set(current);
        next.delete(categoryId);
        return next;
      });
    }
  };

  // Delete a single Item (Type / Product). Super Admin may edit or delete billed items.
  const handleDeleteCatalogItem = async (item) => {
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit the menu.', 'error');
      return;
    }
    if (!item?.id) return;
    if (billedItemIds.has(item.id) && !isSuperAdmin) {
      showToast(`Cannot delete "${item.name}" because it already exists in generated bills.`, 'error');
      return;
    }

    try {
      if (isLiveSupabase) {
        await supabase.request(`shop_stocks?item_id=eq.${item.id}`, {
          method: 'DELETE'
        });
        await supabase.request(`items?id=eq.${item.id}`, {
          method: 'DELETE'
        });
        await syncFromSupabase(true);
      } else {
        setShopStocks((prev) => prev.filter((ss) => ss.item_id !== item.id));
        setItems((prev) => prev.filter((it) => it.id !== item.id));
      }
      setCart((prev) => prev.filter((c) => c.item.id !== item.id));
      showToast(`Item "${item.name}" deleted successfully.`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  // Delete a Sub-Category (Flavour / Item) and its unbilled items if none are billed
  const handleDeleteSubcategoryGroup = async (category, subcategory) => {
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit the menu.', 'error');
      return;
    }
    if (!subcategory?.id) return;
    const subItems = items.filter((it) => String(it.subcategory_id) === String(subcategory.id));
    const hasBilledSubItem =
      subItems.some((it) => billedItemIds.has(it.id)) ||
      bills.some((bill) =>
        (bill.items || []).some(
          (line) =>
            (line.subcategory_name || '').trim().toLowerCase() ===
              subcategory.name.trim().toLowerCase() &&
            (!category ||
              (line.category_name || '').trim().toLowerCase() === category.name.trim().toLowerCase())
        )
      );

    if (hasBilledSubItem && !isSuperAdmin) {
      showToast(
        `Cannot delete "${subcategory.name}" because items under it already appear in generated bills.`,
        'error'
      );
      return;
    }

    try {
      const subItemIds = subItems.map((it) => it.id);
      if (isLiveSupabase) {
        if (subItemIds.length > 0) {
          const inFilter = `(${subItemIds.map((id) => `"${id}"`).join(',')})`;
          await supabase.request(`shop_stocks?item_id=in.${encodeURIComponent(inFilter)}`, {
            method: 'DELETE'
          });
          await supabase.request(`items?id=in.${encodeURIComponent(inFilter)}`, {
            method: 'DELETE'
          });
        }
        await supabase.request(`subcategories?id=eq.${subcategory.id}`, {
          method: 'DELETE'
        });
        await syncFromSupabase(true);
      } else {
        setShopStocks((prev) => prev.filter((ss) => !subItemIds.includes(ss.item_id)));
        setItems((prev) => prev.filter((it) => !subItemIds.includes(it.id)));
        setSubcategories((prev) => prev.filter((sc) => sc.id !== subcategory.id));
      }
      setCart((prev) => prev.filter((c) => !subItemIds.includes(c.item.id)));
      if (selectedSubcategoryFilter === subcategory.id) {
        setSelectedSubcategoryFilter('ALL');
      }
      showToast(`Sub-category "${subcategory.name}" deleted successfully.`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  // Delete a Category and its subcategories/unbilled items if no billed items belong to it
  const handleDeleteCategoryGroup = async (category) => {
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit the menu.', 'error');
      return;
    }
    if (!category?.id) return;
    const catItems = items.filter((it) => String(it.category_id) === String(category.id));
    const hasBilledCatItem =
      catItems.some((it) => billedItemIds.has(it.id)) ||
      bills.some((bill) =>
        (bill.items || []).some(
          (line) =>
            (line.category_name || '').trim().toLowerCase() === category.name.trim().toLowerCase()
        )
      );

    if (hasBilledCatItem && !isSuperAdmin) {
      showToast(
        `Cannot delete category "${category.name}" because it has items in generated bills.`,
        'error'
      );
      return;
    }

    try {
      const catItemIds = catItems.map((it) => it.id);
      if (isLiveSupabase) {
        if (catItemIds.length > 0) {
          const inFilter = `(${catItemIds.map((id) => `"${id}"`).join(',')})`;
          await supabase.request(`shop_stocks?item_id=in.${encodeURIComponent(inFilter)}`, {
            method: 'DELETE'
          });
        }
        await supabase.request(`items?category_id=eq.${category.id}`, {
          method: 'DELETE'
        });
        await supabase.request(`subcategories?category_id=eq.${category.id}`, {
          method: 'DELETE'
        });
        await supabase.request(`categories?id=eq.${category.id}`, {
          method: 'DELETE'
        });
        await syncFromSupabase(true);
      } else {
        setShopStocks((prev) => prev.filter((ss) => !catItemIds.includes(ss.item_id)));
        setItems((prev) => prev.filter((it) => String(it.category_id) !== String(category.id)));
        setSubcategories((prev) =>
          prev.filter((sc) => String(sc.category_id) !== String(category.id))
        );
        setCategories((prev) => prev.filter((c) => String(c.id) !== String(category.id)));
      }
      setCart((prev) => prev.filter((c) => String(c.item.category_id) !== String(category.id)));
      if (selectedCategoryFilter === category.id) {
        setSelectedCategoryFilter('ALL');
        setSelectedSubcategoryFilter('ALL');
      }
      showToast(`Category "${category.name}" deleted successfully.`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  const handleAddCategory = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit the menu.', 'error');
      return;
    }
    if (isCreatingCategory) return;
    if (!newCategoryName.trim()) {
      showToast('Enter a valid category name.', 'error');
      return;
    }

    setIsCreatingCategory(true);
    try {
      if (isLiveSupabase) {
        await supabase.request('categories', {
          method: 'POST',
          body: JSON.stringify({
            name: newCategoryName.trim(),
            expense_percentage: 0
          })
        });
        await syncFromSupabase(true);
      } else {
        const created = {
          id: `cat-${Date.now()}`,
          name: newCategoryName.trim(),
          expense_percentage: 0
        };
        setCategories((prev) => [...prev, created]);
        if (!newItemCategory) setNewItemCategory(created.id);
      }
      setNewCategoryName('');
      showToast('Category created successfully!');
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleSaveShopCategoryExpense = async (e) => {
    e.preventDefault();
    if (isSavingExpenseConfig) return;
    if (!expenseConfigShopId || !expenseConfigCategoryId) {
      showToast('Select both a Shop and a Category.', 'error');
      return;
    }
    const expPct = parseFloat(expenseConfigRate);
    if (isNaN(expPct) || expPct < 0 || expPct > 100) {
      showToast('Enter a valid expense percentage between 0 and 100.', 'error');
      return;
    }
    setIsSavingExpenseConfig(true);
    try {
      await handleUpdateCategoryExpense(expenseConfigCategoryId, expPct, expenseConfigShopId);
    } finally {
      setIsSavingExpenseConfig(false);
    }
  };

  const handleAddSubcategory = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin) {
      showToast('Only a Super Admin can edit the menu.', 'error');
      return;
    }
    if (isAddingSubcategory) return;
    const cleanSub = newSubcategoryName.trim();
    if (!newSubcategoryParentId || !cleanSub) {
      showToast('Select a parent category and enter a sub-category name.', 'error');
      return;
    }

    if (
      subcategories.some(
        (sc) =>
          sc.category_id === newSubcategoryParentId &&
          sc.name.toLowerCase() === cleanSub.toLowerCase()
      )
    ) {
      showToast(`Sub-category "${cleanSub}" already exists under this category.`, 'error');
      return;
    }

    setIsAddingSubcategory(true);
    try {
      if (isLiveSupabase) {
        await supabase.request('subcategories', {
          method: 'POST',
          body: JSON.stringify({
            category_id: newSubcategoryParentId,
            name: cleanSub
          })
        });
        await syncFromSupabase(true);
      } else {
        setSubcategories((prev) => [
          ...prev,
          {
            id: `subcat-${Date.now()}`,
            category_id: newSubcategoryParentId,
            name: cleanSub
          }
        ]);
      }
      setNewSubcategoryName('');
      showToast(`Flavour / Item "${cleanSub}" added successfully!`);
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    } finally {
      setIsAddingSubcategory(false);
    }
  };

  const handleUpdateCategoryExpense = async (categoryId, newPercentage, targetShopId = 'DEFAULT') => {
    const clamped = Math.min(100, Math.max(0, Number(newPercentage) || 0));
    try {
      if (targetShopId && targetShopId !== 'ALL' && targetShopId !== 'DEFAULT') {
        const existingOverride = shopCategoryExpenses.find(
          (sce) => sce.shop_id === targetShopId && sce.category_id === categoryId
        );
        if (isLiveSupabase) {
          if (existingOverride) {
            await supabase.request(`shop_category_expenses?id=eq.${existingOverride.id}`, {
              method: 'PATCH',
              body: JSON.stringify({
                expense_percentage: clamped,
                updated_at: new Date().toISOString()
              })
            });
          } else {
            await supabase.request('shop_category_expenses', {
              method: 'POST',
              body: JSON.stringify({
                shop_id: targetShopId,
                category_id: categoryId,
                expense_percentage: clamped
              })
            });
          }
          await syncFromSupabase(true);
        } else {
          if (existingOverride) {
            setShopCategoryExpenses((prev) =>
              prev.map((sce) =>
                sce.id === existingOverride.id ? { ...sce, expense_percentage: clamped } : sce
              )
            );
          } else {
            setShopCategoryExpenses((prev) => [
              ...prev,
              {
                id: `sce-${Date.now()}`,
                shop_id: targetShopId,
                category_id: categoryId,
                expense_percentage: clamped
              }
            ]);
          }
        }
        const shopName = shops.find((s) => s.id === targetShopId)?.name || 'Shop';
        showToast(`Expense % updated for ${shopName}!`);
      } else {
        if (isLiveSupabase) {
          await supabase.request(`categories?id=eq.${categoryId}`, {
            method: 'PATCH',
            body: JSON.stringify({ expense_percentage: clamped })
          });
          await syncFromSupabase(true);
        } else {
          setCategories((prev) =>
            prev.map((c) =>
              c.id === categoryId ? { ...c, expense_percentage: clamped } : c
            )
          );
        }
        showToast('Default category expense percentage updated!');
      }
    } catch (err) {
      console.error(err);
      showToast(COMMON_ERROR_MESSAGE, 'error');
    }
  };

  // ============================================================================
  // DAILY, LAST-7-DAYS & DATE-RANGE SALES ANALYTICS
  // ============================================================================
  const getBillPaymentAmounts = (bill) => {
    const total = Number(bill.total_amount) || 0;
    const cash = Number(bill.cash_amount) || 0;
    const upi = Number(bill.upi_amount) || 0;
    if (isPlatformSale(bill)) return { cash: 0, upi: 0 };
    if (cash > 0 || upi > 0) return { cash, upi };
    if ((bill.payment_method || 'Cash') === 'UPI') return { cash: 0, upi: total };
    return { cash: total, upi: 0 };
  };

  const effectiveAnalyticsShopId = isShopAdmin
    ? currentLoggedInUser?.shop_id
    : adminSelectedShopFilter;

  const isAllShopsAnalyticsSelected = isAdmin && effectiveAnalyticsShopId === 'ALL';

  const analyticsRange = useMemo(() => {
    if (salesReportPeriod === 'daily') {
      return { startDate: analyticsDate, endDate: analyticsDate };
    }
    if (salesReportPeriod === 'weekly') {
      if (!analyticsDate) return { startDate: '', endDate: '' };
      const startDate = new Date(`${analyticsDate}T00:00:00`);
      startDate.setDate(startDate.getDate() - 6);
      return { startDate: getLocalDateStr(startDate), endDate: analyticsDate };
    }
    return { startDate: analyticsStartDate, endDate: analyticsEndDate };
  }, [salesReportPeriod, analyticsDate, analyticsStartDate, analyticsEndDate]);

  const analyticsTrendRange = useMemo(() => {
    if (analyticsTrendPeriod === 'custom') {
      return { startDate: analyticsTrendStartDate, endDate: analyticsTrendEndDate };
    }
    if (analyticsTrendPeriod === 'today') {
      return { startDate: analyticsDate, endDate: analyticsDate };
    }
    const endDate = getLocalDateStr();
    const startDate = new Date(`${endDate}T00:00:00`);
    startDate.setDate(startDate.getDate() - Number(analyticsTrendPeriod) + 1);
    return { startDate: getLocalDateStr(startDate), endDate };
  }, [
    analyticsTrendPeriod,
    analyticsTrendStartDate,
    analyticsTrendEndDate,
    analyticsDate
  ]);

  const isSingleDayTrendRange =
    Boolean(analyticsTrendRange.startDate) &&
    analyticsTrendRange.startDate === analyticsTrendRange.endDate;
  const requestedAnalyticsTrendGranularity =
    analyticsTrendGranularity === 'hourly' && !isSingleDayTrendRange
      ? 'daily'
      : analyticsTrendGranularity;
  const activeAnalyticsTrendGranularity =
    requestedAnalyticsTrendGranularity === 'auto'
      ? isSingleDayTrendRange
        ? 'hourly'
        : 'daily'
      : requestedAnalyticsTrendGranularity;

  const analyticsTrendBuckets = useMemo(() => {
    const { startDate, endDate } = analyticsTrendRange;
    if (!startDate || !endDate || startDate > endDate) return [];
    if (activeAnalyticsTrendGranularity === 'hourly') {
      return Array.from({ length: 24 }, (_, hour) => {
        const hourLabel = String(hour).padStart(2, '0');
        return `${startDate} ${hourLabel}:00`;
      });
    }

    if (activeAnalyticsTrendGranularity === 'yearly') {
      const startYear = Number(startDate.slice(0, 4));
      const endYear = Number(endDate.slice(0, 4));
      return Array.from({ length: endYear - startYear + 1 }, (_, index) =>
        String(startYear + index)
      );
    }

    if (activeAnalyticsTrendGranularity === 'monthly') {
      const buckets = [];
      const currentDate = new Date(`${startDate.slice(0, 7)}-01T00:00:00`);
      const lastMonth = endDate.slice(0, 7);
      while (getLocalDateStr(currentDate).slice(0, 7) <= lastMonth) {
        buckets.push(getLocalDateStr(currentDate).slice(0, 7));
        currentDate.setMonth(currentDate.getMonth() + 1);
      }
      return buckets;
    }

    const buckets = [];
    const currentDate = new Date(`${startDate}T00:00:00`);
    const lastDate = new Date(`${endDate}T00:00:00`);
    while (currentDate <= lastDate) {
      buckets.push(getLocalDateStr(currentDate));
      currentDate.setDate(currentDate.getDate() + 1);
    }
    return buckets;
  }, [analyticsTrendRange, activeAnalyticsTrendGranularity]);

  useEffect(() => {
    if (!isAdminAuthenticated) return undefined;

    const { startDate, endDate } = analyticsRange;
    if (!startDate || !endDate) {
      setAnalyticsData(createEmptyAnalyticsData());
      setAnalyticsError('Select both a start date and an end date.');
      setAnalyticsLoading(false);
      return undefined;
    }
    if (startDate > endDate) {
      setAnalyticsData(createEmptyAnalyticsData());
      setAnalyticsError('Start date must be on or before the end date.');
      setAnalyticsLoading(false);
      return undefined;
    }
    if (!supabase.isConfigured()) {
      setAnalyticsData(createEmptyAnalyticsData());
      setAnalyticsError('Configure Supabase to load sales analytics.');
      setAnalyticsLoading(false);
      return undefined;
    }

    let isCurrentRequest = true;
    const loadAnalytics = async () => {
      setAnalyticsLoading(true);
      setAnalyticsError('');
      try {
        const selectedShopId =
          effectiveAnalyticsShopId && effectiveAnalyticsShopId !== 'ALL'
            ? effectiveAnalyticsShopId
            : null;
        const result = await supabase.request('rpc/get_sales_analytics', {
          method: 'POST',
          body: JSON.stringify({
            p_start_date: startDate,
            p_end_date: endDate,
            p_shop_id: selectedShopId,
            p_visible_shop_id: isShopAdmin ? currentLoggedInUser?.shop_id || null : null,
            p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
          })
        });
        if (
          !result ||
          !Array.isArray(result.channelRows) ||
          !Array.isArray(result.categoryRows) ||
          !Array.isArray(result.shopRows) ||
          !Array.isArray(result.shopTrendRows) ||
          !Array.isArray(result.categoryTrendRows) ||
          !Number.isFinite(result.totalOnlineSales)
        ) {
          throw new Error('The analytics function returned an invalid response.');
        }
        if (isCurrentRequest) setAnalyticsData(result);
      } catch (err) {
        console.error('Failed to load sales analytics:', err);
        if (isCurrentRequest) {
          setAnalyticsData(createEmptyAnalyticsData());
          const message = err instanceof Error ? err.message : String(err);
          setAnalyticsError(
            `Unable to load sales analytics: ${message}. Ensure get_sales_analytics is installed using supabase_sales_analytics_function.sql.`
          );
        }
      } finally {
        if (isCurrentRequest) setAnalyticsLoading(false);
      }
    };

    loadAnalytics();
    return () => {
      isCurrentRequest = false;
    };
  }, [
    isAdminAuthenticated,
    analyticsRange,
    effectiveAnalyticsShopId,
    isShopAdmin,
    currentLoggedInUser?.shop_id,
    supabase
  ]);

  useEffect(() => {
    if (!isAdminAuthenticated) return undefined;

    const { startDate, endDate } = analyticsTrendRange;
    if (!startDate || !endDate || startDate > endDate) {
      setAnalyticsTrendData(createEmptyAnalyticsTrendData());
      setAnalyticsTrendError('Select a valid date range for the sales charts.');
      setAnalyticsTrendLoading(false);
      return undefined;
    }
    if (!supabase.isConfigured()) {
      setAnalyticsTrendData(createEmptyAnalyticsTrendData());
      setAnalyticsTrendError('Configure Supabase to load sales trends.');
      setAnalyticsTrendLoading(false);
      return undefined;
    }

    let isCurrentRequest = true;
    const loadAnalyticsTrends = async () => {
      setAnalyticsTrendLoading(true);
      setAnalyticsTrendError('');
      try {
        const selectedShopId =
          effectiveAnalyticsShopId && effectiveAnalyticsShopId !== 'ALL'
            ? effectiveAnalyticsShopId
            : null;
        const result = await supabase.request('rpc/get_sales_analytics', {
          method: 'POST',
          body: JSON.stringify({
            p_start_date: startDate,
            p_end_date: endDate,
            p_shop_id: selectedShopId,
            p_visible_shop_id: isShopAdmin ? currentLoggedInUser?.shop_id || null : null,
            p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
          })
        });
        if (
          !result ||
          !Array.isArray(result.shopTrendRows) ||
          !Array.isArray(result.categoryTrendRows)
        ) {
          throw new Error('The analytics function returned invalid trend data.');
        }
        if (isCurrentRequest) {
          setAnalyticsTrendData({
            shopTrendRows: result.shopTrendRows,
            categoryTrendRows: result.categoryTrendRows
          });
        }
      } catch (err) {
        console.error('Failed to load sales trends:', err);
        if (isCurrentRequest) {
          setAnalyticsTrendData(createEmptyAnalyticsTrendData());
          const message = err instanceof Error ? err.message : String(err);
          setAnalyticsTrendError(
            `Unable to load sales trends: ${message}. Ensure get_sales_analytics is installed using supabase_sales_analytics_function.sql.`
          );
        }
      } finally {
        if (isCurrentRequest) setAnalyticsTrendLoading(false);
      }
    };

    loadAnalyticsTrends();
    return () => {
      isCurrentRequest = false;
    };
  }, [
    isAdminAuthenticated,
    analyticsTrendRange,
    effectiveAnalyticsShopId,
    isShopAdmin,
    currentLoggedInUser?.shop_id,
    supabase
  ]);

  // Unified Stock Management Data (Merges Stock Alerts + Stock Update + Current Stock at a Glance)
  const unifiedStockData = useMemo(() => {
    const threshold = 2;
    const displayedItems = items.filter(isItemDisplayed);
    const allAccessibleShops = isShopAdmin
      ? shops.filter((s) => s.id === currentLoggedInUser?.shop_id)
      : shops;

    // Distinct dropdown options for Flavour & Item Type
    const flavourOptionsSet = new Map();
    subcategories.forEach((sc) => {
      if (
        stockUpdateCategoryFilter !== 'ALL' &&
        String(sc.category_id) !== String(stockUpdateCategoryFilter)
      ) {
        return;
      }
      const cleanName = (sc.name || '').trim();
      const key = cleanName.toLowerCase();
      if (key && !flavourOptionsSet.has(key)) {
        flavourOptionsSet.set(key, cleanName);
      }
    });
    const availableFlavours = Array.from(flavourOptionsSet.values()).sort((a, b) =>
      a.localeCompare(b)
    );

    const itemTypeOptionsSet = new Map();
    displayedItems.forEach((it) => {
      if (
        stockUpdateCategoryFilter !== 'ALL' &&
        String(it.category_id) !== String(stockUpdateCategoryFilter)
      ) {
        return;
      }
      if (stockGlanceFlavourFilter === 'GENERAL') {
        if (it.subcategory_id) return;
      } else if (stockGlanceFlavourFilter !== 'ALL') {
        const subName =
          subcategories
            .find((sc) => String(sc.id) === String(it.subcategory_id))
            ?.name?.trim()
            .toLowerCase() || '';
        if (subName !== stockGlanceFlavourFilter.toLowerCase()) return;
      }
      const cleanName = (it.name || '').trim();
      const key = cleanName.toLowerCase();
      if (key && !itemTypeOptionsSet.has(key)) {
        itemTypeOptionsSet.set(key, cleanName);
      }
    });
    const availableItemTypes = Array.from(itemTypeOptionsSet.values()).sort((a, b) =>
      a.localeCompare(b)
    );

    // Total alert count across all accessible shops (for nav badge)
    let totalAlertCount = 0;
    allAccessibleShops.forEach((shop) => {
      displayedItems.forEach((it) => {
        if (!isItemAvailableAtShop(it, shop.id)) return;
        const alloc = shopStocks.find(
          (ss) => ss.shop_id === shop.id && ss.item_id === it.id
        );
        const qty = alloc ? Number(alloc.stock) : 0;
        if (qty <= threshold) totalAlertCount += 1;
      });
    });

    const scopedShops =
      isAdmin && stockUpdateShopFilter !== 'ALL'
        ? allAccessibleShops.filter((s) => s.id === stockUpdateShopFilter)
        : allAccessibleShops;

    const query = stockUpdateSearchQuery.trim().toLowerCase();

    let totalUnits = 0;
    let inStockCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const perShopTotals = scopedShops.map((shop) => {
      let shopUnits = 0;
      displayedItems.forEach((it) => {
        if (!isItemAvailableAtShop(it, shop.id)) return;
        if (
          stockUpdateCategoryFilter !== 'ALL' &&
          String(it.category_id) !== String(stockUpdateCategoryFilter)
        ) {
          return;
        }
        if (stockGlanceFlavourFilter === 'GENERAL') {
          if (it.subcategory_id) return;
        } else if (stockGlanceFlavourFilter !== 'ALL') {
          const subName =
            subcategories
              .find((sc) => String(sc.id) === String(it.subcategory_id))
              ?.name?.trim()
              .toLowerCase() || '';
          if (subName !== stockGlanceFlavourFilter.toLowerCase()) return;
        }
        if (
          stockGlanceItemTypeFilter !== 'ALL' &&
          (it.name || '').trim().toLowerCase() !== stockGlanceItemTypeFilter.toLowerCase()
        ) {
          return;
        }
        const alloc = shopStocks.find(
          (ss) => ss.shop_id === shop.id && ss.item_id === it.id
        );
        const qty = alloc ? Number(alloc.stock) : 0;
        shopUnits += qty;
        totalUnits += qty;
        if (qty <= 0) outOfStockCount += 1;
        else if (qty <= threshold) lowStockCount += 1;
        else inStockCount += 1;
      });
      return { shopId: shop.id, shopName: shop.name, units: shopUnits };
    });

    // Build Shop -> Category -> Flavour -> Items tree applying all filters
    const shopSections = scopedShops.map((shop) => {
      const shopMatchesSearch = !query || shop.name.toLowerCase().includes(query);

      const categorySections = categories
        .filter(
          (cat) =>
            stockUpdateCategoryFilter === 'ALL' ||
            String(cat.id) === String(stockUpdateCategoryFilter)
        )
        .map((cat) => {
          const catItems = displayedItems.filter(
            (it) =>
              String(it.category_id) === String(cat.id) &&
              isItemAvailableAtShop(it, shop.id)
          );
          if (catItems.length === 0) return null;

          const catSubcats = subcategories.filter(
            (sc) => String(sc.category_id) === String(cat.id)
          );
          const flavourGroupsRaw = [];
          catSubcats.forEach((sc) => {
            const scItems = catItems.filter(
              (it) => String(it.subcategory_id) === String(sc.id)
            );
            if (scItems.length > 0) {
              flavourGroupsRaw.push({
                key: sc.id,
                flavourName: sc.name,
                isGeneral: false,
                items: scItems
              });
            }
          });
          const generalCatItems = catItems.filter(
            (it) =>
              !it.subcategory_id ||
              !catSubcats.some((sc) => String(sc.id) === String(it.subcategory_id))
          );
          generalCatItems.forEach((it) => {
            flavourGroupsRaw.push({
              key: `${cat.id}-direct-${it.id}`,
              flavourName: it.name,
              isGeneral: true,
              items: [it]
            });
          });

          const catMatchesSearch =
            shopMatchesSearch || cat.name.toLowerCase().includes(query);

          let catTotalStock = 0;
          let catOutCount = 0;
          let catLowCount = 0;
          let catInCount = 0;

          const filteredFlavourGroups = flavourGroupsRaw
            .map((fg) => {
              // Flavour filter
              if (stockGlanceFlavourFilter === 'GENERAL') {
                if (!fg.isGeneral) return null;
              } else if (stockGlanceFlavourFilter !== 'ALL') {
                if (
                  fg.isGeneral ||
                  fg.flavourName.trim().toLowerCase() !==
                    stockGlanceFlavourFilter.toLowerCase()
                ) {
                  return null;
                }
              }

              const flavourMatchesSearch =
                catMatchesSearch || fg.flavourName.toLowerCase().includes(query);

              const matchedItems = fg.items
                .map((it) => {
                  // Item type filter
                  if (
                    stockGlanceItemTypeFilter !== 'ALL' &&
                    (it.name || '').trim().toLowerCase() !==
                      stockGlanceItemTypeFilter.toLowerCase()
                  ) {
                    return null;
                  }
                  // Search filter
                  if (
                    !flavourMatchesSearch &&
                    !(it.name || '').toLowerCase().includes(query)
                  ) {
                    return null;
                  }

                  const alloc = shopStocks.find(
                    (ss) => ss.shop_id === shop.id && ss.item_id === it.id
                  );
                  const currentStock = alloc ? Number(alloc.stock) : 0;
                  const status =
                    currentStock <= 0
                      ? 'OUT_OF_STOCK'
                      : currentStock <= threshold
                      ? 'LOW_STOCK'
                      : 'IN_STOCK';

                  // Status filter
                  if (stockAlertStatusFilter !== 'ALL' && status !== stockAlertStatusFilter) {
                    return null;
                  }

                  catTotalStock += currentStock;
                  if (status === 'OUT_OF_STOCK') catOutCount += 1;
                  else if (status === 'LOW_STOCK') catLowCount += 1;
                  else catInCount += 1;

                  return {
                    item: it,
                    currentStock,
                    status
                  };
                })
                .filter(Boolean);

              if (matchedItems.length === 0) return null;
              return {
                key: fg.key,
                flavourName: fg.flavourName,
                entries: matchedItems
              };
            })
            .filter(Boolean);

          if (filteredFlavourGroups.length === 0) return null;

          return {
            category: cat,
            catItems,
            flavourGroups: filteredFlavourGroups,
            catTotalStock,
            catOutCount,
            catLowCount,
            catInCount
          };
        })
        .filter(Boolean);

      const shopTotalStock = shopStocks
        .filter((ss) => {
          if (ss.shop_id !== shop.id) return false;
          const item = displayedItems.find((it) => it.id === ss.item_id);
          return item && isItemAvailableAtShop(item, shop.id);
        })
        .reduce((sum, ss) => sum + (Number(ss.stock) || 0), 0);

      return {
        shop,
        shopTotalStock,
        categorySections
      };
    });

    return {
      threshold,
      totalAlertCount,
      availableFlavours,
      availableItemTypes,
      perShopTotals,
      totalUnits,
      inStockCount,
      lowStockCount,
      outOfStockCount,
      shopSections
    };
  }, [
    shops,
    shopStocks,
    items,
    categories,
    subcategories,
    isAdmin,
    isShopAdmin,
    currentLoggedInUser,
    stockAlertStatusFilter,
    stockUpdateShopFilter,
    stockUpdateCategoryFilter,
    stockGlanceFlavourFilter,
    stockGlanceItemTypeFilter,
    stockUpdateSearchQuery
  ]);

  const printStockReport = useMemo(() => {
    const displayedItems = items.filter(
      (item) =>
        isItemDisplayed(item) &&
        (printReportCategoryFilter === 'ALL' ||
          String(item.category_id) === String(printReportCategoryFilter))
    );
    const categoryNames = new Map(categories.map((category) => [String(category.id), category.name]));
    const subcategoryNames = new Map(
      subcategories.map((subcategory) => [String(subcategory.id), subcategory.name])
    );
    const stockByShop = new Map();
    shopStocks.forEach((allocation) => {
      const shopKey = String(allocation.shop_id);
      if (!stockByShop.has(shopKey)) stockByShop.set(shopKey, new Map());
      stockByShop.get(shopKey).set(String(allocation.item_id), Number(allocation.stock) || 0);
    });

    const reportShops = isShopAdmin
      ? shops.filter(
          (shop) => String(shop.id) === String(currentLoggedInUser?.shop_id)
        )
      : shops;
    const shopSections = reportShops.map((shop) => {
      const shopStock = stockByShop.get(String(shop.id));
      const shopItems = displayedItems
        .filter((item) => isItemAvailableAtShop(item, shop.id))
        .map((item) => ({
          key: `${shop.id}:${item.id}`,
          isDisplayed: item.is_displayed === true,
          categoryId: item.category_id,
          itemName: item.name || '',
          categoryName: categoryNames.get(String(item.category_id)) || 'Uncategorized',
          flavourName: subcategoryNames.get(String(item.subcategory_id)) || '',
          stock: shopStock?.get(String(item.id)) || 0
        }))
        .sort(
          (a, b) =>
            a.categoryName.localeCompare(b.categoryName) ||
            a.flavourName.localeCompare(b.flavourName) ||
            a.itemName.localeCompare(b.itemName)
        );
      const flavourGroupsByKey = new Map();
      shopItems.forEach((item) => {
        const key = JSON.stringify([
          String(item.categoryId),
          item.flavourName.trim().toLowerCase()
        ]);
        if (!flavourGroupsByKey.has(key)) {
          flavourGroupsByKey.set(key, {
            key,
            categoryName: item.categoryName,
            flavourName: item.flavourName,
            items: []
          });
        }
        flavourGroupsByKey.get(key).items.push(item);
      });

      return {
        shop,
        items: shopItems,
        flavourGroups: Array.from(flavourGroupsByKey.values()),
        outOfStockItems: shopItems.filter(
          (item) => item.stock <= 0 && item.isDisplayed
        )
      };
    });

    return { shopSections };
  }, [
    shops,
    shopStocks,
    items,
    categories,
    subcategories,
    isShopAdmin,
    currentLoggedInUser,
    printReportCategoryFilter
  ]);

  const ordersForPrintDate = useMemo(
    () =>
      orders
        .filter(
          (order) =>
            order.order_date === adminOrdersDate &&
            (!isShopAdmin ||
              !order.shop_id ||
              String(order.shop_id) === String(currentLoggedInUser?.shop_id))
        )
        .sort((a, b) => (a.order_time || '99:99').localeCompare(b.order_time || '99:99')),
    [orders, adminOrdersDate, isShopAdmin, currentLoggedInUser]
  );
  const printReportCategoryName =
    printReportCategoryFilter === 'ALL'
      ? ''
      : categories.find(
          (category) => String(category.id) === String(printReportCategoryFilter)
        )?.name || 'Selected category';

  const menuEditorAvailableSubcategories = useMemo(
    () =>
      subcategories.filter(
        (subcategory) =>
          menuEditorCategoryFilter === 'ALL' ||
          String(subcategory.category_id) === String(menuEditorCategoryFilter)
      ),
    [subcategories, menuEditorCategoryFilter]
  );
  const menuEditorHasGeneralItems = useMemo(
    () =>
      items.some((item) => {
        if (
          menuEditorCategoryFilter !== 'ALL' &&
          String(item.category_id) !== String(menuEditorCategoryFilter)
        ) {
          return false;
        }
        const subcategory = subcategories.find(
          (entry) => String(entry.id) === String(item.subcategory_id)
        );
        return (
          !item.subcategory_id ||
          !subcategory ||
          String(subcategory.category_id) !== String(item.category_id)
        );
      }),
    [items, subcategories, menuEditorCategoryFilter]
  );
  const menuEditorAvailableItems = useMemo(
    () =>
      items
        .filter((item) => {
          if (
            menuEditorCategoryFilter !== 'ALL' &&
            String(item.category_id) !== String(menuEditorCategoryFilter)
          ) {
            return false;
          }
          if (menuEditorSubcategoryFilter === 'ALL') return true;
          const subcategory = subcategories.find(
            (entry) => String(entry.id) === String(item.subcategory_id)
          );
          if (menuEditorSubcategoryFilter === 'GENERAL') {
            return (
              !item.subcategory_id ||
              !subcategory ||
              String(subcategory.category_id) !== String(item.category_id)
            );
          }
          return String(item.subcategory_id) === menuEditorSubcategoryFilter;
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    [items, subcategories, menuEditorCategoryFilter, menuEditorSubcategoryFilter]
  );

  useEffect(() => {
    const subcategoryFilterIsValid =
      menuEditorSubcategoryFilter === 'ALL' ||
      (menuEditorSubcategoryFilter === 'GENERAL'
        ? menuEditorHasGeneralItems
        : menuEditorAvailableSubcategories.some(
            (subcategory) => String(subcategory.id) === menuEditorSubcategoryFilter
          ));
    if (!subcategoryFilterIsValid) {
      setMenuEditorSubcategoryFilter('ALL');
      setMenuEditorItemFilter('ALL');
    } else if (
      menuEditorItemFilter !== 'ALL' &&
      !menuEditorAvailableItems.some((item) => String(item.id) === menuEditorItemFilter)
    ) {
      setMenuEditorItemFilter('ALL');
    }
  }, [
    menuEditorSubcategoryFilter,
    menuEditorHasGeneralItems,
    menuEditorAvailableSubcategories,
    menuEditorItemFilter,
    menuEditorAvailableItems
  ]);

  // Distinct in-stock Categories for Sales POS filter bar
  const distinctInStockPosCategories = useMemo(() => {
    const seen = new Set();
    return categories.filter((cat) => {
      const hasStock = shopCatalogItems.some(
        (it) =>
          it.category_id === cat.id &&
          (Number(it.stock) > 0 || isAssortedBoxItem(it))
      );
      if (!hasStock) return false;
      const key = cat.name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [categories, shopCatalogItems, subcategories, isAssortedBoxItem]);

  // Distinct in-stock Sub-Categories (Flavours / Items) for currently selected Category filter in POS
  const activePosSubcategories = useMemo(() => {
    if (selectedCategoryFilter === 'ALL') return [];
    const seen = new Set();
    return subcategories.filter((sc) => {
      if (sc.category_id !== selectedCategoryFilter) return false;
      const hasStock = shopCatalogItems.some(
        (it) =>
          it.category_id === selectedCategoryFilter &&
          it.subcategory_id === sc.id &&
          (Number(it.stock) > 0 || isAssortedBoxItem(it))
      );
      if (!hasStock) return false;
      const key = sc.name.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [subcategories, selectedCategoryFilter, shopCatalogItems, isAssortedBoxItem]);

  const activePosHasGeneralItems = useMemo(
    () =>
      selectedCategoryFilter !== 'ALL' &&
      shopCatalogItems.some((item) => {
        if (
          item.category_id !== selectedCategoryFilter ||
          Number(item.stock) <= 0
        ) {
          return false;
        }
        const subcategory = subcategories.find(
          (entry) => String(entry.id) === String(item.subcategory_id)
        );
        return (
          !item.subcategory_id ||
          !subcategory ||
          String(subcategory.category_id) !== String(item.category_id)
        );
      }),
    [shopCatalogItems, subcategories, selectedCategoryFilter]
  );

  const activePosItemTypes = useMemo(() => {
    const itemTypes = new Map();
    shopCatalogItems.forEach((item) => {
      if (Number(item.stock) <= 0 && !isAssortedBoxItem(item)) return;
      if (selectedCategoryFilter !== 'ALL' && item.category_id !== selectedCategoryFilter) return;

      const name = (item.name || '').trim();
      const key = name.toLowerCase();
      if (!key) return;
      const existing = itemTypes.get(key);
      if (existing) {
        existing.stock += Number(item.stock) || 0;
      } else {
        itemTypes.set(key, { name, stock: Number(item.stock) || 0 });
      }
    });
    return Array.from(itemTypes.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [shopCatalogItems, selectedCategoryFilter, subcategories, isAssortedBoxItem]);

  // Reset POS category/subcategory filter if all items in that selection sell out
  useEffect(() => {
    if (
      selectedCategoryFilter !== 'ALL' &&
      !distinctInStockPosCategories.some((c) => c.id === selectedCategoryFilter)
    ) {
      setSelectedCategoryFilter('ALL');
      setSelectedSubcategoryFilter('ALL');
      setSelectedPosItemTypeFilter('ALL');
    } else if (
      selectedSubcategoryFilter === 'GENERAL' &&
      !activePosHasGeneralItems
    ) {
      setSelectedSubcategoryFilter('ALL');
      setSelectedPosItemTypeFilter('ALL');
    } else if (
      selectedSubcategoryFilter !== 'ALL' &&
      selectedSubcategoryFilter !== 'GENERAL' &&
      !activePosSubcategories.some((sc) => sc.id === selectedSubcategoryFilter)
    ) {
      setSelectedSubcategoryFilter('ALL');
      setSelectedPosItemTypeFilter('ALL');
    } else if (
      selectedPosItemTypeFilter !== 'ALL' &&
      !activePosItemTypes.some(
        (itemType) => itemType.name.toLowerCase() === selectedPosItemTypeFilter.toLowerCase()
      )
    ) {
      setSelectedPosItemTypeFilter('ALL');
    }
  }, [
    distinctInStockPosCategories,
    activePosSubcategories,
    activePosHasGeneralItems,
    activePosItemTypes,
    selectedCategoryFilter,
    selectedSubcategoryFilter,
    selectedPosItemTypeFilter
  ]);

  // Filtered IN-STOCK items only for Sales POS grid & search
  const visiblePosItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return shopCatalogItems.filter((it) => {
      if (Number(it.stock) <= 0 && !isAssortedBoxItem(it)) return false;
      const matchesCat =
        selectedCategoryFilter === 'ALL' || it.category_id === selectedCategoryFilter;
      const itemSubcategory = subcategories.find(
        (subcategory) => String(subcategory.id) === String(it.subcategory_id)
      );
      const matchesSubcat =
        selectedSubcategoryFilter === 'ALL' ||
        (selectedSubcategoryFilter === 'GENERAL'
          ? !it.subcategory_id ||
            !itemSubcategory ||
            String(itemSubcategory.category_id) !== String(it.category_id)
          : it.subcategory_id === selectedSubcategoryFilter);
      const matchesItemType =
        selectedPosItemTypeFilter === 'ALL' ||
        (it.name || '').trim().toLowerCase() === selectedPosItemTypeFilter.toLowerCase();
      const subcatName = itemSubcategory?.name.toLowerCase() || '';
      const matchesSearch =
        !q || it.name.toLowerCase().includes(q) || subcatName.includes(q);
      return matchesCat && matchesSubcat && matchesItemType && matchesSearch;
    });
  }, [
    shopCatalogItems,
    subcategories,
    selectedCategoryFilter,
    selectedSubcategoryFilter,
    selectedPosItemTypeFilter,
    searchQuery,
    isAssortedBoxItem
  ]);

  const assortedFlavourGroups = useMemo(() => {
    if (!assortedBoxItem) return [];
    return subcategories
      .filter(
        (subcategory) =>
          String(subcategory.category_id) === String(assortedBoxItem.category_id) &&
          subcategory.name.trim().toLowerCase() !== 'assorted box'
      )
      .map((subcategory) => ({
        subcategory,
        items: shopCatalogItems
          .filter(
            (item) =>
              String(item.category_id) === String(assortedBoxItem.category_id) &&
              String(item.subcategory_id) === String(subcategory.id) &&
              Number(item.stock) > 0 &&
              isItemDisplayed(item) &&
              isItemAvailableAtShop(item, activeShopId)
          )
          .sort((left, right) => left.name.localeCompare(right.name))
      }))
      .filter((group) => group.items.length > 0);
  }, [assortedBoxItem, subcategories, shopCatalogItems, activeShopId]);

  // Distinct filters + Date Picker for Dedicated Generated Bills Tab
  const visibleLedgerBills = useMemo(() => {
    const query = billSearchQuery.trim().toLowerCase();
    return bills.filter((bill) => {
      // Role scope
      if (isShopAdmin && bill.shop_id !== currentLoggedInUser?.shop_id) {
        return false;
      }
      if (isAdmin && billShopFilter !== 'ALL' && bill.shop_id !== billShopFilter) {
        return false;
      }
      if (
        billSalesChannelFilter !== 'ALL' &&
        getBillSalesChannel(bill) !== billSalesChannelFilter
      ) {
        return false;
      }

      // Selected Date Filter (YYYY-MM-DD in local time)
      if (billDateFilter) {
        const bDate = new Date(bill.created_at);
        const yyyy = bDate.getFullYear();
        const mm = String(bDate.getMonth() + 1).padStart(2, '0');
        const dd = String(bDate.getDate()).padStart(2, '0');
        const localDateStr = `${yyyy}-${mm}-${dd}`;
        if (localDateStr !== billDateFilter) return false;
      }

      // Payment Mode Filter
      if (billPaymentFilter !== 'ALL') {
        const billMode = bill.payment_method || 'Cash';
        if (billPaymentFilter === 'Split') {
          if (!billMode.startsWith('Split')) return false;
        } else if (billMode !== billPaymentFilter) {
          return false;
        }
      }

      if (!query) return true;

      const matchesBillNo = (bill.bill_number || '').toLowerCase().includes(query);
      const matchesLineItems = (bill.items || []).some(
        (line) =>
          (line.item_name || '').toLowerCase().includes(query) ||
          (line.subcategory_name || '').toLowerCase().includes(query) ||
          (line.category_name || '').toLowerCase().includes(query)
      );
      return matchesBillNo || matchesLineItems;
    });
  }, [
    bills,
    billDateFilter,
    billSearchQuery,
    billPaymentFilter,
    billSalesChannelFilter,
    billShopFilter,
    isAdmin,
    isShopAdmin,
    currentLoggedInUser
  ]);

  const ledgerPaymentTotals = useMemo(() => {
    return visibleLedgerBills.reduce(
      (acc, bill) => {
        const { cash, upi } = getBillPaymentAmounts(bill);
        acc.total += Number(bill.total_amount) || 0;
        acc.cash += cash;
        acc.upi += upi;
        if (isPlatformSale(bill)) {
          acc.online += Number(bill.total_amount) || 0;
        }
        return acc;
      },
      { total: 0, cash: 0, upi: 0, online: 0 }
    );
  }, [visibleLedgerBills]);

  // ============================================================================
  // FULL-SCREEN LOGIN GATE (FIRST PAGE BEFORE BILLING OR DASHBOARD)
  // ============================================================================
  if (!isAdminAuthenticated) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-slate-900 font-sans flex flex-col justify-center items-center p-4 selection:bg-purple-500/20">
        {toast && (
          <div
            className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl border backdrop-blur-md max-w-md transition-all ${
              toast.type === 'error'
                ? 'bg-rose-50/95 border-rose-300 text-rose-800'
                : 'bg-emerald-600/95 border-emerald-500 text-white'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-100 shrink-0" />
            )}
            <span className="text-sm font-medium">{toast.message}</span>
          </div>
        )}

        <div className="w-full max-w-md bg-white border border-purple-200/80 rounded-3xl shadow-xl shadow-purple-950/5 p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto overflow-hidden">
              <img src="/logo.png" alt="Olive Cakes Logo" className="w-full h-full object-contain" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-purple-950">
              OLIVE CAKES POS
            </h1>
            <p className="text-xs text-slate-500">
              Sign in with your Username & Password to access the POS system.
            </p>
            <div
              role="status"
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                databaseConnectionStatus === 'connected'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : databaseConnectionStatus === 'disconnected'
                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  databaseConnectionStatus === 'connected'
                    ? 'bg-emerald-500'
                    : databaseConnectionStatus === 'disconnected'
                      ? 'bg-rose-500'
                      : 'bg-slate-400'
                }`}
              />
              {databaseConnectionStatus === 'connected'
                ? 'Database connected'
                : databaseConnectionStatus === 'disconnected'
                  ? 'Database not connected. Please contact Admin.'
                  : 'Checking database connection...'}
            </div>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            {loginError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                autoFocus
                placeholder="Enter your username"
                value={loginUserInput}
                onChange={(e) => setLoginUserInput(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-4 py-3 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white transition-colors"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={loginPassInput}
                onChange={(e) => setLoginPassInput(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-4 py-3 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={isLoggingIn}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-violet-700 hover:from-purple-500 hover:to-violet-600 disabled:opacity-60 text-white font-bold text-sm shadow-md shadow-purple-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {isLoggingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Lock className="w-4 h-4" />
              )}
              <span>{isLoggingIn ? 'Signing In...' : 'Sign In to POS'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-slate-900 font-sans selection:bg-purple-500/20">
      {/* Toast Notification Banner */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl border backdrop-blur-md max-w-md transition-all ${
            toast.type === 'error'
              ? 'bg-rose-50/95 border-rose-300 text-rose-800'
              : 'bg-emerald-600/95 border-emerald-500 text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-100 shrink-0" />
          )}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-purple-100 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2 sm:py-0 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          {/* Brand Logo & Active Shop Sales Profile */}
          <div className="flex items-center gap-3">
            <div>
              <h1 className="font-bold text-base sm:text-lg tracking-tight text-purple-950 flex items-center gap-2">
                OLIVE CAKES POS
                {currentActiveShop && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                    <Store className="w-3 h-3" />
                    {currentActiveShop.name} • {currentActiveShop.sales_profile_name}
                  </span>
                )}
              </h1>
            </div>
          </div>

          {/* Role Switcher */}
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            {isAdmin && shops.length > 0 && (activeRole === 'sales' || activeRole === 'orders') && (
              <div className="hidden md:flex items-center gap-1.5 bg-[#FAF8F5] border border-purple-200 rounded-xl px-2.5 py-1.5">
                <Store className="w-3.5 h-3.5 text-purple-600" />
                <select
                  value={activeShopId}
                  onChange={(e) => {
                    setActiveShopId(e.target.value);
                    setCart([]);
                  }}
                  className="bg-transparent text-xs font-semibold text-purple-950 focus:outline-none"
                >
                  {distinctShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.sales_profile_name})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(isAdmin || isShopAdmin) && (
              <div className="bg-[#FAF8F5] p-1 rounded-xl border border-purple-100 flex items-center">
                <button
                  onClick={() => setActiveRole('sales')}
                  aria-label="Sales Terminal"
                  className={`flex min-h-10 items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                    activeRole === 'sales'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-purple-900'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  <span className="sm:hidden">Sales</span>
                  <span className="hidden sm:inline">Sales Terminal</span>
                </button>
                <button
                  onClick={() => setActiveRole('admin')}
                  aria-label={isShopAdmin ? 'Shop Dashboard' : 'Admin Panel'}
                  className={`flex min-h-10 items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all ${
                    activeRole === 'admin'
                      ? 'bg-purple-800 text-white shadow-sm'
                      : 'text-slate-600 hover:text-purple-900'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span className="sm:hidden">{isShopAdmin ? 'Shop' : 'Admin'}</span>
                  <span className="hidden sm:inline">{isShopAdmin ? 'Shop Dashboard' : 'Admin Panel'}</span>
                </button>
              </div>
            )}

            <button
              onClick={handleAdminLogout}
              aria-label="Log out"
              className="flex min-h-10 min-w-10 items-center justify-center gap-1.5 px-2 sm:px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-semibold border border-rose-200 transition-colors"
              title="Logout"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Logout ({currentLoggedInUser?.username})</span>
            </button>
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                isLiveSupabase ? 'bg-purple-600 animate-pulse' : 'bg-amber-500'
              }`}
            />
          </div>
        </div>
      </header>

      {/* ========================================================================
          ROLE 1: SALES USER TERMINAL (IN-STOCK ITEMS ONLY + DISTINCT FILTERS)
      ======================================================================== */}
      {activeRole === 'sales' && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Mobile & Tablet Top-Right Cart Toggle Button */}
          <div className="sticky top-28 sm:top-[4.5rem] z-30 flex justify-end lg:hidden">
            <button
              type="button"
              onClick={() => setIsMobileCartOpen((prev) => !prev)}
              className="inline-flex min-h-11 items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-purple-600 to-violet-700 hover:from-purple-500 hover:to-violet-600 text-white shadow-lg shadow-purple-700/25 text-xs sm:text-sm font-bold transition-all cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Cart</span>
              <span className="px-2 py-0.5 rounded-full bg-white text-purple-800 text-xs font-extrabold">
                {cart.reduce((s, c) => s + c.quantity, 0)}
              </span>
              {cart.length > 0 && (
                <span className="border-l border-purple-400/60 pl-2 font-extrabold">
                  ₹{cartSubtotal.toFixed(2)}
                </span>
              )}
            </button>
          </div>

          {/* Mobile & Tablet Backdrop when Top-Right Cart is Open */}
          {isMobileCartOpen && (
            <div
              onClick={() => setIsMobileCartOpen(false)}
              className="fixed inset-0 z-30 bg-slate-900/25 backdrop-blur-[1px] lg:hidden"
            />
          )}

          {/* Left Column: Product Catalog */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-4">
            {/* Active Shop Sales Profile Banner with Order & Due Quick Actions */}
            <div className="bg-white border border-purple-200 shadow-xs rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs sm:text-sm font-bold text-purple-950">
                    Active Shop: {currentActiveShop?.name || 'Main Store'}
                  </p>
                  {shopOrdersSummary.dueToday.length > 0 && (
                    <p className="text-[11px] font-semibold text-amber-700 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3" />
                      {shopOrdersSummary.dueToday.length} due today{' '}
                      {shopOrdersSummary.dueToday.length === 1 ? 'order' : 'orders'} (₹
                      {shopOrdersSummary.totalDueTodayAmount.toFixed(2)})
                    </p>
                  )}
                </div>
              </div>

              <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
                {isAdmin && shops.length > 0 && (
                  <select
                    value={activeShopId}
                    onChange={(e) => {
                      setActiveShopId(e.target.value);
                      setCart([]);
                    }}
                    className="w-full min-w-0 max-w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600 sm:w-auto"
                  >
                    {distinctShops.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — Profile: {s.sales_profile_name}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setActiveRole('orders')}
                  className={`inline-flex min-h-10 items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    shopOrdersSummary.dueToday.length > 0
                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-[#FAF8F5] hover:bg-purple-50 text-purple-900 border-purple-200'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>
                    Due Today ({shopOrdersSummary.dueToday.length})
                    {shopOrdersSummary.dueToday.length > 0
                      ? ` • ₹${shopOrdersSummary.totalDueTodayAmount.toFixed(2)}`
                      : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveRole('orders')}
                  className="inline-flex min-h-10 items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-600 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  <span>Accept Order</span>
                </button>
              </div>
            </div>

            {/* Search, Distinct Category & Distinct Sub-Category Filter Bar */}
            <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-4 space-y-3">
              <div className="flex flex-col gap-3">
                <div className="relative w-full">
                  <Search className="w-4 h-4 text-purple-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search in-stock flavours or items to add to bill..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-500 focus:bg-white transition-colors"
                  />

                  {/* Instant Search Results Dropdown */}
                  {searchQuery.trim().length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-20 bg-white border border-purple-200 rounded-xl shadow-xl max-h-72 overflow-y-auto divide-y divide-purple-50">
                      {visiblePosItems.length === 0 ? (
                        <div className="px-4 py-3 text-sm text-slate-400 text-center">
                          No matching in-stock items found for "{searchQuery}"
                        </div>
                      ) : (
                        visiblePosItems.slice(0, 8).map((item) => {
                          const cat = categories.find((c) => c.id === item.category_id);
                          const subcat = subcategories.find((sc) => sc.id === item.subcategory_id);
                          const availableStock = item.stock;
                          return (
                            <button
                              key={`search-${item.id}`}
                              type="button"
                              onClick={() => {
                                addToCart(item);
                                setSearchQuery('');
                              }}
                              className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-purple-50 cursor-pointer"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-11 h-11 rounded-full bg-purple-100/70 text-purple-600 flex items-center justify-center shrink-0">
                                  <Package className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-sm font-bold text-slate-900 truncate">
                                    {isAssortedBoxItem(item)
                                      ? `Assorted Box of ${getAssortedBoxSize(item, subcategories)}`
                                      : item.name}
                                  </p>
                                  <p className="text-xs text-slate-500 truncate">
                                    {cat?.name || 'General'}
                                    {subcat ? ` • ${subcat.name}` : ''} •{' '}
                                    <span className="text-purple-700 font-semibold">
                                      {isAssortedBoxItem(item)
                                        ? `Choose ${getAssortedBoxSize(item, subcategories)}`
                                        : `${availableStock} left`}
                                    </span>
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="text-sm font-bold text-purple-950">
                                  ₹{Number(item.price).toFixed(2)}
                                </span>
                                <span className="px-2.5 py-1 rounded-lg bg-purple-600 text-white text-xs font-semibold">
                                  + Add
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>

                {/* Distinct Categories Filter */}
                <div role="group" aria-label="Filter products by category" className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
                  <button
                    onClick={() => {
                      setSelectedCategoryFilter('ALL');
                      setSelectedSubcategoryFilter('ALL');
                      setSelectedPosItemTypeFilter('ALL');
                    }}
                    className={`min-h-11 shrink-0 px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
                      selectedCategoryFilter === 'ALL'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                    }`}
                  >
                    All Categories
                  </button>
                  {distinctInStockPosCategories.map((cat) => {
                    const catTotalCount = shopCatalogItems
                      .filter((it) => it.category_id === cat.id && Number(it.stock) > 0)
                      .reduce((sum, it) => sum + (Number(it.stock) || 0), 0);
                    return (
                      <button
                        key={cat.id}
                        onClick={() => {
                          setSelectedCategoryFilter(cat.id);
                          setSelectedSubcategoryFilter('ALL');
                          setSelectedPosItemTypeFilter('ALL');
                        }}
                        className={`min-h-11 shrink-0 px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
                          selectedCategoryFilter === cat.id
                            ? 'bg-purple-600 text-white shadow-xs'
                            : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                        }`}
                      >
                        {cat.name} ({catTotalCount})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Distinct Flavour / Item Filter Row */}
              {(activePosSubcategories.length > 0 || activePosHasGeneralItems) && (
                <div role="group" aria-label="Filter products by subcategory" className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain pt-2.5 pb-1 border-t border-purple-50 sm:flex-wrap sm:overflow-visible">
                  <span className="shrink-0 text-xs font-semibold text-slate-500 mr-1">
                    Subcategories:
                  </span>
                  <button
                    onClick={() => {
                      setSelectedSubcategoryFilter('ALL');
                      setSelectedPosItemTypeFilter('ALL');
                    }}
                    className={`min-h-10 shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      selectedSubcategoryFilter === 'ALL'
                        ? 'bg-purple-100 text-purple-900 border border-purple-300'
                        : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900'
                    }`}
                  >
                    All
                  </button>
                  {activePosSubcategories.map((sc) => {
                    const flavourTotalCount = shopCatalogItems
                      .filter(
                        (it) =>
                          it.category_id === selectedCategoryFilter &&
                          it.subcategory_id === sc.id &&
                          Number(it.stock) > 0
                      )
                      .reduce((sum, it) => sum + (Number(it.stock) || 0), 0);
                    return (
                      <button
                        key={sc.id}
                        onClick={() => {
                          setSelectedSubcategoryFilter(sc.id);
                          setSelectedPosItemTypeFilter('ALL');
                        }}
                        className={`min-h-10 shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                          selectedSubcategoryFilter === sc.id
                            ? 'bg-purple-100 text-purple-900 border border-purple-300'
                            : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900'
                        }`}
                      >
                        {sc.name} ({flavourTotalCount})
                      </button>
                    );
                  })}
                  {activePosHasGeneralItems && (
                    <button
                      onClick={() => {
                        setSelectedSubcategoryFilter('GENERAL');
                        setSelectedPosItemTypeFilter('ALL');
                      }}
                      className={`min-h-10 shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        selectedSubcategoryFilter === 'GENERAL'
                          ? 'bg-purple-100 text-purple-900 border border-purple-300'
                          : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900'
                      }`}
                    >
                      General / None (
                      {shopCatalogItems
                        .filter((item) => {
                          if (
                            item.category_id !== selectedCategoryFilter ||
                            Number(item.stock) <= 0
                          ) {
                            return false;
                          }
                          const subcategory = subcategories.find(
                            (entry) => String(entry.id) === String(item.subcategory_id)
                          );
                          return (
                            !item.subcategory_id ||
                            !subcategory ||
                            String(subcategory.category_id) !== String(item.category_id)
                          );
                        })
                        .reduce((sum, item) => sum + (Number(item.stock) || 0), 0)}
                      )
                    </button>
                  )}
                </div>
              )}

              {selectedCategoryFilter !== 'ALL' && activePosItemTypes.length > 0 && (
                <div role="group" aria-label="Filter products by item type" className="flex min-w-0 flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain pt-2.5 pb-1 border-t border-purple-50 sm:flex-wrap sm:overflow-visible">
                  <span className="shrink-0 text-xs font-semibold text-slate-500 mr-1">
                    {categories.find((category) => category.id === selectedCategoryFilter)?.name}:
                  </span>
                  <button
                    onClick={() => setSelectedPosItemTypeFilter('ALL')}
                    className={`min-h-8 shrink-0 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      selectedPosItemTypeFilter === 'ALL'
                        ? 'bg-purple-100 text-purple-900 border border-purple-300'
                        : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900'
                    }`}
                  >
                    All
                  </button>
                  {activePosItemTypes.map((itemType) => (
                    <button
                      key={itemType.name.toLowerCase()}
                      onClick={() => {
                        setSelectedSubcategoryFilter('ALL');
                        setSelectedPosItemTypeFilter(itemType.name);
                      }}
                      className={`min-h-8 shrink-0 px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        selectedPosItemTypeFilter.toLowerCase() === itemType.name.toLowerCase()
                          ? 'bg-purple-100 text-purple-900 border border-purple-300'
                          : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900'
                      }`}
                    >
                      {itemType.name} ({itemType.stock})
                    </button>
                  ))}
                  <span className="shrink-0 rounded-md bg-purple-700 px-2 py-0.5 text-[11px] font-bold text-white">
                    Total (
                    {activePosItemTypes.reduce((sum, itemType) => sum + itemType.stock, 0)})
                  </span>
                </div>
              )}
            </div>

            {/* Product Grid */}
            {visiblePosItems.length === 0 ? (
              <div className="bg-white border border-dashed border-purple-200 rounded-2xl p-10 text-center">
                <Package className="w-10 h-10 text-purple-300 mx-auto mb-2" />
                <h3 className="text-base font-bold text-purple-950">No in-stock products available</h3>
                <p className="text-sm text-slate-500 mt-1">
                  All matching items are currently out of stock for this shop.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 sm:grid-cols-2 sm:gap-3.5 xl:grid-cols-3">
                {visiblePosItems.map((item) => {
                  const cat = categories.find((c) => c.id === item.category_id);
                  const subcat = subcategories.find((sc) => sc.id === item.subcategory_id);
                  const inCart = cart.find((c) => c.item.id === item.id);
                  const availableStock = item.stock;

                  return (
                    <div
                      key={item.id}
                      onClick={() => addToCart(item)}
                      className="group relative rounded-xl sm:rounded-2xl border overflow-hidden transition-all flex flex-col justify-between bg-white border-purple-100 hover:border-purple-400 hover:shadow-md hover:shadow-purple-900/5 cursor-pointer active:scale-[0.98]"
                    >
                      <div className="p-2.5 pb-2 sm:p-3.5 sm:pb-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center justify-between gap-1.5 mb-1">
                            <span className="min-w-0 text-[10px] sm:text-xs font-medium px-1.5 sm:px-2 py-0.5 rounded-md bg-[#FAF8F5] text-purple-800 border border-purple-100 truncate">
                              {cat?.name || 'General'}
                            </span>
                            <span
                              className={`text-[10px] sm:text-xs font-bold px-1.5 sm:px-2 py-0.5 rounded-full shrink-0 ${
                                availableStock <= 5
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              {isAssortedBoxItem(item)
                                ? `${getAssortedBoxSize(item, subcategories)} flavours`
                                : `${availableStock} left`}
                            </span>
                          </div>
                          <h3
                            className="font-bold text-slate-900 text-xs sm:text-base leading-snug line-clamp-2 sm:truncate"
                            title={
                              isAssortedBoxItem(item)
                                ? `Assorted Box of ${getAssortedBoxSize(item, subcategories)}`
                                : item.name
                            }
                          >
                            {isAssortedBoxItem(item)
                              ? `Assorted Box of ${getAssortedBoxSize(item, subcategories)}`
                              : item.name}
                          </h3>
                          {subcat && (
                            <p className="text-xs font-semibold text-purple-700 truncate mt-0.5">
                              {subcat.name}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 border-t border-purple-50 px-2.5 sm:px-3.5 py-2.5 mt-1 bg-[#FAF8F5]/60">
                        <span className="font-extrabold text-purple-950 flex items-center text-sm sm:text-base">
                          <IndianRupee className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-purple-600" />
                          {Number(item.price).toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            addToCart(item);
                          }}
                          className={`min-h-10 rounded-xl font-semibold flex items-center gap-1 px-2 sm:px-3 py-1.5 text-xs transition-colors ${
                            inCart
                              ? 'bg-purple-700 text-white shadow-2xs'
                              : 'bg-purple-100/80 text-purple-800 group-hover:bg-purple-600 group-hover:text-white'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {inCart ? `In Cart (${inCart.quantity})` : 'Add'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column: Live Cart & Instant Paperless Bill */}
          <div
            className={`${
              isMobileCartOpen
                ? 'fixed top-20 right-3 sm:right-6 z-40 w-[calc(100vw-1.5rem)] max-w-md max-h-[calc(100vh-6rem)] overflow-y-auto rounded-2xl shadow-2xl'
                : 'hidden'
            } lg:static lg:block lg:w-auto lg:max-w-none lg:max-h-none lg:overflow-visible lg:shadow-none lg:col-span-5 xl:col-span-4 space-y-5`}
          >
            {/* Active Cart Panel */}
            <div className="bg-white border border-purple-100 shadow-sm rounded-2xl p-5 flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-purple-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-purple-100 text-purple-700">
                    <ShoppingCart className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-bold text-purple-950 text-base">Current Bill Cart</h2>
                    <p className="text-xs text-slate-500">
                      {cart.reduce((sum, entry) => sum + entry.quantity, 0)} items selected
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {cart.length > 0 && (
                    <button
                      onClick={() => {
                        setCart([]);
                        setSplitCashAmount('');
                        setSplitUpiAmount('');
                      }}
                      className="text-xs text-rose-600 hover:text-rose-700 font-medium"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsMobileCartOpen(false)}
                    aria-label="Close cart"
                    className="lg:hidden p-1.5 rounded-lg bg-[#FAF8F5] hover:bg-purple-100 text-slate-600 hover:text-purple-900 border border-purple-100 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Cart Items List with Direct Quantity Edit & Delete */}
              <div className="py-4 space-y-3 max-h-[360px] overflow-y-auto">
                {cart.length === 0 ? (
                  <div className="text-center py-10 px-4 bg-[#FAF8F5] rounded-xl border border-dashed border-purple-200">
                    <ShoppingCart className="w-10 h-10 text-purple-300 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-600">Your cart is empty.</p>
                    <p className="text-xs text-slate-400 mt-1">
                      Tap items on the left to add them to the live bill.
                    </p>
                  </div>
                ) : (
                  cart.map((entry) => {
                    const { item, quantity } = entry;
                    const cartKey = entry.cartKey || item.id;
                    const subcat = subcategories.find((sc) => sc.id === item.subcategory_id);
                    return (
                      <div
                        key={cartKey}
                        className="flex items-center justify-between gap-3 bg-[#FAF8F5] border border-purple-100 rounded-xl p-3"
                      >
                        <div className="w-14 h-14 rounded-full bg-purple-100/70 text-purple-500 flex items-center justify-center shrink-0">
                          <Package className="w-6 h-6" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                            {isAssortedBoxItem(item)
                              ? `Assorted Box of ${getAssortedBoxSize(item, subcategories)}`
                              : item.name}
                          </h4>
                          {subcat && (
                            <span className="inline-block text-xs font-semibold text-purple-700 bg-purple-100/70 px-2 py-0.5 rounded mb-0.5">
                              {subcat.name}
                            </span>
                          )}
                          {entry.assortedItems && (
                            <p className="text-xs text-slate-600 mt-0.5">
                              {entry.assortedItems
                                .map((selectedItem) => {
                                  const flavour = subcategories.find(
                                    (subcategory) =>
                                      subcategory.id === selectedItem.subcategory_id
                                  );
                                  return flavour?.name || selectedItem.name;
                                })
                                .join(', ')}
                            </p>
                          )}
                          <p className="text-xs sm:text-sm text-slate-600">
                            ₹{Number(item.price).toFixed(2)} × {quantity} ={' '}
                            <span className="text-purple-700 font-bold">
                              ₹{(item.price * quantity).toFixed(2)}
                            </span>
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(cartKey, -1)}
                            title="Decrease quantity"
                            className="w-8 h-8 rounded-lg bg-white border border-purple-200 hover:bg-purple-50 flex items-center justify-center text-purple-900"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            max={getCartEntryMaxQuantity(entry)}
                            value={quantity}
                            onChange={(e) => setExactCartQty(cartKey, e.target.value)}
                            title="Edit item quantity"
                            className="w-12 h-8 text-center text-sm font-bold text-purple-950 bg-white border border-purple-200 rounded-lg focus:outline-none focus:border-purple-600"
                          />
                          <button
                            type="button"
                            onClick={() => updateCartQty(cartKey, 1)}
                            title="Increase quantity"
                            className="w-8 h-8 rounded-lg bg-white border border-purple-200 hover:bg-purple-50 flex items-center justify-center text-purple-900"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeFromCart(cartKey)}
                            title="Delete item from cart"
                            className="w-8 h-8 rounded-lg bg-white border border-rose-200 hover:bg-rose-100 text-rose-600 flex items-center justify-center ml-0.5"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Cart Subtotal, Payment Method & Generate Live Bill CTA */}
              <div className="pt-4 border-t border-purple-100 space-y-3.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>Items Subtotal</span>
                    <span>₹{cartSubtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-lg font-bold text-purple-950">
                    <span>Total Payable</span>
                    <span className="text-purple-700">₹{cartSubtotal.toFixed(2)}</span>
                  </div>
                </div>

                <div className="bg-[#FAF8F5] border border-purple-100 rounded-xl px-3 py-2 space-y-2">
                  <span className="block text-xs font-semibold text-slate-600">
                    Sale Channel
                  </span>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-white p-1 border border-purple-200/80">
                    {BILL_SALES_CHANNELS.map((channel) => (
                      <button
                        key={channel.id}
                        type="button"
                        aria-pressed={salesChannel === channel.id}
                        onClick={() => setSalesChannel(channel.id)}
                        className={`min-h-10 rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                          salesChannel === channel.id
                            ? 'bg-purple-700 text-white shadow-xs'
                            : 'text-slate-600 hover:bg-purple-50 hover:text-purple-900'
                        }`}
                      >
                        {channel.label}
                      </button>
                    ))}
                  </div>
                  {salesChannel !== 'shop_pos' && (
                    <p className="text-[11px] text-slate-500">
                      Payment is handled by {getBillSalesChannelLabel({ sales_channel: salesChannel })}; no payment details are needed here.
                    </p>
                  )}
                </div>

                {/* Compact Pill Payment Method Selector: Cash, UPI, or Split */}
                {salesChannel === 'shop_pos' && (
                <div className="bg-[#FAF8F5] border border-purple-100 rounded-xl px-3 py-2 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-600">
                      Payment Mode
                    </span>
                    <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-purple-200/80 shadow-2xs">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('Cash')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                          paymentMethod === 'Cash'
                            ? 'bg-gradient-to-r from-purple-600 to-violet-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-purple-900'
                        }`}
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>Cash</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('UPI')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                          paymentMethod === 'UPI'
                            ? 'bg-gradient-to-r from-purple-600 to-violet-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-purple-900'
                        }`}
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>UPI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('Split')}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                          paymentMethod === 'Split'
                            ? 'bg-gradient-to-r from-purple-600 to-violet-700 text-white shadow-xs'
                            : 'text-slate-600 hover:text-purple-900'
                        }`}
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>Split</span>
                      </button>
                    </div>
                  </div>

                  {paymentMethod === 'Split' && (
                    <div className="pt-2 border-t border-purple-100 space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                            <Banknote className="w-3 h-3 text-purple-600" />
                            Cash (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={cartSubtotal}
                            placeholder="0.00"
                            value={splitCashAmount}
                            onChange={(e) => handleSplitCashChange(e.target.value)}
                            className="w-full bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-600"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                            <QrCode className="w-3 h-3 text-purple-600" />
                            UPI (₹)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            max={cartSubtotal}
                            placeholder="0.00"
                            value={splitUpiAmount}
                            onChange={(e) => handleSplitUpiChange(e.target.value)}
                            className="w-full bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-600"
                          />
                        </div>
                      </div>
                      {cartSubtotal > 0 && (
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">
                            Split Sum: ₹
                            {(
                              (parseFloat(splitCashAmount) || 0) +
                              (parseFloat(splitUpiAmount) || 0)
                            ).toFixed(2)}
                          </span>
                          {Math.abs(
                            (parseFloat(splitCashAmount) || 0) +
                              (parseFloat(splitUpiAmount) || 0) -
                              cartSubtotal
                          ) <= 0.01 &&
                          (parseFloat(splitCashAmount) || 0) > 0 &&
                          (parseFloat(splitUpiAmount) || 0) > 0 ? (
                            <span className="font-semibold text-emerald-700">
                              Matched
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-700">
                              Remaining: ₹
                              {(
                                cartSubtotal -
                                ((parseFloat(splitCashAmount) || 0) +
                                  (parseFloat(splitUpiAmount) || 0))
                              ).toFixed(2)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                )}

                <button
                  onClick={handleGenerateBill}
                  disabled={cart.length === 0 || isGeneratingBill}
                  className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-violet-700 hover:from-purple-500 hover:to-violet-600 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 text-white font-bold text-sm shadow-lg shadow-purple-600/20 disabled:shadow-none transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isGeneratingBill ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Generating Bill...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-5 h-5" />
                      <span>
                        Generate Live Bill (
                        {salesChannel === 'shop_pos'
                          ? paymentMethod === 'Split'
                            ? 'Cash + UPI'
                            : paymentMethod
                          : getBillSalesChannelLabel({ sales_channel: salesChannel })}
                        )
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Live Digital Bill Display */}
            {latestGeneratedBill && (
              <div className="bg-gradient-to-b from-purple-50 to-white border border-purple-300 rounded-2xl p-5 shadow-md">
                <div className="flex items-center justify-between mb-3">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-600 text-white">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Live Bill Generated (No Print)
                  </span>
                  <span className="text-xs font-mono font-semibold text-purple-800">
                    {latestGeneratedBill.bill_number}
                  </span>
                </div>

                <div className="text-xs text-slate-600 mb-3 pb-3 border-b border-purple-100 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span>Timestamp:</span>
                    <span className="font-mono font-medium text-purple-900">
                      {new Date(latestGeneratedBill.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Sales Channel:</span>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 font-semibold">
                      {getBillSalesChannelLabel(latestGeneratedBill)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Payment Mode:</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-100 text-purple-900 font-semibold">
                      {latestGeneratedBill.payment_method?.startsWith('Split') ? (
                        <ArrowRightLeft className="w-3 h-3 shrink-0" />
                      ) : latestGeneratedBill.payment_method === 'Online' ? (
                        <Globe className="w-3 h-3 shrink-0" />
                      ) : latestGeneratedBill.payment_method === 'UPI' ? (
                        <QrCode className="w-3 h-3 shrink-0" />
                      ) : (
                        <Banknote className="w-3 h-3 shrink-0" />
                      )}
                      {latestGeneratedBill.payment_method === 'Split'
                        ? `Split (Cash: ₹${Number(latestGeneratedBill.cash_amount || 0).toFixed(2)}, UPI: ₹${Number(latestGeneratedBill.upi_amount || 0).toFixed(2)})`
                        : latestGeneratedBill.payment_method || 'Cash'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5 mb-3 max-h-48 overflow-y-auto">
                  {latestGeneratedBill.items?.map((li, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2.5 text-sm text-slate-700">
                      <span className="min-w-0 truncate">
                        {li.item_name}
                        {li.subcategory_name ? ` (${li.subcategory_name})` : ''}{' '}
                        <span className="text-slate-500 font-medium">×{li.quantity}</span>
                      </span>
                      <span className="font-bold shrink-0">₹{Number(li.subtotal).toFixed(2)}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-2.5 border-t border-purple-100 flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-800">Total Settled</span>
                  <span className="text-xl font-extrabold text-purple-700">
                    ₹{Number(latestGeneratedBill.total_amount).toFixed(2)}
                  </span>
                </div>
              </div>
            )}
          </div>
        </main>
      )}

      {assortedBoxItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setAssortedBoxItem(null);
              setAssortedSelections({});
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="assorted-box-title"
            className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-purple-100 pb-3">
              <div>
                <h2 id="assorted-box-title" className="text-lg font-bold text-purple-950">
                  Choose {getAssortedBoxSize(assortedBoxItem, subcategories)} flavours
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Select one item from each different flavour for{' '}
                  {categories.find(
                    (category) => category.id === assortedBoxItem.category_id
                  )?.name || 'this category'}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAssortedBoxItem(null);
                  setAssortedSelections({});
                }}
                aria-label="Close assorted box selector"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-purple-50 hover:text-purple-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="my-4 max-h-[55vh] space-y-3 overflow-y-auto">
              {assortedFlavourGroups.length === 0 ? (
                <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                  No in-stock flavours are available for this assorted box.
                </p>
              ) : (
                assortedFlavourGroups.map(({ subcategory, items: flavourItems }) => {
                  const selectedItemId = assortedSelections[subcategory.id]?.id || '';
                  const selectionCount = Object.keys(assortedSelections).length;
                  const boxSize = getAssortedBoxSize(assortedBoxItem, subcategories);
                  return (
                    <label key={subcategory.id} className="block">
                      <span className="mb-1 block text-sm font-semibold text-slate-700">
                        {subcategory.name}
                      </span>
                      <select
                        value={selectedItemId}
                        disabled={!selectedItemId && selectionCount >= boxSize}
                        onChange={(event) => {
                          const selectedItem = flavourItems.find(
                            (item) => String(item.id) === event.target.value
                          );
                          setAssortedSelections((current) => {
                            const next = { ...current };
                            if (selectedItem) next[subcategory.id] = selectedItem;
                            else delete next[subcategory.id];
                            return next;
                          });
                        }}
                        className="w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2.5 text-sm focus:border-purple-600 focus:outline-none"
                      >
                        <option value="">Choose an item type</option>
                        {flavourItems.map((flavourItem) => {
                          const available =
                            Number(flavourItem.stock) -
                            (reservedStockByItemId.get(flavourItem.id) || 0);
                          return (
                            <option
                              key={flavourItem.id}
                              value={flavourItem.id}
                              disabled={available <= 0}
                            >
                              {flavourItem.name} · {Math.max(0, available)} available
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-purple-100 pt-4">
              <span className="text-sm font-semibold text-slate-600">
                {Object.keys(assortedSelections).length} /{' '}
                {getAssortedBoxSize(assortedBoxItem, subcategories)} selected · ₹
                {Number(assortedBoxItem.price).toFixed(2)}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAssortedBoxItem(null);
                    setAssortedSelections({});
                  }}
                  className="rounded-xl border border-purple-200 px-4 py-2 text-sm font-semibold text-purple-900 hover:bg-purple-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={addAssortedBoxToCart}
                  disabled={
                    Object.keys(assortedSelections).length !==
                    getAssortedBoxSize(assortedBoxItem, subcategories)
                  }
                  className="rounded-xl bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  Add assorted box
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ========================================================================
          SEPARATE TAB: ACCEPT ORDER & DUE BILLS
      ======================================================================== */}
      {activeRole === 'orders' && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
          {/* Active Shop Banner */}
          <div className="bg-white border border-purple-200 shadow-xs rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs sm:text-sm font-bold text-purple-950">
                  Active Shop: {currentActiveShop?.name || 'Main Store'}
                </p>
              </div>
            </div>

            <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
              {isAdmin && shops.length > 0 && (
                <select
                  value={activeShopId}
                  onChange={(e) => {
                    setActiveShopId(e.target.value);
                    setCart([]);
                  }}
                  className="w-full min-w-0 max-w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600 sm:w-auto"
                >
                  {distinctShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — Profile: {s.sales_profile_name}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={() => setActiveRole('sales')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F5] hover:bg-purple-50 text-purple-900 border border-purple-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Back to Sales Terminal</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Place Your Cake Order Form + Latest Generated Bill */}
            <div className="lg:col-span-6 space-y-5">
              <form
                onSubmit={handleAcceptOrder}
                className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-purple-100">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-purple-100 text-purple-700">
                      <ClipboardList className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-bold text-purple-950 text-base">
                        {isCakeOrderMode ? 'Place Your Cake Order' : 'Place an Item Order'}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Fields marked * are required. Advance payments generate a live bill automatically.
                      </p>
                    </div>
                  </div>
                </div>
                {ordersSyncError && (
                  <p
                    role="alert"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                  >
                    {ordersSyncError}
                  </p>
                )}

                {/* Order Snapshot Strip */}
                {(() => {
                  const snapCategory =
                    isCakeOrderMode
                      ? orderTypeInput === 'Theme'
                        ? 'Theme Cakes'
                        : 'Cakes'
                      : categories.find((c) => String(c.id) === String(orderCategoryId))?.name ||
                        'Not selected';
                  const snapFlavor =
                    orderCakeFlavorInput === '__CUSTOM__'
                      ? orderCustomFlavorInput.trim() || 'Not selected'
                      : orderCakeFlavorInput || 'Not selected';
                  const snapSize =
                    orderCakeSizeInput === '__CUSTOM__'
                      ? orderCustomSizeInput.trim()
                        ? `${orderCustomSizeInput.trim()} Kg (Custom)`
                        : 'Not selected'
                      : orderCakeSizeInput || 'Not selected';
                  const snapTotal = parseFloat(orderTotalInput) || 0;
                  const snapAdv = parseFloat(orderAdvanceInput) || 0;
                  const snapBal = Math.max(0, snapTotal - snapAdv);
                  return (
                    <div className="bg-[#FAF8F5] border border-purple-100 rounded-xl p-3 space-y-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Order Snapshot
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        {isCakeOrderMode ? (
                          <span
                            className={`px-2.5 py-0.5 rounded-full border ${
                              orderTypeInput === 'Theme'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-purple-50 text-purple-800 border-purple-200'
                            }`}
                          >
                            Type: <strong>{orderTypeInput}</strong>
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full border border-purple-200 bg-purple-50 text-purple-800">
                            Item:{' '}
                            <strong>
                              {isCustomOrderItem
                                ? Number.parseFloat(orderCustomItemSize) > 0
                                  ? `${Number.parseFloat(orderCustomItemSize)} Kg (Custom)`
                                  : 'Custom size'
                                : selectedOrderLineItem?.name || 'Not selected'}
                            </strong>
                          </span>
                        )}
                        <span className="px-2.5 py-0.5 rounded-full bg-white text-purple-900 border border-purple-200">
                          Category: <strong>{snapCategory}</strong>
                        </span>
                        {isCakeOrderMode && (
                          <>
                            <span className="px-2.5 py-0.5 rounded-full bg-white text-slate-700 border border-slate-200">
                              Flavor: <strong>{snapFlavor}</strong>
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-900 border border-purple-200">
                              Size: <strong>{snapSize}</strong>
                            </span>
                          </>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full border ${
                            snapTotal > 0 && snapBal <= 0
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          Balance:{' '}
                          <strong>
                            {snapTotal > 0 && snapBal <= 0
                              ? 'Paid in full'
                              : `₹${snapBal.toFixed(2)}`}
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* ORDER CATEGORY */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-purple-500" />
                    Choose Category *
                  </label>
                  <select
                    required={orderFormCategories.length > 0}
                    value={orderCategoryId}
                    onChange={(e) => {
                      setOrderCategoryId(e.target.value);
                      const nextCategory = categories.find(
                        (category) => String(category.id) === String(e.target.value)
                      );
                      setOrderCakeTypeInput(
                        ['theme cake', 'theme cakes'].includes(
                          (nextCategory?.name || '').trim().toLowerCase()
                        )
                          ? 'Theme'
                          : 'Regular'
                      );
                      setOrderTotalInput('');
                      setOrderLineSubcategoryId('');
                      setOrderLineItemId('');
                      setOrderCustomItemSize('');
                      setOrderCustomItemPrice('');
                      setOrderOtherDescriptionInput('');
                      setOrderLineQuantity('1');
                      setOrderCakeFlavorInput('');
                      setOrderCustomFlavorInput('');
                      setOrderCakeSizeInput('');
                      setOrderCustomSizeInput('');
                    }}
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  >
                    <option value="">-- Choose category --</option>
                    {orderFormCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                {isCakeOrderMode && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Cake Type *
                    </label>
                    <select
                      required
                      value={orderCakeTypeInput}
                      onChange={(e) => setOrderCakeTypeInput(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                    >
                      <option value="Regular">Regular Cake</option>
                      <option value="Theme">Theme Cake</option>
                    </select>
                  </div>
                )}
                {/* CUSTOMER NAME * & ORDER DATE & TIME * */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Customer Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Enter Customer Name"
                      value={orderCustomerNameInput}
                      onChange={(e) => setOrderCustomerNameInput(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Order Date & Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={orderDateTimeInput}
                      onChange={(e) => setOrderDateTimeInput(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-purple-950 focus:outline-none focus:border-purple-600 focus:bg-white"
                    />
                  </div>
                </div>

                {/* CONTACT PHONE NO * */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-purple-500" />
                    Contact Phone No *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="Enter Contact Phone Number"
                    value={orderContactPhoneInput}
                    onChange={(e) => setOrderContactPhoneInput(e.target.value)}
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>

                {isCakeOrderMode ? (
                <>
                {/* CHOOSE CAKE FLAVOR AND SIZE */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Choose Flavor *
                    </label>
                    <select
                      required
                      value={orderCakeFlavorInput}
                      onChange={(e) => {
                        setOrderCakeFlavorInput(e.target.value);
                        if (e.target.value !== '__CUSTOM__') {
                          setOrderCustomFlavorInput('');
                        }
                        setOrderCakeSizeInput('');
                        setOrderCustomSizeInput('');
                      }}
                      className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                    >
                      <option value="">-- Choose flavor --</option>
                      {availableCakeFlavors.map((flav) => (
                        <option key={flav} value={flav}>
                          {flav}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Enter Custom Flavor...</option>
                    </select>
                    {orderCakeFlavorInput === '__CUSTOM__' && (
                      <input
                        type="text"
                        required
                        placeholder="Enter custom flavor"
                        value={orderCustomFlavorInput}
                        onChange={(e) => setOrderCustomFlavorInput(e.target.value)}
                        className="mt-2 w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Cake Size *
                    </label>
                    <select
                      required
                      value={orderCakeSizeInput}
                      onChange={(e) => handleOrderSizeSelect(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                    >
                      <option value="">-- Choose type / size --</option>
                      {orderAvailableSizes.map((sz) => (
                        <option key={sz} value={sz}>
                          {sz}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Add custom size (kg)</option>
                    </select>
                    {orderCakeSizeInput === '__CUSTOM__' && (
                      <div className="mt-2">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Custom weight in kg (Large = 1 kg)
                        </label>
                        <input
                          type="number"
                          required
                          min="0.1"
                          step="0.1"
                          placeholder="e.g. 1.5"
                          value={orderCustomSizeInput}
                          onChange={(e) => {
                            const weight = e.target.value;
                            setOrderCustomSizeInput(weight);
                            const unitPrice = getOrderSizeUnitPrice('__CUSTOM__', weight);
                            setOrderTotalInput(
                              unitPrice > 0
                                ? String(unitPrice * (Number(orderLineQuantity) || 1))
                                : ''
                            );
                          }}
                          className="w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600"
                        />
                        <p className="mt-1 text-[11px] text-slate-500">
                          Price is calculated from this flavor's Large (1 kg) catalog price.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* CAKE DESIGN SPECIFICATIONS */}
                {isCakeOrderMode && (
                  <div className="bg-purple-50/50 border border-purple-200 rounded-2xl p-3.5 space-y-3">
                    <label className="block text-xs font-bold uppercase tracking-wider text-purple-900 mb-1 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                      Design Specifications {isThemeCakeOrder ? '*' : '(Optional)'}
                    </label>
                    <textarea
                      rows={3}
                      required={isThemeCakeOrder}
                      placeholder={
                        isThemeCakeOrder
                          ? 'Specify design, topper specifications, or theme guidelines...'
                          : 'Optional design or preparation details...'
                      }
                      value={orderThemeSpecsInput}
                      onChange={(e) => setOrderThemeSpecsInput(e.target.value)}
                      className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:border-purple-600"
                    />
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-purple-900">
                        Design Reference Image {isThemeCakeOrder ? '*' : '(Optional)'}
                      </label>
                      <div className="flex items-center gap-3">
                        <label className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-dashed border-purple-300 bg-white px-3 py-2 text-xs font-semibold text-purple-800 hover:border-purple-500 cursor-pointer">
                          <ImagePlus className="w-4 h-4" />
                          <span>{orderDesignImageUrl ? 'Change Image' : 'Attach Image'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleOrderDesignImageUpload}
                            className="hidden"
                          />
                        </label>
                        {orderDesignImageUrl && (
                          <div className="flex items-center gap-2">
                            <img
                              src={orderDesignImageUrl}
                              alt="Order design reference"
                              className="h-14 w-14 rounded-lg border border-purple-200 object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setOrderDesignImageUrl('')}
                              className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              Remove
                            </button>
                          </div>
                        )}
                      </div>
                      {isThemeCakeOrder && (
                        <p className="text-[11px] text-slate-500">
                          A design reference image is required for Theme Cakes.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <label className="block w-32 text-xs font-semibold text-slate-600">
                  Quantity
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={orderLineQuantity}
                    onChange={(e) => {
                      const quantity = e.target.value;
                      setOrderLineQuantity(quantity);
                      const unitPrice =
                        orderCakeSizeInput === '__CUSTOM__'
                          ? getOrderSizeUnitPrice('__CUSTOM__', orderCustomSizeInput)
                          : getOrderSizeUnitPrice(orderCakeSizeInput);
                      if (unitPrice > 0) {
                        setOrderTotalInput(String(unitPrice * (Number(quantity) || 1)));
                      }
                    }}
                    className="mt-1 w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm font-bold"
                  />
                </label>

                {/* WISHES WRITTEN ON CAKE (OPTIONAL) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Wishes Written on Cake (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder='e.g., "Happy 10th Birthday Olive!"'
                    value={orderWishesInput}
                    onChange={(e) => setOrderWishesInput(e.target.value)}
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>
                </>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Choose Flavor *
                        <select
                          required={orderLineFlavors.length > 0}
                          value={orderLineSubcategoryId}
                          onChange={(e) => {
                            setOrderLineSubcategoryId(e.target.value);
                            setOrderLineItemId('');
                            setOrderCustomItemSize('');
                            setOrderCustomItemPrice('');
                            setOrderLineQuantity('1');
                            setOrderTotalInput('');
                          }}
                          className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                        >
                          <option value="">
                            {orderLineFlavors.length > 0
                              ? '-- Choose flavor --'
                              : 'No flavors; choose a size below'}
                          </option>
                          {orderLineFlavors.map((subcategory) => (
                            <option key={subcategory.id} value={subcategory.id}>
                              {subcategory.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Type (Quantity / Size) *
                        <select
                          required
                          value={orderLineItemId}
                          onChange={(e) => {
                            const nextItemId = e.target.value;
                            setOrderLineItemId(nextItemId);
                            setOrderCustomItemSize('');
                            setOrderCustomItemPrice('');
                            const nextItem = orderLineCatalogItems.find(
                              (item) => String(item.id) === String(nextItemId)
                            );
                            setOrderTotalInput(
                              nextItem
                                ? String(
                                    (Number(nextItem.price) || 0) *
                                      (Number(orderLineQuantity) || 1)
                                  )
                                : ''
                            );
                          }}
                          className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                        >
                          <option value="">-- Choose type / size --</option>
                          {orderLineCatalogItems.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} · ₹{Number(item.price).toFixed(2)}
                            </option>
                          ))}
                          <option value="__CUSTOM__">+ Add custom size</option>
                        </select>
                      </label>
                    </div>
                    {isCustomOrderItem && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">
                          Custom size weight in kg *
                          <input
                            type="number"
                            min="0.1"
                            step="0.1"
                            required
                            value={orderCustomItemSize}
                            onChange={(e) => {
                              const weight = e.target.value;
                              const calculatedPrice = getOtherCategoryCustomSizePrice(weight);
                              setOrderCustomItemSize(weight);
                              setOrderCustomItemPrice(String(calculatedPrice || ''));
                              setOrderTotalInput(
                                calculatedPrice > 0
                                  ? String(
                                      calculatedPrice * (Number(orderLineQuantity) || 1)
                                    )
                                  : ''
                              );
                            }}
                            className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                            placeholder="e.g. 1.5"
                          />
                        </label>
                        <div className="self-end pb-2 text-sm font-semibold text-slate-700">
                          Calculated price: ₹{Number(orderCustomItemPrice || 0).toFixed(2)}
                          <p className="mt-1 text-[11px] font-normal text-slate-500">
                            Based on this flavor's Large (1 kg) catalog price.
                          </p>
                        </div>
                      </div>
                    )}
                    <label className="block text-xs font-semibold text-slate-600">
                      Description (Optional)
                      <textarea
                        rows={3}
                        value={orderOtherDescriptionInput}
                        onChange={(e) => setOrderOtherDescriptionInput(e.target.value)}
                        placeholder="Add item details or preparation instructions..."
                        className="mt-1 w-full resize-y bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                      />
                    </label>
                    <div className="flex flex-wrap items-end gap-3">
                      <label className="block w-32 text-xs font-semibold text-slate-600">
                        Quantity
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={orderLineQuantity}
                          onChange={(e) => {
                            const quantity = e.target.value;
                            setOrderLineQuantity(quantity);
                            setOrderTotalInput(
                              isCustomOrderItem
                                ? String(
                                    (Number(orderCustomItemPrice) || 0) *
                                      (Number(quantity) || 1)
                                  )
                                : selectedOrderLineItem
                                ? String(
                                    (Number(selectedOrderLineItem.price) || 0) *
                                      (Number(quantity) || 1)
                                  )
                                : ''
                            );
                          }}
                          className="mt-1 w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                        />
                      </label>
                      <div className="pb-2 text-sm font-semibold text-slate-700">
                        Unit price: ₹
                        {Number(
                          isCustomOrderItem
                            ? orderCustomItemPrice
                            : selectedOrderLineItem?.price || 0
                        ).toFixed(2)}
                      </div>
                    </div>
                    {orderLineCatalogItems.length === 0 && (
                      <p className="text-xs text-amber-700">
                        No catalog items are set up for this category yet.
                      </p>
                    )}
                  </div>
                )}

                {/* TOTAL AMOUNT & ADVANCE PAID */}
                <div className="bg-[#FAF8F5] border border-purple-100 rounded-2xl p-3.5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Total Amount (₹) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        placeholder="0.00"
                        value={orderTotalInput}
                        onChange={(e) => setOrderTotalInput(e.target.value)}
                        readOnly={!isCakeOrderMode}
                        className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2.5 text-sm font-bold text-purple-950 focus:outline-none focus:border-purple-600"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Advance Paid (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0.00"
                        value={orderAdvanceInput}
                        onChange={(e) => {
                          setOrderAdvanceInput(e.target.value);
                          setOrderSplitCashAmount('');
                          setOrderSplitUpiAmount('');
                        }}
                        className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2.5 text-sm font-bold text-purple-950 focus:outline-none focus:border-purple-600"
                      />
                    </div>
                  </div>

                  {/* Advance Payment Mode (when Advance > 0) */}
                  {(parseFloat(orderAdvanceInput) || 0) > 0 && (
                    <div className="pt-2.5 border-t border-purple-100 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-600">
                          Advance Payment Mode
                        </span>
                        <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-purple-200/80">
                          {['Cash', 'UPI', 'Split'].map((mode) => (
                            <button
                              key={mode}
                              type="button"
                              onClick={() => setOrderAdvancePaymentMethod(mode)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                                orderAdvancePaymentMethod === mode
                                  ? 'bg-gradient-to-r from-purple-600 to-violet-700 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-purple-900'
                              }`}
                            >
                              {mode === 'Cash' && <Banknote className="w-3 h-3" />}
                              {mode === 'UPI' && <QrCode className="w-3 h-3" />}
                              {mode === 'Split' && <ArrowRightLeft className="w-3 h-3" />}
                              <span>{mode}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {orderAdvancePaymentMethod === 'Split' && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Cash (₹)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={orderSplitCashAmount}
                              onChange={(e) => handleOrderSplitCashChange(e.target.value)}
                              className="w-full bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-600"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              UPI (₹)
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={orderSplitUpiAmount}
                              onChange={(e) => handleOrderSplitUpiChange(e.target.value)}
                              className="w-full bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-600"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Live Balance Summary */}
                  {(parseFloat(orderTotalInput) || 0) > 0 && (
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-purple-100">
                      <span className="text-slate-600 font-medium">
                        Balance Due on{' '}
                        <strong className="text-purple-900">
                          {(orderDateTimeInput || '').split('T')[0] || 'order date'}
                        </strong>
                      </span>
                      <span className="font-extrabold text-purple-900">
                        ₹
                        {Math.max(
                          0,
                          (parseFloat(orderTotalInput) || 0) - (parseFloat(orderAdvanceInput) || 0)
                        ).toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingOrder}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-violet-700 hover:from-purple-500 hover:to-violet-600 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 text-white font-bold text-sm shadow-md shadow-purple-600/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSubmittingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Submitting Order...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {(parseFloat(orderAdvanceInput) || 0) > 0
                          ? 'Submit Order & Generate Advance Bill'
                          : 'Submit Order'}
                      </span>
                    </>
                  )}
                </button>
              </form>

              {/* Latest Generated Bill (Advance or Due Settlement) */}
              {latestGeneratedBill && (
                <div className="bg-gradient-to-b from-purple-50 to-white border border-purple-300 rounded-2xl p-5 shadow-md">
                  <div className="flex items-center justify-between mb-3">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-purple-600 text-white">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Live Bill Generated
                    </span>
                    <span className="text-xs font-mono font-semibold text-purple-800">
                      {latestGeneratedBill.bill_number}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 mb-3 pb-3 border-b border-purple-100 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span>Timestamp:</span>
                      <span className="font-mono font-medium text-purple-900">
                        {new Date(latestGeneratedBill.created_at).toLocaleString()}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Payment Mode:</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-100 text-purple-900 font-semibold">
                        {latestGeneratedBill.payment_method === 'Split'
                          ? `Split (Cash: ₹${Number(latestGeneratedBill.cash_amount || 0).toFixed(2)}, UPI: ₹${Number(latestGeneratedBill.upi_amount || 0).toFixed(2)})`
                          : latestGeneratedBill.payment_method || 'Cash'}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2 mb-3">
                    {latestGeneratedBill.items?.map((li, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 text-sm text-slate-700">
                        <span className="truncate">
                          {li.item_name}
                          {li.subcategory_name ? ` (${li.subcategory_name})` : ''}
                        </span>
                        <span className="font-bold shrink-0">₹{Number(li.subtotal).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2.5 border-t border-purple-100 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-800">Total Settled</span>
                    <span className="text-xl font-extrabold text-purple-700">
                      ₹{Number(latestGeneratedBill.total_amount).toFixed(2)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: View Due Bills & Collect Balance */}
            <div className="lg:col-span-6 bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-purple-100">
                <div>
                  <h2 className="font-bold text-purple-950 text-base flex items-center gap-2">
                    <Receipt className="w-5 h-5 text-purple-600" />
                    Due Bills & Orders
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {canSelectDueOrderDate ? (
                      <>
                        <strong className="text-purple-900">
                          {dueOrdersForView.length} orders
                        </strong>{' '}
                        for {formatLongDate(dueOrdersDate)} (including settled and upcoming).
                        {dueOrdersForViewPending.length > 0 && (
                          <>
                            {' '}Outstanding: ₹{dueOrdersForViewOutstanding.toFixed(2)}
                          </>
                        )}
                      </>
                    ) : shopOrdersSummary.dueToday.length > 0 ? (
                      <>
                        <strong className="text-amber-700">
                          {shopOrdersSummary.dueToday.length} due today
                        </strong>{' '}
                        (₹{shopOrdersSummary.totalDueTodayAmount.toFixed(2)})
                      </>
                    ) : (
                      'No pending balances due today'
                    )}
                  </p>
                </div>

                {canSelectDueOrderDate && (
                  <label className="inline-flex items-center gap-2 rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2">
                    <Calendar className="h-3.5 w-3.5 text-purple-600" />
                    <span className="sr-only">Orders due date</span>
                    <input
                      type="date"
                      aria-label="Orders due date"
                      value={dueOrdersDate}
                      onChange={(event) => setDueOrdersDate(event.target.value)}
                      className="min-w-0 bg-transparent text-xs font-semibold text-purple-950 focus:outline-none"
                    />
                  </label>
                )}
              </div>

              {dueOrdersForView.length === 0 ? (
                <div className="text-center py-10 bg-[#FAF8F5] rounded-xl border border-dashed border-purple-200">
                  <Clock className="w-8 h-8 text-purple-300 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-600">
                    {canSelectDueOrderDate
                      ? `No orders scheduled for ${formatLongDate(dueOrdersDate)}.`
                      : 'No orders due today for this shop.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                  {dueOrdersForView.map((order) => {
                    const orderShopId = order.shop_id || activeShopId || null;
                    const orderCategoryName = order.order_ref?.match(/\[([^\]]+)\]/)?.[1];
                    const orderStockCandidates =
                      (order.order_type || 'Regular') === 'Regular'
                        ? items
                            .filter((item) => {
                              if (
                                (item.name || '').trim().toLowerCase() !==
                                (order.cake_size || '').trim().toLowerCase()
                              ) {
                                return false;
                              }
                              if (!isItemAvailableAtShop(item, orderShopId)) return false;
                              if (
                                orderCategoryName &&
                                (categories.find(
                                  (category) =>
                                    String(category.id) === String(item.category_id)
                                )?.name || '').toLowerCase() !== orderCategoryName.toLowerCase()
                              ) {
                                return false;
                              }
                              const subcategory = subcategories.find(
                                (entry) =>
                                  String(entry.id) === String(item.subcategory_id)
                              );
                              return (
                                (subcategory?.name || '').trim().toLowerCase() ===
                                (order.cake_flavor || '').trim().toLowerCase()
                              );
                            })
                            .map((item) => {
                              const categoryName =
                                categories.find(
                                  (category) =>
                                    String(category.id) === String(item.category_id)
                                )?.name || 'Uncategorized';
                              const allocation = orderShopId
                                ? shopStocks.find(
                                    (stock) =>
                                      String(stock.shop_id) === String(orderShopId) &&
                                      String(stock.item_id) === String(item.id)
                                  )
                                : null;
                              return {
                                id: item.id,
                                name: `${categoryName} · ${item.name}`,
                                stock: orderShopId
                                  ? Number(allocation?.stock) || 0
                                  : Number(item.stock) || 0
                              };
                            })
                        : [];
                    if (order.status !== 'Settled' && Number(order.balance_due) > 0) {
                      return (
                        <DueOrderBillRow
                          key={order.id}
                          order={order}
                          todayStr={shopOrdersSummary.todayStr}
                          onSettle={handleSettleOrderDue}
                          stockCandidates={orderStockCandidates}
                        />
                      );
                    }

                    return (
                      <div
                        key={order.id}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">
                              {order.customer_name || order.order_ref}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              Settled
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            {order.cake_flavor
                              ? `${order.cake_flavor} • ${order.cake_size || ''}`
                              : order.order_ref}{' '}
                            • Order Date: <strong className="text-slate-800">{order.order_date}</strong>
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                            Total Paid
                          </span>
                          <span className="text-sm font-extrabold text-emerald-800">
                            ₹{Number(order.total_amount).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      {/* ========================================================================
          ROLE 2: ADMIN & SHOP-ADMIN PANEL
      ======================================================================== */}
      {activeRole === 'admin' && isAdminAuthenticated && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
          {/* Admin Sub-Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-purple-100 shadow-xs p-2 sm:p-4 rounded-2xl">
            <div className="admin-tab-scroll w-full sm:w-auto">
              <button
                onClick={() => setAdminTab('analytics')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  adminTab === 'analytics'
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                {isShopAdmin ? 'My Shop Sales & Expenses' : 'Analytics'}
              </button>

              <button
                onClick={() => setAdminTab('orders-dashboard')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  adminTab === 'orders-dashboard'
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                }`}
              >
                <ClipboardList className="w-4 h-4" />
                <span>Orders Dashboard</span>
                {adminOrdersDashboardData.targetDateOrders.length > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      adminTab === 'orders-dashboard'
                        ? 'bg-white text-purple-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {adminOrdersDashboardData.targetDateOrders.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setAdminTab('item-orders')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  adminTab === 'item-orders'
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                }`}
              >
                <Package className="w-4 h-4" />
                <span>Other Item Orders</span>
                {otherOrdersDashboardData.length > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      adminTab === 'item-orders'
                        ? 'bg-white text-purple-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    {otherOrdersDashboardData.length}
                  </span>
                )}
              </button>

              <button
                onClick={() => setAdminTab('bills')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  adminTab === 'bills'
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                }`}
              >
                <Receipt className="w-4 h-4" />
                Generated Bills
              </button>

              <button
                onClick={() => setAdminTab('shops')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  adminTab === 'shops'
                    ? 'bg-purple-700 text-white shadow-sm'
                    : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                }`}
              >
                <Package className="w-4 h-4" />
                <span>Stock & Alerts</span>
                {unifiedStockData.totalAlertCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      adminTab === 'shops'
                        ? 'bg-white text-purple-800'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {unifiedStockData.totalAlertCount}
                  </span>
                )}
              </button>

              {isSuperAdmin && (
                <button
                  onClick={() => setAdminTab('inventory')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                    adminTab === 'inventory'
                      ? 'bg-purple-700 text-white shadow-sm'
                      : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  Menu Editor
                </button>
              )}
              {(isAdmin || isShopAdmin) && (
                <button
                  onClick={() => setAdminTab('reports')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                    adminTab === 'reports'
                      ? 'bg-purple-700 text-white shadow-sm'
                      : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                  }`}
                >
                  <Printer className="w-4 h-4" />
                  Print Reports
                </button>
              )}
              {isAdmin && (
                <button
                  onClick={() => setAdminTab('users')}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                    adminTab === 'users'
                      ? 'bg-purple-700 text-white shadow-sm'
                      : 'bg-[#FAF8F5] text-slate-600 hover:text-purple-900 border border-purple-100'
                  }`}
                >
                  <Users className="w-4 h-4" />
                  Manage Users/Shops
                </button>
              )}
            </div>

            {isAdmin && adminTab === 'analytics' && shops.length > 0 && (
              <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
                <span className="text-xs font-semibold text-slate-500">Filter Shop:</span>
                <select
                  value={adminSelectedShopFilter}
                  onChange={(e) => setAdminSelectedShopFilter(e.target.value)}
                  className="w-full min-w-0 max-w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600 sm:w-auto"
                >
                  <option value="ALL">All Shops (Total Combined)</option>
                  {distinctShops.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.sales_profile_name})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* ADMIN TAB 1: DAILY & WEEKLY SALES + SHOP-WISE & CATEGORY ANALYTICS */}
          {adminTab === 'analytics' && (
            <div className="space-y-6">
              {/* Period Toggle & Summary KPI Cards */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-purple-950">
                    {isShopAdmin
                      ? `${currentActiveShop?.name || 'Shop'} — My Shop Sales & Expense Dashboard`
                      : adminSelectedShopFilter === 'ALL'
                      ? 'All Shops — Total Sales Overview'
                      : `${
                          shops.find((s) => s.id === adminSelectedShopFilter)?.name || 'Shop'
                        } — Shop Sales & Expense Analytics`}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {salesReportPeriod === 'daily'
                      ? `Sales breakdown for ${analyticsDate || 'today'}`
                      : salesReportPeriod === 'weekly'
                      ? `7-day sales overview ending ${analyticsDate || 'today'}`
                      : `Sales overview from ${analyticsStartDate} to ${analyticsEndDate}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 self-start">
                  {salesReportPeriod === 'custom' ? (
                    <>
                      <label className="flex items-center gap-1.5 bg-white border border-purple-200 rounded-xl px-3 py-2 shadow-xs">
                        <Calendar className="w-4 h-4 text-purple-600" />
                        <span className="text-xs font-semibold text-slate-500">From</span>
                        <input
                          type="date"
                          aria-label="Analytics start date"
                          value={analyticsStartDate}
                          max={analyticsEndDate}
                          onChange={(e) => setAnalyticsStartDate(e.target.value)}
                          className="min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-purple-950 focus:outline-none"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 bg-white border border-purple-200 rounded-xl px-3 py-2 shadow-xs">
                        <Calendar className="w-4 h-4 text-purple-600" />
                        <span className="text-xs font-semibold text-slate-500">To</span>
                        <input
                          type="date"
                          aria-label="Analytics end date"
                          value={analyticsEndDate}
                          min={analyticsStartDate}
                          onChange={(e) => setAnalyticsEndDate(e.target.value)}
                          className="min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-purple-950 focus:outline-none"
                        />
                      </label>
                    </>
                  ) : (
                    <label className="flex items-center gap-1.5 bg-white border border-purple-200 rounded-xl px-3 py-2 shadow-xs">
                      <Calendar className="w-4 h-4 text-purple-600" />
                      <input
                        type="date"
                        aria-label="Analytics date"
                        value={analyticsDate}
                        onChange={(e) => setAnalyticsDate(e.target.value)}
                        className="bg-transparent text-xs sm:text-sm font-semibold text-purple-950 focus:outline-none"
                      />
                    </label>
                  )}

                  <div className="inline-flex bg-white p-1 rounded-xl border border-purple-100 shadow-xs">
                    <button
                      onClick={() => setSalesReportPeriod('daily')}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                        salesReportPeriod === 'daily'
                          ? 'bg-purple-700 text-white'
                          : 'text-slate-600 hover:text-purple-900'
                      }`}
                    >
                      <Calendar className="w-4 h-4" />
                      Daily View
                    </button>
                    <button
                      onClick={() => setSalesReportPeriod('weekly')}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                        salesReportPeriod === 'weekly'
                          ? 'bg-purple-700 text-white'
                          : 'text-slate-600 hover:text-purple-900'
                      }`}
                    >
                      <TrendingUp className="w-4 h-4" />
                      Last 7 Days
                    </button>
                    <button
                      onClick={() => setSalesReportPeriod('custom')}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all ${
                        salesReportPeriod === 'custom'
                          ? 'bg-purple-700 text-white'
                          : 'text-slate-600 hover:text-purple-900'
                      }`}
                    >
                      Custom Period
                    </button>
                  </div>
                </div>
              </div>

              {analyticsError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                >
                  {analyticsError}
                </div>
              )}
              {analyticsLoading && (
                <p role="status" className="text-xs font-medium text-slate-500">
                  Updating analytics…
                </p>
              )}

              {/* Top Summary Cards */}
              <div
                className={`grid grid-cols-1 ${
                  isAllShopsAnalyticsSelected ? 'md:grid-cols-1' : 'md:grid-cols-3'
                } gap-4`}
              >
                <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {isShopAdmin
                      ? 'My Shop Total Sales'
                      : isAllShopsAnalyticsSelected
                      ? 'Total Sales (All Shops)'
                      : 'Selected Shop Sales'}
                  </span>
                  <div className="text-2xl sm:text-3xl font-extrabold text-purple-950 mt-2">
                    ₹{analyticsData.grandTotalSales.toFixed(2)}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {analyticsData.filteredBillCount} bills generated in the selected period
                  </p>
                  <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2.5 border-t border-purple-50 text-xs font-semibold">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-purple-100 text-purple-900">
                      <Banknote className="w-3.5 h-3.5 text-purple-600" />
                      Cash: ₹{analyticsData.totalCashSales.toFixed(2)}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FAF8F5] border border-purple-100 text-purple-900">
                      <QrCode className="w-3.5 h-3.5 text-purple-600" />
                      UPI: ₹{analyticsData.totalUpiSales.toFixed(2)}
                    </span>
                  </div>
                </div>

                {!isAllShopsAnalyticsSelected && (
                  <>
                    <div className="bg-purple-50 border border-purple-300 shadow-xs rounded-2xl p-5">
                      <span className="text-xs font-bold uppercase tracking-wider text-purple-800 flex items-center gap-1.5">
                        <Percent className="w-3.5 h-3.5" />
                        Highlighted Expense
                      </span>
                      <div className="text-2xl sm:text-3xl font-extrabold text-purple-700 mt-2">
                        ₹{analyticsData.grandTotalExpense.toFixed(2)}
                      </div>
                      <p className="text-xs text-purple-700/80 mt-1">
                        Expense deductions
                      </p>
                    </div>

                    <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Net Revenue
                      </span>
                      <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
                        ₹{analyticsData.grandNetRevenue.toFixed(2)}
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        Gross Sales minus Expenses
                      </p>
                    </div>
                  </>
                )}
              </div>

              <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-3">
                <div>
                  <h3 className="font-bold text-purple-950 text-base">Sales by Channel</h3>
                  <p className="text-xs text-slate-500">
                    Totals for the selected date range and shop filter.
                  </p>
                </div>
                <div
                  className={`grid grid-cols-1 ${
                    isAdmin ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
                  } gap-3`}
                >
                  {isAdmin && (
                    <div className="rounded-xl border border-purple-200 bg-purple-50 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wider text-purple-700">
                        Online Total
                      </p>
                      <p className="mt-1 text-xl font-extrabold text-purple-950">
                        ₹{analyticsData.totalOnlineSales.toFixed(2)}
                      </p>
                      <p className="mt-1 text-xs text-purple-700">
                        Zomato, Swiggy, and other online bills
                      </p>
                    </div>
                  )}
                  {analyticsData.channelRows.map((channel) => (
                    <div
                      key={channel.id}
                      className="rounded-xl border border-purple-100 bg-[#FAF8F5] p-4"
                    >
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        {channel.label}
                      </p>
                      <p className="mt-1 text-xl font-extrabold text-purple-950">
                        ₹{channel.totalSales.toFixed(2)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {channel.billCount} {channel.billCount === 1 ? 'bill' : 'bills'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-purple-100 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-purple-950 text-base">Sales by Shop and Category</h3>
                    <p className="text-xs text-slate-500">
                      Charts use their own date range; summary cards retain the selected reporting period.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-2 rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
                      <span>Chart range</span>
                      <select
                        aria-label="Sales chart date range"
                        value={analyticsTrendPeriod}
                        onChange={(event) => setAnalyticsTrendPeriod(event.target.value)}
                        className="bg-transparent font-semibold text-purple-950 focus:outline-none"
                      >
                        <option value="today">Selected day</option>
                        <option value="7">Last 7 days</option>
                        <option value="30">Last 30 days</option>
                        <option value="90">Last 90 days</option>
                        <option value="365">Last 365 days</option>
                        <option value="custom">Custom range</option>
                      </select>
                    </label>
                    {analyticsTrendPeriod === 'custom' && (
                      <>
                        <input
                          type="date"
                          aria-label="Sales chart start date"
                          value={analyticsTrendStartDate}
                          max={analyticsTrendEndDate}
                          onChange={(event) => setAnalyticsTrendStartDate(event.target.value)}
                          className="rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-purple-950"
                        />
                        <input
                          type="date"
                          aria-label="Sales chart end date"
                          value={analyticsTrendEndDate}
                          min={analyticsTrendStartDate}
                          onChange={(event) => setAnalyticsTrendEndDate(event.target.value)}
                          className="rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-purple-950"
                        />
                      </>
                    )}
                    <label className="flex items-center gap-2 rounded-xl border border-purple-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
                      <span>View by</span>
                      <select
                        aria-label="Sales chart time grouping"
                        value={requestedAnalyticsTrendGranularity}
                        onChange={(event) => setAnalyticsTrendGranularity(event.target.value)}
                        className="bg-transparent font-semibold text-purple-950 focus:outline-none"
                      >
                        <option value="auto">Auto</option>
                        <option value="hourly" disabled={!isSingleDayTrendRange}>
                          Hourly (single day)
                        </option>
                        <option value="daily">Daily</option>
                        <option value="monthly">Monthly</option>
                        <option value="yearly">Yearly</option>
                      </select>
                    </label>
                  </div>
                </div>
                {analyticsTrendLoading && (
                  <p role="status" className="text-xs font-medium text-slate-500">
                    Updating sales charts…
                  </p>
                )}
                {analyticsTrendError && (
                  <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    {analyticsTrendError}
                  </p>
                )}
                <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                  <ShopSalesTrendChart
                    rows={analyticsTrendData.shopTrendRows}
                    buckets={analyticsTrendBuckets}
                    granularity={activeAnalyticsTrendGranularity}
                  />
                  <CategorySalesPieChart rows={analyticsTrendData.categoryTrendRows} />
                </div>
              </div>

              {/* Super Admin: Shop-Wise Sales & Total Combined Sales Summary Table */}
              {isAdmin && shops.length > 0 && (
                <div className="bg-white border border-purple-100 shadow-xs rounded-2xl overflow-hidden">
                  <div className="p-5 border-b border-purple-100 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-purple-950 text-base">
                        Sales Overview
                      </h3>
                      <p className="text-xs text-slate-500">
                        View each shop's sales & combined grand total from all shops.
                      </p>
                    </div>
                    <span className="max-w-full break-words px-3 py-1 rounded-xl bg-purple-100 text-purple-900 text-xs font-bold">
                      All Shops Combined: ₹{analyticsData.allShopsCombinedSales.toFixed(2)}
                    </span>
                  </div>
                  <div>
                    <table className="responsive-stack-table w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#FAF8F5] border-b border-purple-100 text-xs uppercase tracking-wider text-slate-500">
                          <th className="py-3.5 px-5">Shop Name</th>
                          <th className="py-3.5 px-4">Assigned Sales Profile</th>
                          <th className="py-3.5 px-4 text-right">Bills Count</th>
                          <th className="py-3.5 px-4 text-right">Cash (₹)</th>
                          <th className="py-3.5 px-4 text-right">UPI (₹)</th>
                          <th className="py-3.5 px-5 text-right">Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-purple-50 text-sm">
                        {analyticsData.shopRows.map((sr) => (
                          <tr key={sr.shopId} className="hover:bg-[#FAF8F5]/80">
                            <td data-label="Shop Name" className="py-3.5 px-5 font-semibold text-slate-900">
                              {sr.shopName}
                              {sr.location && (
                                <span className="block text-xs font-normal text-slate-400">
                                  {sr.location}
                                </span>
                              )}
                            </td>
                            <td data-label="Assigned Sales Profile" className="py-3.5 px-4">
                              <span className="px-2.5 py-1 rounded-md bg-purple-100 text-purple-800 text-xs font-semibold">
                                {sr.salesProfileName}
                              </span>
                            </td>
                            <td data-label="Bills Count" className="py-3.5 px-4 text-right text-slate-600">
                              {sr.billCount}
                            </td>
                            <td data-label="Cash (₹)" className="py-3.5 px-4 text-right font-medium text-slate-700">
                              ₹{sr.cashSales.toFixed(2)}
                            </td>
                            <td data-label="UPI (₹)" className="py-3.5 px-4 text-right font-medium text-slate-700">
                              ₹{sr.upiSales.toFixed(2)}
                            </td>
                            <td data-label="Amount (₹)" className="py-3.5 px-5 text-right font-bold text-purple-950">
                              ₹{sr.totalSales.toFixed(2)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-purple-50/90 font-bold text-purple-950 border-t-2 border-purple-200">
                          <td data-label="Total Sales" className="py-3.5 px-5" colSpan={2}>
                            Total Sales From All Shops ({analyticsData.shopRows.length} Shops)
                          </td>
                          <td data-label="Bills Count" className="py-3.5 px-4 text-right">
                            {analyticsData.shopRows.reduce((s, r) => s + r.billCount, 0)}
                          </td>
                          <td data-label="Cash (₹)" className="py-3.5 px-4 text-right text-purple-900">
                            ₹{analyticsData.allShopsCombinedCash.toFixed(2)}
                          </td>
                          <td data-label="UPI (₹)" className="py-3.5 px-4 text-right text-purple-900">
                            ₹{analyticsData.allShopsCombinedUpi.toFixed(2)}
                          </td>
                          <td data-label="Amount (₹)" className="py-3.5 px-5 text-right text-base text-purple-800">
                            ₹{analyticsData.allShopsCombinedSales.toFixed(2)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Category Breakdown Table */}
              <div className="bg-white border border-purple-100 shadow-xs rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-purple-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-purple-950 text-base">
                      Category-Wise Sales
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Order payments are assigned to their category on the bill date; totals and
                      expenses use the amount received.
                    </p>
                  </div>
                </div>

                <div>
                  <table className="responsive-stack-table w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8F5] border-b border-purple-100 text-xs uppercase tracking-wider text-slate-500">
                        <th className="py-3.5 px-5">Category</th>
                        <th className="py-3.5 px-4 text-right">Units Sold</th>
                        <th className="py-3.5 px-4 text-right">Total Category Value</th>
                        {!isAllShopsAnalyticsSelected && (
                          <>
                            <th className="py-3.5 px-4 text-center">Expense %</th>
                            <th className="py-3.5 px-5 text-right bg-purple-100/70 text-purple-900">
                              Highlighted Expense Amount
                            </th>
                            <th className="py-3.5 px-5 text-right">Net Balance</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-purple-50 text-sm">
                      {analyticsData.categoryRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={isAllShopsAnalyticsSelected ? 3 : 6}
                            className="py-8 text-center text-slate-400 text-xs"
                          >
                            No categories or sales recorded yet.
                          </td>
                        </tr>
                      ) : (
                        analyticsData.categoryRows.map((row) => (
                          <tr key={row.categoryName} className="hover:bg-[#FAF8F5]/80">
                            <td data-label="Category" className="py-4 px-5 font-semibold text-slate-900">
                              {row.categoryName}
                            </td>
                            <td data-label="Units Sold" className="py-4 px-4 text-right text-slate-600">
                              {row.unitsSold}
                            </td>
                            <td data-label="Total Category Sale" className="py-4 px-4 text-right font-bold text-slate-900">
                              ₹{row.totalSales.toFixed(2)}
                            </td>
                            {!isAllShopsAnalyticsSelected && (
                              <>
                                <td data-label="Expense %" className="py-4 px-4">
                                  {row.categoryId && (isAdmin || isShopAdmin) ? (
                                    <div className="flex items-center justify-center gap-1">
                                      <input
                                        type="number"
                                        step="0.5"
                                        min="0"
                                        max="100"
                                        value={row.expensePercentage}
                                        onChange={(e) =>
                                          handleUpdateCategoryExpense(
                                            row.categoryId,
                                            e.target.value,
                                            effectiveAnalyticsShopId
                                          )
                                        }
                                        className="w-20 bg-[#FAF8F5] border border-purple-200 rounded-lg px-2.5 py-1 text-center text-sm font-bold text-purple-800 focus:outline-none focus:border-purple-600 focus:bg-white"
                                      />
                                      <span className="text-slate-400 text-xs">%</span>
                                    </div>
                                  ) : (
                                    <span className="text-slate-700 font-semibold text-xs block text-center">
                                      {row.expensePercentage}%
                                    </span>
                                  )}
                                </td>
                                <td data-label="Highlighted Expense Amount" className="py-4 px-5 text-right bg-purple-50/90 border-x border-purple-200/70">
                                  <span className="inline-flex items-center px-3 py-1 rounded-lg bg-purple-600 text-white font-bold shadow-xs">
                                    ₹{row.expenseAmount.toFixed(2)}
                                  </span>
                                </td>
                                <td data-label="Net Balance" className="py-4 px-5 text-right font-semibold text-slate-800">
                                  ₹{row.netAfterExpense.toFixed(2)}
                                </td>
                              </>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ADMIN TAB: ORDERS DASHBOARD (SCHEDULED CAKES BY DATE + SIZE BREAKDOWN) */}
          {adminTab === 'orders-dashboard' && (
            <div className="space-y-6">
              {/* Top Header Card */}
              <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-purple-950 flex items-center gap-2">
                    <ClipboardList className="w-5 h-5 text-purple-600" />
                    Cake Orders Dashboard
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Viewing Cakes and Theme Cakes scheduled for the selected date.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {/* Shop Filter (Super Admin) */}
                  {isAdmin && shops.length > 0 && (
                    <div className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-purple-700 mb-0.5">
                        Shop
                      </span>
                      <select
                        value={adminOrdersShopFilter}
                        onChange={(e) => setAdminOrdersShopFilter(e.target.value)}
                        className="bg-transparent text-xs font-bold text-purple-950 focus:outline-none"
                      >
                        <option value="ALL">All Shops</option>
                        {distinctShops.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Select Delivery Date */}
                  <div className="bg-purple-50/70 border border-purple-200 rounded-xl px-3.5 py-2">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-purple-700 mb-0.5 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Select Delivery Date
                    </span>
                    <input
                      type="date"
                      value={adminOrdersDate}
                      onChange={(e) => setAdminOrdersDate(e.target.value)}
                      className="bg-white border border-purple-200 rounded-lg px-2.5 py-1 text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-600"
                    />
                  </div>

                  {/* Target Date Orders KPI */}
                  <div className="bg-rose-50/70 border border-rose-200 rounded-xl px-4 py-2 text-center min-w-[120px]">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-rose-700">
                      Target Date Orders
                    </span>
                    <span className="text-2xl font-extrabold text-rose-700">
                      {adminOrdersDashboardData.targetDateOrders.length}
                    </span>
                  </div>

                  {/* All-Time Orders KPI */}
                  <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-4 py-2 text-center min-w-[120px]">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-800">
                      All-Time Orders
                    </span>
                    <span className="text-2xl font-extrabold text-amber-800">
                      {adminOrdersDashboardData.allTimeCount}
                    </span>
                  </div>
                </div>
              </div>

              {ordersToPrint.length > 0 && (
                <div className="print-order-receipt">
                  {ordersToPrint.map((order, orderIndex) => (
                    <article
                      key={order.id || `${order.order_ref}-${orderIndex}`}
                      className="print-order-copy space-y-3"
                    >
                      <div className="border-b-2 border-slate-900 pb-3">
                        <h1 className="text-2xl font-bold">Order Details</h1>
                        <p className="mt-1 text-sm">
                          Order date: {order.order_date || '—'}
                          {order.order_time ? ` · ${formatTime12Hour(order.order_time)}` : ''}
                        </p>
                      </div>
                      <div className="grid grid-cols-2 gap-3 border-b border-slate-400 py-3 text-sm">
                        <p><strong>Customer:</strong> {order.customer_name || '—'}</p>
                        <p><strong>Phone:</strong> {order.contact_phone || '—'}</p>
                        <p>
                          <strong>Shop:</strong>{' '}
                          {shops.find((shop) => String(shop.id) === String(order.shop_id))?.name ||
                            'Unassigned shop'}
                        </p>
                        <p><strong>Status:</strong> {order.status || 'Pending'}</p>
                      </div>
                      <div className="space-y-3 py-3">
                        {getOrderItems(order)
                          .filter((line) => isCakeCategoryName(line.categoryName))
                          .map((line, index) => (
                            <div
                              key={`${line.itemName}-${index}`}
                              className="break-inside-avoid border-b border-slate-300 pb-3"
                            >
                              <h2 className="text-lg font-bold">
                                {line.flavor || line.itemName} · {line.categoryName}
                              </h2>
                              <p className="text-sm">
                                Type: {line.type || 'Regular'} · Size: {line.size || '—'} · Qty:{' '}
                                {line.quantity || 1}
                              </p>
                              {line.themeSpecs && (
                                <p className="mt-1 text-sm">
                                  <strong>Design:</strong> {line.themeSpecs}
                                </p>
                              )}
                              {line.designImageUrl && (
                                <img
                                  src={line.designImageUrl}
                                  alt="Cake design reference"
                                  className="mt-2 h-24 w-24 rounded-lg border border-slate-400 object-contain"
                                />
                              )}
                              {line.wishes && (
                                <p className="mt-1 text-sm">
                                  <strong>Writing:</strong> {line.wishes}
                                </p>
                              )}
                            </div>
                          ))}
                      </div>
                      <div className="space-y-1 border-t-2 border-slate-900 pt-3 text-right text-sm">
                        <p><strong>Total:</strong> ₹{Number(order.total_amount || 0).toFixed(2)}</p>
                        <p>
                          <strong>Paid:</strong> ₹
                          {(order.status === 'Settled'
                            ? Number(order.total_amount) || 0
                            : Number(order.advance_paid) || 0
                          ).toFixed(2)}
                        </p>
                        <p><strong>Due:</strong> ₹{Number(order.balance_due || 0).toFixed(2)}</p>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {/* Scheduled Cakes Table */}
              <div className="bg-white border border-purple-100 shadow-xs rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-purple-100 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold text-purple-950 text-base flex items-center gap-2">
                    <Clock className="w-4 h-4 text-purple-600" />
                    Scheduled Cakes for {formatLongDate(adminOrdersDate)}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handlePrintOrders(adminOrdersDashboardData.targetDateOrders)
                      }
                      disabled={adminOrdersDashboardData.targetDateOrders.length === 0}
                      className="no-print inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3 py-2 text-xs font-semibold text-white hover:bg-purple-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Print All Orders
                    </button>
                    <span className="text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1 rounded-full">
                      {adminOrdersDashboardData.targetDateOrders.length}{' '}
                      {adminOrdersDashboardData.targetDateOrders.length === 1 ? 'order' : 'orders'}
                    </span>
                  </div>
                </div>

                {adminOrdersDashboardData.targetDateOrders.length === 0 ? (
                  <div className="text-center py-12 px-4">
                    <ClipboardList className="w-10 h-10 text-purple-300 mx-auto mb-2" />
                    <p className="text-sm font-bold text-purple-950">
                      No cakes scheduled for {formatLongDate(adminOrdersDate)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Select another delivery date above to view scheduled orders.
                    </p>
                  </div>
                ) : (
                  <div>
                    <table className="responsive-stack-table w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-[#FAF8F5] border-b border-purple-100 text-[11px] uppercase tracking-wider text-slate-500">
                          <th className="py-3.5 px-4">Due Time</th>
                          <th className="py-3.5 px-4">Cake Details</th>
                          <th className="py-3.5 px-4">Writing</th>
                          <th className="py-3.5 px-4">Shop / Customer</th>
                          <th className="py-3.5 px-4">Contact Phone</th>
                          <th className="py-3.5 px-4 text-right">Amount (Total / Paid / Due)</th>
                          <th className="py-3.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-purple-50 text-sm">
                        {adminOrdersDashboardData.targetDateOrders.map((order) => {
                          const orderShop = shops.find((s) => String(s.id) === String(order.shop_id));
                          const cakeOrderItems = getOrderItems(order).filter((line) =>
                            isCakeCategoryName(line.categoryName)
                          );
                          const paidAmt =
                            order.status === 'Settled'
                              ? Number(order.total_amount) || 0
                              : Number(order.advance_paid) || 0;
                          const dueAmt =
                            order.status === 'Settled'
                              ? 0
                              : Number(order.balance_due) || 0;

                          return (
                            <tr key={order.id} className="hover:bg-[#FAF8F5]/80 align-top">
                              <td data-label="Due Time" className="py-3.5 px-4 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-100 text-purple-900 text-xs font-bold">
                                  <Clock className="w-3 h-3" />
                                  {formatTime12Hour(order.order_time)}
                                </span>
                              </td>

                              <td data-label="Cake Details" className="py-3.5 px-4 min-w-[210px]">
                                <div className="space-y-2">
                                  {cakeOrderItems.map((line, index) => {
                                    const isThemeLine =
                                      line.type === 'Theme' ||
                                      line.categoryName?.trim().toLowerCase() === 'theme cakes';
                                    return (
                                      <div
                                        key={`${line.itemName}-${index}`}
                                        className="rounded-lg bg-[#FAF8F5] p-2"
                                      >
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-bold text-slate-900">
                                            {line.flavor || line.itemName}
                                          </span>
                                          <span className="rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                                            {line.categoryName}
                                          </span>
                                          <span
                                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                                              isThemeLine
                                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                                : 'border-purple-200 bg-purple-50 text-purple-800'
                                            }`}
                                          >
                                            {isThemeLine ? 'Theme' : 'Regular'}
                                          </span>
                                        </div>
                                        <p className="mt-0.5 text-xs text-slate-500">
                                          {line.size ? `Size: ${line.size} · ` : ''}
                                          Qty: {line.quantity || 1}
                                        </p>
                                        {line.themeSpecs && (
                                          <p className="mt-1 rounded-lg border border-purple-100 bg-purple-50/70 px-2 py-1 text-xs text-purple-900">
                                            <span className="font-bold">Design:</span>{' '}
                                            {line.themeSpecs}
                                          </p>
                                        )}
                                        {line.designImageUrl && (
                                          <img
                                            src={line.designImageUrl}
                                            alt="Cake design reference"
                                            className="mt-2 h-24 w-24 rounded-lg border border-purple-200 object-cover"
                                          />
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </td>

                              <td data-label="Writing" className="py-3.5 px-4 max-w-[180px]">
                                {cakeOrderItems.some((line) => line.wishes) ? (
                                  <div className="space-y-1.5">
                                    {cakeOrderItems
                                      .filter((line) => line.wishes)
                                      .map((line, index) => (
                                        <div
                                          key={`${line.itemName}-wish-${index}`}
                                          className="rounded-xl border border-amber-200 bg-amber-50/80 px-2.5 py-1.5 text-xs text-amber-950"
                                        >
                                          <span className="block text-[9px] font-bold uppercase tracking-wider text-amber-700">
                                            {line.itemName}
                                          </span>
                                          <span className="font-semibold">"{line.wishes}"</span>
                                        </div>
                                      ))}
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>

                              <td data-label="Shop / Customer" className="py-3.5 px-4 min-w-[150px]">
                                <span className="block font-semibold text-slate-800">
                                  {orderShop?.name || 'Unassigned shop'}
                                </span>
                                <span className="block text-xs text-slate-500 mt-0.5">
                                  {order.customer_name || order.order_ref}
                                </span>
                              </td>

                              <td data-label="Contact Phone" className="py-3.5 px-4 whitespace-nowrap text-xs font-medium text-slate-700">
                                {order.contact_phone ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Phone className="w-3.5 h-3.5 text-purple-500" />
                                    {order.contact_phone}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>

                              <td data-label="Amount (Total / Paid / Due)" className="py-3.5 px-4 text-right whitespace-nowrap text-xs font-mono">
                                <div className="font-bold text-slate-900">
                                  Total: ₹{Number(order.total_amount).toFixed(2)}
                                </div>
                                <div className="font-bold text-emerald-700">
                                  {order.status === 'Settled' ? 'Paid' : 'Adv'}: ₹{paidAmt.toFixed(2)}
                                </div>
                                <div
                                  className={`font-bold ${
                                    dueAmt > 0 ? 'text-amber-700' : 'text-slate-400'
                                  }`}
                                >
                                  Due: ₹{dueAmt.toFixed(2)}
                                </div>
                              </td>

                              <td data-label="Actions" className="py-3.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingOrder({
                                        ...order,
                                        isCustomSize: Boolean(
                                          order.cake_size &&
                                            !availableCakeSizes.some(
                                              (size) =>
                                                size.toLowerCase() ===
                                                order.cake_size.trim().toLowerCase()
                                            )
                                        )
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteOrder(order)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Orders & Size Breakdown for Selected Date */}
              <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4">
                <h3 className="font-bold text-purple-950 text-base flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-amber-600" />
                  Orders & Size Breakdown for {formatLongDate(adminOrdersDate, true)}
                </h3>

                {adminOrdersDashboardData.flavorBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No flavor breakdown available for this date.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {adminOrdersDashboardData.flavorBreakdown.map((item) => (
                      <div
                        key={item.flavor}
                        className="rounded-xl border border-purple-100 bg-[#FAF8F5] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="font-bold text-sm text-purple-950">
                            {item.flavor}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {Object.entries(item.sizes).map(([sizeName, count]) => (
                              <span
                                key={sizeName}
                                className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-purple-100/80 text-purple-900 border border-purple-200"
                              >
                                {sizeName}: {count}
                              </span>
                            ))}
                          </div>
                        </div>

                        <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          {item.totalCount} order(s)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {adminTab === 'item-orders' && (
            <div className="print-order-list-root space-y-5 rounded-2xl border border-purple-100 bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-purple-100 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-purple-950">Other Item Orders</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Orders excluding Cakes and Theme Cakes, with item categories and quantities.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-600"
                >
                  <Printer className="h-4 w-4" />
                  Print Orders
                </button>
              </div>

              <div
                className="no-print grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 2xl:grid-cols-7"
              >
                <label className="text-xs font-semibold text-slate-600">
                  Date range
                  <select
                    value={otherOrdersDateMode}
                    onChange={(event) => setOtherOrdersDateMode(event.target.value)}
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                  >
                    <option value="today">Today</option>
                    <option value="last-n-days">Last N days</option>
                    <option value="custom-range">Custom range</option>
                  </select>
                </label>
                {otherOrdersDateMode === 'last-n-days' && (
                  <label className="text-xs font-semibold text-slate-600">
                    Number of days
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={otherOrdersLastDays}
                      onChange={(event) => setOtherOrdersLastDays(event.target.value)}
                      className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                    />
                  </label>
                )}
                {otherOrdersDateMode === 'custom-range' && (
                  <>
                    <label className="text-xs font-semibold text-slate-600">
                      From date
                      <input
                        type="date"
                        required
                        max={otherOrdersEndDate || undefined}
                        value={otherOrdersStartDate}
                        onChange={(event) => setOtherOrdersStartDate(event.target.value)}
                        className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      To date
                      <input
                        type="date"
                        required
                        min={otherOrdersStartDate || undefined}
                        value={otherOrdersEndDate}
                        onChange={(event) => setOtherOrdersEndDate(event.target.value)}
                        className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                      />
                    </label>
                  </>
                )}
                {isAdmin && shops.length > 0 && (
                  <label className="text-xs font-semibold text-slate-600">
                    Shop
                    <select
                      value={otherOrdersShopFilter}
                      onChange={(event) => setOtherOrdersShopFilter(event.target.value)}
                      className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                    >
                      <option value="ALL">All shops</option>
                      {shops.map((shop) => (
                        <option key={shop.id} value={shop.id}>
                          {shop.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-xs font-semibold text-slate-600">
                  Category
                  <select
                    value={otherOrdersCategoryFilter}
                    onChange={(event) => {
                      setOtherOrdersCategoryFilter(event.target.value);
                      setOtherOrdersFlavorFilter('ALL');
                    }}
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                  >
                    <option value="ALL">All categories</option>
                    {otherOrderCategoryOptions.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Flavor / item group
                  <select
                    value={otherOrdersFlavorFilter}
                    onChange={(event) => setOtherOrdersFlavorFilter(event.target.value)}
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                  >
                    <option value="ALL">All flavors / groups</option>
                    {otherOrderFlavorOptions.map((flavor) => (
                      <option key={flavor} value={flavor}>
                        {flavor}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Sort by
                  <select
                    value={otherOrdersSort}
                    onChange={(event) => setOtherOrdersSort(event.target.value)}
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm"
                  >
                    <option value="date-desc">Date: newest first</option>
                    <option value="date-asc">Date: oldest first</option>
                    <option value="category">Category</option>
                    <option value="flavor">Flavor / item group</option>
                  </select>
                </label>
              </div>

              <div className="text-xs font-semibold text-slate-500">
                {otherOrdersDashboardData.length}{' '}
                {otherOrdersDashboardData.length === 1 ? 'order' : 'orders'}
              </div>

              {otherOrdersDashboardData.length === 0 ? (
                <div className="rounded-xl border border-dashed border-purple-200 bg-[#FAF8F5] px-4 py-10 text-center">
                  <Package className="mx-auto mb-2 h-8 w-8 text-purple-300" />
                  <p className="text-sm font-semibold text-purple-950">
                    No matching item orders
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-purple-100 bg-[#FAF8F5] text-[11px] uppercase tracking-wider text-slate-500">
                        <th className="px-3 py-3">Order date</th>
                        <th className="px-3 py-3">Customer / Contact</th>
                        <th className="px-3 py-3">Items and categories</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3 text-right">Total / Paid / Due</th>
                        <th className="no-print px-3 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-purple-50">
                      {otherOrdersDashboardData.map((order) => {
                        const paid =
                          order.status === 'Settled'
                            ? Number(order.total_amount) || 0
                            : Number(order.advance_paid) || 0;
                        const due =
                          order.status === 'Settled' ? 0 : Number(order.balance_due) || 0;
                        return (
                          <tr key={order.id} className="align-top">
                            <td className="whitespace-nowrap px-3 py-3">
                              <strong>{order.order_date || '—'}</strong>
                              {order.order_time && (
                                <span className="block text-xs text-slate-500">
                                  {formatTime12Hour(order.order_time)}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <strong className="block">{order.customer_name || '—'}</strong>
                              <span className="text-xs text-slate-500">
                                {order.contact_phone || '—'}
                              </span>
                            </td>
                            <td className="min-w-[280px] px-3 py-3">
                              <div className="space-y-2">
                                {order.visibleOrderItems.map((line, index) => (
                                  <div
                                    key={`${line.itemId || line.itemName}-${index}`}
                                    className="rounded-lg bg-[#FAF8F5] px-2.5 py-2"
                                  >
                                    <strong className="block">
                                      {line.categoryName || 'Uncategorized'} ·{' '}
                                      {line.itemName || line.flavor || 'Item'}
                                      {line.size ? ` (${line.size})` : ''}
                                    </strong>
                                    <span className="text-xs text-slate-600">
                                      {line.flavor ? `${line.flavor} · ` : ''}
                                      Qty {line.quantity || 1} × ₹
                                      {Number(line.unitPrice || 0).toFixed(2)} = ₹
                                      {Number(line.subtotal || 0).toFixed(2)}
                                    </span>
                                    {line.description && (
                                      <p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">
                                        Description: {line.description}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="px-3 py-3">{order.status || 'Pending'}</td>
                            <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs">
                              <span className="block font-bold">
                                ₹{Number(order.total_amount || 0).toFixed(2)}
                              </span>
                              <span className="text-emerald-700">Paid ₹{paid.toFixed(2)}</span>
                              <span className="block text-rose-700">Due ₹{due.toFixed(2)}</span>
                            </td>
                            <td className="no-print whitespace-nowrap px-3 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openOtherOrderEditor(order)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOrder(order)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <section className="rounded-2xl border border-purple-100 bg-white p-5 space-y-4">
                <div>
                  <h3 className="flex items-center gap-2 text-base font-bold text-purple-950">
                    <BarChart3 className="h-4 w-4 text-amber-600" />
                    Orders &amp; Size Breakdown
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Grouped by category and item for the currently filtered orders.
                  </p>
                </div>
                {otherOrderSizeBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No item breakdown available for these filters.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {otherOrderSizeBreakdown.map((item) => (
                      <div
                        key={`${item.category}-${item.itemGroup}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-100 bg-[#FAF8F5] px-4 py-3"
                      >
                        <div className="space-y-1.5">
                          <div className="text-sm font-bold text-purple-950">
                            {item.category} · {item.itemGroup}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.sizes.map(({ size, count }) => (
                              <span
                                key={size}
                                className="rounded-md border border-purple-200 bg-purple-100/80 px-2.5 py-0.5 text-xs font-semibold text-purple-900"
                              >
                                {size}: {count}
                              </span>
                            ))}
                          </div>
                        </div>
                        <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
                          {item.totalCount} item(s)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* NEW TAB FOR ADMIN & SHOP-ADMIN: GENERATED BILLS WITH DATE PICKER */}
          {adminTab === 'bills' && (
            <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-purple-100 pb-4">
                <div>
                  <h3 className="font-bold text-purple-950 text-lg flex items-center gap-2">
                    <Receipt className="w-5 h-5 text-purple-600" />
                    Generated Bills
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Showing <strong className="text-purple-900">{visibleLedgerBills.length}</strong> bills • Filtered Total:{' '}
                    <strong className="text-purple-900">
                      ₹{ledgerPaymentTotals.total.toFixed(2)}
                    </strong>{' '}
                    • Cash:{' '}
                    <strong className="text-purple-900">
                      ₹{ledgerPaymentTotals.cash.toFixed(2)}
                    </strong>{' '}
                    • UPI:{' '}
                    <strong className="text-purple-900">
                      ₹{ledgerPaymentTotals.upi.toFixed(2)}
                    </strong>{' '}
                    • Online:{' '}
                    <strong className="text-purple-900">
                      ₹{ledgerPaymentTotals.online.toFixed(2)}
                    </strong>
                  </p>
                </div>

                {/* Distinct Bills Filter Bar with Date Selector */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-1.5 bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-1.5">
                    <Calendar className="w-3.5 h-3.5 text-purple-600" />
                    <input
                      type="date"
                      value={billDateFilter}
                      onChange={(e) => setBillDateFilter(e.target.value)}
                      className="bg-transparent text-xs font-semibold text-purple-950 focus:outline-none"
                    />
                    {billDateFilter && (
                      <button
                        type="button"
                        onClick={() => setBillDateFilter('')}
                        className="text-[10px] font-bold text-slate-400 hover:text-rose-600 ml-1"
                        title="Show all dates"
                      >
                        All Dates
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Bill # or item..."
                      value={billSearchQuery}
                      onChange={(e) => setBillSearchQuery(e.target.value)}
                      className="bg-[#FAF8F5] border border-purple-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white w-36 sm:w-44"
                    />
                  </div>

                  <div className="inline-flex bg-[#FAF8F5] p-0.5 rounded-xl border border-purple-200">
                    {['ALL', 'Cash', 'UPI', 'Split', 'Online'].map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setBillPaymentFilter(mode)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          billPaymentFilter === mode
                            ? 'bg-purple-700 text-white'
                            : 'text-slate-600 hover:text-purple-900'
                        }`}
                      >
                        {mode === 'ALL' ? 'All Modes' : mode}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Filter by sales channel"
                    value={billSalesChannelFilter}
                    onChange={(e) => setBillSalesChannelFilter(e.target.value)}
                    className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                  >
                    <option value="ALL">All Channels</option>
                    {BILL_SALES_CHANNELS.map((channel) => (
                      <option key={channel.id} value={channel.id}>
                        {channel.label}
                      </option>
                    ))}
                  </select>

                  {isAdmin && shops.length > 0 && (
                    <select
                      value={billShopFilter}
                      onChange={(e) => setBillShopFilter(e.target.value)}
                      className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                    >
                      <option value="ALL">All Shops</option>
                      {distinctShops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {(billSearchQuery ||
                    billPaymentFilter !== 'ALL' ||
                    billSalesChannelFilter !== 'ALL' ||
                    billShopFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setBillSearchQuery('');
                        setBillPaymentFilter('ALL');
                        setBillSalesChannelFilter('ALL');
                        setBillShopFilter('ALL');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {visibleLedgerBills.length === 0 ? (
                <div className="text-center py-10 bg-[#FAF8F5] rounded-xl border border-dashed border-purple-200">
                  <Receipt className="w-8 h-8 text-purple-300 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-600">
                    No bills found for the selected date and filters.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                  {visibleLedgerBills.map((bill) => {
                    const billShop = shops.find((s) => s.id === bill.shop_id);
                    return (
                      <div
                        key={bill.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FAF8F5] border border-purple-100 rounded-xl px-4 py-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-purple-700">
                              {bill.bill_number}
                            </span>
                            {billShop && (
                              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white border border-purple-200 text-purple-900">
                                {billShop.name}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-100 text-emerald-900">
                              {getBillSalesChannelLabel(bill)}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-100 text-purple-800">
                              {bill.payment_method?.startsWith('Split') ? (
                                <ArrowRightLeft className="w-3 h-3" />
                              ) : bill.payment_method === 'Online' ? (
                                <Globe className="w-3 h-3" />
                              ) : bill.payment_method === 'UPI' ? (
                                <QrCode className="w-3 h-3" />
                              ) : (
                                <Banknote className="w-3 h-3" />
                              )}
                              {bill.payment_method === 'Split'
                                ? `Split (Cash: ₹${Number(bill.cash_amount || 0).toFixed(2)}, UPI: ₹${Number(bill.upi_amount || 0).toFixed(2)})`
                                : bill.payment_method || 'Cash'}
                            </span>
                            {editingBillDateId === bill.id && isSuperAdmin ? (
                              <span className="inline-flex flex-wrap items-center gap-1">
                                <input
                                  type="date"
                                  aria-label={`New date for bill ${bill.bill_number}`}
                                  value={billDateDraft}
                                  onChange={(e) => setBillDateDraft(e.target.value)}
                                  disabled={Boolean(processingBillAction)}
                                  className="bg-white border border-purple-200 rounded-lg px-2 py-1 text-xs text-purple-950 focus:outline-none focus:border-purple-600"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveBillDate(bill)}
                                  disabled={!billDateDraft || Boolean(processingBillAction)}
                                  title="Save bill date"
                                  className="p-2 rounded-lg text-purple-700 hover:bg-purple-100 disabled:text-slate-300 disabled:cursor-not-allowed cursor-pointer"
                                >
                                  {processingBillAction?.id === bill.id &&
                                  processingBillAction.action === 'date' ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Save className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingBillDateId(null);
                                    setBillDateDraft('');
                                  }}
                                  disabled={Boolean(processingBillAction)}
                                  title="Cancel date edit"
                                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 disabled:text-slate-300 cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </span>
                            ) : (
                              <span className="inline-flex flex-wrap items-center gap-1 text-xs text-slate-500">
                                {new Date(bill.created_at).toLocaleString()}
                                {isSuperAdmin && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingBillDateId(bill.id);
                                      setBillDateDraft(getLocalDateStr(new Date(bill.created_at)));
                                    }}
                                    disabled={Boolean(processingBillAction)}
                                    title={`Edit date for bill ${bill.bill_number}`}
                                    aria-label={`Edit date for bill ${bill.bill_number}`}
                                    className="p-2 rounded-lg text-purple-600 hover:bg-purple-100 disabled:text-slate-300 cursor-pointer"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                )}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 mt-1">
                            {(bill.items || [])
                              .map(
                                (i) =>
                                  `${i.item_name}${
                                    i.subcategory_name ? ` [${i.subcategory_name}]` : ''
                                  } (×${i.quantity})`
                              )
                              .join(', ')}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
                          <span className="text-base font-bold text-purple-950">
                            ₹{Number(bill.total_amount).toFixed(2)}
                          </span>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteBill(bill)}
                              disabled={Boolean(processingBillAction)}
                              title={`Delete bill ${bill.bill_number}`}
                              aria-label={`Delete bill ${bill.bill_number}`}
                              className="p-2 rounded-lg text-rose-600 hover:bg-rose-100 disabled:text-slate-300 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {processingBillAction?.id === bill.id &&
                              processingBillAction.action === 'delete' ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Trash2 className="w-4 h-4" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {adminTab === 'reports' && (isAdmin || isShopAdmin) && (
            <div className="print-report-root space-y-5 rounded-2xl border border-purple-100 bg-white p-5 shadow-xs">
              <div className="no-print flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-bold text-purple-950 text-lg">Printable Shop Reports</h2>
                  <p className="text-xs text-slate-500 mt-1">
                    The category filter applies to stock reports; the selected date applies to orders.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="print-stock-category" className="text-xs font-semibold text-slate-600">
                    Stock category
                  </label>
                  <select
                    id="print-stock-category"
                    value={printReportCategoryFilter}
                    onChange={(e) => setPrintReportCategoryFilter(e.target.value)}
                    className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                  >
                    <option value="ALL">All categories</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  <label htmlFor="print-orders-date" className="text-xs font-semibold text-slate-600">
                    Orders due date
                  </label>
                  <input
                    id="print-orders-date"
                    type="date"
                    value={adminOrdersDate}
                    onChange={(e) => setAdminOrdersDate(e.target.value)}
                    className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                  />
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-2 rounded-xl bg-purple-700 px-4 py-2 text-sm font-semibold text-white hover:bg-purple-600 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    Print Reports
                  </button>
                </div>
              </div>

              <div className="space-y-6 print-report-paper">
                <section id="report-orders-due" className="print-report-section space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-purple-950">
                      Orders Due for {adminOrdersDate ? formatLongDate(adminOrdersDate) : 'Selected Date'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handlePrintReportSection('orders-due')}
                      className="no-print inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print section
                    </button>
                  </div>
                  {ordersForPrintDate.length === 0 ? (
                    <p className="text-sm text-slate-500">No orders found for this date.</p>
                  ) : (
                    <div className="report-table-scroll w-full overflow-x-auto">
                      <table className="w-full border-collapse text-xs">
                        <thead>
                          <tr className="bg-[#FAF8F5] text-left text-slate-600">
                            <th className="border border-purple-100 px-2 py-1.5">Shop</th>
                            <th className="border border-purple-100 px-2 py-1.5">Time</th>
                            <th className="border border-purple-100 px-2 py-1.5">Customer</th>
                            <th className="border border-purple-100 px-2 py-1.5">Contact</th>
                            <th className="border border-purple-100 px-2 py-1.5">Order</th>
                            <th className="border border-purple-100 px-2 py-1.5">Status</th>
                            <th className="border border-purple-100 px-2 py-1.5 text-right">Balance Due</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ordersForPrintDate.map((order) => (
                            <tr key={order.id}>
                              <td className="border border-purple-100 px-2 py-1.5">
                                {shops.find((shop) => String(shop.id) === String(order.shop_id))?.name || '—'}
                              </td>
                              <td className="border border-purple-100 px-2 py-1.5">{order.order_time || '—'}</td>
                              <td className="border border-purple-100 px-2 py-1.5">{order.customer_name || '—'}</td>
                              <td className="border border-purple-100 px-2 py-1.5">{order.contact_phone || '—'}</td>
                              <td className="border border-purple-100 px-2 py-1.5">
                                {[order.order_ref, order.cake_flavor, order.cake_size].filter(Boolean).join(' · ') || order.order_type || '—'}
                              </td>
                              <td className="border border-purple-100 px-2 py-1.5">{order.status || 'Pending'}</td>
                              <td className="border border-purple-100 px-2 py-1.5 text-right">
                                ₹{(Number(order.balance_due) || 0).toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section id="report-out-of-stock" className="print-report-section space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-purple-950">
                      Out-of-Stock Items by Shop
                      {printReportCategoryName ? ` — ${printReportCategoryName}` : ''}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handlePrintReportSection('out-of-stock')}
                      className="no-print inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print section
                    </button>
                  </div>
                  {printStockReport.shopSections.length === 0 ? (
                    <p className="text-sm text-slate-500">No shops found.</p>
                  ) : (
                    printStockReport.shopSections.map(({ shop, outOfStockItems }) => (
                      <div key={shop.id} className="space-y-2">
                        <h4 className="text-sm font-semibold text-purple-900">
                          {shop.name} ({outOfStockItems.length})
                        </h4>
                        {outOfStockItems.length === 0 ? (
                          <p className="text-xs text-slate-500">No out-of-stock items.</p>
                        ) : (
                          <div className="report-table-scroll w-full overflow-x-auto">
                            <table className="w-full border-collapse text-xs">
                              <thead>
                                <tr className="bg-[#FAF8F5] text-left text-slate-600">
                                  <th className="border border-purple-100 px-2 py-1.5">Flavour</th>
                                  <th className="border border-purple-100 px-2 py-1.5">Category</th>
                                  <th className="border border-purple-100 px-2 py-1.5">Item</th>
                                  <th className="border border-purple-100 px-2 py-1.5 text-right">Stock</th>
                                </tr>
                              </thead>
                              <tbody>
                                {outOfStockItems.map((item) => (
                                  <tr key={item.key}>
                                    <td className="border border-purple-100 px-2 py-1.5">{item.flavourName || '—'}</td>
                                    <td className="border border-purple-100 px-2 py-1.5">{item.categoryName}</td>
                                    <td className="border border-purple-100 px-2 py-1.5">{item.itemName}</td>
                                    <td className="border border-purple-100 px-2 py-1.5 text-right">{item.stock}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </section>

                <section id="report-current-stock" className="print-report-section space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-purple-950">
                      {printReportCategoryName
                        ? `Current Stock — ${printReportCategoryName}${
                            isShopAdmin
                              ? ` (${currentActiveShop?.name || 'My Shop'})`
                              : ' (All Shops)'
                          }`
                        : isShopAdmin
                        ? `Current Stock — ${currentActiveShop?.name || 'My Shop'}`
                        : 'Current Stock Across All Shops'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handlePrintReportSection('current-stock')}
                      className="no-print inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print section
                    </button>
                  </div>
                  {printStockReport.shopSections.length === 0 ? (
                    <p className="text-sm text-slate-500">No shops found.</p>
                  ) : (
                    printStockReport.shopSections.map(({ shop, items: shopItems, flavourGroups }) => {
                      return (
                        <div key={shop.id} className="space-y-2">
                          <h4 className="text-sm font-semibold text-purple-900">{shop.name}</h4>
                          {shopItems.length === 0 ? (
                            <p className="text-xs text-slate-500">No stock items available for this shop.</p>
                          ) : (
                            <div className="report-table-scroll w-full overflow-x-auto">
                              <table className="w-full border-collapse text-xs">
                                <thead>
                                  <tr className="bg-[#FAF8F5] text-left text-slate-600">
                                    <th className="border border-purple-100 px-2 py-1.5">Category</th>
                                    <th className="border border-purple-100 px-2 py-1.5">Flavour</th>
                                    <th className="border border-purple-100 px-2 py-1.5">Item - Count</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {flavourGroups.map((group) => (
                                    <tr key={group.key}>
                                      <td className="border border-purple-100 px-2 py-1.5">{group.categoryName}</td>
                                      <td className="border border-purple-100 px-2 py-1.5">{group.flavourName || '—'}</td>
                                      <td className="border border-purple-100 px-2 py-1.5">
                                        <div className="space-y-1">
                                          {group.items.map((item) => (
                                            <div key={item.key}>{item.itemName} - {item.stock}</div>
                                          ))}
                                        </div>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </section>

              </div>
            </div>
          )}

          {/* UNIFIED STOCK & ALERTS TAB (MERGES STOCK ALERTS + STOCK UPDATE + CURRENT STOCK AT A GLANCE) */}
          {adminTab === 'shops' && (isAdmin || isShopAdmin) && (
            <div className="space-y-6">
              {/* Top Summary KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Total Stock Units
                  </span>
                  <div className="text-2xl font-extrabold text-purple-950 mt-1.5">
                    {unifiedStockData.totalUnits}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {isShopAdmin
                      ? currentActiveShop?.name || 'My Shop'
                      : stockUpdateShopFilter === 'ALL'
                      ? 'Across all shops'
                      : shops.find((s) => s.id === stockUpdateShopFilter)?.name || 'Selected shop'}
                  </p>
                </div>

                <div className="bg-emerald-50/80 border border-emerald-200 shadow-xs rounded-2xl p-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    In Stock (&gt;{unifiedStockData.threshold})
                  </span>
                  <div className="text-2xl font-extrabold text-emerald-700 mt-1.5">
                    {unifiedStockData.inStockCount}
                  </div>
                  <p className="text-[11px] text-emerald-700/80 mt-0.5">Healthy stock levels</p>
                </div>

                <div className="bg-amber-50/80 border border-amber-200 shadow-xs rounded-2xl p-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    Out of Stock Soon (1–{unifiedStockData.threshold})
                  </span>
                  <div className="text-2xl font-extrabold text-amber-700 mt-1.5">
                    {unifiedStockData.lowStockCount}
                  </div>
                  <p className="text-[11px] text-amber-800/80 mt-0.5">Plan restock soon</p>
                </div>

                <div className="bg-rose-50/80 border border-rose-200 shadow-xs rounded-2xl p-4">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                    Out of Stock (0)
                  </span>
                  <div className="text-2xl font-extrabold text-rose-700 mt-1.5">
                    {unifiedStockData.outOfStockCount}
                  </div>
                  <p className="text-[11px] text-rose-700/80 mt-0.5">Needs immediate restock</p>
                </div>
              </div>

              <div className="space-y-6">
                {/* Left Column (Super Admin): Assign Stock to Shop + Transfer Stock Between Shops */}
                {isAdmin && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Form 1: Assign Stock to Shop */}
                    <details className="bg-white border border-purple-100 shadow-xs rounded-2xl">
                      <summary className="flex items-center gap-2 p-5 text-purple-950 font-bold cursor-pointer">
                        <Plus className="w-5 h-5 text-purple-600" />
                        <span>Assign Stock to Shop</span>
                      </summary>
                    <form
                      onSubmit={handleAssignStockToShop}
                      className="px-5 pb-5 space-y-4"
                    >
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Shop
                        </label>
                        <SearchableSelect
                          value={assignShopId}
                          onChange={setAssignShopId}
                          placeholder="Select shop..."
                          searchPlaceholder="Search shop..."
                          emptyMessage="Create a shop first"
                          options={distinctShops.map((s) => ({
                            value: s.id,
                            label: `${s.name} (${s.sales_profile_name})`
                          }))}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Category
                        </label>
                        <SearchableSelect
                          value={assignCategoryId}
                          onChange={(val) => {
                            setAssignCategoryId(val);
                            setAssignSubcategoryId('');
                          }}
                          placeholder="Select category..."
                          searchPlaceholder="Search category..."
                          emptyMessage="Create a category first"
                          options={distinctCategories.map((cat) => ({
                            value: cat.id,
                            label: cat.name
                          }))}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Flavour / Item
                        </label>
                        <SearchableSelect
                          value={assignSubcategoryId}
                          onChange={setAssignSubcategoryId}
                          placeholder="All Flavours / Items"
                          searchPlaceholder="Search flavour / item..."
                          emptyMessage="No flavours found"
                          options={[
                            { value: '', label: 'All Flavours / Items' },
                            ...assignCategorySubcategories.map((sc) => ({
                              value: sc.id,
                              label: sc.name
                            })),
                            { value: 'GENERAL', label: 'General / None' }
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Item Type / Product
                        </label>
                        <SearchableSelect
                          value={assignItemId}
                          onChange={setAssignItemId}
                          placeholder="Select item type..."
                          searchPlaceholder="Search item type..."
                          emptyMessage="No types found for this flavour"
                          options={assignFilteredItems.map((it) => {
                            const sub = subcategories.find((sc) => sc.id === it.subcategory_id);
                            return {
                              value: it.id,
                              label: `${!assignSubcategoryId && sub ? `${sub.name} → ` : ''}${it.name} (₹${Number(it.price).toFixed(2)})`
                            };
                          })}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Quantity to Add
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          placeholder="e.g., 20"
                          value={assignStockQty}
                          onChange={(e) => setAssignStockQty(e.target.value)}
                          className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={shops.length === 0 || !assignItemId || isAssigningStock}
                        className="w-full py-2.5 px-4 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isAssigningStock ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Assigning Stock...</span>
                          </>
                        ) : (
                          <span>Assign Stock to Shop</span>
                        )}
                      </button>
                    </form>
                    </details>

                    {/* Form 2: Transfer Stock Between Shops */}
                    <details className="bg-white border border-purple-100 shadow-xs rounded-2xl">
                      <summary className="flex items-center gap-2 p-5 text-purple-950 font-bold cursor-pointer">
                        <ArrowRightLeft className="w-5 h-5 text-purple-600" />
                        <span>Transfer Stock Between Shops</span>
                      </summary>
                    <form
                      onSubmit={handleTransferStockBetweenShops}
                      className="px-5 pb-5 space-y-4"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            From Shop (Source)
                          </label>
                          <SearchableSelect
                            value={transferFromShopId}
                            onChange={setTransferFromShopId}
                            placeholder="Select source shop..."
                            searchPlaceholder="Search shop..."
                            emptyMessage="Need at least 2 shops"
                            options={distinctShops.map((s) => ({
                              value: s.id,
                              label: `${s.name} (${s.sales_profile_name})`
                            }))}
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">
                            To Shop (Destination)
                          </label>
                          <SearchableSelect
                            value={transferToShopId}
                            onChange={setTransferToShopId}
                            placeholder="Select destination shop..."
                            searchPlaceholder="Search shop..."
                            emptyMessage="Need at least 2 shops"
                            options={distinctShops
                              .filter((s) => s.id !== transferFromShopId)
                              .map((s) => ({
                                value: s.id,
                                label: `${s.name} (${s.sales_profile_name})`
                              }))}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Category
                        </label>
                        <SearchableSelect
                          value={transferCategoryId}
                          onChange={(val) => {
                            setTransferCategoryId(val);
                            setTransferSubcategoryId('');
                          }}
                          placeholder="Select category..."
                          searchPlaceholder="Search category..."
                          emptyMessage="Create a category first"
                          options={distinctCategories.map((cat) => ({
                            value: cat.id,
                            label: cat.name
                          }))}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Flavour / Item
                        </label>
                        <SearchableSelect
                          value={transferSubcategoryId}
                          onChange={setTransferSubcategoryId}
                          placeholder="All Flavours / Items"
                          searchPlaceholder="Search flavour / item..."
                          emptyMessage="No flavours found"
                          options={[
                            { value: '', label: 'All Flavours / Items' },
                            ...transferCategorySubcategories.map((sc) => ({
                              value: sc.id,
                              label: sc.name
                            })),
                            { value: 'GENERAL', label: 'General / None' }
                          ]}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Item Type / Product
                        </label>
                        <SearchableSelect
                          value={transferItemId}
                          onChange={setTransferItemId}
                          placeholder="Select item type..."
                          searchPlaceholder="Search item type..."
                          emptyMessage="No types found"
                          options={transferFilteredItems.map((it) => {
                            const sub = subcategories.find((sc) => sc.id === it.subcategory_id);
                            return {
                              value: it.id,
                              label: `${!transferSubcategoryId && sub ? `${sub.name} → ` : ''}${it.name}`
                            };
                          })}
                        />
                        {transferFromShopId && transferItemId && (
                          <p className="text-[11px] font-semibold text-purple-700 mt-1">
                            Available in source shop: {transferSourceAvailableStock} units
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Quantity to Transfer
                        </label>
                        <input
                          type="number"
                          min="1"
                          max={transferSourceAvailableStock || undefined}
                          required
                          placeholder="e.g., 5"
                          value={transferQty}
                          onChange={(e) => setTransferQty(e.target.value)}
                          className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={
                          shops.length < 2 ||
                          !transferItemId ||
                          transferSourceAvailableStock <= 0 ||
                          isTransferringStock
                        }
                        className="w-full py-2.5 px-4 rounded-xl bg-purple-100 hover:bg-purple-200 disabled:bg-slate-100 disabled:text-slate-400 text-purple-950 border border-purple-200 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {isTransferringStock ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Transferring...</span>
                          </>
                        ) : (
                          <>
                            <ArrowRightLeft className="w-4 h-4" />
                            <span>Transfer Stock</span>
                          </>
                        )}
                      </button>
                    </form>
                      </details>
                  </div>
                )}

                {/* Right Column: Unified Current Stock + Alerts + Add-to-Stock Updates */}
                <div className="space-y-5">
                  {/* Filter Bar */}
                  <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-3.5">
                    <div>
                      <div>
                        <h3 className="font-bold text-purple-950 text-base">
                          Current Stock, Alerts & Quick Update
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Add stock to the current count. Admins can also set an exact count. Click the category-level <strong>Update</strong> button to save.
                        </p>
                      </div>
                    </div>

                    {/* Status Filter Pills */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex bg-[#FAF8F5] p-0.5 rounded-xl border border-purple-200">
                        {[
                          { id: 'ALL', label: 'All Stock' },
                          { id: 'OUT_OF_STOCK', label: 'Out of Stock' },
                          { id: 'LOW_STOCK', label: 'Soon' },
                          { id: 'IN_STOCK', label: 'In Stock' }
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setStockAlertStatusFilter(tab.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                              stockAlertStatusFilter === tab.id
                                ? 'bg-purple-700 text-white'
                                : 'text-slate-600 hover:text-purple-900'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      {/* Search */}
                      <div className="relative w-full min-w-0 flex-none sm:w-52">
                        <Search className="w-3.5 h-3.5 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Search shop, category, flavour, item..."
                          value={stockUpdateSearchQuery}
                          onChange={(e) => setStockUpdateSearchQuery(e.target.value)}
                          className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                        />
                        {stockUpdateSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setStockUpdateSearchQuery('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Dropdown Filters Row */}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-purple-50">
                      {isAdmin && shops.length > 0 && (
                        <select
                          value={stockUpdateShopFilter}
                          onChange={(e) => setStockUpdateShopFilter(e.target.value)}
                          className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                        >
                          <option value="ALL">All Shops</option>
                          {distinctShops.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      )}

                      <select
                        value={stockUpdateCategoryFilter}
                        onChange={(e) => {
                          setStockUpdateCategoryFilter(e.target.value);
                          setStockGlanceFlavourFilter('ALL');
                          setStockGlanceItemTypeFilter('ALL');
                        }}
                        className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                      >
                        <option value="ALL">All Categories</option>
                        {distinctCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <select
                        value={stockGlanceFlavourFilter}
                        onChange={(e) => {
                          setStockGlanceFlavourFilter(e.target.value);
                          setStockGlanceItemTypeFilter('ALL');
                        }}
                        className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                      >
                        <option value="ALL">All Flavours</option>
                        {unifiedStockData.availableFlavours.map((fl) => (
                          <option key={fl} value={fl}>
                            {fl}
                          </option>
                        ))}
                        <option value="GENERAL">General / None</option>
                      </select>

                      <select
                        value={stockGlanceItemTypeFilter}
                        onChange={(e) => setStockGlanceItemTypeFilter(e.target.value)}
                        className="bg-[#FAF8F5] border border-purple-200 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-purple-950 focus:outline-none focus:border-purple-600"
                      >
                        <option value="ALL">All Item Types</option>
                        {unifiedStockData.availableItemTypes.map((tp) => (
                          <option key={tp} value={tp}>
                            {tp}
                          </option>
                        ))}
                      </select>

                      {(stockAlertStatusFilter !== 'ALL' ||
                        stockUpdateShopFilter !== 'ALL' ||
                        stockUpdateCategoryFilter !== 'ALL' ||
                        stockGlanceFlavourFilter !== 'ALL' ||
                        stockGlanceItemTypeFilter !== 'ALL' ||
                        stockUpdateSearchQuery) && (
                        <button
                          type="button"
                          onClick={() => {
                            setStockAlertStatusFilter('ALL');
                            setStockUpdateShopFilter('ALL');
                            setStockUpdateCategoryFilter('ALL');
                            setStockGlanceFlavourFilter('ALL');
                            setStockGlanceItemTypeFilter('ALL');
                            setStockUpdateSearchQuery('');
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>

                    {/* Clickable By-Shop Totals Strip (when All Shops selected) */}
                    {isAdmin &&
                      stockUpdateShopFilter === 'ALL' &&
                      unifiedStockData.perShopTotals.length > 1 && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-purple-50 text-xs">
                          <span className="font-semibold text-slate-500">By Shop:</span>
                          {unifiedStockData.perShopTotals.map((st) => (
                            <button
                              key={st.shopId}
                              type="button"
                              onClick={() => setStockUpdateShopFilter(st.shopId)}
                              className="px-2.5 py-1 rounded-lg bg-[#FAF8F5] hover:bg-purple-100 border border-purple-200 text-purple-950 font-semibold transition-colors cursor-pointer"
                            >
                              {st.shopName}: <strong className="text-purple-700">{st.units}</strong>
                            </button>
                          ))}
                        </div>
                      )}
                  </div>

                  {/* Shop -> Category -> Flavour Sections */}
                  {unifiedStockData.shopSections.length === 0 ? (
                    <div className="bg-white border border-dashed border-purple-200 rounded-2xl p-10 text-center text-xs text-slate-400">
                      Create shops and add menu items to manage inventory.
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {unifiedStockData.shopSections.map(({ shop, shopTotalStock, categorySections }) => (
                        <div
                          key={shop.id}
                          className="bg-white border border-purple-200 shadow-xs rounded-2xl"
                        >
                          <div className="px-5 py-3.5 rounded-t-2xl bg-purple-900 text-white flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Store className="w-4 h-4 text-purple-200" />
                              <span className="font-bold text-sm">{shop.name}</span>
                              <span className="text-xs text-purple-200">
                                ({shop.sales_profile_name})
                              </span>
                            </div>
                            <span className="text-xs font-semibold bg-purple-800 px-2.5 py-0.5 rounded-full">
                              Total Shop Stock: {shopTotalStock}
                            </span>
                          </div>

                          <div className="p-4 space-y-4">
                            {categorySections.length === 0 ? (
                              <div className="text-center py-6 text-xs text-slate-400">
                                No items match the current filters in {shop.name}.
                              </div>
                            ) : (
                              categorySections.map((catSec) => {
                                const batchKey = `stock-${shop.id}-${catSec.category.id}`;
                                const catDirtyUpdates = catSec.catItems
                                  .map((it) => {
                                    const draftKey = `${shop.id}::${it.id}`;
                                    const draft = stockDrafts[draftKey] || {};
                                    const quantity = parseInt(draft.value, 10);
                                    const isSetMode = canSetShopStock && draft.mode === 'set';
                                    const hasValidQuantity =
                                      draft.value !== '' &&
                                      !isNaN(quantity) &&
                                      (isSetMode ? quantity >= 0 : quantity > 0);
                                    if (!hasValidQuantity) return null;
                                    const alloc = shopStocks.find(
                                      (ss) => ss.shop_id === shop.id && ss.item_id === it.id
                                    );
                                    const currentStock = alloc ? Number(alloc.stock) : 0;
                                    return {
                                      shopId: shop.id,
                                      itemId: it.id,
                                      itemName: it.name,
                                      flavourName:
                                        subcategories.find(
                                          (subcategory) =>
                                            String(subcategory.id) ===
                                              String(it.subcategory_id) &&
                                            String(subcategory.category_id) ===
                                              String(it.category_id)
                                        )?.name || 'General / None',
                                      currentStock,
                                      quantity,
                                      stock: isSetMode ? quantity : currentStock + quantity,
                                      replace: isSetMode
                                    };
                                  })
                                  .filter(Boolean);

                                const isThisBatchUpdating = updatingBatchKey === batchKey;

                                return (
                                  <div
                                    key={`${shop.id}-${catSec.category.id}`}
                                    className="border border-purple-100 rounded-xl"
                                  >
                                    <div className="sticky top-24 sm:top-16 z-20 px-4 py-2.5 rounded-t-xl bg-purple-50 border-b border-purple-100 shadow-sm flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-purple-950 text-xs sm:text-sm">
                                          Category: {catSec.category.name}
                                        </span>
                                        {catSec.catOutCount > 0 && (
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                                            Out of stock: {catSec.catOutCount}
                                          </span>
                                        )}
                                        {catSec.catLowCount > 0 && (
                                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                            Out of stock soon: {catSec.catLowCount}
                                          </span>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-3">
                                        <span className="text-xs font-semibold text-purple-700">
                                          Stock: {catSec.catTotalStock}
                                        </span>
                                        <button
                                          type="button"
                                          disabled={
                                            catDirtyUpdates.length === 0 || Boolean(updatingBatchKey)
                                          }
                                          onClick={() =>
                                            setStockUpdatePreview({
                                              batchKey,
                                              updates: catDirtyUpdates
                                            })
                                          }
                                          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                            catDirtyUpdates.length > 0 && !updatingBatchKey
                                              ? 'bg-purple-700 hover:bg-purple-600 text-white shadow-sm cursor-pointer'
                                              : 'bg-white border border-purple-200/70 text-slate-400 cursor-not-allowed'
                                          }`}
                                        >
                                          {isThisBatchUpdating ? (
                                            <>
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              <span>Updating...</span>
                                            </>
                                          ) : (
                                            <>
                                              <CheckCircle2 className="w-3.5 h-3.5" />
                                              <span>
                                                {catDirtyUpdates.length > 0
                                                  ? `Review (${catDirtyUpdates.length})`
                                                  : 'Update'}
                                              </span>
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    </div>

                                    {stockUpdatePreview?.batchKey === batchKey && (
                                      <div className="border-b border-purple-100 bg-purple-50/40 p-4 space-y-3">
                                        <div>
                                          <h4 className="text-sm font-bold text-purple-950">
                                            Review stock changes
                                          </h4>
                                          <p className="text-xs text-slate-500">
                                            Verify these entries before saving them to {shop.name}.
                                          </p>
                                        </div>
                                        <div className="overflow-x-auto rounded-lg border border-purple-100 bg-white">
                                          <table className="w-full border-collapse text-left text-xs">
                                            <thead>
                                              <tr className="bg-[#FAF8F5] text-slate-600">
                                                <th className="px-3 py-2">Flavour / Item</th>
                                                <th className="px-3 py-2 text-right">Current</th>
                                                <th className="px-3 py-2 text-right">Change</th>
                                                <th className="px-3 py-2 text-right">New stock</th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-purple-50">
                                              {stockUpdatePreview.updates.map((update) => (
                                                <tr key={`${update.shopId}::${update.itemId}`}>
                                                  <td className="px-3 py-2 font-semibold text-slate-800">
                                                    {update.flavourName} · {update.itemName}
                                                  </td>
                                                  <td className="px-3 py-2 text-right">
                                                    {update.currentStock}
                                                  </td>
                                                  <td className="px-3 py-2 text-right">
                                                    {update.replace
                                                      ? `Set to ${update.quantity}`
                                                      : `Add ${update.quantity}`}
                                                  </td>
                                                  <td className="px-3 py-2 text-right font-bold text-purple-900">
                                                    {update.stock}
                                                  </td>
                                                </tr>
                                              ))}
                                            </tbody>
                                          </table>
                                        </div>
                                        <div className="flex justify-end gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setStockUpdatePreview(null)}
                                            className="rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-purple-50"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            type="button"
                                            disabled={Boolean(updatingBatchKey)}
                                            onClick={() => {
                                              const preview = stockUpdatePreview;
                                              setStockUpdatePreview(null);
                                              handleBatchUpdateShopStock(
                                                preview.updates,
                                                'stock',
                                                preview.batchKey
                                              );
                                            }}
                                            className="rounded-lg bg-purple-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-600 disabled:cursor-not-allowed disabled:bg-slate-300"
                                          >
                                            Confirm & Update ({stockUpdatePreview.updates.length})
                                          </button>
                                        </div>
                                      </div>
                                    )}

                                    <div>
                                      <table className="responsive-stack-table w-full text-left border-collapse">
                                        <thead>
                                          <tr className="bg-[#FAF8F5] border-b border-purple-100 text-[11px] uppercase tracking-wider text-slate-500">
                                            <th className="py-2.5 px-4 w-48">Flavour / Item</th>
                                            <th className="py-2.5 px-4">
                                              Types, Current Stock, Add Stock & Set Count
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-purple-50 text-sm">
                                          {catSec.flavourGroups.map((fg) => (
                                            <tr
                                              key={`${shop.id}-${catSec.category.id}-${fg.key}`}
                                              className="hover:bg-[#FAF8F5]/70 align-middle"
                                            >
                                              <td data-label="Flavour / Item" className="py-2.5 px-4 font-bold text-purple-950 text-xs sm:text-sm">
                                                {fg.flavourName}
                                              </td>
                                              <td data-label="                                              Types, Current Stock & Update" className="py-2.5 px-4">
                                                <div className="flex flex-wrap items-center gap-2">
                                                  {fg.entries.map(({ item, currentStock, status }) => {
                                                    const draftKey = `${shop.id}::${item.id}`;
                                                    const draft = stockDrafts[draftKey] || {};
                                                    return (
                                                      <StockItemEditor
                                                        key={`${shop.id}-${catSec.category.id}-${item.id}`}
                                                        item={item}
                                                        stock={currentStock}
                                                        status={status}
                                                        mode={canSetShopStock ? draft.mode || 'add' : 'add'}
                                                        value={draft.value || ''}
                                                        canSet={canSetShopStock}
                                                        onModeChange={(mode) => {
                                                          setStockUpdatePreview((preview) =>
                                                            preview?.batchKey === batchKey
                                                              ? null
                                                              : preview
                                                          );
                                                          setStockDrafts((prev) => ({
                                                            ...prev,
                                                            [draftKey]: {
                                                              ...prev[draftKey],
                                                              mode
                                                            }
                                                          }));
                                                        }}
                                                        onValueChange={(value) => {
                                                          setStockUpdatePreview((preview) =>
                                                            preview?.batchKey === batchKey
                                                              ? null
                                                              : preview
                                                          );
                                                          setStockDrafts((prev) => ({
                                                            ...prev,
                                                            [draftKey]: {
                                                              ...prev[draftKey],
                                                              mode: canSetShopStock
                                                                ? prev[draftKey]?.mode || 'add'
                                                                : 'add',
                                                              value
                                                            }
                                                          }));
                                                        }}
                                                      />
                                                    );
                                                  })}
                                                </div>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ADMIN TAB: MENU EDITOR (TABULAR VIEW PER CATEGORY) */}
          {adminTab === 'inventory' && isSuperAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Step 1 Category -> Step 2 Shop Expense % -> Step 3 Flavour / Item -> Step 4 Type / Product */}
              <div className="lg:col-span-3 space-y-6">
                {/* 1. Create Shared Category */}
                <form
                  onSubmit={handleAddCategory}
                  className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-2 text-purple-950 font-bold">
                    <Layers className="w-5 h-5 text-purple-600" />
                    <h3>1. Create Category</h3>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Category Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Cake, Pastry, Donuts"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isCreatingCategory}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isCreatingCategory ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Creating...</span>
                      </>
                    ) : (
                      <span>Create Category</span>
                    )}
                  </button>
                </form>

                {/* 2. Set Shop-Wise Category Expense % */}
                <form
                  onSubmit={handleSaveShopCategoryExpense}
                  className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-2 text-purple-950 font-bold">
                    <Percent className="w-5 h-5 text-purple-600" />
                    <h3>2. Set Shop-Wise Expense %</h3>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Select Shop
                    </label>
                    <select
                      value={expenseConfigShopId}
                      onChange={(e) => setExpenseConfigShopId(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    >
                      {shops.length === 0 && <option value="">Create a shop first</option>}
                      {distinctShops.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Select Category
                    </label>
                    <select
                      value={expenseConfigCategoryId}
                      onChange={(e) => setExpenseConfigCategoryId(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    >
                      {categories.length === 0 && <option value="">Create a category first</option>}
                      {distinctCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Expense Percentage (%)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="100"
                      required
                      value={expenseConfigRate}
                      onChange={(e) => setExpenseConfigRate(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={shops.length === 0 || categories.length === 0 || isSavingExpenseConfig}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-100 hover:bg-purple-200 disabled:bg-slate-100 disabled:text-slate-400 text-purple-900 border border-purple-200 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isSavingExpenseConfig ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save Shop Expense %</span>
                    )}
                  </button>
                </form>

                {/* 3. Add Flavour / Item under Category */}
                <form
                  onSubmit={handleAddSubcategory}
                  className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-2 text-purple-950 font-bold">
                    <FolderTree className="w-5 h-5 text-purple-600" />
                    <h3>3. Add Flavour / Item</h3>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Parent Category
                    </label>
                    <select
                      value={newSubcategoryParentId}
                      onChange={(e) => setNewSubcategoryParentId(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    >
                      {categories.length === 0 && <option value="">Create a category first</option>}
                      {distinctCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Flavour / Item Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Tender coconut, Butter scotch, Candle"
                      value={newSubcategoryName}
                      onChange={(e) => setNewSubcategoryName(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={categories.length === 0 || isAddingSubcategory}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-100 hover:bg-purple-200 disabled:bg-slate-100 disabled:text-slate-400 text-purple-900 border border-purple-200 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isAddingSubcategory ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save</span>
                    )}
                  </button>
                </form>

                {/* 4. Add Item - Type / Product */}
                <form
                  onSubmit={handleCreateItem}
                  className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-2 text-purple-950 font-bold">
                    <Plus className="w-5 h-5 text-purple-600" />
                    <h3>4. Add Item</h3>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Category
                    </label>
                    <select
                      value={newItemCategory}
                      onChange={(e) => {
                        setNewItemCategory(e.target.value);
                        setNewItemSubcategory('');
                      }}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    >
                      {categories.length === 0 && <option value="">Create a category first</option>}
                      {distinctCategories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Flavour / Item
                    </label>
                    <select
                      value={newItemSubcategory}
                      onChange={(e) => setNewItemSubcategory(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    >
                      <option value="">General / None</option>
                      {getDistinctByName(
                        subcategories.filter((sc) => sc.category_id === newItemCategory)
                      ).map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Item - Type / Product Name
                    </label>
                    <input
                      type="text"
                      required
                      inputMode={
                        subcategories.find(
                          (subcategory) => subcategory.id === newItemSubcategory
                        )?.name.trim().toLowerCase() === 'assorted box'
                          ? 'numeric'
                          : undefined
                      }
                      placeholder={
                        subcategories.find(
                          (subcategory) => subcategory.id === newItemSubcategory
                        )?.name.trim().toLowerCase() === 'assorted box'
                          ? 'Number of flavours, e.g. 4'
                          : 'e.g., Medium, Large, Glass, Box etc'
                      }
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Unit Price (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      placeholder="450"
                      value={newItemPrice}
                      onChange={(e) => setNewItemPrice(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={categories.length === 0 || isCreatingItem}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isCreatingItem ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Adding Item...</span>
                      </>
                    ) : (
                      <span>Add to Menu</span>
                    )}
                  </button>
                </form>
              </div>

              {/* Right Column: Tabular Grouped-by-Category View */}
              <div className="lg:col-span-9 space-y-5">
                <div className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-3">
                  <div>
                    <h3 className="font-bold text-purple-950 text-base">
                      Update Details (Grouped by Category)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Edit item details in each row, then save changes from the category heading.
                    </p>
                  </div>
                  <div className="grid w-full min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    <select
                      value={menuEditorCategoryFilter}
                      onChange={(event) => {
                        setMenuEditorCategoryFilter(event.target.value);
                        setMenuEditorSubcategoryFilter('ALL');
                        setMenuEditorItemFilter('ALL');
                      }}
                      aria-label="Filter menu editor by category"
                      className="w-full min-w-0 rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-1.5 text-xs text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                    >
                      <option value="ALL">All Categories</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={menuEditorSubcategoryFilter}
                      onChange={(event) => {
                        setMenuEditorSubcategoryFilter(event.target.value);
                        setMenuEditorItemFilter('ALL');
                      }}
                      aria-label="Filter menu editor by subcategory"
                      className="w-full min-w-0 rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-1.5 text-xs text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                    >
                      <option value="ALL">All Subcategories</option>
                      {menuEditorAvailableSubcategories.map((subcategory) => (
                        <option key={subcategory.id} value={subcategory.id}>
                          {subcategory.name}
                        </option>
                      ))}
                      {menuEditorHasGeneralItems && (
                        <option value="GENERAL">General / None</option>
                      )}
                    </select>
                    <select
                      value={menuEditorItemFilter}
                      onChange={(event) => setMenuEditorItemFilter(event.target.value)}
                      aria-label="Filter menu editor by item"
                      className="w-full min-w-0 rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-1.5 text-xs text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                    >
                      <option value="ALL">All Items</option>
                      {menuEditorAvailableItems.map((item) => {
                        const categoryName =
                          categories.find(
                            (category) => String(category.id) === String(item.category_id)
                          )?.name || 'Uncategorized';
                        const subcategoryName =
                          subcategories.find(
                            (subcategory) =>
                              String(subcategory.id) === String(item.subcategory_id)
                          )?.name || 'General';
                        return (
                          <option key={item.id} value={item.id}>
                            {item.name}
                            {menuEditorCategoryFilter === 'ALL' ? ` · ${categoryName}` : ''}
                            {menuEditorSubcategoryFilter === 'ALL'
                              ? ` · ${subcategoryName}`
                              : ''}
                          </option>
                        );
                      })}
                    </select>
                    <div className="relative min-w-0 w-full">
                      <Search className="w-3.5 h-3.5 text-purple-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search flavour, item..."
                        value={menuEditorSearchQuery}
                        onChange={(e) => setMenuEditorSearchQuery(e.target.value)}
                        className="w-full min-w-0 bg-[#FAF8F5] border border-purple-200 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                      />
                      {menuEditorSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setMenuEditorSearchQuery('')}
                          aria-label="Clear menu editor search"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {categories.length === 0 ? (
                  <div className="bg-white border border-dashed border-purple-200 rounded-2xl p-10 text-center text-xs text-slate-400">
                    No categories yet.
                  </div>
                ) : (() => {
                  const menuSearchQ = menuEditorSearchQuery.trim().toLowerCase();
                  const visibleMenuCategoryCards = categories
                    .filter(
                      (category) =>
                        menuEditorCategoryFilter === 'ALL' ||
                        String(category.id) === String(menuEditorCategoryFilter)
                    )
                    .map((cat) => {
                      const catItems = items.filter(
                        (it) => String(it.category_id) === String(cat.id)
                      );
                      const catSubcats = subcategories.filter(
                        (sc) => String(sc.category_id) === String(cat.id)
                      );

                      const flavourRows = [];
                      catSubcats.forEach((sc) => {
                        const scItems = catItems.filter(
                          (it) => String(it.subcategory_id) === String(sc.id)
                        );
                        if (scItems.length > 0) {
                          flavourRows.push({
                            key: sc.id,
                            subcategoryObj: sc,
                            flavourName: sc.name,
                            items: scItems
                          });
                        }
                      });
                      const generalItems = catItems.filter(
                        (it) =>
                          !it.subcategory_id ||
                          !catSubcats.some((sc) => String(sc.id) === String(it.subcategory_id))
                      );
                      generalItems.forEach((it) => {
                        flavourRows.push({
                          key: `${cat.id}-direct-${it.id}`,
                          subcategoryObj: null,
                          flavourName: it.name,
                          items: [it]
                        });
                      });

                      const catMatchesSearch =
                        !menuSearchQ || cat.name.toLowerCase().includes(menuSearchQ);
                      const filteredFlavourRows = flavourRows
                        .filter((row) => {
                          if (menuEditorSubcategoryFilter === 'ALL') return true;
                          if (menuEditorSubcategoryFilter === 'GENERAL') {
                            return !row.subcategoryObj;
                          }
                          return (
                            String(row.subcategoryObj?.id) === menuEditorSubcategoryFilter
                          );
                        })
                        .map((row) => {
                          const selectedItems = row.items.filter(
                            (item) =>
                              menuEditorItemFilter === 'ALL' ||
                              String(item.id) === menuEditorItemFilter
                          );
                          if (selectedItems.length === 0) return null;
                          if (
                            !menuSearchQ ||
                            catMatchesSearch ||
                            row.flavourName.toLowerCase().includes(menuSearchQ)
                          ) {
                            return { ...row, items: selectedItems };
                          }
                          const matchedItems = selectedItems.filter((item) =>
                            item.name.toLowerCase().includes(menuSearchQ)
                          );
                          return matchedItems.length > 0
                            ? { ...row, items: matchedItems }
                            : null;
                        })
                        .filter(Boolean);

                      const hasSpecificMenuFilter =
                        menuEditorSubcategoryFilter !== 'ALL' ||
                        menuEditorItemFilter !== 'ALL';
                      if (
                        filteredFlavourRows.length === 0 &&
                        ((menuSearchQ && !catMatchesSearch) || hasSpecificMenuFilter)
                      ) {
                        return null;
                      }

                      const categoryHasBilledItems =
                        catItems.some((it) => billedItemIds.has(it.id)) ||
                        bills.some((bill) =>
                          (bill.items || []).some(
                            (line) =>
                              (line.category_name || '').trim().toLowerCase() ===
                              cat.name.trim().toLowerCase()
                          )
                        );
                      const categoryHasUnsavedChanges = catItems.some(
                        (item) => Boolean(menuItemDrafts[item.id])
                      );
                      const isSavingCategory = savingMenuCategoryIds.has(cat.id);

                      return (
                        <div
                          key={cat.id}
                          className="bg-white border border-purple-100 shadow-xs rounded-2xl"
                        >
                          <div className="sticky top-28 sm:top-16 z-20 rounded-t-2xl px-5 py-3.5 bg-purple-50/95 backdrop-blur border-b border-purple-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-purple-950 text-sm">
                                {cat.name}
                              </span>
                              <button
                                type="button"
                                disabled={!categoryHasUnsavedChanges || isSavingCategory}
                                onClick={() =>
                                  handleSaveMenuCategory(cat.id, cat.name, catItems)
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                                  categoryHasUnsavedChanges && !isSavingCategory
                                    ? 'bg-purple-700 hover:bg-purple-600 text-white cursor-pointer'
                                    : 'bg-slate-200/70 text-slate-400 cursor-not-allowed'
                                }`}
                              >
                                {isSavingCategory ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <>
                                    <Save className="w-3 h-3" />
                                    <span>Save</span>
                                  </>
                                )}
                              </button>
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white border border-purple-200 text-purple-800">
                                {catItems.length} {catItems.length === 1 ? 'item' : 'items'}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-3">
                              <span className="text-xs font-semibold text-purple-700">
                                Total Count:{' '}
                                {catItems.reduce(
                                  (sum, it) =>
                                    sum +
                                    shopStocks
                                      .filter((ss) => ss.item_id === it.id)
                                      .reduce((s, ss) => s + (Number(ss.stock) || 0), 0),
                                  0
                                )}
                              </span>
                              <button
                                type="button"
                                disabled={categoryHasBilledItems && !isSuperAdmin}
                                onClick={() => handleDeleteCategoryGroup(cat)}
                                title={
                                  categoryHasBilledItems && !isSuperAdmin
                                    ? `Cannot delete "${cat.name}" — it has billed items`
                                    : `Delete category "${cat.name}"`
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                                  categoryHasBilledItems && !isSuperAdmin
                                    ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                    : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700 cursor-pointer'
                                }`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete Category</span>
                              </button>
                            </div>
                          </div>

                          <div className="w-full">
                            <table className="w-full table-fixed text-left border-collapse">
                              <thead>
                                <tr className="bg-[#FAF8F5] border-b border-purple-100 text-[11px] uppercase tracking-wider text-slate-500">
                                  <th className="w-32 px-2 py-2.5 sm:w-48 sm:px-4">Flavour / Item</th>
                                  <th className="px-2 py-2.5 sm:px-4">Types, Stock Count & Price (₹)</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-purple-50 text-sm">
                                {filteredFlavourRows.length === 0 ? (
                                  <tr>
                                    <td
                                      colSpan={2}
                                      className="py-6 text-center text-slate-400 text-xs"
                                    >
                                      No product types in {cat.name} yet.
                                    </td>
                                  </tr>
                                ) : (
                                  filteredFlavourRows.map((row) => {
                                    const subcatHasBilledItems =
                                      Boolean(row.subcategoryObj) &&
                                      (catItems.some(
                                        (item) =>
                                          String(item.subcategory_id) ===
                                            String(row.subcategoryObj.id) &&
                                          billedItemIds.has(item.id)
                                      ) ||
                                        bills.some((bill) =>
                                          (bill.items || []).some(
                                            (line) =>
                                              (line.subcategory_name || '').trim().toLowerCase() ===
                                                row.subcategoryObj.name.trim().toLowerCase() &&
                                              (line.category_name || '').trim().toLowerCase() ===
                                                cat.name.trim().toLowerCase()
                                          )
                                        ));

                                    return (
                                      <tr key={row.key} className="hover:bg-[#FAF8F5]/70 align-middle">
                                        <td className="px-2 py-2.5 font-bold text-purple-950 text-xs sm:px-4 sm:text-sm">
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="truncate">{row.flavourName}</span>
                                            {row.subcategoryObj && (
                                              <button
                                                type="button"
                                                disabled={subcatHasBilledItems && !isSuperAdmin}
                                                onClick={() =>
                                                  handleDeleteSubcategoryGroup(cat, row.subcategoryObj)
                                                }
                                                title={
                                                  subcatHasBilledItems && !isSuperAdmin
                                                    ? `Cannot delete "${row.flavourName}" — has billed items`
                                                    : `Delete sub-category "${row.flavourName}"`
                                                }
                                                className={`p-1 rounded-md border transition-colors shrink-0 ${
                                                  subcatHasBilledItems && !isSuperAdmin
                                                    ? 'bg-slate-100 border-slate-200 text-slate-300 cursor-not-allowed'
                                                    : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-600 cursor-pointer'
                                                }`}
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </button>
                                            )}
                                          </div>
                                        </td>
                                        <td className="min-w-0 px-2 py-2.5 sm:px-4">
                                          <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
                                            {row.items.map((it) => {
                                              const typeCount = shopStocks
                                                .filter((ss) => ss.item_id === it.id)
                                                .reduce((s, ss) => s + (Number(ss.stock) || 0), 0);
                                              return (
                                                <MenuItemEditor
                                                  key={it.id}
                                                  item={it}
                                                  categories={categories}
                                                  shops={shops}
                                                  isBilled={billedItemIds.has(it.id)}
                                                  canEditBilledItems={isSuperAdmin}
                                                  isAssortedBox={subcategories.some(
                                                    (subcategory) =>
                                                      String(subcategory.id) ===
                                                        String(it.subcategory_id) &&
                                                      subcategory.name.trim().toLowerCase() ===
                                                        'assorted box'
                                                  )}
                                                  typeCount={typeCount}
                                                  onDraftChange={handleMenuItemDraftChange}
                                                  onDeleteItem={handleDeleteCatalogItem}
                                                />
                                              );
                                            })}
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })
                    .filter(Boolean);

                  return visibleMenuCategoryCards.length === 0 ? (
                    <div className="bg-white border border-dashed border-purple-200 rounded-2xl p-10 text-center text-xs text-slate-400">
                      No menu items found
                      {menuEditorCategoryFilter !== 'ALL'
                        ? ` in ${
                            categories.find(
                              (category) => String(category.id) === String(menuEditorCategoryFilter)
                            )?.name || 'the selected category'
                          }`
                        : ''}
                      {menuSearchQ ? ` matching "${menuEditorSearchQuery}"` : ''}.
                    </div>
                  ) : (
                    <div className="space-y-5">{visibleMenuCategoryCards}</div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* ADMIN TAB 3: SHOPS CREATION, DATABASE USERS & PASSWORD MANAGEMENT */}
          {adminTab === 'users' && isAdmin && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Create Shop & Add New User to DB */}
              <div className="lg:col-span-4 space-y-6">
                <form
                  onSubmit={handleCreateShop}
                  className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-2 text-purple-950 font-bold">
                    <Store className="w-5 h-5 text-purple-600" />
                    <h3>Create Shop</h3>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Shop Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Olive Cakes"
                      value={newShopName}
                      onChange={(e) => setNewShopName(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Unique Sales Profile Name (1 per Shop)
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., POS-CITY-01"
                      value={newShopSalesProfile}
                      onChange={(e) => setNewShopSalesProfile(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Location (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., MG Road"
                      value={newShopLocation}
                      onChange={(e) => setNewShopLocation(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isCreatingShop}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isCreatingShop ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Creating Shop...</span>
                      </>
                    ) : (
                      <span>Create Shop</span>
                    )}
                  </button>
                </form>

                <form
                  onSubmit={handleAddDbUser}
                  className="bg-white border border-purple-100 shadow-xs rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center gap-2 text-purple-950 font-bold">
                    <UserPlus className="w-5 h-5 text-purple-600" />
                    <h3>Create User</h3>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., shop1_admin"
                      value={newUserUsername}
                      onChange={(e) => setNewUserUsername(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      placeholder="Min 4 characters"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Role
                    </label>
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value)}
                      className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                    >
                      <option value="staff">Sales Profile / Cashier (Billing Only)</option>
                      <option value="shop-admin">Shop Admin (Billing + Shop Dashboard)</option>
                      <option value="admin">Admin (All Operations Except Bill Changes)</option>
                      {isSuperAdmin && (
                        <option value="superadmin">Super Admin (All Shops & Settings)</option>
                      )}
                    </select>
                  </div>

                  {(newUserRole === 'shop-admin' || newUserRole === 'staff') && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Assign to Shop
                      </label>
                      <select
                        value={newUserShopId}
                        onChange={(e) => setNewUserShopId(e.target.value)}
                        className="w-full bg-[#FAF8F5] border border-purple-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-purple-500 focus:bg-white"
                      >
                        {shops.length === 0 && <option value="">Create a shop first</option>}
                        {shops.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.sales_profile_name})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isAddingUser}
                    className="w-full py-2.5 px-4 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:bg-slate-200 disabled:text-slate-400 text-white font-semibold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                  >
                    {isAddingUser ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Saving User...</span>
                      </>
                    ) : (
                      <span>Save User</span>
                    )}
                  </button>
                </form>
              </div>

              {/* Saved Database Users Table */}
              <div className="lg:col-span-8 bg-white border border-purple-100 shadow-xs rounded-2xl overflow-hidden">
                <div className="p-5 border-b border-purple-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-purple-950 text-base">
                      Registered Users
                    </h3>
                    <p className="text-xs text-slate-500">
                      Manage User Accounts.
                    </p>
                  </div>
                  {currentLoggedInUser && (
                    <span className="max-w-full break-words text-xs font-semibold px-2.5 py-1 rounded-full bg-purple-100 text-purple-800">
                      Signed in as: {currentLoggedInUser.username}
                    </span>
                  )}
                </div>

                <div>
                  <table className="responsive-stack-table w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8F5] border-b border-purple-100 text-xs uppercase tracking-wider text-slate-500">
                        <th className="py-3.5 px-5">Username</th>
                        <th className="py-3.5 px-4">Role & Shop</th>
                        <th className="py-3.5 px-4">Update Password</th>
                        <th className="py-3.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-purple-50 text-sm">
                      {dbUsers.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-10 text-center text-slate-400 text-xs">
                            No database users added yet. Add a user on the left to store credentials in Supabase.
                          </td>
                        </tr>
                      ) : (
                        dbUsers.map((u) => {
                          const assignedShopObj = shops.find((s) => s.id === u.shop_id);
                          return (
                            <UserRow
                              key={u.id}
                              user={u}
                              assignedShopName={assignedShopObj?.name}
                              shops={shops}
                              canChangeRole={
                                isSuperAdmin && String(currentLoggedInUser?.id) !== String(u.id)
                              }
                              isCurrentUser={
                                isSuperAdmin &&
                                String(currentLoggedInUser?.id) === String(u.id)
                              }
                              onUpdatePassword={handleUpdateDbUserPassword}
                              onUpdateRole={handleUpdateDbUserRole}
                              onDelete={handleDeleteDbUser}
                            />
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      )}

      {/* Edit Cake Order Modal (Admin Orders Dashboard) */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-purple-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-purple-100">
              <h3 className="font-bold text-purple-950 text-base flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-purple-600" />
                Edit Cake Order
              </h3>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="p-1.5 rounded-lg bg-[#FAF8F5] hover:bg-purple-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateOrderDetails} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                {['Regular', 'Theme'].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setEditingOrder((prev) => ({ ...prev, order_type: type }))}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      (editingOrder.order_type || 'Regular') === type
                        ? 'bg-purple-50 border-purple-600 text-purple-900'
                        : 'bg-white border-purple-100 text-slate-600'
                    }`}
                  >
                    {type === 'Regular' ? '🍰 Regular Cake' : '✨ Theme/Designer Cake'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingOrder.customer_name || ''}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({ ...prev, customer_name: e.target.value }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Contact Phone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={editingOrder.contact_phone || ''}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({ ...prev, contact_phone: e.target.value }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Delivery Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={editingOrder.order_date || ''}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({ ...prev, order_date: e.target.value }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Due Time
                  </label>
                  <input
                    type="time"
                    value={editingOrder.order_time || ''}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({ ...prev, order_time: e.target.value }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Cake Flavor *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingOrder.cake_flavor || ''}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({ ...prev, cake_flavor: e.target.value }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Quantity / Size *
                  </label>
                  <select
                    required={!editingOrder.isCustomSize}
                    value={editingOrder.isCustomSize ? '__CUSTOM__' : editingOrder.cake_size || ''}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({
                        ...prev,
                        cake_size: e.target.value === '__CUSTOM__' ? '' : e.target.value,
                        isCustomSize: e.target.value === '__CUSTOM__'
                      }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                  >
                    <option value="">Choose a size</option>
                    {availableCakeSizes.map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Add custom size</option>
                  </select>
                  {editingOrder.isCustomSize && (
                    <input
                      type="text"
                      required
                      placeholder="Enter custom size"
                      value={editingOrder.cake_size || ''}
                      onChange={(e) =>
                        setEditingOrder((prev) => ({ ...prev, cake_size: e.target.value }))
                      }
                      className="mt-2 w-full bg-white border border-purple-300 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600"
                    />
                  )}
                </div>
              </div>

              {editingOrder.order_type === 'Theme' && (
                <div className="bg-purple-50/50 border border-purple-200 rounded-xl p-3 space-y-2.5">
                  <div>
                    <label className="block text-xs font-bold text-purple-900 mb-1">
                      Theme Design Specifications *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={editingOrder.theme_specs || ''}
                      onChange={(e) =>
                        setEditingOrder((prev) => ({ ...prev, theme_specs: e.target.value }))
                      }
                      className="w-full bg-white border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Wishes Written on Cake
                </label>
                <input
                  type="text"
                  value={editingOrder.wishes_on_cake || ''}
                  onChange={(e) =>
                    setEditingOrder((prev) => ({ ...prev, wishes_on_cake: e.target.value }))
                  }
                  className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Total Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={editingOrder.total_amount ?? ''}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({ ...prev, total_amount: e.target.value }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm font-bold text-purple-950 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Advance Paid (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingOrder.advance_paid ?? 0}
                    onChange={(e) =>
                      setEditingOrder((prev) => ({ ...prev, advance_paid: e.target.value }))
                    }
                    className="w-full bg-[#FAF8F5] border border-purple-200 rounded-xl px-3 py-2 text-sm font-bold text-purple-950 focus:outline-none focus:border-purple-600 focus:bg-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-purple-100">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingOrderEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-600 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                >
                  {isSavingOrderEdit ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingOtherOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]">
          <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl border border-purple-200 bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-purple-100 pb-3">
              <h3 className="flex items-center gap-2 text-base font-bold text-purple-950">
                <Edit3 className="h-4 w-4 text-purple-600" />
                Edit Other Item Order
              </h3>
              <button
                type="button"
                onClick={() => setEditingOtherOrder(null)}
                className="cursor-pointer rounded-lg bg-[#FAF8F5] p-1.5 text-slate-600 hover:bg-purple-100"
                aria-label="Close edit order"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateOtherOrder} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Customer Name *
                  <input
                    type="text"
                    required
                    value={editingOtherOrder.customer_name || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        customer_name: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Contact Phone *
                  <input
                    type="tel"
                    required
                    value={editingOtherOrder.contact_phone || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        contact_phone: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Order Date *
                  <input
                    type="date"
                    required
                    value={editingOtherOrder.order_date || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        order_date: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Order Time
                  <input
                    type="time"
                    value={editingOtherOrder.order_time || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        order_time: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Category *
                  <select
                    required
                    value={editingOtherOrder.editCategoryName || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        editCategoryName: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  >
                    <option value="">-- Choose category --</option>
                    {!categories.some(
                      (category) =>
                        category.name === editingOtherOrder.editCategoryName &&
                        !isCakeCategoryName(category.name)
                    ) &&
                      editingOtherOrder.editCategoryName && (
                        <option value={editingOtherOrder.editCategoryName}>
                          {editingOtherOrder.editCategoryName}
                        </option>
                      )}
                    {categories
                      .filter((category) => !isCakeCategoryName(category.name))
                      .map((category) => (
                        <option key={category.id} value={category.name}>
                          {category.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Item / Type *
                  <input
                    type="text"
                    required
                    value={editingOtherOrder.editItemName || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        editItemName: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Flavor / Item Group
                  <input
                    type="text"
                    value={editingOtherOrder.editFlavor || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        editFlavor: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Size
                  <input
                    type="text"
                    value={editingOtherOrder.editSize || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        editSize: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Quantity *
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={editingOtherOrder.editQuantity || ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        editQuantity: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Total Amount (₹) *
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={editingOtherOrder.total_amount ?? ''}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        total_amount: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm font-bold text-purple-950 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Advance Paid (₹)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editingOtherOrder.advance_paid ?? 0}
                    onChange={(event) =>
                      setEditingOtherOrder((prev) => ({
                        ...prev,
                        advance_paid: event.target.value
                      }))
                    }
                    className="mt-1 w-full rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm font-bold text-purple-950 focus:border-purple-600 focus:bg-white focus:outline-none"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-600">
                Description
                <textarea
                  rows={3}
                  value={editingOtherOrder.editDescription || ''}
                  onChange={(event) =>
                    setEditingOtherOrder((prev) => ({
                      ...prev,
                      editDescription: event.target.value
                    }))
                  }
                  className="mt-1 w-full resize-y rounded-xl border border-purple-200 bg-[#FAF8F5] px-3 py-2 text-sm text-slate-900 focus:border-purple-600 focus:bg-white focus:outline-none"
                />
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-purple-100 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingOtherOrder(null)}
                  className="cursor-pointer rounded-xl bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingOtherOrderEdit}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white hover:bg-purple-600 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                >
                  {isSavingOtherOrderEdit ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Changes'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

// Inline Row Component for Settling a Due Order on its Order Date
function DueOrderBillRow({ order, todayStr, onSettle, stockCandidates = [] }) {
  const [payMode, setPayMode] = useState('Cash');
  const [splitCash, setSplitCash] = useState('');
  const [splitUpi, setSplitUpi] = useState('');
  const [isSettling, setIsSettling] = useState(false);
  const [deductFromStock, setDeductFromStock] = useState(false);
  const [stockItemId, setStockItemId] = useState('');

  const dueAmount = Number(order.balance_due) || 0;
  const isRegularOrder = (order.order_type || 'Regular') === 'Regular';
  const isOverdue = (order.order_date || '') < todayStr;
  const isToday = (order.order_date || '') === todayStr;

  useEffect(() => {
    if (!stockCandidates.some((item) => String(item.id) === String(stockItemId))) {
      setStockItemId(stockCandidates.length === 1 ? String(stockCandidates[0].id) : '');
    }
  }, [stockCandidates, stockItemId]);

  const handleCashChange = (val) => {
    setSplitCash(val);
    if (val === '') {
      setSplitUpi('');
      return;
    }
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= dueAmount) {
      setSplitUpi(Math.max(0, dueAmount - parsed).toFixed(2));
    }
  };

  const handleUpiChange = (val) => {
    setSplitUpi(val);
    if (val === '') {
      setSplitCash('');
      return;
    }
    const parsed = parseFloat(val);
    if (!isNaN(parsed) && parsed >= 0 && parsed <= dueAmount) {
      setSplitCash(Math.max(0, dueAmount - parsed).toFixed(2));
    }
  };

  const handleClickSettle = async () => {
    if (isSettling) return;
    setIsSettling(true);
    try {
      await onSettle(
        order,
        payMode,
        splitCash,
        splitUpi,
        deductFromStock ? stockItemId : null
      );
    } finally {
      setIsSettling(false);
    }
  };

  return (
    <div
      className={`rounded-xl border p-3.5 space-y-3 ${
        isOverdue
          ? 'bg-rose-50/50 border-rose-200'
          : isToday
          ? 'bg-amber-50/50 border-amber-200'
          : 'bg-[#FAF8F5] border-purple-100'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-sm text-slate-900">
              {order.customer_name || order.order_ref}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                isOverdue
                  ? 'bg-rose-100 text-rose-800 border-rose-200'
                  : isToday
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : 'bg-purple-100 text-purple-800 border-purple-200'
              }`}
            >
              {isOverdue ? 'Overdue' : isToday ? 'Due Today' : order.order_date}
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            {order.cake_flavor ? `${order.cake_flavor} • ${order.cake_size || ''}` : order.order_ref}
            {order.order_time ? ` • ${formatTime12Hour(order.order_time)}` : ''}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Total: ₹{Number(order.total_amount).toFixed(2)} • Advance: ₹
            {Number(order.advance_paid || 0).toFixed(2)}
          </p>
        </div>

        <div className="text-right">
          <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Balance Due
          </span>
          <span className="text-base font-extrabold text-purple-900">
            ₹{dueAmount.toFixed(2)}
          </span>
        </div>
      </div>

      {isRegularOrder && (
        <div className="flex flex-wrap items-center gap-2 border-t border-purple-100/80 pt-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={deductFromStock}
              disabled={stockCandidates.length === 0 || isSettling}
              onChange={(event) => setDeductFromStock(event.target.checked)}
              className="accent-purple-700"
            />
            Reduce from available stock
          </label>
          {stockCandidates.length === 0 ? (
            <span className="text-[11px] text-slate-500">
              No matching stock item found.
            </span>
          ) : stockCandidates.length === 1 ? (
            <span className="text-[11px] text-slate-500">
              {stockCandidates[0].name} · {stockCandidates[0].stock} available
            </span>
          ) : (
            <select
              aria-label="Stock item to deduct"
              value={stockItemId}
              disabled={isSettling}
              onChange={(event) => setStockItemId(event.target.value)}
              className="max-w-full rounded-lg border border-purple-200 bg-white px-2 py-1 text-[11px] text-slate-700"
            >
              <option value="">Select stock item</option>
              {stockCandidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {item.stock} available
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-purple-100/80">
        <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-purple-200">
          {['Cash', 'UPI', 'Split'].map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setPayMode(mode)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                payMode === mode
                  ? 'bg-purple-700 text-white'
                  : 'text-slate-600 hover:text-purple-900'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={isSettling || (deductFromStock && !stockItemId)}
          onClick={handleClickSettle}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-violet-700 hover:from-purple-500 hover:to-violet-600 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed"
        >
          {isSettling ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Billing...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Generate Bill (₹{dueAmount.toFixed(2)})</span>
            </>
          )}
        </button>
      </div>

      {payMode === 'Split' && (
        <div className="grid grid-cols-2 gap-2 pt-1">
          <input
            type="number"
            step="0.01"
            min="0"
            placeholder="Cash (₹)"
            value={splitCash}
            onChange={(e) => handleCashChange(e.target.value)}
            className="bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-600"
          />
          <input
            type="number"
            step="0.01"
            min="0"
            placeholder="UPI (₹)"
            value={splitUpi}
            onChange={(e) => handleUpiChange(e.target.value)}
            className="bg-white border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-purple-950 focus:outline-none focus:border-purple-600"
          />
        </div>
      )}
    </div>
  );
}

// Helper Component for Inline Database User Password Management
function UserRow({
  user,
  assignedShopName,
  shops,
  canChangeRole,
  isCurrentUser,
  onUpdatePassword,
  onUpdateRole,
  onDelete
}) {
  const [passDraft, setPassDraft] = useState('');
  const [isSavingPass, setIsSavingPass] = useState(false);
  const [roleDraft, setRoleDraft] = useState(user.role);
  const [roleShopIdDraft, setRoleShopIdDraft] = useState(user.shop_id || '');
  const [isSavingRole, setIsSavingRole] = useState(false);
  let roleLabel = user.role;
  if (roleLabel === 'superadmin') roleLabel = 'Super Admin';
  else if (roleLabel === 'admin') roleLabel = 'Admin';

  useEffect(() => {
    setRoleDraft(user.role);
    setRoleShopIdDraft(user.shop_id || '');
  }, [user.role, user.shop_id]);

  const roleNeedsShop = roleDraft === 'staff' || roleDraft === 'shop-admin';
  const roleIsUnchanged =
    roleDraft === user.role &&
    String(roleShopIdDraft || '') === String(user.shop_id || '');

  const handleSavePass = async () => {
    if (!passDraft.trim() || isSavingPass) return;
    setIsSavingPass(true);
    try {
      await onUpdatePassword(user.id, passDraft);
      setPassDraft('');
    } finally {
      setIsSavingPass(false);
    }
  };

  const handleSaveRole = async () => {
    if (!canChangeRole || isSavingRole || roleIsUnchanged) return;
    setIsSavingRole(true);
    try {
      await onUpdateRole(user.id, roleDraft, roleShopIdDraft);
    } finally {
      setIsSavingRole(false);
    }
  };

  return (
    <tr className="hover:bg-[#FAF8F5]/80">
      <td data-label="Username" className="py-3.5 px-5 font-semibold text-slate-900">{user.username}</td>
      <td data-label="Role & Shop" className="py-3.5 px-4">
        <span className="px-2.5 py-1 rounded-md bg-purple-100 text-purple-800 text-xs font-semibold uppercase">
          {roleLabel}
        </span>
        {assignedShopName && (
          <span className="block text-xs text-slate-500 mt-1">Shop: {assignedShopName}</span>
        )}
        {canChangeRole && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              aria-label={`Role for ${user.username}`}
              value={roleDraft}
              onChange={(e) => setRoleDraft(e.target.value)}
              className="max-w-full bg-white border border-purple-200 rounded-lg px-2 py-1.5 text-xs text-purple-950 focus:outline-none focus:border-purple-600"
            >
              <option value="staff">Staff</option>
              <option value="shop-admin">Shop Admin</option>
              <option value="admin">Admin</option>
              <option value="superadmin">Super Admin</option>
            </select>
            {roleNeedsShop && (
              <select
                aria-label={`Assigned shop for ${user.username}`}
                value={roleShopIdDraft}
                onChange={(e) => setRoleShopIdDraft(e.target.value)}
                className="max-w-full bg-white border border-purple-200 rounded-lg px-2 py-1.5 text-xs text-purple-950 focus:outline-none focus:border-purple-600"
              >
                <option value="">Select shop</option>
                {shops.map((shop) => (
                  <option key={shop.id} value={shop.id}>
                    {shop.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleSaveRole}
              disabled={
                isSavingRole ||
                roleIsUnchanged ||
                (roleNeedsShop && !roleShopIdDraft)
              }
              className="inline-flex items-center gap-1 rounded-lg bg-purple-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-600 disabled:bg-slate-100 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
            >
              {isSavingRole ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save Role
            </button>
          </div>
        )}
        {!canChangeRole && isCurrentUser && (
          <span className="block mt-1 text-[11px] text-slate-500">Your own role cannot be changed here.</span>
        )}
      </td>
      <td data-label="Update Password" className="py-3.5 px-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            placeholder="New password"
            value={passDraft}
            onChange={(e) => setPassDraft(e.target.value)}
            className="w-full bg-[#FAF8F5] border border-purple-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white sm:w-36"
          />
          <button
            type="button"
            disabled={passDraft.trim().length < 4 || isSavingPass}
            onClick={handleSavePass}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              passDraft.trim().length >= 4 && !isSavingPass
                ? 'bg-purple-700 hover:bg-purple-600 text-white cursor-pointer'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'
            }`}
          >
            {isSavingPass ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save Password'}
          </button>
        </div>
      </td>
      <td data-label="Actions" className="py-3.5 px-5 text-right">
        <button
          type="button"
          onClick={() => onDelete(user)}
          title="Delete user"
          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </td>
    </tr>
  );
}