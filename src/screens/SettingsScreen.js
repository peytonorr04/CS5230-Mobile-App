import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { useVehicle } from '../context/VehicleContext';
import { Button, Card, Screen, SectionTitle, Segmented } from '../components/ui';
import { DEFAULT_SETTINGS } from '../core/config';
import { colors } from '../theme';

const TOPIC_FIELDS = [
  ['odom', 'Odometry (nav_msgs/Odometry)'],
  ['scan', 'LiDAR (sensor_msgs/LaserScan)'],
  ['camera', 'Camera feed (sensor_msgs/CompressedImage)'],
  ['battery', 'Battery (sensor_msgs/BatteryState)'],
  ['plan', 'Planned path (nav_msgs/Path)'],
  ['goal', 'Goal publish (geometry_msgs/PoseStamped)'],
  ['velocity', 'Speed command (std_msgs/Float64, Ackermann mode)'],
  ['steering', 'Steering command (std_msgs/Float64, Ackermann mode)'],
  ['cmdVel', 'Drive command (geometry_msgs/Twist, Twist mode)'],
  ['navStatus', 'Nav2 action status'],
  ['cancelService', 'Nav2 cancel service'],
];

export default function SettingsScreen() {
  const {
    settings, saveSettings, state, reconnect, disconnect,
  } = useVehicle();
  const [draft, setDraft] = useState(settings);
  useEffect(() => setDraft(settings), [settings]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setTopic = (k, v) => setDraft((d) => ({ ...d, topics: { ...d.topics, [k]: v } }));
  const setTf = (k, v) => setDraft((d) => ({ ...d, transform: { ...d.transform, [k]: v } }));

  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);
  const isLive = draft.source === 'live';

  return (
    <Screen title="Settings" subtitle={state.connectionDetail || undefined}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Card>
            <SectionTitle>Data Source</SectionTitle>
            <Segmented
              value={draft.source}
              onChange={(v) => set({ source: v })}
              options={[{ label: 'Mock vehicle', value: 'mock' }, { label: 'ROS 2 (rosbridge)', value: 'live' }]}
            />
            <Text style={styles.help}>
              {isLive
                ? 'Connects to rosbridge_server over WebSocket. Phone and ROS machine must be on the same network.'
                : 'Simulated car with A* planning, LiDAR and random obstacles. No ROS needed.'}
            </Text>
          </Card>

          {isLive && (
            <Card>
              <SectionTitle>Connection</SectionTitle>
              <Field label="rosbridge URL" value={draft.rosbridgeUrl} onChange={(v) => set({ rosbridgeUrl: v })} />
              <Row label="Auto-reconnect">
                <Switch value={draft.autoReconnect} onValueChange={(v) => set({ autoReconnect: v })} trackColor={{ true: colors.accent }} />
              </Row>
              <Field label="Map frame" value={draft.mapFrame} onChange={(v) => set({ mapFrame: v })} />
            </Card>
          )}

          {isLive && (
            <Card>
              <SectionTitle>Manual Drive Commands</SectionTitle>
              <Segmented
                value={draft.driveMode}
                onChange={(v) => set({ driveMode: v })}
                options={[{ label: 'Velocity + Steering', value: 'ackermann' }, { label: 'Twist (/cmd_vel)', value: 'twist' }]}
              />
              <Text style={styles.help}>
                {draft.driveMode === 'ackermann'
                  ? 'Publishes /velocity (m/s) and /steering_angle (rad), like the gazebo_ackermann_steering_vehicle controller expects.'
                  : 'Publishes geometry_msgs/Twist on /cmd_vel, for Nav2-style controllers.'}
              </Text>
            </Card>
          )}

          {isLive && (
            <Card>
              <SectionTitle>Topics</SectionTitle>
              {TOPIC_FIELDS.map(([k, label]) => (
                <Field key={k} label={label} value={draft.topics[k]} onChange={(v) => setTopic(k, v)} />
              ))}
              <Text style={styles.help}>Leave battery, path, status or cancel blank if your stack doesn't provide them. The camera must be a compressed image topic (ends in /compressed).</Text>
            </Card>
          )}

          {isLive && (
            <Card>
              <SectionTitle>Map Alignment</SectionTitle>
              <Text style={styles.help}>
                Converts ROS world coordinates to the app floor plan: planX = x − originX, planY = originY − y (when Y is flipped).
              </Text>
              <View style={styles.row2}>
                <NumField label="originX (m)" value={draft.transform.originX} onChange={(v) => setTf('originX', v)} signed />
                <NumField label="originY (m)" value={draft.transform.originY} onChange={(v) => setTf('originY', v)} signed />
              </View>
              <Row label="Flip Y axis">
                <Switch value={draft.transform.flipY} onValueChange={(v) => setTf('flipY', v)} trackColor={{ true: colors.accent }} />
              </Row>
            </Card>
          )}

          <Card>
            <SectionTitle>Vehicle</SectionTitle>
            <View style={styles.row2}>
              <NumField label="Obstacle alert (m)" value={draft.obstacleThreshold} onChange={(v) => set({ obstacleThreshold: v })} />
              {isLive && <NumField label="Max speed (m/s)" value={draft.maxLinear} onChange={(v) => set({ maxLinear: v })} />}
            </View>
            {isLive && (
              <View style={styles.row2}>
                {draft.driveMode === 'twist'
                  ? <NumField label="Max turn rate (rad/s)" value={draft.maxAngular} onChange={(v) => set({ maxAngular: v })} />
                  : <NumField label="Max steering (rad)" value={draft.maxSteer} onChange={(v) => set({ maxSteer: v })} />}
                <NumField label="Camera FPS" value={draft.cameraFps} onChange={(v) => set({ cameraFps: v })} />
              </View>
            )}
            {!isLive && (
              <Row label="Random obstacles on route">
                <Switch value={draft.randomObstacles} onValueChange={(v) => set({ randomObstacles: v })} trackColor={{ true: colors.accent }} />
              </Row>
            )}
          </Card>

          <Button title={dirty ? 'Save & Apply' : 'Saved'} onPress={() => saveSettings(draft)} disabled={!dirty} />
          {state.connection === 'connected'
            ? <Button title="Disconnect" variant="outline" onPress={disconnect} />
            : <Button title="Connect" variant="outline" onPress={reconnect} />}
          <Button title="Reset to defaults" variant="outline" onPress={() => setDraft(DEFAULT_SETTINGS)} />
          <Text style={styles.footer}>3 Blind Mice · CS 5230 Connected & Autonomous Vehicle</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Field({ label, value, onChange, small, keyboardType }) {
  return (
    <View style={[styles.field, small && { flex: 1 }]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType={keyboardType}
      />
    </View>
  );
}

// Keeps the raw text while typing ("0.", "-") and reports parsed numbers.
function NumField({ label, value, onChange, signed }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (parseFloat(text) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Field
      small
      label={label}
      value={text}
      keyboardType={signed ? 'numbers-and-punctuation' : 'decimal-pad'}
      onChange={(t) => {
        setText(t);
        const n = parseFloat(t);
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

function Row({ label, children }) {
  return (
    <View style={styles.switchRow}>
      <Text style={styles.switchLabel}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  help: { color: colors.muted, fontSize: 13, marginTop: 10, lineHeight: 18 },
  field: { marginBottom: 10 },
  fieldLabel: { color: colors.muted, fontSize: 12, marginBottom: 4 },
  input: {
    backgroundColor: colors.bg, borderRadius: 8, borderWidth: 1, borderColor: colors.border,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text,
  },
  row2: { flexDirection: 'row', gap: 10 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  switchLabel: { fontSize: 15, color: colors.text },
  footer: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: 8 },
});
