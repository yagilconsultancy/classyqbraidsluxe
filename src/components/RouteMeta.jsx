import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import seo from '@/seo/pages.json';

// Keeps title, description and canonical correct after client-side navigation.
export default function RouteMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const key = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
    const page = seo.pages[key];
    if (!page) return;
    document.title = page.title;
    const set = (sel, make, attr, val) => {
      let el = document.head.querySelector(sel);
      if (!el) { el = make(); document.head.appendChild(el); }
      el.setAttribute(attr, val);
    };
    set('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' }), 'content', page.description);
    set('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }), 'href', seo.site.url + (key === '/' ? '/' : key));
  }, [pathname]);
  return null;
}
