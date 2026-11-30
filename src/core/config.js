// Default app settings. Everything here is editable on the Settings screen
// and persisted on the device.

import { WORLD_TRANSFORM } from './floorplan';

export const DEFAULT_SETTINGS = {
  source: 'mock',                       // 'mock' (P1) or 'live' (P2+, rosbridge)
  rosbridgeUrl: 'ws://192.168.1.100:9090',
  autoReconnect: true,

  topics: {
    odom: '/odom',                                   // nav_msgs/msg/Odometry
    scan: '/scan',                                   // sensor_msgs/msg/LaserScan
    camera: '/camera/image_raw/compressed',          // sensor_msgs/msg/CompressedImage (live feed + health)
    battery: '/battery_state',                       // sensor_msgs/msg/BatteryState (optional)
    plan: '/plan',                                   // nav_msgs/msg/Path (A* / Nav2 global plan)
    goal: '/goal_pose',                              // geometry_msgs/msg/PoseStamped (published)
    velocity: '/velocity',                           // std_msgs/msg/Float64, m/s (published, Ackermann mode)
    steering: '/steering_angle',                     // std_msgs/msg/Float64, rad (published, Ackermann mode)
    cmdVel: '/cmd_vel',                              // geometry_msgs/msg/Twist (published, Twist mode)
    navStatus: '/navigate_to_pose/_action/status',   // action_msgs/msg/GoalStatusArray (optional)
    cancelService: '/navigate_to_pose/_action/cancel_goal', // action_msgs/srv/CancelGoal (optional)
  },

  mapFrame: 'map',
  transform: { ...WORLD_TRANSFORM },   // ROS world frame -> app floor plan
  obstacleThreshold: 0.6,              // metres
  maxLinear: 0.5,                      // m/s for manual driving
  maxAngular: 1.0,                     // rad/s for manual driving (Twist mode)
  driveMode: 'ackermann',              // 'ackermann' (/velocity + /steering_angle) or 'twist' (/cmd_vel)
  maxSteer: 0.5,                       // rad, manual steering (car limit is 0.61)
  cameraFps: 10,                       // live camera frame rate over rosbridge
  randomObstacles: true,               // mock only: drop obstacles on the route
};

export function mergeSettings(saved) {
  if (!saved) return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    topics: { ...DEFAULT_SETTINGS.topics, ...(saved.topics || {}) },
    transform: { ...DEFAULT_SETTINGS.transform, ...(saved.transform || {}) },
  };
}
