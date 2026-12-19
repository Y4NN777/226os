-- Local-dev Connect seed: fictional members, so that the directory is not empty on a developer's machine.
-- Nobody here exists: the names are invented pseudonyms, always prefixed `demo-` and marked « (démo) ». No real login,
-- no GitHub account, no e-mail address that can receive anything, no credentials.
-- Local-dev only (db/seeds/README.md): make seed loads db/seeds/local-dev/ for APP_ENV=local-dev only.
-- Demo provenance, literal values, idempotent. No BEGIN/COMMIT (make seed wraps it). Identifiers: block B01 to BFF.

-- A username or an e-mail address already taken is skipped, never an error.
CREATE TEMP TABLE seed_members (id uuid, username text, display_name text, country_code text, languages text[], skills text[]) ON COMMIT DROP;
INSERT INTO seed_members (id, username, display_name, country_code, languages, skills) VALUES
  ('01900000-0000-7000-8000-000000000b01', 'demo-harmattan', 'Harmattan (démo)', 'BF', '{fr,mos}', '{ia,llm,evaluation}'),
  ('01900000-0000-7000-8000-000000000b02', 'demo-karite', 'Karite (démo)', 'BF', '{fr,dyu}', '{embarque,iot,esp32}'),
  ('01900000-0000-7000-8000-000000000b03', 'demo-fonio', 'Fonio (démo)', 'BF', '{fr}', '{web,react,typescript}'),
  ('01900000-0000-7000-8000-000000000b04', 'demo-laterite', 'Laterite (démo)', 'BF', '{fr,mos}', '{geodonnees,cartographie,python}'),
  ('01900000-0000-7000-8000-000000000b05', 'demo-lagune', 'Lagune (démo)', 'CI', '{fr}', '{infra,kubernetes,terraform}'),
  ('01900000-0000-7000-8000-000000000b06', 'demo-attieke', 'Attieke (démo)', 'CI', '{fr,dyu}', '{mobile,flutter,android}'),
  ('01900000-0000-7000-8000-000000000b07', 'demo-ebene', 'Ebene (démo)', 'CI', '{fr,en}', '{securite,pentest,linux}'),
  ('01900000-0000-7000-8000-000000000b08', 'demo-teranga', 'Teranga (démo)', 'SN', '{fr,wo}', '{data,sql,visualisation}'),
  ('01900000-0000-7000-8000-000000000b09', 'demo-baobab-bleu', 'Baobab bleu (démo)', 'SN', '{fr,wo}', '{ia,langues,python}'),
  ('01900000-0000-7000-8000-000000000b0a', 'demo-filao', 'Filao (démo)', 'SN', '{fr,en}', '{api,go,postgresql}'),
  ('01900000-0000-7000-8000-000000000b0b', 'demo-hippocampe', 'Hippocampe (démo)', 'ML', '{fr,bm}', '{embarque,electronique,c}'),
  ('01900000-0000-7000-8000-000000000b0c', 'demo-tamarin', 'Tamarin (démo)', 'ML', '{fr,bm}', '{web,php,laravel}'),
  ('01900000-0000-7000-8000-000000000b0d', 'demo-kente', 'Kente (démo)', 'GH', '{en,tw}', '{blockchain,solidity,smart-contracts}'),
  ('01900000-0000-7000-8000-000000000b0e', 'demo-cacao-noir', 'Cacao noir (démo)', 'GH', '{en}', '{data,pandas,statistiques}'),
  ('01900000-0000-7000-8000-000000000b0f', 'demo-volta', 'Volta (démo)', 'GH', '{en,fr}', '{infra,ci-cd,docker}'),
  ('01900000-0000-7000-8000-000000000b10', 'demo-agbada', 'Agbada (démo)', 'NG', '{en,yo}', '{ia,pytorch,vision}'),
  ('01900000-0000-7000-8000-000000000b11', 'demo-egusi', 'Egusi (démo)', 'NG', '{en,ig}', '{mobile,kotlin,ios}'),
  ('01900000-0000-7000-8000-000000000b12', 'demo-okapi-nord', 'Okapi nord (démo)', 'NG', '{en,ha}', '{securite,cryptographie,auth}'),
  ('01900000-0000-7000-8000-000000000b13', 'demo-jollof', 'Jollof (démo)', 'NG', '{en}', '{web,next.js,accessibilite}'),
  ('01900000-0000-7000-8000-000000000b14', 'demo-moringa', 'Moringa (démo)', 'TG', '{fr,ee}', '{agriculture,data,r}'),
  ('01900000-0000-7000-8000-000000000b15', 'demo-amazone', 'Amazone (démo)', 'BJ', '{fr,fon}', '{web,vue,css}'),
  ('01900000-0000-7000-8000-000000000b16', 'demo-pirogue', 'Pirogue (démo)', 'BJ', '{fr}', '{logistique,transport,api}'),
  ('01900000-0000-7000-8000-000000000b17', 'demo-ngoma', 'Ngoma (démo)', 'CM', '{fr,en}', '{ia,agents,mcp}'),
  ('01900000-0000-7000-8000-000000000b18', 'demo-ndole', 'Ndole (démo)', 'CM', '{fr,en}', '{infra,observabilite,linux}'),
  ('01900000-0000-7000-8000-000000000b19', 'demo-acajou', 'Acajou (démo)', 'GA', '{fr}', '{securite,vie-privee,hmac}'),
  ('01900000-0000-7000-8000-000000000b1a', 'demo-okoume', 'Okoume (démo)', 'CG', '{fr,ln}', '{mobile,react-native,javascript}'),
  ('01900000-0000-7000-8000-000000000b1b', 'demo-mbira-kin', 'Mbira kin (démo)', 'CD', '{fr,ln}', '{systemes,rust,linux}'),
  ('01900000-0000-7000-8000-000000000b1c', 'demo-savane', 'Savane (démo)', 'NE', '{fr,ha}', '{embarque,iot,reseau}'),
  ('01900000-0000-7000-8000-000000000b1d', 'demo-dune', 'Dune (démo)', 'MR', '{ar,fr}', '{geodonnees,donnees,python}'),
  ('01900000-0000-7000-8000-000000000b1e', 'demo-zellige', 'Zellige (démo)', 'MA', '{ar,fr}', '{web,angular,java}'),
  ('01900000-0000-7000-8000-000000000b1f', 'demo-atlas-gris', 'Atlas gris (démo)', 'MA', '{ar,fr,zgh}', '{blockchain,ethereum,cryptographie}'),
  ('01900000-0000-7000-8000-000000000b20', 'demo-jasmin', 'Jasmin (démo)', 'TN', '{ar,fr}', '{ia,rag,fastapi}'),
  ('01900000-0000-7000-8000-000000000b21', 'demo-medina', 'Medina (démo)', 'TN', '{ar,fr}', '{mobile,swift,ios}'),
  ('01900000-0000-7000-8000-000000000b22', 'demo-olivier', 'Olivier (démo)', 'DZ', '{ar,fr}', '{embarque,arduino,c++}'),
  ('01900000-0000-7000-8000-000000000b23', 'demo-papyrus', 'Papyrus (démo)', 'EG', '{ar,en}', '{data,mysql,statistiques}'),
  ('01900000-0000-7000-8000-000000000b24', 'demo-injera', 'Injera (démo)', 'ET', '{am,en}', '{ia,langues,llm}'),
  ('01900000-0000-7000-8000-000000000b25', 'demo-savana-run', 'Savana run (démo)', 'KE', '{en,sw}', '{web,node.js,webhooks}'),
  ('01900000-0000-7000-8000-000000000b26', 'demo-jacaranda', 'Jacaranda (démo)', 'KE', '{en,sw}', '{infra,cloud,ansible}'),
  ('01900000-0000-7000-8000-000000000b27', 'demo-colline', 'Colline (démo)', 'RW', '{rw,en,fr}', '{sante,data,vie-privee}'),
  ('01900000-0000-7000-8000-000000000b28', 'demo-dhow', 'Dhow (démo)', 'TZ', '{sw,en}', '{geodonnees,logistique,sql}'),
  ('01900000-0000-7000-8000-000000000b29', 'demo-crested-crane', 'Crested crane (démo)', 'UG', '{en}', '{education,web,django}'),
  ('01900000-0000-7000-8000-000000000b2a', 'demo-protea', 'Protea (démo)', 'ZA', '{en,zu}', '{blockchain,rust,bitcoin}'),
  ('01900000-0000-7000-8000-000000000b2b', 'demo-fynbos', 'Fynbos (démo)', 'ZA', '{en,xh,af}', '{open-source,documentation,tests}'),
  ('01900000-0000-7000-8000-000000000b2c', 'demo-ravinala', 'Ravinala (démo)', 'MG', '{mg,fr}', '{agriculture,iot,statistiques}'),
  ('01900000-0000-7000-8000-000000000b2d', 'demo-morna', 'Morna (démo)', 'CV', '{pt,en}', '{web,html,accessibilite}'),
  ('01900000-0000-7000-8000-000000000b2e', 'demo-kizomba', 'Kizomba (démo)', 'AO', '{pt}', '{mobile,android,kotlin}'),
  ('01900000-0000-7000-8000-000000000b2f', 'demo-acacia', 'Acacia (démo)', 'TD', '{fr,ar}', '{education,open-source,git}'),
  ('01900000-0000-7000-8000-000000000b30', 'demo-kalimba', 'Kalimba (démo)', 'MZ', '{pt,en}', '{infra,reseau,docker}');

INSERT INTO users (id, email, email_verified_at, role, status, provenance, created_at, updated_at, deleted_at)
SELECT s.id, s.username || '@demo.tiseo.invalid', '2026-12-19T12:00:00Z', 'member', 'active', 'demo', '2026-12-19T12:00:00Z', '2026-12-19T12:00:00Z', NULL
FROM seed_members s
WHERE NOT EXISTS (SELECT 1 FROM profiles p WHERE p.username = s.username)
AND NOT EXISTS (SELECT 1 FROM users x WHERE x.email = s.username || '@demo.tiseo.invalid')
ON CONFLICT (id) DO NOTHING;

-- Every audience is written out: the column defaults are private, and this seed exists to fill a public directory.
INSERT INTO profiles (user_id, username, display_name, intent, country_code, languages, github_username, bio, bio_language, open_to_collab, country_visibility, languages_visibility, skills_visibility, github_visibility, bio_visibility, open_to_collab_visibility, created_at, updated_at)
SELECT s.id, s.username, s.display_name, NULL, s.country_code, s.languages, NULL, NULL, NULL, true, 'public', 'public', 'public', 'private', 'private', 'public', '2026-12-19T12:00:00Z', '2026-12-19T12:00:00Z'
FROM seed_members s
JOIN users u ON u.id = s.id AND u.provenance = 'demo'
WHERE NOT EXISTS (SELECT 1 FROM profiles p WHERE p.username = s.username)
ON CONFLICT (user_id) DO NOTHING;

-- The subjects come from migration 00022.
INSERT INTO user_skills (user_id, tag_id, created_at)
SELECT s.id, t.id, '2026-12-19T12:00:00Z'
FROM seed_members s
JOIN profiles p ON p.user_id = s.id AND p.username = s.username
JOIN tags t ON t.slug = ANY (s.skills)
ON CONFLICT DO NOTHING;
