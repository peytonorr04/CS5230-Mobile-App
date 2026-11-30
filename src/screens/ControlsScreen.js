import React from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useVehicle } from '../context/VehicleContext';
import { Button, Screen, Segmented } from '../components/ui';
import { colors } from '../theme';

// D-pad commands, normalised. Left/right add a little forward motion
// because an Ackermann car can't turn on the spot.
const PAD = {
  up: { linear: 1, angular: 0 },
  down: { linear: -1, angular: 0 },
  left: { linear: 0.6, angular: 1 },
  right: { linear: 0.6, angular: -1 },
};

export default function ControlsScreen() {
  const {
    state, setControlMode, startNavigation, stopNavigation, drive,
  } = useVehicle();
  const manual = state.controlMode === 'manual';
  const navigating = state.status === 'Navigating' || state.status === 'Rerouting';
  const connected = state.connection === 'connected';

  return (
    <Screen title="Controls" subtitle={`Status: ${state.status} · ${Math.abs(state.speed).toFixed(2)} m/s`}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.label}>Navigation Mode</Text>
        <Segmented
          value={state.controlMode}
          onChange={setControlMode}
          options={[{ label: 'Autonomous', value: 'autonomous' }, { label: 'Manual', value: 'manual' }]}
        />

        <Button
          title="Start Navigation"
          icon="play"
          onPress={startNavigation}
          disabled={!connected || navigating || !state.destination}
          style={{ marginTop: 20 }}
        />
        {!state.destination && (
          <Text style={styles.hint}>Choose a destination on the Map tab first.</Text>
        )}
        <Button title="Stop Navigation" icon="stop" variant="danger" onPress={stopNavigation} style={{ marginTop: 12 }} />

        <View style={styles.sep} />
        <Text style={styles.label}>Manual Driving {manual ? '' : '(switch to Manual to enable)'}</Text>
        <View style={[styles.pad, !manual && { opacity: 0.4 }]} pointerEvents={manual ? 'auto' : 'none'}>
          <View style={styles.padRow}><PadButton dir="up" icon="chevron-up" drive={drive} /></View>
          <View style={styles.padRow}>
            <PadButton dir="left" icon="chevron-back" drive={drive} />
            <View style={styles.padCenter}>
              <Text style={styles.padSpeed}>{Math.abs(state.speed).toFixed(1)}</Text>
              <Text style={styles.padUnit}>m/s</Text>
            </View>
            <PadButton dir="right" icon="chevron-forward" drive={drive} />
          </View>
          <View style={styles.padRow}><PadButton dir="down" icon="chevron-down" drive={drive} /></View>
        </View>
        <Text style={styles.hint}>Press and hold to drive. Release to stop.</Text>
      </ScrollView>
    </Screen>
  );
}

function PadButton({ dir, icon, drive }) {
  return (
    <Pressable
      onPressIn={() => drive(PAD[dir])}
      onPressOut={() => drive(null)}
      style={({ pressed }) => [styles.padBtn, pressed && styles.padBtnPressed]}
    >
      {({ pressed }) => <Ionicons name={icon} size={30} color={pressed ? colors.white : colors.text} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  label: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 10 },
  hint: { color: colors.muted, fontSize: 13, marginTop: 8, textAlign: 'center' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 22 },
  pad: { alignItems: 'center', gap: 10, marginTop: 6 },
  padRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  padBtn: {
    width: 76, height: 76, borderRadius: 16, backgroundColor: colors.tile,
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border,
  },
  padBtnPressed: { backgroundColor: colors.primary, borderColor: colors.primary },
  padCenter: { width: 76, height: 76, alignItems: 'center', justifyContent: 'center' },
  padSpeed: { fontSize: 22, fontWeight: '700', color: colors.text },
  padUnit: { fontSize: 12, color: colors.muted },
});
