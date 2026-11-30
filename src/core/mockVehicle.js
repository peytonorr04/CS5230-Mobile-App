// Mock vehicle (Phase P1): simulates an Ackermann-steered car driving around
// the floor plan with A* planning, a simulated LiDAR, battery drain, and
// random obstacles that force a reroute. Same interface as the live vehicle.

import { PLAN } from './floorplan';
import {
  createGrid, cloneGrid, markCircle, findPath, pathLength, castScan, castView, isFree,
} from './astar';
import {
  VehicleBase, SENSOR_ACTIVE, SENSOR_OFF, normalizeAngle,
} from './vehicleBase';

const DT = 0.1;              // s per tick
const MAX_SPEED = 0.6;       // m/s autonomous
const MANUAL_SPEED = 0.5;    // m/s manual
const MAX_STEER = 0.5;       // rad
const WHEELBASE = 0.3;       // m
const MAX_TURN_RATE = 1.6;   // rad/s
const OBSTACLE_THRESHOLD = 0.6; // m, matches Settings default

export class MockVehicle extends VehicleBase {
  constructor(options = {}) {
    super('mock');
    this.obstacleThreshold = options.obstacleThreshold ?? OBSTACLE_THRESHOLD;
    this.randomObstacles = options.randomObstacles ?? true;
    this.planGrid = createGrid(PLAN, 0.2);       // inflated, for planning
    this.senseGrid = createGrid(PLAN, 0);        // raw, for LiDAR + collisions
    this.wallGrid = createGrid({ ...PLAN, furniture: [] }, 0); // simulated camera
    this.objGrid = createGrid({ ...PLAN, walls: [] }, 0);
    this.timer = null;
    this.waypoint = 0;
    this.driveCmd = null;
    this.legTime = 0;
    this.spawnedThisLeg = false;
    this.rerouteUntil = 0;
    this.tickCount = 0;
  }

  connect() {
    if (this.timer) return;
    this.update({ connection: 'connecting', connectionDetail: 'Mock vehicle' });
    setTimeout(() => {
      this.update({
        connection: 'connected',
        battery: this.state.battery ?? 85,
        sensors: { lidar: SENSOR_ACTIVE, odometry: SENSOR_ACTIVE, camera: SENSOR_ACTIVE },
      });
      this.log('Sensors initialized', 'success');
      this.log('Ready for navigation', 'success');
      this.log('System connected', 'success');
      this.timer = setInterval(() => this.tick(), DT * 1000);
    }, 600);
  }

  disconnect() {
    clearInterval(this.timer);
    this.timer = null;
    this.update({
      connection: 'disconnected', speed: 0,
      sensors: { lidar: SENSOR_OFF, odometry: SENSOR_OFF, camera: SENSOR_OFF },
    });
    this.log('Disconnected', 'warning');
  }

  dispose() { clearInterval(this.timer); this.timer = null; super.dispose(); }

  // Simulated front camera, ~8 fps. cb receives { kind: 'sim', rays, fov }.
  subscribeCamera(cb) {
    const fov = 1.2;
    const id = setInterval(() => {
      if (this.state.connection !== 'connected') return;
      let objGrid = this.objGrid;
      if (this.state.dynamicObstacles.length) {
        objGrid = cloneGrid(this.objGrid);
        for (const o of this.state.dynamicObstacles) markCircle(objGrid, o.x, o.y, o.r, 2);
      }
      cb({ kind: 'sim', fov, rays: castView(this.wallGrid, objGrid, this.state.pose, fov, 48) });
    }, 125);
    return () => clearInterval(id);
  }

  // ---------- commands ----------
  setDestination(dest) {
    if (this.state.status === 'Navigating' || this.state.status === 'Rerouting') {
      this.stopNavigation(true);
    }
    const name = dest.name || 'Custom point';
    const path = findPath(this.currentPlanGrid(), this.state.pose, dest);
    if (!path) {
      this.log(`No path to ${name}`, 'error');
      return false;
    }
    const d = pathLength(path);
    this.update({
      destination: { x: dest.x, y: dest.y, name },
      path, distanceRemaining: d, eta: d / (MAX_SPEED * 0.8),
      status: this.state.status === 'Arrived' || this.state.status === 'Stopped' ? 'Idle' : this.state.status,
    });
    this.log(`Destination set: ${name}`);
    return true;
  }

  clearDestination() {
    if (this.isNavigating()) this.stopNavigation(true);
    this.update({ destination: null, path: [], distanceRemaining: null, eta: null, status: 'Idle' });
    this.log('Destination cleared');
  }

  startNavigation() {
    if (this.state.connection !== 'connected') return this.log('Not connected', 'error');
    if (!this.state.destination) return this.log('Select a destination first', 'warning');
    if (this.state.controlMode !== 'autonomous') this.setControlMode('autonomous');
    const path = findPath(this.currentPlanGrid(), this.state.pose, this.state.destination);
    if (!path) return this.log('Destination unreachable', 'error');
    this.waypoint = 1;
    this.legTime = 0;
    this.spawnedThisLeg = false;
    this.update({ path, status: 'Navigating', distanceRemaining: pathLength(path) });
    this.log(`Navigating to ${this.state.destination.name}`);
  }

  stopNavigation(silent = false) {
    this.update({ status: 'Stopped', speed: 0 });
    if (!silent) this.log('Navigation stopped', 'warning');
  }

  setControlMode(mode) {
    if (mode === this.state.controlMode) return;
    if (this.isNavigating()) this.stopNavigation(true);
    this.driveCmd = null;
    this.update({ controlMode: mode, status: mode === 'manual' ? 'Manual' : 'Idle', speed: 0 });
    this.log(mode === 'manual' ? 'Manual driving enabled' : 'Autonomous mode enabled');
  }

  drive(cmd) {
    if (this.state.controlMode !== 'manual') return;
    this.driveCmd = cmd;
  }

  // ---------- simulation ----------
  isNavigating() {
    return this.state.status === 'Navigating' || this.state.status === 'Rerouting';
  }

  currentPlanGrid() {
    if (!this.state.dynamicObstacles.length) return this.planGrid;
    const g = cloneGrid(this.planGrid);
    for (const o of this.state.dynamicObstacles) markCircle(g, o.x, o.y, o.r + 0.2);
    return g;
  }

  currentSenseGrid() {
    if (!this.state.dynamicObstacles.length) return this.senseGrid;
    const g = cloneGrid(this.senseGrid);
    for (const o of this.state.dynamicObstacles) markCircle(g, o.x, o.y, o.r);
    return g;
  }

  tick() {
    this.tickCount++;
    const now = Date.now();
    let { pose, speed, battery } = this.state;
    const patch = {};

    // expire dynamic obstacles
    const dyn = this.state.dynamicObstacles.filter((o) => o.until > now);
    if (dyn.length !== this.state.dynamicObstacles.length) {
      patch.dynamicObstacles = dyn;
      this.state.dynamicObstacles = dyn;
    }

    if (this.isNavigating()) {
      ({ pose, speed } = this.stepAutonomous(pose, now));
    } else if (this.state.controlMode === 'manual') {
      ({ pose, speed } = this.stepManual(pose));
    } else {
      speed = 0;
    }

    // battery: small idle drain plus drain proportional to speed
    battery = Math.max(0, battery - (0.004 + Math.abs(speed) * 0.05) * DT);
    patch.battery = battery;
    patch.pose = pose;
    patch.speed = speed;

    // LiDAR + obstacle detection (5 Hz)
    if (this.tickCount % 2 === 0) {
      const scan = castScan(this.currentSenseGrid(), pose, 90, 5);
      patch.scan = scan.filter((p) => p.hit).map((p) => ({ x: p.x, y: p.y }));
      // front cone, ±35°, in the direction of travel
      const facingBack = speed < -0.01;
      let min = Infinity;
      for (const p of scan) {
        const a = facingBack ? normalizeAngle(p.angle + Math.PI) : p.angle;
        if (Math.abs(a) <= 0.61) min = Math.min(min, p.range);
      }
      const detected = min < this.obstacleThreshold;
      patch.obstacle = {
        detected,
        distance: isFinite(min) ? min : null,
        message: detected
          ? `Obstacle ${min.toFixed(2)} m ${facingBack ? 'behind' : 'ahead'}`
          : 'No obstacles detected',
      };
    }

    if (this.state.distanceRemaining != null && this.isNavigating()) {
      const rem = this.remainingDistance(pose);
      patch.distanceRemaining = rem;
      patch.eta = rem / (MAX_SPEED * 0.8);
    }
    this.update(patch);
  }

  remainingDistance(pose) {
    const { path } = this.state;
    if (!path.length) return 0;
    let d = Math.hypot(path[this.waypoint]?.x - pose.x, path[this.waypoint]?.y - pose.y) || 0;
    for (let k = this.waypoint + 1; k < path.length; k++) {
      d += Math.hypot(path[k].x - path[k - 1].x, path[k].y - path[k - 1].y);
    }
    return d;
  }

  stepAutonomous(pose, now) {
    const { path } = this.state;
    if (now < this.rerouteUntil) return { pose, speed: 0 };
    if (this.state.status === 'Rerouting') {
      // replan around the new obstacle
      const newPath = findPath(this.currentPlanGrid(), pose, this.state.destination);
      if (newPath) {
        this.waypoint = 1;
        this.update({ path: newPath, status: 'Navigating' });
        this.log('New route found', 'success');
      } else {
        this.rerouteUntil = now + 1500; // wait for the obstacle to clear
        return { pose, speed: 0 };
      }
      return { pose, speed: 0 };
    }

    this.legTime += DT;
    this.maybeSpawnObstacle(pose, now);
    if (this.state.status === 'Rerouting') return { pose, speed: 0 };

    let target = path[this.waypoint];
    if (!target) return this.arrive(pose);
    let dist = Math.hypot(target.x - pose.x, target.y - pose.y);
    while (dist < 0.15) {
      this.waypoint++;
      target = path[this.waypoint];
      if (!target) return this.arrive(pose);
      dist = Math.hypot(target.x - pose.x, target.y - pose.y);
    }

    const desired = Math.atan2(target.y - pose.y, target.x - pose.x);
    const err = normalizeAngle(desired - pose.theta);
    const turn = Math.max(-MAX_TURN_RATE * DT, Math.min(MAX_TURN_RATE * DT, err));
    const isLast = this.waypoint === path.length - 1;
    let speed = MAX_SPEED * Math.max(0.2, Math.cos(err));
    if (isLast) speed = Math.min(speed, Math.max(0.15, dist));
    const theta = normalizeAngle(pose.theta + turn);
    return {
      pose: { x: pose.x + Math.cos(theta) * speed * DT, y: pose.y + Math.sin(theta) * speed * DT, theta },
      speed,
    };
  }

  arrive(pose) {
    const name = this.state.destination?.name || 'destination';
    this.update({ status: 'Arrived', path: [], distanceRemaining: 0, eta: 0 });
    this.log(`Arrived at ${name}`, 'success');
    return { pose, speed: 0 };
  }

  // Drops a random obstacle onto the planned route once per leg so the
  // dynamic rerouting flow can be demoed.
  maybeSpawnObstacle(pose, now) {
    if (!this.randomObstacles || this.spawnedThisLeg || this.legTime < 1.5) return;
    this.spawnedThisLeg = true;
    if (Math.random() > 0.6) return;
    const { path } = this.state;
    // find a point ~1.4 m ahead along the path
    let acc = 0, prev = pose, spot = null;
    for (let k = this.waypoint; k < path.length; k++) {
      const seg = Math.hypot(path[k].x - prev.x, path[k].y - prev.y);
      if (acc + seg >= 1.4) {
        const t = (1.4 - acc) / seg;
        spot = { x: prev.x + (path[k].x - prev.x) * t, y: prev.y + (path[k].y - prev.y) * t };
        break;
      }
      acc += seg; prev = path[k];
    }
    if (!spot) return;
    const goal = this.state.destination;
    if (Math.hypot(goal.x - spot.x, goal.y - spot.y) < 1.0) return;
    const obstacle = { x: spot.x, y: spot.y, r: 0.25, until: now + 12000, label: 'Box' };
    this.state.dynamicObstacles = [...this.state.dynamicObstacles, obstacle];
    this.rerouteUntil = now + 1200;
    this.update({ dynamicObstacles: this.state.dynamicObstacles, status: 'Rerouting', speed: 0 });
    this.log('Obstacle detected on route — rerouting', 'warning');
  }

  stepManual(pose) {
    const cmd = this.driveCmd;
    if (!cmd || (!cmd.linear && !cmd.angular)) return { pose, speed: 0 };
    const v = (cmd.linear || 0) * MANUAL_SPEED;
    const steer = (cmd.angular || 0) * MAX_STEER;
    // Ackermann bicycle model: heading changes only while moving.
    // Plan y axis points down, so a positive (left) steer turns counter-clockwise on screen.
    const theta = normalizeAngle(pose.theta - (v / WHEELBASE) * Math.tan(steer) * DT);
    const next = { x: pose.x + Math.cos(theta) * v * DT, y: pose.y + Math.sin(theta) * v * DT, theta };
    // collision check with a small footprint
    const grid = this.currentSenseGrid();
    const r = 0.15;
    const blocked = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].some(([dx, dy]) => !isFree(grid, next.x + dx, next.y + dy));
    if (blocked) {
      if (this.state.status !== 'Blocked') {
        this.update({ status: 'Blocked' });
        this.log('Bumper: path blocked', 'warning');
      }
      return { pose: { ...pose, theta }, speed: 0 };
    }
    if (this.state.status !== 'Manual') this.update({ status: 'Manual' });
    return { pose: next, speed: v };
  }
}
