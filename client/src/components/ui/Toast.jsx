import { useEffect } from 'react';
import { Check } from 'lucide-react';
import { useApp } from '../../state/AppContext.jsx';

export default function Toast() {
  const { state, dispatch } = useApp();
  useEffect(() => {
    if (!state.toast) return undefined;
    const timer = window.setTimeout(() => dispatch({ type: 'CLEAR_TOAST' }), 3200);
    return () => window.clearTimeout(timer);
  }, [state.toast, dispatch]);

  if (!state.toast) return null;
  return <div className="toast" role="status"><span className="toast-check"><Check size={14} /></span>{state.toast}</div>;
}