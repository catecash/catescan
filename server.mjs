import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const DEVNET_GENESIS = '6b9c4d783359202111571c123309b2c0511d1bf9036f74dee4921f04e1f0a9cf';
const HASH = /^[a-fA-F0-9]{64}$/;
const HEIGHT = /^(0|[1-9]\d{0,9})$/;
const ADDRESS = /^[A-Za-z0-9]{20,150}$/;
const PAGE_SIZES = new Set([10, 25, 50, 100]);
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
]);

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createApp(options = {}) {
  const rpcUrl = options.rpcUrl ?? process.env.CATESCAN_RPC_URL ?? 'http://127.0.0.1:34342/';
  const rpcUser = options.rpcUser ?? process.env.CATESCAN_RPC_USER;
  const rpcPassword = options.rpcPassword ?? process.env.CATESCAN_RPC_PASSWORD;
  const rpcCookieFile = options.rpcCookieFile ?? process.env.CATESCAN_RPC_COOKIE_FILE;
  const expectedChain = options.expectedChain ?? process.env.CATESCAN_EXPECTED_CHAIN ?? 'catecash-devnet';
  const expectedGenesis = (options.expectedGenesis ?? process.env.CATESCAN_EXPECTED_GENESIS ?? DEVNET_GENESIS).toLowerCase();
  const networkLabel = expectedChain === 'catecash-mainnet' ? 'mainnet candidate' : expectedChain === 'catecash-testnet' ? 'testnet' : expectedChain === 'catecash-devnet' ? 'devnet' : 'network';
  const nodeSource = options.nodeSource ?? process.env.CATESCAN_NODE_SOURCE ?? 'Local Zebra';
  const fetchImpl = options.fetchImpl ?? fetch;
  let verifiedUntil = 0;
  let latestInfo = null;

  async function rpc(method, params = []) {
    const headers = { 'content-type': 'application/json' };
    if (rpcCookieFile) {
      let cookie;
      try { cookie = (await readFile(rpcCookieFile, 'utf8')).trim(); }
      catch { throw new ApiError(503, 'Catecash node RPC credentials are unavailable.'); }
      if (!/^[^:\s]+:.+$/.test(cookie)) throw new ApiError(503, 'Catecash node RPC credentials are invalid.');
      headers.authorization = 'Basic ' + Buffer.from(cookie).toString('base64');
    } else if (rpcUser || rpcPassword) {
      headers.authorization = 'Basic ' + Buffer.from((rpcUser ?? '') + ':' + (rpcPassword ?? '')).toString('base64');
    }
    let response;
    try {
      response = await fetchImpl(rpcUrl, {
        method: 'POST', headers,
        body: JSON.stringify({ jsonrpc: '2.0', id: 'catescan', method, params }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new ApiError(503, 'Catecash node is offline or unavailable.');
    }
    if (!response.ok) throw new ApiError(503, 'Catecash node returned HTTP ' + response.status + '.');
    let body;
    try {
      // JSON.parse rounds large atomic-unit integers. Preserve address balances as
      // decimal strings before parsing the node response.
      const raw = await response.text();
      body = JSON.parse(raw.replace(/"(balance|received)"\s*:\s*(\d+)/g, '"$1":"$2"'));
    }
    catch { throw new ApiError(502, 'Catecash node returned an invalid response.'); }
    if (body.error) {
      const notFound = [-5, -8].includes(body.error.code);
      throw new ApiError(notFound ? 404 : 502, notFound ? 'No matching chain record was found.' : 'Catecash node could not complete the request.');
    }
    return body.result;
  }

  async function verifyNode() {
    if (Date.now() < verifiedUntil && latestInfo) return latestInfo;
    const [info, genesis] = await Promise.all([rpc('getblockchaininfo'), rpc('getblockhash', [0])]);
    if (info?.chain !== expectedChain || String(genesis).toLowerCase() !== expectedGenesis) {
      verifiedUntil = 0;
      throw new ApiError(409, 'Connected node is not the configured Catecash network. Check its chain and genesis.');
    }
    latestInfo = info;
    verifiedUntil = Date.now() + 15_000;
    return info;
  }

  function blockSummary(block) {
    return {
      hash: block.hash, height: block.height, time: block.time,
      previousblockhash: block.previousblockhash, nextblockhash: block.nextblockhash,
      confirmations: block.confirmations, difficulty: block.difficulty,
      bits: block.bits, nonce: block.nonce, size: block.size,
      tx: Array.isArray(block.tx) ? block.tx.map(tx => typeof tx === 'string' ? tx : tx.txid) : [],
      txCount: block.nTx ?? block.tx?.length ?? 0,
      trees: block.trees ?? null,
    };
  }

  async function route(path, query) {
    if (path === '/api/status') {
      await verifyNode();
      const info = await rpc('getblockchaininfo');
      if (info?.chain !== expectedChain) throw new ApiError(409, 'Connected node is not the configured Catecash network. Check its chain and genesis.');
      const [tip, networkSolps] = await Promise.all([
        rpc('getblock', [info.bestblockhash, 1]),
        rpc('getnetworksolps', [120, info.blocks]).catch(() => null),
      ]);
      const sampleBlocks = Math.min(120, Number(info.blocks));
      const earlier = sampleBlocks > 0
        ? await rpc('getblock', [String(info.blocks - sampleBlocks), 1]).catch(() => null)
        : null;
      const elapsed = Number(tip.time) - Number(earlier?.time);
      const averageBlockSeconds = earlier && Number.isFinite(elapsed) && elapsed > 0
        ? elapsed / sampleBlocks : null;
      const supply = info.chainSupply?.chainValueZat;
      return { connected: true, chain: info.chain, genesisHash: expectedGenesis, source: nodeSource, height: info.blocks, headers: info.headers, bestBlockHash: info.bestblockhash, latestBlockTime: tip.time, difficulty: tip.difficulty ?? null, networkSolps, totalSupplyZat: typeof supply === 'string' && /^\d+$/.test(supply) ? supply : null, averageBlockSeconds, blockTimeSample: averageBlockSeconds === null ? 0 : sampleBlocks, verificationProgress: info.verificationprogress };
    }
    await verifyNode();
    if (path === '/api/blocks') {
      const page = Number(query.get('page') ?? 0);
      if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new ApiError(400, 'Invalid page.');
      const pageSize = Number(query.get('size') ?? 10);
      if (!PAGE_SIZES.has(pageSize)) throw new ApiError(400, 'Invalid page size.');
      const info = await rpc('getblockchaininfo');
      const tip = Number(info.blocks);
      if (!Number.isSafeInteger(tip) || tip < 0) throw new ApiError(502, 'Node returned an invalid chain height.');
      const start = tip - page * pageSize;
      const heights = Array.from({ length: Math.max(0, Math.min(pageSize, start + 1)) }, (_, i) => start - i);
      const blocks = [];
      for (let i = 0; i < heights.length; i += 10) {
        blocks.push(...await Promise.all(heights.slice(i, i + 10).map(async height => blockSummary(await rpc('getblock', [String(height), 1])))));
      }
      return { blocks, tip, page, pageSize, hasMore: start >= pageSize };
    }
    const blockMatch = path.match(/^\/api\/block\/([^/]+)$/);
    if (blockMatch) {
      const id = decodeURIComponent(blockMatch[1]);
      if (!HEIGHT.test(id) && !HASH.test(id)) throw new ApiError(400, 'Enter a block height or 64-character hash.');
      return blockSummary(await rpc('getblock', [id, 1]));
    }
    const txMatch = path.match(/^\/api\/tx\/([^/]+)$/);
    if (txMatch) {
      const id = decodeURIComponent(txMatch[1]);
      if (!HASH.test(id)) throw new ApiError(400, 'Enter a 64-character transaction ID.');
      const tx = await rpc('getrawtransaction', [id, 1]);
      return {
        txid: tx.txid, hash: tx.hash, blockhash: tx.blockhash, confirmations: tx.confirmations,
        time: tx.time ?? tx.blocktime, size: tx.size, version: tx.version,
        vin: tx.vin ?? [], vout: tx.vout ?? [],
        shieldedSpends: tx.vShieldedSpend?.length ?? 0,
        shieldedOutputs: tx.vShieldedOutput?.length ?? 0,
        orchardActions: tx.orchard?.actions?.length ?? 0,
      };
    }
    const addressMatch = path.match(/^\/api\/address\/([^/]+)$/);
    if (addressMatch) {
      const address = decodeURIComponent(addressMatch[1]);
      if (!ADDRESS.test(address)) throw new ApiError(400, 'Enter a transparent address.');
      const info = await rpc('getblockchaininfo');
      const end = Number(info.blocks);
      const start = Math.max(0, end - 9999);
      const [balance, txids] = await Promise.all([
        rpc('getaddressbalance', [{ addresses: [address] }]),
        rpc('getaddresstxids', [{ addresses: [address], start, end }]),
      ]);
      return { address, unit: 'catemoto', balance: balance.balance, received: balance.received, txids: txids.slice(-30).reverse(), range: { start, end }, hasEarlierHistory: start > 0 };
    }
    throw new ApiError(404, 'Page not found.');
  }

  return createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://localhost'); }
    catch { res.writeHead(400); res.end(); return; }
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(JSON.stringify(data));
    };
    if (req.method !== 'GET') return send(405, { error: 'Method not allowed.' });
    if (url.pathname.startsWith('/api/')) {
      try { return send(200, await route(url.pathname, url.searchParams)); }
      catch (error) { return send(error.status ?? 500, { error: error instanceof ApiError ? error.message : 'Unexpected server error.' }); }
    }
    const asset = assets.get(url.pathname);
    if (!asset) return send(404, { error: 'Page not found.' });
    try {
      const data = await readFile(join(root, 'public', asset[0]));
      const content = asset[0] === 'index.html'
        ? data.toString().replaceAll('__CATESCAN_NETWORK_UPPER__', networkLabel.toUpperCase()).replaceAll('__CATESCAN_NETWORK__', networkLabel)
        : data;
      res.writeHead(200, {
        'content-type': asset[1], 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(content);
    } catch { send(500, { error: 'Could not load page asset.' }); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const host = process.env.HOST ?? '127.0.0.1';
  const port = Number(process.env.PORT ?? 3000);
  const server = createApp().listen(port, host, () => console.log('CateScan listening on http://' + host + ':' + port));
  process.on('SIGTERM', () => server.close());
  process.on('SIGINT', () => server.close());
}
