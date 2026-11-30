// Minimal rosbridge v2 protocol client over a plain WebSocket.
// Works in React Native and in the browser without extra dependencies.
// Protocol: https://github.com/RobotWebTools/rosbridge_suite/blob/ros2/ROSBRIDGE_PROTOCOL.md

let counter = 0;
const nextId = (prefix) => `${prefix}:${++counter}`;

export class RosbridgeClient {
  constructor(url) {
    this.url = url;
    this.ws = null;
    this.handlers = { open: [], close: [], error: [] };
    this.subscriptions = new Map(); // topic -> { type, options, callbacks:Set, id }
    this.advertised = new Map();    // topic -> type
    this.pendingCalls = new Map();  // id -> { resolve, reject, timer }
  }

  on(event, fn) { this.handlers[event].push(fn); return this; }
  emit(event, arg) { this.handlers[event].forEach((fn) => fn(arg)); }

  get isOpen() { return this.ws && this.ws.readyState === 1; }

  connect() {
    if (this.ws) this.close();
    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch (e) {
      this.emit('error', e);
      this.emit('close');
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      // (re)establish advertisements and subscriptions
      for (const [topic, type] of this.advertised) this.send({ op: 'advertise', topic, type });
      for (const [topic, sub] of this.subscriptions) this.sendSubscribe(topic, sub);
      this.emit('open');
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      for (const [, p] of this.pendingCalls) { clearTimeout(p.timer); p.reject(new Error('Connection closed')); }
      this.pendingCalls.clear();
      this.emit('close');
    };
    ws.onerror = (e) => this.emit('error', e);
    ws.onmessage = (e) => this.handleMessage(e.data);
  }

  close() {
    if (!this.ws) return;
    const ws = this.ws;
    this.ws = null;
    try { ws.close(); } catch (_) { /* ignore */ }
  }

  send(msg) {
    if (this.isOpen) this.ws.send(JSON.stringify(msg));
  }

  handleMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch (_) { return; }
    if (msg.op === 'publish') {
      const sub = this.subscriptions.get(msg.topic);
      if (sub) sub.callbacks.forEach((cb) => cb(msg.msg));
    } else if (msg.op === 'service_response') {
      const p = this.pendingCalls.get(msg.id);
      if (!p) return;
      clearTimeout(p.timer);
      this.pendingCalls.delete(msg.id);
      if (msg.result === false) p.reject(new Error(String(msg.values || 'Service call failed')));
      else p.resolve(msg.values);
    }
  }

  sendSubscribe(topic, sub) {
    const m = { op: 'subscribe', id: sub.id, topic, ...sub.options };
    if (sub.type) m.type = sub.type;
    this.send(m);
  }

  // options: { throttle_rate (ms), queue_length }
  subscribe(topic, type, callback, options = {}) {
    let sub = this.subscriptions.get(topic);
    if (!sub) {
      sub = { type, options, callbacks: new Set(), id: nextId('subscribe') };
      this.subscriptions.set(topic, sub);
      this.sendSubscribe(topic, sub);
    }
    sub.callbacks.add(callback);
    return () => {
      sub.callbacks.delete(callback);
      if (!sub.callbacks.size) {
        this.subscriptions.delete(topic);
        this.send({ op: 'unsubscribe', id: sub.id, topic });
      }
    };
  }

  advertise(topic, type) {
    if (this.advertised.get(topic) === type) return;
    this.advertised.set(topic, type);
    this.send({ op: 'advertise', topic, type });
  }

  publish(topic, type, msg) {
    this.advertise(topic, type);
    this.send({ op: 'publish', topic, msg });
  }

  callService(service, type, args = {}, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      if (!this.isOpen) return reject(new Error('Not connected'));
      const id = nextId('call_service');
      const timer = setTimeout(() => {
        this.pendingCalls.delete(id);
        reject(new Error('Service call timed out'));
      }, timeoutMs);
      this.pendingCalls.set(id, { resolve, reject, timer });
      this.send({ op: 'call_service', id, service, type, args });
    });
  }
}

// ---- message helpers ----
export function yawFromQuaternion(q) {
  return Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
}

export function quaternionFromYaw(yaw) {
  return { x: 0, y: 0, z: Math.sin(yaw / 2), w: Math.cos(yaw / 2) };
}

export function rosNow() {
  const ms = Date.now();
  return { sec: Math.floor(ms / 1000), nanosec: (ms % 1000) * 1e6 };
}
