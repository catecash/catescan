import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from './server.mjs';

const genesis = '6b9c4d783359202111571c123309b2c0511d1bf9036f74dee4921f04e1f0a9cf';
const txid = 'a'.repeat(64);
const blockhash = 'b'.repeat(64);

async function withServer(resolver, run, options = {}) {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    const request = JSON.parse(init.body);
    calls.push(request);
    const result = resolver(request.method, request.params);
    return { ok: true, text: async () => JSON.stringify({ result, error: null }) };
  };
  const server = createApp({ fetchImpl, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run('http://127.0.0.1:' + server.address().port, calls); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

function chain(method, params) {
  if (method === 'getblockchaininfo') return { chain: 'catecash-devnet', blocks: 2, headers: 2, bestblockhash: blockhash, chainSupply: { chainValueZat: '1000000000000' }, valuePools: [
    { id: 'transparent', chainValueZat: '800000000000' }, { id: 'sprout', chainValueZat: '0' },
    { id: 'sapling', chainValueZat: '50000000000' }, { id: 'orchard', chainValueZat: '50000000000' },
    { id: 'lockbox', chainValueZat: '0' }, { id: 'ironwood', chainValueZat: '100000000000' },
  ] };
  if (method === 'getblockhash') return genesis;
  if (method === 'getblock') return { hash: blockhash, height: Number(params[0]), time: params[0] === blockhash ? 1800000000 : 1799999950 + Number(params[0]) * 25, tx: [txid], nTx: 1, confirmations: 1, difficulty: 0.00012345 };
  if (method === 'getnetworksolps') return 1234567;
  if (method === 'getrawtransaction') return { txid, blockhash, vin: [], vout: [], valueBalanceZat: -500000000, orchard: { actions: [{}, {}], valueBalanceZat: 100000000 }, ironwood: { actions: [], valueBalanceZat: 0 } };
  throw Error('Unexpected RPC: ' + method);
}

test('serves latest blocks from a verified Catecash node', async () => {
  await withServer(chain, async (base, calls) => {
    const response = await fetch(base + '/api/blocks');
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(data.blocks.map(block => block.height), [2, 1, 0]);
    assert.equal(data.blocks[0].txCount, 1);
    assert.equal(data.blocks[0].difficulty, 0.00012345);
    assert.ok(calls.some(call => call.method === 'getblockhash' && call.params[0] === 0));
  });
});

test('serves a devnet token balance only for the requested address', async () => {
  const address = 'yPwSCSeH17rYZHaNjqgcT75BQdTC9YxXoX4';
  const server = createApp({ expectedChain: 'catecash-devnet',
    tokenIndexUrl: 'http://127.0.0.1:18080',
    fetchImpl: async url => ({ ok: true, json: async () => ({ network: 'devnet',
      address: url.split('/').at(-1), scannedHeight: 29565, tip: 29565,
      tokens: [{ ticker: 'ctest', amount: '100', decimals: 2 }] }) }) });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const response = await fetch(base + '/api/tokens/' + address);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).tokens, [{ ticker: 'ctest', amount: '100', decimals: 2 }]);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('exposes the latest block time for the next-block countdown', async () => {
  await withServer(chain, async (base, calls) => {
    const response = await fetch(base + '/api/status');
    assert.equal(response.status, 200);
    const status = await response.json();
    assert.equal(status.latestBlockTime, 1800000000);
    assert.equal(status.difficulty, 0.00012345);
    assert.equal(status.networkSolps, 1234567);
    assert.equal(status.totalSupplyZat, '1000000000000');
    assert.equal(status.shieldedPoolBalanceZat, '200000000000');
    assert.equal(status.averageBlockSeconds, 25);
    assert.equal(status.blockTimeSample, 2);
    assert.equal(status.genesisHash, genesis);
    assert.ok(calls.some(call => call.method === 'getnetworksolps' && call.params[0] === 120 && call.params[1] === 2));
    assert.ok(calls.some(call => call.method === 'getblock' && call.params[0] === '0'));
  });
});

test('reports only a matching opt-in worker count and tolerates collector outage', async () => {
  const participationStatusUrl = 'https://collector.example/v1/status';
  await withServer(chain, async base => {
    const status = await (await fetch(base + '/api/status')).json();
    assert.equal(status.optInActiveWorkers, 3);
  }, { participationStatusUrl, participationFetch: async () => ({ ok: true,
    json: async () => ({ network: 'catecash-devnet', active_workers: 3 }) }) });
  await withServer(chain, async base => {
    const status = await (await fetch(base + '/api/status')).json();
    assert.equal(status.optInActiveWorkers, null);
  }, { participationStatusUrl, participationFetch: async () => { throw Error('offline'); } });
});

test('tracks when the node reports a new tip independently of block timestamps', async () => {
  const nextHash = 'c'.repeat(64);
  let tipHash = blockhash;
  let now = 1800000100000;
  const resolver = (method, params) => {
    if (method === 'getblockchaininfo') return { ...chain(method, params), bestblockhash: tipHash };
    if (method === 'getblock' && params[0] === nextHash) return { ...chain(method, [blockhash]), hash: nextHash };
    return chain(method, params);
  };
  await withServer(resolver, async base => {
    const first = await (await fetch(base + '/api/status')).json();
    assert.equal(first.tipObservedAt, 1800000100);
    assert.equal(first.latestBlockTime, 1800000000);
    now += 5000;
    const unchanged = await (await fetch(base + '/api/status')).json();
    assert.equal(unchanged.tipObservedAt, first.tipObservedAt);
    tipHash = nextHash;
    const updated = await (await fetch(base + '/api/status')).json();
    assert.equal(updated.tipObservedAt, 1800000105);
    assert.equal(updated.latestBlockTime, first.latestBlockTime);
  }, { now: () => now });
});

test('measures recent block cadence against actual timestamps', async () => {
  await withServer((method, params) => {
    if (method === 'getblockchaininfo') return { chain: 'catecash-devnet', blocks: 200, headers: 200, bestblockhash: blockhash };
    if (method === 'getblock') return { time: params[0] === blockhash ? 1800000000 : 1799996400, difficulty: 1 };
    return chain(method, params);
  }, async (base, calls) => {
    const status = await (await fetch(base + '/api/status')).json();
    assert.equal(status.averageBlockSeconds, 30);
    assert.equal(status.blockTimeSample, 120);
    assert.equal(status.totalSupplyZat, null);
    assert.equal(status.shieldedPoolBalanceZat, null);
    assert.ok(calls.some(call => call.method === 'getblock' && call.params[0] === '80'));
  });
});

test('keeps the snapshot available when the node cannot estimate hash rate', async () => {
  await withServer((method, params) => {
    if (method === 'getnetworksolps') throw Error('RPC unavailable');
    return chain(method, params);
  }, async base => {
    const response = await fetch(base + '/api/status');
    assert.equal(response.status, 200);
    const status = await response.json();
    assert.equal(status.difficulty, 0.00012345);
    assert.equal(status.networkSolps, null);
  });
});

test('serves bounded historical hash rate samples from the verified node', async () => {
  await withServer(chain, async (base, calls) => {
    const response = await fetch(base + '/api/hashrate?range=1h&interval=1m');
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.unit, 'Sol/s');
    assert.equal(data.tip, 2);
    assert.deepEqual(data.points.map(point => point.height), [0, 1, 2]);
    assert.deepEqual(data.points.map(point => point.value), [1234567, 1234567, 1234567]);
    assert.ok(calls.some(call => call.method === 'getnetworksolps' && call.params[0] === 120 && call.params[1] === 1));
    assert.equal((await fetch(base + '/api/hashrate?range=1y&interval=1m')).status, 400);
    assert.equal((await fetch(base + '/api/hashrate?range=bogus&interval=1h')).status, 400);
  });
});

test('uses the snapshot averaging window for every chart interval', async () => {
  await withServer((method, params) => method === 'getnetworksolps'
    ? (params[0] === 120 ? 16 : 4)
    : chain(method, params), async (base, calls) => {
    const status = await (await fetch(base + '/api/status')).json();
    assert.equal(status.networkSolps, 16);
    for (const interval of ['1m', '5m', '15m']) {
      const chart = await (await fetch(base + '/api/hashrate?range=1h&interval=' + interval)).json();
      assert.equal(chart.points.at(-1).value, status.networkSolps);
    }
    assert.ok(calls.filter(call => call.method === 'getnetworksolps').every(call => call.params[0] === 120));
  });
});

test('paginates in selectable increments up to 100 blocks', async () => {
  const longChain = (method, params) => method === 'getblockchaininfo'
    ? { chain: 'catecash-devnet', blocks: 198, headers: 198, bestblockhash: blockhash }
    : chain(method, params);
  await withServer(longChain, async base => {
    const first = await (await fetch(base + '/api/blocks')).json();
    assert.equal(first.pageSize, 10);
    assert.equal(first.blocks.length, 10);
    assert.deepEqual([first.blocks[0].height, first.blocks.at(-1).height], [198, 189]);
    assert.equal(first.hasMore, true);
    const hundred = await (await fetch(base + '/api/blocks?size=100')).json();
    assert.equal(hundred.blocks.length, 100);
    assert.deepEqual([hundred.blocks[0].height, hundred.blocks.at(-1).height], [198, 99]);
    const second = await (await fetch(base + '/api/blocks?page=1&size=100')).json();
    assert.deepEqual([second.blocks[0].height, second.blocks.at(-1).height], [98, 0]);
    assert.equal(second.hasMore, false);
    const small = await (await fetch(base + '/api/blocks?page=1&size=25')).json();
    assert.deepEqual([small.blocks[0].height, small.blocks.at(-1).height], [173, 149]);
    assert.equal((await fetch(base + '/api/blocks?size=101')).status, 400);
  });
});

test('rejects a node on the wrong chain before reading blocks', async () => {
  await withServer((method, params) => method === 'getblockchaininfo' ? { chain: 'main', blocks: 2 } : chain(method, params), async (base, calls) => {
    const response = await fetch(base + '/api/blocks');
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /not the configured Catecash network/);
    assert.ok(!calls.some(call => call.method === 'getblock'));
  });
});

test('exposes only bounded read-only explorer routes', async () => {
  await withServer(chain, async base => {
    const txResponse = await fetch(base + '/api/tx/' + txid);
    assert.equal(txResponse.status, 200);
    assert.deepEqual((await txResponse.json()).poolChangesZat, { sapling: '500000000', orchard: '-100000000', ironwood: '0' });
    assert.equal((await fetch(base + '/api/tx/not-a-hash')).status, 400);
    assert.equal((await fetch(base + '/api/blocks?page=-1')).status, 400);
    assert.equal((await fetch(base + '/api/sendrawtransaction')).status, 404);
    assert.equal((await fetch(base + '/api/blocks', { method: 'POST' })).status, 405);
  });
});

test('serves the explorer shell and blocks path traversal', async () => {
  await withServer(chain, async base => {
    const page = await fetch(base + '/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /CateScan/);
    assert.equal((await fetch(base + '/README.md')).status, 404);
  });
});

test('labels a testnet explorer before chain data loads', async () => {
  const server = createApp({ expectedChain: 'catecash-testnet' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const page = await (await fetch('http://127.0.0.1:' + server.address().port + '/')).text();
    assert.match(page, /CATECASH TESTNET EXPLORER/);
    assert.match(page, /data-network="testnet"/);
    assert.doesNotMatch(page, /devnet/i);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('preserves large address balances as exact decimal strings', async () => {
  const address = 'yPeC241BhV8S3oRB58xPobSFzJXkhYxwhKK';
  const fetchImpl = async (_url, init) => {
    const { method } = JSON.parse(init.body);
    const result = method === 'getblockchaininfo' ? { chain: 'catecash-devnet', blocks: 1 } :
      method === 'getblockhash' ? genesis :
      method === 'getaddressbalance' ? { balance: 9007199254740993, received: 9007199254740993 } : [];
    const raw = method === 'getaddressbalance'
      ? '{"result":{"balance":9007199254740993,"received":9007199254740993},"error":null}'
      : JSON.stringify({ result, error: null });
    return { ok: true, text: async () => raw };
  };
  const server = createApp({ fetchImpl });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/address/' + address);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.balance, '9007199254740993');
    assert.equal(data.unit, 'catemoto');
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('preserves large unquoted RPC pool balances without rounding', async () => {
  const fetchImpl = async (_url, init) => {
    const { method, params } = JSON.parse(init.body);
    if (method === 'getblockchaininfo') return { ok: true, text: async () => JSON.stringify({ result: chain(method, params), error: null }).replace('"chainValueZat":"100000000000"', '"chainValueZat":9007199254740993') };
    if (method === 'getrawtransaction') return { ok: true, text: async () => JSON.stringify({ result: chain(method, params), error: null }).replace('"valueBalanceZat":-500000000', '"valueBalanceZat":-9007199254740993') };
    return { ok: true, text: async () => JSON.stringify({ result: chain(method, params), error: null }) };
  };
  const server = createApp({ fetchImpl });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const status = await (await fetch(base + '/api/status')).json();
    assert.equal(status.shieldedPoolBalanceZat, '9007299254740993');
    const tx = await (await fetch(base + '/api/tx/' + txid)).json();
    assert.equal(tx.poolChangesZat.sapling, '9007199254740993');
  } finally { await new Promise(resolve => server.close(resolve)); }
});

test('uses the current RPC cookie after node credential rotation', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'catescan-cookie-'));
  const cookieFile = join(dir, '.cookie');
  const authorizations = [];
  const fetchImpl = async (_url, init) => {
    authorizations.push(init.headers.authorization);
    const { method, params } = JSON.parse(init.body);
    return { ok: true, text: async () => JSON.stringify({ result: chain(method, params), error: null }) };
  };
  await writeFile(cookieFile, 'user:first\n');
  const server = createApp({ fetchImpl, rpcCookieFile: cookieFile });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(base + '/api/status')).status, 200);
    await writeFile(cookieFile, 'user:second\n');
    assert.equal((await fetch(base + '/api/blocks')).status, 200);
    assert.equal(authorizations.at(-1), 'Basic ' + Buffer.from('user:second').toString('base64'));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
