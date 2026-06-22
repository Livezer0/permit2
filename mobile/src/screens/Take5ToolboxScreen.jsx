// Field screen: daily "Take 5 / Toolbox Talk".
// Captures hazard-mitigation discussion (Fire, Fall, Chemicals) and per-worker
// "Commitment to Working Safely" signatures, before or after shift.
// Works offline — submissions queue to the outbox and sync automatically.

import React, { useState } from 'react';
import {
  View, Text, TextInput, ScrollView, Pressable, Switch, StyleSheet, Alert,
} from 'react-native';
import { enqueue, pendingCount } from '../offline.js';

export default function Take5ToolboxScreen({ route }) {
  const permitId = route?.params?.permitId;
  const [kind, setKind] = useState('take5');          // take5 | toolbox_talk
  const [phase, setPhase] = useState('before_shift'); // before_shift | after_shift
  const [discussion, setDiscussion] = useState({ fire: '', fall: '', chemicals: '' });
  const [workers, setWorkers] = useState([{ worker_name: '', commitment_confirmed: false }]);
  const [pending, setPending] = useState(0);

  function setHazard(key, value) { setDiscussion((d) => ({ ...d, [key]: value })); }

  function updateWorker(i, patch) {
    setWorkers((w) => w.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }
  function addWorker() { setWorkers((w) => [...w, { worker_name: '', commitment_confirmed: false }]); }

  async function submit() {
    const named = workers.filter((w) => w.worker_name.trim());
    if (named.length === 0) return Alert.alert('Add at least one worker signature');
    if (!named.every((w) => w.commitment_confirmed)) {
      return Alert.alert('All listed workers must confirm their Commitment to Working Safely');
    }
    await enqueue('/api/logs/take5', {
      permit_id: permitId, kind, phase, discussion, signatures: named,
    });
    setPending(await pendingCount());
    Alert.alert('Saved', 'Logged. It will sync automatically when online.');
    setDiscussion({ fire: '', fall: '', chemicals: '' });
    setWorkers([{ worker_name: '', commitment_confirmed: false }]);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: 16 }}>
      <Text style={styles.h1}>Take 5 / Toolbox Talk</Text>
      {pending > 0 && <Text style={styles.pending}>{pending} log(s) pending sync</Text>}

      <Segmented value={kind} onChange={setKind}
        options={[['take5', 'Take 5'], ['toolbox_talk', 'Toolbox Talk']]} />
      <Segmented value={phase} onChange={setPhase}
        options={[['before_shift', 'Before shift'], ['after_shift', 'After shift']]} />

      <Text style={styles.section}>Hazard mitigation discussed</Text>
      {[['fire', 'Fire'], ['fall', 'Fall'], ['chemicals', 'Chemicals']].map(([key, label]) => (
        <View key={key} style={{ marginBottom: 10 }}>
          <Text style={styles.label}>{label}</Text>
          <TextInput
            style={styles.input} multiline placeholder={`${label} hazards & controls…`}
            value={discussion[key]} onChangeText={(t) => setHazard(key, t)}
          />
        </View>
      ))}

      <Text style={styles.section}>Worker commitment</Text>
      {workers.map((w, i) => (
        <View key={i} style={styles.workerRow}>
          <TextInput
            style={[styles.input, { flex: 1, marginRight: 10 }]} placeholder="Worker name"
            value={w.worker_name} onChangeText={(t) => updateWorker(i, { worker_name: t })}
          />
          <Switch value={w.commitment_confirmed}
            onValueChange={(v) => updateWorker(i, { commitment_confirmed: v })} />
        </View>
      ))}
      <Pressable onPress={addWorker} style={styles.addBtn}>
        <Text style={styles.addBtnText}>+ Add worker</Text>
      </Pressable>

      <Pressable onPress={submit} style={styles.submit}>
        <Text style={styles.submitText}>Submit log</Text>
      </Pressable>
    </ScrollView>
  );
}

function Segmented({ value, onChange, options }) {
  return (
    <View style={styles.segmented}>
      {options.map(([val, label]) => (
        <Pressable key={val} onPress={() => onChange(val)}
          style={[styles.segment, value === val && styles.segmentActive]}>
          <Text style={[styles.segmentText, value === val && styles.segmentTextActive]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f3f4f6' },
  h1: { fontSize: 22, fontWeight: '700', marginBottom: 6 },
  pending: { color: '#b45309', marginBottom: 8 },
  section: { fontSize: 15, fontWeight: '700', marginTop: 18, marginBottom: 8 },
  label: { fontSize: 13, color: '#374151', marginBottom: 4 },
  input: { backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#d1d5db', padding: 10, minHeight: 40 },
  workerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  addBtn: { paddingVertical: 8 },
  addBtnText: { color: '#1d4ed8', fontWeight: '600' },
  submit: { backgroundColor: '#047857', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 20 },
  submitText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  segmented: { flexDirection: 'row', backgroundColor: '#e5e7eb', borderRadius: 10, padding: 3, marginBottom: 10 },
  segment: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  segmentActive: { backgroundColor: '#fff' },
  segmentText: { color: '#6b7280', fontWeight: '600' },
  segmentTextActive: { color: '#111827' },
});
