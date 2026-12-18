import { useRef, useState } from 'react';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { useApp } from '../../state/AppContext.jsx';
import { apiRequest } from '../../lib/api.js';
import Button from '../../components/ui/Button.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';

const presets = ['Black oak desk 120x60', 'Walnut side table 50x45', 'Brass reading lamp'];

function ProductSpecs({ product, loading }) {
  if (loading) return <div className="spec-skeleton"><Skeleton /><Skeleton /><Skeleton /><Skeleton /></div>;
  if (!product) return <div className="spec-empty"><span>01</span><p>Your specifications will appear here.</p></div>;
  const specs = [
    ['Dimensions', `${product.specs.width} × ${product.specs.depth} × ${product.specs.height} ${product.specs.unit}`],
    ['Material', product.specs.material],
    ['Finish', product.specs.color],
    ['Reference', product.sku],
  ];
  return <div className="spec-list spec-enter">{specs.map(([label, value]) => <div className="spec-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>;
}

export default function PromptStudio() {
  const { state, dispatch, addToCart } = useApp();
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(null);

  const validate = (value) => {
    if (!value.trim()) return 'Tell us what you would like to make.';
    if (value.trim().length < 5) return 'Add a little more detail to your description.';
    return '';
  };

  const generate = async (value) => {
    requestRef.current?.abort();
    const validation = validate(value);
    if (validation) {
      setError(validation);
      setShake(false);
      requestAnimationFrame(() => setShake(true));
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError('');
    try {
      const product = await apiRequest('/api/generate-product', {
        method: 'POST',
        body: JSON.stringify({ prompt: value.trim() }),
        signal: controller.signal,
      });
      dispatch({ type: 'SET_ACTIVE_PRODUCT', product });
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(requestError.message || 'We could not make that object. Try a different description.');
        setShake(false);
        requestAnimationFrame(() => setShake(true));
      }
    } finally {
      if (requestRef.current === controller) {
        setLoading(false);
        requestRef.current = null;
      }
    }
  };

  const submit = (event) => {
    event.preventDefault();
    generate(prompt);
  };

  const selectPreset = (value) => {
    setPrompt(value);
    setError('');
    generate(value);
  };

  return (
    <section className="studio-panel" aria-labelledby="studio-heading">
      <div className="section-kicker"><span>THE KOTHAR STUDIO</span><span className="kicker-line" /></div>
      <h1 id="studio-heading">Make room for<br /><em>your next idea.</em></h1>
      <p className="studio-intro">Describe an object. We’ll shape a considered piece around the way you live.</p>
      <form className={`prompt-form ${shake ? 'shake' : ''}`} onAnimationEnd={() => setShake(false)} onSubmit={submit} noValidate>
        <label className="visually-hidden" htmlFor="product-prompt">Describe your product</label>
        <textarea id="product-prompt" value={prompt} onChange={(event) => { setPrompt(event.target.value); setError(''); }} placeholder="A low walnut coffee table with rounded edges…" rows={3} maxLength={240} aria-invalid={Boolean(error)} aria-describedby={error ? 'prompt-error' : undefined} />
        <div className="prompt-form-bottom"><span>{prompt.length}/240</span><Button type="submit" disabled={loading}>{loading ? <><span className="button-spinner" /> Crafting</> : <>Generate <ArrowUpRight size={15} /></>}</Button></div>
      </form>
      {error && <p id="prompt-error" className="inline-error" role="alert">{error}</p>}
      <div className="preset-row"><span className="preset-label"><Sparkles size={13} /> TRY A STARTING POINT</span><div className="preset-chips">{presets.map((preset) => <button type="button" className="preset-chip" key={preset} onClick={() => selectPreset(preset)}>{preset}</button>)}</div></div>

      <div className="generated-product">
        <div className="generated-heading"><div><span className="section-index">01 / THE OBJECT</span><h2>{state.activeProduct?.name || 'A piece, made yours'}</h2></div><span className="generated-price">{state.activeProduct ? `$${state.activeProduct.price}` : '—'}</span></div>
        <ProductSpecs product={state.activeProduct} loading={loading} />
        {state.activeProduct && !loading && <Button className="add-object" onClick={() => addToCart(state.activeProduct)}>Add to bag <ArrowUpRight size={16} /></Button>}
      </div>
    </section>
  );
}