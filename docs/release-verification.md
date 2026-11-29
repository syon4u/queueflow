# QueueFlow release verification

## Disposable local checks

Use Node 20 or later, Python 3, tar, and a non-root local user. Install the two lockfiles with `npm ci` and `npm ci --prefix tests/integration`. The integration harness creates and removes its own loopback PostgreSQL cluster. It ignores hosted database settings. Run these checks from the repository root.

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

The UI uses real Vite, Supabase JS, PostgREST, and PostgreSQL for booking, check-in, serving, status, and signage. The browser harness blocks off-origin HTTP, service workers, external WebSockets and network access to Edge functions. The admin account case routes one exact loopback function request to its local handler. The Auth adapter exercises the sign-in, recovery request and password update forms with synthetic responses. Separate role-route cases seed synthetic sessions. The connected harness adapts committed PostgreSQL revision rows to the Realtime WebSocket protocol. The signage recovery case interrupts one socket, withholds board reads through a committed check-in, and requires the rejoined channel to recover the missed ticket. Hosted WAL delivery, provider auth, and Internet latency require staging.

The database suite also stops a synthetic PostgreSQL 17 instance, archives its data directory, verifies the archive digest, and restores to a new directory and port. The restored instance must return the original confirmation and one ticket on replay, enforce anonymous and staff permissions, and record the serve action and revision. A second case starts with an empty cold snapshot, books a ticket, marks a WAL recovery point, then books a second ticket. It recovers the first booking from archived WAL in a different data directory, confirms the later transaction was excluded, replays the receipt and serves the recovered ticket. Both cases print elapsed time from restoring the local archive to a verified database write.

The report suite seeds 1,100 appointments in one period plus two outcomes scheduled earlier. The admin display and downloaded JSON must agree on 1,101 completions, one no-show and a weighted mean wait of 13.6 minutes. The report RPC uses the caller's table policies in one database statement. Under the historical appointment policy a manager alone sees an empty report. The UI identifies the scope as records visible to that account. Broader reporting requires approved location rules.

The connected browser run tests ordinary staff break, reload and return. The SQL suite verifies self-only availability and denies a call while on break. Account status and role assignments are separate from availability. The admin Accounts form invokes the actual Edge handler and Supabase JS Auth admin client with a loopback Auth protocol adapter. The synthetic signup runs the PostgreSQL trigger and the test checks one unconfirmed identity with a customer assignment after a duplicate submission. Set the server variable `QUEUEFLOW_ACCOUNT_PROVISIONING=enabled` only after verifying the target Auth configuration, signup trigger and absence of live signup hooks on isolated staging. The form creates an identity without sending an invitation. Ownership verification and activation require a separate Auth flow.

The browser suite checks focus on validation and confirmation, linked error descriptions, status announcements, keyboard activation, and seven states with axe-core’s WCAG 2.0 and 2.1 A/AA tags. It checks receipt recovery during a failed lookup, print retry and rendered PDF, extension of the shared kiosk’s 30-second deadline, and clearing the receipt on expiry. The catalog case books a global service at a second office, checks the first office’s duration override and verifies one kiosk walk-in after a lost committed response. It also exercises a failed catalog read and the browser’s local date near midnight. Language cases check English, Spanish, Haitian Creole and Portuguese. Automated scans and browser accessibility snapshots cover these states. Physical screen readers, low-vision use, touch kiosks and physical printing/scanning still require device testing.

## Local acceptance record, November 29, 2026

These elapsed times are from the synthetic user action to the rendered update in separate Chromium contexts. The connected case uses the local revision-to-WebSocket adapter. The fallback case blocks the socket.

| Observed update | Connected | Polling fallback |
| --- | ---: | ---: |
| Kiosk walk-in appeared for staff | 519 ms | 24,976 ms |
| Kiosk walk-in appeared on signage | 542 ms | 2,785 ms |
| Served customer saw completion | 521 ms | 3,060 ms |
| Next customer saw position 1 | 517 ms | 9,643 ms |
| Signage removed the served ticket | 517 ms | 6,602 ms |
| Kiosk ticket moved to position 1 | 521 ms | 4,579 ms |
| Mobile displayed the new wait | 536 ms | 30,330 ms |
| Staff removed the served row | 538 ms | 328 ms |

The next customer's estimated wait fell from 37 to zero minutes. Their own service was configured for eight minutes. These are individual local observations. Repeat across two locations with the real Realtime service and record the distribution.

The PostgreSQL 17 restore drill reached a verified write in 440 ms from the cold archive and 632 ms with WAL replay to the named point. The clock starts at restore initiation after the archive is prepared. Staging recovery objectives require a separate measurement with representative size, authentication and storage.

## Migration reconciliation

The operator reported 68 hosted versions, 23 in Git, and two matching versions at the original comparison. This branch now has 29 migration files. The hosted inventory is owner-supplied and needs a fresh, sanitized manifest for reconciliation. Matching version IDs alone cannot establish schema or statement equivalence.

1. Have the staging owner supply a sanitized hosted version manifest (one 14-digit version per line) and a schema-only dump from an approved snapshot. Keep dumps outside Git. Record the project, timestamp, PostgreSQL version, CLI version, and timezone. Retain grants, policy predicates, trigger bindings, publications, function owners, search paths and extension versions. Remove any embedded secrets before sharing.
2. Establish an isolated baseline from that reviewed schema, using synthetic identities and rows. Produce the baseline and candidate dumps with the same pg_dump binary, schema selection and flags. Compare the supplied baseline with the candidate before and after applying each reviewed forward change in isolation.
3. Run `python3 scripts/reconcile-migrations.py hosted-versions.txt baseline.sql candidate.sql` offline. It reports version sets and schema digests. Exit code 1 means the inputs differ or could not be validated. Inspect the local schema diff and map each unmatched version to specific objects and the migration statements that produced them.
4. Review the actual type and uniqueness of `user_roles`, every RLS policy and definer RPC, signup and capacity triggers, queue windows and UTC boundaries, exposed schemas, and the Realtime publication. Test grants with distinct anonymous, customer, staff, manager, Power User, combined-role and admin sessions. Preserve existing assignment and location boundaries. Treat unmatched objects as unresolved until their owning migration or baseline can be identified.
5. Apply the resulting reviewed forward migration to isolated staging. Verify a clean restore there, repeat the full browser journey and capture connected/fallback timings before authorizing a release. The offline comparison emits no repair or replay commands.

## Remaining release gates

- Measure the two-second target with real Supabase Realtime and independent browser sessions at two locations. Verify recovery after socket loss, WAL publication membership and revision RLS. Public events should carry exactly `location_id` and `revision`.
- Verify Auth sign-in, recovery email callbacks, OAuth allowlists and sign-out with staging identities. Verify the profile/role trigger and any separate signup webhook configuration. Audit historical staff assignments with the owner before changing existing users.
- Verify manager reports and overrides against approved location scopes and real RLS. The repository contains a historical single-role constraint and singular role functions. The UI and protected Edge handlers read only the signed-in account’s assignments through current_account_roles(). The directory still reads through its existing RLS. Verify schema and account provisioning before enabling role edits, and record which Power User actions require a separate staff assignment.
- Verify actual GoTrue account creation, activation, and the hosted service/location write policies, attachment policies, mobile notification preferences, physical ticket print/scan and assistive technology. The mobile browser test verifies the configured wait, persisted device-alert setting and live change. Virtual check-in and cancellation run through the real form. Repeat the known-total report fixture with staging policies and approved manager locations. The local service editor test checks an admin update and a denied Power User update against the historical RLS policies. That denial is a product gap for location-scoped Power User management. Override controls are unavailable pending an authorized workflow.
- Direct email/SMS uses caller-scoped reads and an explicit server delivery switch. Leave providers disabled in staging. The SMS preview uses an in-browser sample. Inbound SMS also requires the server-side inbound switch and validates the published URL and all form fields using the Twilio SDK. The signed handler returns TwiML and records each provider message ID in the same transaction as the appointment update. Test with synthetic signed forms and disposable PostgreSQL. Automatic reminders and voice are unavailable. Capture test-provider receipts and delivery-failure behavior separately before live messaging.
- Exercise hosted backup recovery to a separate approved target, including point-in-time recovery, Auth and storage. Record recovery time and data loss against the owner’s objectives. Record realtime lag, oldest pending work, transition failures, sending errors and rollback ownership in the staging release record. Roll back the frontend and preserve booking receipts during rollback. Do not drop the receipt table or rewrite migration history to clear drift.

## Current scope of evidence

Local results apply to the tested commit. Record a separate CI result for its published SHA and a separate hosted staging result.

| Surface | Local verification | Open release check |
| --- | --- | --- |
| Customer, remote, virtual and mobile | Booking receipt after response loss, check-in, rank and wait, mobile preferences, cancellation | Hosted auth callbacks and WAN freshness |
| Kiosk, signage and staff | Two distinct tickets, 37- and 8-minute services, staff call and serve, revision and polling modes, ordinary staff break and return across reload, PDF receipt and retry | Physical print/scan, hosted availability schema, multi-location reconnect |
| Manager, Power User and admin | Report UI and JSON export with known totals, manager visibility under historical RLS, combined-role portal, account directory, profile edit through existing RLS, service edit success and denial, admin account creation and duplicate through local Auth adapter, admin health and SMS preview | Manager overrides, real GoTrue provisioning and activation, Power User service writes under historical RLS, approved cross-location scopes |
| Accessibility and translation | Booking and kiosk keyboard errors, focus and confirmation, remote live announcements, axe scans, browser accessibility snapshots, four language cases, ticket timeout and extension | Full WCAG 2.1 AA evaluation across routes, locales, assistive technology and devices |
| Delivery and operations | Fail-closed project selection, offline provider contracts, signed inbound callbacks, duplicate delivery, built PWA offline lookup and static cache, build, migration drift checks, cold restore and named-point WAL recovery | Provider sandbox receipts, automatic reminders and voice, production-shaped restore and incident recovery |

Hosted acceptance is pending. The branch uses a disposable PostgreSQL schema reconstructed from the checked-in contracts and the repository's policies. Reconcile the hosted schema before applying forward changes.
