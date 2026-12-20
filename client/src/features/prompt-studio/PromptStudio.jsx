import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Sparkles } from 'lucide-react';
import { useApp } from '../../state/AppContext.jsx';
import { apiRequest } from '../../lib/api.js';
import Button from '../../components/ui/Button.jsx';
import Skeleton from '../../components/ui/Skeleton.jsx';

const presets = ['Black oak desk 120x60', 'Walnut side table 50x45', 'Brass reading lamp'];

function requestedParamsFromPrompt(value) {
  const requested = {};
  const aliases = { shelves: 'shelf_count', shelf: 'shelf_count', drawers: 'drawer_count', drawer: 'drawer_count', compartments: 'compartments', legs: 'leg_count', supports: 'support_count', wall: 'wallThicknessMm' };
  const assign = (rawName, rawValue) => {
    requested[aliases[rawName.toLowerCase()] || rawName] = Number(rawValue);
  };
  for (const match of value.matchAll(/\b([a-z][a-z0-9_]*)\s*[:=]\s*(-?\d+(?:\.\d+)?)/gi)) assign(match[1], match[2]);
  for (const match of value.matchAll(/\b(\d+)\s+(shelves?|drawers?|compartments?|legs?|supports?)\b/gi)) assign(match[2], match[1]);
  const factor = (unit = 'cm') => ({ mm: 0.1, m: 100, in: 2.54, inch: 2.54, inches: 2.54, ft: 30.48 }[unit.toLowerCase()] || 1);
  for (const match of value.matchAll(/\b(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch(?:es)?|ft)?\s*(wide|width|deep|depth|tall|height)\b/gi)) {
    const name = /wide|width/i.test(match[3]) ? 'width' : /deep|depth/i.test(match[3]) ? 'depth' : 'height';
    requested[name] = Math.round(Number(match[1]) * factor(match[2]) * 10) / 10;
  }
  const dimensions = value.match(/\b(\d+(?:\.\d+)?)\s*(?:x|×|by)\s*(\d+(?:\.\d+)?)(?:\s*(?:x|×|by)\s*(\d+(?:\.\d+)?))?\s*(mm|cm|m|in|inch(?:es)?|ft)?\b/i);
  if (dimensions) {
    const multiplier = factor(dimensions[4]);
    ['width', 'depth', 'height'].forEach((name, index) => {
      if (dimensions[index + 1] !== undefined && requested[name] === undefined) requested[name] = Math.round(Number(dimensions[index + 1]) * multiplier * 10) / 10;
    });
  }
  const wall = value.match(/\bwall(?:\s+thickness)?\s*(?:[:=]|of)?\s*(\d+(?:\.\d+)?)\s*(mm|cm)?\b/i);
  if (wall) requested.wallThicknessMm = Number(wall[1]) * (wall[2]?.toLowerCase() === 'cm' ? 10 : 1);
  return requested;
}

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
  const [suggestions, setSuggestions] = useState([]);
  const [customRequestAvailable, setCustomRequestAvailable] = useState(false);
  const [candidates, setCandidates] = useState([]);
  const [selectedFamily, setSelectedFamily] = useState('');
  const [customSubmitted, setCustomSubmitted] = useState(false);
  const [customContact, setCustomContact] = useState({ name: '', email: '' });
  const [sessionId] = useState(() => globalThis.crypto?.randomUUID?.() || `session_${Date.now()}`);
  const [shake, setShake] = useState(false);
  const [loading, setLoading] = useState(false);
  const [parameterValues, setParameterValues] = useState({});
  const [parameterError, setParameterError] = useState(null);
  const requestRef = useRef(null);
  const parameterRequestRef = useRef(null);
  const lastEditedParameterRef = useRef(null);
  const parameterSequenceRef = useRef(0);

  useEffect(() => {
    setParameterValues(state.activeProduct?.params || {});
  }, [state.activeProduct?.id, state.activeProduct?.params]);

  useEffect(() => {
    const product = state.activeProduct;
    if (!product || !product.parameterSchema || !Object.keys(parameterValues).length
      || JSON.stringify(parameterValues) === JSON.stringify(product.params)) return undefined;
    const sequence = ++parameterSequenceRef.current;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      parameterRequestRef.current?.abort();
      parameterRequestRef.current = controller;
      setLoading(true);
      try {
        const updated = await apiRequest(`/api/products/${encodeURIComponent(product.id)}/parameters`, {
          method: 'PATCH',
          body: JSON.stringify({ params: parameterValues, lastEditedParameter: lastEditedParameterRef.current }),
          signal: controller.signal,
        });
        if (sequence === parameterSequenceRef.current) {
          dispatch({ type: 'SET_ACTIVE_PRODUCT', product: updated });
          setParameterError(null);
          setError('');
        }
      } catch (requestError) {
        if (requestError.name !== 'AbortError' && sequence === parameterSequenceRef.current) {
          setParameterError(requestError);
        }
      } finally {
        if (sequence === parameterSequenceRef.current) setLoading(false);
        if (parameterRequestRef.current === controller) parameterRequestRef.current = null;
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [parameterValues, state.activeProduct, dispatch]);

  const validate = (value) => {
    if (!value.trim()) return 'Tell us what you would like to make.';
    if (value.trim().length < 5) return 'Add a little more detail to your description.';
    return '';
  };

  const generate = async (value, familyId = selectedFamily) => {
    requestRef.current?.abort();
    parameterSequenceRef.current += 1;
    parameterRequestRef.current?.abort();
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
    setSuggestions([]);
    setCustomRequestAvailable(false);
    setCandidates([]);
    try {
      const product = await apiRequest('/api/generate-product', {
        method: 'POST',
        body: JSON.stringify({ prompt: value.trim(), ...(familyId ? { familyId } : {}), sessionId }),
        signal: controller.signal,
      });
      dispatch({ type: 'SET_ACTIVE_PRODUCT', product });
      setSuggestions([]);
      setCustomRequestAvailable(false);
      setCandidates([]);
      setSelectedFamily('');
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(requestError.message || 'We could not make that object. Try a different description.');
        setSuggestions(requestError.code === 'NO_MATCH' ? requestError.suggestions : []);
        setCustomRequestAvailable(requestError.code === 'NO_MATCH');
        setCandidates(requestError.code === 'AMBIGUOUS_MATCH' ? requestError.candidates : []);
        setShake(false);
        requestAnimationFrame(() => setShake(true));
        setError(requestError.message || 'We could not make that object. Try a different description.');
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

  const changeParameter = (name, value) => {
    lastEditedParameterRef.current = name;
    setParameterError(null);
    setParameterValues((current) => ({ ...current, [name]: Number(value) }));
  };

  const formatNearestHint = (product, hint) => {
    if (!hint) return '';
    if (!hint.params) return hint.reason || 'No valid configuration exists within this family’s bounds; consider a custom request.';
    const entries = Object.entries(hint.params);
    if (entries.length === 1) {
      const [name, nearest] = entries[0];
      const definition = product?.parameterSchema?.[name];
      const requested = parameterValues[name] ?? product?.params?.[name];
      if (definition) return `Your value: ${requested} ${definition.unit || ''} → allowed: ${definition.min}–${definition.max} ${definition.unit || ''} → nearest valid: ${nearest} ${definition.unit || ''}. ${hint.reason}`;
    }
    const changes = entries.map(([name, nearest]) => {
      const definition = product?.parameterSchema?.[name];
      const requested = parameterValues[name] ?? product?.params?.[name];
      const unit = definition?.unit && definition.unit !== 'count' ? ` ${definition.unit}` : '';
      return definition ? `${name}: requested ${requested}${unit} (allowed ${definition.min}–${definition.max}${unit}) → ${nearest}${unit}` : `${name}: ${nearest}`;
    });
    return `${changes.join('; ')}. ${hint.reason || ''}`;
  };

  const selectPreset = (value) => {
    setPrompt(value);
    setError('');
    setSuggestions([]);
    setCustomRequestAvailable(false);
    setCandidates([]);
    setSelectedFamily('');
    generate(value);
  };

  const submitCustomRequest = async () => {
    if (customContact.name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customContact.email)) {
      setError('Enter your name and a valid email address to send a custom request.');
      return;
    }
    const requestedParams = requestedParamsFromPrompt(prompt);
    const hasFullDimensions = ['width', 'depth', 'height'].every((name) => requestedParams[name] !== undefined);
    try {
      await apiRequest('/api/custom-requests', {
        method: 'POST',
        body: JSON.stringify({
          description: prompt.trim(),
          quantity: 1,
          contact: customContact,
          sourceQuery: prompt.trim(),
          sessionId,
          requested_params: requestedParams,
          nearest_families: suggestions.map((suggestion) => suggestion.familyId).filter(Boolean),
          nearestFamilies: suggestions.map((suggestion) => suggestion.familyId).filter(Boolean),
          targetDimensions: hasFullDimensions
            ? { iDontKnow: false, width: requestedParams.width, depth: requestedParams.depth, height: requestedParams.height }
            : { iDontKnow: true },
        }),
      });
      setCustomSubmitted(true);
    } catch (requestError) {
      setError(requestError.message || 'The custom request could not be submitted.');
    }
  };

  return (
    <section className="studio-panel" aria-labelledby="studio-heading">
      <div className="section-kicker"><span>THE KOTHAR STUDIO</span><span className="kicker-line" /></div>
      <h1 id="studio-heading">Make room for<br /><em>your next idea.</em></h1>
      <p className="studio-intro">Describe an object. We’ll shape a considered piece around the way you live.</p>
      <form className={`prompt-form ${shake ? 'shake' : ''}`} onAnimationEnd={() => setShake(false)} onSubmit={submit} noValidate>
        <label className="visually-hidden" htmlFor="product-prompt">Describe your product</label>
        <textarea id="product-prompt" value={prompt} onChange={(event) => { setPrompt(event.target.value); setError(''); setSuggestions([]); setCustomRequestAvailable(false); setCandidates([]); setSelectedFamily(''); setCustomSubmitted(false); }} placeholder="A low walnut coffee table with rounded edges…" rows={3} maxLength={240} aria-invalid={Boolean(error)} aria-describedby={error ? 'prompt-error' : undefined} />
        <div className="prompt-form-bottom"><span>{prompt.length}/240</span><Button type="submit" disabled={loading}>{loading ? <><span className="button-spinner" /> Crafting</> : <>Generate <ArrowUpRight size={15} /></>}</Button></div>
      </form>
      {error && <div id="prompt-error" className="prompt-error-group" role="alert"><p className="inline-error">{error}</p>{candidates.length > 0 && <div className="suggestion-chips" aria-label="Choose a product family">{candidates.map((candidate) => <button type="button" className="suggestion-chip" key={candidate.familyId} onClick={() => { setSelectedFamily(candidate.familyId); generate(prompt, candidate.familyId); }}>{candidate.name}</button>)}</div>}{suggestions.length > 0 && <div className="suggestion-chips" aria-label="Suggested products">{suggestions.map((suggestion) => {
        const label = suggestion.name || suggestion.familyId || suggestion;
        return <button type="button" className="suggestion-chip" key={suggestion.familyId || suggestion} onClick={() => selectPreset(label)}>{label}</button>;
      })}</div>}{customRequestAvailable && <div className="custom-request-form"><input aria-label="Your name" placeholder="Your name" value={customContact.name} onChange={(event) => setCustomContact({ ...customContact, name: event.target.value })} /><input aria-label="Your email" type="email" placeholder="Your email" value={customContact.email} onChange={(event) => setCustomContact({ ...customContact, email: event.target.value })} /><button type="button" className="custom-request-button" onClick={submitCustomRequest} disabled={customSubmitted}>{customSubmitted ? 'Custom request received' : 'Request a custom print'}</button></div>}</div>}
      <div className="preset-row"><span className="preset-label"><Sparkles size={13} /> TRY A STARTING POINT</span><div className="preset-chips">{presets.map((preset) => <button type="button" className="preset-chip" key={preset} onClick={() => selectPreset(preset)}>{preset}</button>)}</div></div>

      <div className="generated-product">
        <div className="generated-heading"><div><span className="section-index">01 / THE OBJECT</span><h2>{state.activeProduct?.name || 'A piece, made yours'}</h2></div><span className="generated-price">{state.activeProduct?.quote ? `~$${state.activeProduct.quote.unitPrice}` : '—'}</span></div>
        <ProductSpecs product={state.activeProduct} loading={loading} />
        {state.activeProduct?.parameterSchema && !loading && <div className="parameter-editor" aria-label="Configure product parameters">
          <div className="parameter-editor-heading"><span>CONFIGURE</span><small>Within supported ranges</small></div>
          {Object.entries(state.activeProduct.parameterSchema).map(([name, definition]) => {
            const value = parameterValues[name] ?? definition.default;
            const isCount = definition.type === 'count' || definition.unit === 'count';
            const label = name.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ');
            return <div className="parameter-control" key={name}>
              <label htmlFor={`parameter-${name}`}>{label}<small>{definition.unit && definition.unit !== 'count' ? ` (${definition.unit})` : ''}</small></label>
              {isCount ? <div className="count-stepper">
                <button type="button" aria-label={`Decrease ${label}`} disabled={value <= definition.min} onClick={() => changeParameter(name, Math.max(definition.min, value - definition.step))}>−</button>
                <input id={`parameter-${name}`} type="number" min={definition.min} max={definition.max} step={definition.step} value={value} onChange={(event) => changeParameter(name, event.target.value)} />
                <button type="button" aria-label={`Increase ${label}`} disabled={value >= definition.max} onClick={() => changeParameter(name, Math.min(definition.max, value + definition.step))}>+</button>
              </div> : <input id={`parameter-${name}`} type="number" min={definition.min} max={definition.max} step={definition.step} value={value} onChange={(event) => changeParameter(name, event.target.value)} />}
            </div>;
          })}
          {parameterError && <p className="inline-error" role="status">{parameterError.parameter && parameterError.requestedValue !== undefined
            ? `${parameterError.parameter}: requested ${parameterError.requestedValue}; allowed ${parameterError.minimum}–${parameterError.maximum} ${parameterError.unit || ''}; nearest valid value ${parameterError.nearestValidValue}.`
            : parameterError.nearestValidHint?.reason || parameterError.message || 'This parameter value is invalid.'}</p>}
        </div>}
        {state.activeProduct && !loading && <div className={`feasibility-card ${state.activeProduct.feasibility?.feasible ? 'is-feasible' : 'is-infeasible'}`} role="status"><strong>{state.activeProduct.feasibility?.feasible ? 'Preliminary print check: feasible' : 'Preliminary print check: not feasible'}</strong>{state.activeProduct.feasibility?.reasons?.map((reason) => <p key={reason}>{reason}</p>)}{state.activeProduct.feasibility?.nearestValidHint && <p className="parameter-hint">{formatNearestHint(state.activeProduct, state.activeProduct.feasibility.nearestValidHint)}</p>}{state.activeProduct.quote && <small>Estimated price and print time only; final quote requires production slicing.</small>}</div>}
        {state.activeProduct && !loading && state.activeProduct.feasibility?.feasible && <Button className="add-object" onClick={() => addToCart(state.activeProduct)}>Add estimate to bag <ArrowUpRight size={16} /></Button>}
      </div>
    </section>
  );
}