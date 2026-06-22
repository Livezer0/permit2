// Minimal shell wiring the two field screens together and starting the
// offline auto-sync listener. In a full build this would use React Navigation;
// kept dependency-light here so the screens are the focus.

import React, { useEffect, useState } from 'react';
import { SafeAreaView, View, Pressable, Text, StyleSheet } from 'react-native';
import { startAutoSync } from './src/offline.js';
import Take5ToolboxScreen from './src/screens/Take5ToolboxScreen.jsx';
import ConfinedSpaceLogScreen from './src/screens/ConfinedSpaceLogScreen.jsx';

// Demo identifiers; real app passes these from the selected/scanned permit.
const DEMO = { permitId: 'demo-permit', clearanceId: 'demo-clearance' };

export default function App() {
  const [tab, setTab] = useState('take5');

  useEffect(() => {
    const unsub = startAutoSync();         // flush outbox when connectivity returns
    return () => unsub && unsub();
  }, []);

  return (
    <SafeAreaView style={{ flex: 1 }}>
      {tab === 'take5'
        ? <Take5ToolboxScreen route={{ params: { permitId: DEMO.permitId } }} />
        : <ConfinedSpaceLogScreen route={{ params: { clearanceId: DEMO.clearanceId } }} />}

      <View style={styles.tabbar}>
        <Tab label="Take 5 / Toolbox" active={tab === 'take5'} onPress={() => setTab('take5')} />
        <Tab label="Confined Space" active={tab === 'cs'} onPress={() => setTab('cs')} />
      </View>
    </SafeAreaView>
  );
}

function Tab({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={styles.tab}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabbar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#e5e7eb', backgroundColor: '#fff' },
  tab: { flex: 1, padding: 14, alignItems: 'center' },
  tabText: { color: '#6b7280', fontWeight: '600' },
  tabTextActive: { color: '#1d4ed8' },
});
