import { ArrowUpRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../state/AppContext.jsx';
import Button from '../../components/ui/Button.jsx';

const finishes = { oak: 'finish-oak', ash: 'finish-ash', brass: 'finish-brass', walnut: 'finish-walnut' };

export default function CatalogGrid({ products }) {
  const { dispatch, addToCart } = useApp();
  const navigate = useNavigate();
  const openProduct = (product) => {
    dispatch({ type: 'SET_ACTIVE_PRODUCT', product });
    navigate('/');
  };

  return <div className="catalog-grid">{products.map((product, index) => <article className="catalog-card" key={product.id}>
    <button className={`catalog-art ${finishes[product.specs.material] || 'finish-oak'}`} onClick={() => openProduct(product)} aria-label={`Preview ${product.name}`}>
      <span className="card-number">0{index + 1}</span><span className={`product-silhouette silhouette-${product.category}`} aria-hidden="true"><i /><b /></span><span className="art-caption">KOTHAR OBJECTS · {product.category.toUpperCase()}</span><span className="art-open"><ArrowUpRight size={17} /></span>
    </button>
    <div className="card-details"><div><span className="card-category">{product.category} / made to order</span><h2>{product.name}</h2></div><span className="card-price">{product.quote ? `~$${product.quote.unitPrice}` : 'No estimate'}</span></div>
    <div className="card-meta"><span>{product.specs.material} · {product.specs.color} finish</span>{product.feasibility?.feasible && <Button variant="quiet" onClick={() => addToCart(product)}>Add estimate <ArrowUpRight size={14} /></Button>}</div>
  </article>)}</div>;
}