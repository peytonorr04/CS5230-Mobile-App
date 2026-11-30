import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useVehicle } from '../context/VehicleContext';
import { Card, EventRow, Screen, SectionTitle, StatTile } from '../components/ui';
import { colors } from '../theme';
import { formatEta } from '../core/vehicleBase';

function batteryIcon(pct) {
  if (pct == null) return 'battery-dead-outline';
  if (pct > 60) return 'battery-full';
  if (pct > 25) return 'battery-half';
  return 'battery-dead';
}

export default function DashboardScreen() {
  const { state } = useVehicle();
  const { speed, status, battery, destination, events, room, distanceRemaining, eta } = state;
  const navigating = status === 'Navigating' || status === 'Rerouting';

  return (
    <Screen
      title="Autonomous Vehicle"
      connection={state.connection}
      right={<Text style={styles.source}>{state.source === 'mock' ? 'MOCK DATA' : 'LIVE'}</Text>}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.row}>
          <StatTile icon="speedometer-outline" label="Speed" value={`${Math.abs(speed).toFixed(1)} m/s`} />
          <StatTile iconSet="mci" icon="car-outline" label="Mode" value={status} />
        </View>
        <View style={styles.row}>
          <StatTile
            icon={batteryIcon(battery)}
            label="Battery"
            value={battery == null ? '—' : `${Math.round(battery)}%`}
            tint={battery != null && battery < 20 ? colors.danger : colors.accent}
          />
          <StatTile icon="location-outline" label="Destination" value={destination ? destination.name : 'None'} />
        </View>

        <Card style={styles.locationCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.small}>Current location</Text>
            <Text style={styles.big}>{room}</Text>
          </View>
          {navigating && (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.small}>{distanceRemaining != null ? `${distanceRemaining.toFixed(1)} m left` : ''}</Text>
              <Text style={styles.big}>ETA {formatEta(eta)}</Text>
            </View>
          )}
          {state.obstacle.detected && (
            <View style={styles.alert}>
              <Text style={styles.alertText}>{state.obstacle.message}</Text>
            </View>
          )}
        </Card>

        <Card>
          <SectionTitle>Recent Events</SectionTitle>
          {events.length === 0 && <Text style={styles.small}>No events yet</Text>}
          {events.slice(0, 8).map((e, i, arr) => (
            <EventRow key={e.id} event={e} last={i === arr.length - 1} />
          ))}
        </Card>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  row: { flexDirection: 'row', gap: 12 },
  source: {
    color: '#C9D8CF', fontSize: 11, fontWeight: '700', letterSpacing: 1,
    borderWidth: 1, borderColor: '#4C7562', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4,
  },
  locationCard: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  small: { color: colors.muted, fontSize: 13 },
  big: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 2 },
  alert: {
    width: '100%', marginTop: 12, backgroundColor: colors.warningSoft, borderRadius: 8, padding: 10,
  },
  alertText: { color: '#8A5A0B', fontWeight: '600' },
});
