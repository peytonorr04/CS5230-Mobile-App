// Live vehicle (Phases P2-P3): talks to ROS 2 through rosbridge_server.
//
//   ros2 launch rosbridge_server rosbridge_websocket_launch.xml
//
// Subscribes to odometry, LiDAR, camera, battery, the planned path and the
// Nav2 action status; publishes goal poses and manual Twist commands.

import { RosbridgeClient, yawFromQuaternion, quaternionFromYaw, rosNow } from './rosbridge';
import { worldToPlan, planToWorld, yawToPlan } from './floorplan';
import { pathLength } from './astar';
import {
  VehicleBase, SENSOR_ACTIVE, SENSOR_STALE, SENSOR_OFF, normalizeAngle,
} from './vehicleBase';

const STALE_MS = 2500;

// action_msgs/msg/GoalStatus codes
const GOAL = { ACCEPTED: 1, EXECUTING: 2, CANCELING: 3, SUCCEEDED: 4, CANCELED: 5, ABORTED: 6 };

export class LiveVehicle extends VehicleBase {
  constructor(settings) {
    super('live');
    this.settings = settings;
    this.client = null;
    this.lastSeen = { lidar: 0, odometry: 0, camera: 0 };
    this.healthTimer = null;
    this.reconnectTimer = null;
    this.driveTimer = null;
    this.driveCmd = null;
    this.wantConnected = false;
    this.lastGoalStatus = null;
    this.cameraViewers = new Set();
    this.camMode = null;
    this.camUnsub = null;
    this.update({ battery: null });
  }

  get t() { return this.settings.topics; }

  connect() {
    this.wantConnected = true;
    clearTimeout(this.reconnectTimer);
    this.update({ connection: 'connecting', connectionDetail: this.settings.rosbridgeUrl });

    const client = new RosbridgeClient(this.settings.rosbridgeUrl);
    this.client = client;
    client.on('open', () => {
      this.update({ connection: 'connected', connectionDetail: this.settings.rosbridgeUrl });
      this.log('System connected', 'success');
    });
    client.on('error', () => {
      this.update({ connectionDetail: `Cannot reach ${this.settings.rosbridgeUrl}` });
    });
    client.on('close', () => {
      if (this.client !== client) return;
      const wasConnected = this.state.connection === 'connected';
      this.update({ connection: this.wantConnected ? 'error' : 'disconnected', speed: 0 });
      if (wasConnected) this.log('Connection lost', 'error');
      if (this.wantConnected && this.settings.autoReconnect) {
        this.reconnectTimer = setTimeout(() => this.connect(), 3000);
      }
    });

    this.camMode = null;
    this.camUnsub = null;
    this.subscribeAll(client);
    client.connect();

    clearInterval(this.healthTimer);
    this.healthTimer = setInterval(() => this.checkHealth(), 1000);
  }

  disconnect() {
    this.wantConnected = false;
    clearTimeout(this.reconnectTimer);
    clearInterval(this.healthTimer);
    this.stopDriveLoop();
    if (this.client) { const c = this.client; this.client = null; c.close(); }
    this.update({
      connection: 'disconnected', speed: 0,
      sensors: { lidar: SENSOR_OFF, odometry: SENSOR_OFF, camera: SENSOR_OFF },
    });
  }

  dispose() { this.cameraViewers.clear(); this.disconnect(); super.dispose(); }

  // ---------- camera ----------
  // cb receives { kind: 'image', uri } with a data: URI per frame.
  subscribeCamera(cb) {
    this.cameraViewers.add(cb);
    this.updateCameraSub();
    return () => {
      this.cameraViewers.delete(cb);
      this.updateCameraSub();
    };
  }

  updateCameraSub() {
    const client = this.client;
    const topic = this.t.camera;
    if (!client || !topic) return;
    const mode = this.cameraViewers.size ? 'feed' : 'heartbeat';
    if (mode === this.camMode) return;
    if (this.camUnsub) this.camUnsub();
    const fps = Math.max(1, Math.min(30, this.settings.cameraFps || 10));
    this.camUnsub = client.subscribe(topic, undefined, (m) => this.handleCamera(m), {
      throttle_rate: mode === 'feed' ? Math.round(1000 / fps) : 2000,
      queue_length: 1,
    });
    this.camMode = mode;
  }

  handleCamera(m) {
    this.lastSeen.camera = Date.now();
    if (!this.cameraViewers.size || !m || m.data == null) return;
    const fmt = String(m.format || '').toLowerCase();
    if (!fmt) return; // raw sensor_msgs/Image can't be shown directly; use a /compressed topic
    const data = typeof m.data === 'string' ? m.data : bytesToBase64(m.data);
    const mime = fmt.includes('png') ? 'image/png' : 'image/jpeg';
    const frame = { kind: 'image', uri: `data:${mime};base64,${data}`, raw: false };
    this.cameraViewers.forEach((cb) => cb(frame));
  }

  subscribeAll(client) {
    const T = this.t;
    const tf = this.settings.transform;

    client.subscribe(T.odom, 'nav_msgs/msg/Odometry', (m) => {
      this.lastSeen.odometry = Date.now();
      const p = m.pose.pose.position;
      const plan = worldToPlan(p.x, p.y, tf);
      const theta = yawToPlan(yawFromQuaternion(m.pose.pose.orientation), tf);
      const speed = m.twist.twist.linear.x;
      const patch = { pose: { x: plan.x, y: plan.y, theta }, speed };
      if (this.state.destination && this.state.status === 'Navigating' && this.state.path.length) {
        const rem = this.remainingAlongPath(plan);
        patch.distanceRemaining = rem;
        patch.eta = Math.abs(speed) > 0.05 ? rem / Math.abs(speed) : this.state.eta;
      }
      this.update(patch);
    }, { throttle_rate: 100, queue_length: 1 });

    client.subscribe(T.scan, 'sensor_msgs/msg/LaserScan', (m) => {
      this.lastSeen.lidar = Date.now();
      this.handleScan(m);
    }, { throttle_rate: 250, queue_length: 1 });

    // Camera: slow heartbeat by default, full frame rate only while a
    // CameraFeed is on screen (see subscribeCamera).
    this.camMode = null;
    this.camUnsub = null;
    this.updateCameraSub();

    if (T.battery) {
      client.subscribe(T.battery, 'sensor_msgs/msg/BatteryState', (m) => {
        let pct = m.percentage;
        if (pct != null && pct <= 1) pct *= 100;
        if (pct != null && isFinite(pct)) this.update({ battery: pct });
      }, { throttle_rate: 1000, queue_length: 1 });
    }

    if (T.plan) {
      client.subscribe(T.plan, 'nav_msgs/msg/Path', (m) => {
        const path = (m.poses || []).map((ps) => worldToPlan(ps.pose.position.x, ps.pose.position.y, tf));
        // downsample long Nav2 paths for drawing
        const step = Math.max(1, Math.floor(path.length / 150));
        const slim = path.filter((_, i) => i % step === 0 || i === path.length - 1);
        this.update({ path: slim, distanceRemaining: pathLength(slim) });
      }, { throttle_rate: 500, queue_length: 1 });
    }

    if (T.navStatus) {
      client.subscribe(T.navStatus, 'action_msgs/msg/GoalStatusArray', (m) => {
        const list = m.status_list || [];
        if (!list.length) return;
        const s = list[list.length - 1].status;
        if (s === this.lastGoalStatus) return;
        this.lastGoalStatus = s;
        this.handleGoalStatus(s);
      }, { queue_length: 1 });
    }
  }

  handleGoalStatus(s) {
    const name = this.state.destination?.name || 'destination';
    if (s === GOAL.EXECUTING || s === GOAL.ACCEPTED) {
      if (this.state.status !== 'Navigating') this.update({ status: 'Navigating' });
    } else if (s === GOAL.SUCCEEDED) {
      this.update({ status: 'Arrived', distanceRemaining: 0, eta: 0 });
      this.log(`Arrived at ${name}`, 'success');
    } else if (s === GOAL.ABORTED) {
      this.update({ status: 'Stopped' });
      this.log('Navigation aborted by planner', 'error');
    } else if (s === GOAL.CANCELED) {
      this.update({ status: 'Stopped' });
    }
  }

  handleScan(m) {
    const tf = this.settings.transform;
    const { pose } = this.state;
    const yawWorld = tf.flipY ? -pose.theta : pose.theta;
    const world = planToWorld(pose.x, pose.y, tf);
    const ranges = m.ranges || [];
    const pts = [];
    let min = Infinity;
    const step = Math.max(1, Math.floor(ranges.length / 120));
    for (let i = 0; i < ranges.length; i++) {
      const r = ranges[i];
      if (r == null || !isFinite(r) || r < m.range_min || r > m.range_max) continue;
      const a = m.angle_min + i * m.angle_increment;
      if (Math.abs(normalizeAngle(a)) <= 0.61) min = Math.min(min, r);
      if (i % step === 0) {
        const wa = yawWorld + a;
        pts.push(worldToPlan(world.x + Math.cos(wa) * r, world.y + Math.sin(wa) * r, tf));
      }
    }
    const thr = this.settings.obstacleThreshold;
    const detected = min < thr;
    const wasDetected = this.state.obstacle.detected;
    this.update({
      scan: pts,
      obstacle: {
        detected,
        distance: isFinite(min) ? min : null,
        message: detected ? `Obstacle ${min.toFixed(2)} m ahead` : 'No obstacles detected',
      },
    });
    if (detected && !wasDetected) this.log(`Obstacle detected (${min.toFixed(2)} m)`, 'warning');
  }

  checkHealth() {
    const now = Date.now();
    const status = (k) => {
      if (this.state.connection !== 'connected') return SENSOR_OFF;
      return now - this.lastSeen[k] < STALE_MS ? SENSOR_ACTIVE : SENSOR_STALE;
    };
    const sensors = { lidar: status('lidar'), odometry: status('odometry'), camera: status('camera') };
    const prev = this.state.sensors;
    if (sensors.lidar !== prev.lidar || sensors.odometry !== prev.odometry || sensors.camera !== prev.camera) {
      this.update({ sensors });
      if (sensors.odometry === SENSOR_ACTIVE && sensors.lidar === SENSOR_ACTIVE
        && (prev.odometry !== SENSOR_ACTIVE || prev.lidar !== SENSOR_ACTIVE)) {
        this.log('Sensors initialized', 'success');
      }
    }
    if (Math.abs(this.state.speed) > 0 && now - this.lastSeen.odometry > STALE_MS) this.update({ speed: 0 });
  }

  remainingAlongPath(p) {
    const { path } = this.state;
    if (!path.length) return null;
    let best = 0, bestD = Infinity;
    path.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return bestD + pathLength(path.slice(best));
  }

  // ---------- commands ----------
  setDestination(dest) {
    this.update({
      destination: { x: dest.x, y: dest.y, name: dest.name || 'Custom point' },
      path: [], distanceRemaining: null, eta: null,
    });
    this.log(`Destination set: ${dest.name || 'Custom point'}`);
    return true;
  }

  clearDestination() {
    if (this.state.status === 'Navigating') this.stopNavigation(true);
    this.update({ destination: null, path: [], distanceRemaining: null, eta: null, status: 'Idle' });
    this.log('Destination cleared');
  }

  startNavigation() {
    if (!this.client?.isOpen) return this.log('Not connected', 'error');
    const d = this.state.destination;
    if (!d) return this.log('Select a destination first', 'warning');
    if (this.state.controlMode !== 'autonomous') this.setControlMode('autonomous');
    const tf = this.settings.transform;
    const w = planToWorld(d.x, d.y, tf);
    const yaw = Math.atan2(w.y - planToWorld(this.state.pose.x, this.state.pose.y, tf).y,
      w.x - planToWorld(this.state.pose.x, this.state.pose.y, tf).x);
    this.client.publish(this.t.goal, 'geometry_msgs/msg/PoseStamped', {
      header: { frame_id: this.settings.mapFrame, stamp: rosNow() },
      pose: { position: { x: w.x, y: w.y, z: 0 }, orientation: quaternionFromYaw(yaw) },
    });
    this.lastGoalStatus = null;
    this.update({ status: 'Navigating' });
    this.log(`Navigating to ${d.name}`);
  }

  stopNavigation(silent = false) {
    if (this.client?.isOpen) {
      if (this.t.cancelService) {
        // Empty goal_info (zero UUID + zero stamp) cancels every active goal.
        this.client.callService(this.t.cancelService, 'action_msgs/srv/CancelGoal', {
          goal_info: { goal_id: { uuid: new Array(16).fill(0) }, stamp: { sec: 0, nanosec: 0 } },
        }).catch((e) => this.log(`Cancel failed: ${e.message}`, 'error'));
      }
      this.publishStop();
    }
    this.update({ status: 'Stopped', speed: 0 });
    if (!silent) this.log('Navigation stopped', 'warning');
  }

  setControlMode(mode) {
    if (mode === this.state.controlMode) return;
    if (this.state.status === 'Navigating') this.stopNavigation(true);
    this.stopDriveLoop();
    this.update({ controlMode: mode, status: mode === 'manual' ? 'Manual' : 'Idle' });
    this.log(mode === 'manual' ? 'Manual driving enabled' : 'Autonomous mode enabled');
  }

  // Manual driving: re-publish the Twist at 10 Hz while a button is held,
  // because most controllers time out if commands stop arriving.
  drive(cmd) {
    if (this.state.controlMode !== 'manual') return;
    this.driveCmd = cmd;
    if (cmd && (cmd.linear || cmd.angular)) {
      if (!this.driveTimer) {
        this.driveTimer = setInterval(() => {
          if (this.driveCmd) this.publishDrive(this.driveCmd);
        }, 100);
      }
      this.publishDrive(cmd);
    } else {
      this.stopDriveLoop();
    }
  }

  stopDriveLoop() {
    clearInterval(this.driveTimer);
    this.driveTimer = null;
    this.driveCmd = null;
    this.publishStop();
  }

  // cmd = { linear: -1..1, angular: -1..1 } (angular > 0 = turn left)
  publishDrive(cmd) {
    const s = this.settings;
    if (s.driveMode === 'twist') {
      this.publishTwist(cmd.linear * s.maxLinear, cmd.angular * s.maxAngular);
    } else {
      this.publishAckermann(cmd.linear * s.maxLinear, cmd.angular * s.maxSteer);
    }
  }

  publishStop() {
    if (this.settings.driveMode === 'twist') this.publishTwist(0, 0);
    else this.publishAckermann(0, 0);
  }

  // gazebo_ackermann_steering_vehicle: /velocity (m/s) + /steering_angle (rad)
  publishAckermann(velocity, steering) {
    if (!this.client?.isOpen) return;
    this.client.publish(this.t.velocity, 'std_msgs/msg/Float64', { data: velocity });
    this.client.publish(this.t.steering, 'std_msgs/msg/Float64', { data: steering });
  }

  publishTwist(linear, angular) {
    if (!this.client?.isOpen) return;
    this.client.publish(this.t.cmdVel, 'geometry_msgs/msg/Twist', {
      linear: { x: linear, y: 0, z: 0 },
      angular: { x: 0, y: 0, z: angular },
    });
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function bytesToBase64(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    out += B64[a >> 2] + B64[((a & 3) << 4) | ((b ?? 0) >> 4)]
      + (b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)])
      + (c === undefined ? '=' : B64[c & 63]);
  }
  return out;
}
