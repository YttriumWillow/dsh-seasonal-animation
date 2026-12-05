// Minimal zero-dependency Chrome DevTools Protocol client (Node >= 22, global WebSocket).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export async function resolveEndpoint({ port, host = '127.0.0.1', userDataDir } = {}) {
  if (port) return `ws://${host}:${port}/devtools/browser`;
  if (!userDataDir) throw new Error('need --port or --user-data-dir');
  const file = path.join(userDataDir, 'DevToolsActivePort');
  const [p, wsPath] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  return `ws://${host}:${p}${wsPath}`;
}

export class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', (e) => reject(new Error(`ws error: ${e.message || e.type}`)), { once: true });
    });
    this.ws.addEventListener('close', () => {
      const pending = [...this.pending.values()];
      this.pending.clear();
      for (const { reject } of pending) reject(new Error('CDP connection closed'));
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) || []) fn(msg.params, msg.sessionId);
      }
    });
    return this;
  }

  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  async targets() {
    const { targetInfos } = await this.send('Target.getTargets');
    return targetInfos;
  }

  async attach(targetId) {
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    return new CdpSession(this, sessionId);
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

export class CdpSession {
  constructor(cdp, sessionId) {
    this.cdp = cdp;
    this.sessionId = sessionId;
  }

  send(method, params = {}) {
    return this.cdp.send(method, params, this.sessionId);
  }

  async eval(expression, { awaitPromise = true } = {}) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
      userGesture: false,
    });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error(`eval failed: ${d.exception?.description || d.text}`);
    }
    return res.result.value;
  }

  async screenshot(file, { format = 'png', quality } = {}) {
    const params = { format, captureBeyondViewport: false };
    if (quality) params.quality = quality;
    const { data } = await this.send('Page.captureScreenshot', params);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    return file;
  }
}

export function defaultUserDataDir(app) {
  const home = os.homedir();
  if (process.platform === 'win32') {
    return path.join(home, 'AppData', 'Roaming', app);
  }
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', app);
  }
  return path.join(home, '.config', app);
}
