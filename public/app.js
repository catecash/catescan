const view = document.getElementById('view');
const headerStatus = document.getElementById('header-status');
const heroHeight = document.getElementById('hero-height');
const heroChain = document.getElementById('hero-chain');
const heroNode = document.getElementById('hero-node');
const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const searchHint = document.getElementById('search-hint');
const hashPattern = /^[a-fA-F0-9]{64}$/;
let status = null;
let routeVersion = 0;

function esc(value) {
  return String(value ?? '—').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function compact(value, size = 18) {
  const text = String(value ?? '');
  return text.length > size ? text.slice(0, size) + '…' : text;
}
function number(value) {
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value).toLocaleString();
  return Number.isFinite(Number(value)) ? Number(value).toLocaleString() : '—';
}
function date(value) {
  if (!Number.isFinite(Number(value))) return '—';
  return new Date(Number(value) * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function since(value) {
  const seconds = Math.max(0, Math.floor(Date.now() / 1000 - Number(value)));
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 60) return seconds + 's ago';
  if (seconds < 3600) return Math.floor(seconds / 60) + 'm ago';
  if (seconds < 86400) return Math.floor(seconds / 3600) + 'h ago';
  return Math.floor(seconds / 86400) + 'd ago';
}
function link(kind, id, label, className = '') {
  return '<a class="' + esc(className) + '" href="#/' + kind + '/' + encodeURIComponent(String(id)) + '" title="' + esc(id) + '">' + esc(label) + '</a>';
}
function section(kicker, title, description = '', action = '') {
  return '<div class="section-top"><div><div class="section-kicker">' + esc(kicker) + '</div><h2 class="section-title">' + esc(title) + '</h2>' +
    (description ? '<p class="section-description">' + esc(description) + '</p>' : '') + '</div>' + action + '</div>';
}
function empty(title, message, action = '') {
  return '<div class="empty-state"><div class="empty-icon">✦</div><h3>' + esc(title) + '</h3><p>' + esc(message) + '</p>' + action + '</div>';
}
function errorView(error) {
  const offline = error.status === 503 || error.status === 502;
  const mismatch = error.status === 409;
  return '<div class="error-state"><div class="empty-icon">✦</div><h3>' + (mismatch ? 'Wrong network' : offline ? 'Waiting for the chain' : 'Could not load this record') +
    '</h3><p>' + esc(error.message) + '</p><button class="solid-button" id="retry-button">Try again</button></div>';
}
async function api(path) {
  let response;
  try { response = await fetch(path, { headers: { accept: 'application/json' } }); }
  catch { throw { status: 503, message: 'CateScan cannot reach its server.' }; }
  let data;
  try { data = await response.json(); }
  catch { throw { status: 502, message: 'CateScan received an invalid server response.' }; }
  if (!response.ok) throw { status: response.status, message: data.error || 'Request failed.' };
  return data;
}
async function loadStatus() {
  try {
    status = await api('/api/status');
    headerStatus.className = 'header-status online';
    headerStatus.innerHTML = '<span class="status-dot"></span><span>Node connected</span>';
    heroHeight.textContent = number(status.height);
    heroChain.textContent = status.chain;
    heroNode.textContent = status.source || 'Connected';
  } catch (error) {
    status = null;
    headerStatus.className = 'header-status offline';
    headerStatus.innerHTML = '<span class="status-dot"></span><span>Node unavailable</span>';
    heroHeight.textContent = '—';
    heroChain.textContent = 'Catecash devnet';
    heroNode.textContent = error.status === 409 ? 'Wrong network' : 'Offline';
  }
}
function facts(items) {
  return '<div class="fact-grid">' + items.map(([label, value]) => '<div class="fact"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>').join('') + '</div>';
}
function details(rows) {
  return '<div class="detail-card"><dl class="detail-grid">' + rows.map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + value + '</dd>').join('') + '</dl></div>';
}
async function renderHome(page, version) {
  const data = await api('/api/blocks?page=' + page);
  if (version !== routeVersion) return;
  const action = '<button class="text-button" id="refresh-button">Refresh blocks</button>';
  let html = section('LIVE CHAIN DATA', 'Latest blocks', 'The most recent blocks reported by the verified Catecash devnet node.', action);
  if (!data.blocks.length) {
    html += empty('No blocks yet', 'The node has not reported any blocks.');
  } else {
    html += '<div class="panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>Block</th><th>Hash</th><th>Transactions</th><th>Time</th></tr></thead><tbody>' +
      data.blocks.map(block => '<tr><td>' + link('block', block.height, '#' + number(block.height), 'block-height') + '</td><td>' +
      link('block', block.hash, compact(block.hash, 29), 'mono hash-link') + '</td><td>' + number(block.txCount) + '</td><td title="' + esc(date(block.time)) + '">' + esc(since(block.time)) + '</td></tr>').join('') +
      '</tbody></table></div><div class="pagination"><button id="newer-button"' + (page === 0 ? ' disabled' : '') + '>Newer</button><span>Page ' + number(page + 1) + '</span><button id="older-button"' + (!data.hasMore ? ' disabled' : '') + '>Older</button></div></div>';
  }
  view.innerHTML = html;
  document.getElementById('refresh-button')?.addEventListener('click', () => render());
  document.getElementById('newer-button')?.addEventListener('click', () => { location.hash = '#/?page=' + (page - 1); });
  document.getElementById('older-button')?.addEventListener('click', () => { location.hash = '#/?page=' + (page + 1); });
}
async function renderBlock(id, version) {
  const block = await api('/api/block/' + encodeURIComponent(id));
  if (version !== routeVersion) return;
  let html = section('BLOCK DETAILS', 'Block #' + number(block.height), 'Public block information from Catecash Zebra.');
  html += facts([['Transactions', number(block.txCount)], ['Confirmations', number(block.confirmations)], ['Difficulty', number(block.difficulty)]]);
  html += details([
    ['Block hash', '<span class="mono">' + esc(block.hash) + '</span>'],
    ['Timestamp', esc(date(block.time))],
    ['Previous block', block.previousblockhash ? link('block', block.previousblockhash, compact(block.previousblockhash, 30), 'mono') : '—'],
    ['Next block', block.nextblockhash ? link('block', block.nextblockhash, compact(block.nextblockhash, 30), 'mono') : '—'],
    ['Nonce', esc(block.nonce)],
    ['Bits', esc(block.bits)],
  ]);
  html += '<div class="detail-actions"><a class="outline-button" href="#/">All blocks</a></div>';
  if (block.tx.length) html += '<div class="detail-list"><h3>Transactions in this block</h3><div class="chip-list">' + block.tx.map(id => link('tx', id, id, 'mono')).join('') + '</div></div>';
  view.innerHTML = html;
}
async function renderTx(id, version) {
  const tx = await api('/api/tx/' + encodeURIComponent(id));
  if (version !== routeVersion) return;
  let html = section('TRANSACTION DETAILS', 'Transaction', 'Only public transaction information is shown.');
  html += facts([['Transparent inputs', number(tx.vin.length)], ['Transparent outputs', number(tx.vout.length)], ['Shielded actions', number(tx.shieldedSpends + tx.shieldedOutputs + tx.orchardActions)]]);
  html += details([
    ['Transaction ID', '<span class="mono">' + esc(tx.txid) + '</span>'],
    ['Block', tx.blockhash ? link('block', tx.blockhash, compact(tx.blockhash, 30), 'mono') : 'Unconfirmed'],
    ['Confirmations', esc(number(tx.confirmations))],
    ['Timestamp', esc(date(tx.time))],
    ['Version', esc(tx.version)],
    ['Sapling spends', esc(number(tx.shieldedSpends))],
    ['Sapling outputs', esc(number(tx.shieldedOutputs))],
    ['Orchard actions', esc(number(tx.orchardActions))],
  ]);
  if (tx.vin.length) {
    html += '<div class="detail-list"><h3>Transparent inputs</h3><div class="chip-list">' +
      tx.vin.map(input => input.coinbase ? '<div class="input-output">Coinbase issuance</div>' :
        '<div class="input-output">' + (input.txid ? link('tx', input.txid, compact(input.txid, 32), 'mono') : 'Transparent input') +
        (input.vout === undefined ? '' : ' · Output #' + esc(input.vout)) + '</div>').join('') + '</div></div>';
  }
  if (tx.vout.length) {
    html += '<div class="detail-list"><h3>Transparent outputs</h3><div class="chip-list">' +
      tx.vout.map(output => '<div class="input-output"><strong>Output #' + esc(output.n) + ' · ' + esc(output.value ?? '—') + ' CATE</strong>' +
        (output.scriptPubKey?.addresses?.length ? '<div class="output-addresses">' +
          output.scriptPubKey.addresses.map(address => link('address', address, address, 'mono')).join('') + '</div>' : '') + '</div>').join('') +
      '</div></div>';
  }
  html += '<div class="detail-actions"><a class="outline-button" href="#/">Latest blocks</a></div>';
  view.innerHTML = html;
}
async function renderAddress(id, version) {
  const result = await api('/api/address/' + encodeURIComponent(id));
  if (version !== routeVersion) return;
  let html = section('TRANSPARENT ADDRESS', 'Address', 'Public transparent address activity. Shielded addresses are not searchable.');
  html += details([
    ['Address', '<span class="mono">' + esc(result.address) + '</span>'],
    ['Balance', esc(number(result.balance)) + ' catemoto'],
    ['Total received', esc(number(result.received)) + ' catemoto'],
    ['Activity window', 'Blocks ' + esc(number(result.range.start)) + '–' + esc(number(result.range.end))],
  ]);
  html += '<div class="detail-list"><h3>Recent transaction IDs</h3>' +
    (result.txids.length ? '<div class="chip-list">' + result.txids.map(id => link('tx', id, id, 'mono')).join('') + '</div>' : '<p>No transactions found in this block window.</p>') +
    (result.hasEarlierHistory ? '<p class="subtle">Older activity may exist outside this 10,000-block window.</p>' : '') + '</div>';
  view.innerHTML = html;
}
function renderAbout() {
  view.innerHTML = section('ABOUT CATECASH', 'Reading the chain', 'CateScan is an early read-only explorer for the local Catecash devnet.') +
    '<div class="about-copy"><h3>What you can see</h3><p>Block heights, hashes, timestamps, transaction IDs, and transparent address activity are public chain data. CateScan reads these directly from a verified Catecash Zebra node.</p>' +
    '<h3>What stays private</h3><p>Shielded senders, recipients, amounts, and memos cannot be recovered from a public explorer. CateScan shows counts of shielded actions without claiming to know their private details.</p>' +
    '<h3>Units</h3><p>One CATE contains 100,000,000 catemoto. Catemoto is the smallest on-chain unit.</p>' +
    '<h3>Development status</h3><p>Catecash is still in development. This explorer is configured for the Catecash devnet and requires the expected chain name and genesis hash. A public testnet and mainnet need their own independently verified identity and node infrastructure.</p>' +
    '<p><a class="link" href="https://github.com/catecash/catescan">View CateScan source</a></p></div>';
}
async function render() {
  const version = ++routeVersion;
  const raw = location.hash.slice(1) || '/';
  const [path, query = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  view.innerHTML = '<div class="loading">Loading chain data…</div>';
  try {
    if (!parts.length) {
      const page = Number(new URLSearchParams(query).get('page') ?? 0);
      await renderHome(Number.isSafeInteger(page) && page >= 0 ? page : 0, version);
    } else if (parts[0] === 'about' && parts.length === 1) renderAbout();
    else if (parts.length === 2 && ['block', 'tx', 'address'].includes(parts[0])) {
      const id = decodeURIComponent(parts[1]);
      if (parts[0] === 'block') await renderBlock(id, version);
      if (parts[0] === 'tx') await renderTx(id, version);
      if (parts[0] === 'address') await renderAddress(id, version);
    } else view.innerHTML = empty('Page not found', 'Check the URL and try again.', '<a class="outline-button" href="#/">Go to blocks</a>');
  } catch (error) {
    if (version !== routeVersion) return;
    view.innerHTML = errorView(error);
    document.getElementById('retry-button')?.addEventListener('click', () => { loadStatus(); render(); });
  }
}
searchForm.addEventListener('submit', async event => {
  event.preventDefault();
  const value = searchInput.value.trim();
  searchHint.classList.remove('error');
  if (!value) {
    searchHint.textContent = 'Enter a block height, hash, transaction ID, or transparent address.';
    searchHint.classList.add('error');
    return;
  }
  if (/^\d+$/.test(value)) { location.hash = '#/block/' + encodeURIComponent(value); return; }
  if (hashPattern.test(value)) {
    searchHint.textContent = 'Searching block and transaction records…';
    try {
      await api('/api/block/' + value);
      location.hash = '#/block/' + value;
    } catch (error) {
      if (error.status !== 404) { searchHint.textContent = error.message; searchHint.classList.add('error'); return; }
      try { await api('/api/tx/' + value); location.hash = '#/tx/' + value; }
      catch (txError) { searchHint.textContent = txError.message; searchHint.classList.add('error'); }
    }
    return;
  }
  if (/^[A-Za-z0-9]{20,150}$/.test(value)) { location.hash = '#/address/' + encodeURIComponent(value); return; }
  searchHint.textContent = 'Enter a block height, 64-character hash, or transparent address.';
  searchHint.classList.add('error');
});
window.addEventListener('hashchange', render);
loadStatus();
render();
setInterval(loadStatus, 30000);
