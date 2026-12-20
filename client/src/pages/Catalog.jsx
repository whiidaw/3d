import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import CatalogGrid from '../features/catalog/CatalogGrid.jsx';
import CatalogSkeleton from '../features/catalog/CatalogSkeleton.jsx';
import { apiRequest } from '../lib/api.js';

export default function Catalog() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/api/catalog', { signal: controller.signal })
      .then(setProducts)
      .catch((requestError) => { if (requestError.name !== 'AbortError') setError('The collection could not be reached. Check the API and try again.'); })
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  return <main className="catalog-page page-wrap">
    <section className="catalog-intro"><span className="section-kicker"><span>THE KOTHAR COLLECTION</span><span className="kicker-line" /></span><div className="catalog-title-row"><h1>Made with intention.<br /><em>Kept for a lifetime.</em></h1><p>Capability-checked product families, configured for your space and prepared as preliminary print estimates.</p></div><div className="catalog-rule"><span>01 — OBJECTS FOR EVERYDAY LIVING</span><span>DESIGNED TO ORDER <ArrowUpRight size={14} /></span></div></section>
    {loading ? <CatalogSkeleton /> : error ? <div className="catalog-error" role="alert">{error}</div> : <CatalogGrid products={products} />}
    <div className="catalog-bottom"><span>THERE IS MORE THAN ONE WAY TO MAKE A THING.</span><span>BEGIN WITH YOUR OWN WORDS <ArrowUpRight size={14} /></span></div>
  </main>;
}