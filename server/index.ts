/**
 * Free Burning Cars – server
 * --------------------------
 * Jeden proces, jeden port:
 *   - Express serves the game (through the Vite middleware in development, from dist/ in production)
 *   - Socket.IO forwards messages between the screen (host) and the phones (controllers)
 *
 * The game itself (physics, AI, graphics) runs in the browser on the screen, just like on AirConsole.
 * The server is only a "postman", which keeps controller latency as low as possible.
 */
import express from 'express';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { Server, Socket } from 'socket.io';
import QRCode from 'qrcode';
import { allAddresses, primaryAddress, type LanAddress } from './net';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PORT = Number(process.env.PORT) || 3000;
const PROD = process.env.NODE_ENV === 'production';
const MAX_PLAYERS = 4;

interface Room {
  code: string;
  host: Socket | null;
  /** pid -> the controller's socket */
  players: Map<string, Socket>;
  /** timer for deleting the room after the screen disconnects */
  killTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, Room>();

function newRoomCode(): string {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // without I and O, so they are not confused
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) code += abc[Math.floor(Math.random() * abc.length)];
    if (!rooms.has(code)) return code;
  }
}

async function main() {
  const app = express();
  const http = createServer(app);
  // Nagle merges small packets and would add tens of ms to the phone inputs – switch it off.
  http.on('connection', (s) => s.setNoDelay(true));
  const io = new Server(http, {
    // small messages, no compression = lower latency
    perMessageDeflate: false,
    pingInterval: 5000,
    pingTimeout: 8000,
  });

  app.get('/api/info', (_req, res) => {
    void primaryAddress().then((primary) => res.json({ port: PORT, primary, addresses: allAddresses(), rooms: rooms.size }));
  });

  // ---------- Socket.IO: forwarding messages ----------
  io.on('connection', (socket) => {
    let role: 'host' | 'ctrl' | null = null;
    let room: Room | null = null;
    let pid = '';

    // The screen creates (or takes over again after a reload) a room.
    socket.on('host:create', async (data: { room?: string } | undefined, ack?: (r: unknown) => void) => {
      const wanted = String(data?.room ?? '').toUpperCase();
      let r = wanted && rooms.get(wanted);
      if (r && r.host && r.host.connected && r.host.id !== socket.id) r = undefined; // obsazeno jinou obrazovkou
      if (!r) {
        const code = wanted && /^[A-Z]{4}$/.test(wanted) && !rooms.has(wanted) ? wanted : newRoomCode();
        r = { code, host: null, players: new Map(), killTimer: null };
        rooms.set(code, r);
      }
      if (r.killTimer) { clearTimeout(r.killTimer); r.killTimer = null; }
      r.host = socket;
      role = 'host';
      room = r;

      // Every network card gets its own address and QR code, so it can be switched on the screen
      // in case the PC sits on several networks (Wi-Fi + cable, VPN, virtual adapters…).
      // The first one is the one with the default gateway – looked up every time, in case the PC moved elsewhere.
      const primary = await primaryAddress();
      const rest = allAddresses().filter((a) => a.ip !== primary?.ip);
      const list: LanAddress[] = primary ? [primary, ...rest] : rest.length ? rest : [{ ip: 'localhost', iface: 'localhost' }];
      const nets = await Promise.all(list.map(async (a, i) => {
        const url = `http://${a.ip}:${PORT}/controller.html?room=${r!.code}`;
        let qr = '';
        try {
          qr = await QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#0b0d14', light: '#ffffff' } });
        } catch { /* the QR code is not critical */ }
        return {
          ip: a.ip, iface: a.iface, url, qr,
          primary: i === 0 && !!primary,
          gateway: i === 0 ? primary?.gateway : undefined,
          source: i === 0 ? primary?.source : undefined,
        };
      }));
      ack?.({ room: r.code, nets, players: [...r.players.keys()] });
      // controllers that survived a screen reload announce themselves again
      for (const s of r.players.values()) s.emit('host:back');
    });

    // A phone joins a room.
    socket.on('ctrl:join', (data: { room?: string; pid: string; name: string }, ack?: (r: unknown) => void) => {
      const code = String(data?.room ?? '').toUpperCase().trim();
      // Without a code (the phone never types one) the only running game is taken; several games at once are told apart by the QR code.
      const live = [...rooms.values()].filter((x) => x.host?.connected);
      const r = code ? rooms.get(code) : live.length === 1 ? live[0] : null;
      if (!r || !r.host) {
        return ack?.({
          ok: false,
          error: live.length > 1
            ? 'There are several games on the network – scan the QR code from the screen.'
            : 'No game is running. Start it on the computer and scan the QR code from the screen.',
        });
      }
      const id = String(data.pid || '').slice(0, 40);
      if (!id) return ack?.({ ok: false, error: 'Player ID missing.' });
      if (!r.players.has(id) && r.players.size >= MAX_PLAYERS) {
        return ack?.({ ok: false, error: `The room is full (max ${MAX_PLAYERS} players).` });
      }
      const old = r.players.get(id);
      if (old && old.id !== socket.id) old.disconnect(true);
      r.players.set(id, socket);
      role = 'ctrl';
      room = r;
      pid = id;
      const name = String(data.name || 'Player').replace(/[<>]/g, '').slice(0, 12) || 'Player';
      r.host.emit('player:join', { pid, name });
      ack?.({ ok: true, room: r.code });
    });

    // Inputs from a controller (throttle, steering…) – "volatile": a stale packet is simply dropped.
    // The event name is short and the input is a single number, to keep the packet as small as possible (latency).
    socket.on('i', (n: unknown) => {
      if (role === 'ctrl' && room?.host && typeof n === 'number') room.host.volatile.emit('i', pid, n);
    });
    // Other messages from a controller (car picking, start…) – reliably.
    socket.on('ctrl:msg', (m: unknown) => {
      if (role === 'ctrl' && room?.host) room.host.emit('player:msg', { pid, m });
    });
    // Screen -> one controller / all controllers.
    socket.on('host:to', (data: { pid: string; m: unknown }) => {
      if (role === 'host' && room) room.players.get(data.pid)?.emit('host:msg', data.m);
    });
    socket.on('host:all', (m: unknown) => {
      if (role === 'host' && room) for (const s of room.players.values()) s.emit('host:msg', m);
    });

    socket.on('disconnect', () => {
      if (!room) return;
      if (role === 'ctrl') {
        if (room.players.get(pid)?.id === socket.id) {
          room.players.delete(pid);
          room.host?.emit('player:leave', { pid });
        }
      } else if (role === 'host' && room.host?.id === socket.id) {
        const r = room;
        r.host = null;
        for (const s of r.players.values()) s.emit('host:gone');
        // after a screen reload we hold the room for a little while longer
        r.killTimer = setTimeout(() => {
          if (!r.host) {
            for (const s of r.players.values()) s.disconnect(true);
            rooms.delete(r.code);
          }
        }, 60_000);
      }
    });
  });

  // ---------- Static files / Vite ----------
  const dist = resolve(ROOT, 'dist');
  if (PROD) {
    if (!existsSync(dist)) {
      console.error('The dist/ folder does not exist. Run "npm run build" first, or use "npm run dev".');
      process.exit(1);
    }
    app.use(express.static(dist, { extensions: ['html'] }));
  } else {
    const { createServer: createVite } = await import('vite');
    const vite = await createVite({
      configFile: resolve(ROOT, 'vite.config.ts'),
      server: { middlewareMode: true, hmr: { server: http }, host: true },
    });
    app.use(vite.middlewares);
  }

  http.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\nSomething is already using port ${PORT}. Close the other server, or start with a different port:\n  set PORT=3001 && npm run dev\n`);
    } else console.error(err);
    process.exit(1);
  });

  http.listen(PORT, '0.0.0.0', async () => {
    const primary = await primaryAddress();
    console.log('\n  FREE BURNIN’N CARS  –  server running\n');
    console.log(`  Obrazovka (na tomhle PC):  http://localhost:${PORT}`);
    if (primary) {
      const how = primary.source === 'route' ? `default gateway ${primary.gateway}` : primary.source === 'env' ? 'set in HOST_IP' : primary.source === 'udp' ? 'from the system default route' : 'a guess – I could not find the default gateway';
      console.log(`  Controller (phone):        http://${primary.ip}:${PORT}/controller.html`);
      console.log(`                             network card "${primary.iface}", ${how}`);
      const others = allAddresses().filter((a) => a.ip !== primary.ip);
      if (others.length) console.log(`  Other addresses of this PC: ${others.map((a) => `${a.ip} (${a.iface})`).join(', ')}`);
    } else {
      console.log('  I found no network address – no phone will connect until the PC is on Wi-Fi/LAN.');
    }
    console.log('\n  The easiest way is to scan the QR code you see on the screen.');
    console.log('  To force another address into the QR code:  set HOST_IP=192.168.x.x && npm run dev\n');
  });
}

main().catch((e) => { console.error(e); process.exit(1); });
