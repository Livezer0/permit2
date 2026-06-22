import React, { useState } from 'react';
import { api } from '../api.js';

// Master PTW application form. Mirrors the paper form: application details,
// linkage, Management of Change, validity window, clearance flags and gas-test
// requirements. Submits to POST /api/ptw/apply.

const CLEARANCES = [
  ['req_loto', 'Energy Isolation (LOTO)'],
  ['req_confined_space', 'Confined Space Entry'],
  ['req_hot_work', 'Hot Work'],
  ['req_lifting', 'Lifting'],
  ['req_heights', 'Working at Heights / Scaffolding'],
  ['req_excavation', 'Excavation'],
  ['req_water', 'Work Over / Under Water'],
];

const EMPTY = {
  work_description: '', equipment: '', location: '',
  master_ptw_ref: '', outage_ref: '',
  moc_required: false, moc_reference: '', moc_description: '',
  planned_start: '', planned_end: '',
  req_loto: false, req_confined_space: false, req_hot_work: false,
  req_lifting: false, req_heights: false, req_excavation: false, req_water: false,
  gas_required: false,
};

export default function NewPermitModal({ onClose, onCreated }) {
  const [f, setF] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const set = (k, v) => setF((cur) => ({ ...cur, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    if (!f.work_description.trim()) return setError('Work description is required');
    setSaving(true); setError(null);
    try {
      const payload = {
        ...f,
        planned_start: f.planned_start || null,
        planned_end: f.planned_end || null,
        gas_test_requirements: { required: f.gas_required }, // limits default on the server
      };
      const created = await api.apply(payload);
      onCreated(created);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={overlay} onClick={onClose}>
      <form style={modal} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div style={headerRow}>
          <h2 style={{ margin: 0 }}>New Permit to Work</h2>
          <button type="button" onClick={onClose} style={xBtn}>✕</button>
        </div>

        <Section title="Application details">
          <Field label="Work description *">
            <textarea style={input} rows={2} value={f.work_description}
              onChange={(e) => set('work_description', e.target.value)} />
          </Field>
          <Row>
            <Field label="Equipment"><input style={input} value={f.equipment}
              onChange={(e) => set('equipment', e.target.value)} /></Field>
            <Field label="Location"><input style={input} value={f.location}
              onChange={(e) => set('location', e.target.value)} /></Field>
          </Row>
          <Row>
            <Field label="Master PTW ref"><input style={input} value={f.master_ptw_ref}
              onChange={(e) => set('master_ptw_ref', e.target.value)} /></Field>
            <Field label="Outage ref"><input style={input} value={f.outage_ref}
              onChange={(e) => set('outage_ref', e.target.value)} /></Field>
          </Row>
        </Section>

        <Section title="Validity window">
          <Row>
            <Field label="Planned start"><input type="datetime-local" style={input}
              value={f.planned_start} onChange={(e) => set('planned_start', e.target.value)} /></Field>
            <Field label="Planned end"><input type="datetime-local" style={input}
              value={f.planned_end} onChange={(e) => set('planned_end', e.target.value)} /></Field>
          </Row>
        </Section>

        <Section title="Management of Change">
          <Check label="MOC required for this work" checked={f.moc_required}
            onChange={(v) => set('moc_required', v)} />
          {f.moc_required && (
            <Row>
              <Field label="MOC reference"><input style={input} value={f.moc_reference}
                onChange={(e) => set('moc_reference', e.target.value)} /></Field>
              <Field label="MOC description"><input style={input} value={f.moc_description}
                onChange={(e) => set('moc_description', e.target.value)} /></Field>
            </Row>
          )}
        </Section>

        <Section title="Clearances required (generate sub-permits)">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            {CLEARANCES.map(([key, label]) => (
              <Check key={key} label={label} checked={f[key]} onChange={(v) => set(key, v)} />
            ))}
          </div>
        </Section>

        <Section title="Gas testing">
          <Check label="Gas testing required (LEL 0%, CO 0ppm, O₂ 19.5–23.5%, H₂S 0ppm)"
            checked={f.gas_required} onChange={(v) => set('gas_required', v)} />
        </Section>

        {error && <div style={{ color: '#b91c1c', marginTop: 8 }}>{error}</div>}

        <div style={footerRow}>
          <button type="button" onClick={onClose} style={cancelBtn}>Cancel</button>
          <button type="submit" disabled={saving} style={submitBtn}>
            {saving ? 'Submitting…' : 'Submit application'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <fieldset style={fieldset}>
      <legend style={legend}>{title}</legend>
      {children}
    </fieldset>
  );
}
const Row = ({ children }) => <div style={{ display: 'flex', gap: 10 }}>{children}</div>;
const Field = ({ label, children }) => (
  <label style={{ flex: 1, display: 'block', marginBottom: 8 }}>
    <span style={{ fontSize: 12, color: '#374151' }}>{label}</span>
    {children}
  </label>
);
function Check({ label, checked, onChange }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, padding: '3px 0' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

const overlay = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'grid', placeItems: 'center', padding: 16, zIndex: 50 };
const modal = { background: '#fff', borderRadius: 14, padding: 22, width: 640, maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto' };
const headerRow = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 };
const footerRow = { display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 };
const fieldset = { border: '1px solid #e5e7eb', borderRadius: 10, padding: '8px 12px 12px', marginTop: 12 };
const legend = { fontSize: 13, fontWeight: 700, color: '#111827', padding: '0 6px' };
const input = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #d1d5db', boxSizing: 'border-box', marginTop: 2 };
const xBtn = { border: 'none', background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#6b7280' };
const cancelBtn = { padding: '9px 16px', borderRadius: 9, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' };
const submitBtn = { padding: '9px 18px', borderRadius: 9, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 600, cursor: 'pointer' };
