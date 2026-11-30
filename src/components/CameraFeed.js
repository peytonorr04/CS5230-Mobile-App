import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useVehicle } from '../context/VehicleContext';
import { colors } from '../theme';

const STALE_MS = 3000;

// Live camera from the car. In live mode this shows the CompressedImage
// topic streamed through rosbridge; in mock mode it draws a simple
// first-person view of the floor plan from the simulated car.
export default function CameraFeed() {
  const { state, settings, subscribeCamera } = useVehicle();
  const [frame, setFrame] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    setFrame(null);
    const unsub = subscribeCamera((f) => setFrame({ ...f, at: Date.now() }));
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { if (unsub) unsub(); clearInterval(tick); };
    // resubscribe whenever the vehicle is recreated
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const stale = !frame || now - frame.at > STALE_MS;
  const live = state.source === 'live';
  const alert = state.obstacle.detected;

  return (
    <View style={[styles.frame, alert && styles.alert]}>
      {frame?.kind === 'image' && (
        <Image source={{ uri: frame.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />
      )}
      {frame?.kind === 'sim' && <SimView rays={frame.rays} fov={frame.fov} />}

      {stale && (
        <View style={styles.waiting}>
          <Text style={styles.waitingTitle}>
            {state.connection === 'connected' ? 'Waiting for camera…' : 'Not connected'}
          </Text>
          {live && <Text style={styles.waitingSub}>{settings.topics.camera}</Text>}
        </View>
      )}

      <View style={styles.badge}>
        <View style={[styles.dot, { backgroundColor: !stale ? (live ? colors.danger : colors.accent) : '#999' }]} />
        <Text style={styles.badgeText}>{live ? 'LIVE CAMERA' : 'SIM CAMERA'}</Text>
      </View>
      {alert && (
        <View style={styles.alertBadge}><Text style={styles.alertText}>{state.obstacle.message}</Text></View>
      )}
    </View>
  );
}

// ---- simulated first-person view ----
const W = 320, H = 240;
const CAM_HEIGHT = 0.2;   // m
const WALL_HEIGHT = 1.4;  // m
const OBJ_HEIGHT = { 1: 0.55, 2: 0.4 };

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.round(c * k + 245 * (1 - k) * 0.25);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function SimView({ rays, fov }) {
  const focal = W / 2 / Math.tan(fov / 2);
  const colW = W / rays.length;
  const cols = [];
  rays.forEach((r, i) => {
    const x = i * colW;
    const cos = Math.cos(r.angle);
    const wz = Math.max(0.05, r.wall * cos);
    const wTop = H / 2 - (focal * (WALL_HEIGHT - CAM_HEIGHT)) / wz;
    const wBot = H / 2 + (focal * CAM_HEIGHT) / wz;
    const wk = Math.max(0.35, 1 - r.wall / 9);
    cols.push(
      <Rect key={`w${i}`} x={x} y={wTop} width={colW + 0.6} height={wBot - wTop} fill={shade('#A7ACA6', wk)} />,
    );
    if (r.obj != null) {
      const oz = Math.max(0.05, r.obj * cos);
      const h = OBJ_HEIGHT[r.kind] || 0.5;
      const oTop = H / 2 - (focal * (h - CAM_HEIGHT)) / oz;
      const oBot = H / 2 + (focal * CAM_HEIGHT) / oz;
      const ok = Math.max(0.4, 1 - r.obj / 8);
      cols.push(
        <Rect key={`o${i}`} x={x} y={oTop} width={colW + 0.6} height={oBot - oTop} fill={shade(r.kind === 2 ? '#E9A13B' : '#9C8A70', ok)} />,
      );
    }
  });
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="ceil" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#E8E6E0" />
          <Stop offset="1" stopColor="#C9C6BE" />
        </LinearGradient>
        <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#8F8B80" />
          <Stop offset="1" stopColor="#D6D1C4" />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={W} height={H / 2} fill="url(#ceil)" />
      <Rect x={0} y={H / 2} width={W} height={H / 2} fill="url(#floor)" />
      {cols}
    </Svg>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%', aspectRatio: 4 / 3, backgroundColor: '#111', borderRadius: 12, overflow: 'hidden',
    borderWidth: 2, borderColor: 'transparent',
  },
  alert: { borderColor: colors.danger },
  waiting: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1a1d1b' },
  waitingTitle: { color: '#E6ECE8', fontWeight: '600' },
  waitingSub: { color: '#9DA9A2', fontSize: 12, marginTop: 4 },
  badge: {
    position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  alertBadge: {
    position: 'absolute', bottom: 10, left: 10, right: 10, backgroundColor: 'rgba(214,69,69,0.9)',
    borderRadius: 6, paddingVertical: 5, alignItems: 'center',
  },
  alertText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
