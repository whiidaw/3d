import Skeleton from '../../components/ui/Skeleton.jsx';

export default function CatalogSkeleton() {
  return <div className="catalog-grid" aria-label="Loading collection">{[1, 2, 3, 4].map((item) => <div className="catalog-card" key={item}><Skeleton className="catalog-skeleton-art" /><div className="card-details"><Skeleton className="skeleton-text" /><Skeleton className="skeleton-text short" /></div><Skeleton className="skeleton-text" /></div>)}</div>;
}