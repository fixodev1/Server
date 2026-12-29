export { Room } from './room.js';
export { AuthStore } from './auth.js';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        }
      });
    }

    // health check
    if (path === '/' && request.method === 'GET') {
      return json({ ok: true, service: 'sync-relay', ts: Date.now() });
    }

    // auth routes → AuthStore DO (global instance)
    if (path.startsWith('/api/')) {
      const sub = path.replace('/api', '') || '/';
      const authId = env.AUTH.idFromName('global');
      const auth = env.AUTH.get(authId);
      const newReq = new Request(`https://auth${sub}`, {
        method: request.method,
        headers: request.headers,
        body: request.body
      });
      return auth.fetch(newReq);
    }

    // device client WebSocket
    if (path.startsWith('/ws/client/')) {
      const key = path.split('/')[3];
      if (!key) return json({ error: 'no key' }, 400);
      const id = env.RELAY.idFromName(`channel:${key}`);
      const room = env.RELAY.get(id);
      return room.fetch(request, { role: 'client', key });
    }

    // dashboard client WebSocket
    if (path.startsWith('/ws/admin/')) {
      const key = path.split('/')[3];
      if (!key) return json({ error: 'no key' }, 400);
      const id = env.RELAY.idFromName(`channel:${key}`);
      const room = env.RELAY.get(id);
      return room.fetch(request, { role: 'admin', key });
    }

    // history
    if (path.startsWith('/api/history/') && request.method === 'GET') {
      const key = path.split('/')[3];
      if (!key) return json({ error: 'no key' }, 400);
      const id = env.RELAY.idFromName(`channel:${key}`);
      const room = env.RELAY.get(id);
      return room.fetch(new Request('https://room/history'));
    }

    return json({ error: 'not found' }, 404);
  }
};
