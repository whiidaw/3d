import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function NotFound() {
  return <main className="not-found page-wrap"><span className="section-index">KOTHAR / LOST AND FOUND</span><span className="not-found-code">404</span><h1>This page has not<br /><em>taken shape yet.</em></h1><p>There is plenty to discover back at the studio.</p><Link to="/" className="button button-primary"><ArrowLeft size={16} /> Return to the studio</Link></main>;
}