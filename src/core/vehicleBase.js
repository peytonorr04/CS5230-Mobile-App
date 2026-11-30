// Shared state shape + helpers for both the mock vehicle and the live
// rosbridge vehicle. Screens only ever see this state object.

import { PLAN, roomAt } from './floorplan';

export const SENSOR_ACTIVE = 'Active';
export const SENSOR_STALE = 'No data';
export const SENSOR_OFF = 'Offline';

export function initialState(source) {
  return {
    source,                 // 'mock' | 'live'
    connection: 'disconnected', // 'connecting' | 'connected' | 'disconnected' | 'error'
    connectionDetail: '',
    controlMode: 'autonomous', // 'autonomous' | 'manual'
    status: 'Idle',          // Idle | Navigating | Rerouting | Arrived | Stopped | Manual | Blocked
    pose: { ...PLAN.start },
    room: roomAt(PLAN.start.x, PLAN.start.y),
    speed: 0,
    battery: null,
    destination: null,       // { x, y, name }
    path: [],
    distanceRemaining: null,
    eta: null,               // seconds
    obstacle: { detected: false, distance: null, message: 'No obstacles detected' },
    dynamicObstacles: [],    // [{x, y, r}] (mock only)
    scan: [],                // [{x, y}] lidar hit points, plan coords
    sensors: { lidar: SENSOR_OFF, odometry: SENSOR_OFF, camera: SENSOR_OFF },
    events: [],
    lastUpdate: null,
  };
}

let eventId = 0;
export function makeEvent(text, level = 'info') {
  return { id: ++eventId, time: Date.now(), text, level };
}

export function formatClock(ts) {
  const d = new Date(ts);
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export function formatEta(seconds) {
  if (seconds == null || !isFinite(seconds)) return '—';
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s`;
  return `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
}

export function normalizeAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

// Tiny observable store. Subclasses call this.update({...}).
export class VehicleBase {
  constructor(source) {
    this.state = initialState(source);
    this.listeners = new Set();
  }

  getState() { return this.state; }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  update(patch) {
    this.state = { ...this.state, ...patch, lastUpdate: Date.now() };
    if (patch.pose) this.state.room = roomAt(patch.pose.x, patch.pose.y);
    this.listeners.forEach((fn) => fn(this.state));
  }

  log(text, level = 'info') {
    const events = [makeEvent(text, level), ...this.state.events].slice(0, 40);
    this.update({ events });
  }

  // --- interface every vehicle implements ---
  connect() {}
  disconnect() {}
  setDestination(_dest) {}
  clearDestination() {}
  startNavigation() {}
  stopNavigation() {}
  setControlMode(_mode) {}
  drive(_cmd) {}          // cmd = { linear: -1..1, angular: -1..1 } or null to stop
  subscribeCamera(_cb) { return () => {}; } // frames: { kind: 'image', uri } | { kind: 'sim', rays, fov }
  dispose() { this.listeners.clear(); }
}
