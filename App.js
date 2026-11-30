import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { VehicleProvider } from './src/context/VehicleContext';
import DashboardScreen from './src/screens/DashboardScreen';
import MapScreen from './src/screens/MapScreen';
import EnvironmentScreen from './src/screens/EnvironmentScreen';
import ControlsScreen from './src/screens/ControlsScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { colors } from './src/theme';

const Tab = createBottomTabNavigator();

const ICONS = {
  Home: ['home', 'home-outline'],
  Map: ['map', 'map-outline'],
  Environment: ['radio', 'radio-outline'],
  Controls: ['game-controller', 'game-controller-outline'],
  Settings: ['settings', 'settings-outline'],
};

export default function App() {
  return (
    <SafeAreaProvider>
      <VehicleProvider>
        <NavigationContainer>
          <StatusBar style="light" />
          <Tab.Navigator
            screenOptions={({ route }) => ({
              headerShown: false,
              tabBarActiveTintColor: '#7FE0A8',
              tabBarInactiveTintColor: '#B5C7BD',
              tabBarStyle: { backgroundColor: colors.primaryDark, borderTopWidth: 0 },
              tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
              tabBarIcon: ({ focused, color, size }) => (
                <Ionicons name={ICONS[route.name][focused ? 0 : 1]} size={size} color={color} />
              ),
            })}
          >
            <Tab.Screen name="Home" component={DashboardScreen} />
            <Tab.Screen name="Map" component={MapScreen} />
            <Tab.Screen name="Environment" component={EnvironmentScreen} />
            <Tab.Screen name="Controls" component={ControlsScreen} />
            <Tab.Screen name="Settings" component={SettingsScreen} />
          </Tab.Navigator>
        </NavigationContainer>
      </VehicleProvider>
    </SafeAreaProvider>
  );
}
