const view = document.getElementById('view');
const headerStatus = document.getElementById('header-status');
const heroHeight = document.getElementById('hero-height');
const heroHashRate = document.getElementById('hero-hash-rate');
const heroDifficulty = document.getElementById('hero-difficulty');
const heroParticipants = document.getElementById('hero-participants');
const heroSupply = document.getElementById('hero-supply');
const heroShielded = document.getElementById('hero-shielded');
const heroBlockTime = document.getElementById('hero-block-time');
const heroBlockDelta = document.getElementById('hero-block-delta');
const heroBlockSample = document.getElementById('hero-block-sample');
const heroChain = document.getElementById('hero-chain');
const heroNode = document.getElementById('hero-node');
const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const searchHint = document.getElementById('search-hint');
const hashPattern = /^[a-fA-F0-9]{64}$/;
const pageSizes = [10, 25, 50, 100];
const pageSizeCookie = 'catescan_page_size=';
const blockTargetSeconds = 25;
const slowBlockSeconds = 120;
const networkLabel = document.body.dataset.network || 'network';
let status = null;
let tipObservedAt = null;
let renderedTip = null;
let routeVersion = 0;
let polling = false;
const pollIntervalMs = 5000;
const chartIntervals = { '1h': ['1m', '5m', '15m'], '1d': ['5m', '15m', '1h'], '1w': ['1h', '4h', '1d'], '1m': ['4h', '1d', '2d'], '6m': ['1d', '2d', '1w'], '1y': ['2d', '1w'], all: ['1w'] };
let chartRange = '1d';
let chartInterval = '5m';
let chartRequest = 0;
let chartTip = null;
let chartUpdated = 0;
let rateChart;
let rateSeries;

function savedPageSize() {
  const entry = document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(pageSizeCookie));
  const size = Number(entry?.slice(pageSizeCookie.length));
  return pageSizes.includes(size) ? size : 10;
}
function savePageSize(size) {
  document.cookie = pageSizeCookie + size + '; Max-Age=31536000; Path=/; SameSite=Lax' +
    (location.protocol === 'https:' ? '; Secure' : '');
}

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
function difficulty(value) {
  const amount = Number(value);
  return value == null || !Number.isFinite(amount) ? '—' : amount.toLocaleString(undefined, { maximumSignificantDigits: 5 });
}
function hashRate(value) {
  const amount = Number(value);
  if (value == null || !Number.isFinite(amount) || amount < 0) return '—';
  const units = [[1e12, 'TSol/s'], [1e9, 'GSol/s'], [1e6, 'MSol/s'], [1e3, 'kSol/s']];
  const unit = units.find(([threshold]) => amount >= threshold);
  return unit ? (amount / unit[0]).toLocaleString(undefined, { maximumSignificantDigits: 3 }) + ' ' + unit[1]
    : number(amount) + ' Sol/s';
}
function setupHashRateChart() {
  const container = document.getElementById('hashrate-chart');
  if (!window.LightweightCharts) {
    document.getElementById('chart-message').textContent = 'Chart library could not load.';
    return;
  }
  rateChart = LightweightCharts.createChart(container, {
    autoSize: true,
    height: 310,
    layout: { background: { type: 'solid', color: '#fffef8' }, textColor: '#62745e', attributionLogo: false },
    grid: { vertLines: { color: '#edf0e6' }, horzLines: { color: '#edf0e6' } },
    rightPriceScale: { borderColor: '#d8dac6' },
    timeScale: { borderColor: '#d8dac6', timeVisible: true, secondsVisible: false },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    localization: { priceFormatter: value => hashRate(value) },
  });
  rateSeries = rateChart.addSeries(LightweightCharts.AreaSeries, {
    lineColor: '#28744b', topColor: 'rgba(48, 132, 76, .32)', bottomColor: 'rgba(48, 132, 76, .015)', lineWidth: 2,
    priceLineVisible: false,
  });
  const selector = document.getElementById('chart-interval');
  function updateIntervals() {
    selector.innerHTML = chartIntervals[chartRange].map(value => '<option value="' + value + '">' + value.toUpperCase() + '</option>').join('');
    if (!chartIntervals[chartRange].includes(chartInterval)) chartInterval = chartIntervals[chartRange][0];
    selector.value = chartInterval;
  }
  document.querySelectorAll('[data-range]').forEach(button => button.addEventListener('click', () => {
    chartRange = button.dataset.range;
    chartInterval = chartIntervals[chartRange][0];
    document.querySelectorAll('[data-range]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    updateIntervals();
    loadHashRateChart();
  }));
  selector.addEventListener('change', () => { chartInterval = selector.value; loadHashRateChart(); });
  updateIntervals();
  loadHashRateChart();
}
async function loadHashRateChart() {
  if (!rateSeries) return;
  const request = ++chartRequest;
  const message = document.getElementById('chart-message');
  message.textContent = 'Loading hash rate history…';
  message.hidden = false;
  try {
    const result = await api('/api/hashrate?range=' + chartRange + '&interval=' + chartInterval);
    if (request !== chartRequest) return;
    const points = result.points.map(point => ({ time: point.time, value: point.value }));
    rateSeries.setData(points);
    rateChart.timeScale().fitContent();
    chartTip = result.tip;
    chartUpdated = Date.now();
    document.getElementById('chart-current').textContent = points.length ? hashRate(points.at(-1).value) : '—';
    message.textContent = points.length < 2 ? 'More blocks are needed to show a trend.' : '';
    message.hidden = points.length >= 2;
  } catch (error) {
    if (request !== chartRequest) return;
    message.textContent = error.message || 'Hash rate history is unavailable.';
  }
}
function cate(value) {
  if (!/^\d+$/.test(String(value ?? ''))) return '—';
  const amount = BigInt(value);
  const whole = amount / 100000000n;
  const fraction = amount % 100000000n;
  const decimal = fraction.toString().padStart(8, '0').replace(/0+$/, '');
  return whole.toLocaleString() + (decimal ? '.' + decimal : '');
}
function signedCate(value) {
  if (!/^-?\d+$/.test(String(value ?? ''))) return '—';
  const amount = BigInt(value);
  return (amount > 0n ? '+' : amount < 0n ? '−' : '') + cate((amount < 0n ? -amount : amount).toString()) + ' CATE';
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
function updateBlockAges() {
  view.querySelectorAll('[data-block-time]').forEach(cell => {
    cell.textContent = since(cell.dataset.blockTime);
  });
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
    tipObservedAt = Number.isFinite(Number(status.tipObservedAt)) && Number(status.tipObservedAt) > 0
      ? Number(status.tipObservedAt) : null;
    const waitingForBlock = tipObservedAt !== null && Date.now() / 1000 - tipObservedAt >= slowBlockSeconds;
    headerStatus.className = waitingForBlock ? 'header-status delayed' : 'header-status online';
    headerStatus.innerHTML = '<span class="status-dot"></span><span>' +
      (waitingForBlock ? 'Node connected · waiting for block' : 'Node connected') + '</span>';
    heroHeight.textContent = number(status.height);
    heroHashRate.textContent = hashRate(status.networkSolps);
    heroDifficulty.textContent = difficulty(status.difficulty);
    heroParticipants.textContent = status.optInActiveWorkers == null ? '—' : number(status.optInActiveWorkers);
    heroSupply.textContent = cate(status.totalSupplyZat) + (status.totalSupplyZat == null ? '' : ' CATE');
    heroShielded.textContent = cate(status.shieldedPoolBalanceZat) + (status.shieldedPoolBalanceZat == null ? '' : ' CATE');
    const average = Number(status.averageBlockSeconds);
    if (status.averageBlockSeconds != null && Number.isFinite(average) && average > 0) {
      const difference = average - blockTargetSeconds;
      const magnitude = Math.abs(difference);
      const percent = magnitude / blockTargetSeconds * 100;
      const sign = difference < 0 ? '−' : difference > 0 ? '+' : '';
      heroBlockTime.textContent = average.toFixed(2) + 's';
      heroBlockDelta.textContent = sign + (magnitude > 0 && magnitude < 0.005 ? '<0.01' : magnitude.toFixed(2)) +
        's (' + sign + (percent > 0 && percent < 0.005 ? '<0.01' : percent.toFixed(2)) + '%)';
      heroBlockSample.textContent = 'Average across the latest ' + number(status.blockTimeSample) + ' block intervals.';
    } else {
      heroBlockTime.textContent = '—';
      heroBlockDelta.textContent = '—';
      heroBlockSample.textContent = 'Waiting for enough valid block timestamps.';
    }
    heroChain.textContent = status.chain;
    heroNode.textContent = status.source || 'Connected';
  } catch (error) {
    status = null;
    tipObservedAt = null;
    headerStatus.className = 'header-status offline';
    headerStatus.innerHTML = '<span class="status-dot"></span><span>Node unavailable</span>';
    heroHeight.textContent = '—';
    heroHashRate.textContent = '—';
    heroDifficulty.textContent = '—';
    heroParticipants.textContent = '—';
    heroSupply.textContent = '—';
    heroShielded.textContent = '—';
    heroBlockTime.textContent = '—';
    heroBlockDelta.textContent = '—';
    heroBlockSample.textContent = 'Based on recent block timestamps.';
    heroChain.textContent = 'Catecash ' + networkLabel;
    heroNode.textContent = error.status === 409 ? 'Wrong network' : 'Offline';
  }
  updateBlockCountdown();
}
function formatDuration(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function updateBlockCountdown() {
  const indicator = document.getElementById('block-countdown');
  if (!indicator) return;
  indicator.classList.remove('delayed');
  if (tipObservedAt === null) {
    indicator.textContent = 'Next block · waiting for node';
    return;
  }
  const remaining = Math.ceil(tipObservedAt + blockTargetSeconds - Date.now() / 1000);
  if (remaining > 0) {
    indicator.textContent = 'Next block · T- ' + formatDuration(Math.min(remaining, blockTargetSeconds));
  } else {
    indicator.classList.add('delayed');
    indicator.textContent = 'Next block · T+ ' + formatDuration(-remaining);
  }
}
function facts(items) {
  return '<div class="fact-grid">' + items.map(([label, value]) => '<div class="fact"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>').join('') + '</div>';
}
function details(rows) {
  return '<div class="detail-card"><dl class="detail-grid">' + rows.map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + value + '</dd>').join('') + '</dl></div>';
}
async function renderHome(page, pageSize, version) {
  const data = await api('/api/blocks?page=' + page + '&size=' + pageSize);
  if (version !== routeVersion) return;
  renderedTip = data.tip;
  const action = '<div class="section-actions"><span class="block-countdown" id="block-countdown" title="25-second target from when this explorer observed the latest block"></span><label for="page-size">Blocks per page</label><select id="page-size">' +
    pageSizes.map(size => '<option value="' + size + '"' + (size === pageSize ? ' selected' : '') + '>' + size + '</option>').join('') +
    '</select></div>';
  let html = section('LIVE CHAIN DATA', 'Latest blocks', 'The most recent blocks reported by the verified Catecash ' + networkLabel + ' node.', action);
  if (!data.blocks.length) {
    html += empty('No blocks yet', 'The node has not reported any blocks.');
  } else {
    html += '<div class="panel"><div class="table-wrap"><table class="data-table"><thead><tr><th>Block</th><th>Hash</th><th>Transactions</th><th>Difficulty</th><th>Block time</th></tr></thead><tbody>' +
      data.blocks.map(block => '<tr><td>' + link('block', block.height, '#' + number(block.height), 'block-height') + '</td><td>' +
      link('block', block.hash, compact(block.hash, 29), 'mono hash-link') + '</td><td>' + number(block.txCount) + '</td><td>' + esc(difficulty(block.difficulty)) + '</td><td aria-live="off" data-block-time="' + esc(block.time) + '" title="' + esc(date(block.time)) + '">' + esc(since(block.time)) + '</td></tr>').join('') +
      '</tbody></table></div><div class="pagination"><button id="newer-button"' + (page === 0 ? ' disabled' : '') + '>Newer</button><span>Page ' + number(page + 1) + '</span><button id="older-button"' + (!data.hasMore ? ' disabled' : '') + '>Older</button></div></div>';
  }
  view.innerHTML = html;
  updateBlockCountdown();
  document.getElementById('newer-button')?.addEventListener('click', () => { location.hash = '#/?page=' + (page - 1); });
  document.getElementById('older-button')?.addEventListener('click', () => { location.hash = '#/?page=' + (page + 1); });
  document.getElementById('page-size')?.addEventListener('change', event => {
    const size = Number(event.target.value);
    if (!pageSizes.includes(size)) return;
    savePageSize(size);
    if (location.hash === '#/?page=0') render();
    else location.hash = '#/?page=0';
  });
}
async function renderBlock(id, version) {
  const block = await api('/api/block/' + encodeURIComponent(id));
  if (version !== routeVersion) return;
  let html = section('BLOCK DETAILS', 'Block #' + number(block.height), 'Public block information from Catecash Zebra.');
  html += facts([['Transactions', number(block.txCount)], ['Confirmations', number(block.confirmations)], ['Difficulty', difficulty(block.difficulty)]]);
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
    ...Object.entries(tx.poolChangesZat ?? {}).map(([pool, change]) => [pool[0].toUpperCase() + pool.slice(1) + ' pool change', esc(signedCate(change))]),
  ]);
  if (Object.keys(tx.poolChangesZat ?? {}).length) html += '<p class="subtle">Pool change shows the public net movement into (+) or out of (−) each shielded pool. Individual shielded payment amounts remain private.</p>';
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
    ['Balance', esc(cate(result.balance)) + ' CATE'],
    ['Total received', esc(cate(result.received)) + ' CATE'],
    ['Activity window', 'Blocks ' + esc(number(result.range.start)) + '–' + esc(number(result.range.end))],
  ]);
  html += '<div class="detail-list"><h3>Recent transaction IDs</h3>' +
    (result.txids.length ? '<div class="chip-list">' + result.txids.map(id => link('tx', id, id, 'mono')).join('') + '</div>' : '<p>No transactions found in this block window.</p>') +
    (result.hasEarlierHistory ? '<p class="subtle">Older activity may exist outside this 10,000-block window.</p>' : '') + '</div>';
  view.innerHTML = html;
}
function renderAbout() {
  view.innerHTML = section('ABOUT CATECASH', 'Reading the chain', 'CateScan is an early read-only explorer for the Catecash ' + networkLabel + '.') +
    '<div class="about-copy"><h3>What you can see</h3><p>Block heights, hashes, timestamps, transaction IDs, and transparent address activity are public chain data. CateScan reads these directly from a verified Catecash Zebra node.</p>' +
    '<h3>What stays private</h3><p>Individual shielded senders, recipients, payment amounts, and memos cannot be recovered from a public explorer. CateScan shows shielded pool totals, net pool changes, and action counts without claiming to know private payment details.</p>' +
    '<h3>Units</h3><p>One CATE contains 100,000,000 catemoto. Catemoto is the smallest on-chain unit.</p>' +
    '<h3>Development status</h3><p>Catecash is still in development. This explorer is configured for the Catecash ' + esc(networkLabel) + ' and requires the expected chain name and genesis hash. Check network identity before using any Catecash service.</p>' +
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
      const params = new URLSearchParams(query);
      const page = Number(params.get('page') ?? 0);
      await renderHome(Number.isSafeInteger(page) && page >= 0 ? page : 0, savedPageSize(), version);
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
async function pollChain() {
  if (polling) return;
  polling = true;
  try {
    const raw = location.hash.slice(1) || '/';
    const [path, query = ''] = raw.split('?');
    await loadStatus();
    if (status && status.height !== chartTip && Date.now() - chartUpdated > 60_000) loadHashRateChart();
    if ((location.hash.slice(1) || '/') !== raw) return;
    if (path === '/' && status && status.height !== renderedTip && !view.querySelector('.loading')) {
      const page = Number(new URLSearchParams(query).get('page') ?? 0);
      const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0;
      await renderHome(safePage, savedPageSize(), ++routeVersion).catch(() => {});
    }
  } finally {
    polling = false;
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
setupHashRateChart();
loadStatus();
render();
setInterval(pollChain, pollIntervalMs);
setInterval(() => {
  updateBlockCountdown();
  updateBlockAges();
}, 1000);
