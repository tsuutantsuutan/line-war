'use strict';
/* MQTT relay rooms (public brokers, no server of our own) + BroadcastChannel mock for localhost tests */
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const NET = { room: null, me: '', code: '', via: '', broker: '' };
let _client = null;
async function mqttClient(status) {
  if (_client) return _client;
  for (const url of BROKERS) {
    status && status('リレーサーバーに接続中… (' + url.split('/')[2].split(':')[0] + ')');
    const c = await new Promise(res => {
      let cl; try { cl = mqtt.connect(url, { clientId: 'lw_' + Math.random().toString(36).slice(2, 12), keepalive: 30, clean: true, reconnectPeriod: 2000, connectTimeout: 6000 }); } catch (e) { res(null); return; }
      const to = setTimeout(() => { try { cl.end(true); } catch (e) {} res(null); }, 7000);
      cl.once('connect', () => { clearTimeout(to); res(cl); }); cl.on('error', () => {});
    });
    if (c) { _client = c; NET.broker = url.split('/')[2].split(':')[0]; return c; }
  }
  throw new Error('net');
}
function makeRoom(send, subscribe, name) {
  const myId = 'm' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 6);
  let mine = {}, closed = false, snap = []; const table = new Map();
  const rebuild = () => { const a = [{ peer: myId, isMe: true, presence: mine, at: Date.now() }]; for (const [id, o] of table) a.push({ peer: id, isMe: false, presence: o.p, at: o.at }); snap = a; };
  subscribe((id, pr) => { if (closed || !id || id === myId) return; if (!pr) table.delete(id); else table.set(id, { p: pr, at: Date.now() }); rebuild(); }, myId);
  const loop = setInterval(() => {
    if (closed) return; send(myId, mine);
    const now = Date.now(); let ch = false; for (const [id, o] of table) if (now - o.at > 6000) { table.delete(id); ch = true; } if (ch) rebuild();
  }, 80);
  rebuild();
  return { me: myId, set: p => { mine = p; rebuild(); }, peers: () => snap, leave: () => { closed = true; clearInterval(loop); send(myId, null); } };
}
async function netJoin(code, status) {
  NET.code = code;
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && /mock/.test(location.search) && 'BroadcastChannel' in window) {
    NET.via = 'mock'; const ch = new BroadcastChannel('linewar-' + code); let cb = null;
    ch.onmessage = e => { const { id, p } = e.data || {}; cb && cb(id, p); };
    NET.room = makeRoom((id, p) => ch.postMessage({ id, p }), f => { cb = f; });
  } else {
    NET.via = 'relay'; const cl = await mqttClient(status), base = 'linewar-dk/v1/' + code + '/p/';
    NET.room = makeRoom((id, p) => { if (cl.connected) try { cl.publish(base + id, p ? JSON.stringify(p) : '', { qos: 0 }); } catch (e) {} },
      f => { cl.on('message', (topic, payload) => { if (!topic.startsWith(base)) return; const id = topic.slice(base.length); if (!payload || !payload.length) { f(id, null); return; } if (payload.length > 24000) return; try { f(id, JSON.parse(payload.toString())); } catch (e) {} }); cl.subscribe(base + '+', { qos: 0 }); });
  }
  NET.me = NET.room.me; return NET.room;
}
const netPeers = () => NET.room ? NET.room.peers().filter(p => p.isMe || (p.presence && p.presence.v === 1 && p.presence.rm === NET.code)).slice(0, 8) : [];
const netLeader = () => { const ids = netPeers().map(p => p.peer).sort(); return ids[0] || NET.me; };
