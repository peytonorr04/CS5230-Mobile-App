import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, radius, levelColor } from '../theme';
import { formatClock } from '../core/vehicleBase';

export function Screen({ title, subtitle, connection, children, right }) {
  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top']} style={styles.header}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{title}</Text>
            {connection ? <ConnectionBadge connection={connection} /> : null}
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          </View>
          {right}
        </View>
      </SafeAreaView>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

const CONNECTION_LABEL = {
  connected: ['Connected', colors.accent],
  connecting: ['Connecting…', colors.warning],
  disconnected: ['Disconnected', '#9AA39E'],
  error: ['Reconnecting…', colors.danger],
};

export function ConnectionBadge({ connection }) {
  const [label, color] = CONNECTION_LABEL[connection] || CONNECTION_LABEL.disconnected;
  return (
    <View style={styles.badge}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.badgeText, { color: connection === 'connected' ? '#9FE3BE' : '#D8DDD9' }]}>{label}</Text>
    </View>
  );
}

export function Card({ children, style }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children }) {
  return <Text style={styles.section}>{children}</Text>;
}

export function StatTile({ icon, iconSet = 'ion', label, value, tint }) {
  const Icon = iconSet === 'mci' ? MaterialCommunityIcons : Ionicons;
  return (
    <View style={styles.tile}>
      <Icon name={icon} size={24} color={tint || colors.text} />
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', icon, disabled, style }) {
  const v = BUTTONS[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button, v.box, disabled && { opacity: 0.45 }, pressed && { opacity: 0.8 }, style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={20} color={v.text.color} style={{ marginRight: 10 }} /> : null}
      <Text style={[styles.buttonText, v.text]}>{title}</Text>
    </Pressable>
  );
}

const BUTTONS = {
  primary: { box: { backgroundColor: colors.primary }, text: { color: colors.white } },
  outline: {
    box: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
    text: { color: colors.text },
  },
  danger: { box: { backgroundColor: colors.dangerSoft }, text: { color: colors.danger } },
};

export function EventRow({ event, last }) {
  return (
    <View style={[styles.eventRow, !last && styles.divider]}>
      <View style={[styles.dot, { backgroundColor: levelColor[event.level] || colors.accent }]} />
      <Text style={styles.eventText} numberOfLines={1}>{event.text}</Text>
      <Text style={styles.eventTime}>{formatClock(event.time)}</Text>
    </View>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <View style={styles.segment}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[styles.segmentItem, active && styles.segmentActive]}
          >
            <Text style={[styles.segmentText, active && { color: colors.white }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { backgroundColor: colors.primary },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  title: { color: colors.white, fontSize: 22, fontWeight: '700' },
  subtitle: { color: '#C9D8CF', marginTop: 4, fontSize: 13 },
  body: { flex: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  badgeText: { fontSize: 13, fontWeight: '500' },
  dot: { width: 9, height: 9, borderRadius: 5, marginRight: 8 },
  card: {
    backgroundColor: colors.card, borderRadius: radius.lg, padding: 16,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  section: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 10 },
  tile: {
    flex: 1, backgroundColor: colors.tile, borderRadius: radius.md, padding: 16, minHeight: 104,
    justifyContent: 'flex-end',
  },
  tileLabel: { color: colors.muted, fontSize: 13, marginTop: 10 },
  tileValue: { color: colors.text, fontSize: 24, fontWeight: '700', marginTop: 2 },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: radius.sm, paddingVertical: 15, paddingHorizontal: 16,
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
  eventRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  eventText: { flex: 1, color: colors.text, fontSize: 14 },
  eventTime: { color: colors.muted, fontSize: 13, marginLeft: 8 },
  segment: {
    flexDirection: 'row', backgroundColor: colors.tile, borderRadius: radius.sm, padding: 4,
  },
  segmentItem: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: 8 },
  segmentActive: { backgroundColor: colors.primary },
  segmentText: { fontWeight: '600', color: colors.text },
});
