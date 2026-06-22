-- Reference roles and a couple of demo users.
-- Password & PIN hashes below are bcrypt of: password = "demo1234", pin = "1234"

INSERT INTO roles (name) VALUES
  ('admin'), ('permit_issuer'), ('permit_receiver'), ('isolation_officer'),
  ('fire_watch'), ('gas_tester'), ('supervisor'), ('operations_head'),
  ('facility_head'), ('regional_om_head'), ('worker')
ON CONFLICT (name) DO NOTHING;

-- password_hash = bcrypt('demo1234'), pin_hash = bcrypt('1234'); replace in production.
INSERT INTO users (employee_id, full_name, email, phone, password_hash, pin_hash) VALUES
  ('E-1001','Aisha Issuer','issuer@example.com','+10000000001',
   '$2a$10$r5En1L8kJRRXm5Qe0zO8euXSFx8KmY98DDbcyW2nnXRQ1CQ9Hbp82',
   '$2a$10$AWzmwlypxRcu3PAU0R23ReucjgBDJYAab/D/haxeEbPNs2oOXo4q6'),
  ('E-1002','Ben Receiver','receiver@example.com','+10000000002',
   '$2a$10$r5En1L8kJRRXm5Qe0zO8euXSFx8KmY98DDbcyW2nnXRQ1CQ9Hbp82',
   '$2a$10$AWzmwlypxRcu3PAU0R23ReucjgBDJYAab/D/haxeEbPNs2oOXo4q6'),
  ('E-1003','Carla Facility','facility@example.com','+10000000003',
   '$2a$10$r5En1L8kJRRXm5Qe0zO8euXSFx8KmY98DDbcyW2nnXRQ1CQ9Hbp82',
   '$2a$10$AWzmwlypxRcu3PAU0R23ReucjgBDJYAab/D/haxeEbPNs2oOXo4q6')
-- Re-runnable: refresh the hashes if the users already exist.
ON CONFLICT (employee_id) DO UPDATE
  SET password_hash = EXCLUDED.password_hash,
      pin_hash      = EXCLUDED.pin_hash;

-- Grant roles
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u, roles r
WHERE (u.employee_id, r.name) IN (
  -- E-1001 holds both issuer and receiver so a single demo login can apply,
  -- approve and run the full permit lifecycle.
  ('E-1001','permit_issuer'),
  ('E-1001','permit_receiver'),
  ('E-1002','permit_receiver'),
  ('E-1003','facility_head')
)
ON CONFLICT DO NOTHING;
