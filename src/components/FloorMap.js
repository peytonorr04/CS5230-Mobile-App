import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, {
  Circle, G, Line, Path, Polygon, Polyline, Rect, Text as SvgText,
} from 'react-native-svg';
import { PLAN } from '../core/floorplan';
import { colors } from '../theme';

// Top-down floor plan with vehicle, route, LiDAR returns and destination.
// Tapping the map calls onPick({x, y}) in plan metres.
export default function FloorMap({
  state, pending, onPick, showScan = true, showLabels = true,
}) {
  const [width, setWidth] = useState(0);
  const scale = width / PLAN.width;
  const height = PLAN.height * scale;
  const { pose, path, destination, scan, dynamicObstacles } = state;
  const target = pending || destination;

  const handlePress = (e) => {
    if (!onPick || !scale) return;
    const { locationX, locationY } = e.nativeEvent;
    onPick({ x: locationX / scale, y: locationY / scale });
  };

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ width: '100%' }}>
      {width > 0 && (
        <Pressable onPress={handlePress}>
          <Svg width={width} height={height} viewBox={`0 0 ${PLAN.width} ${PLAN.height}`}>
            <Rect x={0} y={0} width={PLAN.width} height={PLAN.height} fill={colors.floor} />

            {showLabels && PLAN.rooms.filter((r) => r.w * r.h > 3).map((r) => (
              <SvgText
                key={`${r.name}-${r.x}`}
                x={r.x + r.w / 2}
                y={r.y + r.h / 2}
                fontSize={0.32}
                fill="#B4B0A4"
                textAnchor="middle"
                fontWeight="600"
              >
                {r.name.toUpperCase()}
              </SvgText>
            ))}

            {PLAN.furniture.map((f, i) => (
              <Rect key={i} x={f.x} y={f.y} width={f.w} height={f.h} rx={0.06} fill={colors.furniture} />
            ))}

            {PLAN.walls.map(([x1, y1, x2, y2], i) => (
              <Line
                key={i}
                x1={x1} y1={y1} x2={x2} y2={y2}
                stroke={colors.wall}
                strokeWidth={PLAN.wallThickness}
                strokeLinecap="square"
              />
            ))}

            {dynamicObstacles.map((o, i) => (
              <Rect
                key={`o${i}`}
                x={o.x - o.r} y={o.y - o.r} width={o.r * 2} height={o.r * 2} rx={0.05}
                fill="#E9A13B" stroke="#B8761C" strokeWidth={0.04}
              />
            ))}

            {showScan && scan.map((p, i) => (
              <Circle key={`s${i}`} cx={p.x} cy={p.y} r={0.045} fill={colors.danger} opacity={0.55} />
            ))}

            {path.length > 1 && (
              <Polyline
                points={path.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={colors.accent}
                strokeWidth={0.08}
                strokeDasharray="0.2,0.12"
                strokeLinejoin="round"
              />
            )}

            {target && <Pin x={target.x} y={target.y} faded={!!pending && pending !== destination} />}

            <Vehicle pose={pose} />
          </Svg>
        </Pressable>
      )}
    </View>
  );
}

function Vehicle({ pose }) {
  const deg = (pose.theta * 180) / Math.PI;
  return (
    <G transform={`translate(${pose.x} ${pose.y}) rotate(${deg})`}>
      <Circle r={0.42} fill={colors.accent} opacity={0.18} />
      <Circle r={0.27} fill={colors.accent} stroke={colors.white} strokeWidth={0.05} />
      <Polygon points="0.16,0 -0.09,0.12 -0.09,-0.12" fill={colors.white} />
    </G>
  );
}

function Pin({ x, y, faded }) {
  // map-pin drawn in a 1-unit box, tip at (0, 0)
  return (
    <G transform={`translate(${x} ${y})`} opacity={faded ? 0.55 : 1}>
      <Path
        d="M0 0 C -0.12 -0.18 -0.28 -0.32 -0.28 -0.5 A 0.28 0.28 0 1 1 0.28 -0.5 C 0.28 -0.32 0.12 -0.18 0 0 Z"
        fill={colors.danger}
      />
      <Circle cx={0} cy={-0.5} r={0.1} fill={colors.white} />
    </G>
  );
}
