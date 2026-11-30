# AV Monitor: 3 Blind Mice

Mobile app for the CS 5230 Connected & Autonomous Vehicle project. It monitors and controls the
ROS 2 Jazzy / Gazebo Harmonic Ackermann vehicle through **rosbridge** (WebSocket). Built with
**React Native (Expo) + JavaScript**, as planned in the project update.

| Tab | What it does |
|---|---|
| **Home** | Connection status, speed, mode, battery, destination, current room, ETA, recent events |
| **Map** | Floor plan of the living room + garage world with the live vehicle pose, planned path, LiDAR returns, plus the car's camera feed (Map / Camera / Both; stacked on phones, side by side on wide screens). Tap the map or a room chip to pick a destination, then **Set Destination** / **Start Navigation** |
| **Environment** | Obstacle detection banner, LiDAR / Odometry / Camera health, nearest obstacle bar, LiDAR radar view |
| **Controls** | Autonomous / Manual toggle, Start / Stop navigation, press-and-hold D-pad for manual driving |
| **Settings** | Mock vs. live source, rosbridge URL, topic names, map alignment, thresholds |

## Run it

Requirements: Node 18+ and the **Expo Go** app on your phone (or an Android emulator / iOS simulator).

```bash
cd av-monitor
npm install
npx expo install --fix   # aligns native package versions with your installed Expo SDK
npx expo start           # scan the QR code with Expo Go
```

The app starts in **Mock vehicle** mode (phase P1). The simulated car plans routes with A*
on a 10 cm occupancy grid, drives with an Ackermann bicycle model, sweeps a simulated
LiDAR, drains its battery, and sometimes drops a box onto its route so the
**obstacle → reroute** flow can be demoed with no ROS machine.

Run `npm run test:sim` to check the planner and simulation headlessly. It drives to the garage door and prints the event log.

## Connect to ROS 2 (phases P2–P3)

On the Ubuntu / ROS 2 Jazzy machine:

```bash
sudo apt install ros-jazzy-rosbridge-suite
source /opt/ros/jazzy/setup.bash
ros2 launch rosbridge_server rosbridge_websocket_launch.xml   # listens on port 9090
hostname -I                                                   # note the IP
```

Make sure Gazebo topics are bridged into ROS 2 (`ros_gz_bridge` for `/odom`, `/scan` and the camera; see *Our car* below). Then in the app: **Settings → ROS 2 (rosbridge)**, set the URL to `ws://<that-ip>:9090`,
and tap **Save & Apply**. The phone and the ROS machine must be on the same network.

### Topics (all editable in Settings)

| Purpose | Default | Type | Direction |
|---|---|---|---|
| Pose + speed | `/odom` | `nav_msgs/msg/Odometry` | subscribe (10 Hz) |
| LiDAR / obstacles | `/scan` | `sensor_msgs/msg/LaserScan` | subscribe (4 Hz) |
| Camera feed | `/camera/image_raw/compressed` | `sensor_msgs/msg/CompressedImage` | subscribe (10 fps while visible, 0.5 Hz otherwise) |
| Battery | `/battery_state` | `sensor_msgs/msg/BatteryState` | subscribe (optional) |
| Planned path | `/plan` | `nav_msgs/msg/Path` | subscribe (optional) |
| Nav status | `/navigate_to_pose/_action/status` | `action_msgs/msg/GoalStatusArray` | subscribe (optional) |
| Destination | `/goal_pose` | `geometry_msgs/msg/PoseStamped` | publish |
| Manual drive (default) | `/velocity` + `/steering_angle` | `std_msgs/msg/Float64` (m/s, rad) | publish @ 10 Hz while held |
| Manual drive (Twist mode) | `/cmd_vel` | `geometry_msgs/msg/Twist` | publish @ 10 Hz while held |
| Stop | `/navigate_to_pose/_action/cancel_goal` | `action_msgs/srv/CancelGoal` | service call + zero speed/steering |

`/goal_pose` is what Nav2's BT navigator listens to. If you use your own A* node instead, have it
subscribe to `/goal_pose` and publish its result on `/plan` so it shows on the map. Leave
optional fields blank if your stack doesn't provide them.

### Our car: gazebo_ackermann_steering_vehicle

The [workabotic Ackermann vehicle](https://github.com/workabotic/gazebo_ackermann_steering_vehicle) out of the box publishes only `/camera/image_raw`, `/camera/info`, `/tf`, `/joint_states` and `/clock`, and is driven with `/velocity` (m/s, max 2.0) and `/steering_angle` (rad, max ±0.61). The app's defaults already match the drive topics. Two additions are needed on the ROS side:

**1. Odometry (for the car's position on the map).** Add the Gazebo odometry publisher to the vehicle model (inside a `<gazebo>` tag in the model file) and bridge it:

```xml
<gazebo>
  <plugin filename="gz-sim-odometry-publisher-system" name="gz::sim::systems::OdometryPublisher">
    <odom_frame>odom</odom_frame>
    <robot_base_frame>base_link</robot_base_frame>
    <odom_publish_frequency>20</odom_publish_frequency>
    <dimensions>2</dimensions>
  </plugin>
</gazebo>
```

```yaml
# add to config/ros_gz_bridge.yaml (check the Gazebo name with `gz topic -l`)
- ros_topic_name: "odom"
  gz_topic_name: "/model/ackermann_steering_vehicle/odometry"
  ros_type_name: "nav_msgs/msg/Odometry"
  gz_type_name: "gz.msgs.Odometry"
  direction: GZ_TO_ROS
```

Odometry starts at (0, 0) where the car spawns, so set **Settings → Map Alignment** so that (0, 0) lands on the spawn point. For example, spawning in the living room at plan point (1.25, 3.4) with Y flipped gives originX = -1.25, originY = 3.4.

**2. Compressed camera (for the live feed):** see the republish command below.

LiDAR (`/scan`) is on the navigation to-do list. Until it's bridged, the Environment tab shows LiDAR as *No data* and obstacle detection stays empty.

### Camera feed

The app shows the camera by subscribing to a **compressed** image topic through rosbridge. It only streams at full rate (Settings → Camera FPS, default 10) while the camera is on screen. If the car only publishes a raw `sensor_msgs/Image`, add a compressed copy:

```bash
sudo apt install ros-jazzy-image-transport-plugins
ros2 run image_transport republish raw compressed --ros-args \
  -r in:=/camera/image_raw -r out/compressed:=/camera/image_raw/compressed
```

In mock mode the camera shows a simple simulated first-person view of the floor plan.

A sensor shows **Active** if a message arrived in the last 2.5 s, **No data** if it's connected but silent, and **Offline** when disconnected.

### Map alignment

The floor plan (`src/core/floorplan.js`) is in metres with the origin at the top-left. ROS poses
are converted with `planX = x − originX`, `planY = originY − y` (Y flipped). The defaults
(`originX = -6`, `originY = 4`) assume the Gazebo world is centred on (0, 0). If the car shows up
in the wrong place, drive it to a known corner, read `/odom`, and adjust the values in
**Settings → Map Alignment**. Edit `PLAN.walls`, `furniture` and `presets` to match the
final Blender/Gazebo model exactly.

## Project structure

```
App.js                       tab navigation
src/core/                    plain JS, no React; reusable and testable in Node
  floorplan.js               walls, furniture, rooms, destination presets, frame transforms
  astar.js                   occupancy grid, A* (octile, no corner cutting), path smoothing, LiDAR ray-cast
  vehicleBase.js             shared state shape + observable store
  mockVehicle.js             P1 simulated vehicle
  rosbridge.js               dependency-free rosbridge v2 client (subscribe/publish/services, auto re-subscribe)
  liveVehicle.js             P2/P3 ROS 2 vehicle over rosbridge
  config.js                  default settings
src/context/VehicleContext.js  picks mock/live, persists settings (AsyncStorage)
src/components/              FloorMap (SVG), CameraFeed, shared UI
src/screens/                 Dashboard, Map, Environment, Controls, Settings
scripts/sim-test.mjs         headless simulation test
```

## Notes

- **D-pad**: up/down drive forward/back; left/right steer while rolling forward, because an Ackermann car can't turn in place. Releasing any button sends a zero Twist.
- **Changing modes** (Autonomous ↔ Manual) stops any active navigation first.
- **Android release builds** need cleartext WebSocket traffic allowed for `ws://` (use `expo-build-properties` → `usesCleartextTraffic: true`). Expo Go already allows it. iOS local-network permissions are set in `app.json`.
