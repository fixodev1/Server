function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
  });
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export class AuthStore {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/register' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
      const { email, username, password } = body;

      if (!email || !password) return json({ error: 'missing fields' }, 400);
      if (password.length < 4) return json({ error: 'password too short' }, 400);

      const existing = await this.state.storage.get(`user:${email}`);
      if (existing) return json({ error: 'already exists' }, 400);

      const key = crypto.randomUUID();
      const pwHash = await sha256(password);

      const user = {
        key,
        email,
        username: username || email.split('@')[0],
        pwHash,
        created: Date.now()
      };

      await this.state.storage.put(`user:${email}`, user);
      await this.state.storage.put(`email:${email}`, key);

      return json({ key, email, username: user.username });
    }

    if (path === '/login' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
      const { email, password } = body;

      if (!email || !password) return json({ error: 'missing fields' }, 400);

      const user = await this.state.storage.get(`user:${email}`);
      if (!user) return json({ error: 'no account' }, 404);

      const pwHash = await sha256(password);
      if (user.pwHash !== pwHash) return json({ error: 'bad credentials' }, 401);

      return json({ key: user.key, email: user.email, username: user.username });
    }

    if (path === '/key' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
      const key = await this.state.storage.get(`email:${body.email}`);
      if (!key) return json({ error: 'not found' }, 404);
      return json({ key });
    }

    if (path === '/password' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
      const { email, oldPassword, newPassword } = body;

      const user = await this.state.storage.get(`user:${email}`);
      if (!user) return json({ error: 'no account' }, 404);

      const oldHash = await sha256(oldPassword);
      if (user.pwHash !== oldHash) return json({ error: 'bad credentials' }, 401);

      user.pwHash = await sha256(newPassword);
      await this.state.storage.put(`user:${email}`, user);

      return json({ ok: true });
    }

    if (path === '/delete' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
      const { email, password } = body;

      const user = await this.state.storage.get(`user:${email}`);
      if (!user) return json({ error: 'no account' }, 404);

      const pwHash = await sha256(password);
      if (user.pwHash !== pwHash) return json({ error: 'bad credentials' }, 401);

      await this.state.storage.delete(`user:${email}`);
      await this.state.storage.delete(`email:${email}`);

      return json({ ok: true });
    }

    return json({ error: 'not found' }, 404);
  }
}
