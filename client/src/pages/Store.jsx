import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import PromptStudio from '../features/prompt-studio/PromptStudio.jsx';
import Viewport3D from '../features/viewport/Viewport3D.jsx';
import { useApp } from '../state/AppContext.jsx';

export default function Store() {
  const { state } = useApp();
  return <main>
    <section className="hero-layout page-wrap">
      <PromptStudio />
      <div className="preview-column"><Viewport3D product={state.activeProduct} /><div className="preview-note"><span>01—05 / MADE FOR YOUR SPACE</span><span>NOT MASS PRODUCED, NEVER ORDINARY</span></div></div>
    </section>
    <section className="studio-manifesto page-wrap"><div><span className="section-index">CRAFT, RECONSIDERED</span><h2>Good things begin<br />with <em>a better question.</em></h2></div><p>At Kothar, technology is a quiet tool for personal craft. Tell us what you need; we’ll make the details matter.</p><Link to="/catalog" className="manifesto-link">Explore the collection <ArrowUpRight size={17} /></Link><span className="manifesto-mark" aria-hidden="true">K</span></section>
    <div className="footer-line page-wrap"><span>© KOTHAR STUDIO 2026</span><span>THOUGHTFULLY MADE, LOCALLY IMAGINED</span><a href="#top" onClick={(event) => { event.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>BACK TO TOP <ArrowDownRight size={13} /></a></div>
  </main>;
}