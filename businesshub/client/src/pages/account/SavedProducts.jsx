import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark, ImageIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import Badge from '../../components/Badge';
import Card from '../../components/Card';
import EmptyState from '../../components/EmptyState';
import Pagination from '../../components/Pagination';
import { Skeleton } from '../../components/Skeleton';
import { savedProductService } from '../../services/savedProductService';

const naira = (n) => `₦${Number(n || 0).toLocaleString()}`;

function SavedCard({ product, onRemove, removing }) {
  const biz = product.business;
  return (
    <Card className="overflow-hidden flex flex-col">
      <div className="h-36 bg-ink-100 dark:bg-ink-800 flex items-center justify-center">
        {product.imageUrl
          ? <img src={product.imageUrl} alt={product.name} className="w-full h-full object-cover" />
          : <ImageIcon size={26} className="text-ink-300" aria-hidden="true" />}
      </div>
      <div className="p-4 flex-1 flex flex-col">
        <h2 className="font-semibold text-sm break-words">{product.name}</h2>
        <p className="text-xs text-ink-500 mt-0.5">
          {biz?.slug
            ? <Link to={`/store/${biz.slug}`} className="text-brand-700 dark:text-brand-400 hover:underline">{biz.name}</Link>
            : <span>{biz?.name || 'A business that is no longer on BusinessHub'}</span>}
        </p>
        <div className="flex items-center justify-between gap-2 mt-2">
          <span className="flex items-baseline gap-1.5">
            <span className="font-semibold text-sm">{naira(product.finalPrice)}</span>
            {product.discount > 0 && <span className="text-xs text-ink-500 line-through">{naira(product.price)}</span>}
          </span>
          {!product.available && <Badge color="gray">No longer available</Badge>}
        </div>
        <div className="mt-auto pt-3 flex flex-wrap items-center gap-3">
          {product.available && biz?.slug && (
            <Link to={`/store/${biz.slug}`} className="btn-secondary text-xs py-1.5">View &amp; order</Link>
          )}
          <button type="button" onClick={() => onRemove(product)} disabled={removing} aria-label={`Remove ${product.name} from saved`} className="text-xs text-ink-500 hover:text-red-600 underline py-2">
            Remove
          </button>
        </div>
      </div>
    </Card>
  );
}

export default function SavedProducts() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [removing, setRemoving] = useState(null);

  const load = useCallback((p) => {
    setError(null);
    return savedProductService.list(p).then(setData).catch((e) => setError(e.message || 'Could not load your saved products.'));
  }, []);
  useEffect(() => { load(page); }, [load, page]);

  const remove = async (product) => {
    setRemoving(product.id);
    try {
      await savedProductService.unsave(product.id);
      toast.success('Removed from saved.');
      // If that was the last card on this page, step back one page.
      if (data.products.length === 1 && page > 1) setPage(page - 1); else await load(page);
    } catch (e) { toast.error(e.message); } finally { setRemoving(null); }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold mb-1">Saved products</h1>
      <p className="text-sm text-ink-500 mb-5">Products you bookmarked to look at later. Prices and availability are whatever the business shows right now.</p>

      {error ? (
        <Card className="p-5" role="alert">
          <p className="text-sm text-red-600">{error}</p>
          <button type="button" onClick={() => load(page)} className="btn-secondary mt-3">Try again</button>
        </Card>
      ) : !data ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-busy="true" aria-label="Loading your saved products">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-64" />)}
        </div>
      ) : data.products.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No saved products yet"
          description="Tap the bookmark on any product to keep it here for later."
          action={<Link to="/discover" className="btn-primary">Discover businesses</Link>}
        />
      ) : (
        <>
          <p className="sr-only" role="status" aria-live="polite">{data.total} saved product{data.total === 1 ? '' : 's'}.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.products.map((p) => <SavedCard key={p.id} product={p} onRemove={remove} removing={removing === p.id} />)}
          </div>
          <Pagination page={data.page} pages={data.pages} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
