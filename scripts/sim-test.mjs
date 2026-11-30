import { PLAN } from '../src/core/floorplan.js';
import { createGrid, findPath, pathLength, isFree } from '../src/core/astar.js';
import { MockVehicle } from '../src/core/mockVehicle.js';
const g = createGrid(PLAN, 0.2);
console.log('start free', isFree(g, PLAN.start.x, PLAN.start.y));
for (const a of PLAN.presets) for (const b of PLAN.presets) if (a!==b) {
  const p = findPath(g, a, b);
  if (!p) console.log('NO PATH', a.name, '->', b.name);
}
for (const a of PLAN.presets) console.log(a.name, isFree(g,a.x,a.y), pathLength(findPath(g, PLAN.start, a)||[]).toFixed(2));
// run a mock drive
const v = new MockVehicle({ randomObstacles: true });
v.connect();
await new Promise(r=>setTimeout(r,800));
v.setDestination(PLAN.presets[4]); v.startNavigation();
const t0=Date.now();
await new Promise(r=>{ const i=setInterval(()=>{ const s=v.getState(); if(s.status==='Arrived'||Date.now()-t0>60000){clearInterval(i);r();}},200);});
const s=v.getState();
console.log(s.status, ((Date.now()-t0)/1000).toFixed(1)+'s', s.pose, s.battery.toFixed(2), s.room);
console.log(s.events.map(e=>e.text).reverse().join(' | '));
v.setControlMode('manual'); v.drive({linear:1,angular:0});
await new Promise(r=>setTimeout(r,3000)); console.log(v.getState().status, v.getState().pose);
v.dispose();
process.exit(0);
