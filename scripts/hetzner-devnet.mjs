import { execFile } from 'node:child_process';
import { spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { connect } from 'node:net';
import { createApp } from '../server.mjs';

const execFileAsync = promisify(execFile);
const host = 'root@157.90.173.220';
const key = join(homedir(), '.ssh', 'catecash_devnet_ed25519');
const remoteCookie = '/var/lib/catecash/rpc/.cookie';
const localRpcPort = 34346;
const sshOptions = [
  '-o', 'BatchMode=yes',
  '-o', 'IdentitiesOnly=yes',
  '-o', 'StrictHostKeyChecking=yes',
  '-o', 'ConnectTimeout=8',
  '-i', key,
];

async function portOpen(port) {
  return new Promise(resolve => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
  });
}

if (await portOpen(localRpcPort)) {
  throw new Error('Local RPC tunnel port ' + localRpcPort + ' is already in use.');
}

// The cookie stays in this process's memory. It is never written to disk or
// passed as a command-line argument or environment variable.
const { stdout } = await execFileAsync('ssh', [...sshOptions, host, 'cat ' + remoteCookie], { maxBuffer: 4096 });
const cookie = stdout.trim();
const separator = cookie.indexOf(':');
if (separator < 1) throw new Error('The remote RPC cookie has an invalid format.');
const rpcUser = cookie.slice(0, separator);
const rpcPassword = cookie.slice(separator + 1);

const tunnel = spawn('ssh', [
  ...sshOptions,
  '-o', 'ExitOnForwardFailure=yes',
  '-N',
  '-L', '127.0.0.1:' + localRpcPort + ':127.0.0.1:34342',
  host,
], { stdio: ['ignore', 'ignore', 'pipe'] });

let tunnelError = '';
tunnel.stderr.setEncoding('utf8');
tunnel.stderr.on('data', chunk => { tunnelError += chunk.slice(0, 1000); });

try {
  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (tunnel.exitCode !== null) throw new Error('SSH tunnel stopped: ' + tunnelError.trim());
    if (await portOpen(localRpcPort)) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('SSH tunnel did not become ready.');

  const webHost = process.env.HOST ?? '127.0.0.1';
  const webPort = Number(process.env.PORT ?? 3000);
  const app = createApp({
    rpcUrl: 'http://127.0.0.1:' + localRpcPort + '/',
    rpcUser,
    rpcPassword,
    nodeSource: 'catecash-devnet-1',
  });
  app.listen(webPort, webHost, () => {
    console.log('CateScan connected to catecash-devnet-1 at http://' + webHost + ':' + webPort);
  });

  const stop = () => {
    tunnel.kill('SIGTERM');
    app.close(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  tunnel.on('exit', () => {
    console.error('Hetzner SSH tunnel closed. Stopping CateScan.');
    app.close(() => process.exit(1));
  });
  process.on('exit', () => tunnel.kill('SIGTERM'));
} catch (error) {
  tunnel.kill('SIGTERM');
  throw error;
}
