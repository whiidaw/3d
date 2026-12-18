import { NavLink, Route, Routes } from 'react-router-dom';
import { AlertCircle, ArrowRight, ShoppingBag } from 'lucide-react';
import Store from './pages/Store.jsx';
import Catalog from './pages/Catalog.jsx';
import NotFound from './pages/NotFound.jsx';
import ErrorBoundary from './components/ui/ErrorBoundary.jsx';
import Button from './components/ui/Button.jsx';
import CartDrawer from './features/cart/CartDrawer.jsx';
import Toast from './components/ui/Toast.jsx';
import { useApp } from './state/AppContext.jsx';
import { Link } from 'react-router-dom';

function SiteHeader() {
  const { state, openCart } = useApp();
  const quantity = state.cart.reduce((total, item) => total + item.quantity, 0);

  return (
    <header className="site-header">
      <Link to="/" className="brand-lockup" aria-label="Kothar home">
        <span className="brand-mark">K</span>
        <span className="brand-word">KOTHAR<span className="brand-period">.</span></span>
      </Link>
      <nav className="main-nav" aria-label="Main navigation">
        <NavLink to="/" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>Studio</NavLink>
        <NavLink to="/catalog" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>Collection</NavLink>
      </nav>
      <Button className="header-cart" variant="quiet" onClick={openCart} aria-label={`Open bag, ${quantity} items`}>
        <ShoppingBag size={17} strokeWidth={1.7} />
        <span>Bag</span>
        <span className="bag-count">{quantity}</span>
      </Button>
    </header>
  );
}

function AppFallback({ onRetry }) {
  return (
    <main className="error-screen">
      <span className="eyebrow"><AlertCircle size={15} /> Something interrupted the studio</span>
      <h1>We could not render this view.</h1>
      <p>Your work is safe. Retry the view or return to the collection.</p>
      <div className="button-row">
        <Button onClick={onRetry}>Retry view <ArrowRight size={16} /></Button>
        <Link to="/catalog" className="text-link">Browse collection</Link>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <>
      <SiteHeader />
      <ErrorBoundary fallback={(retry) => <AppFallback onRetry={retry} />}>
        <Routes>
          <Route path="/" element={<Store />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </ErrorBoundary>
      <CartDrawer />
      <Toast />
    </>
  );
}