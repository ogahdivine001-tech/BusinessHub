import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { savedProductService } from '../services/savedProductService';

const BASE =
  'absolute top-2 right-2 w-10 h-10 rounded-full bg-white/90 dark:bg-ink-900/90 shadow flex items-center justify-center text-ink-700 dark:text-ink-200 hover:text-brand-600';

// Bookmark button for a product card (place it inside a `relative` image area).
// The accessible name stays "Save <product>" and aria-pressed carries the state,
// so a screen reader hears "Save Cake, toggle button, pressed" and not a flip-flopping label.
export default function SaveProductButton({ product, saved, ownBusiness, onChange }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  if (ownBusiness) return null; // you cannot save your own product
  if (!user) {
    return (
      <Link to="/register?type=buyer" className={BASE} aria-label={`Log in or sign up to save ${product.name}`} title="Log in or create a free customer account to save products">
        <Bookmark size={18} aria-hidden="true" />
      </Link>
    );
  }

  const toggle = async () => {
    const next = !saved;
    setBusy(true);
    onChange(product._id, next); // show the change straight away...
    try {
      if (next) await savedProductService.save(product._id);
      else await savedProductService.unsave(product._id);
      toast.success(next ? 'Saved to your account.' : 'Removed from saved.');
    } catch (err) {
      onChange(product._id, saved); // ...and put it back if the server said no
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={saved} aria-label={`Save ${product.name}`} title={saved ? 'Saved. Click to remove' : 'Save for later'} className={BASE}>
      <Bookmark size={18} aria-hidden="true" className={saved ? 'fill-current text-brand-600' : ''} />
    </button>
  );
}
