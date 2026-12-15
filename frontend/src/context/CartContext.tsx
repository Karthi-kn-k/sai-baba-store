import React, { createContext, useContext, useState, useEffect } from "react";
import { useAuth } from "./AuthContext";

export interface CartItem {
  id: string; // matches product.id
  name: string;
  price: number;
  quantity: number;
  stockQty: number;
  imageUrl?: string | null;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (product: any, qty?: number) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  clearCart: () => void;
  syncCatalog: (products: Pick<CartItem, "id" | "price" | "stockQty">[]) => void;
  cartTotal: number;
  cartCount: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const storageKey = user?.id ? `cart_user_${user.id}` : "cart_guest";
  return <UserCart key={storageKey} storageKey={storageKey}>{children}</UserCart>;
};

function UserCart({ storageKey, children }: { storageKey: string; children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return Array.isArray(saved) ? saved : [];
    } catch { return []; }
  });

  // Persist cart changes under user-specific storage key
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch {
      // Large inline photos can exceed browser storage. Keep the cart usable in memory.
      try { localStorage.setItem(storageKey, JSON.stringify(cart.map(item => ({ ...item, imageUrl: null })))); }
      catch { /* Storage disabled */ }
    }
  }, [cart, storageKey]);

  const addToCart = (product: any, qty: number = 1) => {
    if (product.stockQty <= 0) return;
    const safeQty = Math.max(1, Math.min(qty, product.stockQty));
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === product.id);
      if (existing) {
        const newQty = Math.min(existing.quantity + safeQty, product.stockQty);
        return prevCart.map((item) =>
          item.id === product.id ? { ...item, quantity: newQty } : item
        );
      }
      return [
        ...prevCart,
        {
          id: product.id,
          name: product.name,
          price: product.price,
          quantity: safeQty,
          stockQty: product.stockQty,
          imageUrl: product.imageUrl
        }
      ];
    });
  };

  const syncCatalog: CartContextType["syncCatalog"] = products => {
    const byId = new Map(products.map(p => [p.id, p]));
    setCart(previous => {
      let changed = false;
      const next = previous.map(item => {
        const latest = byId.get(item.id);
        const stockQty = latest?.stockQty ?? 0;
        const price = latest?.price ?? item.price;
        if (item.price === price && item.stockQty === stockQty) return item;
        changed = true;
        return { ...item, stockQty, price };
      });
      return changed ? next : previous;
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prevCart) => prevCart.filter((item) => item.id !== productId));
  };

  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCart((prevCart) =>
      prevCart.map((item) =>
        item.id === productId && item.stockQty > 0 ? { ...item, quantity: Math.min(quantity, item.stockQty) } : item
      )
    );
  };

  const clearCart = () => {
    setCart([]);
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        syncCatalog,
        cartTotal,
        cartCount
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used inside a CartProvider");
  }
  return context;
};

