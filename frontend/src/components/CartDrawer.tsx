import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Minus, Plus, ShoppingBag, ShoppingCart, Store, Trash2, X } from "lucide-react";
import { useCart } from "../context/CartContext";
import { productPhoto } from "../utils/productPhoto";
import { useShop } from "../context/ShopContext";
import { useAuth } from "../context/AuthContext";

export type Method = "UPI" | "PICKUP" | "DEBT";
interface Props {
  close: () => void;
  submit: (method: Method) => Promise<void>;
  busy: boolean;
  invalid: boolean;
}

export function Quantity({ id, name, quantity, max }: {id: string; name: string; quantity: number; max: number}) {
  const { updateQuantity } = useCart();
  return (
    <div className="qty-control">
      <button aria-label={"Decrease " + name} onClick={() => updateQuantity(id, quantity - 1)}><Minus size={16}/></button>
      <span aria-live="polite">{quantity}</span>
      <button aria-label={"Increase " + name} disabled={quantity >= max} onClick={() => updateQuantity(id, quantity + 1)}><Plus size={16}/></button>
    </div>
  );
}

export function CartDrawer({ close, submit, busy, invalid }: Props) {
  const { user } = useAuth();
  const { isShopOpen } = useShop();
  const { cart, cartCount, cartTotal, removeFromCart } = useCart();
  const [method, setMethod] = useState<Method>("PICKUP");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => { el.close(); document.body.style.overflow = overflow; };
  }, []);
  return (
    <dialog className="basket" ref={dialog} aria-label="My cart"
      onCancel={e => { e.preventDefault(); if (!busy) close(); }}
      onClick={e => { if (e.target === dialog.current && !busy) close(); }}>
      <div className="basket-inner">
        <header><ShoppingCart size={22}/><h2>My cart ({cartCount})</h2>
          <button aria-label="Close cart" disabled={busy} onClick={close}><X /></button>
        </header>
        {!cart.length ? (
          <div className="shop-empty">
            <ShoppingBag size={42}/><h3>Your cart is empty</h3>
            <button onClick={close}>Continue shopping</button>
          </div>
        ) : (
          <>
            <fieldset disabled={busy} className="basket-list">
              <div className="pickup-note"><Store size={18}/> Pick up at Sai Baba Store</div>
              {cart.map(item => (
                <div key={item.id} className="basket-item">
                  {item.imageUrl ? <img src={productPhoto(item.imageUrl)} alt="" /> : <ShoppingBag />}
                  <div><strong>{item.name}</strong><small>₹{item.price} each</small>
                    {item.stockQty > 0 ? <Quantity id={item.id} name={item.name} quantity={item.quantity} max={item.stockQty}/> : <small>Out of stock</small>}
                    {item.stockQty > 0 && item.quantity > item.stockQty && <small>Only {item.stockQty} available</small>}
                  </div>
                  <div><button aria-label={"Remove " + item.name} onClick={() => removeFromCart(item.id)}><Trash2 size={17}/></button>
                    <strong>₹{+(item.price * item.quantity).toFixed(2)}</strong>
                  </div>
                </div>
              ))}
            </fieldset>
            <footer>
              <fieldset disabled={busy}>
                <legend>Payment method</legend>
                {(["PICKUP", "UPI", "DEBT"] as const).map(id => id === "DEBT" && !user?.hasAccountNotebook ? null : (
                  <button key={id} aria-pressed={method === id} onClick={() => setMethod(id)}>
                    {method === id && <Check size={15}/>}
                    {{ PICKUP: "Pay at pickup", UPI: "UPI", DEBT: "Khata" }[id]}
                  </button>
                ))}
              </fieldset>
              {(!isShopOpen || invalid || error) && <p role="alert">{!isShopOpen ? "The store is currently closed." : invalid ? "An item has changed. Check availability and remove items that are out of stock." : error}</p>}
              <button className="place-order" disabled={!isShopOpen || busy || invalid} onClick={async () => {
                setError("");
                try { await submit(method); }
                catch (err) { setError(err instanceof Error ? err.message : "Unable to place order. Please check your orders."); }
              }}>
                <span>₹{cartTotal.toFixed(2)}</span>{busy ? "Placing order…" : "Place order"} <ArrowRight size={18}/>
              </button>
            </footer>
          </>
        )}
      </div>
    </dialog>
  );
}
