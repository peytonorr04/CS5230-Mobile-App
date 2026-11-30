import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MockVehicle } from '../core/mockVehicle';
import { LiveVehicle } from '../core/liveVehicle';
import { DEFAULT_SETTINGS, mergeSettings } from '../core/config';

const STORAGE_KEY = 'av-monitor/settings/v1';
const VehicleContext = createContext(null);

function createVehicle(settings) {
  return settings.source === 'live'
    ? new LiveVehicle(settings)
    : new MockVehicle({
      obstacleThreshold: settings.obstacleThreshold,
      randomObstacles: settings.randomObstacles,
    });
}

export function VehicleProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [state, setState] = useState(null);
  const vehicleRef = useRef(null);

  // load saved settings once
  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => setSettings(mergeSettings(raw ? JSON.parse(raw) : null)))
      .catch(() => setSettings(DEFAULT_SETTINGS));
  }, []);

  // (re)create the vehicle whenever settings change
  useEffect(() => {
    if (!settings) return undefined;
    const v = createVehicle(settings);
    vehicleRef.current = v;
    setState(v.getState());
    const unsub = v.subscribe(setState);
    v.connect();
    return () => { unsub(); v.dispose(); };
  }, [settings]);

  const saveSettings = useCallback(async (next) => {
    const merged = mergeSettings(next);
    setSettings(merged);
    try { await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged)); } catch (_) { /* ignore */ }
  }, []);

  const value = useMemo(() => ({
    state,
    settings,
    saveSettings,
    vehicle: vehicleRef.current,
    // stable command helpers
    setDestination: (d) => vehicleRef.current?.setDestination(d),
    clearDestination: () => vehicleRef.current?.clearDestination(),
    startNavigation: () => vehicleRef.current?.startNavigation(),
    stopNavigation: () => vehicleRef.current?.stopNavigation(),
    setControlMode: (m) => vehicleRef.current?.setControlMode(m),
    drive: (c) => vehicleRef.current?.drive(c),
    subscribeCamera: (cb) => vehicleRef.current?.subscribeCamera?.(cb),
    reconnect: () => { vehicleRef.current?.disconnect(); vehicleRef.current?.connect(); },
    disconnect: () => vehicleRef.current?.disconnect(),
  }), [state, settings, saveSettings]);

  if (!state || !settings) return null;
  return <VehicleContext.Provider value={value}>{children}</VehicleContext.Provider>;
}

export function useVehicle() {
  const ctx = useContext(VehicleContext);
  if (!ctx) throw new Error('useVehicle must be used inside VehicleProvider');
  return ctx;
}
