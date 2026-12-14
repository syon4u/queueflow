import { createHash } from 'node:crypto';

// Names and SHA-256 function definition fingerprints from the reviewed
// 20261202222910 synthetic rehearsal, captured with search_path=pg_catalog.
// Whole definitions protect the order and parameters of limiter calls as well
// as the board projection. A renamed, wrapped or replaced API needs review.
export const releasedRoutines = {
  'calendar_private.advance_service_text_revision()': 'e97d664418478d57e6549af6629ece1ec9434a1266ff359d334177c6d643520c',
  'calendar_private.may_edit_service_text(uuid,uuid)': '6f9c7841d9d64c86d70f45edd116066b2d577bfc275ed2f1bb3da4562c162ed6',
  'calendar_private.translation_office_scope(uuid)': 'b83af5df19fb8ba0c99b1004d5b78ecd3968e47f10f215caa2ec62a887444926',
  'public.service_text_editable_offices()': 'eb23db9381b8a52640848a8c721a88edb6063452cd0cfdcd9e840ac977b65196',
  'public.get_current_user_role()': 'ddd492bffdf571421a74da744a1311e4b52378b182edf1805f9fdb326164a817',
  'public.normalize_phone(text)': '77db2d1689c776ab6363061fa2b8a74ad406518af86ab6405cc3481ac4b2db85',
  'public.request_ip()': 'a40152610cdd3b5bc37d81166420d1e8738c27b5f117610e6bd529031c8b6209',
  'public.rate_limit_hit(text,text,interval,integer)': '864ef4be417fa40e097ddce46cb0d22a438365355d65af336c36e185997ff9cc',
  'public.public_appointment_payload(uuid)': '6103cdddcd050ee5988fbc597e9970489ab1477e20486f28cc77fa0feaada493',
  'public.public_cancel_appointment(uuid,text)': '72a4d5e4353c28e2544ffe81a49c390cbb84fcc5ea05da6d75dfbcbdea123f34',
  'public.public_check_in(uuid,text)': 'c6841d73da104ceacf61043fef7ad1aa6de6ef2fa6447f41162b24bed8a4658e',
  'public.public_create_appointment(text,text,text,text,uuid,uuid,timestamp with time zone,text,text,boolean)': '353aad953e7a5ff843dfd94569b0fdd0be749d524b35d2504a6fbec566546bf2',
  'public.public_find_appointment(text,text,text,uuid)': '3381f6365e4a0e08f164e28d99c2dac48e1f9b38dd06d45e0445c7fe123d15a3',
  'public.public_list_appointments(text,text,text)': 'a6fd20672bd0e23c3a5f6beba5081527f84af5f258e8766dd48251f3c1841d38',
  'public.public_match_appointments(text,text,text)': '74ae76f1c8b885ee53bd19aeed364b8ec8921589d230fadf1ea680e235211859',
  'public.public_queue_snapshot(uuid)': '72811cc77cae6116e69f34ebd1c1640ef59dea605d7e4233cd579db9b3d97aa6',
  'public.public_signage_board(uuid)': 'b15bde0a29cb582c63c9985133305e4909afe20d7d87f6651551e0d68b1fc723',
};

// All 34 shared columns, column grants, constraints, policies and triggers
// are identical in the reviewed release and fresh PG15/17 branch fixtures.
// Pin them even if both supplied snapshots have the same partial definition.
const sharedShape = '3caf90607310e48bb0e8acc22ebd3772a68f349b8d5d6ed757b1ea87fbd26344';
const sharedTables = [
  'calendar_private.companies', 'calendar_private.offices', 'calendar_private.administrators',
  'public.service_translations',
];
const relations = [...sharedTables, 'public.public_rate_limits', 'public.services'];
const required = [
  ['schema', 'calendar_private'],
  ['api role', 'anon'], ['api role', 'authenticated'],
  ...relations.map(name => ['relation', name]),
  ...['visible_service_text', 'insert_office_text', 'update_office_text', 'delete_office_text']
    .map(policy => ['policy', 'public.service_translations.' + policy]),
  ['trigger', 'public.service_translations.advance_service_text_revision'],
];
const known = new Set(Object.keys(releasedRoutines).map(name => name.split('(')[0]));
const rowKey = (kind, name) => JSON.stringify([kind, name]);

// Input snapshots are validated by staging-catalog. This is an additional
// preservation check against an independently reviewed staging baseline.
// No connection, database rows, schema edits or membership inference here.
export function serviceReleaseDrift(baseline, candidate) {
  const differences = new Set();
  function inspect(snapshot, side) {
    const objects = new Map();
    const routines = new Map();
    const shape = [];
    for (const {kind, name, digest, source_digest} of snapshot.objects) {
      if (kind === 'routine') {
        const fn = name.split('(')[0];
        if (known.has(fn) || fn.startsWith('public.public_') || fn === 'public.kiosk_check_in') {
          if (!Object.hasOwn(releasedRoutines, name)) {
            differences.add(side + ' unreviewed visitor RPC or overload. Verify rate limits and visibility ' + JSON.stringify(name));
          }
          routines.set(name, source_digest);
        } else continue;
      } else if (kind !== 'api role' && name !== 'calendar_private' && !relations.some(table =>
        name === table || name.startsWith(table + '.') || (kind === 'index' && name.startsWith(table + '_')))) continue;
      objects.set(rowKey(kind, name), digest);
      if (sharedTables.some(table => name.startsWith(table + '.'))) shape.push([kind, name, digest]);
    }
    if (createHash('sha256').update(JSON.stringify(shape.sort())).digest('hex') !== sharedShape) {
      differences.add(side + ' incomplete or changed enrollment and translation schema');
    }
    for (const [kind, name] of required) {
      if (!objects.has(rowKey(kind, name))) differences.add(side + ' missing ' + name);
    }
    for (const [name, expected] of Object.entries(releasedRoutines)) {
      if (routines.get(name) !== expected) {
        const check = name.startsWith('public.') && !name.includes('service_text') && !name.includes('get_current_user_role')
          ? 'rate limit or visitor privacy' : 'office access';
        differences.add(side + ' missing or changed ' + check + ' contract ' + name);
      }
    }
    return objects;
  }
  const before = inspect(baseline, 'baseline');
  const after = inspect(candidate, 'candidate');
  if (baseline.version !== candidate.version || baseline.timezone !== candidate.timezone) {
    differences.add('PostgreSQL version or time zone changed');
  }
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    if (before.get(key) !== after.get(key)) differences.add('service release drift ' + key);
  }
  return [...differences].sort();
}
