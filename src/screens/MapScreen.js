import React, { useState } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useVehicle } from '../context/VehicleContext';
import FloorMap from '../components/FloorMap';
import CameraFeed from '../components/CameraFeed';
import { Button, Card, Screen, Segmented } from '../components/ui';
import { PLAN, roomAt } from '../core/floorplan';
import { formatEta } from '../core/vehicleBase';
import { colors } from '../theme';

export default function MapScreen() {
  const {
    state, setDestination, clearDestination, startNavigation, stopNavigation,
  } = useVehicle();
  const [pending, setPending] = useState(null);
  const [view, setView] = useState('both'); // 'map' | 'camera' | 'both'
  const { width } = useWindowDimensions();
  const sideBySide = view === 'both' && width >= 700;
  const navigating = state.status === 'Navigating' || state.status === 'Rerouting';

  const pick = (p) => setPending({ ...p, name: p.name || `Point in ${roomAt(p.x, p.y)}` });

  const confirm = () => {
    if (!pending) return;
    if (setDestination(pending) !== false) setPending(null);
  };

  const clear = () => { setPending(null); clearDestination(); };

  let statusText = 'Tap the map or pick a room to choose a destination';
  if (pending) statusText = `Selected: ${pending.name}`;
  else if (navigating) statusText = `${state.status} to ${state.destination?.name} · ${state.distanceRemaining?.toFixed(1) ?? '—'} m · ETA ${formatEta(state.eta)}`;
  else if (state.status === 'Arrived') statusText = `Arrived at ${state.destination?.name}`;
  else if (state.destination) statusText = `Destination: ${state.destination.name}`;

  return (
    <Screen title="Map" subtitle={statusText}>
      <ScrollView contentContainerStyle={styles.content}>
        <Segmented
          value={view}
          onChange={setView}
          options={[{ label: 'Map', value: 'map' }, { label: 'Camera', value: 'camera' }, { label: 'Both', value: 'both' }]}
        />

        <View style={sideBySide ? styles.sideBySide : styles.stacked}>
          {view !== 'camera' && (
            <Card style={[{ padding: 10 }, sideBySide && { flex: 1 }]}>
              <FloorMap state={state} pending={pending} onPick={pick} />
              <View style={styles.legend}>
                <Legend color={colors.accent} icon="navigate" label="Vehicle" />
                <Legend color={colors.danger} icon="location" label="Destination" />
                <Legend color={colors.danger} icon="ellipse" label="LiDAR" small />
              </View>
            </Card>
          )}
          {view !== 'map' && (
            <Card style={[{ padding: 10 }, sideBySide && { flex: 1 }]}>
              <CameraFeed />
            </Card>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {PLAN.presets.map((p) => {
            const active = (pending?.name || state.destination?.name) === p.name;
            return (
              <Pressable
                key={p.name}
                onPress={() => pick(p)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && { color: colors.white }]}>{p.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Button title="Set Destination" onPress={confirm} disabled={!pending} />
        {state.destination && !pending && !navigating && (
          <Button title="Start Navigation" icon="play" onPress={startNavigation} />
        )}
        {navigating && <Button title="Stop Navigation" icon="stop" variant="danger" onPress={stopNavigation} />}
        <Button title="Clear Destination" variant="outline" onPress={clear} disabled={!pending && !state.destination} />
      </ScrollView>
    </Screen>
  );
}

function Legend({ color, icon, label, small }) {
  return (
    <View style={styles.legendItem}>
      <Ionicons name={icon} size={small ? 8 : 16} color={color} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  stacked: { gap: 12 },
  sideBySide: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 24, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { color: colors.text, fontSize: 13 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontWeight: '600', fontSize: 13 },
});
