import { useState, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useApp, imgUrl } from '../context/AppContext';
import ProductCard from '../components/ProductCard';
import ICONS from '../components/Icons';

export default function ProductsPage() {
  const { cats, prods } = useApp();
  // Categories shown to customers: not hidden in Admin, and with at least one visible product (no empty "Calendars 0")
  const shopCats = cats.filter(c => !c.hidden && prods.some(p => p.cat === c.id && !p.disabled));
  const navigate = useNavigate();
  const { catSlug } = useParams();
  const activeCat = catSlug || 'all';
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    let list = prods.filter(p => !p.disabled);
    if (activeCat !== 'all') list = list.filter(p => p.cat === activeCat);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(p => p.name.toLowerCase().includes(q) || p.desc?.toLowerCase().includes(q));
    }
    return list;
  }, [prods, activeCat, search]);

  function handleCatClick(id) {
    setSearch('');
    if (id === 'all') navigate('/products');
    else navigate(`/products/${id}`);
  }

  return (
    <div>
      <div style={{ background: 'var(--dk)', borderBottom: '1px solid var(--bd)', padding: '44px 0', textAlign: 'center' }}>
        <div className="W">
          <div className="badge-orange" style={{ marginBottom: 12 }}>{activeCat === 'all' ? 'Full Catalogue' : 'Category'}</div>
          <h1 className="D" style={{ fontSize: 'clamp(32px,5vw,58px)', marginBottom: 8 }}>
            {activeCat === 'all' ? 'All Products' : (cats.find(c => c.id === activeCat)?.l || 'Products')}
          </h1>
          <p style={{ fontSize: 13, color: 'var(--mu)', maxWidth: 680, margin: '0 auto', lineHeight: 1.6 }}>{(activeCat !== 'all' && cats.find(c => c.id === activeCat)?.desc?.trim()) || 'Professional print, signs & graphics for businesses across Canada.'}</p>
        </div>
      </div>

      <div className="W">
        <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 24, padding: '28px 0 72px', alignItems: 'start' }} className="pl-layout">
          {/* Sidebar */}
          <div style={{ position: 'sticky', top: 72 }} className="pl-sidebar">
            <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 12, marginBottom: 10 }}>
              <div style={{ position: 'relative' }}>
                <label htmlFor="product-search" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)' }}>Search products</label>
                <span style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--mu)', display: 'flex' }}>{ICONS.search(14)}</span>
                <input id="product-search" className="finp" style={{ paddingLeft: 32, fontSize: 12 }} placeholder="Search products…" value={search} onChange={e => setSearch(e.target.value)} />
              </div>
            </div>
            <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 10 }}>
              <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--mu)', padding: '4px 8px 10px', borderBottom: '1px solid var(--bd)', marginBottom: 4 }}>Categories</div>
              <SidebarItem label="All Products" count={prods.filter(p => !p.disabled).length} active={activeCat === 'all'} onClick={() => handleCatClick('all')} />
              {shopCats.map(c => (
                <SidebarItem key={c.id} label={c.l} img={c.img} count={prods.filter(p => p.cat === c.id && !p.disabled).length} active={activeCat === c.id} onClick={() => handleCatClick(c.id)} />
              ))}
            </div>
          </div>

          {/* Grid */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ fontSize: 12, color: 'var(--mu)' }}>
                <strong style={{ color: 'var(--tx)' }}>{filtered.length}</strong> products
                {activeCat !== 'all' && ` in ${cats.find(c => c.id === activeCat)?.l}`}
              </div>
            </div>
            {filtered.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--mu)' }}>
                <div style={{ marginBottom: 16, color: 'var(--mu)', display: 'flex', justifyContent: 'center' }}>{ICONS.search(44)}</div>
                <div style={{ fontWeight: 700, marginBottom: 8 }}>No products found</div>
                <div style={{ fontSize: 12 }}>Try a different search or category</div>
                <button className="btn btn-ghost" style={{ marginTop: 16 }} onClick={() => handleCatClick('all')}>Clear filters</button>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(196px,1fr))', gap: 12 }}>
                {filtered.map(p => <ProductCard key={p.id} prod={p} onOpen={() => navigate(`/products/${p.cat}/${p.id}`)} />)}
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        @media(max-width:1060px) {
          .pl-layout { grid-template-columns:1fr !important; }
          .pl-sidebar { position:static !important; }
        }
      `}</style>
    </div>
  );
}

function SidebarItem({ label, img, count, active, onClick }) {
  return (
    <div onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'space-between', padding: '7px 8px', borderRadius: 6, fontSize: 12, cursor: 'pointer', transition: 'all .15s', color: active ? 'var(--o)' : 'var(--mu)', background: active ? 'rgba(249,115,22,.09)' : 'transparent', fontWeight: active ? 600 : 400 }}
      onMouseEnter={e => !active && (e.currentTarget.style.color = 'var(--tx)')}
      onMouseLeave={e => !active && (e.currentTarget.style.color = 'var(--mu)')}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {img
          ? <img src={imgUrl(img, 80)} alt={label} style={{ width: 20, height: 20, objectFit: 'cover', borderRadius: 4, flexShrink: 0 }} loading="lazy" />
          : <span style={{ display: 'flex', color: 'var(--mu)' }}>{ICONS.image(14)}</span>}
        <span>{label}</span>
      </div>
      <span style={{ fontSize: 10, background: 'var(--s2)', border: '1px solid var(--bd)', borderRadius: 10, padding: '1px 5px', color: 'var(--mu)', flexShrink: 0 }}>{count}</span>
    </div>
  );
}
