import React, { useState, useEffect, useMemo } from "react";
import { useCart } from "../context/CartContext";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { useShop } from "../context/ShopContext";
import { productApi, orderApi, ledgerApi } from "../api";
import { playSound, type SoundTone } from "../utils/sound";
import { requestNotificationPermission, sendSystemNotification } from "../utils/notifications";
import { QRCodeSVG } from "qrcode.react";
import {
  Search, ShoppingCart, Plus, CreditCard, ShoppingBag, X, LayoutGrid, ChevronLeft, ChevronRight,
  BookOpen, Package, History as LedgerIcon, Clock, Phone, Volume2
} from "lucide-react";
import { Navbar } from "../components/Navbar";
import { CartDrawer, Quantity, type Method } from "../components/CartDrawer";
import { productPhoto } from "../utils/productPhoto";

const pack = (name: string) => name.match(/\(([^)]+)\)/)?.[1] || "";

/* ── Device detection hook ── */
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const fn = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);
  return isMobile;
}

/* ── Sai Baba devotional colour tokens ── */
const SAI = {
  saffron:    "#f97316",
  saffronDp:  "#ea580c",
  gold:       "#d97706",
  goldLight:  "#fef3c7",
  maroon:     "#7f1d1d",
  maroonMid:  "#991b1b",
  cream:      "#fffbf5",
  creamDk:    "#fef3e2",
  text:       "#1c0a00",
  textMuted:  "#a16207",
};

export const CustomerDashboard: React.FC = () => {
  const { user } = useAuth();
  const { cart, addToCart, cartCount, syncCatalog, clearCart, cartTotal } = useCart();
  const { showToast } = useToast();
  const { isShopOpen } = useShop();
  const isMobile = useIsMobile();

  // Page layout
  const [activeTab, setActiveTab] = useState<"catalog" | "orders">(() => isShopOpen ? "catalog" : "orders");
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    if (!isShopOpen) {
      setActiveTab("orders");
    }
  }, [isShopOpen]);

  // State for selected price variant per product group name
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});

  // Helper to extract base product name
  const getBaseProductName = (name: string) => {
    // Strip parentheses e.g. "milk biscuit (Pack)" -> "milk biscuit"
    const cleaned = name.replace(/\s*\([^)]*\)/g, "").trim();
    // Capitalize each word nicely e.g. "milk biscuit" -> "Milk Biscuit"
    return cleaned.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ");
  };

  // Data
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sort, setSort] = useState("default");
  const rail = React.useRef<HTMLDivElement>(null);
  const clearSearch = () => { setCategory(""); setSearch(""); rail.current?.scrollTo(0, 0); };

  // Checkout
  const [checkoutSubmitting, setCheckoutSubmitting] = useState(false);
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState<any>(null);
  const [upiTxnRef, setUpiTxnRef] = useState("");
  const [submittingTxnRef, setSubmittingTxnRef] = useState(false);

  // Ledger settlement
  const [ledgerPayModalOpen, setLedgerPayModalOpen] = useState(false);
  const [ledgerPayAmount, setLedgerPayAmount] = useState("");
  const [ledgerUpiTxnRef, setLedgerUpiTxnRef] = useState("");
  const [submittingLedgerUpi, setSubmittingLedgerUpi] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [ledgerModalOpen, setLedgerModalOpen] = useState(false);

  const [upiConfig, setUpiConfig] = useState<{ upiVpa: string; upiName: string; adminPhone: string }>(() => {
    const localVpa = localStorage.getItem("saibaba_merchant_vpa");
    const localPhone = localStorage.getItem("saibaba_admin_phone");
    return {
      upiVpa: localVpa || "karthikn221005@oksbi",
      upiName: "karthi keyan",
      adminPhone: localPhone || "9123456789"
    };
  });

  const [customerSoundTone, setCustomerSoundTone] = useState<SoundTone>(
    () => (localStorage.getItem("customer_sound_tone") as SoundTone) || "CHIME"
  );
  const [showCustomerSoundSettings, setShowCustomerSoundSettings] = useState(false);

  const handleUpdateCustomerSoundTone = (tone: SoundTone) => {
    setCustomerSoundTone(tone);
    localStorage.setItem("customer_sound_tone", tone);
    playSound(tone, 0.4);
  };

  // Ref for tracking packed orders to trigger push notification alerts
  const prevPackedOrdersRef = React.useRef<Set<string>>(new Set());

  const getNotifiedPackedOrders = (): Set<string> => {
    try {
      const raw = localStorage.getItem("saibaba_notified_packed_orders");
      return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch {
      return new Set();
    }
  };

  const saveNotifiedPackedOrder = (orderId: string) => {
    try {
      const notifiedSet = getNotifiedPackedOrders();
      notifiedSet.add(orderId);
      localStorage.setItem("saibaba_notified_packed_orders", JSON.stringify(Array.from(notifiedSet)));
    } catch {}
  };

  /* ── Data loading ── */
  const loadData = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const prodData = await productApi.list({ activeOnly: true });
      setProducts(prodData.products);
      syncCatalog(prodData.products);
      setLoadError(false);
      setLoading(false);
      const ordData = await orderApi.list();
      if (ordData?.orders) {
        const currentlyPacked = new Set<string>(
          ordData.orders.filter((o: any) => o.status === "PACKED").map((o: any) => o.id)
        );
        const alreadyNotified = getNotifiedPackedOrders();

        if (isSilent) {
          // Background polling check: trigger push notification ONLY when order status newly becomes PACKED
          for (const id of currentlyPacked) {
            if (!prevPackedOrdersRef.current.has(id) && !alreadyNotified.has(id)) {
              sendSystemNotification(
                "🎉 Order Ready for Pickup!",
                `${user?.name || "Customer"}, your order is packed and ready for pickup!`
              );
              saveNotifiedPackedOrder(id);
            }
          }
        } else {
          // Initial load on login: silently mark all existing PACKED orders as notified (no popups on login)
          currentlyPacked.forEach(id => saveNotifiedPackedOrder(id));
        }

        prevPackedOrdersRef.current = new Set([...currentlyPacked, ...alreadyNotified]);
        setOrders(ordData.orders);
      }
      const ledData = await ledgerApi.getLedger();
      setLedger(ledData);

      // Only fetch store config on initial load (not on background poll loop)
      if (!isSilent) {
        const config = await fetch(`${import.meta.env.VITE_API_BASE || "/api"}/config`).then(r => r.json()).catch(() => ({}));
        const localVpa = localStorage.getItem("saibaba_merchant_vpa");
        const localPhone = localStorage.getItem("saibaba_admin_phone");
        setUpiConfig({
          upiVpa: localVpa || config.upiVpa || "karthikn221005@oksbi",
          upiName: config.upiName || "karthi keyan",
          adminPhone: localPhone || config.adminPhone || "9123456789"
        });
      }
    } catch (err: any) {
      if (!isSilent) { setLoadError(true); showToast(err.message || "Failed to load data.", "error"); }
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    requestNotificationPermission();
    loadData();
    const interval = setInterval(() => loadData(true), 25000);
    return () => clearInterval(interval);
  }, [customerSoundTone]);
  const RESTRICTED_TERMS = ["tobacco", "cigarette", "cigerette", "cigar", "beedi", "bidi", "gutkha", "gutka", "paan", "drug", "smoke", "liquor", "alcohol"];

  const isRestricted = (text: string) => {
    if (!text) return false;
    const lower = text.toLowerCase();
    return RESTRICTED_TERMS.some(term => lower.includes(term));
  };

  /* ── Derived ── */
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.category) {
        p.category.split(",").forEach((c: string) => set.add(c.trim()));
      }
    });
    const list = Array.from(set).filter(Boolean);
    return list.sort((a, b) => {
      const aRest = isRestricted(a);
      const bRest = isRestricted(b);
      if (aRest && !bRest) return 1;
      if (!aRest && bRest) return -1;
      return a.localeCompare(b);
    });
  }, [products]);

  const categoryWithThumbnails = useMemo(() => {
    return categories.map(cat => {
      const match = products.find(p => p.imageUrl && p.category?.split(",").some((c: string) => c.trim() === cat));
      return { categoryName: cat, image: match?.imageUrl };
    });
  }, [categories, products]);

  const filteredProducts = useMemo(() => {
    const terms = search.toLowerCase().trim().split(/\s+/);
    const result = products.filter(p => {
      const text = [p.name, p.category].join(" ").toLowerCase();
      return terms.every(term => text.includes(term)) &&
        (!category || p.category?.split(",").some((c: string) => c.trim() === category));
    });

    // Force non-restricted products (Biscuits, Dairy, Grains) to top, and Cigarette/Tobacco to bottom
    return [...result].sort((a, b) => {
      const aRest = isRestricted(a.name) || isRestricted(a.category);
      const bRest = isRestricted(b.name) || isRestricted(b.category);
      if (aRest && !bRest) return 1;
      if (!aRest && bRest) return -1;
      return a.name.localeCompare(b.name);
    });
  }, [products, search, category]);

  // Group variants by base name
  const groupedProductsMap = useMemo(() => {
    const map = new Map<string, any[]>();
    filteredProducts.forEach(p => {
      const baseName = getBaseProductName(p.name);
      if (!map.has(baseName)) {
        map.set(baseName, []);
      }
      map.get(baseName)!.push(p);
    });
    return map;
  }, [filteredProducts]);

  const displayProductGroups = useMemo(() => {
    const groups: { baseName: string; variants: any[]; currentProduct: any }[] = [];
    groupedProductsMap.forEach((rawVariants, baseName) => {
      const variants = [...rawVariants].sort((a, b) => a.price - b.price);
      const currentProduct = variants.find(v => v.id === selectedVariants[baseName]) || variants.find(v => v.stockQty > 0) || variants[0];
      groups.push({ baseName, variants, currentProduct });
    });
    if (sort !== "default") {
      groups.sort(({ currentProduct: a }, { currentProduct: b }) => {
        const restricted = Number(isRestricted(a.name) || isRestricted(a.category)) - Number(isRestricted(b.name) || isRestricted(b.category));
        if (restricted) return restricted;
        if (sort === "stock") return Number(!a.stockQty) - Number(!b.stockQty);
        return (a.price - b.price) * (sort === "asc" ? 1 : -1);
      });
    }
    return groups;
  }, [groupedProductsMap, selectedVariants, sort]);

  const monthsList = useMemo(() => {
    if (!ledger?.entries) return [];
    return Array.from(new Set(
      ledger.entries.map((e: any) => new Date(e.createdAt).toLocaleString("en-IN", { month: "long" }))
    )) as string[];
  }, [ledger?.entries]);

  const filteredLedgerEntries = useMemo(() => {
    if (!ledger?.entries) return [];
    if (!selectedMonth) return ledger.entries;
    return ledger.entries.filter((e: any) =>
      new Date(e.createdAt).toLocaleString("en-IN", { month: "long" }).toLowerCase() === selectedMonth.toLowerCase()
    );
  }, [ledger?.entries, selectedMonth]);

  const monthlySpendingTotal = useMemo(() =>
    filteredLedgerEntries
      .filter((e: any) => e.type === "DEBIT" && e.status === "APPROVED")
      .reduce((s: number, e: any) => s + e.amount, 0),
    [filteredLedgerEntries]);

  /* ── UPI deep links ── */
  const buildUpiLink = (vpa: string, name: string, amount: string, note: string) =>
    `upi://pay?pa=${vpa}&pn=${encodeURIComponent(name)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;

  const upiDeepLink = useMemo(() => {
    if (!pendingPaymentOrder) return "";
    return buildUpiLink(
      upiConfig.upiVpa, upiConfig.upiName,
      pendingPaymentOrder.totalAmount.toFixed(2),
      `Order ${pendingPaymentOrder.id.slice(0, 8)}`
    );
  }, [pendingPaymentOrder, upiConfig]);

  const ledgerUpiLink = useMemo(() => {
    if (!ledgerPayAmount) return "";
    return buildUpiLink(
      upiConfig.upiVpa, upiConfig.upiName,
      parseFloat(ledgerPayAmount).toFixed(2),
      "Settle Khata"
    );
  }, [ledgerPayAmount, upiConfig]);

  /* ── Handlers ── */
  const [requestingNotebookLoading, setRequestingNotebookLoading] = useState(false);
  const handleRequestNotebook = async () => {
    setRequestingNotebookLoading(true);
    try {
      await ledgerApi.requestNotebook();
      showToast("Notebook activation request submitted!", "success");
      setTimeout(() => window.location.reload(), 1000);
    } catch (err: any) {
      showToast(err.message || "Failed to request notebook.", "error");
    } finally {
      setRequestingNotebookLoading(false);
    }
  };

  const handleLedgerSettleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerUpiTxnRef.trim()) { showToast("Enter the UTR number.", "warning"); return; }
    if (!ledgerPayAmount || parseFloat(ledgerPayAmount) <= 0) { showToast("Enter a valid amount.", "warning"); return; }
    setSubmittingLedgerUpi(true);
    try {
      await ledgerApi.submitLedgerUpiSettle({ amount: parseFloat(ledgerPayAmount), upiTxnRef: ledgerUpiTxnRef });
      showToast("UPI reference submitted for ledger credit!", "success");
      setLedgerPayModalOpen(false);
      setLedgerUpiTxnRef("");
      const ledData = await ledgerApi.getLedger();
      setLedger(ledData);
    } catch (err: any) {
      showToast(err.message || "Failed to submit ledger payment.", "error");
    } finally {
      setSubmittingLedgerUpi(false);
    }
  };

  const handleUpiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upiTxnRef.trim()) { showToast("Enter the UTR number.", "warning"); return; }
    setSubmittingTxnRef(true);
    try {
      await ledgerApi.submitUpiRef({ orderId: pendingPaymentOrder.id, upiTxnRef });
      showToast("UPI reference submitted! Admin will confirm shortly.", "success");
      setPendingPaymentOrder(null);
      setUpiTxnRef("");
      loadData();
    } catch (err: any) {
      showToast(err.message || "Failed to submit transaction reference.", "error");
    } finally {
      setSubmittingTxnRef(false);
    }
  };

  const invalidCart = loading || cart.some(item => item.quantity > item.stockQty || !products.some(p => p.id === item.id));
  const handleCheckout = async (method: Method) => {
    if (!cart.length || checkoutSubmitting || !isShopOpen || invalidCart) return;
    setCheckoutSubmitting(true);
    try {
      const res = await orderApi.place({
        items: cart.map(item => ({ productId: item.id, quantity: item.quantity })),
        paymentMethod: method,
      });
      showToast(res.message || "Order placed successfully!", "success");
      clearCart();
      setCartOpen(false);
      if (method === "UPI") setPendingPaymentOrder(res.order);
      clearSearch();
      setActiveTab("orders");
      window.scrollTo({ top: 0, behavior: "instant" });
      void loadData(true);
    } finally {
      setCheckoutSubmitting(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!window.confirm("Cancel this order? Inventory will be restored.")) return;
    try {
      await orderApi.updateStatus(orderId, "CANCELLED");
      showToast("Order cancelled.", "success");
      loadData();
    } catch (err: any) {
      showToast(err.message || "Failed to cancel order.", "error");
    }
  };

  const [canScroll, setCanScroll] = useState(false);
  useEffect(() => {
    const row = rail.current;
    if (!row) return;
    const observer = new ResizeObserver(() => setCanScroll(row.scrollWidth > row.clientWidth));
    observer.observe(row);
    return () => observer.disconnect();
  }, [activeTab, categoryWithThumbnails, search, loading, isShopOpen]);

  /* ─────────────────────── RENDER ──────────────────────── */
  return (
    <div className="storefront">
      <Navbar onCartToggle={() => setCartOpen(true)}>
        {isShopOpen && (
          <div className="shop-search">
            <Search size={20}/>
            <input aria-label="Search the store" value={search} placeholder="Search groceries, brands and more"
              onFocus={() => setActiveTab("catalog")} onChange={e => {
                setActiveTab("catalog");
                setSearch(e.target.value);
                window.scrollTo({ top: 0, behavior: "instant" });
              }} onKeyDown={e => { if (e.key === "Escape") clearSearch(); }}/>
            {search && <button aria-label="Clear search" onClick={() => setSearch("")}><X size={18}/></button>}
          </div>
        )}
      </Navbar>

      {/* ── STORE CLOSED BANNER NOTICE (ordering disabled) ── */}
      {!isShopOpen && (
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4">
          <div
            className="p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-md animate-slide-in"
            style={{ background: "linear-gradient(135deg, #7f1d1d, #991b1b)", color: "white", border: "1px solid rgba(253,230,138,0.3)" }}
          >
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl shrink-0" style={{ background: "rgba(253,230,138,0.15)", color: "#fde68a" }}>
                <Clock className="w-5 h-5 animate-pulse" />
              </div>
              <div>
                <h4 className="font-extrabold text-sm" style={{ color: "#fde68a" }}>
                  Store Currently Closed for New Orders
                </h4>
                <p className="text-xs mt-0.5" style={{ color: "rgba(254,243,199,0.8)" }}>
                  You can still view your <strong>Account Note</strong> ledger and past orders below. New order placement will reopen soon.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full shrink-0" style={{ background: "rgba(253,230,138,0.2)", color: "#fde68a" }}>
              CLOSED
            </span>
          </div>
        </div>
      )}

      <main className="store-width">
        <div className="shop-greeting">
          <img src="/images/sai-welcome.webp" alt=""/>
          <div><h1>Sai Ram, {user?.name.split(" ")[0]}</h1><p>{isShopOpen ? "Order here and pick up in store." : "View your orders and account."}</p></div>
          <nav aria-label="Customer shortcuts">
            <button aria-pressed={activeTab === "catalog"} disabled={!isShopOpen} onClick={() => { clearSearch(); setActiveTab("catalog"); }}><ShoppingBag size={17}/> Shop</button>
            <button aria-pressed={activeTab === "orders"} onClick={() => setActiveTab("orders")}><Package size={17}/> My orders</button>
            {user?.hasAccountNotebook && <button onClick={() => setLedgerModalOpen(true)}><BookOpen size={17}/> Khata</button>}
          </nav>
          <button onClick={() => setShowCustomerSoundSettings(true)} title="Order notification sound" aria-label="Order notification sound"><Volume2 size={18}/></button>
        </div>
        {activeTab === "orders" && (
          <div className="mb-5">
          {/* Account Balance Card */}
          {user?.hasAccountNotebook ? (
            <div
              className="sai-banner sm:col-span-2 rounded-2xl p-4 sm:p-6 relative overflow-hidden"
              style={{ minHeight: "120px" }}
            >
              <p className="text-[10px] uppercase font-bold tracking-widest" style={{ color: "rgba(253,230,138,0.7)" }}>
                Account Note Balance
              </p>
              <p className="text-3xl sm:text-4xl font-extrabold mt-1" style={{ color: (ledger?.balance || 0) < 0 ? "#fca5a5" : "#fde68a" }}>
                {(ledger?.balance || 0) < 0
                  ? `-₹${Math.abs(ledger?.balance || 0).toFixed(2)}`
                  : (ledger?.balance || 0) > 0
                  ? `₹${(ledger?.balance || 0).toFixed(2)}`
                  : "₹0.00"}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span
                  className="text-[10px] font-bold px-3 py-1 rounded-full border"
                  style={
                    (ledger?.balance || 0) < 0
                      ? { background: "rgba(239,68,68,0.2)", color: "#fca5a5", borderColor: "rgba(239,68,68,0.35)" }
                      : (ledger?.balance || 0) > 0
                      ? { background: "rgba(52,211,153,0.2)", color: "#6ee7b7", borderColor: "rgba(52,211,153,0.35)" }
                      : { background: "rgba(52,211,153,0.15)", color: "#6ee7b7", borderColor: "rgba(52,211,153,0.3)" }
                  }
                >
                  {(ledger?.balance || 0) < 0
                    ? `⚠ Payment Outstanding (₹${Math.abs(ledger?.balance || 0).toFixed(2)} Owed)`
                    : (ledger?.balance || 0) > 0
                    ? `✓ Advance Credit Available`
                    : "✓ Account Clear"}
                </span>
                <button
                  onClick={() => setLedgerModalOpen(true)}
                  className="text-[11px] font-bold underline cursor-pointer"
                  style={{ color: "#fde68a", background: "none", border: "none" }}
                >
                  View Account Note
                </button>
                {(ledger?.balance || 0) < 0 && (
                  <button
                    onClick={() => { setLedgerPayAmount(Math.abs(ledger.balance).toString()); setLedgerPayModalOpen(true); }}
                    className="btn-gold text-[11px] font-bold px-3 py-1.5 rounded-xl cursor-pointer"
                  >
                    Pay Off Balance
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div
              className="sai-banner sm:col-span-2 rounded-2xl p-4 sm:p-6 relative overflow-hidden"
              style={{ minHeight: "120px" }}
            >
              <p className="text-[10px] uppercase font-bold tracking-widest mb-1" style={{ color: "rgba(253,230,138,0.7)" }}>
                Account Note
              </p>
              <p className="font-bold text-base" style={{ color: "#fef3c7" }}>Activate your Account Note</p>
              <p className="text-xs mt-1 mb-3" style={{ color: "rgba(254,243,199,0.65)" }}>
                Buy groceries on credit, track statements, pay later.
              </p>
              {(!user?.notebookRequestStatus || user?.notebookRequestStatus === "NONE") ? (
                <button
                  onClick={handleRequestNotebook}
                  disabled={requestingNotebookLoading}
                  className="btn-gold text-xs font-bold px-4 py-2 rounded-xl cursor-pointer"
                >
                  {requestingNotebookLoading ? "Requesting..." : "Activate Account Note (₹1,000 Deposit)"}
                </button>
              ) : user?.notebookRequestStatus === "PENDING" ? (
                <span className="text-xs font-bold px-3 py-1 rounded-full" style={{ background: "rgba(253,230,138,0.2)", color: "#fde68a", border: "1px solid rgba(253,230,138,0.3)" }}>
                  Pending Verification — Please pay ₹1,000 deposit to owner
                </span>
              ) : (
                <span className="text-xs" style={{ color: "rgba(254,243,199,0.7)" }}>Processing…</span>
              )}
            </div>
          )}

          </div>
        )}

        {/* ── LOADING ── */}
        {loading && products.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24">
            <div
              className="w-12 h-12 rounded-full border-4 border-t-transparent animate-spin"
              style={{ borderColor: SAI.saffron, borderTopColor: "transparent" }}
            />
            <p className="mt-4 text-sm font-semibold" style={{ color: SAI.textMuted }}>
              🙏 Loading Sai Baba Store…
            </p>
          </div>
        ) : (
          <>
            {/* ══════════════════════════════════════════════
                TAB 1 — PRODUCT CATALOG
            ══════════════════════════════════════════════ */}
            {activeTab === "catalog" && isShopOpen && (
              <>
                {!search.trim() && (
                  <section className="category-section">
                    <div className="shop-row">
                      <h2>Shop by category</h2>
                      {canScroll && <div className="rail-buttons">
                        <button aria-label="Previous categories" onClick={() => rail.current?.scrollBy({ left: -340, behavior: "smooth" })}><ChevronLeft size={17}/></button>
                        <button aria-label="Next categories" onClick={() => rail.current?.scrollBy({ left: 340, behavior: "smooth" })}><ChevronRight size={17}/></button>
                      </div>}
                    </div>
                    <div className="category-rail" ref={rail}>
                      {[{ categoryName: "", image: "" }, ...categoryWithThumbnails].map(({ categoryName, image }) => (
                        <button key={categoryName} aria-pressed={category === categoryName} onClick={() => setCategory(categoryName)}>
                          <span>{image ? <img src={productPhoto(image)} alt="" loading="lazy"/> : categoryName ? <ShoppingBag size={30}/> : <LayoutGrid size={30}/>}</span>
                          {categoryName || "All items"}
                        </button>
                      ))}
                    </div>
                  </section>
                )}
                <section>
                  <div className="shop-row product-heading">
                    <h2 aria-live="polite">{search.trim() ? "Search results" : category || "All products"} <small>({filteredProducts.length})</small></h2>
                    <select aria-label="Sort products" value={sort} onChange={e => setSort(e.target.value)}>
                      <option value="default">Sort by</option>
                      <option value="asc">Price ↑</option>
                      <option value="desc">Price ↓</option>
                      <option value="stock">In stock first</option>
                    </select>
                  </div>
                  {search.trim() && category && <button className="shop-filter" onClick={() => setCategory("")}>{category} <X size={15}/></button>}
                  {displayProductGroups.length === 0 ? (
                    <div className="shop-empty">
                      <Search size={40}/>
                      <h3>{loadError ? "We couldn’t load the store" : products.length ? "No matching products" : "No products available yet"}</h3>
                      {products.length && !loadError ? <button onClick={clearSearch}>Show all products</button> : <button onClick={() => loadData()}>Try again</button>}
                    </div>
                  ) : (
                    <div className="shelf">
                      {displayProductGroups.map(({ baseName, variants, currentProduct: p }) => {
                        const qty = cart.find(item => item.id === p.id)?.quantity || 0;
                        return (
                          <article key={baseName}>
                            <div className="pack-image">
                              {p.imageUrl ? <img src={productPhoto(p.imageUrl)} alt={p.name} loading="lazy" decoding="async"/> : <ShoppingBag size={42}/>}
                              {p.stockQty > 0 && p.stockQty <= 5 && <span>Only {p.stockQty} left</span>}
                            </div>
                            <h3>{baseName}</h3>
                            {variants.length > 1 ? (
                              <select aria-label={"Choose pack for " + baseName} value={p.id} onChange={e => {
                                const id = e.target.value;
                                setSelectedVariants(prev => ({ ...prev, [baseName]: id }));
                              }}>
                                {variants.map(v => <option key={v.id} value={v.id}>{pack(v.name) || "Pack"} · ₹{v.price}{v.stockQty ? "" : " (sold out)"}</option>)}
                              </select>
                            ) : <small>{pack(p.name) || p.category?.split(",")[0]}</small>}
                            {p.stockQty > 5 && <span className="text-[11px] font-medium text-green-800">{p.stockQty} left</span>}
                            <div className="product-action">
                              <strong>₹{p.price}</strong>
                              {p.stockQty <= 0 ? <small>Sold out</small> : qty ?
                                <Quantity id={p.id} name={p.name} quantity={qty} max={p.stockQty}/> :
                                <button className="add-item" aria-label={"Add " + p.name} onClick={() => addToCart(p)}>ADD <Plus size={14}/></button>}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}

            {/* ══════════════════════════════════════════════
                TAB 2 — ORDERS LIST
            ══════════════════════════════════════════════ */}
            {activeTab === "orders" && (
              <div className="rounded-2xl overflow-hidden" style={{ background: "white", border: "1px solid rgba(249,115,22,0.15)", boxShadow: "0 2px 12px rgba(249,115,22,0.06)" }}>
                <div className="p-4 sm:p-6" style={{ borderBottom: "1px solid rgba(249,115,22,0.1)" }}>
                  <h2 className="text-base sm:text-lg font-bold" style={{ color: SAI.maroon }}>My Purchase History</h2>
                  <p className="text-xs mt-0.5" style={{ color: SAI.textMuted }}>Track and review all your orders</p>
                </div>

                {orders.length === 0 ? (
                  <div className="text-center py-20">
                    <Package className="w-12 h-12 mx-auto mb-3" style={{ color: "rgba(249,115,22,0.2)" }} />
                    <p className="font-semibold" style={{ color: SAI.textMuted }}>No orders yet.</p>
                  </div>
                ) : (
                  /* Mobile: card list | Desktop: table */
                  isMobile ? (
                    <div className="divide-y" style={{ borderColor: "rgba(249,115,22,0.08)" }}>
                      {orders.map(o => (
                        <div key={o.id} className="p-4">
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-mono text-xs font-bold" style={{ color: SAI.maroon }}>#{o.id.slice(0, 8)}</span>
                            <span
                              className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                              data-order-status={o.status}
                            >
                              {o.status === "PACKED" ? "READY FOR PICKUP" : o.status}
                            </span>
                          </div>
                          <div className="flex justify-between text-xs mb-1">
                            <span style={{ color: SAI.textMuted }}>
                              {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                            </span>
                            <span className="font-bold" style={{ color: SAI.saffron }}>{o.paymentMethod}</span>
                          </div>
                          <p className="text-lg font-extrabold" style={{ color: SAI.maroon }}>₹{o.totalAmount.toFixed(2)}</p>
                          <div className="flex gap-2 mt-2">
                            {o.paymentMethod === "UPI" && o.payments?.[0]?.status === "PENDING" && o.status !== "CANCELLED" && (
                              <button
                                onClick={() => setPendingPaymentOrder(o)}
                                className="btn-primary text-xs px-3 py-1.5 rounded-lg flex-1 cursor-pointer font-bold"
                              >
                                Pay UPI
                              </button>
                            )}
                            {(o.status === "PLACED" || o.status === "CONFIRMED") && (
                              <button
                                onClick={() => handleCancelOrder(o.id)}
                                className="text-xs px-3 py-1.5 rounded-lg font-bold cursor-pointer flex-1"
                                style={{ background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5" }}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="text-[10px] font-bold uppercase tracking-wider" style={{ background: SAI.cream, borderBottom: "1px solid rgba(249,115,22,0.1)", color: SAI.textMuted }}>
                            <th className="py-3 px-5">Order ID</th>
                            <th className="py-3 px-5">Placed At</th>
                            <th className="py-3 px-5">Payment</th>
                            <th className="py-3 px-5">Total</th>
                            <th className="py-3 px-5">Status</th>
                            <th className="py-3 px-5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {orders.map(o => (
                            <tr key={o.id} className="text-sm transition-colors hover:bg-orange-50/40" style={{ borderBottom: "1px solid rgba(249,115,22,0.06)" }}>
                              <td className="py-4 px-5 font-mono text-xs font-bold" style={{ color: SAI.maroon }}>#{o.id.slice(0, 8)}</td>
                              <td className="py-4 px-5 text-xs" style={{ color: SAI.textMuted }}>
                                {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}
                              </td>
                              <td className="py-4 px-5 text-xs font-semibold" style={{ color: SAI.saffronDp }}>{o.paymentMethod}</td>
                              <td className="py-4 px-5 font-extrabold" style={{ color: SAI.text }}>₹{o.totalAmount.toFixed(2)}</td>
                              <td className="py-4 px-5">
                                <span className="text-[10px] font-bold px-2.5 py-1 rounded-full" data-order-status={o.status}>
                                  {o.status === "PACKED" ? "READY FOR PICKUP" : o.status}
                                </span>
                              </td>
                              <td className="py-4 px-5 text-right space-x-2">
                                {o.paymentMethod === "UPI" && o.payments?.[0]?.status === "PENDING" && o.status !== "CANCELLED" && (
                                  <button onClick={() => setPendingPaymentOrder(o)} className="btn-primary text-xs px-3 py-1.5 rounded-lg cursor-pointer font-bold">Pay UPI</button>
                                )}
                                {(o.status === "PLACED" || o.status === "CONFIRMED") && (
                                  <button
                                    onClick={() => handleCancelOrder(o.id)}
                                    className="text-xs px-3 py-1.5 rounded-lg font-bold cursor-pointer"
                                    style={{ background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5" }}
                                  >
                                    Cancel Order
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}
              </div>
            )}
          </>
        )}
      </main>

      {isShopOpen && cartCount > 0 && !cartOpen && activeTab === "catalog" && (
        <button className="cart-strip" onClick={() => setCartOpen(true)}>
          <span>{cartCount} {cartCount === 1 ? "item" : "items"} · ₹{+cartTotal.toFixed(2)}</span> View cart <ChevronRight size={18}/>
        </button>
      )}
      <div className="mobile-bottom-nav sm:hidden">
        <button
          disabled={!isShopOpen}
          className={activeTab === "catalog" && !cartOpen ? "active" : ""}
          onClick={() => { setCartOpen(false); clearSearch(); setActiveTab("catalog"); window.scrollTo(0, 0); }}
          style={{ opacity: !isShopOpen ? 0.4 : 1 }}
        >
          <ShoppingBag className="w-5 h-5" />
          {isShopOpen ? "Shop" : "Closed"}
        </button>
        <button
          className={activeTab === "orders" && !cartOpen ? "active" : ""}
          onClick={() => { setCartOpen(false); setActiveTab("orders"); window.scrollTo(0, 0); }}
        >
          <Package className="w-5 h-5" />
          Orders
        </button>
        {isShopOpen && (
          <button
            className={cartOpen ? "active" : ""}
            onClick={() => setCartOpen(prev => !prev)}
            style={{ position: "relative" }}
          >
            <ShoppingCart className="w-5 h-5" />
            {cartCount > 0 && (
              <span
                className="absolute top-1 right-4 min-w-[16px] h-4 flex items-center justify-center text-[9px] font-bold text-white rounded-full px-1"
                style={{ background: SAI.saffron }}
              >
                {cartCount}
              </span>
            )}
            Cart
          </button>
        )}
        {user?.hasAccountNotebook && (
          <button onClick={() => { setCartOpen(false); setLedgerModalOpen(true); }}>
            <BookOpen className="w-5 h-5" />
            Account Note
          </button>
        )}
      </div>

      {cartOpen && <CartDrawer close={() => setCartOpen(false)} submit={handleCheckout} busy={checkoutSubmitting} invalid={invalidCart}/>}

      {/* ╔══════════════════════════════════════╗
          ║   UPI PAYMENT MODAL                  ║
          ║   Mobile → Deep link button          ║
          ║   Desktop → QR code                  ║
          ╚══════════════════════════════════════╝ */}
      {pendingPaymentOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setPendingPaymentOrder(null)} />
          <div
            className="relative w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col items-center text-center animate-slide-up sm:animate-scale-up"
            style={{ background: "white", padding: "24px 20px", zIndex: 10, maxHeight: "95dvh", overflowY: "auto" }}
          >
            {/* Handle bar for mobile */}
            <div className="w-10 h-1 rounded-full mb-5 sm:hidden" style={{ background: "rgba(249,115,22,0.2)" }} />

            <button onClick={() => setPendingPaymentOrder(null)} className="absolute right-4 top-4 cursor-pointer" style={{ color: "rgba(161,98,7,0.5)" }}>
              <X className="w-5 h-5" />
            </button>

            {/* Om decoration */}
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center text-2xl mb-4"
              style={{ background: "linear-gradient(135deg, #7f1d1d, #991b1b)", color: "#fde68a", fontFamily: "'Tiro Devanagari Hindi', serif" }}
            >
              ॐ
            </div>

            <h3 className="text-base font-bold mb-1" style={{ color: SAI.maroon }}>
              {isMobile ? "Pay via UPI App" : "Scan & Pay via UPI"}
            </h3>

            <div
              className="text-xs font-bold px-4 py-1.5 rounded-full mb-4"
              style={{ background: SAI.goldLight, color: SAI.gold, border: `1px solid ${SAI.gold}` }}
            >
              Order #{pendingPaymentOrder.id.slice(0, 8)} · ₹{pendingPaymentOrder.totalAmount.toFixed(2)}
            </div>

            {/* QR Code section (Visible on Mobile & Desktop) */}
            <div className="p-4 rounded-2xl mb-3 flex flex-col items-center" style={{ background: "#fffbf5", border: "2px solid rgba(249,115,22,0.2)" }}>
              <QRCodeSVG
                value={upiDeepLink}
                size={180}
                level="M"
                fgColor={SAI.maroon}
                bgColor="#fffbf5"
              />
              <p className="text-[11px] font-semibold mt-2.5 text-center" style={{ color: SAI.textMuted }}>
                Scan with Google Pay, PhonePe, Paytm or FamPay
              </p>
            </div>

            {/* Mobile Actions: Copy UPI ID instruction note */}
            {isMobile && (
              <div className="w-full space-y-2 mb-4">
                <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-center">
                  <p className="text-xs font-bold text-orange-900 mb-1">💡 Payment Note:</p>
                  <p className="text-[11px] text-orange-800 leading-snug">
                    Copy the Store UPI ID below, open your UPI App (GPay / PhonePe / Paytm / FamPay), paste &amp; send ₹{pendingPaymentOrder.totalAmount.toFixed(2)}.
                  </p>
                </div>
                
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(upiConfig.upiVpa);
                    showToast(`UPI ID copied: ${upiConfig.upiVpa}`, "info");
                  }}
                  className="w-full py-3 rounded-xl text-xs font-bold border cursor-pointer flex items-center justify-center gap-2 shadow-xs"
                  style={{ background: "#7f1d1d", borderColor: "#7f1d1d", color: "#fde68a" }}
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Copy Store UPI ID: <strong>{upiConfig.upiVpa}</strong></span>
                </button>
              </div>
            )}

            {/* UTR Reference form */}
            <form onSubmit={handleUpiSubmit} className="w-full space-y-3 text-left">
              <label className="block text-[10px] font-bold uppercase tracking-widest" style={{ color: SAI.textMuted }}>
                UPI Transaction Reference (UTR)
              </label>
              <input
                type="text"
                required
                value={upiTxnRef}
                onChange={e => setUpiTxnRef(e.target.value)}
                className="saffron-input w-full text-center font-mono text-sm font-semibold"
                placeholder="Enter 12-digit UTR / Txn ID"
              />
              <button
                type="submit"
                disabled={submittingTxnRef}
                className="btn-maroon w-full py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                {submittingTxnRef ? (
                  <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : "Confirm Payment"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ╔══════════════════════════════════════╗
          ║   LEDGER SETTLEMENT MODAL            ║
          ╚══════════════════════════════════════╝ */}
      {ledgerPayModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setLedgerPayModalOpen(false)} />
          <div
            className="relative w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col items-center text-center animate-slide-up sm:animate-scale-up"
            style={{ background: "white", padding: "24px 20px", zIndex: 10, maxHeight: "95dvh", overflowY: "auto" }}
          >
            <div className="w-10 h-1 rounded-full mb-5 sm:hidden" style={{ background: "rgba(249,115,22,0.2)" }} />
            <button onClick={() => setLedgerPayModalOpen(false)} className="absolute right-4 top-4 cursor-pointer" style={{ color: "rgba(161,98,7,0.5)" }}>
              <X className="w-5 h-5" />
            </button>

            <div
              className="w-14 h-14 rounded-full flex items-center justify-center text-2xl mb-4"
              style={{ background: "linear-gradient(135deg, #7f1d1d, #991b1b)", color: "#fde68a", fontFamily: "'Tiro Devanagari Hindi', serif" }}
            >
              ₹
            </div>

            <h3 className="text-base font-bold mb-1" style={{ color: SAI.maroon }}>Pay Khata Balance</h3>
            <div
              className="text-xs font-bold px-4 py-1.5 rounded-full mb-4"
              style={{ background: SAI.goldLight, color: SAI.gold, border: `1px solid ${SAI.gold}` }}
            >
              Settling: ₹{parseFloat(ledgerPayAmount).toFixed(2)}
            </div>

            {/* QR Code section (Visible on Mobile & Desktop) */}
            <div className="p-4 rounded-2xl mb-3 flex flex-col items-center" style={{ background: "#fffbf5", border: "2px solid rgba(249,115,22,0.2)" }}>
              <QRCodeSVG value={ledgerUpiLink} size={180} level="M" fgColor={SAI.maroon} bgColor="#fffbf5" />
              <p className="text-[11px] font-semibold mt-2.5 text-center" style={{ color: SAI.textMuted }}>
                Scan with Google Pay, PhonePe, Paytm or FamPay
              </p>
            </div>

            {/* Mobile Actions: Copy UPI ID instruction note */}
            {isMobile && (
              <div className="w-full space-y-2 mb-4">
                <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-center">
                  <p className="text-xs font-bold text-orange-900 mb-1">💡 Payment Note:</p>
                  <p className="text-[11px] text-orange-800 leading-snug">
                    Copy the Store UPI ID below, open your UPI App (GPay / PhonePe / Paytm / FamPay), paste &amp; send ₹{parseFloat(ledgerPayAmount || "0").toFixed(2)}.
                  </p>
                </div>
                
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(upiConfig.upiVpa);
                    showToast(`UPI ID copied: ${upiConfig.upiVpa}`, "info");
                  }}
                  className="w-full py-3 rounded-xl text-xs font-bold border cursor-pointer flex items-center justify-center gap-2 shadow-xs"
                  style={{ background: "#7f1d1d", borderColor: "#7f1d1d", color: "#fde68a" }}
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Copy Store UPI ID: <strong>{upiConfig.upiVpa}</strong></span>
                </button>
              </div>
            )}

            <form onSubmit={handleLedgerSettleSubmit} className="w-full space-y-3 text-left">
              <label className="block text-[10px] font-bold uppercase tracking-widest" style={{ color: SAI.textMuted }}>Amount (INR)</label>
              <input
                type="number" step="0.01" required
                value={ledgerPayAmount}
                onChange={e => setLedgerPayAmount(e.target.value)}
                className="saffron-input w-full text-center font-bold text-sm"
              />
              <label className="block text-[10px] font-bold uppercase tracking-widest" style={{ color: SAI.textMuted }}>UPI Transaction Reference (UTR)</label>
              <input
                type="text" required
                value={ledgerUpiTxnRef}
                onChange={e => setLedgerUpiTxnRef(e.target.value)}
                className="saffron-input w-full text-center font-mono text-sm font-semibold"
                placeholder="Enter 12-digit UTR / Txn ID"
              />
              <button
                type="submit"
                disabled={submittingLedgerUpi}
                className="btn-maroon w-full py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                {submittingLedgerUpi ? (
                  <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : "Submit Settlement"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ╔══════════════════════════════════════╗
          ║   LEDGER NOTEBOOK MODAL              ║
          ╚══════════════════════════════════════╝ */}
      {ledgerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div
            className="w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden animate-scale-up flex flex-col"
            style={{ background: "white", maxHeight: "90dvh" }}
          >
            {/* Header */}
            <div
              className="p-4 sm:p-6 shrink-0 flex items-center justify-between"
              style={{ background: "linear-gradient(135deg, #7f1d1d, #991b1b, #7c2d12)", color: "white" }}
            >
              <div>
                <h3 className="font-extrabold text-base flex items-center gap-2" style={{ color: "#fde68a" }}>
                  <BookOpen className="w-5 h-5" />
                  Account Note — Digital Ledger
                </h3>
                <p className="text-xs mt-1 font-medium flex items-center gap-1.5" style={{ color: "rgba(253,230,138,0.9)" }}>
                  <Phone className="w-3.5 h-3.5 text-amber-300" />
                  <span>Contact Store Admin: <strong>{upiConfig?.adminPhone || "9123456789"}</strong> (for password reset, account query)</span>
                </p>
              </div>
              <button
                onClick={() => setLedgerModalOpen(false)}
                className="cursor-pointer p-2 rounded-full hover:bg-amber-200 transition-colors"
                style={{ background: "#fef3c7", color: "#000000" }}
                title="Close"
              >
                <X className="w-5 h-5 text-black" style={{ color: "#000000" }} />
              </button>
            </div>

            {/* Stats + Filter */}
            <div className="shrink-0 p-4 sm:p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4" style={{ background: SAI.cream, borderBottom: "1px solid rgba(249,115,22,0.1)" }}>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: SAI.textMuted }}>Filter Month:</span>
                <select
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(e.target.value)}
                  className="saffron-input text-xs py-1.5 px-3 font-bold cursor-pointer"
                >
                  <option value="">All Months</option>
                  {monthsList.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="flex gap-4 sm:gap-6 flex-wrap">
                <div className="text-right">
                  <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: SAI.textMuted }}>Total Purchases</p>
                  <p className="font-extrabold text-sm" style={{ color: SAI.maroon }}>
                    ₹{(ledger?.entries?.filter((e: any) => e.type === "DEBIT" && e.status === "APPROVED").reduce((s: number, e: any) => s + e.amount, 0) || 0).toFixed(2)}
                  </p>
                </div>
                <div className="text-right" style={{ borderLeft: "1px solid rgba(249,115,22,0.15)", paddingLeft: "16px" }}>
                  <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: SAI.saffron }}>Total Paid</p>
                  <p className="font-extrabold text-sm" style={{ color: SAI.saffronDp }}>
                    ₹{(ledger?.entries?.filter((e: any) => e.type === "CREDIT" && e.status === "APPROVED").reduce((s: number, e: any) => s + e.amount, 0) || 0).toFixed(2)}
                  </p>
                </div>
                <div className="text-right" style={{ borderLeft: "1px solid rgba(249,115,22,0.15)", paddingLeft: "16px" }}>
                  <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: (ledger?.balance || 0) < 0 ? SAI.maroon : SAI.gold }}>
                    {(ledger?.balance || 0) < 0 ? "Amount Owed" : (ledger?.balance || 0) > 0 ? "Advance Credit" : "Balance"}
                  </p>
                  <p className="font-extrabold text-sm" style={{ color: (ledger?.balance || 0) < 0 ? SAI.maroon : SAI.saffronDp }}>
                    {(ledger?.balance || 0) < 0
                      ? `-₹${Math.abs(ledger?.balance || 0).toFixed(2)}`
                      : (ledger?.balance || 0) > 0
                      ? `₹${(ledger?.balance || 0).toFixed(2)}`
                      : "₹0.00"}
                  </p>
                </div>
              </div>
            </div>

            {/* Table / Cards */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-5" style={{ background: "#fffbf5" }}>
              {filteredLedgerEntries.length === 0 ? (
                <div className="text-center py-16">
                  <LedgerIcon className="w-12 h-12 mx-auto mb-3" style={{ color: "rgba(249,115,22,0.2)" }} />
                  <p className="font-medium" style={{ color: SAI.textMuted }}>No records for this period.</p>
                </div>
              ) : isMobile ? (
                /* Mobile: card layout */
                <div className="space-y-2">
                  {filteredLedgerEntries.map((e: any) => (
                    <div key={e.id} className="p-3 rounded-xl" style={{ background: "white", border: "1px solid rgba(249,115,22,0.12)" }}>
                      <div className="flex justify-between items-start">
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold truncate" style={{ color: SAI.maroon }}>{e.note || "General entry"}</p>
                          <p className="text-[10px] mt-0.5" style={{ color: SAI.textMuted }}>
                            {new Date(e.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                          </p>
                        </div>
                        <div className="text-right ml-2">
                          <p className="text-sm font-extrabold" style={{ color: e.type === "DEBIT" ? SAI.maroon : SAI.saffronDp }}>
                            {e.type === "DEBIT" ? "-" : "+"}₹{e.amount.toFixed(2)}
                          </p>
                          <span
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                            style={e.type === "DEBIT"
                              ? { background: "#fef3c7", color: "#92400e" }
                              : { background: "#d1fae5", color: "#065f46" }
                            }
                          >
                            {e.type}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* Desktop: table */
                <div className="rounded-2xl overflow-hidden" style={{ background: "white", border: "1px solid rgba(249,115,22,0.12)" }}>
                  <table className="w-full text-left">
                    <thead>
                      <tr className="text-[10px] font-bold uppercase tracking-wider" style={{ background: SAI.cream, borderBottom: "1px solid rgba(249,115,22,0.1)", color: SAI.textMuted }}>
                        <th className="py-3 px-5">Date</th>
                        <th className="py-3 px-5">Note</th>
                        <th className="py-3 px-5">Type</th>
                        <th className="py-3 px-5 text-right">Owed (Debit)</th>
                        <th className="py-3 px-5 text-right">Paid (Credit)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLedgerEntries.map((e: any) => (
                        <tr key={e.id} className="text-sm" style={{ borderBottom: "1px solid rgba(249,115,22,0.06)" }}>
                          <td className="py-3 px-5 text-xs" style={{ color: SAI.textMuted }}>
                            {new Date(e.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                          </td>
                          <td className="py-3 px-5">
                            <p className="font-semibold text-xs" style={{ color: SAI.maroon }}>{e.note || "General entry"}</p>
                            {e.status !== "APPROVED" && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded mt-0.5 inline-block" style={{ background: "#fef3c7", color: "#92400e" }}>
                                {e.status}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-5">
                            <span
                              className="text-[10px] font-bold px-2 py-0.5 rounded"
                              style={e.type === "DEBIT"
                                ? { background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a" }
                                : { background: "#d1fae5", color: "#065f46", border: "1px solid #6ee7b7" }
                              }
                            >
                              {e.type}
                            </span>
                          </td>
                          <td className="py-3 px-5 text-right font-bold text-sm" style={{ color: SAI.maroon }}>
                            {e.type === "DEBIT" ? `₹${e.amount.toFixed(2)}` : "—"}
                          </td>
                          <td className="py-3 px-5 text-right font-bold text-sm" style={{ color: SAI.saffronDp }}>
                            {e.type === "CREDIT" ? `₹${e.amount.toFixed(2)}` : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer total */}
            {selectedMonth && (
              <div
                className="shrink-0 p-4 px-6 flex items-center justify-between"
                style={{ borderTop: "1px solid rgba(249,115,22,0.1)", background: SAI.cream }}
              >
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider" style={{ color: SAI.maroon }}>Total Purchased in {selectedMonth}</p>
                  <p className="text-[10px]" style={{ color: SAI.textMuted }}>Sum of approved debits this month</p>
                </div>
                <span className="text-lg font-extrabold" style={{ color: SAI.maroon }}>₹{monthlySpendingTotal.toFixed(2)}</span>
              </div>
            )}
          </div>
        </div>
      )}



      {/* ── Customer Sound Settings Modal ── */}
      {showCustomerSoundSettings && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn text-slate-900">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-amber-100 relative">
            <button
              onClick={() => setShowCustomerSoundSettings(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-700 p-1.5 rounded-full hover:bg-slate-100 transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 pb-4 mb-4 border-b border-amber-100">
              <div className="p-2.5 rounded-2xl bg-orange-100 text-orange-600">
                <Volume2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-extrabold text-base text-slate-900">Order Sound Settings</h3>
                <p className="text-xs text-slate-500 font-medium">Select your sound alert chime when order is packed</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-amber-900 mb-2">
                  Select Ringtone Tone:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["CHIME", "BELL", "DIGITAL", "SIREN"] as SoundTone[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleUpdateCustomerSoundTone(t)}
                      className={`p-3 rounded-2xl border text-xs font-extrabold flex items-center justify-between cursor-pointer transition-all ${
                        customerSoundTone === t
                          ? "border-orange-500 bg-orange-50 text-orange-950 shadow-xs"
                          : "border-slate-200 bg-slate-50/50 text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      <span>{t === "CHIME" ? "🎵 Classic Chime" : t === "BELL" ? "🔔 Shop Bell" : t === "DIGITAL" ? "⚡ Digital Pulse" : "🚨 Siren Alarm"}</span>
                      {customerSoundTone === t && <X className="w-4 h-4 text-orange-600 rotate-45" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => playSound(customerSoundTone, 0.4)}
                  className="flex-1 py-3 px-4 rounded-xl font-extrabold text-xs bg-orange-500 hover:bg-orange-600 text-white shadow-md transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <Volume2 className="w-4 h-4" /> Test Sound Tone
                </button>
                <button
                  type="button"
                  onClick={() => setShowCustomerSoundSettings(false)}
                  className="py-3 px-4 rounded-xl font-bold text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
