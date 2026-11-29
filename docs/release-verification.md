# QueueFlow release verification

## Disposable local checks

Use Node 20 or later, Python 3, and a non-root local user. Install the two lockfiles with `npm ci` and `npm ci --prefix tests/integration`. The integration harness creates and removes its own loopback PostgreSQL cluster. It ignores hosted database settings. Run these checks from the repository root.

```sh
npx tsc -p tsconfig.node.json --noEmit
npx tsc -p tsconfig.app.json --noEmit
npm run lint
npx vitest run
npm --prefix tests/integration test
node tests/edge-handlers.mjs
VITE_QUEUEFLOW_TARGET=local VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-build-only npx vite build
```

Install a local PostgREST executable (verified with 16.6) and Chromium. Set `POSTGREST_BIN` and `CHROMIUM_BIN` to their executable paths. Run `npm --prefix tests/integration run test:browser`, then `npm --prefix tests/integration run test:browser -- --polling`. Timing starts at the user action and ends when the other portal renders the change. The connected run fails at two seconds. The fallback has a separate 35-second allowance for the longest polling interval.

After the local-target build, run `node tests/integration/pwa.mjs` with the same Chromium executable. It checks the built worker in a fresh browser, verifies the cache contents and opens a deep link offline. Its loopback proxy rejects all other destinations, including service-worker traffic.

The UI uses real Vite, Supabase JS, PostgREST, and PostgreSQL for booking, check-in, serving, status, and signage. The browser harness blocks off-origin HTTP, all edge function requests, service workers and external WebSockets. The Auth adapter exercises the sign-in, recovery request and password update forms with synthetic responses. Separate role-route cases seed synthetic sessions. The connected harness adapts committed PostgreSQL revision rows to the Realtime WebSocket protocol. The signage recovery case interrupts one socket, withholds board reads through a committed check-in, and requires the rejoined channel to recover the missed ticket. Hosted WAL delivery, provider auth, and Internet latency require staging.

## Migration reconciliation

The operator reported 68 hosted versions, 23 in Git, and two matching versions before this tranche. Treat those numbers as inventory from that point in time. Matching version IDs alone cannot establish schema or statement equivalence.

1. Have the staging owner supply a sanitized hosted version manifest (one 14-digit version per line) and a schema-only dump from an approved snapshot. Keep dumps outside Git. Record the project, timestamp, PostgreSQL version, CLI version, and timezone. Retain grants, policy predicates, trigger bindings, publications, function owners, search paths and extension versions. Remove any embedded secrets before sharing.
2. Establish an isolated baseline from that reviewed schema, using synthetic identities and rows. Produce the baseline and candidate dumps with the same pg_dump binary, schema selection and flags. Compare the supplied baseline with the candidate before and after applying each reviewed forward change in isolation.
3. Run `python3 scripts/reconcile-migrations.py hosted-versions.txt baseline.sql candidate.sql` offline. It reports version sets and schema digests. Exit code 1 means the inputs differ or could not be validated. Inspect the local schema diff and map each unmatched version to specific objects and the migration statements that produced them.
4. Review the actual type and uniqueness of `user_roles`, every RLS policy and definer RPC, signup and capacity triggers, queue windows and UTC boundaries, exposed schemas, and the Realtime publication. Test grants with distinct anonymous, customer, staff, manager, Power User, combined-role and admin sessions. Preserve existing assignment and location boundaries. Treat unmatched objects as unresolved until their owning migration or baseline can be identified.
5. Apply the resulting reviewed forward migration to isolated staging. Verify a clean restore there, repeat the full browser journey and capture connected/fallback timings before authorizing a release. The offline comparison emits no repair or replay commands.

## Remaining release gates

- Measure the two-second target with real Supabase Realtime and independent browser sessions at two locations. Verify recovery after socket loss, WAL publication membership and revision RLS. Public events should carry exactly `location_id` and `revision`.
- Verify Auth sign-in, recovery email callbacks, OAuth allowlists and sign-out with staging identities. Verify the profile/role trigger and any separate signup webhook configuration. Audit historical staff assignments with the owner before changing existing users.
- Verify manager reports and overrides against approved location scopes and real RLS. The repository contains a historical single-role constraint and singular role functions. The UI and protected Edge handlers read only the signed-in account’s assignments through current_account_roles(). The directory still reads through its existing RLS. Verify schema and account provisioning before enabling role edits, and record which Power User actions require a separate staff assignment.
- Verify actual account creation and the hosted service/location write policies, attachment policies, mobile notification preferences, physical ticket print/scan and assistive technology. The mobile browser test verifies the configured wait, persisted device-alert setting and live change. Virtual check-in and cancellation run through the real form. Check reports against known synthetic totals. The local service editor test checks an admin update and a denied Power User update against the historical RLS policies. That denial is a product gap for location-scoped Power User management. Override controls are unavailable pending an authorized workflow.
- Direct email/SMS uses caller-scoped reads and an explicit server delivery switch. Leave providers disabled in staging. The SMS preview uses an in-browser sample. Inbound SMS also requires the server-side inbound switch and validates the published URL and all form fields using the Twilio SDK. The signed handler returns TwiML and records each provider message ID in the same transaction as the appointment update. Test with synthetic signed forms and disposable PostgreSQL. Automatic reminders and voice are unavailable. Capture test-provider receipts and delivery-failure behavior separately before live messaging.
- Record backup/restore, realtime lag, oldest pending work, transition failures, sending errors and rollback ownership in the staging release record. Roll back the frontend and preserve booking receipts during rollback. Do not drop the receipt table or rewrite migration history to clear drift.

## Current scope of evidence

| Surface | Verified locally and covered by CI | Open release check |
| --- | --- | --- |
| Customer, remote, virtual and mobile | Booking receipt after response loss, check-in, rank and wait, mobile preferences, cancellation | Hosted auth callbacks and WAN freshness |
| Kiosk, signage and staff | Two distinct tickets, 37- and 8-minute services, staff call and serve, revision and polling modes, admin break and return from the staff portal | Physical print/scan, ordinary staff availability-write policies, multi-location reconnect |
| Manager, Power User and admin | Manager report route, combined-role portal, account directory, profile edit through existing RLS, service edit success and denial, admin health and SMS preview | Manager overrides, Auth account provisioning, Power User service writes under historical RLS, approved cross-location scopes |
| Accessibility and translation | Booking field labels, Spanish document language and keyboard-operated signage | Complete keyboard and screen-reader journeys in each supported locale |
| Delivery and operations | Fail-closed project selection, offline provider contracts, signed inbound callbacks, duplicate delivery, built PWA offline lookup and static cache, build and migration drift checks | Provider sandbox receipts, automatic reminders and voice, production-shaped restore and incident recovery |

Hosted acceptance is pending. The branch uses a disposable PostgreSQL schema reconstructed from the checked-in contracts and the repository's policies. Reconcile the hosted schema before applying forward changes.
