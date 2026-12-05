import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';

// Christmas campaign poster, shown once per visit on public pages.
// To retire it: set ENDS to a past date, or remove <PromoPopup /> from App.jsx.
const POSTER = '/campaign/christmas-bookings-2026.webp';
const ENDS = new Date('2026-12-26T23:59:59-05:00'); // change to the real last booking date
const SEEN_KEY = 'promo-christmas-2026-seen';
const SKIP = ['/admin', '/login', '/payment-proof', '/shop/order-confirmed'];

export default function PromoPopup() {
  const { pathname } = useLocation();
  const [ready, setReady] = useState(false);   // image decoded
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);   // drives the fade-in
  const closeRef = useRef(null);
  const attempted = useRef(false);

  const eligible = () => {
    if (new Date() > ENDS) return false;
    if (SKIP.some((p) => pathname === p || pathname.startsWith(p + '/'))) return false;
    try { if (sessionStorage.getItem(SEEN_KEY)) return false; } catch {}
    return true;
  };

  // First eligible page of the visit: preload the poster, then open.
  useEffect(() => {
    if (attempted.current || !eligible()) return;
    attempted.current = true;
    const img = new Image();
    img.onload = () => setReady(true);
    img.src = POSTER;
  }, [pathname]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      setOpen(true);
      try { sessionStorage.setItem(SEEN_KEY, '1'); } catch {}
      requestAnimationFrame(() => setShown(true));
    }, 700);
    return () => clearTimeout(t);
  }, [ready]);

  const close = () => { setShown(false); setTimeout(() => setOpen(false), 180); };

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    const prevFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Christmas bookings now open"
      onClick={close}
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-3"
      style={{ opacity: shown ? 1 : 0, transition: 'opacity 180ms ease-out' }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative"
        style={{
          transform: shown ? 'scale(1)' : 'scale(0.96)',
          transition: 'transform 200ms cubic-bezier(0.23, 1, 0.32, 1)',
        }}
      >
        <Link to="/book" onClick={close} className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9B45B]">
          <img
            src={POSTER}
            alt="Christmas bookings now open at ClassyqBraidsLuxe. Book your holiday braids online."
            width="1080"
            height="1350"
            className="block rounded-xl"
            style={{ maxHeight: '88dvh', maxWidth: 'min(94vw, 760px)', width: 'auto', height: 'auto' }}
          />
        </Link>
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Close and continue to the site"
          className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-full border border-[#D9B45B]/70 bg-[#130F0B]/90 text-[#F2E9DA] transition-transform active:scale-95 hover:bg-[#130F0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9B45B]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
