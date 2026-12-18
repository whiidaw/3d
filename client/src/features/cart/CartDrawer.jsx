import { useEffect } from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import Button from '../../components/ui/Button.jsx';
import { useApp } from '../../state/AppContext.jsx';
import { apiRequest } from '../../lib/api.js';

export default function CartDrawer() {
  const { state, closeCart, setQuantity, removeFromCart, dispatch, showToast } = useApp();
  const total = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  useEffect(() => {
    if (!state.cartOpen) return undefined;
    const onKeyDown = (event) => { if (event.key === 'Escape') closeCart(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.cartOpen, closeCart]);

  if (!state.cartOpen) return null;
  const checkout = () => {
    apiRequest('/api/cart', { method: 'POST', body: JSON.stringify({ items: [] }) }).catch(() => {});
    dispatch({ type: 'CLEAR_CART' });
    showToast('Your order has been reserved');
  };

  return <div className="drawer-layer" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCart(); }}>
    <aside className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title">
      <div className="drawer-header"><div><span className="section-index">YOUR SELECTION</span><h2 id="cart-title">The bag <span>({state.cart.reduce((sum, item) => sum + item.quantity, 0)})</span></h2></div><button className="icon-button" onClick={closeCart} aria-label="Close bag"><X size={20} /></button></div>
      {state.cart.length === 0 ? <div className="cart-empty"><span className="empty-bag-icon"><ShoppingBag size={23} strokeWidth={1.3} /></span><h3>A little room for something good.</h3><p>Your considered pieces will live here.</p><Button variant="outline" onClick={closeCart}>Continue exploring</Button></div> : <>
        <div className="cart-items">{state.cart.map((item) => <article className="cart-item" key={item.id}><div className="cart-item-swatch" style={{ '--swatch': item.colorHex || '#bc9568' }}><span>{item.category?.slice(0, 1).toUpperCase()}</span></div><div className="cart-item-copy"><span className="card-category">{item.sku}</span><h3>{item.name}</h3><div className="quantity-control"><button onClick={() => setQuantity(item.id, item.quantity - 1)} aria-label={`Decrease ${item.name} quantity`}><Minus size={13} /></button><span>{item.quantity}</span><button onClick={() => setQuantity(item.id, item.quantity + 1)} aria-label={`Increase ${item.name} quantity`}><Plus size={13} /></button></div></div><div className="cart-item-end"><strong>${(item.price * item.quantity).toFixed(2)}</strong><button className="remove-item" onClick={() => removeFromCart(item.id)} aria-label={`Remove ${item.name}`}><Trash2 size={15} /></button></div></article>)}</div>
        <div className="drawer-footer"><div className="subtotal-row"><span>Subtotal</span><strong>${total.toFixed(2)}</strong></div><p>Shipping and taxes calculated at checkout.</p><Button className="checkout-button" onClick={checkout}>Reserve your pieces <span>${total.toFixed(2)}</span></Button><span className="checkout-note">A quiet commitment to better things.</span></div>
      </>}
    </aside>
  </div>;
}