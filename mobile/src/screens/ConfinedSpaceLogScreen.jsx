// Field screen: Confined Space Entry / Exit log.
// Tracks entrants & attendants with Time In / Time Out. Designed for the
// attendant at the hole-watch position — entries can be recorded offline and
// synced later. Exits patch the open entry's time_out.

import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, Pressable, StyleSheet, Alert,
} from 'react-native';
import { enqueue, pendingCount } from '../offline.js';

export default function ConfinedSpaceLogScreen({ route }) {
  const clearanceId = route?.params?.clearanceId;
  // Local optimistic register so the attendant always sees who is inside.
  const [register, setRegister] = useState([]); // { localId, name, role, timeIn, timeOut }
  const [name, setName] = useState('');
  const [role, setRole] = useState('entrant');   // entrant | attendant
  const [pending, setPending] = useState(0);

  useEffect(() => { pendingCount().then(setPending); }, []);

  async function recordEntry() {
    if (!name.trim()) return Alert.alert('Enter the person’s name');
    const localId = `${Date.now()}`;
    const entry = { localId, name: name.trim(), role, timeIn: new Date().toISOString(), timeOut: null };
    setRegister((r) => [entry, ...r]);
    await enqueue('/api/logs/confined-space/entry', {
      clearance_id: clearanceId, person_name: entry.name, person_role: role,
    });
    setPending(await pendingCount());
    setName('');
  }

  async function recordExit(localId) {
    setRegister((r) => r.map((e) => (e.localId === localId ? { ...e, timeOut: new Date().toISOString() } : e)));
    // NOTE: in production we map localId -> server log id after sync; here we
    // queue the exit keyed by the original entry so the backend can resolve it.
    await enqueue(`/api/logs/confined-space/${localId}/exit`, {}, 'PUT');
    setPending(await pendingCount());
  }

  const inside = register.filter((e) => !e.timeOut).length;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16 }}>
      <Text style={styles.h1}>Confined Space Entry / Exit</Text>
      <View style={styles.counterRow}>
        <Text style={styles.counter}>{inside}</Text>
        <Text style={styles.counterLabel}>currently inside</Text>
        {pending > 0 && <Text style={styles.pending}>  ·  {pending} pending sync</Text>}
      </View>

      <Text style={styles.section}>Log a movement</Text>
      <TextInput style={styles.input} placeholder="Entrant / attendant name"
        value={name} onChangeText={setName} />
      <View style={styles.segmented}>
        {[['entrant', 'Entrant'], ['attendant', 'Attendant']].map(([val, label]) => (
          <Pressable key={val} onPress={() => setRole(val)}
            style={[styles.segment, role === val && styles.segmentActive]}>
            <Text style={[styles.segmentText, role === val && styles.segmentTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable onPress={recordEntry} style={styles.entryBtn}>
        <Text style={styles.entryBtnText}>Record TIME IN</Text>
      </Pressable>

      <Text style={styles.section}>Register</Text>
      {register.length === 0 && <Text style={{ color: '#6b7280' }}>No movements logged yet.</Text>}
      {register.map((e) => (
        <View key={e.localId} style={styles.regRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.regName}>{e.name} <Text style={styles.regRole}>· {e.role}</Text></Text>
            <Text style={styles.regTime}>
              In {fmt(e.timeIn)}{e.timeOut ? `  ·  Out ${fmt(e.timeOut)}` : ''}
            </Text>
          </View>
          {!e.timeOut
            ? <Pressable onPress={() => recordExit(e.localId)} style={styles.exitBtn}>
                <Text style={styles.exitBtnText}>TIME OUT</Text>
              </Pressable>
            : <Text style={styles.outTag}>OUT</Text>}
        </View>
      ))}
    </ScrollView>
  );
}

const fmt = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f3f4f6' },
  h1: { fontSize: 22, fontWeight: '700' },
  counterRow: { flexDirection: 'row', alignItems: 'baseline', marginVertical: 8 },
  counter: { fontSize: 34, fontWeight: '800', color: '#047857' },
  counterLabel: { marginLeft: 8, color: '#374151' },
  pending: { color: '#b45309' },
  section: { fontSize: 15, fontWeight: '700', marginTop: 18, marginBottom: 8 },
  input: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#d1d5db', padding: 12 },
  entryBtn: { backgroundColor: '#1d4ed8', borderRadius: 12, padding: 14, alignItems: 'center', marginTop: 12 },
  entryBtnText: { color: '#fff', fontWeight: '700' },
  regRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 8 },
  regName: { fontWeight: '600' },
  regRole: { color: '#6b7280', fontWeight: '400' },
  regTime: { color: '#6b7280', fontSize: 12, marginTop: 2 },
  exitBtn: { backgroundColor: '#b45309', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 12 },
  exitBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  outTag: { color: '#9ca3af', fontWeight: '700' },
  segmented: { flexDirection: 'row', backgroundColor: '#e5e7eb', borderRadius: 10, padding: 3, marginTop: 10 },
  segment: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  segmentActive: { backgroundColor: '#fff' },
  segmentText: { color: '#6b7280', fontWeight: '600' },
  segmentTextActive: { color: '#111827' },
});
