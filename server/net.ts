/**
 * Which IP address should go into the QR code?
 *
 * We walk the routing table and find the default route (0.0.0.0/0 = the "default gateway").
 * The network card it leads through is the one the PC is connected to the home network with (Wi-Fi / cable),
 * so a phone can reach its address too. Virtual adapters (VirtualBox, WSL, Hyper-V, a VPN without a gateway…)
 * have no default gateway, so they are filtered out automatically.
 *
 * Postup:
 *   1. the HOST_IP environment variable (a manual override, in case the automation misses)
 *   2. the routing table: Windows `route print -4`, Linux `ip -4 route show default`, macOS `route -n get default`
 *      – with several gateways the lowest metric wins (the same thing the system does)
 *   3. fallback: a UDP "connect" to a public address – the system picks the source address by the default route itself
 *      (nothing is sent, it works without the internet too, as long as a gateway exists)
 *   4. last fallback: a guess from the address range (192.168.x.x first)
 */
import { execFile } from 'node:child_process';
import { createSocket } from 'node:dgram';
import { networkInterfaces, platform } from 'node:os';

export interface LanAddress {
  ip: string;
  /** the name of the card, e.g. "Wi-Fi" or "Ethernet" */
  iface: string;
}

export interface PrimaryAddress extends LanAddress {
  gateway: string;
  /** how we found the address */
  source: 'env' | 'route' | 'udp' | 'guess';
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** All the IPv4 addresses of the computer (without localhost and without APIPA 169.254.x.x). */
export function allAddresses(): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [iface, list] of Object.entries(networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family === 'IPv4' && !ni.internal && !ni.address.startsWith('169.254.')) out.push({ ip: ni.address, iface });
    }
  }
  return out;
}

function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 3000, windowsHide: true, encoding: 'latin1' }, (err, stdout) => resolve(err ? '' : String(stdout)));
  });
}

interface Route { gateway: string; ip?: string; iface?: string; metric: number }

/** Default routes from the system routing table. */
async function defaultRoutes(): Promise<Route[]> {
  const os = platform();
  const routes: Route[] = [];
  if (os === 'win32') {
    // Lines of active routes: "0.0.0.0  0.0.0.0  <gateway>  <card address>  <metric>"
    // (the header follows the Windows language, but the numbers in the lines are always the same)
    const out = await run('route', ['print', '-4']);
    const re = /^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})\s+(\d{1,3}(?:\.\d{1,3}){3})\s+(\d+)\s*$/gm;
    for (const m of out.matchAll(re)) routes.push({ gateway: m[1], ip: m[2], metric: Number(m[3]) });
  } else if (os === 'darwin') {
    const out = await run('route', ['-n', 'get', 'default']);
    const gw = /gateway:\s*(\S+)/.exec(out)?.[1], iface = /interface:\s*(\S+)/.exec(out)?.[1];
    if (gw && IPV4.test(gw) && iface) routes.push({ gateway: gw, iface, metric: 0 });
  } else {
    // "default via 192.168.1.1 dev wlan0 proto dhcp src 192.168.1.50 metric 600"
    const out = await run('ip', ['-4', 'route', 'show', 'default']);
    for (const line of out.split('\n')) {
      const gw = /\bvia\s+(\S+)/.exec(line)?.[1], dev = /\bdev\s+(\S+)/.exec(line)?.[1];
      if (!gw || !dev || !IPV4.test(gw)) continue;
      routes.push({ gateway: gw, iface: dev, ip: /\bsrc\s+(\S+)/.exec(line)?.[1], metric: Number(/\bmetric\s+(\d+)/.exec(line)?.[1] ?? 0) });
    }
  }
  return routes.sort((a, b) => a.metric - b.metric);
}

/** The address the system would use for outgoing connections over the default route. */
function udpProbe(): Promise<string> {
  return new Promise((resolve) => {
    const s = createSocket('udp4');
    const done = (ip: string) => { try { s.close(); } catch { /* already closed */ } resolve(ip); };
    s.on('error', () => done(''));
    try {
      s.connect(53, '1.1.1.1', () => {
        try { done(s.address().address); } catch { done(''); }
      });
    } catch { done(''); }
    setTimeout(() => done(''), 1500);
  });
}

function guess(addrs: LanAddress[]): LanAddress | undefined {
  const score = (ip: string) =>
    ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  return [...addrs].sort((a, b) => score(a.ip) - score(b.ip))[0];
}

export async function primaryAddress(): Promise<PrimaryAddress | null> {
  const addrs = allAddresses();
  const byIp = (ip?: string) => addrs.find((a) => a.ip === ip);

  const env = process.env.HOST_IP?.trim();
  if (env && IPV4.test(env)) return { ip: env, iface: byIp(env)?.iface ?? 'HOST_IP', gateway: '', source: 'env' };

  for (const r of await defaultRoutes()) {
    const a = byIp(r.ip) ?? (r.iface ? addrs.find((x) => x.iface === r.iface) : undefined);
    if (a) return { ...a, gateway: r.gateway, source: 'route' };
  }

  const probe = byIp(await udpProbe());
  if (probe) return { ...probe, gateway: '', source: 'udp' };

  const g = guess(addrs);
  return g ? { ...g, gateway: '', source: 'guess' } : null;
}
