// Floor plan of the simulated indoor environment (living room + garage),
// modelled after the RoomPlan -> Blender -> Gazebo world.
//
// Units are metres. Plan origin is the top-left corner, x grows right and
// y grows down (screen convention). The live ROS pose is converted into
// these coordinates by `worldToPlan` using the transform in Settings, so
// adjust WORLD_TRANSFORM (or the Settings screen) to match your Gazebo world.

export const PLAN = {
  width: 12,
  height: 8,
  wallThickness: 0.15,

  // Wall segments: [x1, y1, x2, y2]. Gaps between segments are doorways.
  walls: [
    // outer shell
    [0, 0, 12, 0],
    [12, 0, 12, 8],
    [12, 8, 0, 8],
    [0, 8, 0, 0],
    // living room / garage divider with two doorways
    [6.2, 0, 6.2, 1.0],
    [6.2, 2.0, 6.2, 4.8],
    [6.2, 5.8, 6.2, 8],
    // bathroom
    [4.4, 2.4, 6.2, 2.4],
    [4.4, 4.4, 6.2, 4.4],
    [4.4, 2.4, 4.4, 2.9],
    [4.4, 3.9, 4.4, 4.4],
    // kitchen half wall
    [2.8, 5.2, 4.4, 5.2],
  ],

  // Furniture / static obstacles: { x, y, w, h, label }
  furniture: [
    { x: 2.4, y: 0.4, w: 2.2, h: 0.8, label: 'Sofa' },
    { x: 0.15, y: 1.0, w: 0.5, h: 1.6, label: 'TV' },
    { x: 2.0, y: 2.9, w: 0.7, h: 0.7, label: 'Chair' },
    { x: 0.6, y: 4.6, w: 1.0, h: 1.8, label: 'Dining' },
    { x: 3.4, y: 5.4, w: 0.9, h: 0.8, label: 'Fridge' },
    { x: 4.6, y: 5.4, w: 0.8, h: 0.7, label: 'Stove' },
    { x: 2.6, y: 7.25, w: 3.0, h: 0.6, label: 'Counter' },
    { x: 5.45, y: 2.55, w: 0.6, h: 0.6, label: 'WC' },
    { x: 7.0, y: 0.6, w: 1.4, h: 0.9, label: 'Couch' },
    { x: 8.8, y: 0.6, w: 1.4, h: 0.9, label: 'Couch' },
    { x: 7.2, y: 3.4, w: 1.4, h: 1.0, label: 'Table' },
    { x: 11.25, y: 1.0, w: 0.6, h: 5.0, label: 'Shelves' },
    { x: 6.4, y: 6.2, w: 0.9, h: 1.0, label: 'Freezer' },
    { x: 7.9, y: 7.1, w: 2.2, h: 0.7, label: 'Washer' },
    { x: 9.6, y: 3.0, w: 0.6, h: 0.6, label: 'Chair' },
    { x: 9.4, y: 5.0, w: 0.6, h: 0.6, label: 'Chair' },
  ],

  // Named rooms (for labels and "where is the car" text)
  rooms: [
    { name: 'Living Room', x: 0, y: 0, w: 4.4, h: 5.2 },
    { name: 'Hallway', x: 4.4, y: 0, w: 1.8, h: 2.4 },
    { name: 'Bathroom', x: 4.4, y: 2.4, w: 1.8, h: 2.0 },
    { name: 'Kitchen', x: 0, y: 5.2, w: 6.2, h: 2.8 },
    { name: 'Hallway', x: 4.4, y: 4.4, w: 1.8, h: 0.8 },
    { name: 'Garage', x: 6.2, y: 0, w: 5.8, h: 8 },
  ],

  // Quick-pick destinations shown under the map
  presets: [
    { name: 'Living Room', x: 1.25, y: 3.4 },
    { name: 'Kitchen', x: 3.0, y: 6.6 },
    { name: 'Bathroom', x: 5.4, y: 3.9 },
    { name: 'Garage', x: 9.0, y: 2.4 },
    { name: 'Garage Door', x: 10.6, y: 6.6 },
  ],

  start: { x: 1.25, y: 3.4, theta: 0 },
};

// Default transform between the ROS "map"/"odom" frame and plan coordinates.
// planX = (worldX - originX) * scale ; planY = flipY ? (originY - worldY) : (worldY - originY)
export const WORLD_TRANSFORM = { originX: -6, originY: 4, flipY: true };

export function worldToPlan(x, y, t = WORLD_TRANSFORM) {
  return {
    x: x - t.originX,
    y: t.flipY ? t.originY - y : y - t.originY,
  };
}

export function planToWorld(x, y, t = WORLD_TRANSFORM) {
  return {
    x: x + t.originX,
    y: t.flipY ? t.originY - y : y + t.originY,
  };
}

// Heading conversion: ROS yaw is counter-clockwise from +x with y up.
export function yawToPlan(yaw, t = WORLD_TRANSFORM) {
  return t.flipY ? -yaw : yaw;
}

export function roomAt(x, y) {
  // smallest matching room wins (hallways sit inside bigger areas)
  let best = null;
  for (const r of PLAN.rooms) {
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
      if (!best || r.w * r.h < best.w * best.h) best = r;
    }
  }
  return best ? best.name : 'Unknown';
}
