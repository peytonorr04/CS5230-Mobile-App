import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Polygon } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useVehicle } from '../context/VehicleContext';
import { Card, Screen, SectionTitle } from '../components/ui';
import { SENSOR_ACTIVE, SENSOR_STALE } from '../core/vehicleBase';
import { colors } from '../theme';

const SENSORS = [
  { key: 'lidar', label: 'LiDAR', icon: 'radio-outline' },
  { key: 'odometry', label: 'Odometry', icon: 'speedometer-outline' },
  { key: 'camera', label: 'Camera', icon: 'camera-outline' },
];

export default function EnvironmentScreen() {
  const { state, settings } = useVehicle();
  const { obstacle, sensors } = state;
  const detected = obstacle.detected;

  return (
    <Screen title="Environment">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.obstacle, { backgroundColor: detected ? colors.dangerSoft : colors.primarySoft }]}>
          <View style={[styles.obstacleIcon, { backgroundColor: detected ? '#F6CFCB' : '#CFE3D7' }]}>
            <Ionicons name="warning-outline" size={26} color={detected ? colors.danger : colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.obstacleTitle}>Obstacle Detection</Text>
            <Text style={styles.obstacleText}>{obstacle.message}</Text>
          </View>
        </View>

        <Card>
          <SectionTitle>Sensor Status</SectionTitle>
          {SENSORS.map((s, i) => {
            const v = sensors[s.key];
            const color = v === SENSOR_ACTIVE ? colors.accent : v === SENSOR_STALE ? colors.warning : '#A8AFAB';
            return (
              <View key={s.key} style={[styles.sensorRow, i < SENSORS.length - 1 && styles.divider]}>
                <Ionicons name={s.icon} size={18} color={colors.muted} style={{ width: 28 }} />
                <Text style={styles.sensorName}>{s.label}</Text>
                <View style={[styles.dot, { backgroundColor: color }]} />
                <Text style={[styles.sensorValue, { color }]}>{v}</Text>
              </View>
            );
          })}
        </Card>

        <Card>
          <SectionTitle>Proximity</SectionTitle>
          <ProximityBar distance={obstacle.distance} threshold={settings.obstacleThreshold} />
          <Radar state={state} threshold={settings.obstacleThreshold} />
          <Text style={styles.caption}>LiDAR returns around the vehicle (front is up, rings every 1 m)</Text>
        </Card>
      </ScrollView>
    </Screen>
  );
}

function ProximityBar({ distance, threshold }) {
  const max = 3;
  const d = distance == null ? max : Math.min(distance, max);
  const pct = 1 - d / max;
  const color = distance != null && distance < threshold ? colors.danger
    : distance != null && distance < threshold * 2 ? colors.warning : colors.accent;
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={styles.barRow}>
        <Text style={styles.barLabel}>Nearest obstacle ahead</Text>
        <Text style={[styles.barValue, { color }]}>{distance == null ? '—' : `${distance.toFixed(2)} m`}</Text>
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${Math.max(4, pct * 100)}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function Radar({ state, threshold }) {
  const size = 220;
  const range = 3; // metres shown
  const k = size / 2 / range;
  const { pose, scan } = state;
  // transform plan points into a vehicle-centred frame, heading pointing up
  const pts = scan.map((p) => {
    const dx = p.x - pose.x, dy = p.y - pose.y;
    const c = Math.cos(-pose.theta), s = Math.sin(-pose.theta);
    const fx = dx * c - dy * s; // forward
    const fy = dx * s + dy * c; // right
    return { x: size / 2 + fy * k, y: size / 2 - fx * k, d: Math.hypot(dx, dy) };
  }).filter((p) => p.d <= range);
  const cone = 0.61;
  const tr = threshold * k;
  return (
    <View style={{ alignItems: 'center' }}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill="#F7F6F2" stroke={colors.border} />
        {[1, 2].map((r) => (
          <Circle key={r} cx={size / 2} cy={size / 2} r={r * k} fill="none" stroke={colors.border} strokeDasharray="4,4" />
        ))}
        <Polygon
          points={`${size / 2},${size / 2} ${size / 2 + Math.sin(-cone) * tr},${size / 2 - Math.cos(cone) * tr} ${size / 2 + Math.sin(cone) * tr},${size / 2 - Math.cos(cone) * tr}`}
          fill={colors.warning}
          opacity={0.18}
        />
        <Line x1={size / 2} y1={size / 2} x2={size / 2} y2={8} stroke={colors.border} />
        {pts.map((p, i) => (
          <Circle key={i} cx={p.x} cy={p.y} r={2.6} fill={p.d < threshold ? colors.danger : colors.primary} opacity={0.75} />
        ))}
        <G>
          <Circle cx={size / 2} cy={size / 2} r={9} fill={colors.accent} />
          <Polygon points={`${size / 2},${size / 2 - 6} ${size / 2 - 4},${size / 2 + 4} ${size / 2 + 4},${size / 2 + 4}`} fill="#fff" />
        </G>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  obstacle: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, padding: 16, gap: 14 },
  obstacleIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  obstacleTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  obstacleText: { color: colors.muted, marginTop: 3 },
  sensorRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sensorName: { flex: 1, fontSize: 15, color: colors.text },
  dot: { width: 9, height: 9, borderRadius: 5, marginRight: 8 },
  sensorValue: { fontSize: 14, fontWeight: '600', minWidth: 58 },
  barRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  barLabel: { color: colors.muted },
  barValue: { fontWeight: '700' },
  barTrack: { height: 10, backgroundColor: colors.tile, borderRadius: 5, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5 },
  caption: { color: colors.muted, fontSize: 12, textAlign: 'center', marginTop: 8 },
});
