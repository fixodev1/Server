export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.client = null;
    this.admins = new Set();
    this.pending = [];
    this.deviceInfo = null;
  }

  async fetch(request, extra) {
    const url = new URL(request.url);

    if (url.pathname === '/history') {
      const stored = await this.state.storage.list({ prefix: 'data:', reverse: true, limit: 500 });
      const data = [];
      for (const [, v] of stored) data.push(v);
      return new Response(JSON.stringify({ data }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 400 });
    }

    const pair = new WebSocketPair();
    const [connection, server] = Object.values(pair);
    server.accept();

    // role — URL path එකෙන් ගන්න (extra parameter වැඩ නෑ)
    let role = 'admin';
    if (url.pathname.includes('/ws/client/')) {
      role = 'client';
    } else if (url.pathname.includes('/ws/admin/')) {
      role = 'admin';
    }

    if (role === 'client') {
      this.client = server;
      this.broadcastAdmins(JSON.stringify({
        type: 'client_online',
        device: this.deviceInfo || null
      }));

      for (const m of this.pending) {
        try { server.send(m); } catch {}
      }
      this.pending = [];

      server.send(JSON.stringify({ type: 'hello' }));

      server.addEventListener('message', (e) => {
        let msg = null;
        try { msg = JSON.parse(e.data); } catch {}
        if (msg) {
          if (msg.type === 'register') {
            this.deviceInfo = {
              model: msg.model || 'Unknown',
              android: msg.android || '?',
              device_id: msg.device_id || ''
            };
            this.broadcastAdmins(JSON.stringify({
              type: 'device_info',
              device: this.deviceInfo
            }));
          }
          try {
            const id = `data:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
            this.state.storage.put(id, {
              type: msg.type || 'unknown',
              ts: Date.now(),
              payload: msg
            });
          } catch {}
        }
        this.broadcastAdmins(e.data);
      });

      server.addEventListener('close', () => {
        this.client = null;
        this.broadcastAdmins(JSON.stringify({ type: 'client_offline' }));
      });

      server.addEventListener('error', () => {
        this.client = null;
      });

    } else {
      this.admins.add(server);

      server.send(JSON.stringify({
        type: 'state',
        online: !!this.client,
        device: this.deviceInfo
      }));

      server.addEventListener('message', (e) => {
        if (this.client) {
          try { this.client.send(e.data); } catch {}
        } else {
          this.pending.push(e.data);
          try { server.send(JSON.stringify({ type: 'pending', msg: e.data })); } catch {}
        }
      });

      server.addEventListener('close', () => this.admins.delete(server));
      server.addEventListener('error', () => this.admins.delete(server));
    }

    return new Response(null, { status: 101, webSocket: connection });
  }

  broadcastAdmins(data) {
    for (const c of this.admins) {
      try { c.send(data); } catch {}
    }
  }
}
