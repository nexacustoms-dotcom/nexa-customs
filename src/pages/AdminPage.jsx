// Nexa Customs Admin Panel v2
import { parseOrderItems } from '../lib/proofSpecs';
import { parseLabelSize, labelSizeKey, labelFormulaPrice, labelPrice, LABEL_DEFAULT_SIZES } from '../lib/productPricing';
import { useState, useRef, useEffect } from 'react';
import { useApp, sendEmailJS } from '../context/AppContext';
import { signIn, signOut, getAccessToken, authHeaders, sessionEmail } from '../lib/adminSession';
import { buildEmail, notificationKeyFor } from '../lib/emailBuilder';
import NotificationsTab from './NotificationsTab';
import SeoTab from './SeoTab';
import RichTextEditor from '../components/RichTextEditor';
import { SHOP, SHOP_FULL } from '../data/shop';

const TABS = [
  { id: 'orders',     label: '📦 Orders' },
  { id: 'products',   label: '🖨️ Products' },
  { id: 'categories', label: '📁 Categories' },
  { id: 'appearance', label: '🎨 Appearance' },
  { id: 'settings',   label: '⚙️ Settings' },
  { id: 'pages',      label: '📄 Pages' },
  { id: 'emails',     label: '📬 Emails' },
  { id: 'notify',     label: '🔔 Notifications' },
  { id: 'seo',        label: '🔎 SEO' },
  { id: 'pricing',    label: '💰 Pricing' },
];

// ── SUPABASE UPLOAD ───────────────────────────────────────────────────────────
async function uploadToSupabase(file, folder, ls) {
  const supaUrl = import.meta.env.VITE_SUPA_URL || ls.raw('nxt_supa_url', '');
  const supaKey = import.meta.env.VITE_SUPA_KEY || ls.raw('nxt_supa_key', '');

  if (!supaUrl || !supaKey || supaKey.length < 10)
    return { error: 'Supabase not configured — go to Settings tab first' };

  const ext = file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const safeName = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  try {
    // Uploads need the admin sign-in
    const res = await fetch(`${supaUrl}/storage/v1/object/nexa-media/${safeName}`, {
      method: 'POST',
      headers: await authHeaders(supaUrl, supaKey, { 'Content-Type': file.type || 'image/jpeg', 'x-upsert': 'true' }),
      body: file,
    });

    if (res.ok) {
      return { url: `${supaUrl}/storage/v1/object/public/nexa-media/${safeName}` };
    }

    // If auth failed, try without auth (fully public bucket)
    const res2 = await fetch(`${supaUrl}/storage/v1/object/nexa-media/${safeName}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'image/jpeg',
        'x-upsert': 'true',
      },
      body: file,
    });

    if (res2.ok) {
      return { url: `${supaUrl}/storage/v1/object/public/nexa-media/${safeName}` };
    }

    const errText = await res2.text();
    let friendlyError = `Upload failed (${res2.status})`;
    if (res2.status === 400) friendlyError = 'Bucket policy error — go to Supabase → Storage → nexa-media → Edit → enable Public bucket';
    if (res2.status === 404) friendlyError = 'Bucket "nexa-media" not found — create it in Supabase Storage and set to Public';
    if (res2.status === 403) friendlyError = 'Permission denied — go to Supabase → Storage → nexa-media → Edit → enable Public bucket';
    return { error: friendlyError };

  } catch (e) {
    return { error: 'Network error: ' + e.message };
  }
}

// ── IMAGE UPLOAD COMPONENT ────────────────────────────────────────────────────
function ImageUpload({ label, value, onChange, folder, note }) {
  const { ls, showToast } = useApp();
  const [uploading, setUploading] = useState(false);
  const ref = useRef();

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { showToast('Max file size is 5MB'); return; }
    setUploading(true);
    const result = await uploadToSupabase(file, folder, ls);
    setUploading(false);
    if (result.error) { showToast('❌ Upload failed: ' + result.error); return; }
    onChange(result.url);
    showToast('✅ Image uploaded!');
  }

  return (
    <div className="afg">
      <label className="aflbl">{label}</label>
      {value ? (
        <div style={{ marginBottom: 8, display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src={value} alt="" style={{ width: 64, height: 64, objectFit: 'contain', background: 'var(--s2)', borderRadius: 8, border: '1px solid var(--bd)', padding: 4 }} onError={e => e.target.style.display = 'none'} />
          <button onClick={() => onChange('')} style={{ fontSize: 11, color: '#f87171', background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 6, padding: '4px 10px', cursor: 'pointer' }}>✕ Remove</button>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button onClick={() => ref.current?.click()} disabled={uploading} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid var(--o)', background: 'rgba(249,115,22,.1)', color: 'var(--o)', fontSize: 12, fontWeight: 600, cursor: uploading ? 'wait' : 'pointer', fontFamily: "'DM Sans',sans-serif", opacity: uploading ? 0.6 : 1 }}>
          {uploading ? '⏳ Uploading…' : '📁 Upload Image'}
        </button>
        <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFile} />
        <span style={{ fontSize: 11, color: 'var(--mu)' }}>or paste a URL below</span>
      </div>
      <input className="ainp" style={{ marginTop: 6 }} placeholder="https://…" value={value || ''} onChange={e => onChange(e.target.value)} />
      {note && <div style={{ fontSize: 10, color: 'var(--mu)', marginTop: 3 }}>{note}</div>}
    </div>
  );
}

// ── INSERT IMAGE INTO PAGE TEXT ───────────────────────────────────────────────
function InsertImageButton({ onInsert }) {
  const { ls, showToast } = useApp();
  const [uploading, setUploading] = useState(false);
  const ref = useRef();

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { showToast('Max file size is 5MB'); return; }
    setUploading(true);
    const result = await uploadToSupabase(file, 'pages', ls);
    setUploading(false);
    e.target.value = '';
    if (result.error) { showToast('❌ Upload failed: ' + result.error); return; }
    onInsert(`\n\n![Image](${result.url})\n\n`);
    showToast('✅ Image uploaded and inserted!');
  }

  return (
    <>
      <button type="button" className="abtn" onClick={() => ref.current?.click()} disabled={uploading} style={{ fontSize: 11 }}>
        {uploading ? '⏳ Uploading…' : '📁 Insert Image'}
      </button>
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleFile} />
    </>
  );
}

function MediaSyntaxHelp() {
  return (
    <div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 6, lineHeight: 1.7 }}>
      🔗 To add a working link, write: <code style={{ background: 'var(--s2)', padding: '1px 5px', borderRadius: 4 }}>[Click here](https://example.com)</code> or for email: <code style={{ background: 'var(--s2)', padding: '1px 5px', borderRadius: 4 }}>[Email us](mailto:info@nexacustoms.ca)</code>
    </div>
  );
}

// ── ADMIN ROOT ────────────────────────────────────────────────────────────────
export default function AdminPage() {
  const { go, adminAuthed, setAdminAuthed, showToast, ls } = useApp();
  const [tab, setTab] = useState('products');
  const [pw, setPw] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const supaUrlA = import.meta.env.VITE_SUPA_URL || ls.raw('nxt_supa_url', '');
  const supaKeyA = import.meta.env.VITE_SUPA_KEY || ls.raw('nxt_supa_key', '');

  // If a saved sign-in has expired or was revoked, send the visitor back to the login screen
  useEffect(() => {
    if (!adminAuthed) return;
    getAccessToken(supaUrlA, supaKeyA).then(tok => { if (!tok) setAdminAuthed(false); });
  }, [adminAuthed]);

  async function checkPw() {
    if (busy) return;
    if (!supaUrlA || !supaKeyA) { showToast('Supabase is not configured for this site'); return; }
    setBusy(true);
    const r = await signIn(supaUrlA, supaKeyA, email, pw);
    setBusy(false);
    if (r.ok) { setPw(''); setAdminAuthed(true); }
    else showToast('❌ ' + r.error);
  }
  function logout() { signOut(); setAdminAuthed(false); go('home'); showToast('Signed out'); }

  if (!adminAuthed) return (
    <div style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 36, maxWidth: 380, width: '100%', textAlign: 'center' }}>
        <div style={{ fontSize: 40, marginBottom: 16 }}>⚙️</div>
        <h2 className="D" style={{ fontSize: 28, marginBottom: 20 }}>Admin Access</h2>
        <div className="fgrp">
          <label className="flbl">Email</label>
          <input className="finp" type="email" autoComplete="username" placeholder="Admin email" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === 'Enter' && checkPw()} />
        </div>
        <div className="fgrp">
          <label className="flbl">Password</label>
          <input className="finp" type="password" autoComplete="current-password" placeholder="Enter admin password" value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && checkPw()} />
        </div>
        <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: 8 }} disabled={busy} onClick={checkPw}>{busy ? 'Signing in…' : 'Sign In →'}</button>
        <div style={{ marginTop: 16 }}><span onClick={() => go('home')} style={{ fontSize: 12, color: 'var(--mu)', cursor: 'pointer' }}>← Back to Store</span></div>
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ background: 'var(--dk)', borderBottom: '1px solid var(--bd)' }}>
        <div style={{ maxWidth: 1300, margin: '0 auto', padding: '0 28px', minHeight: 54, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 17, color: 'var(--o)', textTransform: 'uppercase', marginRight: 8 }}>⚙️ Admin</div>
            <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              {TABS.map(t => (
                <button key={t.id} onClick={() => setTab(t.id)} style={{ padding: '7px 13px', borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", border: 'none', transition: 'all .15s', color: tab === t.id ? 'var(--o)' : 'var(--mu)', background: tab === t.id ? 'rgba(249,115,22,.12)' : 'none' }}>{t.label}</button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => go('home')} className="abtn">← Store</button>
            <button onClick={logout} style={{ padding: '6px 12px', borderRadius: 6, fontSize: 11, fontWeight: 600, border: '1px solid rgba(239,68,68,.3)', background: 'rgba(239,68,68,.1)', color: '#f87171', cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>Sign Out</button>
          </div>
        </div>
      </div>
      <div style={{ maxWidth: 1300, margin: '0 auto', padding: '24px 28px 80px' }}>
        {tab === 'orders'     && <OrdersTab />}
        {tab === 'products'   && <ProductsTab />}
        {tab === 'categories' && <CategoriesTab />}
        {tab === 'appearance' && <AppearanceTab />}
        {tab === 'settings'   && <SettingsTab />}
        {tab === 'pages'      && <PagesTab />}
        {tab === 'emails'     && <EmailsTab />}
        {tab === 'notify'     && <NotificationsTab />}
        {tab === 'seo'        && <SeoTab />}
        {tab === 'pricing'    && <PricingTab />}
      </div>
    </div>
  );
}

// ── PRODUCTS TAB ──────────────────────────────────────────────────────────────
function ProductsTab() {
  const { prods, setProds, cats, showToast } = useApp();
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');     // all | active | disabled
  const disabledCount = prods.filter(p => p.disabled).length;

  const filtered = prods.filter(p =>
    (filterCat === 'all' || p.cat === filterCat) &&
    (filterStatus === 'all' || (filterStatus === 'disabled' ? !!p.disabled : !p.disabled)) &&
    (!search.trim() || String(p.name || '').toLowerCase().includes(search.toLowerCase()))
  );

  function saveEdit(updated) {
    if (updated._isNew) {
      // New product — add to list
      const { _isNew, ...clean } = updated;
      // Give the product a clean web address from its name (e.g. "Custom Lanyards" -> custom-lanyards)
      // instead of the temporary new-product-123456 id, so Google and customers get a proper URL.
      let base = String(clean.name || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      if (!base || base === 'new-product') base = clean.id;
      let slug = base, n = 2;
      while (prods.some(p => p.id === slug)) slug = `${base}-${n++}`;
      clean.id = slug;
      setProds(prev => [...prev, clean]);
    } else {
      setProds(prev => prev.map(p => p.id === updated.id ? updated : p));
    }
    setEditing(null);
    showToast('✅ Product saved!');
  }
  function toggleDisable(id) { setProds(prev => prev.map(p => p.id === id ? { ...p, disabled: !p.disabled } : p)); }

  function startNewProduct() {
    const slug = 'new-product-' + Date.now();
    const blank = {
      _isNew: true,
      id:      slug,
      name:    'New Product',
      desc:    '',
      long_desc: '',
      badge:   '',
      cat:     cats[0]?.id || 'business-cards',
      imgs:    [],
      specs:   [],
      disabled: false,
      rush_ok:  true,
      express_ok: true,
      sameday_max_qty: 0,
      allow_custom_qty: false,
      qty_mode: 'tiles',
      label_configurator: false,
      pricing: [
        { q: 25,  p: 0 },
        { q: 50,  p: 0 },
        { q: 100, p: 0 },
        { q: 250, p: 0 },
        { q: 500, p: 0 },
      ],
      opts: [],
      sqft: { enabled: false },
    };
    setEditing(blank);
  }

  if (editing) return <ProductEditor prod={editing} cats={cats} onSave={saveEdit} onCancel={() => setEditing(null)} />;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 24 }}>Products ({filtered.length} / {prods.length})</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select className="finp" style={{ width: 170, fontSize: 12, padding: '8px 10px' }} value={filterCat} onChange={e => setFilterCat(e.target.value)}>
            <option value="all">All Categories</option>
            {cats.map(c => <option key={c.id} value={c.id}>{c.l}</option>)}
          </select>
          <select className="finp" style={{ width: 170, fontSize: 12, padding: '8px 10px' }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="active">Showing on website ({prods.length - disabledCount})</option>
            <option value="disabled">Hidden from website ({disabledCount})</option>
          </select>
          <input className="finp" style={{ width: 200, fontSize: 12 }} placeholder="Search products…" value={search} onChange={e => setSearch(e.target.value)} />
          <button className="abtn abtn-add" style={{ fontSize: 13, padding: '8px 16px', fontWeight: 700, whiteSpace: 'nowrap' }} onClick={startNewProduct}>
            + New Product
          </button>
        </div>
      </div>
      <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="atable">
            <thead><tr><th>Product</th><th>Category</th><th>Image</th><th>From Price</th><th>Badge</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {filtered.map(p => {
                const cat = cats.find(c => c.id === p.cat);
                const img = p.imgs?.find(x => x?.length) || '';
                return (
                  <tr key={p.id} style={{ opacity: p.disabled ? 0.45 : 1 }}>
                    <td style={{ fontWeight: 600 }}>{p.name}</td>
                    <td style={{ color: 'var(--mu)', fontSize: 12 }}>{cat?.l || p.cat}</td>
                    <td>
                      {img
                        ? <img src={img} alt="" style={{ width: 38, height: 38, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--bd)' }} />
                        : <span style={{ fontSize: 10, color: 'var(--mu)', background: 'var(--s2)', padding: '3px 7px', borderRadius: 4 }}>No img</span>}
                    </td>
                    <td style={{ color: 'var(--o)', fontFamily: "'DM Mono',monospace" }}>${(p.pricing?.[0]?.p ?? 0).toFixed(2)}</td>
                    <td>{p.badge && <span className="badge-orange">{p.badge}</span>}</td>
                    <td><span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 10, fontWeight: 700, background: p.disabled ? 'rgba(239,68,68,.1)' : 'rgba(34,197,94,.1)', color: p.disabled ? '#f87171' : 'var(--gr)', border: `1px solid ${p.disabled ? 'rgba(239,68,68,.2)' : 'rgba(34,197,94,.2)'}` }}>{p.disabled ? 'Hidden' : 'Active'}</span></td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button className="abtn" onClick={() => setEditing({ ...p, imgs: [...(p.imgs || [])] })}>✏️ Edit</button>
                      <button className="abtn" onClick={() => toggleDisable(p.id)} style={{ color: p.disabled ? 'var(--gr)' : '#f87171', borderColor: p.disabled ? 'rgba(34,197,94,.3)' : 'rgba(239,68,68,.3)' }}>{p.disabled ? 'Show' : 'Hide'}</button>
                      <button className="abtn" onClick={() => { if(window.confirm('Delete ' + p.name + '? This cannot be undone.')) { setProds(prev => prev.filter(x => x.id !== p.id)); showToast('🗑️ Product deleted'); } }} style={{ color: '#f87171', borderColor: 'rgba(239,68,68,.3)' }}>🗑️</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── PRODUCT EDITOR ────────────────────────────────────────────────────────────
function ProductEditor({ prod, cats, onSave, onCancel }) {
  const { ls, showToast } = useApp();
  const [p, setP] = useState({ ...prod, imgs: [...(prod.imgs || [])], pricing: prod.pricing.map(t => ({ ...t })) });
  const [uploading, setUploading] = useState(false);
  const imgRef = useRef();
  const upd = k => v => setP(prev => ({ ...prev, [k]: v }));

  async function handleImgUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Please select an image file'); return; }
    if (file.size > 5 * 1024 * 1024) { showToast('Max 5MB per image'); return; }
    setUploading(true);
    const result = await uploadToSupabase(file, 'products', ls);
    setUploading(false);
    if (result.error) { showToast('❌ ' + result.error); return; }
    setP(prev => ({ ...prev, imgs: [result.url, ...(prev.imgs || []).filter(x => x?.length).slice(0, 3)] }));
    showToast('✅ Image uploaded!');
    e.target.value = '';
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 }}>
        <button className="abtn" onClick={onCancel}>← Back</button>
        <h2 style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 22 }}>{prod._isNew ? '✨ New Product' : 'Edit: ' + prod.name}</h2>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }} className="ed-grid">
        {/* Left */}
        <div>
          <div className="aform-section">
            <div className="aform-title">Basic Info</div>
            <div className="afg"><label className="aflbl">Product Name</label><input className="ainp" value={p.name} onChange={e => upd('name')(e.target.value)} /></div>
            <div className="afg"><label className="aflbl">Description</label><textarea className="ainp" rows="3" style={{ resize: 'vertical', minHeight: 70 }} value={p.desc || ''} onChange={e => upd('desc')(e.target.value)} /></div>
            <div className="afg"><label className="aflbl">Badge (optional)</label><input className="ainp" placeholder="Most Popular, Premium, 30% OFF…" value={p.badge || ''} onChange={e => upd('badge')(e.target.value)} /></div>
            <div className="afg">
              <label className="aflbl">Extended Description <span style={{fontWeight:400,color:'var(--mu)',textTransform:'none'}}>(shown under short desc on product page)</span></label>
              <textarea className="ainp" rows="6" style={{resize:'vertical',minHeight:120}} value={p.long_desc||''} onChange={e => upd('long_desc')(e.target.value)} placeholder="Write 2-3 short paragraphs (leave a blank line between them). For a bullet list, start each line with '- ', e.g.&#10;&#10;- Weatherproof Coroplast material&#10;- Double-sided full colour printing&#10;- Grommets available on request" />
            </div>
            <div className="afg"><label className="aflbl">Category</label>
              <select className="ainp" value={p.cat} onChange={e => upd('cat')(e.target.value)}>
                {cats.map(c => <option key={c.id} value={c.id}>{c.l}</option>)}
              </select>
            </div>
          </div>
          {/* Specifications */}
          <div className="aform-section" style={{ marginTop: 16 }}>
            <div className="aform-title">📋 Specifications</div>
            <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 12, lineHeight: 1.6 }}>Key/value pairs shown in a specs table on the product page. e.g. "Material" → "16pt C2S Gloss"</p>
            {(p.specs || []).map((sp, si) => (
              <div key={si} style={{ display:'grid', gridTemplateColumns:'1fr 1fr auto', gap:8, marginBottom:8, alignItems:'center' }}>
                <input className="ainp" placeholder="e.g. Material" value={sp.k||''} onChange={e => { const ns=[...(p.specs||[])]; ns[si]={...ns[si],k:e.target.value}; upd('specs')(ns); }} />
                <input className="ainp" placeholder="e.g. 16pt C2S Gloss" value={sp.v||''} onChange={e => { const ns=[...(p.specs||[])]; ns[si]={...ns[si],v:e.target.value}; upd('specs')(ns); }} />
                <button onClick={() => upd('specs')((p.specs||[]).filter((_,i)=>i!==si))} style={{ padding:'7px 10px', borderRadius:6, border:'1px solid rgba(239,68,68,.3)', background:'rgba(239,68,68,.08)', color:'#f87171', cursor:'pointer', fontSize:12 }}>✕</button>
              </div>
            ))}
            <button className="abtn abtn-add" style={{fontSize:12,padding:'6px 12px',marginTop:4}} onClick={() => upd('specs')([...(p.specs||[]),{k:'',v:''}])}>+ Add Spec Row</button>
          </div>

          {/* Product Images */}
          <div className="aform-section" style={{ marginTop: 16 }}>
            <div className="aform-title">📸 Product Images</div>
            <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 12, lineHeight: 1.6 }}>Upload up to 4 photos. First image is the main display image shown on the product card and detail page.</p>
            {/* Current images grid */}
            {(p.imgs || []).filter(x => x?.length).length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
                {(p.imgs || []).filter(x => x?.length).map((img, i) => (
                  <div key={i} style={{ position: 'relative' }}>
                    <img src={img} alt="" style={{ width: 80, height: 80, objectFit: 'cover', borderRadius: 8, border: `2px solid ${i === 0 ? 'var(--o)' : 'var(--bd)'}`, display: 'block' }} />
                    {i === 0 && <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'var(--o)', color: '#000', fontSize: 8, fontWeight: 800, textAlign: 'center', borderRadius: '0 0 6px 6px', padding: '2px 0' }}>MAIN</div>}
                    <button onClick={() => setP(prev => ({ ...prev, imgs: prev.imgs.filter((_, idx) => idx !== i) }))} style={{ position: 'absolute', top: -6, right: -6, background: '#ef4444', color: '#fff', border: 'none', borderRadius: '50%', width: 20, height: 20, fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}>✕</button>
                  </div>
                ))}
              </div>
            )}
            {/* Upload button */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
              <button onClick={() => imgRef.current?.click()} disabled={uploading} style={{ padding: '9px 16px', borderRadius: 8, border: '1px solid var(--o)', background: 'rgba(249,115,22,.1)', color: 'var(--o)', fontSize: 12, fontWeight: 600, cursor: uploading ? 'wait' : 'pointer', fontFamily: "'DM Sans',sans-serif", opacity: uploading ? 0.6 : 1 }}>
                {uploading ? '⏳ Uploading…' : '📁 Upload Photo'}
              </button>
              <input ref={imgRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImgUpload} />
              <span style={{ fontSize: 11, color: 'var(--mu)' }}>JPG, PNG, WebP · max 5MB</span>
            </div>
            {/* Paste URL */}
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="ainp" placeholder="Or paste image URL and press Enter" onKeyDown={e => {
                if (e.key === 'Enter' && e.target.value.trim()) {
                  setP(prev => ({ ...prev, imgs: [e.target.value.trim(), ...(prev.imgs || []).filter(x => x?.length).slice(0, 3)] }));
                  e.target.value = '';
                }
              }} />
            </div>
            <div style={{ fontSize: 10, color: 'var(--mu)', marginTop: 4 }}>💡 Requires Supabase storage bucket "nexa-media" to be set up (see Settings)</div>
          </div>
        </div>
        {/* Right — pricing */}
        <div className="aform-section">
          <div className="aform-title">Pricing Tiers</div>
          <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 12 }}>Base prices per quantity. Option multipliers apply on top at checkout.</p>
          {p.pricing.map((tier, i) => {
            const prevTier = i > 0 ? p.pricing[i - 1] : null;
            const unitPrice = tier.q > 0 ? tier.p / tier.q : 0;
            const prevUnitPrice = prevTier && prevTier.q > 0 ? prevTier.p / prevTier.q : null;
            const costsMoreThanSmallerTier = prevUnitPrice !== null && unitPrice > prevUnitPrice;
            const isDuplicateQty = p.pricing.filter(t => t.q === tier.q).length > 1;
            const isZero = tier.p <= 0;
            return (
              <div key={i} style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, color: 'var(--mu)', width: 64, flexShrink: 0, fontFamily: "'DM Mono',monospace" }}>Qty {tier.q >= 1000 ? (tier.q / 1000) + 'K' : tier.q}</span>
                  <div style={{ display: 'flex', alignItems: 'center', border: `1px solid ${costsMoreThanSmallerTier || isDuplicateQty || isZero ? '#f87171' : 'var(--bd)'}`, borderRadius: 7, overflow: 'hidden', background: 'var(--dk)', flex: 1 }}>
                    <span style={{ padding: '0 8px', color: 'var(--mu)', fontSize: 13 }}>$</span>
                    <input type="number" step="0.01" min="0" value={tier.p.toFixed(2)} className="ainp" style={{ border: 'none', background: 'transparent', borderRadius: 0 }}
                      onChange={e => { const np = [...p.pricing]; np[i] = { ...tier, p: parseFloat(e.target.value) || 0 }; upd('pricing')(np); }} />
                  </div>
                  <span style={{ fontSize: 10, color: 'var(--mu)', width: 70, flexShrink: 0, textAlign: 'right', fontFamily: "'DM Mono',monospace" }}>${unitPrice.toFixed(3)}/ea</span>
                </div>
                {costsMoreThanSmallerTier && (
                  <div style={{ fontSize: 10, color: '#f87171', marginTop: 2, marginLeft: 72 }}>⚠️ Per-unit price (${unitPrice.toFixed(3)}) is higher than the smaller {prevTier.q} tier (${prevUnitPrice.toFixed(3)}) — bulk should usually cost less per unit, double-check this isn't a typo</div>
                )}
                {isDuplicateQty && (
                  <div style={{ fontSize: 10, color: '#f87171', marginTop: 2, marginLeft: 72 }}>⚠️ Quantity {tier.q} is used more than once — only one will actually apply</div>
                )}
                {isZero && (
                  <div style={{ fontSize: 10, color: '#f87171', marginTop: 2, marginLeft: 72 }}>⚠️ Price is $0 — this tier will be free for customers</div>
                )}
              </div>
            );
          })}

          <div className="aform-section" style={{ marginTop: 18, borderColor: 'var(--o)', background: 'rgba(249,115,22,.06)' }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>🔢 How customers pick quantity</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              {[
                ['tiles', 'Preset amounts only', 'Just the tiles above (1, 6, 10...)'],
                ['counter', 'Type any amount only', 'No tiles — just a +/- counter'],
                ['both', 'Both', 'Tiles, plus a "Custom" option'],
              ].map(([id, label, desc]) => (
                <div key={id} onClick={() => upd('qty_mode')(id)}
                  style={{ cursor: 'pointer', padding: '10px 10px', borderRadius: 8, border: `1.5px solid ${(p.qty_mode || 'tiles') === id ? 'var(--o)' : 'var(--bd)'}`, background: (p.qty_mode || 'tiles') === id ? 'rgba(249,115,22,.12)' : 'var(--s2)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 3 }}>{label}</div>
                  <div style={{ fontSize: 10, color: 'var(--mu)', lineHeight: 1.4 }}>{desc}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--mu)', marginTop: 10, lineHeight: 1.6 }}>
              Any quantity, whether picked from a tile or typed in, is priced by interpolating between your two nearest tiers above — the discount curve always applies, even in "Type any amount only" mode.
            </div>
          </div>
          <div style={{ height: 1, background: 'var(--bd)', margin: '14px 0' }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" id="sqft-enabled" style={{ width: 16, height: 16 }} checked={!!p.sqft?.enabled}
              onChange={e => upd('sqft')(e.target.checked
                ? { enabled: true, rate: p.sqft?.rate || 5, min: p.sqft?.min || 1, minW: p.sqft?.minW || 0, minH: p.sqft?.minH || 0, maxW: p.sqft?.maxW || 0, maxH: p.sqft?.maxH || 0 }
                : { ...p.sqft, enabled: false })} />
            <label htmlFor="sqft-enabled" style={{ fontSize: 13 }}>Enable custom-size Sq Ft calculator for this product</label>
          </div>
          {p.sqft?.enabled && (
            <>
              <div style={{ height: 1, background: 'var(--bd)', margin: '14px 0' }} />
              <div className="aform-title" style={{ fontSize: 14 }}>Sq Ft Pricing</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="afg"><label className="aflbl">Rate ($/sq ft)</label><input type="number" step="0.25" className="ainp" value={p.sqft.rate} onChange={e => upd('sqft')({ ...p.sqft, rate: parseFloat(e.target.value) || p.sqft.rate })} /></div>
                <div className="afg"><label className="aflbl">Min Sq Ft</label><input type="number" step="0.5" className="ainp" value={p.sqft.min} onChange={e => upd('sqft')({ ...p.sqft, min: parseFloat(e.target.value) || p.sqft.min })} /></div>
                <div className="afg"><label className="aflbl">Min Width (ft)</label><input type="number" step="0.5" min="0" className="ainp" value={p.sqft.minW || ''} placeholder="e.g. 1" onChange={e => upd('sqft')({ ...p.sqft, minW: parseFloat(e.target.value) || 0 })} /></div>
                <div className="afg"><label className="aflbl">Min Height (ft)</label><input type="number" step="0.5" min="0" className="ainp" value={p.sqft.minH || ''} placeholder="e.g. 1" onChange={e => upd('sqft')({ ...p.sqft, minH: parseFloat(e.target.value) || 0 })} /></div>
                <div className="afg"><label className="aflbl">Max Width (ft) — 0 = no limit</label><input type="number" step="0.5" min="0" className="ainp" value={p.sqft.maxW || ''} placeholder="e.g. 10" onChange={e => upd('sqft')({ ...p.sqft, maxW: parseFloat(e.target.value) || 0 })} /></div>
                <div className="afg"><label className="aflbl">Max Height (ft) — 0 = no limit</label><input type="number" step="0.5" min="0" className="ainp" value={p.sqft.maxH || ''} placeholder="e.g. 50" onChange={e => upd('sqft')({ ...p.sqft, maxH: parseFloat(e.target.value) || 0 })} /></div>
              </div>
              {(!p.sqft.rate || p.sqft.rate <= 0) && (
                <div style={{ fontSize: 10, color: '#f87171', marginTop: 6 }}>⚠️ Rate is $0 — custom-size orders on this product will be free for customers</div>
              )}
              <div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 4 }}>Min/Max Width & Height shows warnings to customers if they enter sizes outside your limits. Set 0 to ignore.</div>

              <div style={{ height: 1, background: 'var(--bd)', margin: '16px 0' }} />
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>📉 Bulk Discount for Multiple Pieces</div>
              <div style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 10, lineHeight: 1.6 }}>
                Right now, ordering 10 identical pieces costs exactly 10× one piece — no bulk discount. Add tiers below if you want to reward bigger piece counts. Leave empty for no discount (today's behavior).
              </div>
              {(p.sqft.bulk_discounts || []).map((bd, bi) => (
                <div key={bi} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 11, color: 'var(--mu)' }}>At</span>
                  <input type="number" min="2" className="ainp" style={{ width: 70 }} value={bd.qty}
                    onChange={e => { const nx = [...p.sqft.bulk_discounts]; nx[bi] = { ...bd, qty: parseInt(e.target.value) || 2 }; upd('sqft')({ ...p.sqft, bulk_discounts: nx }); }} />
                  <span style={{ fontSize: 11, color: 'var(--mu)' }}>+ pieces, take</span>
                  <input type="number" min="0" max="90" className="ainp" style={{ width: 70 }} value={bd.pct}
                    onChange={e => { const nx = [...p.sqft.bulk_discounts]; nx[bi] = { ...bd, pct: parseInt(e.target.value) || 0 }; upd('sqft')({ ...p.sqft, bulk_discounts: nx }); }} />
                  <span style={{ fontSize: 11, color: 'var(--mu)' }}>% off per piece</span>
                  <button onClick={() => upd('sqft')({ ...p.sqft, bulk_discounts: p.sqft.bulk_discounts.filter((_, i) => i !== bi) })} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid rgba(239,68,68,.3)', background: 'rgba(239,68,68,.08)', color: '#f87171', cursor: 'pointer', fontSize: 11 }}>✕</button>
                </div>
              ))}
              <button className="abtn" style={{ fontSize: 11, padding: '6px 12px' }} onClick={() => upd('sqft')({ ...p.sqft, bulk_discounts: [...(p.sqft.bulk_discounts || []), { qty: 5, pct: 5 }] })}>+ Add Discount Tier</button>
            </>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
        <button className="abtn abtn-add" onClick={() => onSave(p)}>💾 Save Product</button>
        <button className="abtn" onClick={onCancel}>Cancel</button>
      </div>
      <style>{`.ed-grid{@media(max-width:640px){grid-template-columns:1fr !important}}`}</style>
    </div>
  );
}

// ── CATEGORIES TAB ────────────────────────────────────────────────────────────
function CategoriesTab() {
  const { cats, setCats, showToast, ls } = useApp();
  const [editingCat, setEditingCat] = useState(null); // category id being edited
  const [uploading, setUploading] = useState(null);   // category id being uploaded
  const [descCat, setDescCat] = useState(null);     // category id whose description is open
  const [descDraft, setDescDraft] = useState('');
  const fileRefs = useRef({});

  function openDesc(c) { setDescCat(c.id); setDescDraft(c.desc || ''); }
  function saveDesc(catId) {
    setCats(prev => prev.map(x => x.id === catId ? { ...x, desc: descDraft.trim() } : x));
    setDescCat(null);
    showToast('✅ Category description saved!');
  }

  function move(i, dir) {
    const arr = [...cats]; const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; setCats(arr); showToast('Order updated.');
  }

  async function handleCatImg(e, catId) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Please select an image'); return; }
    if (file.size > 5 * 1024 * 1024) { showToast('Max 5MB'); return; }
    setUploading(catId);
    const result = await uploadToSupabase(file, 'categories', ls);
    setUploading(null);
    if (result.error) { showToast('❌ ' + result.error); return; }
    setCats(prev => prev.map(c => c.id === catId ? { ...c, img: result.url } : c));
    showToast('✅ Category image uploaded!');
    e.target.value = '';
  }

  function removeCatImg(catId) {
    setCats(prev => prev.map(c => c.id === catId ? { ...c, img: null } : c));
    showToast('Image removed.');
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <h2 style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 24 }}>Categories ({cats.length})</h2>
        <div style={{ fontSize: 12, color: 'var(--mu)' }}>Use ↑↓ to reorder · Upload images and edit descriptions for each category</div>
      </div>
      <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', overflow: 'hidden' }}>
        {cats.map((c, i) => (
          <div key={c.id} style={{ borderBottom: i < cats.length - 1 ? '1px solid var(--bd)' : 'none', opacity: c.hidden ? 0.45 : 1 }}>
            {/* Main row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px' }}>
              {/* Category image thumbnail */}
              <div style={{ width: 48, height: 48, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--bd)', background: 'var(--s2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}
                onClick={() => fileRefs.current[c.id]?.click()}
                title="Click to upload category image"
              >
                {c.img
                  ? <img src={c.img} alt={c.l} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <span style={{ fontSize: 22 }}>{uploading === c.id ? '⏳' : c.i}</span>}
              </div>
              <input ref={el => fileRefs.current[c.id] = el} type="file" accept="image/*" style={{ display: 'none' }} onChange={e => handleCatImg(e, c.id)} />

              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{c.l}</div>
                <div style={{ fontSize: 10, color: 'var(--mu)', fontFamily: "'DM Mono',monospace" }}>{c.id}</div>
              </div>

              {/* Status badge */}
              <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 10, fontWeight: 700, background: c.hidden ? 'rgba(239,68,68,.1)' : 'rgba(34,197,94,.1)', color: c.hidden ? '#f87171' : 'var(--gr)', border: `1px solid ${c.hidden ? 'rgba(239,68,68,.2)' : 'rgba(34,197,94,.2)'}` }}>{c.hidden ? 'Hidden' : 'Visible'}</span>
              {c.img && <span className="badge-green" style={{ fontSize: 9 }}>Has Image</span>}

              {/* Actions */}
              <div style={{ display: 'flex', gap: 4 }}>
                <button className="abtn" onClick={() => move(i, -1)}>↑</button>
                <button className="abtn" onClick={() => move(i, 1)}>↓</button>
                <button className="abtn" onClick={() => fileRefs.current[c.id]?.click()} style={{ color: 'var(--o)', borderColor: 'rgba(249,115,22,.3)' }} title="Upload image">📁</button>
                <button className="abtn" onClick={() => (descCat === c.id ? setDescCat(null) : openDesc(c))} style={{ color: c.desc ? 'var(--gr)' : 'var(--o)', borderColor: 'rgba(249,115,22,.3)' }} title="Edit description">✏️ Description</button>
                {c.img && <button className="abtn" onClick={() => removeCatImg(c.id)} style={{ color: '#f87171', borderColor: 'rgba(239,68,68,.3)' }} title="Remove image">✕</button>}
                <button className="abtn" onClick={() => setCats(prev => prev.map(x => x.id === c.id ? { ...x, hidden: !x.hidden } : x))} style={{ color: c.hidden ? 'var(--gr)' : '#f87171', borderColor: c.hidden ? 'rgba(34,197,94,.3)' : 'rgba(239,68,68,.3)' }}>{c.hidden ? 'Show' : 'Hide'}</button>
              </div>
            </div>
            {/* Description editor (expanded) */}
            {descCat === c.id && (
              <div style={{ padding: '0 16px 14px' }}>
                <label htmlFor={`cat-desc-${c.id}`} style={{ display: 'block', fontSize: 11, color: 'var(--mu)', marginBottom: 6 }}>
                  Description shown under the "{c.l}" title on its category page. Leave empty to use the standard line.
                </label>
                <textarea id={`cat-desc-${c.id}`} className="ainp" rows={3} style={{ width: '100%', fontSize: 12, resize: 'vertical' }}
                  maxLength={300}
                  placeholder="Professional print, signs & graphics for businesses across Canada."
                  value={descDraft} onChange={e => setDescDraft(e.target.value)} />
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                  <button className="abtn" onClick={() => saveDesc(c.id)} style={{ color: 'var(--gr)', borderColor: 'rgba(34,197,94,.3)' }}>Save description</button>
                  <button className="abtn" onClick={() => setDescCat(null)}>Cancel</button>
                  <span style={{ fontSize: 11, color: 'var(--mu)', marginLeft: 'auto' }}>{descDraft.length}/300</span>
                </div>
              </div>
            )}
            {/* Image URL input (expanded) */}
            {editingCat === c.id && (
              <div style={{ padding: '0 16px 14px', display: 'flex', gap: 8 }}>
                <input className="ainp" style={{ flex: 1, fontSize: 12 }} placeholder="Or paste image URL here" defaultValue={c.img || ''}
                  onKeyDown={e => { if (e.key === 'Enter') { setCats(prev => prev.map(x => x.id === c.id ? { ...x, img: e.target.value } : x)); setEditingCat(null); showToast('✅ Image URL saved!'); }}}
                />
                <button className="abtn" onClick={() => setEditingCat(null)}>✕</button>
              </div>
            )}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12, fontSize: 12, color: 'var(--mu)' }}>
        💡 Click the emoji/thumbnail to upload a photo, or click 📁 button. Images show on the category grid on the homepage and products page. Recommended: square images, min 400×400px.
      </div>
    </div>
  );
}

// ── APPEARANCE TAB ────────────────────────────────────────────────────────────
function AppearanceTab() {
  const { store, setStore, showToast, prods, cats, pages } = useApp();
  // suggestions for the Link boxes of the hero cards: your main pages, categories, products and blog posts
  const linkOptions = [...new Set([
    '/products', '/quote', '/contact', '/about', '/blog', '/faq',
    ...(cats || []).filter(c => !c.hidden).map(c => `/products/${c.id}`),
    ...(prods || []).filter(x => !x.disabled).map(x => `/products/${x.cat}/${x.id}`),
    ...(pages || []).filter(x => x.slug).map(x => `/blog/${x.slug}`),
  ])];
  const [s, setS] = useState({ ...store });
  const upd = k => v => setS(prev => ({ ...prev, [k]: v }));
  const updE = k => e => setS(prev => ({ ...prev, [k]: e.target.value }));
  function save() { setStore(s); showToast('✅ Appearance saved!'); }

  return (
    <div>
      <h2 style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 24, marginBottom: 20 }}>Appearance & Branding</h2>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }} className="ap-grid">

        {/* Logo & Favicon */}
        <div className="aform-section">
          <div className="aform-title">🎨 Logo & Favicon</div>
          <ImageUpload label="Store Logo" value={s.logo_img || ''} onChange={v => upd('logo_img')(v)} folder="branding" note="Square PNG recommended, min 200×200px. Displays in navbar and footer." />
          <div style={{ height: 1, background: 'var(--bd)', margin: '14px 0' }} />
          <ImageUpload label="Favicon (browser tab icon)" value={s.favicon_img || ''} onChange={v => upd('favicon_img')(v)} folder="branding" note="32×32 or 64×64 PNG. Shows in browser tab." />
          <div style={{ height: 1, background: 'var(--bd)', margin: '14px 0' }} />
          <div className="afg">
            <label className="aflbl">Logo Text (used if no logo image)</label>
            <input className="ainp" maxLength="2" value={s.logo_text || ''} onChange={updE('logo_text')} placeholder="N" />
          </div>
          {/* Live preview */}
          <div style={{ marginTop: 14, background: 'var(--s2)', border: '1px solid var(--bd)', borderRadius: 10, padding: '14px 16px' }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', marginBottom: 10 }}>Live Preview</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 42, height: 42, background: s.logo_img ? 'transparent' : 'var(--o)', clipPath: s.logo_img ? 'none' : 'polygon(50% 0%,100% 25%,100% 75%,50% 100%,0% 75%,0% 25%)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 17, color: '#000', borderRadius: s.logo_img ? 8 : 0, overflow: 'hidden', flexShrink: 0 }}>
                {s.logo_img ? <img src={s.logo_img} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} onError={e => e.target.style.display = 'none'} /> : (s.logo_text || 'N')}
              </div>
              <div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 17 }}>{s.name}</div>
                <div style={{ fontSize: 10, color: 'var(--mu)' }}>{s.tagline}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Store Info */}
        <div className="aform-section">
          <div className="aform-title">🏪 Store Info</div>
          <div className="afg"><label className="aflbl">Store Name</label><input className="ainp" value={s.name} onChange={updE('name')} /></div>
          <div className="afg"><label className="aflbl">Tagline</label><input className="ainp" value={s.tagline} onChange={updE('tagline')} /></div>
          <div className="afg"><label className="aflbl">Phone (display)</label><input className="ainp" placeholder="(437) 997-9921" value={s.phone} onChange={updE('phone')} /></div>
          <div className="afg"><label className="aflbl">Phone (digits only for tel: links)</label><input className="ainp" placeholder="14379979921" value={s.phone_raw} onChange={updE('phone_raw')} /></div>
          <div className="afg"><label className="aflbl">Email</label><input className="ainp" value={s.email} onChange={updE('email')} /></div>
          <div className="afg"><label className="aflbl">Address</label><input className="ainp" value={s.address} onChange={updE('address')} /></div>
          <div className="afg"><label className="aflbl">City / Province / Postal</label><input className="ainp" value={s.city} onChange={updE('city')} /></div>
          <div className="afg"><label className="aflbl">Business Hours</label><textarea className="ainp" rows="4" style={{ resize: 'vertical' }} value={s.hours} onChange={updE('hours')} /></div>
          <div className="afg"><label className="aflbl">Shipping Carrier Name</label><input className="ainp" placeholder="Canada Post" value={s.shipping_carrier || ''} onChange={updE('shipping_carrier')} /><div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 4 }}>Shown at checkout, in order summaries, and in confirmation emails — update this if you switch carriers.</div></div>
        </div>

        {/* Contact page wording */}
        <div className="aform-section">
          <div className="aform-title">📞 Contact Page</div>
          <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 10, lineHeight: 1.6 }}>Your phone, email, address and hours above also appear on the Contact page. These boxes change the wording around them. Leave a box empty to keep the standard text.</p>
          <div className="afg"><label className="aflbl">Page heading</label><input className="ainp" placeholder="Get In Touch" value={s.contact_title || ''} onChange={updE('contact_title')} /></div>
          <div className="afg"><label className="aflbl">Intro line under the heading</label><input className="ainp" placeholder="We are here to help with any print project, big or small." value={s.contact_intro || ''} onChange={updE('contact_intro')} /></div>
          <div className="afg"><label className="aflbl">“Call Us” small text</label><input className="ainp" placeholder="Mon–Fri 10AM–8PM · Sat By Appt" value={s.contact_call_sub || ''} onChange={updE('contact_call_sub')} /></div>
          <div className="afg"><label className="aflbl">“Email Us” small text</label><input className="ainp" placeholder="Response within 1 business day" value={s.contact_email_sub || ''} onChange={updE('contact_email_sub')} /></div>
          <div className="afg"><label className="aflbl">“Visit Us” small text (optional)</label><input className="ainp" placeholder="Pickup by appointment on Saturdays" value={s.contact_visit_sub || ''} onChange={updE('contact_visit_sub')} /></div>
          <div className="afg"><label className="aflbl">“WhatsApp” small text</label><input className="ainp" placeholder="Send photos of your project" value={s.contact_wa_sub || ''} onChange={updE('contact_wa_sub')} /></div>
          <div className="afg"><label className="aflbl">Message form heading</label><input className="ainp" placeholder="Send Us a Message" value={s.contact_form_title || ''} onChange={updE('contact_form_title')} /></div>
        </div>

        {/* Hero */}
        <div className="aform-section">
          <div className="aform-title">🦸 Hero Section</div>
          <div className="afg"><label className="aflbl">Line 1</label><input className="ainp" value={s.hero1} onChange={updE('hero1')} /></div>
          <div className="afg"><label className="aflbl">Accent Line (orange colour)</label><input className="ainp" value={s.hero_accent} onChange={updE('hero_accent')} /></div>
          <div className="afg"><label className="aflbl">Line 2</label><input className="ainp" value={s.hero2} onChange={updE('hero2')} /></div>
          <div className="afg"><label className="aflbl">Sub-headline</label><textarea className="ainp" rows="2" style={{ resize: 'vertical' }} value={s.hero_sub} onChange={updE('hero_sub')} /></div>
          <div className="afg"><label className="aflbl">Badge Text <span style={{fontWeight:400,color:'var(--mu)',textTransform:'none'}}>(orange pill above headline)</span></label><input className="ainp" placeholder="Mississauga's Print Experts" value={s.hero_badge||''} onChange={updE('hero_badge')} /></div>
          <ImageUpload label="Hero Background Image (optional)" value={s.hero_bg || ''} onChange={v => upd('hero_bg')(v)} folder="branding" note="Wide banner, min 1400px wide. Used as a subtle background behind the hero text." />

          {/* Hero Slideshow Manager */}
          <div className="afg">
            <label className="aflbl">Hero Slideshow Slides</label>
            <p style={{ fontSize:11, color:'var(--mu)', marginBottom:12, lineHeight:1.65 }}>
              Upload images or use emoji + text for each slide in the right-side hero panel. Leave image blank to use emoji/text mode.
            </p>
            {(s.hero_slides || [
              { ico:'🪪', title:'Premium Business Cards', sub:'From $24.32 · Same-week turnaround · Free design proof', img:'' },
              { ico:'🪧', title:'Vinyl Banners & Signs', sub:'Custom sizes · Full colour · Indoor & outdoor · Rush available', img:'' },
              { ico:'🚗', title:'Vehicle Wraps', sub:'Full & partial wraps · Cast vinyl · 5–7 year life · Professional install', img:'' },
              { ico:'📄', title:'Flyers & Postcards', sub:'1,000 flyers from $99 · Canada-wide shipping · 100lb gloss or matte', img:'' },
            ]).map((sl, si) => {
              const slides = s.hero_slides || [];
              const updSlide = (field, val) => {
                const updated = [...(s.hero_slides || [
                  { ico:'🪪', title:'Premium Business Cards', sub:'From $24.32 · Same-week turnaround · Free design proof', img:'' },
                  { ico:'🪧', title:'Vinyl Banners & Signs', sub:'Custom sizes · Full colour · Indoor & outdoor · Rush available', img:'' },
                  { ico:'🚗', title:'Vehicle Wraps', sub:'Full & partial wraps · Cast vinyl · 5–7 year life · Professional install', img:'' },
                  { ico:'📄', title:'Flyers & Postcards', sub:'1,000 flyers from $99 · Canada-wide shipping · 100lb gloss or matte', img:'' },
                ])];
                updated[si] = { ...updated[si], [field]: val };
                upd('hero_slides')(updated);
              };
              return (
                <div key={si} style={{ border:'1px solid var(--bd)', borderRadius:10, padding:14, marginBottom:10, background:'var(--s2)' }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10 }}>
                    <div style={{ fontWeight:700, fontSize:12 }}>Slide {si + 1}</div>
                    <button onClick={() => {
                      const updated = [...(s.hero_slides || [])];
                      updated.splice(si, 1);
                      upd('hero_slides')(updated);
                    }} style={{ fontSize:11, color:'#f87171', background:'rgba(239,68,68,.1)', border:'1px solid rgba(239,68,68,.3)', borderRadius:6, padding:'3px 8px', cursor:'pointer' }}>✕ Remove</button>
                  </div>
                  <ImageUpload label="Slide Image (optional)" value={sl.img || ''} onChange={v => updSlide('img', v)} folder="branding" note="If set, fills the slide panel. Leave blank to use the icon + text below." />
                  <div style={{ marginTop:8 }}><label className="aflbl" style={{fontSize:10}}>Link URL (optional) <span style={{color:'var(--mu)'}}>— where to go when clicked</span></label>
                    <input className="ainp" value={sl.link||''} onChange={e => updSlide('link', e.target.value)} placeholder="/products/business-cards or /products/signs-banners" />
                    <div style={{fontSize:10,color:'var(--mu)',marginTop:3}}>Use internal paths like /products/vehicle-graphics or /quote</div>
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'60px 1fr', gap:8, marginTop:8 }}>
                    <div><label className="aflbl" style={{fontSize:10}}>Icon (fallback)</label>
                      <select className="ainp" value={sl.ico||'printer'} onChange={e => updSlide('ico', e.target.value)} style={{fontSize:12}}>
                        <option value="printer">🖨 Printer</option>
                        <option value="bolt">⚡ Lightning</option>
                        <option value="shield">🛡 Shield</option>
                        <option value="palette">🎨 Palette</option>
                        <option value="truck">🚚 Truck</option>
                        <option value="star">⭐ Star</option>
                        <option value="idcard">🪪 ID Card</option>
                        <option value="signpost">🪧 Sign</option>
                        <option value="car">🚗 Car</option>
                        <option value="doc">📄 Document</option>
                      </select>
                    </div>
                    <div><label className="aflbl" style={{fontSize:10}}>Title</label><input className="ainp" value={sl.title||''} onChange={e => updSlide('title', e.target.value)} placeholder="Premium Business Cards" /></div>
                  </div>
                  <div style={{marginTop:6}}><label className="aflbl" style={{fontSize:10}}>Subtitle</label><input className="ainp" value={sl.sub||''} onChange={e => updSlide('sub', e.target.value)} placeholder="From $24.32 · Same-week turnaround" /></div>
                </div>
              );
            })}
            <button onClick={() => upd('hero_slides')([...(s.hero_slides||[
              { ico:'🪪', title:'Premium Business Cards', sub:'From $24.32 · Same-week turnaround · Free design proof', img:'' },
              { ico:'🪧', title:'Vinyl Banners & Signs', sub:'Custom sizes · Full colour · Indoor & outdoor · Rush available', img:'' },
              { ico:'🚗', title:'Vehicle Wraps', sub:'Full & partial wraps · Cast vinyl · 5–7 year life · Professional install', img:'' },
              { ico:'📄', title:'Flyers & Postcards', sub:'1,000 flyers from $99 · Canada-wide shipping · 100lb gloss or matte', img:'' },
            ]), { ico:'🖨️', title:'New Slide', sub:'Subtitle here', img:'' }])}
              style={{ padding:'8px 14px', borderRadius:8, border:'1px solid var(--o)', background:'rgba(249,115,22,.1)', color:'var(--o)', fontSize:12, fontWeight:600, cursor:'pointer' }}>
              + Add Slide
            </button>
          </div>

          {/* Hero cards — the three picture cards on the right of the home page (computers only) */}
          <div className="afg" style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--bd)' }}>
            <label className="aflbl">Hero Cards — right side of the home page (computers only)</label>
            <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 12, lineHeight: 1.65 }}>
              The picture cards beside the headline. They do not show on phones. Fill in <strong>at least 2 cards with a photo</strong> to use your own; leave them empty and the site shows your popular products automatically.
              Each card can open any page: type an address such as <code>/products/vinyl-banners</code> or pick one from the list that appears, or paste a full web address.
            </p>
            {[0, 1, 2].map(i => {
              const c = (s.hero_cards || [])[i] || {};
              const setCard = (f, v) => {
                const arr = [0, 1, 2].map(k => ({ ...((s.hero_cards || [])[k] || {}) }));
                arr[i] = { ...arr[i], [f]: v };
                upd('hero_cards')(arr);
              };
              return (
                <div key={i} style={{ border: '1px solid var(--bd)', borderRadius: 10, padding: 14, marginBottom: 10, background: 'var(--s2)' }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8 }}>Card {i + 1}{c.img ? '' : ' — no photo yet'}</div>
                  <ImageUpload label="Photo" value={c.img || ''} onChange={v => setCard('img', v)} folder="branding" note="Landscape photo (4:3) at least 800 px wide looks best." />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                    <div><label className="aflbl" style={{ fontSize: 10 }}>Title</label>
                      <input className="ainp" value={c.title || ''} onChange={e => setCard('title', e.target.value)} placeholder="Vinyl Banners" /></div>
                    <div><label className="aflbl" style={{ fontSize: 10 }}>Small text on the right <span style={{ color: 'var(--mu)' }}>(optional)</span></label>
                      <input className="ainp" value={c.sub || ''} onChange={e => setCard('sub', e.target.value)} placeholder="from $32.00" /></div>
                  </div>
                  <div style={{ marginTop: 8 }}><label className="aflbl" style={{ fontSize: 10 }}>Link — where the card goes when clicked</label>
                    <input className="ainp" list="hero-link-options" value={c.link || ''} onChange={e => setCard('link', e.target.value)} placeholder="/products/signs-banners" /></div>
                </div>
              );
            })}
            <datalist id="hero-link-options">{linkOptions.map(o => <option key={o} value={o} />)}</datalist>
            <button type="button" onClick={() => { upd('hero_cards')([]); showToast('Hero cards cleared — press Save All Appearance'); }}
              style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid var(--bd)', background: 'transparent', color: 'var(--mu)', fontSize: 12, cursor: 'pointer' }}>
              Use automatic cards instead
            </button>
          </div>
        </div>

        {/* Google Reviews */}
        <div className="aform-section">
          <div className="aform-title">⭐ Google Reviews</div>
          <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 12, lineHeight: 1.6 }}>Add your Google Business Profile review link to show a "★ 4.9 on Google" badge above your testimonials. Leave blank to hide it.</p>
          <div className="afg"><label className="aflbl">Google Review Link</label><input className="ainp" placeholder="https://g.page/r/.../review" value={s.google_review_url || ''} onChange={updE('google_review_url')} /></div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
            <div className="afg"><label className="aflbl">Rating (e.g. 4.9)</label><input className="ainp" value={s.google_rating || ''} onChange={updE('google_rating')} /></div>
            <div className="afg"><label className="aflbl">Review Count (optional)</label><input className="ainp" placeholder="e.g. 87" value={s.google_review_count || ''} onChange={updE('google_review_count')} /></div>
          </div>
        </div>

        {/* Testimonials */}
        <div className="aform-section">
          <div className="aform-title">💬 Testimonials</div>
          <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 12, lineHeight: 1.6 }}>Shown in the rotating quote section on your homepage.</p>
          {(s.testimonials || []).map((t, ti) => (
            <div key={ti} style={{ border: '1px solid var(--bd)', borderRadius: 10, padding: 12, marginBottom: 10, background: 'var(--s2)' }}>
              <textarea className="ainp" rows="2" style={{ resize: 'vertical', marginBottom: 8 }} placeholder="Quote text" value={t.t} onChange={e => { const nx = [...s.testimonials]; nx[ti] = { ...nx[ti], t: e.target.value }; upd('testimonials')(nx); }} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
                <input className="ainp" placeholder="Customer name (e.g. Sarah M.)" value={t.a} onChange={e => { const nx = [...s.testimonials]; nx[ti] = { ...nx[ti], a: e.target.value, i: e.target.value.charAt(0).toUpperCase() }; upd('testimonials')(nx); }} />
                <input className="ainp" placeholder="Business (e.g. Bloom Real Estate)" value={t.co} onChange={e => { const nx = [...s.testimonials]; nx[ti] = { ...nx[ti], co: e.target.value }; upd('testimonials')(nx); }} />
                <button onClick={() => upd('testimonials')((s.testimonials || []).filter((_, i) => i !== ti))} style={{ padding: '7px 12px', borderRadius: 6, border: '1px solid rgba(239,68,68,.3)', background: 'rgba(239,68,68,.08)', color: '#f87171', cursor: 'pointer', fontSize: 12 }}>✕</button>
              </div>
            </div>
          ))}
          <button className="abtn abtn-add" style={{ fontSize: 12, padding: '6px 12px' }} onClick={() => upd('testimonials')([...(s.testimonials || []), { t: '', a: '', co: '', i: '?' }])}>+ Add Testimonial</button>
        </div>

        {/* Social */}
        <div className="aform-section">
          <div className="aform-title">📱 Social & Footer</div>
          <div className="afg"><label className="aflbl">Instagram URL</label><input className="ainp" placeholder="https://instagram.com/nexacustoms" value={s.social_ig} onChange={updE('social_ig')} /></div>
          <div className="afg"><label className="aflbl">Facebook URL</label><input className="ainp" placeholder="https://facebook.com/nexacustoms" value={s.social_fb} onChange={updE('social_fb')} /></div>
          <div className="afg"><label className="aflbl">WhatsApp (digits only)</label><input className="ainp" placeholder="14379979921" value={s.social_wa} onChange={updE('social_wa')} /></div>
          <div className="afg"><label className="aflbl">Footer Copyright Text</label><input className="ainp" value={s.footer_copy} onChange={updE('footer_copy')} /></div>
        </div>
      </div>
      <button className="abtn abtn-add" style={{ marginTop: 20 }} onClick={save}>💾 Save All Appearance</button>
      <style>{`.ap-grid{@media(max-width:640px){grid-template-columns:1fr !important}}`}</style>
    </div>
  );
}

// ── SETTINGS TAB ──────────────────────────────────────────────────────────────
function SettingsTab() {
  const { showToast, ls } = useApp();
  const [v, setV] = useState({
    supaUrl: ls.raw('nxt_supa_url',''),
    supaKey: ls.raw('nxt_supa_key',''),
    stripePk: ls.raw('nxt_stripe_pk','')
  });
  const envSupaUrl = import.meta.env.VITE_SUPA_URL;
  const envSupaKey = import.meta.env.VITE_SUPA_KEY;
  const envStripePk = import.meta.env.VITE_STRIPE_PK;
  const upd = k => e => setV(prev => ({ ...prev, [k]: e.target.value }));

  function save() {
    if (v.supaUrl) ls.setRaw('nxt_supa_url', v.supaUrl);
    if (v.supaKey) ls.setRaw('nxt_supa_key', v.supaKey);
    if (v.stripePk) ls.setRaw('nxt_stripe_pk', v.stripePk);
    showToast('✅ Settings saved!');
  }

  async function testSupabase() {
    const url = import.meta.env.VITE_SUPA_URL || ls.raw('nxt_supa_url','');
    const key = import.meta.env.VITE_SUPA_KEY || ls.raw('nxt_supa_key','');
    if (!url || !key) { showToast('Enter URL and key first, then Save'); return; }
    const res = await fetch(`${url}/rest/v1/orders?limit=1`, { headers: await authHeaders(url, key) });
    if (res.ok) showToast('✅ Supabase connected! orders table found.');
    else if (res.status === 404) showToast('⚠️ Connected but orders table missing — run the SQL setup');
    else showToast('❌ Error ' + res.status + ' — check URL and key');
  }

  async function testStorage() {
    const url = import.meta.env.VITE_SUPA_URL || ls.raw('nxt_supa_url','');
    const key = import.meta.env.VITE_SUPA_KEY || ls.raw('nxt_supa_key','');
    if (!url || !key) { showToast('Enter URL and key first, then Save'); return; }
    // Test by listing objects in bucket (correct endpoint)
    const res = await fetch(`${url}/storage/v1/object/list/nexa-media`, {
      method: 'POST',
      headers: await authHeaders(url, key, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ limit: 1, offset: 0 }),
    });
    if (res.ok) showToast('✅ Storage bucket "nexa-media" is working! Image upload ready.');
    else if (res.status === 404) showToast('❌ Bucket "nexa-media" not found — go to Supabase → Storage → create it (public)');
    else if (res.status === 400) showToast('⚠️ Bucket exists but needs policy fix — run the SQL in Supabase SQL Editor');
    else showToast('❌ Storage error ' + res.status + ' — check your Supabase URL and key');
  }

  return (
    <div>
      <h2 style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 24, marginBottom: 20 }}>Integrations & Settings</h2>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }} className="st-grid">
        <div className="aform-section">
          <div className="aform-title">🗄️ Supabase</div>
          {envSupaUrl ? (
            <div style={{ background: 'rgba(34,197,94,.08)', border: '1px solid rgba(34,197,94,.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12 }}>
              <div style={{ color: 'var(--gr)', fontWeight: 700, marginBottom: 4 }}>✅ Connected via Vercel Environment Variable</div>
              <div style={{ color: 'var(--mu)', fontSize: 11 }}>URL: {envSupaUrl.replace('https://','').slice(0,20)}…</div>
            </div>
          ) : (
            <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: '#f87171' }}>
              ⚠️ Not connected via env vars — add VITE_SUPA_URL and VITE_SUPA_KEY in Vercel dashboard
            </div>
          )}
          <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 14, lineHeight: 1.65 }}>If not using Vercel env vars, enter keys manually below:</p>
          <div className="afg"><label className="aflbl">Project URL (manual fallback)</label><input className="ainp" placeholder="https://xxxx.supabase.co" value={v.supaUrl} onChange={upd('supaUrl')} /></div>
          <div className="afg"><label className="aflbl">Anon / Public Key (manual fallback)</label><input className="ainp" placeholder="eyJhbGci…" value={v.supaKey} onChange={upd('supaKey')} /></div>
          <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
            <button className="abtn abtn-add" onClick={save}>💾 Save Manual Keys</button>
            <button className="abtn" onClick={testSupabase} style={{ color: 'var(--gr)', borderColor: 'rgba(34,197,94,.3)' }}>🔌 Test Orders DB</button>
            <button className="abtn" onClick={testStorage} style={{ color: '#60a5fa', borderColor: 'rgba(96,165,250,.3)' }}>🗂️ Test Storage</button>
          </div>
        </div>
        <div className="aform-section">
          <div className="aform-title">💳 Stripe</div>
          {envStripePk ? (
            <div style={{ background: 'rgba(34,197,94,.08)', border: '1px solid rgba(34,197,94,.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12 }}>
              <div style={{ color: 'var(--gr)', fontWeight: 700 }}>✅ Connected via Vercel Environment Variable</div>
            </div>
          ) : (
            <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 8, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: '#f87171' }}>
              ⚠️ Not connected — add VITE_STRIPE_PK in Vercel dashboard
            </div>
          )}
          <div className="afg"><label className="aflbl">Publishable Key (manual fallback)</label><input className="ainp" placeholder="pk_live_… or pk_test_…" value={v.stripePk} onChange={upd('stripePk')} /></div>
          <div style={{ fontSize: 11, color: '#f87171', marginBottom: 10 }}>⚠️ Only use the publishable key, never the secret key.</div>
          <button className="abtn abtn-add" onClick={save}>💾 Save</button>
        </div>
        <div className="aform-section">
          <div className="aform-title">🔐 Admin Sign-In</div>
          <div style={{ fontSize: 12, color: 'var(--mu)', lineHeight: 1.7, marginBottom: 10 }}>Signed in as <strong style={{ color: 'var(--tx)' }}>{sessionEmail() || 'admin'}</strong>. Your admin password is managed in Supabase (Authentication → Users), not on this page. To change it, use <em>Send password recovery</em> there.</div>
        </div>
        <div className="aform-section">
          <div className="aform-title">🗃️ Data Reset</div>
          <p style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 14, lineHeight: 1.65 }}>Resets products, categories, and store settings to defaults. Does NOT delete orders in Supabase or uploaded images.</p>
          <button onClick={() => { if (!window.confirm('Reset all data to defaults?')) return; ['nxt_prods','nxt_cats','nxt_store','nxt_pricing_cfg','nxt_pricing','nxt_custom_pages'].forEach(k => localStorage.removeItem(k)); showToast('✅ Reset done — reloading…'); setTimeout(() => window.location.reload(), 1200); }} style={{ padding: '9px 16px', borderRadius: 8, border: '1px solid rgba(239,68,68,.3)', background: 'rgba(239,68,68,.08)', color: '#f87171', cursor: 'pointer', fontSize: 12, fontWeight: 600, fontFamily: "'DM Sans',sans-serif" }}>⚠️ Reset All Data to Defaults</button>
        </div>
      </div>
      <style>{`.st-grid{@media(max-width:640px){grid-template-columns:1fr !important}}`}</style>
    </div>
  );
}

// ── PAGES TAB ─────────────────────────────────────────────────────────────────
function PagesTab() {
  const { pages, setPages, builtinPages, setBuiltinPages, cats, showToast } = useApp();
  const [editing, setEditing] = useState(null);
  const [editingBuiltin, setEditingBuiltin] = useState(null);
  const [form, setForm] = useState({ title:'', slug:'', nav:false, content:'', body:'', faqs:[], relatedCat:'' });
  const upd = k => e => setForm(f => ({ ...f, [k]: e.target.type==='checkbox' ? e.target.checked : e.target.value }));

  const SYSTEM = ['home','products','cart','checkout','success','quote','contact','admin'];
  const builtinList = Object.values(builtinPages || {});

  function startEditBuiltin(slug) {
    const p = builtinPages[slug];
    setForm({ title: p.title, slug: p.slug, nav: p.nav ?? true, body: p.body || '', faqs: p.faqs || [], content: '', relatedCat: '' });
    setEditingBuiltin(slug);
    setEditing(null);
  }

  function saveBuiltin() {
    if (!form.title.trim()) { showToast('Title required'); return; }
    setBuiltinPages(prev => ({ ...prev, [editingBuiltin]: { ...prev[editingBuiltin], title: form.title, nav: form.nav, body: form.body, faqs: form.faqs } }));
    showToast('✅ Page saved!'); setEditingBuiltin(null);
  }

  function startEditCustom(pg, idx) { setForm({ title:pg.title, slug:pg.slug, nav:pg.nav||false, content:pg.content||'', body:'', faqs:[], relatedCat: pg.relatedCat || '', metaDesc: pg.metaDesc || '' }); setEditing(idx); setEditingBuiltin(null); }

  function saveCustom() {
    if (!form.title.trim() || !form.slug.trim()) { showToast('Title and slug required'); return; }
    const slug = form.slug.toLowerCase().replace(/[^a-z0-9-]/g,'-');
    if (editing === 'new') setPages(prev => [...prev, { id:'cp-'+Date.now(), title:form.title, slug, nav:form.nav, content:form.content, relatedCat:form.relatedCat || null, metaDesc: form.metaDesc || '' }]);
    else setPages(prev => prev.map((p,i) => i===editing ? {...p, title:form.title, slug, nav:form.nav, content:form.content, relatedCat:form.relatedCat || null, metaDesc: form.metaDesc || ''} : p));
    showToast('✅ Page saved!'); setEditing(null);
  }

  // Editing builtin page
  if (editingBuiltin) {
    const isFaq = editingBuiltin === 'faq';
    return (
      <div>
        <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:22 }}>
          <button className="abtn" onClick={() => setEditingBuiltin(null)}>← Back</button>
          <h2 style={{ fontFamily:"'Barlow Condensed',sans-serif", fontWeight:800, fontSize:22 }}>Edit: {form.title}</h2>
          <span style={{ fontSize:10, padding:'2px 8px', borderRadius:10, background:'rgba(249,115,22,.1)', color:'var(--o)', border:'1px solid rgba(249,115,22,.2)', fontWeight:700 }}>Built-in Page</span>
        </div>
        <div className="aform-section" style={{ maxWidth:760 }}>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 200px', gap:12, marginBottom:12 }}>
            <div className="afg"><label className="aflbl">Page Title</label><input className="ainp" value={form.title} onChange={upd('title')} /></div>
            <div className="afg"><label className="aflbl">URL</label><div style={{ fontFamily:"'DM Mono',monospace", fontSize:12, color:'var(--mu)', padding:'10px 0' }}>/{editingBuiltin}</div></div>
          </div>
          <div className="afg" style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14 }}>
            <input type="checkbox" id="pg-nav" style={{ width:16,height:16 }} checked={form.nav} onChange={upd('nav')} />
            <label htmlFor="pg-nav" style={{ fontSize:13 }}>Show in footer navigation</label>
          </div>
          {isFaq ? (
            <div className="afg">
              <label className="aflbl">FAQ Items</label>
              {form.faqs.map((faq, i) => (
                <div key={i} style={{ background:'var(--s2)', border:'1px solid var(--bd)', borderRadius:8, padding:12, marginBottom:8 }}>
                  <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 }}>
                    <div style={{ fontSize:11, fontWeight:700, color:'var(--mu)' }}>Q&A #{i+1}</div>
                    <button className="abtn" onClick={() => setForm(f => ({ ...f, faqs: f.faqs.filter((_,fi) => fi !== i) }))} style={{ color:'#f87171', borderColor:'rgba(239,68,68,.3)', fontSize:11, padding:'3px 8px' }}>✕ Remove</button>
                  </div>
                  <div className="afg" style={{ marginBottom:8 }}>
                    <label className="aflbl" style={{ fontSize:10 }}>Question</label>
                    <input className="ainp" value={faq.q} onChange={e => setForm(f => { const faqs=[...f.faqs]; faqs[i]={...faqs[i],q:e.target.value}; return {...f,faqs}; })} />
                  </div>
                  <div className="afg">
                    <label className="aflbl" style={{ fontSize:10 }}>Answer</label>
                    <textarea className="ainp" rows="2" style={{ resize:'vertical' }} value={faq.a} onChange={e => setForm(f => { const faqs=[...f.faqs]; faqs[i]={...faqs[i],a:e.target.value}; return {...f,faqs}; })} />
                  </div>
                </div>
              ))}
              <button className="abtn abtn-add" style={{ marginTop:4 }} onClick={() => setForm(f => ({ ...f, faqs:[...f.faqs, {q:'',a:''}] }))}>+ Add FAQ Item</button>
            </div>
          ) : (
            <div className="afg">
              <label className="aflbl">Page Content</label>
              <p style={{ fontSize:11, color:'var(--mu)', marginBottom:8 }}>Use the toolbar for bold, headings, lists and links. Leave a blank line between paragraphs.</p>
              <RichTextEditor value={form.body} onChange={v => setForm(f => ({ ...f, body: v }))} rows={16}
                extra={<InsertImageButton onInsert={snippet => setForm(f => ({ ...f, body: f.body + snippet }))} />} />
            </div>
          )}
          <div style={{ display:'flex', gap:10, marginTop:14 }}>
            <button className="abtn abtn-add" onClick={saveBuiltin}>💾 Save Page</button>
            <button className="abtn" onClick={() => setEditingBuiltin(null)}>Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  // Editing custom page
  if (editing !== null) return (
    <div>
      <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:22 }}>
        <button className="abtn" onClick={() => setEditing(null)}>← Back</button>
        <h2 style={{ fontFamily:"'Barlow Condensed',sans-serif", fontWeight:800, fontSize:22 }}>{editing==='new' ? 'New Page' : `Edit: ${form.title}`}</h2>
      </div>
      <div className="aform-section" style={{ maxWidth:720 }}>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:12 }}>
          <div className="afg"><label className="aflbl">Page Title *</label><input className="ainp" placeholder="About Us" value={form.title} onChange={upd('title')} /></div>
          <div className="afg"><label className="aflbl">URL Slug * <span style={{color:'var(--mu)',fontSize:10}}>(e.g. about → /p/about)</span></label><input className="ainp" placeholder="about" value={form.slug} onChange={upd('slug')} /></div>
        </div>
        <div className="afg" style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12 }}>
          <input type="checkbox" id="pg-nav2" style={{ width:16,height:16 }} checked={form.nav} onChange={upd('nav')} />
          <label htmlFor="pg-nav2" style={{ fontSize:13 }}>Show in footer navigation</label>
        </div>
        <div className="afg" style={{ marginBottom:12 }}>
          <label className="aflbl">Related Product Category <span style={{color:'var(--mu)',fontSize:10}}>(shows a "Shop Now" box at the bottom of the post — optional)</span></label>
          <select className="ainp" value={form.relatedCat} onChange={upd('relatedCat')}>
            <option value="">None</option>
            {(cats || []).map(c => <option key={c.id} value={c.id}>{c.l}</option>)}
          </select>
        </div>
        <div className="afg"><label className="aflbl">Meta Description (SEO — 120–158 chars ideal, blank = auto-generated from content)</label>
          <input className="ainp" maxLength={200} value={form.metaDesc || ''} onChange={upd('metaDesc')} placeholder="e.g. Real estate sign rules in Mississauga & the GTA — sizes, placement, and when signs must come down." />
          <div style={{ fontSize:11, color: (form.metaDesc||'').length > 158 ? '#ef4444' : 'var(--mu)', marginTop:4 }}>{(form.metaDesc||'').length} / 158 chars</div>
        </div>
        <div className="afg"><label className="aflbl">Content (use the toolbar; blank line = new paragraph)</label>
          <RichTextEditor value={form.content} onChange={v => setForm(f => ({ ...f, content: v }))} rows={14}
            extra={<InsertImageButton onInsert={snippet => setForm(f => ({ ...f, content: f.content + snippet }))} />} />
        </div>
        <div style={{ display:'flex', gap:10, marginTop:14 }}>
          <button className="abtn abtn-add" onClick={saveCustom}>💾 Save Page</button>
          <button className="abtn" onClick={() => setEditing(null)}>Cancel</button>
        </div>
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
        <h2 style={{ fontFamily:"'Barlow Condensed',sans-serif", fontWeight:800, fontSize:24 }}>Pages</h2>
        <button className="abtn abtn-add" onClick={() => { setForm({title:'',slug:'',nav:false,content:'',body:'',faqs:[],relatedCat:'',metaDesc:''}); setEditing('new'); }}>+ New Page</button>
      </div>

      {/* Builtin pages — fully editable */}
      <div style={{ background:'var(--sf)', border:'1px solid var(--bd)', borderRadius:'var(--rl)', overflow:'hidden', marginBottom:16 }}>
        <div style={{ padding:'10px 16px', borderBottom:'1px solid var(--bd)', fontSize:10, fontWeight:700, letterSpacing:'.08em', textTransform:'uppercase', color:'var(--mu)', display:'flex', justifyContent:'space-between' }}>
          <span>Built-in Pages (Editable)</span>
        </div>
        <table className="atable"><thead><tr><th>Page</th><th>URL</th><th>In Nav</th><th>Actions</th></tr></thead>
          <tbody>
            {builtinList.map(pg => (
              <tr key={pg.slug}>
                <td style={{ fontWeight:600 }}>{pg.title}</td>
                <td style={{ fontFamily:"'DM Mono',monospace", fontSize:11, color:'var(--mu)' }}>/{pg.slug}</td>
                <td>{pg.nav !== false ? <span style={{ fontSize:10, padding:'2px 7px', borderRadius:10, background:'rgba(34,197,94,.1)', color:'#22c55e', border:'1px solid rgba(34,197,94,.2)', fontWeight:700 }}>Yes</span> : <span style={{ color:'var(--mu)',fontSize:12 }}>No</span>}</td>
                <td><button className="abtn" onClick={() => startEditBuiltin(pg.slug)}>✏️ Edit</button></td>
              </tr>
            ))}
            {SYSTEM.map(slug => (
              <tr key={slug}>
                <td style={{ fontWeight:600, textTransform:'capitalize', color:'var(--mu)' }}>{slug.replace(/-/g,' ')}</td>
                <td style={{ fontFamily:"'DM Mono',monospace", fontSize:11, color:'var(--mu)' }}>/{slug}</td>
                <td>—</td>
                <td><span style={{ fontSize:10, padding:'2px 8px', borderRadius:10, background:'var(--s2)', color:'var(--mu)', fontWeight:700 }}>System</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Custom pages */}
      <div style={{ background:'var(--sf)', border:'1px solid var(--bd)', borderRadius:'var(--rl)', overflow:'hidden' }}>
        <div style={{ padding:'10px 16px', borderBottom:'1px solid var(--bd)', fontSize:10, fontWeight:700, letterSpacing:'.08em', textTransform:'uppercase', color:'var(--mu)' }}>Custom Pages ({pages.length})</div>
        {pages.length === 0 ? (
          <div style={{ padding:'24px 16px', fontSize:13, color:'var(--mu)', textAlign:'center' }}>No custom pages yet. Click + New Page to create one.</div>
        ) : (
          <table className="atable"><thead><tr><th>Title</th><th>URL</th><th>In Nav</th><th>Actions</th></tr></thead>
            <tbody>{pages.map((pg,i) => (
              <tr key={pg.id}>
                <td style={{ fontWeight:600 }}>{pg.title}</td>
                <td style={{ fontFamily:"'DM Mono',monospace", fontSize:11, color:'var(--mu)' }}>/p/{pg.slug}</td>
                <td>{pg.nav ? <span style={{ fontSize:10, padding:'2px 7px', borderRadius:10, background:'rgba(34,197,94,.1)', color:'#22c55e', fontWeight:700 }}>Yes</span> : <span style={{ color:'var(--mu)',fontSize:12 }}>No</span>}</td>
                <td style={{ display:'flex', gap:6 }}>
                  <button className="abtn" onClick={() => startEditCustom(pg,i)}>✏️ Edit</button>
                  <button className="abtn" onClick={() => { if(window.confirm('Delete this page?')) { setPages(prev=>prev.filter((_,pi)=>pi!==i)); showToast('Deleted.'); }}} style={{ color:'#f87171', borderColor:'rgba(239,68,68,.3)' }}>✕ Delete</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── EMAILS TAB ────────────────────────────────────────────────────────────────
function EmailsTab() {
  const { showToast, ls } = useApp();
  const [v, setV] = useState({ tgToken:ls.raw('nxt_tg_token',''), tgChat:ls.raw('nxt_tg_chatid',''), ejsSvc:ls.raw('nxt_ejs_svc',''), ejsTpl:ls.raw('nxt_ejs_tpl',''), ejsCtTpl:ls.raw('nxt_ejs_ct_tpl',''), ejsKey:ls.raw('nxt_ejs_key',''), ejsTo:ls.raw('nxt_ejs_to',''), sendCust:ls.raw('nxt_send_cust','')==='1' });
  const upd = k => e => setV(prev => ({ ...prev, [k]: e.target.type==='checkbox' ? e.target.checked : e.target.value }));

  function save() {
    ls.setRaw('nxt_tg_token',v.tgToken); ls.setRaw('nxt_tg_chatid',v.tgChat);
    ls.setRaw('nxt_ejs_svc',v.ejsSvc); ls.setRaw('nxt_ejs_tpl',v.ejsTpl);
    ls.setRaw('nxt_ejs_ct_tpl',v.ejsCtTpl);
    ls.setRaw('nxt_ejs_key',v.ejsKey); ls.setRaw('nxt_ejs_to',v.ejsTo);
    ls.setRaw('nxt_send_cust',v.sendCust?'1':'0');
    showToast('✅ Email settings saved!');
  }

  function testTelegram() {
    if (!v.tgToken||!v.tgChat) { showToast('Enter Bot Token and Chat ID first'); return; }
    const ids = v.tgChat.split(',').map(s => s.trim()).filter(Boolean);
    Promise.all(ids.map(id =>
      fetch(`https://api.telegram.org/bot${v.tgToken}/sendMessage?chat_id=${id}&text=${encodeURIComponent('✅ Test from Nexa Customs! Notifications working.')}`)
        .then(r => r.json()).then(d => ({ id, ok: d.ok, err: d.description }))
        .catch(() => ({ id, ok: false, err: 'Network error' }))
    )).then(results => {
      const failed = results.filter(r => !r.ok);
      if (failed.length === 0) showToast(`✅ Test sent to all ${results.length} number(s)!`);
      else showToast(`❌ Failed for ${failed.map(f => f.id).join(', ')} — check those chat ID(s)`);
    });
  }

  async function testEmail() {
    if (!v.ejsSvc||!v.ejsTpl||!v.ejsKey||!v.ejsTo) { showToast('Fill in Service ID, Template ID, Public Key and To Email first'); return; }
    const params = {
      to_email: v.ejsTo, from_name: 'Nexa Customs Test', reply_to: v.ejsTo,
      order_number: 'TEST-001', order_id: 'TEST-001',
      customer_name: 'Test Customer', customer_email: v.ejsTo,
      customer_phone: '(437) 997-9921', company: 'Test Co',
      order_items: '100x Business Cards', total: '$38.05',
      delivery: 'pickup', turnaround: 'standard', payment_method: 'stripe',
      notes: 'This is a test email from Nexa Customs admin panel.',
      subject: 'Test Email from Nexa Customs', message: 'This is a test email from Nexa Customs admin panel.',
      from_email: v.ejsTo, phone: '(437) 997-9921',
    };
    try {
      const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service_id: v.ejsSvc, template_id: v.ejsTpl, user_id: v.ejsKey, template_params: params }),
      });
      if (res.ok) showToast('✅ Test email sent! Check your inbox.');
      else { const t = await res.text(); showToast('❌ EmailJS error: ' + t); }
    } catch (e) { showToast('❌ Network error: ' + e.message); }
  }

  return (
    <div>
      <h2 style={{ fontFamily:"'Barlow Condensed',sans-serif", fontWeight:800, fontSize:24, marginBottom:8 }}>Order Notifications & Email</h2>
      <p style={{ fontSize:13, color:'var(--mu)', marginBottom:24 }}>Set up Telegram for instant phone alerts on every new order. Optional EmailJS for confirmation emails.</p>
      <div className="acard">
        <div className="acard-head"><span style={{ background:'rgba(0,136,204,.15)', color:'#0af', padding:'3px 10px', borderRadius:6, fontSize:10, fontWeight:800, textTransform:'uppercase' }}>Recommended · Free</span><span style={{ fontWeight:700, fontSize:14, marginLeft:8 }}>Telegram — Instant Order Notifications</span></div>
        <div className="acard-body">
          <div className="acard-steps">
            <div className="astep"><span className="astep-n">1</span><span>Open Telegram → search <code>@BotFather</code> → send <code>/newbot</code> → copy the <strong>Bot Token</strong></span></div>
            <div className="astep"><span className="astep-n">2</span><span>Search <code>@userinfobot</code> → send any message → copy your <strong>Chat ID</strong>. For a second phone/person, have them do the same with their own Telegram and add both IDs separated by a comma.</span></div>
            <div className="astep"><span className="astep-n">3</span><span>Paste below → Save → click Send Test to verify it works</span></div>
          </div>
          <div className="aform-row">
            <div className="aform-grp"><label className="aform-lbl">Bot Token</label><input className="ainp" value={v.tgToken} onChange={upd('tgToken')} placeholder="123456789:ABCdef…" /></div>
            <div className="aform-grp"><label className="aform-lbl">Chat ID(s) — separate multiple with a comma</label><input className="ainp" value={v.tgChat} onChange={upd('tgChat')} placeholder="123456789, 987654321" /></div>
          </div>
          <div style={{ display:'flex', gap:10, marginTop:14 }}>
            <button className="abtn abtn-add" onClick={save} style={{ flex:1 }}>💾 Save</button>
            <button className="abtn" onClick={testTelegram} style={{ background:'rgba(0,170,255,.1)', color:'#0af', borderColor:'rgba(0,170,255,.3)' }}>▶ Send Test Message</button>
          </div>
        </div>
      </div>
      <div className="acard">
        <div className="acard-head"><span style={{ background:'var(--ol)', color:'var(--o)', padding:'3px 10px', borderRadius:6, fontSize:10, fontWeight:800, textTransform:'uppercase' }}>Optional</span><span style={{ fontWeight:700, fontSize:14, marginLeft:8 }}>EmailJS — Order Confirmation Emails</span><span style={{ fontSize:11, color:'var(--mu)', marginLeft:6 }}>Free up to 200/month · emailjs.com</span></div>
        <div className="acard-body">
          <div className="acard-steps">
            <div className="astep"><span className="astep-n">1</span><span>Sign up at <code>emailjs.com</code> → Email Services → Add Service → connect Gmail/Outlook → copy <strong>Service ID</strong></span></div>
            <div className="astep"><span className="astep-n">2</span><span>Email Templates → Create → use <code>{'{{order_id}}'}</code> <code>{'{{customer_name}}'}</code> <code>{'{{order_items}}'}</code> <code>{'{{total}}'}</code> → copy <strong>Template ID</strong></span></div>
            <div className="astep"><span className="astep-n">3</span><span>Account → General → Public Key → copy it</span></div>
          </div>
          <div className="aform-row" style={{ marginBottom:10 }}>
            <div className="aform-grp"><label className="aform-lbl">Service ID</label><input className="ainp" value={v.ejsSvc} onChange={upd('ejsSvc')} placeholder="service_abc123" /></div>
            <div className="aform-grp"><label className="aform-lbl">Order Template ID <span style={{color:'var(--mu)',fontSize:10}}>(for order notifications)</span></label><input className="ainp" value={v.ejsTpl} onChange={upd('ejsTpl')} placeholder="template_xyz789" /></div>
            <div className="aform-grp"><label className="aform-lbl">Contact Template ID <span style={{color:'var(--mu)',fontSize:10}}>(for contact form — leave blank to use Order Template)</span></label><input className="ainp" value={v.ejsCtTpl} onChange={upd('ejsCtTpl')} placeholder="template_contact123 (optional)" /></div>
          </div>
          <div className="aform-row" style={{ marginBottom:10 }}>
            <div className="aform-grp"><label className="aform-lbl">Public Key</label><input className="ainp" value={v.ejsKey} onChange={upd('ejsKey')} placeholder="user_abc…" /></div>
            <div className="aform-grp"><label className="aform-lbl">Notify Email (your inbox)</label><input className="ainp" value={v.ejsTo} onChange={upd('ejsTo')} placeholder="info@nexacustoms.ca" /></div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14 }}>
            <input type="checkbox" id="send-cust" style={{ width:16,height:16 }} checked={v.sendCust} onChange={upd('sendCust')} />
            <label htmlFor="send-cust" style={{ fontSize:13 }}>Also email confirmation to the customer</label>
          </div>
          <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
            <button className="abtn abtn-add" onClick={save}>💾 Save Email Settings</button>
            <button className="abtn" onClick={testEmail} style={{ background:'rgba(249,115,22,.1)', color:'var(--o)', borderColor:'rgba(249,115,22,.3)' }}>▶ Send Test Email</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── PRICING TAB ───────────────────────────────────────────────────────────────
function checkPricingIssues(prod) {
  if (prod.sqft?.enabled || !prod.pricing || prod.pricing.length < 2) return [];
  const sorted = [...prod.pricing].sort((a, b) => a.q - b.q);
  const issues = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1], cur = sorted[i];
    if (cur.p < prev.p) {
      issues.push({ severity: 'severe', text: `Qty ${cur.q} ($${cur.p.toFixed(2)}) costs LESS in total than qty ${prev.q} ($${prev.p.toFixed(2)}) — a customer would just buy the bigger tier` });
    } else {
      const prevUnit = prev.p / prev.q, curUnit = cur.p / cur.q;
      if (curUnit > prevUnit) {
        issues.push({ severity: 'moderate', text: `Qty ${cur.q} costs more per-unit ($${curUnit.toFixed(3)}) than qty ${prev.q} ($${prevUnit.toFixed(3)})` });
      }
    }
  }
  return issues;
}

function PricingHealthCheck({ prods, onFix }) {
  const [open, setOpen] = useState(false);
  const results = prods.map(p => ({ prod: p, issues: checkPricingIssues(p) })).filter(r => r.issues.length > 0);
  const severeCount = results.filter(r => r.issues.some(i => i.severity === 'severe')).length;
  const moderateCount = results.length - severeCount;

  if (results.length === 0) {
    return (
      <div className="aform-section" style={{ maxWidth: 560, marginBottom: 28, borderColor: 'rgba(34,197,94,.3)', background: 'rgba(34,197,94,.05)' }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#4ade80' }}>✅ Pricing Health Check — no issues found</div>
        <div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 4 }}>Every product's quantity tiers increase sensibly — no bigger tier costs less than a smaller one.</div>
      </div>
    );
  }

  return (
    <div className="aform-section" style={{ maxWidth: 560, marginBottom: 28, borderColor: 'rgba(239,68,68,.35)', background: 'rgba(239,68,68,.05)' }}>
      <div onClick={() => setOpen(o => !o)} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#f87171' }}>⚠️ Pricing Health Check — {results.length} product{results.length !== 1 ? 's' : ''} need attention</div>
          <div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 4 }}>
            {severeCount > 0 && <span>{severeCount} severe (bigger quantity actually costs less overall)</span>}
            {severeCount > 0 && moderateCount > 0 && <span> · </span>}
            {moderateCount > 0 && <span>{moderateCount} moderate (bulk costs more per-unit than a smaller tier)</span>}
          </div>
        </div>
        <span style={{ fontSize: 18, color: 'var(--mu)' }}>{open ? '▾' : '▸'}</span>
      </div>
      {open && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {results.map(({ prod, issues }) => (
            <div key={prod.id} style={{ background: 'var(--s2)', border: '1px solid var(--bd)', borderRadius: 8, padding: '10px 12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{prod.name}</span>
                <button className="abtn" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => onFix(prod.id)}>✏️ Fix Now</button>
              </div>
              {issues.map((issue, i) => (
                <div key={i} style={{ fontSize: 11, color: issue.severity === 'severe' ? '#f87171' : '#fbbf24', marginBottom: 2 }}>
                  {issue.severity === 'severe' ? '🔴' : '🟡'} {issue.text}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PricingTab() {
  const { prods, setProds, pricing, setPricing, showToast, store, setStore } = useApp();
  const [cfg, setCfg] = useState({ ...pricing });
  const [carrierNames, setCarrierNames] = useState({ post: store?.shipping_carrier || 'Canada Post', courier: store?.courier_carrier_name || 'Courier' });
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState('');

  function saveCfg() {
    setPricing(cfg);
    setStore({ ...store, shipping_carrier: carrierNames.post || 'Canada Post', courier_carrier_name: carrierNames.courier || 'Courier' });
    showToast('✅ Global config saved!');
  }

  const filtered = prods.filter(p =>
    !search.trim() || p.name.toLowerCase().includes(search.toLowerCase())
  );

  if (editingId) {
    const prod = prods.find(p => p.id === editingId);
    if (!prod) return null;
    return (
      <FullProductEditor
        prod={prod}
        onSave={updated => {
          setProds(prev => prev.map(p => p.id === updated.id ? updated : p));
          setEditingId(null);
          showToast('✅ Product saved!');
        }}
        onCancel={() => setEditingId(null)}
      />
    );
  }

  return (
    <div>
      <h2 style={{ fontFamily:"'Barlow Condensed',sans-serif", fontWeight:800, fontSize:24, marginBottom:20 }}>Pricing & Options</h2>

      <div className="aform-section" style={{ maxWidth:560, marginBottom:28 }}>
        <div className="aform-title">⚙️ Global Settings</div>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12, marginBottom:12 }}>
          <div className="afg">
            <label className="aflbl">Postal/Mail Carrier Name</label>
            <input className="ainp" placeholder="Canada Post" value={carrierNames.post}
              onChange={e => setCarrierNames(c => ({ ...c, post: e.target.value }))} />
          </div>
          <div className="afg">
            <label className="aflbl">Courier Carrier Name</label>
            <input className="ainp" placeholder="Courier" value={carrierNames.courier}
              onChange={e => setCarrierNames(c => ({ ...c, courier: e.target.value }))} />
          </div>
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
          {[
            ['hst',             'HST Rate',          '0.13 = 13%'],
            ['shipping_post',   `${carrierNames.post || 'Standard Shipping'} ($)`, 'flat rate'],
            ['shipping_courier',`${carrierNames.courier || 'Courier'} ($)`,        'flat rate'],
            ['rush_pct',        'Rush Surcharge',    '0.25 = 25%'],
            ['express_pct',     'Express Surcharge', '0.50 = 50%'],
          ].map(([k,l,n]) => (
            <div key={k} className="afg">
              <label className="aflbl">{l} <span style={{ color:'var(--mu)', fontWeight:400, textTransform:'none' }}>({n})</span></label>
              <input type="number" step="0.01" className="ainp" value={cfg[k]}
                onChange={e => setCfg(c => ({ ...c, [k]: parseFloat(e.target.value) || 0 }))} />
            </div>
          ))}
        </div>
        <button className="abtn abtn-add" style={{ marginTop:8 }} onClick={saveCfg}>💾 Save Global Config</button>
      </div>

      <PricingHealthCheck prods={prods} onFix={id => setEditingId(id)} />

      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14, gap:12, flexWrap:'wrap' }}>
        <div>
          <div style={{ fontFamily:"'Barlow Condensed',sans-serif", fontWeight:800, fontSize:20 }}>Products — {prods.length} total</div>
          <div style={{ fontSize:11, color:'var(--mu)', marginTop:2 }}>Click Edit on any product to update prices, qty tiers and options.</div>
        </div>
        <input className="finp" style={{ width:220, fontSize:12 }} placeholder="Search products…"
          value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <div style={{ background:'var(--sf)', border:'1px solid var(--bd)', borderRadius:'var(--rl)', overflow:'hidden' }}>
        <div style={{ overflowX:'auto' }}>
          <table className="atable">
            <thead>
              <tr>
                <th>Product</th>
                <th>Type</th>
                <th>Tiers</th>
                <th>Base Price</th>
                <th>Options</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(p => (
                <tr key={p.id}>
                  <td style={{ fontWeight:600 }}>{p.name}</td>
                  <td>
                    <span style={{ fontSize:10, padding:'2px 7px', borderRadius:6,
                      background: p.sqft?.enabled ? 'rgba(96,165,250,.1)' : 'rgba(249,115,22,.1)',
                      color: p.sqft?.enabled ? '#60a5fa' : 'var(--o)',
                      border: `1px solid ${p.sqft?.enabled ? 'rgba(96,165,250,.3)' : 'rgba(249,115,22,.3)'}`,
                      fontWeight:700 }}>
                      {p.sqft?.enabled ? 'Sq Ft' : 'Tiered'}
                    </span>
                  </td>
                  <td style={{ color:'var(--mu)', fontSize:12 }}>{p.pricing.length}</td>
                  <td style={{ color:'var(--o)', fontFamily:"'DM Mono',monospace" }}>${(p.pricing?.[0]?.p ?? 0).toFixed(2)}</td>
                  <td style={{ color:'var(--mu)', fontSize:12 }}>{(p.opts||[]).length} groups</td>
                  <td><button className="abtn abtn-add" onClick={() => setEditingId(p.id)}>✏️ Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function FullProductEditor({ prod, onSave, onCancel }) {
  const { pricing } = useApp();
  const [p, setP] = useState(JSON.parse(JSON.stringify(prod)));
  const [activeSizeId, setActiveSizeId] = useState(null);

  const upd = k => v => setP(prev => ({ ...prev, [k]: v }));

  // ── Tier helpers ──────────────────────────────────────────────────────────
  function updTierPrice(ti, val) { const np=[...p.pricing]; np[ti]={...np[ti],p:parseFloat(val)||0}; upd('pricing')(np); }
  function updTierQty(ti, val)   { const np=[...p.pricing]; np[ti]={...np[ti],q:parseInt(val)||0};   upd('pricing')(np); }
  function addTier()             { upd('pricing')([...p.pricing, { q:0, p:0 }]); }
  function removeTier(ti)        { upd('pricing')(p.pricing.filter((_,i)=>i!==ti)); }

  // ── Size price helpers ────────────────────────────────────────────────────
  function getSizePrice(optId, ti) {
    const g = (p.opts||[]).find(g=>g.key==='size');
    const o = g?.opts?.find(o=>o.id===optId);
    return o?.size_prices?.[ti] ?? '';
  }
  function setSizePrice(optId, ti, val) {
    const ng=[...(p.opts||[])]; const gi=ng.findIndex(g=>g.key==='size'); if(gi===-1)return;
    const no=[...ng[gi].opts]; const oi=no.findIndex(o=>o.id===optId); if(oi===-1)return;
    no[oi]={...no[oi],size_prices:{...(no[oi].size_prices||{}),[ti]:parseFloat(val)||0}};
    ng[gi]={...ng[gi],opts:no}; upd('opts')(ng);
  }

  // ── Option group helpers ──────────────────────────────────────────────────
  function addSizeGroup() {
    // Adds a proper size group with key='size' and default common sizes
    const existing = (p.opts||[]).find(g=>g.key==='size');
    if (existing) return; // already has one
    upd('opts')([
      { key:'size', label:'Size', opts:[
        { id:'s-1', l:'4x6"',  price_type:'multiplier', price_val:1.0, m:1.0, size_prices:{} },
        { id:'s-2', l:'5x7"',  price_type:'multiplier', price_val:1.0, m:1.0, size_prices:{} },
        { id:'s-3', l:'8.5x11"', price_type:'multiplier', price_val:1.0, m:1.0, size_prices:{} },
        { id:'s-4', l:'8.5x14"', price_type:'multiplier', price_val:1.0, m:1.0, size_prices:{} },
        { id:'s-5', l:'11x17"', price_type:'multiplier', price_val:1.0, m:1.0, size_prices:{} },
      ]},
      ...(p.opts||[]),
    ]);
  }
  function addGroup() {
    upd('opts')([...(p.opts||[]), { key:'group-'+Date.now(), label:'New Group', opts:[{id:'opt1',l:'Option 1',price_type:'multiplier',price_val:1.0,m:1.0}] }]);
  }
  function removeGroup(gi)        { upd('opts')((p.opts||[]).filter((_,i)=>i!==gi)); }
  function updGroup(gi,field,val) { const ng=[...(p.opts||[])]; ng[gi]={...ng[gi],[field]:val}; upd('opts')(ng); }
  function moveGroup(gi, dir) {
    const ng=[...(p.opts||[])]; const ti=gi+dir;
    if(ti<0||ti>=ng.length) return;
    [ng[gi],ng[ti]]=[ng[ti],ng[gi]]; upd('opts')(ng);
  }
  function addOption(gi) {
    const ng=[...(p.opts||[])];
    const isSize = ng[gi].key==='size';
    const newOpt = isSize
      ? { id:'s-'+Date.now(), l:'New Size', price_type:'multiplier', price_val:1.0, m:1.0, size_prices:{} }
      : { id:'opt-'+Date.now(), l:'New Choice', price_type:'multiplier', price_val:1.0, m:1.0 };
    ng[gi]={...ng[gi],opts:[...ng[gi].opts, newOpt]}; upd('opts')(ng);
  }
  function removeOption(gi,oi)   { const ng=[...(p.opts||[])]; ng[gi]={...ng[gi],opts:ng[gi].opts.filter((_,i)=>i!==oi)}; upd('opts')(ng); }
  function updOption(gi,oi,field,val) { const ng=[...(p.opts||[])]; const no=[...ng[gi].opts]; no[oi]={...no[oi],[field]:val}; ng[gi]={...ng[gi],opts:no}; upd('opts')(ng); }
  function moveOption(gi,oi,dir) {
    const ng=[...(p.opts||[])]; const no=[...ng[gi].opts]; const ti=oi+dir;
    if(ti<0||ti>=no.length) return;
    [no[oi],no[ti]]=[no[ti],no[oi]]; ng[gi]={...ng[gi],opts:no}; upd('opts')(ng);
  }

  const isSqft        = p.sqft?.enabled;
  const sizeGroup     = (p.opts||[]).find(g=>g.key==='size');
  const hasSizeGroup  = !!sizeGroup;
  const activeSizeOpt = sizeGroup?.opts?.find(o=>o.id===activeSizeId);

  const INP  = { width:'100%', background:'var(--s2)', border:'1px solid var(--bd)', color:'var(--tx)', padding:'8px 11px', borderRadius:7, fontSize:13, outline:'none' };
  const SL   = { ...INP, appearance:'none', cursor:'pointer' };
  const ARRW = { padding:'4px 7px', borderRadius:5, border:'1px solid var(--bd)', background:'var(--s2)', color:'var(--mu)', cursor:'pointer', fontSize:12, lineHeight:1 };

  return (
    <div style={{ maxWidth:760 }}>
      <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:24 }}>
        <button className="abtn" onClick={onCancel}>← Back</button>
        <h2 style={{ fontFamily:"'Barlow Condensed',sans-serif", fontWeight:800, fontSize:22, margin:0 }}>
          Editing: {prod.name}
        </h2>
      </div>

      {/* ── Turnaround ── */}
      <div className="aform-section" style={{ marginBottom:18 }}>
        <div className="aform-title">⏱ Turnaround Options</div>
        <div style={{ display:'flex', gap:12, flexWrap:'wrap' }}>
          {[
            ['rush_ok',    'Rush (2–3 days)',     Math.round((pricing?.rush_pct    ?? 0.25)*100)],
            ['express_ok', 'Express (same/next)', Math.round((pricing?.express_pct ?? 0.50)*100)],
          ].map(([key,label,pct]) => {
            const val = p[key] !== false;
            return (
              <div key={key} onClick={() => upd(key)(!val)}
                style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 16px', borderRadius:10,
                  border:'2px solid '+(val?'var(--o)':'var(--bd)'),
                  background:val?'rgba(249,115,22,.08)':'var(--s2)',
                  cursor:'pointer', userSelect:'none' }}>
                <span style={{ fontWeight:700, fontSize:13 }}>{label}</span>
                <span style={{ fontSize:11, color:'var(--mu)' }}>+{pct}%</span>
                <span style={{ width:22, height:22, borderRadius:6,
                  background:val?'var(--o)':'var(--bd)',
                  display:'flex', alignItems:'center', justifyContent:'center',
                  fontSize:12, color:val?'#000':'var(--mu)', fontWeight:800 }}>
                  {val ? '✓' : '✗'}
                </span>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--bd)' }}>
          <label className="aflbl">Max Quantity for Rush/Express <span style={{color:'var(--mu)',fontSize:10}}>(orders above this ship Standard 5–7 days only — leave blank for no limit)</span></label>
          <input type="number" min="0" className="ainp" style={{ maxWidth: 200 }} placeholder="e.g. 2000" value={p.sameday_max_qty || ''} onChange={e => upd('sameday_max_qty')(parseInt(e.target.value) || 0)} />
        </div>
      </div>

      {/* ── Shipping ── */}
      <div className="aform-section" style={{ marginBottom:18 }}>
        <div className="aform-title">📦 Shipping</div>
        <div onClick={() => upd('pickupOnly')(!p.pickupOnly)}
          style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 16px', borderRadius:10,
            border:'2px solid '+(p.pickupOnly?'var(--o)':'var(--bd)'),
            background:p.pickupOnly?'rgba(249,115,22,.08)':'var(--s2)',
            cursor:'pointer', userSelect:'none', width:'fit-content', marginBottom:14 }}>
          <span style={{ fontWeight:700, fontSize:13 }}>Pickup Only</span>
          <span style={{ fontSize:11, color:'var(--mu)' }}>can't be shipped — Post/Courier hidden at checkout if in cart</span>
          <span style={{ width:22, height:22, borderRadius:6,
            background:p.pickupOnly?'var(--o)':'var(--bd)',
            display:'flex', alignItems:'center', justifyContent:'center',
            fontSize:12, color:p.pickupOnly?'#000':'var(--mu)', fontWeight:800 }}>
            {p.pickupOnly ? '✓' : '✗'}
          </span>
        </div>

        {!p.pickupOnly && (
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            <div className="aform-grp">
              <label className="aform-lbl">Extra Shipping — Flat ($ once per order if item is in cart)</label>
              <input type="number" className="ainp" min="0" step="0.01" placeholder="e.g. 15.00"
                value={p.shipSurcharge || ''}
                onChange={e => upd('shipSurcharge')(parseFloat(e.target.value) || 0)} />
            </div>
            <div className="aform-grp">
              <label className="aform-lbl">Extra Shipping — Per Unit ($ × quantity ordered)</label>
              <input type="number" className="ainp" min="0" step="0.01" placeholder="e.g. 2.50"
                value={p.shipSurchargePerUnit || ''}
                onChange={e => upd('shipSurchargePerUnit')(parseFloat(e.target.value) || 0)} />
            </div>
            <div style={{ gridColumn:'1 / -1', fontSize:10, color:'var(--mu)' }}>
              Use one or the other, not both. Leave at 0 for normal flat-rate shipping.
            </div>
          </div>
        )}
      </div>

      {/* ── Label configurator ── */}
      {p.label_configurator && (
        <div className="aform-section" style={{ marginBottom:18 }}>
          <div className="aform-title">🏷️ Label Configurator Settings</div>
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            {[
              ['lbl_shapes',   'Shapes',    'Circle, Oval, Square'],
              ['lbl_sizes',    'Sizes',     '2x2, 3x3'],
              ['lbl_stocks',   'Materials', 'Semi Gloss'],
              ['lbl_ink',      'Ink',       'CMYK'],
              ['lbl_finishing','Finishing', 'Standard'],
            ].map(([key,label,hint]) => (
              <div key={key} className="aform-grp">
                <label className="aform-lbl">{label}</label>
                <CommaListInput placeholder={hint} value={p[key]} onChange={upd(key)} />
              </div>
            ))}
            <div className="aform-grp">
              <label className="aform-lbl">Min Size (inches) — 0 = no limit</label>
              <input type="number" className="ainp" min="0" step="0.25" placeholder="e.g. 0.5"
                value={p.lbl_minInch || ''}
                onChange={e => upd('lbl_minInch')(parseFloat(e.target.value) || 0)} />
              <div style={{ fontSize: 10, color: 'var(--mu)', marginTop: 3 }}>Warning if customer enters a size below this</div>
            </div>
            <div className="aform-grp">
              <label className="aform-lbl">Max Size (inches) — 0 = no limit</label>
              <input type="number" className="ainp" min="0" step="0.25" placeholder="e.g. 24"
                value={p.lbl_maxInch || ''}
                onChange={e => upd('lbl_maxInch')(parseFloat(e.target.value) || 0)} />
              <div style={{ fontSize: 10, color: 'var(--mu)', marginTop: 3 }}>Warning if customer enters a size above this</div>
            </div>
          </div>
        </div>
      )}

      {p.label_configurator && <LabelPriceGrid p={p} upd={upd} />}

      {/* ── Pricing ── */}
      <div className="aform-section" style={{ marginBottom:18 }}>
        <div className="aform-title">💰 Pricing</div>

        {/* Size chips */}
        {hasSizeGroup && (
          <div style={{ marginBottom:16 }}>
            <div style={{ fontSize:12, color:'var(--mu)', marginBottom:8 }}>
              <strong>Step 1:</strong> Pick a size chip to enter prices for it. "Base tiers" sets the fallback price used when no size-specific price is set.
            </div>
            <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
              <button onClick={() => setActiveSizeId(null)}
                style={{ padding:'6px 14px', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer',
                  border:'2px solid '+(!activeSizeId?'var(--o)':'var(--bd)'),
                  background:!activeSizeId?'rgba(249,115,22,.1)':'var(--s2)',
                  color:!activeSizeId?'var(--o)':'var(--tx)' }}>
                Base tiers
              </button>
              {sizeGroup.opts.map(o => {
                const active    = activeSizeId === o.id;
                const hasPrices = Object.values(o.size_prices||{}).some(v=>v>0);
                return (
                  <button key={o.id} onClick={() => setActiveSizeId(active ? null : o.id)}
                    style={{ padding:'6px 14px', borderRadius:7, fontSize:12, fontWeight:600, cursor:'pointer',
                      border:'2px solid '+(active?'var(--o)':hasPrices?'rgba(34,197,94,.5)':'var(--bd)'),
                      background:active?'rgba(249,115,22,.1)':hasPrices?'rgba(34,197,94,.05)':'var(--s2)',
                      color:active?'var(--o)':hasPrices?'#22c55e':'var(--tx)' }}>
                    {o.l}{hasPrices ? ' ✓' : ''}
                  </button>
                );
              })}
            </div>
            {activeSizeOpt && (
              <div style={{ marginTop:8, fontSize:12, padding:'7px 12px', borderRadius:7,
                background:'rgba(249,115,22,.07)', color:'var(--o)', fontWeight:600 }}>
                Entering prices for: <strong>{activeSizeOpt.l}</strong>
              </div>
            )}
          </div>
        )}

        {/* No size group — show prompt */}
        {!hasSizeGroup && !isSqft && (
          <div style={{ marginBottom:14, padding:'10px 14px', borderRadius:8, background:'var(--s2)', border:'1px dashed var(--bd)', display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:10 }}>
            <div style={{ fontSize:12, color:'var(--mu)' }}>
              This product has no size variations. Want to add sizes (e.g. 4x6", 5x7", 8.5x11")?
            </div>
            <button onClick={addSizeGroup}
              style={{ padding:'7px 14px', borderRadius:7, fontSize:12, fontWeight:700, cursor:'pointer',
                border:'2px solid var(--o)', background:'rgba(249,115,22,.08)', color:'var(--o)', whiteSpace:'nowrap' }}>
              + Add Size Group
            </button>
          </div>
        )}

        {/* Qty tier rows */}
        <div style={{ display:'grid', gridTemplateColumns:'120px 1fr auto', gap:8, alignItems:'center', marginBottom:6 }}>
          <div style={{ fontSize:11, fontWeight:700, color:'var(--mu)', textTransform:'uppercase' }}>Quantity</div>
          <div style={{ fontSize:11, fontWeight:700, color:'var(--mu)', textTransform:'uppercase' }}>
            {activeSizeOpt ? 'Price for "'+activeSizeOpt.l+'"' : 'Base Price ($)'}
          </div>
          <div />
        </div>
        {(p.pricing||[]).map((tier,ti) => (
          <div key={ti} style={{ display:'grid', gridTemplateColumns:'120px 1fr auto', gap:8, alignItems:'center', marginBottom:8 }}>
            <input type="number" style={INP} value={tier.q} placeholder="Qty"
              onChange={e => updTierQty(ti,e.target.value)} />
            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
              <span style={{ color:'var(--mu)', fontSize:14, flexShrink:0 }}>$</span>
              {activeSizeOpt
                ? <input type="number" step="0.01" style={{ ...INP, flex:1 }}
                    value={getSizePrice(activeSizeOpt.id,ti)}
                    placeholder={'base: $'+tier.p.toFixed(2)}
                    onChange={e => setSizePrice(activeSizeOpt.id,ti,e.target.value)} />
                : <input type="number" step="0.01" style={{ ...INP, flex:1 }}
                    value={tier.p}
                    onChange={e => updTierPrice(ti,e.target.value)} />
              }
            </div>
            <button onClick={() => removeTier(ti)}
              style={{ padding:'7px 10px', borderRadius:6, border:'1px solid rgba(239,68,68,.3)',
                background:'rgba(239,68,68,.08)', color:'#f87171', cursor:'pointer', fontSize:12 }}>✕</button>
          </div>
        ))}
        <button className="abtn abtn-add" style={{ fontSize:12, padding:'6px 12px', marginTop:4 }} onClick={addTier}>
          + Add Qty Tier
        </button>

        {/* Preview */}
        {!isSqft && (p.pricing||[]).length > 0 && (
          <div style={{ marginTop:14, background:'var(--s2)', borderRadius:8, padding:'12px 14px' }}>
            <div style={{ fontSize:10, fontWeight:700, color:'var(--mu)', textTransform:'uppercase', marginBottom:8 }}>Preview</div>
            <div style={{ display:'flex', flexWrap:'wrap', gap:8 }}>
              {(p.pricing||[]).map((tier,ti) => {
                const sp = activeSizeOpt ? getSizePrice(activeSizeOpt.id,ti) : null;
                const pr = parseFloat(sp||tier.p||0);
                return (
                  <div key={ti} style={{ padding:'8px 12px', borderRadius:7, background:'var(--sf)', border:'1px solid var(--bd)', fontSize:12, textAlign:'center', minWidth:70 }}>
                    <div style={{ fontWeight:700, color:'var(--mu)' }}>{(tier.q||0).toLocaleString()} qty</div>
                    <div style={{ color:'var(--o)', fontWeight:800, fontSize:15 }}>${pr.toFixed(2)}</div>
                    <div style={{ fontSize:10, color:'var(--mu)' }}>{tier.q > 0 ? '$'+(pr/tier.q).toFixed(3)+'/ea' : ''}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── Option Groups ── */}
      <div className="aform-section" style={{ marginBottom:18 }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
          <div>
            <div className="aform-title" style={{ margin:0 }}>⚙️ Option Groups</div>
            <div style={{ fontSize:11, color:'var(--mu)', marginTop:3 }}>
              e.g. Size, Paper, Laminate. Types: <strong>× Multiply</strong> multiplies base · <strong>% Add</strong> adds % · <strong>$ Flat</strong> adds fixed · <strong>ft</strong> per linear foot of perimeter. Use ↑↓ to reorder.
            </div>
          </div>
          <div style={{ display:'flex', gap:8, flexShrink:0 }}>
            {!hasSizeGroup && (
              <button onClick={addSizeGroup}
                style={{ padding:'6px 12px', borderRadius:7, fontSize:12, fontWeight:700, cursor:'pointer',
                  border:'2px solid var(--o)', background:'rgba(249,115,22,.08)', color:'var(--o)' }}>
                + Size Group
              </button>
            )}
            <button className="abtn abtn-add" style={{ fontSize:12, padding:'6px 12px' }} onClick={addGroup}>+ Group</button>
          </div>
        </div>

        {(p.opts||[]).length === 0 && (
          <div style={{ fontSize:12, color:'var(--mu)', padding:'12px', background:'var(--s2)', borderRadius:8 }}>
            No option groups yet. Click "+ Size Group" to add sizes, or "+ Group" for any other option (Paper Stock, Laminate, etc.).
          </div>
        )}

        {(p.opts||[]).map((g,gi) => {
          const isSize   = g.key==='size';
          const isFirst  = gi===0;
          const isLast   = gi===(p.opts||[]).length-1;
          return (
            <div key={gi} style={{ border:'1px solid '+(isSize?'var(--o)':'var(--bd)'), borderRadius:10, padding:14, marginBottom:14, background:isSize?'rgba(249,115,22,.03)':'var(--s2)' }}>
              {/* Group header */}
              <div style={{ display:'grid', gridTemplateColumns:'auto 1fr 160px auto', gap:10, marginBottom:12, alignItems:'flex-end' }}>
                {/* Up/Down for group */}
                <div style={{ display:'flex', flexDirection:'column', gap:3, paddingBottom:2 }}>
                  <button style={ARRW} disabled={isFirst}  onClick={() => moveGroup(gi,-1)} title="Move group up">↑</button>
                  <button style={ARRW} disabled={isLast}   onClick={() => moveGroup(gi, 1)} title="Move group down">↓</button>
                </div>
                <div>
                  <label style={{ fontSize:11, fontWeight:700, color:'var(--mu)', textTransform:'uppercase', display:'block', marginBottom:4 }}>Group Label</label>
                  <input style={INP} value={g.label} placeholder="e.g. Paper Stock"
                    onChange={e => updGroup(gi,'label',e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize:11, fontWeight:700, color:'var(--mu)', textTransform:'uppercase', display:'block', marginBottom:4 }}>Key (no spaces)</label>
                  <input style={INP} value={g.key} placeholder="e.g. paper"
                    onChange={e => updGroup(gi,'key',e.target.value.toLowerCase().replace(/\s+/g,'-'))} />
                </div>
                <button onClick={() => removeGroup(gi)}
                  style={{ padding:'8px 11px', borderRadius:6, border:'1px solid rgba(239,68,68,.3)',
                    background:'rgba(239,68,68,.08)', color:'#f87171', cursor:'pointer', fontSize:12, alignSelf:'flex-end' }}>✕</button>
              </div>

              {isSize && (
                <div style={{ fontSize:11, color:'var(--o)', marginBottom:10, padding:'6px 10px', background:'rgba(249,115,22,.06)', borderRadius:6 }}>
                  💡 This is the <strong>size</strong> group. Add/edit size labels below, then go to the Pricing section above and click each size chip to enter its prices per qty tier.
                </div>
              )}

              {/* Option rows */}
              {(g.opts||[]).map((o,oi) => {
                const pt      = o.price_type||'multiplier';
                const pv      = o.price_val ?? o.m ?? 1;
                const optFirst = oi===0;
                const optLast  = oi===(g.opts||[]).length-1;
                return (
                  <div key={oi}>
                  <div style={{ display:'grid', gridTemplateColumns:'auto 1.4fr 120px 110px 76px auto', gap:8, alignItems:'center', marginBottom:8 }}>
                    {/* Up/Down for option */}
                    <div style={{ display:'flex', flexDirection:'column', gap:3 }}>
                      <button style={ARRW} disabled={optFirst} onClick={() => moveOption(gi,oi,-1)} title="Move up">↑</button>
                      <button style={ARRW} disabled={optLast}  onClick={() => moveOption(gi,oi, 1)} title="Move down">↓</button>
                    </div>
                    <div>
                      {oi===0 && <div style={{ fontSize:10, fontWeight:700, color:'var(--mu)', textTransform:'uppercase', marginBottom:3 }}>Label</div>}
                      <input style={INP} value={o.l} placeholder="Option label"
                        onChange={e => updOption(gi,oi,'l',e.target.value)} />
                    </div>
                    <div>
                      {oi===0 && <div style={{ fontSize:10, fontWeight:700, color:'var(--mu)', textTransform:'uppercase', marginBottom:3 }}>ID / Key</div>}
                      <input style={INP} value={o.id} placeholder="key-id"
                        onChange={e => updOption(gi,oi,'id',e.target.value.toLowerCase().replace(/\s+/g,'-'))} />
                    </div>
                    <div>
                      {oi===0 && <div style={{ fontSize:10, fontWeight:700, color:'var(--mu)', textTransform:'uppercase', marginBottom:3 }}>Price Type</div>}
                      <select style={SL} value={pt}
                        onChange={e => {
                          const ng=[...(p.opts||[])]; const no=[...ng[gi].opts];
                          const defs={multiplier:1.0,percent:10,fixed:5,linear_ft:2.5,per_unit:1.5};
                          no[oi]={...no[oi],price_type:e.target.value,price_val:defs[e.target.value],m:e.target.value==='multiplier'?(no[oi].price_val||1):1};
                          ng[gi]={...ng[gi],opts:no}; upd('opts')(ng);
                        }}>
                        <option value="multiplier">× Multiply</option>
                        <option value="percent">% Add %</option>
                        <option value="fixed">$ Flat add</option>
                        <option value="linear_ft">ft Linear ft</option>
                        <option value="per_unit">$ Per piece (× qty)</option>
                      </select>
                    </div>
                    <div>
                      {oi===0 && <div style={{ fontSize:10, fontWeight:700, color:'var(--mu)', textTransform:'uppercase', marginBottom:3 }}>Value</div>}
                      <input type="number" step={pt==='multiplier'?'0.01':'1'} style={INP} value={pv}
                        onChange={e => {
                          const ng=[...(p.opts||[])]; const no=[...ng[gi].opts];
                          const v=parseFloat(e.target.value)||0;
                          no[oi]={...no[oi],price_val:v,m:pt==='multiplier'?v:1,price_type:pt};
                          ng[gi]={...ng[gi],opts:no}; upd('opts')(ng);
                        }} />
                    </div>
                    <button onClick={() => removeOption(gi,oi)}
                      style={{ padding:'7px 10px', borderRadius:6, border:'1px solid rgba(239,68,68,.3)',
                        background:'rgba(239,68,68,.08)', color:'#f87171', cursor:'pointer', fontSize:12 }}>✕</button>
                  </div>
                  {pt==='per_unit' && (
                    <div style={{ display:'flex', alignItems:'center', gap:8, margin:'-2px 0 10px 36px', flexWrap:'wrap' }}>
                      <span style={{ fontSize:11, color:'var(--mu)' }}>Price per piece × quantity. Optional price breaks (qty:price):</span>
                      <input style={{ ...INP, maxWidth:260 }} placeholder="e.g. 1:2.00, 25:1.50, 100:1.20" value={o.unit_tiers||''}
                        onChange={e => updOption(gi,oi,'unit_tiers',e.target.value)} />
                    </div>
                  )}
                  </div>
                );
              })}
              <button onClick={() => addOption(gi)}
                style={{ fontSize:12, padding:'6px 12px', borderRadius:6, border:'1px dashed var(--bd)',
                  background:'transparent', color:'var(--mu)', cursor:'pointer', marginTop:4 }}>
                + Add {isSize ? 'Size' : 'Option'}
              </button>
            </div>
          );
        })}
      </div>

      {/* ── Save / Cancel ── */}
      <div style={{ display:'flex', gap:10, marginTop:8, paddingBottom:40 }}>
        <button className="abtn abtn-add" style={{ fontSize:14, padding:'11px 26px' }}
          onClick={() => onSave(p)}>💾 Save All Changes</button>
        <button className="abtn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

// Pickup orders use pickup wording: the stored status stays "Shipped"/"Delivered" (so filters and tracking keep working),
// but the buttons, list and detail show what it means for a pickup.
function statusLabel(status, delivery) {
  if (delivery === 'pickup') {
    if (status === 'Shipped') return 'Ready for Pickup';
    if (status === 'Delivered') return 'Picked Up';
  }
  return status;
}
function taLabel(v) {
  const names = { standard: 'Standard (5–7 days)', rush: 'Rush (2–3 days)', express: 'Express (same / next day)' };
  return String(v || 'standard').split(',').map(x => x.trim()).filter(Boolean).map(x => names[x.toLowerCase()] || x).join(', ');
}

function printOrderSheet(o) {
  const win = window.open('', '_blank');
  const no = o.order_number || o.id;
  const date = new Date(o.created_at || Date.now()).toLocaleDateString('en-CA', { year:'numeric', month:'long', day:'numeric' });
  const items = (o.items || '').split(',').map(i => '<li>' + i.trim() + '</li>').join('');
  const statusColor = o.status === 'Order Received' ? '#92400e' : o.status === 'Proof Sent' ? '#6b21a8' : o.status === 'Printing' ? '#1e40af' : o.status === 'Printed' ? '#854d0e' : o.status === 'Shipped' ? '#065f46' : '#374151';
  const statusBg = o.status === 'Order Received' ? '#fef3c7' : o.status === 'Proof Sent' ? '#f3e8ff' : o.status === 'Printing' ? '#dbeafe' : o.status === 'Printed' ? '#fef9c3' : o.status === 'Shipped' ? '#d1fae5' : '#f3f4f6';
  const html = '<!DOCTYPE html><html><head><title>Order ' + no + '</title>'
    + '<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;padding:32px;max-width:720px;margin:0 auto}'
    + '.hdr{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #f97316}'
    + '.logo{font-size:22px;font-weight:900}.logo span{color:#f97316}'
    + '.ono{font-size:28px;font-weight:900;color:#f97316;font-family:monospace}'
    + '.badge{display:inline-block;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;text-transform:uppercase;background:' + statusBg + ';color:' + statusColor + '}'
    + '.sec-title{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#666;margin-bottom:8px;padding-bottom:4px;border-bottom:1px solid #eee}'
    + '.row{display:flex;justify-content:space-between;padding:5px 0;font-size:13px;border-bottom:1px solid #f5f5f5}'
    + '.items{background:#fff8f0;border:1px solid #f97316;border-radius:8px;padding:14px;margin-bottom:20px}'
    + '.items ul{list-style:none;padding:0}.items li{padding:5px 0;font-size:13px;border-bottom:1px solid #ffe4cc}'
    + '.total{font-size:28px;font-weight:900;color:#f97316}'
    + '.notes{background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px;font-size:13px;min-height:60px}'
    + '.artwork{background:#fffbeb;border:2px dashed #f59e0b;border-radius:8px;padding:12px}'
    + '.footer{margin-top:32px;padding-top:16px;border-top:2px solid #f97316;display:flex;justify-content:space-between;font-size:11px;color:#666}'
    + '.print-tip{background:#f0fdf4;border:1px solid #86efac;border-radius:8px;padding:10px;font-size:12px;color:#166534;margin-bottom:20px}'
    + '@media print{.print-tip{display:none}}'
    + '</style></head><body>'
    + '<div class="print-tip">Print Tip: Press Ctrl+P, set margins to Minimum, then Print.</div>'
    + '<div class="hdr"><div><div class="logo">NEXA <span>CUSTOMS</span> INC.</div>'
    + '<div style="font-size:12px;color:#666;margin-top:4px">Print · Signs · Graphics · Mississauga</div>'
    + '<div style="font-size:12px;color:#666">(437) 997-9921 · info@nexacustoms.ca</div></div>'
    + '<div style="text-align:right"><div class="ono">' + no + '</div>'
    + '<div style="margin-top:4px"><span class="badge">' + (o.status || 'Order Received') + '</span></div>'
    + '<div style="font-size:12px;color:#666;margin-top:4px">' + date + '</div></div></div>'
    + '<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-bottom:20px">'
    + '<div><div class="sec-title">Customer Info</div>'
    + '<div class="row"><span style="color:#666">Name</span><strong>' + (o.customer_name || '') + '</strong></div>'
    + '<div class="row"><span style="color:#666">Email</span><strong>' + (o.customer_email || '') + '</strong></div>'
    + '<div class="row"><span style="color:#666">Phone</span><strong>' + (o.customer_phone || '') + '</strong></div>'
    + '</div><div><div class="sec-title">Order Details</div>'
    + '<div class="row"><span style="color:#666">Delivery</span><strong>' + (o.delivery || o.shipping_address || '') + '</strong></div>'
    + '<div class="row"><span style="color:#666">Turnaround</span><strong>' + taLabel(o.turnaround) + '</strong></div>'
    + '<div class="row"><span style="color:#666">Payment</span><strong>' + (o.payment_method || '') + '</strong></div>'
    + (o.shipping_address && o.shipping_address !== 'Pickup' ? '<div class="row"><span style="color:#666">Ship To</span><strong style="font-size:11px">' + o.shipping_address + '</strong></div>' : '')
    + '</div></div>'
    + '<div class="sec-title">Items Ordered</div>'
    + '<div class="items"><ul>' + items + '</ul></div>'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">'
    + '<div><div style="font-size:11px;color:#666;text-transform:uppercase;font-weight:700;letter-spacing:.1em">Order Total</div>'
    + '<div class="total">$' + parseFloat(o.total || 0).toFixed(2) + ' CAD</div></div>'
    + '<div style="text-align:right;font-size:12px;color:#666"><div>HST included</div><div>Payment: ' + (o.payment_method || 'N/A') + '</div></div></div>'
    + '<div class="sec-title">Artwork</div>'
    + '<div class="artwork" style="margin-bottom:20px">'
    + (o.artwork_files ? '<div style="font-size:12px;font-weight:700">Files: ' + o.artwork_files + '</div>' : '<div style="font-size:12px;font-weight:700;color:#92400e">No artwork uploaded — customer will email to info@nexacustoms.ca</div>')
    + '</div>'
    + '<div class="sec-title">Notes</div>'
    + '<div class="notes">' + (o.notes || '—') + '</div>'
    + '<div class="footer"><div>Nexa Customs Inc. · ' + SHOP_FULL + '</div>'
    + '<div>Printed: ' + new Date().toLocaleString('en-CA') + '</div></div>'
    + '</body></html>';
  win.document.write(html);
  win.document.close();
  setTimeout(function() { win.print(); }, 500);
}


// ── ORDERS TAB ─────────────────────────────────────────────────────────────────
function OrdersTab() {
  const { ls, showToast, cfg, store, notify } = useApp();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(null);
  const [proofBusy, setProofBusy] = useState(false);
  const [proofs, setProofs] = useState([]);       // customer proof approvals (needs supabase/security/04_proofs.sql)
  const [proofTick, setProofTick] = useState(0);   // forces a redraw after a proof is attached/removed
  const [filter, setFilter] = useState('all');

  async function loadOrders() {
    const url = import.meta.env.VITE_SUPA_URL || ls.raw('nxt_supa_url', '');
    const key = import.meta.env.VITE_SUPA_KEY || ls.raw('nxt_supa_key', '');
    if (!url || !key || key.length < 10) {
      showToast('⚠️ Configure Supabase in Settings tab or Vercel env vars');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${url}/rest/v1/orders?order=created_at.desc&limit=200`, {
        headers: await authHeaders(url, key, { 'Content-Type': 'application/json' })
      });
      if (!res.ok) {
        const err = await res.text();
        showToast(res.status === 401 || res.status === 403 ? '❌ Please sign in again (admin session expired)' : '❌ Error loading orders: ' + res.status);
        console.error(err);
        setLoading(false);
        return;
      }
      const data = await res.json();
      setOrders(data);
      loadProofs(url, key);
    } catch (e) {
      showToast('❌ Network error: ' + e.message);
    }
    setLoading(false);
  }

  async function loadProofs(url, key) {
    try {
      const r = await fetch(`${url}/rest/v1/proofs?select=*&order=created_at.desc&limit=500`, { headers: await authHeaders(url, key) });
      if (r.ok) { const rows = await r.json(); if (Array.isArray(rows)) setProofs(rows); }
    } catch { /* the proofs table is optional until 04_proofs.sql has been run */ }
  }
  const proofsFor = o => proofs.filter(p => p.order_number === (o.order_number || o.id));
  const latestProof = o => { const l = proofsFor(o); return l.find(p => p.status !== 'superseded') || null; };

  // Make the customer's approval page: one private link per proof, older pending proofs are replaced.
  async function createProofLink(order, fileUrl, url, key) {
    const orderNo = order.order_number || order.id;
    const token = Array.from(crypto.getRandomValues(new Uint8Array(24))).map(b => b.toString(16).padStart(2, '0')).join('');
    const site = String(notify.brand.website || 'https://nexacustoms.ca').replace(/\/$/, '');
    try {
      const headers = await authHeaders(url, key, { 'Content-Type': 'application/json', Prefer: 'return=minimal' });
      const prev = await fetch(`${url}/rest/v1/proofs?order_number=eq.${encodeURIComponent(orderNo)}&select=version&order=version.desc&limit=1`, { headers });
      if (!prev.ok) throw new Error('proofs table not available');
      const rows = await prev.json();
      const version = (rows[0]?.version || 0) + 1;
      await fetch(`${url}/rest/v1/proofs?order_number=eq.${encodeURIComponent(orderNo)}&status=eq.pending`, { method: 'PATCH', headers, body: JSON.stringify({ status: 'superseded' }) });
      const row = { token, order_number: orderNo, customer_name: order.customer_name || '', customer_email: order.customer_email || '', file_url: fileUrl, file_name: decodeURIComponent(String(fileUrl).split('/').pop() || ''), version };
      // Save the order details with the proof so the customer sees them beside it (needs 05_proof_specs.sql).
      // If that column does not exist yet, save the proof without it so sending a proof never breaks.
      let res = await fetch(`${url}/rest/v1/proofs`, { method: 'POST', headers, body: JSON.stringify({ ...row, specs: { items: parseOrderItems(order.items) } }) });
      if (!res.ok) res = await fetch(`${url}/rest/v1/proofs`, { method: 'POST', headers, body: JSON.stringify(row) });
      if (!res.ok) throw new Error('could not save proof');
      loadProofs(url, key);
      return { link: `${site}/proof/${token}`, approvalPage: true };
    } catch (e) {
      console.error('Proof page not created:', e.message);
      return { link: fileUrl, approvalPage: false };
    }
  }

  // Upload the proof (PDF or image) so the "Proof ready" email can include a link to it.
  async function uploadProof(file) {
    if (!file || !selected) return;
    if (file.size > 20 * 1024 * 1024) { showToast('That file is over 20 MB. Please use a smaller proof.'); return; }
    if (!/^(application\/pdf|image\/(png|jpe?g|webp|gif))$/i.test(file.type)) { showToast('Proof must be a PDF, PNG, JPG or WebP file.'); return; }
    const url = import.meta.env.VITE_SUPA_URL || ls.raw('nxt_supa_url', '');
    const key = import.meta.env.VITE_SUPA_KEY || ls.raw('nxt_supa_key', '');
    if (!url || !key) { showToast('Supabase is not configured'); return; }
    setProofBusy(true);
    try {
      const rand = Array.from(crypto.getRandomValues(new Uint8Array(12))).map(b => b.toString(16).padStart(2, '0')).join('');
      const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80);
      const path = `proofs/${selected.order_number || selected.id}/${rand}/${safe}`;
      const res = await fetch(`${url}/storage/v1/object/nexa-media/${path}`, {
        method: 'POST', headers: await authHeaders(url, key, { 'Content-Type': file.type }), body: file,
      });
      if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? 'please sign in again' : 'upload failed (' + res.status + ')');
      ls.setRaw('nxt_proof_' + selected.id, `${url}/storage/v1/object/public/nexa-media/${path}`);
      setProofTick(t => t + 1);
      showToast('✅ Proof uploaded. Now click "Proof Sent" to email it to the customer.');
    } catch (e) { showToast('❌ Proof upload: ' + e.message); }
    setProofBusy(false);
  }

  async function updateStatus(id, status, order) {
    const url = import.meta.env.VITE_SUPA_URL || ls.raw('nxt_supa_url', '');
    const key = import.meta.env.VITE_SUPA_KEY || ls.raw('nxt_supa_key', '');

    // Shipped is the one stage worth asking for a tracking number — skipped
    // automatically for pickup orders since there's nothing to track.
    let trackingNumber = order?.tracking_number || '';
    if (status === 'Shipped' && order?.delivery !== 'pickup') {
      const entered = window.prompt('Tracking number (optional, leave blank to skip):', trackingNumber || '');
      if (entered !== null) trackingNumber = entered.trim();
    }

    const patchBody = { status };
    if (trackingNumber) patchBody.tracking_number = trackingNumber;

    await fetch(`${url}/rest/v1/orders?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: await authHeaders(url, key, { 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
      body: JSON.stringify(patchBody),
    });
    setOrders(prev => prev.map(o => o.id === id ? { ...o, status, ...(trackingNumber ? { tracking_number: trackingNumber } : {}) } : o));
    if (selected?.id === id) setSelected(prev => ({ ...prev, status, ...(trackingNumber ? { tracking_number: trackingNumber } : {}) }));
    showToast('✅ Status updated to ' + status);

    // Auto-send the customer-facing status email
    if (order?.customer_email) {
      const ejsSvc = cfg.ejsSvc(); const ejsKey = cfg.ejsKey(); const ejsStatusTpl = cfg.ejsStatusTpl();
      if (!ejsSvc || !ejsKey || !ejsStatusTpl) {
        showToast('⚠️ Status saved, but customer email not sent — set VITE_EJS_STATUS_TPL to enable auto-emails');
        return;
      }
      // Wording, layout and on/off switches come from Admin → Notifications
      const notifKey = notificationKeyFor(status, order.delivery === 'pickup');
      if (!notifKey) return;
      if (notify.messages[notifKey]?.enabled === false) { showToast('Status saved. The "' + notifKey + '" email is switched off in Notifications.'); return; }
      let proofLink = '';
      if (notifKey === 'Proof Sent') {
        const fileUrl = ls.raw('nxt_proof_' + id, '');
        if (fileUrl) {
          const made = await createProofLink(order, fileUrl, url, key);
          proofLink = made.link;
          if (!made.approvalPage) showToast('⚠️ The approval page is not set up yet (run 04_proofs.sql in Supabase). The email links straight to the file instead.');
          ls.setRaw('nxt_proof_' + id, ''); setProofTick(t => t + 1);
        }
      }
      const built = buildEmail(notify, notifKey, {
        proofUrl: proofLink,
        order_number: order.order_number || order.id,
        order_date: order.created_at ? new Date(order.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '',
        customer_name: order.customer_name || '', customer_email: order.customer_email,
        delivery: order.delivery, total: parseFloat(order.total) || 0, tracking_number: trackingNumber,
        logoUrl: store?.logo_img || '',
      });
      try {
        await sendEmailJS(ejsSvc, ejsStatusTpl, ejsKey, {
          to_email: order.customer_email,
          from_name: notify.brand.senderName || 'Nexa Customs',
          reply_to: notify.brand.replyTo || 'info@nexacustoms.ca',
          customer_name: order.customer_name || 'there',
          order_number: order.order_number || order.id,
          subject: built.subject,
          email_html: built.html,
          status_headline: built.headline,
          status_message: built.message,
          tracking_line: trackingNumber ? `Tracking number: ${trackingNumber}` : '',
          logo_url: store?.logo_img || '',
          order_date: order.created_at ? new Date(order.created_at).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : '',
          order_total: order.total ? `$${parseFloat(order.total).toFixed(2)}` : '',
          delivery_value: order.delivery === 'pickup'
            ? `Free Pickup<br/>${store?.address || SHOP.street}<br/>${store?.city || SHOP.cityLine}`
            : (order.delivery || ''),
          items_html: '',
          breakdown_html: '',
          payment_method: order.payment_method || '',
        });
        showToast('📧 Status email sent to ' + order.customer_email);
      } catch (err) {
        showToast('⚠️ Status saved, but email failed: ' + err.message);
      }
    }
  }

  const STATUS_COLORS = {
    'Order Received': { bg: 'rgba(249,115,22,.15)', color: 'var(--o)',   border: 'rgba(249,115,22,.3)' },
    'Proof Sent':      { bg: 'rgba(168,85,247,.15)', color: '#c084fc',   border: 'rgba(168,85,247,.3)' },
    'Printing':        { bg: 'rgba(96,165,250,.15)', color: '#60a5fa',   border: 'rgba(96,165,250,.3)' },
    'Printed':         { bg: 'rgba(250,204,21,.15)', color: '#facc15',   border: 'rgba(250,204,21,.3)' },
    'Shipped':         { bg: 'rgba(34,197,94,.15)',  color: 'var(--gr)', border: 'rgba(34,197,94,.3)' },
    'Delivered':       { bg: 'rgba(100,100,100,.15)',color: '#888',      border: 'rgba(100,100,100,.3)' },
    'Cancelled':       { bg: 'rgba(239,68,68,.15)',  color: '#f87171',   border: 'rgba(239,68,68,.3)' },
  };

  const filtered = filter === 'all' ? orders : orders.filter(o => o.status === filter);
  const totalRevenue = orders.filter(o => o.status !== 'Cancelled').reduce((s, o) => s + (parseFloat(o.total) || 0), 0);
  const newCount = orders.filter(o => o.status === 'Order Received').length;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 24 }}>Orders</h2>
        <button className="abtn abtn-add" onClick={loadOrders} disabled={loading}>
          {loading ? '⏳ Loading…' : '🔄 Load / Refresh Orders'}
        </button>
      </div>

      {/* Stats */}
      {orders.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginBottom: 20 }} className="ord-stats">
          {[
            ['📦', 'Total Orders', orders.length, ''],
            ['🆕', 'New', newCount, newCount > 0 ? 'var(--o)' : 'var(--mu)'],
            ['💰', 'Total Revenue', `$${totalRevenue.toFixed(2)}`, 'var(--gr)'],
            ['🎉', 'Delivered', orders.filter(o => o.status === 'Delivered').length, ''],
          ].map(([ico, label, val, color]) => (
            <div key={label} style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 12, padding: '16px 18px' }}>
              <div style={{ fontSize: 22, marginBottom: 6 }}>{ico}</div>
              <div style={{ fontSize: 11, color: 'var(--mu)', marginBottom: 2 }}>{label}</div>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 24, color: color || 'var(--tx)' }}>{val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filter */}
      {orders.length > 0 && (
        <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
          {['all', 'Order Received', 'Proof Sent', 'Printing', 'Printed', 'Shipped', 'Delivered', 'Cancelled'].map(f => (
            <button key={f} onClick={() => setFilter(f)} style={{ padding: '6px 14px', borderRadius: 20, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", border: `1px solid ${filter === f ? 'var(--o)' : 'var(--bd)'}`, background: filter === f ? 'rgba(249,115,22,.12)' : 'var(--s2)', color: filter === f ? 'var(--o)' : 'var(--mu)' }}>
              {f === 'all' ? `All (${orders.length})` : `${f === 'Shipped' ? 'Shipped / Ready for pickup' : f === 'Delivered' ? 'Delivered / Picked up' : f} (${orders.filter(o => o.status === f).length})`}
            </button>
          ))}
        </div>
      )}

      {orders.length === 0 && !loading && (
        <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--mu)' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>📦</div>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>No orders loaded yet</div>
          <div style={{ fontSize: 13, marginBottom: 20 }}>Click "Load / Refresh Orders" to fetch from Supabase</div>
          <div style={{ fontSize: 12, background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 10, padding: '14px 18px', maxWidth: 420, margin: '0 auto', textAlign: 'left', lineHeight: 1.7 }}>
            <strong style={{ color: 'var(--o)' }}>⚠️ No orders showing?</strong><br />
            Make sure you've:<br />
            1. Added Supabase URL + key in Settings tab<br />
            2. Created the <code style={{ background: 'var(--s2)', padding: '1px 4px', borderRadius: 3 }}>orders</code> table (see SQL below)
          </div>
        </div>
      )}

      {/* Orders table */}
      {filtered.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: selected ? '1fr 380px' : '1fr', gap: 16 }} className="ord-layout">
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table className="atable">
                <thead>
                  <tr><th>Order #</th><th>Customer</th><th>Items</th><th>Total</th><th>Payment</th><th>Status</th><th>Date</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {filtered.map(o => {
                    const sc = STATUS_COLORS[o.status] || STATUS_COLORS['Order Received'];
                    const date = o.created_at ? new Date(o.created_at).toLocaleDateString('en-CA', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' }) : '—';
                    return (
                      <tr key={o.id} onClick={() => setSelected(selected?.id === o.id ? null : o)} style={{ cursor: 'pointer', background: selected?.id === o.id ? 'rgba(249,115,22,.06)' : 'transparent' }}>
                        <td style={{ fontFamily: "'DM Mono',monospace", fontSize: 12, color: 'var(--o)', fontWeight: 700 }}>{o.order_number || o.id}</td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{o.customer_name}</div>
                          <div style={{ fontSize: 11, color: 'var(--mu)' }}>{o.customer_email}</div>
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--mu)', maxWidth: 180 }}>
                          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.items}</div>
                        </td>
                        <td style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 18, color: 'var(--o)' }}>${parseFloat(o.total || 0).toFixed(2)}</td>
                        <td><span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 6, background: o.payment_method === 'stripe' ? 'rgba(99,102,241,.15)' : 'rgba(34,197,94,.1)', color: o.payment_method === 'stripe' ? '#818cf8' : 'var(--gr)', border: `1px solid ${o.payment_method === 'stripe' ? 'rgba(99,102,241,.3)' : 'rgba(34,197,94,.2)'}`, fontWeight: 700 }}>{o.payment_method === 'stripe' ? '💳 Card' : '🏪 Pickup'}</span></td>
                        <td><span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 10, fontWeight: 700, background: sc.bg, color: sc.color, border: `1px solid ${sc.border}` }}>{statusLabel(o.status || 'Order Received', o.delivery)}</span>{(() => { const lp = latestProof(o); if (!lp) return null; const m = { approved: ['✓ Proof approved', '#22c55e'], changes_requested: ['✎ Changes requested', '#f97316'], pending: ['⏳ Awaiting approval', 'var(--mu)'] }[lp.status]; return m ? <div style={{ fontSize: 10, marginTop: 4, color: m[1], fontWeight: 700 }}>{m[0]}</div> : null; })()}</td>
                        <td style={{ fontSize: 11, color: 'var(--mu)', whiteSpace: 'nowrap' }}>{date}</td>
                        <td><button className="abtn" onClick={e => { e.stopPropagation(); setSelected(selected?.id === o.id ? null : o); }}>View</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Order detail panel */}
          {selected && (
            <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 22, position: 'sticky', top: 76, alignSelf: 'start', maxHeight: '85vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 20 }}>Order Detail</div>
                <button onClick={() => setSelected(null)} style={{ background: 'none', border: 'none', color: 'var(--mu)', fontSize: 18, cursor: 'pointer' }}>✕</button>
              </div>

              {/* Order number */}
              <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 16, color: 'var(--o)', fontWeight: 700, marginBottom: 14, background: 'rgba(249,115,22,.08)', border: '1px solid rgba(249,115,22,.2)', borderRadius: 8, padding: '8px 12px' }}>{selected.order_number || selected.id}</div>

              {/* Customer info */}
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 8 }}>Customer</div>
                {[['Name', selected.customer_name], ['Email', selected.customer_email], ['Phone', selected.customer_phone], ['Company', selected.company]].filter(([,v]) => v).map(([l, v]) => (
                  <div key={l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6, gap: 12 }}>
                    <span style={{ color: 'var(--mu)', flexShrink: 0 }}>{l}</span>
                    <span style={{ fontWeight: 600, textAlign: 'right' }}>{v}</span>
                  </div>
                ))}
              </div>

              <div style={{ height: 1, background: 'var(--bd)', margin: '12px 0' }} />

              {/* Order info */}
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 8 }}>Order Info</div>
                <div style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 8, lineHeight: 1.6 }}><strong style={{ color: 'var(--tx)' }}>Items:</strong> {selected.items}</div>
                {[['Delivery', selected.delivery], ['Tracking #', selected.tracking_number], ['Turnaround', taLabel(selected.turnaround)], ['Payment', selected.payment_method], ['Source', selected.source]].filter(([,v]) => v).map(([l, v]) => (
                  <div key={l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 6 }}>
                    <span style={{ color: 'var(--mu)' }}>{l}</span>
                    <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{v}</span>
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>Total</span>
                  <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 26, color: 'var(--o)' }}>${parseFloat(selected.total || 0).toFixed(2)}</span>
                </div>
              </div>

              <div style={{ height: 1, background: 'var(--bd)', margin: '12px 0' }} />

              {/* Proof file (optional) — attach BEFORE clicking "Proof Sent" */}
              <div style={{ marginBottom: 16 }} data-proof={proofTick}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 8 }}>Proof file (optional)</div>
                {ls.raw('nxt_proof_' + selected.id, '') ? (
                  <div style={{ fontSize: 12, lineHeight: 1.7, padding: '8px 10px', border: '1px solid var(--bd)', borderRadius: 8, background: 'var(--s2)' }}>
                    ✓ Proof attached — <a href={ls.raw('nxt_proof_' + selected.id, '')} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--o)' }}>open</a>
                    {' · '}<span style={{ color: 'var(--mu)', cursor: 'pointer', textDecoration: 'underline' }} onClick={() => { ls.setRaw('nxt_proof_' + selected.id, ''); setProofTick(t => t + 1); }}>remove</span>
                    <div style={{ color: 'var(--mu)', fontSize: 11 }}>It will be included as a button when you click “Proof Sent”.</div>
                  </div>
                ) : (
                  <label style={{ display: 'block', fontSize: 12, color: 'var(--mu)', lineHeight: 1.6 }}>
                    Attach the proof (PDF or image, up to 20 MB), then click “Proof Sent”.
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,application/pdf,image/*" disabled={proofBusy}
                      onChange={e => { uploadProof(e.target.files?.[0]); e.target.value = ''; }} style={{ display: 'block', marginTop: 6, fontSize: 12, width: '100%' }} />
                    {proofBusy && <span>Uploading…</span>}
                  </label>
                )}
              </div>

              {proofsFor(selected).length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 8 }}>Proof approval</div>
                  {proofsFor(selected).map(p => (
                    <div key={p.id} style={{ fontSize: 12, lineHeight: 1.6, padding: '8px 10px', border: '1px solid var(--bd)', borderRadius: 8, marginBottom: 6, background: 'var(--s2)' }}>
                      <div><strong>Version {p.version}</strong> · {{ approved: '✓ Approved', changes_requested: '✎ Changes requested', pending: '⏳ Waiting for the customer', superseded: 'Replaced by a newer proof' }[p.status] || p.status}</div>
                      {p.decided_at && <div style={{ color: 'var(--mu)' }}>{p.decided_name ? p.decided_name + ' · ' : ''}{new Date(p.decided_at).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' })}</div>}
                      {p.note && <div style={{ marginTop: 4, padding: '6px 8px', borderLeft: '3px solid var(--o)', background: 'rgba(249,115,22,.07)', whiteSpace: 'pre-wrap' }}>{p.note}</div>}
                      <a href={p.file_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--o)' }}>open proof file</a>
                    </div>
                  ))}
                </div>
              )}

              {/* Update status */}
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--mu)', textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 10 }}>Update Status</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {['Order Received', 'Proof Sent', 'Printing', 'Printed', 'Shipped', 'Delivered', 'Cancelled'].map(s => {
                    const sc = STATUS_COLORS[s];
                    const isActive = selected.status === s;
                    return (
                      <button key={s} onClick={() => updateStatus(selected.id, s, selected)} style={{ padding: '10px 14px', borderRadius: 8, border: `1px solid ${isActive ? sc.border : 'var(--bd)'}`, background: isActive ? sc.bg : 'var(--s2)', color: isActive ? sc.color : 'var(--mu)', fontWeight: isActive ? 700 : 500, fontSize: 13, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif", textAlign: 'left', transition: 'all .15s' }}>
                        {isActive ? '● ' : '○ '}{statusLabel(s, selected.delivery)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quick actions */}
              <div style={{ marginTop: 16, display: 'flex', gap: 8 }}>
                <a href={`mailto:${selected.customer_email}?subject=Your Nexa Customs Order ${selected.order_number}`} style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--bd)', background: 'var(--s2)', color: 'var(--tx)', fontSize: 12, fontWeight: 600, textAlign: 'center', cursor: 'pointer', textDecoration: 'none', display: 'block' }}>✉️ Email</a>
                <button onClick={() => printOrderSheet(selected)} style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--bd)', background: 'var(--s2)', color: 'var(--tx)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" }}>🖨️ Print</button>
                <a href={`tel:${selected.customer_phone}`} style={{ flex: 1, padding: '9px 12px', borderRadius: 8, border: '1px solid var(--bd)', background: 'var(--s2)', color: 'var(--tx)', fontSize: 12, fontWeight: 600, textAlign: 'center', cursor: 'pointer', textDecoration: 'none', display: 'block' }}>📞 Call</a>
              </div>
            </div>
          )}
        </div>
      )}
      <style>{`
        .ord-stats { @media(max-width:640px) { grid-template-columns:1fr 1fr !important; } }
        .ord-layout { @media(max-width:1060px) { grid-template-columns:1fr !important; } }
      `}</style>
    </div>
  );
}


// Text box for a comma-separated list. Keeps exactly what you type (so you can type a comma and a space),
// and only passes the cleaned-up list to the product.
function CommaListInput({ value, onChange, placeholder }) {
  const asText = v => Array.isArray(v) ? v.join(', ') : (v || '');
  const [text, setText] = useState(asText(value));
  const lastSent = useRef(asText(value));
  useEffect(() => {                      // product changed from outside (e.g. the grid's add/remove size)
    const t = asText(value);
    if (t !== lastSent.current) { setText(t); lastSent.current = t; }
  }, [value]);
  function change(e) {
    const raw = e.target.value;
    setText(raw);
    const list = raw.split(',').map(x => x.trim()).filter(Boolean);
    lastSent.current = list.join(', ');
    onChange(list);
  }
  return <input className="ainp" placeholder={placeholder} value={text} onChange={change} onBlur={() => setText(lastSent.current)} />;
}

// ── Label & sticker price grid: one table of prices, sizes down the side, quantities across the top ──────────────
function LabelPriceGrid({ p, upd }) {
  const { prods, showToast } = useApp();
  const [pct, setPct] = useState('');
  const [copyFrom, setCopyFrom] = useState('');
  const [newW, setNewW] = useState('');
  const [newH, setNewH] = useState('');

  const sizeList = Array.isArray(p.lbl_sizes) && p.lbl_sizes.length ? p.lbl_sizes : LABEL_DEFAULT_SIZES;
  const sizes = sizeList.map(s => ({ label: s, ...parseLabelSize(s) })).filter(s => !s.custom);
  const qtys = (p.pricing || []).map(t => Number(t.q)).filter(q => q > 0);
  const grid = p.lbl_grid || {};
  const keyOf = s => labelSizeKey(s.w, s.h);
  const typed = (s, q) => { const v = Number(grid[keyOf(s)]?.[String(q)]); return v > 0 ? v : null; };
  const auto = (s, q) => labelFormulaPrice(p, s.w, s.h, q);
  const shown = (s, q) => typed(s, q) ?? auto(s, q);
  const typedCount = sizes.reduce((n, s) => n + qtys.filter(q => typed(s, q) != null).length, 0);

  function setCell(s, q, val) {
    const g = JSON.parse(JSON.stringify(grid)); const k = keyOf(s); const n = parseFloat(val);
    if (!(n > 0)) { if (g[k]) { delete g[k][String(q)]; if (!Object.keys(g[k]).length) delete g[k]; } }
    else { (g[k] = g[k] || {})[String(q)] = +n.toFixed(2); }
    upd('lbl_grid')(g);
  }
  function addSize() {
    const w = parseFloat(newW), h = parseFloat(newH);
    if (!(w > 0) || !(h > 0)) { showToast('Type a width and a height, e.g. 2 and 3'); return; }
    if (sizeList.some(x => { const q = parseLabelSize(x); return !q.custom && labelSizeKey(q.w, q.h) === labelSizeKey(w, h); })) { showToast('That size is already in the grid'); return; }
    upd('lbl_sizes')([...sizeList, `${+w}" × ${+h}"`]);
    setNewW(''); setNewH(''); showToast(`Added ${+w}" × ${+h}" — remember to Save`);
  }
  function removeSize(s) {
    if (sizeList.length <= 1) { showToast('Keep at least one size'); return; }
    if (!window.confirm(`Remove ${s.label} and its prices from this product?`)) return;
    upd('lbl_sizes')(sizeList.filter(x => x !== s.label));
    const g = JSON.parse(JSON.stringify(grid)); delete g[keyOf(s)]; upd('lbl_grid')(g);
  }
  function fillAll() {
    const g = {};
    sizes.forEach(s => qtys.forEach(q => { const v = shown(s, q); if (v > 0) (g[keyOf(s)] = g[keyOf(s)] || {})[String(q)] = v; }));
    upd('lbl_grid')(g); showToast('Every cell now has a price you can edit');
  }
  function bump() {
    const n = parseFloat(pct);
    if (!Number.isFinite(n) || n === 0 || n <= -90) { showToast('Type a percentage such as 10 or -5'); return; }
    const f = 1 + n / 100;
    const g = {};
    Object.entries(grid).forEach(([k, row]) => { g[k] = {}; Object.entries(row).forEach(([q, v]) => { g[k][q] = +(Number(v) * f).toFixed(2); }); });
    upd('lbl_grid')(g);
    upd('pricing')((p.pricing || []).map(t => ({ ...t, p: +(Number(t.p) * f).toFixed(2) })));   // the formula (custom sizes, empty cells) follows
    setPct(''); showToast(`All prices ${n > 0 ? 'raised' : 'lowered'} by ${Math.abs(n)}%`);
  }
  function copyPrices() {
    const src = prods.find(x => x.id === copyFrom);
    if (!src) { showToast('Choose a product to copy from'); return; }
    const srcQty = new Set((src.pricing || []).map(t => Number(t.q)));
    const g = JSON.parse(JSON.stringify(grid)); let n = 0;
    sizes.forEach(s => qtys.forEach(q => {
      if (!srcQty.has(q)) return;
      const r = labelPrice(src, s.w, s.h, q);
      if (r?.price > 0) { (g[keyOf(s)] = g[keyOf(s)] || {})[String(q)] = r.price; n++; }
    }));
    upd('lbl_grid')(g); showToast(n ? `Copied ${n} prices from ${src.name}` : 'Nothing to copy: the quantities do not match');
  }

  const others = prods.filter(x => x.label_configurator && x.id !== p.id);
  const cellStyle = { width: 92, padding: '6px 8px', fontSize: 12, textAlign: 'right' };

  return (
    <div className="aform-section" style={{ marginBottom: 18 }}>
      <div className="aform-title">🧮 Price Grid — size × quantity</div>
      <div style={{ fontSize: 12, color: 'var(--mu)', lineHeight: 1.6, marginBottom: 12 }}>
        Type the price a customer pays for each size and quantity (before rush/express fees). An empty cell uses the automatic price shown in grey,
        and so do custom sizes a customer types in. Sizes come from the <strong>Sizes</strong> box above and quantities from the <strong>Pricing</strong> tiers below, so add a new size or quantity there and it appears here.
      </div>
      {!sizes.length || !qtys.length ? (
        <div style={{ fontSize: 12, color: '#f87171' }}>Add at least one size (above) and one quantity tier (below) to see the grid.</div>
      ) : (
        <>
          <div style={{ overflowX: 'auto', border: '1px solid var(--bd)', borderRadius: 10 }}>
            <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 120 + qtys.length * 100 }}>
              <thead>
                <tr style={{ background: 'var(--s2)' }}>
                  <th style={{ textAlign: 'left', padding: '8px 12px', fontSize: 11, color: 'var(--mu)' }}>Size</th>
                  {qtys.map(q => <th key={q} style={{ padding: '8px', fontSize: 11, color: 'var(--mu)', textAlign: 'right' }}>{q.toLocaleString()} pcs</th>)}
                </tr>
              </thead>
              <tbody>
                {sizes.map(s => (
                  <tr key={s.label} style={{ borderTop: '1px solid var(--bd)' }}>
                    <td style={{ padding: '6px 12px', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {s.label}
                      <button type="button" title={`Remove ${s.label}`} aria-label={`Remove size ${s.label}`} onClick={() => removeSize(s)}
                        style={{ marginLeft: 8, background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', fontSize: 13, padding: 0 }}>✕</button>
                    </td>
                    {qtys.map(q => {
                      const t = typed(s, q), a = auto(s, q), val = shown(s, q);
                      return (
                        <td key={q} style={{ padding: '4px 6px', textAlign: 'right', verticalAlign: 'top' }}>
                          <input type="number" min="0" step="0.01" className="ainp"
                            style={{ ...cellStyle, borderColor: t != null ? 'var(--o)' : undefined }}
                            aria-label={`${s.label}, ${q} pieces`}
                            value={t ?? ''} placeholder={a != null ? a.toFixed(2) : ''}
                            onChange={e => setCell(s, q, e.target.value)} />
                          <div style={{ fontSize: 10, color: 'var(--mu)', marginTop: 2 }}>{val > 0 ? `$${(val / q).toFixed(3)} ea` : ''}</div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 6 }}>
            {typedCount} of {sizes.length * qtys.length} cells set by you (orange). Remember to press <strong>Save</strong> at the bottom after editing.
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>Add a size:</span>
            <input type="number" min="0" step="0.25" className="ainp" style={{ width: 70, fontSize: 12 }} placeholder="Width" value={newW} onChange={e => setNewW(e.target.value)} aria-label="New size width in inches" />
            <span style={{ color: 'var(--mu)' }}>×</span>
            <input type="number" min="0" step="0.25" className="ainp" style={{ width: 70, fontSize: 12 }} placeholder="Height" value={newH} onChange={e => setNewH(e.target.value)} aria-label="New size height in inches"
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addSize(); } }} />
            <span style={{ color: 'var(--mu)', fontSize: 12 }}>inches</span>
            <button type="button" className="abtn" onClick={addSize}>+ Add size</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12, alignItems: 'center' }}>
            <button type="button" className="abtn" onClick={fillAll}>Fill every cell with the automatic price</button>
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              <input type="number" className="ainp" style={{ width: 80, fontSize: 12 }} placeholder="% e.g. 10" value={pct} onChange={e => setPct(e.target.value)} aria-label="Percent change for all prices" />
              <button type="button" className="abtn" onClick={bump}>Raise / lower all prices</button>
            </span>
            {others.length > 0 && (
              <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <select className="finp" style={{ fontSize: 12, padding: '7px 8px' }} value={copyFrom} onChange={e => setCopyFrom(e.target.value)} aria-label="Copy prices from">
                  <option value="">Copy prices from…</option>
                  {others.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
                <button type="button" className="abtn" onClick={copyPrices}>Copy</button>
              </span>
            )}
            <button type="button" className="abtn" style={{ color: '#f87171' }} onClick={() => { upd('lbl_grid')({}); showToast('Grid cleared — automatic prices are used'); }}>Clear grid</button>
          </div>
        </>
      )}
    </div>
  );
}
