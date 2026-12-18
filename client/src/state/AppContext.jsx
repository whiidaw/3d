import { createContext, useCallback, useContext, useMemo, useReducer } from 'react';
import { apiRequest } from '../lib/api.js';

const AppContext = createContext(null);
const STORAGE_KEY = 'kothar-cart';

function readCart() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

const initialState = { activeProduct: null, cart: readCart(), cartOpen: false, toast: null };

function reducer(state, action) {
  switch (action.type) {
    case 'SET_ACTIVE_PRODUCT': return { ...state, activeProduct: action.product };
    case 'ADD_TO_CART': {
      const current = state.cart.find((item) => item.id === action.product.id);
      const cart = current
        ? state.cart.map((item) => item.id === action.product.id ? { ...item, quantity: Math.min(item.quantity + 1, 99) } : item)
        : [...state.cart, { ...action.product, quantity: 1 }];
      return { ...state, cart, cartOpen: true, toast: `${action.product.name} added to your bag` };
    }
    case 'SET_QUANTITY': return { ...state, cart: action.quantity < 1 ? state.cart.filter((item) => item.id !== action.id) : state.cart.map((item) => item.id === action.id ? { ...item, quantity: Math.min(action.quantity, 99) } : item) };
    case 'REMOVE_FROM_CART': return { ...state, cart: state.cart.filter((item) => item.id !== action.id) };
    case 'TOGGLE_CART': return { ...state, cartOpen: action.open ?? !state.cartOpen };
    case 'SHOW_TOAST': return { ...state, toast: action.message };
    case 'CLEAR_TOAST': return { ...state, toast: null };
    case 'CLEAR_CART': return { ...state, cart: [], cartOpen: false, toast: 'Your order has been reserved' };
    default: return state;
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  const addToCart = useCallback((product) => {
    dispatch({ type: 'ADD_TO_CART', product });
    const current = state.cart.find((item) => item.id === product.id);
    const items = current
      ? state.cart.map((item) => item.id === product.id ? { ...item, quantity: Math.min(item.quantity + 1, 99) } : item)
      : [...state.cart, { ...product, quantity: 1 }];
    apiRequest('/api/cart', { method: 'POST', body: JSON.stringify({ items }) }).catch(() => {});
  }, [state.cart]);

  const setQuantity = useCallback((id, quantity) => {
    dispatch({ type: 'SET_QUANTITY', id, quantity });
    const items = state.cart.map((item) => item.id === id ? { ...item, quantity } : item).filter((item) => item.quantity > 0);
    apiRequest('/api/cart', { method: 'POST', body: JSON.stringify({ items }) }).catch(() => {});
  }, [state.cart]);

  const removeFromCart = useCallback((id) => {
    dispatch({ type: 'REMOVE_FROM_CART', id });
    apiRequest('/api/cart', { method: 'POST', body: JSON.stringify({ items: state.cart.filter((item) => item.id !== id) }) }).catch(() => {});
  }, [state.cart]);

  const value = useMemo(() => ({
    state,
    dispatch,
    addToCart,
    setQuantity,
    removeFromCart,
    openCart: () => dispatch({ type: 'TOGGLE_CART', open: true }),
    closeCart: () => dispatch({ type: 'TOGGLE_CART', open: false }),
    showToast: (message) => dispatch({ type: 'SHOW_TOAST', message }),
  }), [state, addToCart, setQuantity, removeFromCart]);

  if (typeof window !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(state.cart));
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within AppProvider.');
  return context;
}