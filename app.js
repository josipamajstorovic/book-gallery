// Book gallery: reads books.json, adds books from the form (kept in this browser),
// and looks up details and covers from Google Books and Open Library.
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const web = u => /^https?:\/\//i.test(u || '') ? u : '';
const STATUSES = ['Not owned', 'Owned'];
const COLORS = [['#d93a22','#fff'],['#2433d6','#fff'],['#f2c230','#17120f'],['#17120f','#f3eee9'],['#f08bb0','#17120f'],['#6b3fa0','#fff'],['#e8e1d6','#17120f'],['#0f6e8c','#fff'],['#ff7a3d','#17120f'],['#7a1f2b','#fbe9d8']];
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

// ---- storage (this browser only) ----
const KEY = { added: 'bookgallery.added', meta: 'bookgallery.meta.v2', status: 'bookgallery.status', removed: 'bookgallery.removed', edits: 'bookgallery.edits' };
const FIELDS = ['title', 'subtitle', 'author', 'publisher', 'year', 'pages', 'format', 'price', 'isbn', 'genres', 'cover', 'description', 'notes'];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let repo = [];                       // entries from books.json
let shops = [];                      // websites I browse (entries with "shop": true)
let added = load(KEY.added, []);     // entries added with the form
let meta = load(KEY.meta, {});       // looked-up details, by url
let statusOf = load(KEY.status, {}); // status changes, by url
let removed = load(KEY.removed, []); // repo books hidden in this browser
let edits = load(KEY.edits, {});     // details filled in with the form, by url
let filter = 'All', q = '', openUrl = null, armDel = false;
const busy = new Set();

const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 4200); };

// The book's own fields: books.json (or the added entry), with details filled in here on top.
const own = url => ({ ...([...repo, ...added].find(x => x.url === url) || {}), ...(edits[url] || {}) });

// One merged record per book: its own fields win over looked-up ones.
function books() {
  const seen = new Set(), out = [];
  for (const [i, x] of [...repo.map((e, i) => [i, { ...e, fromRepo: true }]), ...added.map((e, i) => [repo.length + i, e])]) {
    if (!x.url || seen.has(x.url) || (x.fromRepo && removed.includes(x.url))) continue;
    seen.add(x.url);
    const e = { ...x, ...(edits[x.url] || {}) };
    // A book filled in by hand (title and cover) is never mixed with looked-up data.
    const m = curated(e) ? {} : meta[e.url] || {};
    const pick = k => (e[k] !== undefined && e[k] !== '' ? e[k] : m[k]);
    out.push({
      url: e.url, order: i, fromRepo: !!e.fromRepo, notes: e.notes || '',
      status: (statusOf[e.url] || e.status) === 'Owned' ? 'Owned' : 'Not owned',
      title: pick('title') || slugTitle(e.url) || 'Untitled',
      subtitle: pick('subtitle'), author: pick('author'), year: pick('year'), publisher: pick('publisher'),
      pages: pick('pages'), format: e.format, price: e.price, isbn: pick('isbn') || isbnFromUrl(e.url), genres: pick('genres') || [],
      description: pick('description'), cover: e.cover || m.cover, cover2: m.cover2, links: m.links || [],
      site: siteName(e.url), looked: curated(e) || !!meta[e.url], curated: curated(e), added: e.added
    });
  }
  return out.sort((a, b) => b.order - a.order); // newest first
}

function curated(e) { return !!(e.title && e.cover) || e.lookup === false; }

// ---- reading a link ----
// A search result counts only if most words searched for appear in its title, subtitle or author.
const words = s => (String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || []);
const STOP = new Set(['the','and','for','with','book','books','edition','hardcover','paperback','softcover','new','von','und','der','die','das']);
function matches(m, q) {
  const want = words(q).filter(w => w.length > 2 && !STOP.has(w));
  if (!want.length) return true;
  const have = words([m.title, m.subtitle, m.author].join(' '));
  const hit = w => have.some(h => h === w || h.replace(/s$/, '') === w.replace(/s$/, ''));
  return want.filter(hit).length / want.length >= 0.8;
}
function siteName(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } }
function isbnFromUrl(u) {
  const s = decodeURIComponent(u || '');
  const m13 = s.match(/97[89][-\s]?(?:\d[-\s]?){9}\d/);
  if (m13) return m13[0].replace(/[-\s]/g, '');
  const m10 = s.match(/(?:\/dp\/|\/gp\/product\/|\/isbn\/|isbn[=:])(\d{9}[\dXx])\b/i);
  return m10 ? m10[1].toUpperCase() : '';
}
function slugTitle(raw) {
  let u; try { u = new URL(raw); } catch { return ''; }
  const segs = u.pathname.split('/').map(s => { try { return decodeURIComponent(s); } catch { return s; } })
    .filter(s => /[a-z]{3}/i.test(s) && !/^(book|books|show|dp|gp|product|products|item|items|en|works|work|edition|editions|isbn|ebook|paperback|hardcover|p|title|titles)$/i.test(s));
  let s = segs.sort((a, b) => b.length - a.length)[0] || '';
  s = s.replace(/\.(html?|php|aspx?)$/i, '').replace(/^\d+[.\-_]?/, '').replace(/[-_+.]+/g, ' ').replace(/\b\d{5,}\b/g, '').replace(/\s+/g, ' ').trim();
  return s ? s.replace(/\b\w/g, c => c.toUpperCase()) : '';
}

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function googleBooks(q) {
  const d = await getJSON(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=1&printType=books`);
  const v = d.items?.[0]?.volumeInfo; if (!v) return null;
  const ids = v.industryIdentifiers || [];
  const isbn = (ids.find(x => x.type === 'ISBN_13') || ids.find(x => x.type === 'ISBN_10'))?.identifier || '';
  const thumb = (v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '').replace(/^http:/, 'https:').replace('&edge=curl', '');
  return {
    title: v.title, subtitle: v.subtitle || '', author: (v.authors || []).join(', '), year: (v.publishedDate || '').slice(0, 4),
    publisher: v.publisher || '', pages: v.pageCount ? String(v.pageCount) : '', isbn, genres: (v.categories || []).slice(0, 4),
    description: v.description || '', language: v.language || '',
    cover: isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false` : thumb, cover2: thumb,
    links: v.infoLink ? [{ title: 'Google Books', url: v.infoLink.replace(/^http:/, 'https:') }] : []
  };
}
async function openLibrary(q) {
  const d = await getJSON(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=1&fields=key,title,subtitle,author_name,first_publish_year,isbn,cover_i,subject,number_of_pages_median,publisher`);
  const w = d.docs?.[0]; if (!w) return null;
  let description = '';
  try { const wk = await getJSON(`https://openlibrary.org${w.key}.json`); description = typeof wk.description === 'string' ? wk.description : wk.description?.value || ''; } catch {}
  return {
    title: w.title, subtitle: w.subtitle || '', author: (w.author_name || []).slice(0, 3).join(', '), year: w.first_publish_year ? String(w.first_publish_year) : '',
    publisher: w.publisher?.[0] || '', pages: w.number_of_pages_median ? String(w.number_of_pages_median) : '', isbn: w.isbn?.find(i => i.length === 13) || w.isbn?.[0] || '',
    genres: (w.subject || []).filter(s => s.length < 30 && !/[:=]/.test(s)).slice(0, 4),
    description: description.replace(/\(\[source\].*$/s, '').replace(/-{3,}[\s\S]*$/, '').replace(/\*+/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim(),
    cover: w.cover_i ? `https://covers.openlibrary.org/b/id/${w.cover_i}-L.jpg` : '',
    links: [{ title: 'Open Library', url: `https://openlibrary.org${w.key}` }]
  };
}
async function lookup(b, hint) {
  if (busy.has(b.url)) return;
  busy.add(b.url); render();
  const isbn = b.isbn || isbnFromUrl(b.url);
  const entry = own(b.url);
  const q = [entry.title, entry.author].filter(Boolean).join(' ') || hint || entry.hint || slugTitle(b.url);
  const tries = [
    isbn && (() => openLibrary('isbn:' + isbn)), isbn && (() => googleBooks('isbn:' + isbn)),
    q && (async () => { const r = await openLibrary(q); return r && matches(r, q) ? r : null; }),
    q && (async () => { const r = await googleBooks(q); return r && matches(r, q) ? r : null; })
  ].filter(Boolean);
  let m = null;
  for (const t of tries) { try { m = await t(); } catch {} if (m) break; }
  busy.delete(b.url);
  meta[b.url] = m || { notFound: true };
  store(KEY.meta, meta);
  render();
  return m;
}
async function lookupMissing() {
  const todo = books().filter(b => !b.looked);
  const run = async () => { while (todo.length) await lookup(todo.shift()); };
  await Promise.all([run(), run()]);
}

// ---- drawing ----
function cover(b) {
  const h = hash(b.title), [c, f] = COLORS[h % COLORS.length];
  const imgs = b.cover ? `<img src="${esc(b.cover)}" data-alt="${esc(b.cover2 || '')}" alt="" loading="lazy">` : '';
  return `<div class="cov${busy.has(b.url) ? ' busy' : ''}"><div class="gen p${(h >> 4) % 4}" style="--c:${c};--f:${f}"><span class="gt">${esc(b.title)}</span><span class="ga">${esc(b.author)}</span></div>${imgs}</div>`;
}
// A cover that fails to load falls back to the second image, then to the drawn cover.
document.addEventListener('error', e => {
  const i = e.target; if (i.tagName !== 'IMG') return;
  if (i.dataset.alt) { i.src = i.dataset.alt; i.dataset.alt = ''; } else i.remove();
}, true);
// Open Library returns a 1px image for some missing covers.
document.addEventListener('load', e => { const i = e.target; if (i.tagName === 'IMG' && i.naturalWidth < 10) i.dispatchEvent(new Event('error')); }, true);

function render() {
  const all = books();
  const n = s => all.filter(b => s === 'All' || b.status === s).length;
  $('#chips').innerHTML = ['All', 'Owned'].map(s => `<button class="chip" data-f="${s}" aria-pressed="${s === filter}">${s}<b>${n(s)}</b></button>`).join('');
  $('#count').textContent = all.length ? `${all.length} book${all.length > 1 ? 's' : ''} I want to remember, and where I found them.` : 'Books I want to remember, and where I found them.';
  const w = q.toLowerCase();
  const list = all.filter(b => (filter === 'All' || b.status === filter) && (!w || [b.title, b.subtitle, b.author, b.genres.join(' '), b.notes].join(' ').toLowerCase().includes(w)));
  $('#grid').innerHTML = !all.length
    ? `<div class="empty"><h2>The wall is empty</h2><p>Paste a link to a book above, or add links to <code>books.json</code>.</p></div>`
    : list.length ? list.map(b => `<button class="book" data-url="${esc(b.url)}">${cover(b)}<span class="t">${esc(b.title)}</span><span class="a">${esc(b.author || b.site)}</span></button>`).join('')
    : '<p class="muted">No books match.</p>';
  const local = added.filter(e => !repo.some(r => r.url === e.url)).length;
  const nEdits = Object.keys(edits).length;
  const changed = local || nEdits || removed.length || Object.keys(statusOf).length;
  $('#localNote').textContent = changed
    ? `${local ? `${local} book${local > 1 ? 's were' : ' was'} added in this browser only. ` : ''}${nEdits ? `${nEdits} book${nEdits > 1 ? 's have' : ' has'} details filled in here. ` : ''}Changes made here are saved in this browser. To keep them on GitHub, copy the list and paste it into books.json.`
    : 'The books on this page come from books.json in the GitHub repository.';
  $('#copyJson').hidden = !changed;
  $('#forgetLocal').hidden = !changed;
  if (openUrl && $('#dlg').open) showDetail(openUrl, true);
}

function showDetail(url, keep) {
  const b = books().find(x => x.url === url); if (!b) { $('#dlg').close(); return; }
  openUrl = url; if (!keep) armDel = false;
  const m = [b.year, b.publisher, b.pages && `${b.pages} pages`, b.format, b.price, b.isbn && `ISBN ${b.isbn}`].filter(Boolean);
  const link = web(b.url);
  const isBusy = busy.has(b.url), nf = meta[b.url]?.notFound;
  $('#dlg').innerHTML = `<button class="x" id="dx" aria-label="Close">×</button><div class="det">
    <div>${cover(b)}</div>
    <div>
      <h2>${esc(b.title)}</h2>
      ${b.subtitle ? `<p class="sub">${esc(b.subtitle)}</p>` : ''}
      ${b.author ? `<p class="by">${esc(b.author)}</p>` : ''}
      ${m.length ? `<ul class="meta">${m.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${b.genres.length ? `<div class="tags">${b.genres.map(g => `<span>${esc(g)}</span>`).join('')}</div>` : ''}
      <p class="desc${b.description ? '' : ' muted'}">${isBusy ? 'Looking up this book…' : b.description ? esc(b.description) : nf ? 'No details were found online for this book. Use “Fill in details” to add the cover and description from the shop page.' : 'No summary yet. Use “Edit details” to add one.'}</p>
      ${b.notes ? `<div class="notes">${esc(b.notes)}</div>` : ''}
      <div class="src"><small>Where it comes from · ${esc(b.site)}</small>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open the original link ↗</a><small style="margin-top:4px;overflow-wrap:anywhere">${esc(b.url)}</small>` : esc(b.url)}</div>
      ${b.links.length ? `<p class="found">Details from ${b.links.map(l => `<a href="${esc(web(l.url))}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a>`).join(', ')}</p>` : ''}
      <div class="acts">
        <select id="dstatus" aria-label="Owned or not">${STATUSES.map(s => `<option${s === b.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
        <button class="btn${nf && !b.curated ? '' : ' ghost'}" id="dedit">${nf && !b.curated ? 'Fill in details' : 'Edit details'}</button>
        ${b.curated ? '' : '<button class="btn ghost" id="dlook">Look up again</button>'}
        <button class="btn warn" id="ddel">${armDel ? 'Click again to remove' : 'Remove'}</button>
      </div>
    </div></div>`;
  if (!$('#dlg').open) $('#dlg').showModal();
}

// ---- events ----
$('#add').addEventListener('submit', async e => {
  e.preventDefault();
  const raw = $('#url').value.trim(), hint = $('#hintTitle').value.trim();
  try { new URL(raw); } catch { $('#hint').textContent = 'That doesn’t look like a link. It should start with https://'; return; }
  if (books().some(b => b.url === raw)) { $('#hint').textContent = 'That link is already on the wall.'; showDetail(raw); return; }
  removed = removed.filter(u => u !== raw); store(KEY.removed, removed);
  added.push({ url: raw, hint, added: new Date().toISOString().slice(0, 10) }); store(KEY.added, added);
  $('#url').value = ''; $('#hintTitle').value = '';
  $('#hint').textContent = 'The title, author, cover and summary are looked up from the link automatically.';
  render();
  const m = await lookup(books().find(b => b.url === raw), hint);
  if (m) toast(`Added “${m.title}”.`);
  else openEdit(raw, 'This book couldn’t be found automatically. Fill in what you’d like to keep: the cover image address and the description are the most useful.');
});

// ---- fill-in form ----
let editUrl = null;
const fv = k => $('#f-' + k);
function preview() {
  const u = fv('cover').value.trim();
  const b = { url: editUrl, title: fv('title').value.trim() || 'Untitled', author: fv('author').value.trim(), cover: web(u) };
  $('#prev').innerHTML = cover(b) + (u && !web(u) ? '<p class="bad">The address should start with https://</p>' : '');
  const img = $('#prev img');
  if (img) img.addEventListener('error', () => { $('#prev').insertAdjacentHTML('beforeend', '<p class="bad">This address didn’t load as an image. Copy the image address, not the page address.</p>'); });
}
function openEdit(url, msg) {
  const b = books().find(x => x.url === url); if (!b) return;
  editUrl = url;
  $('#edh').textContent = msg ? 'Fill in details' : 'Edit details';
  $('#edmsg').hidden = !msg; $('#edmsg').textContent = msg || '';
  for (const k of FIELDS) fv(k).value = k === 'genres' ? (b.genres || []).join(', ') : b[k] || '';
  $('#edopen').href = web(b.url) || '#';
  if ($('#dlg').open) $('#dlg').close();
  preview();
  $('#edit').showModal();
}
$('#edform').addEventListener('input', e => { if (['f-cover', 'f-title', 'f-author'].includes(e.target.id)) preview(); });
$('#edcancel').addEventListener('click', () => $('#edit').close());
$('#edform').addEventListener('submit', e => {
  e.preventDefault();
  const o = {};
  for (const k of FIELDS) {
    const v = fv(k).value.trim();
    o[k] = k === 'genres' ? v.split(',').map(s => s.trim()).filter(Boolean) : k === 'cover' ? web(v) : v;
  }
  edits[editUrl] = o; store(KEY.edits, edits);
  $('#edit').close(); render(); toast(`Saved “${o.title}”.`);
  showDetail(editUrl);
});
$('#chips').addEventListener('click', e => { const c = e.target.closest('[data-f]'); if (c) { filter = c.dataset.f; render(); } });
$('#q').addEventListener('input', e => { q = e.target.value; render(); });
$('#grid').addEventListener('click', e => { const c = e.target.closest('.book'); if (c) showDetail(c.dataset.url); });
$('#dlg').addEventListener('click', async e => {
  const t = e.target;
  if (t === $('#dlg') || t.id === 'dx') { $('#dlg').close(); return; }
  const b = books().find(x => x.url === openUrl); if (!b) return;
  if (t.id === 'dedit') openEdit(b.url);
  if (t.id === 'dlook') { delete meta[b.url]; store(KEY.meta, meta); await lookup(b); }
  if (t.id === 'ddel') {
    if (!armDel) { armDel = true; showDetail(b.url, true); return; }
    added = added.filter(x => x.url !== b.url); store(KEY.added, added);
    delete edits[b.url]; store(KEY.edits, edits);
    if (b.fromRepo) { removed.push(b.url); store(KEY.removed, removed); }
    $('#dlg').close(); render(); toast(`Removed “${b.title}”.`);
  }
});
$('#dlg').addEventListener('change', e => {
  if (e.target.id !== 'dstatus') return;
  statusOf[openUrl] = e.target.value; store(KEY.status, statusOf); render();
});
$('#dlg').addEventListener('close', () => { openUrl = null; armDel = false; });

// Drop everything saved only in this browser, so the page shows exactly books.json again.
let armForget = false;
$('#forgetLocal').addEventListener('click', () => {
  if (!armForget) { armForget = true; $('#forgetLocal').textContent = 'Click again: first copy the list if anything is new'; return; }
  for (const k of [KEY.added, KEY.edits, KEY.status, KEY.removed]) { try { localStorage.removeItem(k); } catch {} }
  added = []; edits = {}; statusOf = {}; removed = []; armForget = false;
  $('#forgetLocal').textContent = 'Clear browser-only changes';
  render(); toast('Browser-only changes cleared. The page now shows the shared list.');
});

// The full list in books.json format, to paste into the repository.
$('#copyJson').addEventListener('click', async () => {
  const list = books().sort((a, b) => a.order - b.order).map(b => {
    const e = own(b.url);
    const o = { url: b.url };
    for (const k of FIELDS) if (Array.isArray(e[k]) ? e[k].length : e[k]) o[k] = e[k];
    if (e.lookup === false) o.lookup = false;
    if (!e.title && e.hint) o.title = e.hint;
    o.status = b.status;
    if (e.added) o.added = e.added;
    return o;
  });
  const text = JSON.stringify([...list, ...shops], null, 2) + '\n';
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it over the contents of books.json and commit.'); }
  catch { toast('Copy failed; your browser blocked the clipboard.'); }
});

// ---- private list: books.enc.json is decrypted here with the password (see tools/lock.py) ----
const KEYSTORE = 'bookgallery.key';
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const tob64 = b => btoa(String.fromCharCode(...b));
async function deriveBits(pw, enc) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(enc.salt), iterations: enc.iter, hash: 'SHA-256' }, k, 512));
}
async function decrypt(enc, bits) {
  const iv = unb64(enc.iv), ct = unb64(enc.ct), signed = new Uint8Array(iv.length + ct.length);
  signed.set(iv); signed.set(ct, iv.length);
  const mk = await crypto.subtle.importKey('raw', bits.slice(32), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify('HMAC', mk, unb64(enc.mac), signed))) throw new Error('wrong password');
  const ek = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-CBC', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, ek, ct)));
}
function start(list) {
  repo = Array.isArray(list) ? list.filter(e => e && e.url && !e.shop) : [];
  shops = Array.isArray(list) ? list.filter(e => e && e.url && e.shop) : [];
  $('#shoplist').innerHTML = shops.map(s => `<a class="chip" href="${esc(web(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.name || new URL(s.url).hostname.replace(/^www\./, ''))} ↗</a>`).join('');
  $('#shops').hidden = !shops.length;
  document.body.classList.remove('locked'); $('#lock').hidden = true;
  render(); lookupMissing();
}
function showLock(enc, msg) {
  document.body.classList.add('locked'); $('#lock').hidden = false; $('#lockBtn').hidden = true;
  $('#grid').innerHTML = '';
  $('#lockMsg').textContent = msg || '';
  $('#lock').onsubmit = async e => {
    e.preventDefault();
    $('#unlockBtn').disabled = true; $('#lockMsg').textContent = 'Unlocking…';
    try {
      const bits = await deriveBits($('#pw').value, enc);
      const list = await decrypt(enc, bits);
      if ($('#remember').checked) store(KEYSTORE, { salt: enc.salt, bits: tob64(bits) });
      $('#pw').value = '';
      $('#lockBtn').hidden = false;
      start(list);
    } catch { $('#lockMsg').textContent = 'That password doesn’t match. Try again.'; }
    $('#unlockBtn').disabled = false;
  };
  $('#pw').focus();
}
$('#lockBtn').addEventListener('click', () => { try { localStorage.removeItem(KEYSTORE); } catch {} location.reload(); });

// ---- start ----
(async () => {
  let enc = null;
  try { const r = await fetch('books.enc.json', { cache: 'no-cache' }); if (r.ok) enc = await r.json(); } catch {}
  if (!enc) { // no encrypted list (e.g. working locally without it): use the readable one
    let list = [];
    try { const r = await fetch('books.json', { cache: 'no-cache' }); if (r.ok) list = await r.json(); } catch {}
    return start(list);
  }
  if (!crypto?.subtle) return showLock(enc, 'This browser can’t unlock the gallery here. Open it over https or from localhost.');
  const saved = load(KEYSTORE, null);
  if (saved && saved.salt === enc.salt) {
    try { const list = await decrypt(enc, unb64(saved.bits)); $('#lockBtn').hidden = false; return start(list); } catch {}
  }
  showLock(enc, saved ? 'The password has changed. Enter the new one.' : '');
})();
}
