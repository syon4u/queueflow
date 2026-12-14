# QueueFlow release verification

## Disposable local checks

Use Node 20 or later, Python 3, tar, and a non-root local user. Install the two lockfiles with `npm ci` and `npm ci --prefix tests/integration`. The integration harness creates and removes its own loopback PostgreSQL cluster. It ignores hosted database settings. Run these checks from the repository root.

```sh
npx tsc -p tsconfig.node.json --noEmit
npx tsc -p tsconfig.app.json --noEmit
npm run lint
npx vitest run
npm --prefix tests/integration test
QUEUEFLOW_TEST_PG_MAJOR=15 npm --prefix tests/integration test
node tests/edge-handlers.mjs
VITE_QUEUEFLOW_TARGET=local VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-build-only npx vite build
```

Install a local PostgREST executable (verified with 16.6) and Chromium. Set `POSTGREST_BIN` and `CHROMIUM_BIN` to their executable paths. Run `npm --prefix tests/integration run test:browser`, then `npm --prefix tests/integration run test:browser -- --polling`. Timing starts at the user action and ends when the other portal renders the change. The connected run fails at two seconds. The visible, disconnected case has a separate eight-second gate. A separate silent-socket test includes transport failure detection.

After the local-target build, run `node tests/integration/pwa.mjs` with the same Chromium executable. It checks the built worker in a fresh browser, verifies the cache contents and opens a deep link offline. Its loopback proxy rejects all other destinations, including service-worker traffic.

The UI uses real Vite, Supabase JS, PostgREST, and PostgreSQL for booking, check-in, serving, status, and signage. The browser harness blocks off-origin HTTP, service workers, external WebSockets and network access to Edge functions. The admin account case routes one exact loopback function request to its local handler. The Auth adapter exercises the sign-in, recovery request and password update forms with synthetic responses. Separate role-route cases seed synthetic sessions. The connected harness adapts committed PostgreSQL revision rows to the Realtime WebSocket protocol. The signage recovery case interrupts one socket, withholds board reads through a committed check-in, and requires the rejoined channel to recover the missed ticket. Hosted WAL delivery, provider auth, and Internet latency require staging.

The database suite asserts the selected major and UTC after boot. It replays the checked-in queue migrations and selected historical policies on a reconstructed fixture. It also stops the selected instance (15.8 or 17.12), archives its data directory, verifies the archive digest, and restores to a new directory and port. The restored instance must return the original confirmation and one ticket on replay, enforce anonymous and staff permissions, and record the serve action and revision. A second case starts with an empty cold snapshot, books a ticket, marks a WAL recovery point, then books a second ticket. It recovers the first booking from archived WAL in a different data directory, confirms the later transaction was excluded, replays the receipt and serves the recovered ticket. Both cases print elapsed time from restoring the local archive to a verified database write.

The report suite seeds 1,100 appointments in one period plus two outcomes scheduled earlier. The admin display and downloaded JSON must agree on 1,101 completions, one no-show and a weighted mean wait of 13.6 minutes. The report RPC uses the caller's table policies in one database statement. A manager-only caller receives SQLSTATE 42501 and an explicit scope message. Export stays disabled. SQL cases cover an omitted location, the profile’s own location and a different location. A second independently authorized role retains the reads allowed by its existing RLS. The optional profile location lacks a maintained manager assignment workflow. The consolidated employee query explicitly supplies null for this field. The owner needs to identify the authoritative assignment source, who may maintain it, whether it covers multiple offices and whether reassignment changes access to historical periods.

The Staff tab in `/performance-report` groups outcomes by the recorded final assignee, with the legacy `staff_id` as fallback. The table, chart and downloaded JSON use elapsed minutes from the original start to the recorded end. Only completed outcomes in the selected period with both timestamps and a nonnegative interval contribute to the mean and median. There is no upper cutoff. A handoff leaves the full visit in one row. The number of timed visits can be smaller than the completion count. The legacy export field `average_service_time` is zero when there are no samples. Check `duration_samples` to distinguish that case from a measured zero. The median is null for an empty sample.

Run `QUEUEFLOW_TEST_PG_MAJOR=15 npm --prefix tests/integration run test:browser -- --report-duration` with the existing loopback browser harness. Two completed visits of 8 and 12 minutes yield a mean and median of 10 while the overnight visit is open. Upon its 22-hour completion the mean is 446.7 minutes and the median is 12. A separate visit with 7 and 13 minutes under successive clerks appears as 20 minutes under the final assignee. The suite checks manager-only denial, the authorized report and download, preserved history, missing timestamps and a measured zero. These fixtures reproduce a reporting risk documented in the [Tennessee Comptroller audit, printed pp. 42–43](https://capitol.tn.gov/Archives/Joint/committees/gov-opps/jud/Department_of_Safety_and_Homeland_Security.pdf#page=49).

Before rollout, reconcile the report RPC and its current grants in staging. Apply the additive elapsed-duration migration before the UI, then repeat the fixture with authorized test identities and confirm the export under the approved office scope. Individual clerk labor time would require a separate definition and coverage of historical assignment intervals.

The connected browser run tests ordinary staff break, reload and return. The SQL suite verifies self-only availability and denies a call while on break. Account status and role assignments are separate from availability. The admin Accounts form invokes the actual Edge handler and Supabase JS Auth admin client with a loopback Auth protocol adapter. The synthetic signup runs the PostgreSQL trigger and the test checks one unconfirmed identity with a customer assignment after a duplicate submission. Set the server variable `QUEUEFLOW_ACCOUNT_PROVISIONING=enabled` only after verifying the target Auth configuration, signup trigger and absence of live signup hooks on isolated staging. The form creates an identity without sending an invitation. The account holder can request recovery at sign-in, verify the mailbox link and set a password. The local Auth gate exercises this flow for a newly provisioned identity.

The browser suite checks focus on validation and confirmation, linked error descriptions, status announcements, keyboard activation, and seven customer-facing states with axe-core’s WCAG 2.0 and 2.1 A/AA tags. It checks receipt recovery during a failed lookup, print retry and rendered PDF, extension of the shared kiosk’s 30-second deadline, and clearing the receipt on expiry. The catalog case books a global service at a second office, checks the first office’s duration override and verifies one kiosk walk-in after a lost committed response. It also exercises a failed catalog read and the browser’s local date near midnight. Language cases check English, Spanish, Haitian Creole and Portuguese. Automated scans and browser accessibility snapshots cover these states. Physical screen readers, low-vision use, touch kiosks and physical printing/scanning still require device testing.

### Customer status speech rehearsal

The two-customer browser journey observes the original polite, atomic connection and ticket regions from before receipt lookup. It checks text mutations, accessible status text, focus, repeated equal revision responses and polling/stale recovery. These are browser observations. Actual speech needs a screen reader and browser pairing. [W3C ARIA22 procedure](https://www.w3.org/WAI/WCAG21/Techniques/aria/ARIA22#tests)

For a manual pass, use an isolated synthetic office and a test browser with VoiceOver/Safari or an equivalent screen reader. Keep the customer tab in the foreground and control staff and test network conditions from a separate session.

1. Check in A for a 37-minute service, then B for an 8-minute service. In B’s `/status` page, type B’s receipt and press Enter in the confirmation field. Listen for the queue state, position 2 and estimated wait of 37 minutes. Leave keyboard focus in the field.
2. Have staff call and complete A. Listen for B’s position 1 and estimated wait of 0 minutes. Confirm focus stays in the field. Allow each polite message to finish before the next change.
3. Use the fixture transport or a test proxy on B’s session to close the existing Realtime socket and hold reconnects while receipt and revision reads succeed. Listen for “Live updates are interrupted. Checking the queue periodically.” After at least two successful polls with the same revision, check for silence from both regions.
4. Fail the next revision read in B’s session. Listen for “Queue updates are unavailable. The displayed queue may be out of date.” Restore successful polls and listen for the polling message once. Restore the socket and confirm the warning clears after catch-up and keyboard focus stays in the field.
5. Record the browser, OS, screen reader and versions, language, spoken phrases, any repeat or omission, and the focused control. This speech rehearsal is pending.

## Local Auth and employee browser gates

Run the following commands with the pinned local binaries from the CI workflow. For Auth, extract both the executable and migrations from the same checksum-verified v2.177.0 archive and set `GOTRUE_BIN` to the executable. Install Playwright Firefox or set `FIREFOX_BIN`.

```sh
npm --prefix tests/integration run test:browser -- --auth
npm --prefix tests/integration run test:browser -- --staff-table
npm --prefix tests/integration run test:browser -- --employees
npm --prefix tests/integration run test:browser -- --employees --firefox
QUEUEFLOW_TEST_PG_MAJOR=15 npm --prefix tests/integration run test:browser -- --outage
npm --prefix tests/integration run test:browser -- --outage --firefox
npm --prefix tests/integration run test:browser -- --load
npm --prefix tests/integration run test:browser -- --load --polling
```

The Auth process binds to loopback with its own JWT key and an explicit environment. A database email hook stores synthetic link hashes in the disposable database. Both public signup and admin provisioning use the real Auth server, SDK and signup trigger. Checks cover confirmation before sign-in, duplicate provisioning, customer-only activation, expired and already-used links, and old and new credentials after recovery. Provisioning itself generates no link. The real Auth browser suite also navigates sign-in, recovery and return in Spanish, Haitian Creole and Portuguese.

Employee tests use 320px staff, 390px admin and 1024px tablet viewports. They exercise keyboard navigation, scrolling, queue operations, retry after a failed staff read or break update, and the disabled admin provisioning state. Chromium and Firefox run the same checks and automated WCAG 2.1 A/AA scans. The staff activity and search views read the same authorized queue as the dashboard. Queue activity uses the same atomic call and serve operations. The staff inbox focuses its heading on entry, restores focus to the bell on dismissal and requests device permission only through its dedicated button. Staff arrival notices count changes in the authorized queue read. The connected browser suite also inspects channel joins across the portal journey and rejects subscriptions to raw appointment records.

## Staff appointments

The staff appointments browser gate re-enters a selected-customer booking after losing its committed response. It checks in, starts, pauses, resumes, completes and cancels through the actual table. Booking receipts bind the employee, selected customer, location, service, time and notes. The table’s caller-scoped commands check the observed state and timestamp, enforce ticket ownership and retain slot and seat rules. Preserve the staff booking audit receipts alongside appointment IDs across rollback and restore. A pause returns the ticket to the end of its office queue. Legacy in-progress rows without an assigned owner need an approved reconciliation before a clerk can complete or pause them.

Staff appointment pages return 25 rows with filtered totals from one snapshot. The browser test searches past 1,030 earlier completions, switches pages and confirms the active ticket is still visible on the daily queue. Database tests on both versions also decode the local publication through PostgreSQL’s pgoutput plugin and verify that a rolled-back check-in produced no committed revision.

## Disconnected refresh and recovery

In each tab, consumers at the same location share a revision channel and a fallback probe. While the socket is healthy, revisions trigger authorized queue reads and the queue views retain a one-minute foreground reconciliation. The SDK uses a five-second WebSocket heartbeat. A local socket-state check detects a stalled closing handshake. Neither check reads queue rows.

While disconnected and visible, the app checks a 32-character change token every 3.0–3.3 seconds after the preceding check finishes. PostgreSQL computes it over the caller-visible location and revision pairs. A changed token triggers a normal authorized query. An unchanged token leaves the full queue alone. Failed probes time out after six seconds and back off exponentially up to 29.7 seconds between attempts. A hidden or offline tab cancels its probe. On return or rejoin, the app catches up and clears the degraded notice after a successful data read.

The browser drill measures a silent socket with no heartbeat replies, visible HTTP failure, retry backoff and recovery while the scoped queue read is held. It counts database requests during healthy idle time, a disconnected idle period and a synthetic Page Visibility change. The arrival appeared on staff in 8,452 ms in Chromium 159 on PostgreSQL 15.8 and 8,414 ms in Firefox 159 on PostgreSQL 17.12, measured from the start of the silent outage. Both tests observed zero database reads during the hidden-tab interval. Timer tests cover a never-acknowledged join, coalescing subscribers, the retry ceiling and a late probe response after rejoin. Hosted WAN behavior, device sleep and operating-system throttling still require independent staging and hardware runs.

## Two-office load record

The local load case creates 63 tickets across two offices. After four ordered arrivals, 56 joins run eight at a time with seven concurrent same-key retries. Three further arrivals at the second office are timed from the PostgREST join request. Three serves at the first office are timed from the staff button. The second office’s signage excludes the first office’s tickets. At the first office the fourth customer’s estimated wait falls from 82 to 45, 37 and zero minutes.

| Update | Connected samples, ms | Polling samples, ms |
| --- | --- | --- |
| Join to staff | 231, 261, 96 | 2,377, 218, 822 |
| Join to signage | 208, 190, 190 | 2,322, 795, 816 |
| Serve to staff | 327, 303, 252 | 298, 186, 166 |
| Serve to signage | 382, 281, 335 | 2,499, 1,982, 2,414 |
| Serve to customer status | 378, 280, 326 | 976, 886, 854 |

The previous revision (`a790a04`) took 20,615–29,310 ms to display disconnected arrivals on the staff screen in the same fixture. The connected burst took 513 ms with 9 full staff queue reads by convergence. The disconnected burst took 409 ms with 2 full reads. Across the entire load case staff made zero fallback probes while connected and 5 while disconnected. Revision refreshes are batched for 100 ms, with a trailing read when another commit arrives during an outstanding refresh. The connected gate retains the two-second limit. A second run using Firefox with the socket blocked displayed the three staff arrivals in 1,975, 955 and 902 ms. Three observations per action characterize this fixture only. A separate connected probe edits a shared service from 12 to 19 minutes. The third ticket’s wait changed from 24 to 38 minutes in 195 ms on remote status and 192 ms on signage. PostgreSQL tests cover affected and idle offices and a no-op edit.

## Local acceptance record, November 29, 2026

These elapsed times are from the synthetic user action to the rendered update in separate Chromium 159.0.8154.6 contexts against PostgreSQL 15.8. The connected case uses the local revision-to-WebSocket adapter. The fallback case blocks the socket.

| Observed update | Connected | Polling fallback |
| --- | ---: | ---: |
| Kiosk walk-in appeared for staff | 347 ms | 1,147 ms |
| Kiosk walk-in appeared on signage | 363 ms | 2,146 ms |
| Served customer saw completion | 572 ms | 2,501 ms |
| Next customer saw position 1 | 596 ms | 2,501 ms |
| Signage removed the served ticket | 567 ms | 1,996 ms |
| Kiosk ticket moved to position 1 | 572 ms | 3,648 ms |
| Mobile displayed the new wait | 593 ms | 3,646 ms |
| Staff removed the served row | 471 ms | 270 ms |

The next customer's estimated wait fell from 37 to zero minutes. Their own service was configured for eight minutes. These are individual local observations. Repeat across two locations with the real Realtime service and record the distribution.

The PostgreSQL 15.8 restore drill reached a verified write in 459 ms from the cold archive and 766 ms with WAL replay. The corresponding PostgreSQL 17.12 timings were 498 ms and 1,075 ms. The clock starts at restore initiation after the archive is prepared. Staging recovery objectives require a separate measurement with representative size, authentication and storage.

## Native service trial, November 29, 2026

A disposable PostgreSQL 15.8 fixture started GoTrue v2.177.0, Mailpit v1.34.0, and Supabase Realtime v2.177.1 from its pinned Linux amd64 release layer with wal2json 2.5. The release ran its own metadata and tenant migrations. All seven listening sockets owned by the Realtime, EPMD and Mailpit processes were on loopback. Two synthetic users signed up through QueueFlow, confirmed through the local SMTP inbox and signed in with passwords. A real Auth refresh rotated both tokens and the user endpoint returned the same identity.

The browser reached native Realtime through the loopback WebSocket endpoint. Channel join failed before subscription registration. Realtime's pinned UUID 1.1.8 library creates subscription IDs with `UUID.uuid1()`. An isolated call to that function failed in `uuid1_node`. Both stock Erlang networking backends returned `{:error, :eperm}` from `:inet.getifaddrs` in the Work environment. The local trial provides no native subscriber authorization, WAL delivery or portal latency result. The overhaul branch push workflow adds an independent native trial on its standard Ubuntu runner. A successful gate requires the RLS-filtered change to reach the authorized staff session, a later allowed commit to reach both signed-in sessions, and the kiosk join and staff serve to reach their observing portals within two seconds with zero fallback probes. Check the native step on the exact commit for results.

The native gate keeps a staff-only clerk and a customer-only visitor for its delivery and authorization checks. A third signup holds both roles. From the staff sidebar, that user opens Check Queue Status, books and checks in with the receipt, verifies rank, and cancels through appointment lookup. The browser checks the customer pages' REST requests against the catalog, receipt and revision endpoints. The unrelated reservation must survive. The authorization control is installed before fixture bookings. The signed-in staff and visitor first demonstrate opposite read results for the same revision row. The native test then checks suppression through both kiosk arrival and service completion, with a later visible commit on each stream. Receipt possession is the existing customer ownership contract. QueueFlow has no verified account-to-ticket link for automatic listing by identity.

The new-profile default is off shift. Explicit availability controls both Call Next Customer and Start on the appointment table. The database verifies availability when assigning. The suite exercises a new clerk, a saved shift after reload, a failed shift read and retry, and the self-only break and return. For local Chromium or Firefox with the protocol fixture, run `node tests/integration/browser.mjs --personal-shift` with the same browser and PostgREST environment as the other journeys. The only forward migration changes a column default. Reconcile existing hosted shift values and their provenance in approved staging before release.

Advanced Tools derives coverage and workload choices from explicit shifts among the caller's visible directory rows. The Performance tab reads the caller's own shift. Break Management offers the existing self-only control to staff and admin assignments. The old handover simulation used an undocumented supervisor identifier and wrote account status. A durable handover and approval workflow needs an owner-approved supervisor and location policy. Future appointment distribution remains a separate scheduling contract from claiming a waiting ticket.

To repeat on a Linux amd64 host with Python 3.12+, install the two npm lockfiles and the pinned browser, GoTrue and PostgREST binaries described above. Run `python3 tests/integration/install-native.py /path/to/new-tools`, set `QUEUEFLOW_NATIVE_TOOLS` to that directory, and run `QUEUEFLOW_TEST_PG_MAJOR=15 node tests/integration/browser.mjs --native`. The installer checks SHA-256 for the upstream release layer, Mailpit archive and wal2json package before extraction. Each run creates its own database, signing material, service processes and inbox. Managed publication configuration, network latency, multi-node recovery and provider callbacks remain staging gates.

## Staff office assignments and break handoff

Use the caller inventory, two-phase roster validator and protected cutover order before running the staff-office migration. [Staff office migration release gate](staff-office-cutover.md)

The private staff-office table starts empty. Only independently verified staff-to-office grants belong in it. The checked-in profile has one optional home office and supplies no evidence of additional authorized offices. A staging release requires the owner to reconcile the office roster and load the approved assignments before enabling the staff workflow. The migration creates no real grants. A staff account without assignments sees no visits. Contact search requires a prior visit at an assigned office. Staff history, reminders, queue positions, visit-related notifications and customer notes are subject to the same boundary. Anonymous and signed-in customer booking use the existing receipt RPCs. Inventory any external integrations that insert directly into the appointments table and move customer booking callers to the supported RPC before release. Verify all production-specific views, definer routines, grants and historical records against the staging catalog. The public booking and kiosk receipt flows continue to operate independently. The manager reporting policy has its own unresolved assignment and history requirements.

The staff queue supports selecting an assigned office, taking over a visit from another assigned clerk on break, and completing that same visit. The transfer records the old and new assignees and preserves the start time and ticket. The disposable browser gate runs with `--staff-offices`. Check a real roster, revoked access, concurrent handoffs and the managed migration in staging before release.

**Freshness measurements.** Connected delivery has a two-second design target from committed mutation to visible portal update. In a separate isolated CI fault test, a socket left open while messages and heartbeats stopped took 8.453 s and 8.456 s to detect and display the new arrival. Those measurements include outage detection and catch-up. Measure both cases separately in managed staging; hosted timings remain unverified.

## Scheduled arrivals and walk-in tracking

Run `npm --prefix tests/integration run test:browser -- --arrivals` with the local browser binaries above. Add `--firefox` for Firefox. The booking dialog and scheduled appointment lookup encode an opaque arrival-only token locally. The existing APT code remains available if rendering fails. At the kiosk, select the booked office and choose **Check in for a scheduled appointment**. A keyboard-wedge scanner can type the token and Enter. The same field accepts the appointment-specific APT code. The kiosk checks the office and transitions the existing appointment in one transaction. Ambiguous short codes require the QR or staff assistance. The kiosk returns the ticket number, state and position. Walk-in tickets still print a mobile tracking link.

The browser gate decodes both PNGs independently, retries after a committed response is dropped, checks a second office and a sibling booking, and opens the printed tracking target under loopback. PostgreSQL tests cover concurrent token issuance, racing scans, collision refusal, and the existing closed, capacity and terminal-state rules. The email action in the staff appointments table resolves the visit and stored recipient through the caller's session. Its offline Edge contract captures the provider request and decodes the actual PNG attachment. The public booking page provides the receipt on screen. Automatic email dispatch from anonymous booking has no verified recipient or delivery contract; the implemented email path is staff-initiated.

Before releasing, reconcile and rehearse the migration on an approved managed staging target. Exercise the intended scanner's keyboard layout, terminator and focus behavior with a QR on a phone and a printed confirmation. Verify physical printer margins, contrast, scaling and a phone scan of the walk-in ticket. Verify a sandbox mailbox receives the scheduled attachment and typed code, that the attachment scans, and that rejects and bounces are visible to operations. Physical assistive technology, transport delivery and managed staging are separate acceptance gates.

## Migration reconciliation

The operator reported 68 hosted versions, 23 in Git, and two matching versions at the original comparison. This branch now has 36 migration files. The owner also reported PostgreSQL 15.8 UTC, 42 public tables with RLS, 92 public policies, 34 user triggers across public and auth, and only appointments in the public Realtime publication. These counts cannot establish object definitions or grants. The hosted inventory is owner-supplied and needs a fresh, sanitized manifest for reconciliation. Matching version IDs alone cannot establish schema or statement equivalence.

1. Have the staging owner supply a sanitized hosted version manifest (one 14-digit version per line) and a schema-only dump from an approved snapshot. Keep dumps outside Git. Record the project, timestamp, PostgreSQL version, CLI version, and timezone. Retain grants, policy predicates, trigger bindings, publications, function owners, search paths and extension versions. Remove any embedded secrets before sharing.
2. Establish an isolated baseline from that reviewed schema, using synthetic identities and rows. Produce the baseline and candidate dumps with the same pg_dump binary, schema selection and flags. Compare the supplied baseline with the candidate before and after applying each reviewed forward change in isolation.
3. Run `python3 scripts/reconcile-migrations.py hosted-versions.txt baseline.sql candidate.sql` offline. It reports version sets and schema digests. Exit code 1 means the inputs differ or could not be validated. Inspect the local schema diff and map each unmatched version to specific objects and the migration statements that produced them.
4. Review the actual type and uniqueness of `user_roles`, every RLS policy and definer RPC, signup and capacity triggers, queue windows and UTC boundaries, exposed schemas, and the Realtime publication. Test grants with distinct anonymous, customer, staff, manager, Power User, combined-role and admin sessions. Preserve existing assignment and location boundaries. Treat unmatched objects as unresolved until their owning migration or baseline can be identified.
5. Apply the resulting reviewed forward migration to isolated staging. Verify a clean restore there, repeat the full browser journey and capture connected/fallback timings before authorizing a release. The offline comparison emits no repair or replay commands.

### Read-only staging catalog comparison

Use an approved staging project and a catalog reader with independently issued credentials. Supply the non-production project reference independently in `QUEUEFLOW_STAGING_PROJECT_REF` and the command argument. Set `QUEUEFLOW_TARGET=staging` and provide `QUEUEFLOW_STAGING_DB_USER` and `QUEUEFLOW_STAGING_DB_PASSWORD` through the operator’s secret environment. The collector constructs the direct database hostname from the reference and verifies TLS. Supply the staging CA through Node’s trusted CA configuration if needed. The same production identifier guards the browser target and this CLI. Custom hosts, poolers and connection strings are outside this command’s interface.

```sh
node scripts/staging-catalog.mjs capture "$EXPECTED_STAGING_REF" > candidate.json
node scripts/staging-catalog.mjs compare "$EXPECTED_STAGING_REF" reviewed.json candidate.json
```

Keep the snapshots outside Git. Capture reads only PostgreSQL catalogs in one repeatable-read, read-only transaction and rolls back. Its output includes object names and definition fingerprints. The comparison runs entirely offline. Use a separately reviewed reference for the same staging project. Exit 0 means the captured catalog matched and the queue boundary checks passed. Exit 1 reports drift or a failed boundary check. Exit 2 means the inputs, target or capture could not be verified.

The inventory covers public, queue-private and calendar-private relations, columns, constraints, indexes, policies, routines and enums, schema and default grants, selected API role flags, user triggers including Auth, extension versions and the Realtime publication. Independent checks require the two revision columns, read-only API access, RLS, publication membership, the invoker token function and the staff action’s execute boundary. Keep reviewing the full schema dump, role memberships, provider settings and migration provenance. A matching catalog covers only the tracked metadata. Local tests exercise the actual collector on PostgreSQL 15.8 and 17.12, the CLI against synthetic files, and refusal of the production reference before any network call.

## Office hours and booking

Admin → Settings → Office hours lets an enrolled company administrator select an office, enter its IANA time zone, set weekly hours and replace individual dates for holidays or special hours. A day has one local opening interval. Midnight as a closing time means the end of that day. The administrator chooses whether a scheduled service may start before closing or must finish by closing. A separate exclusive cutoff controls immediate walk-ins. A blank cutoff closes walk-ins for that day. The customer and staff forms label the device time zone and submit an instant. They reject a local time skipped by daylight saving. When the device repeats a local hour, the form uses the earlier occurrence.

Preview lists the ticket suffix and time of each future scheduled reservation outside the proposed rules. Saving preserves those reservations and their check-in path. The database checks the actor, company, office, calendar revision and affected bookings again before committing. A changed preview requires a new review. Each accepted revision records the actor, office, company, old and new rules, timestamp and affected count in `calendar_private.changes`. Existing service capacity and queue controls apply alongside the calendar.

### Calendar release order

For existing installations, first run the [service release preservation check](service-release-preflight.md). A database with release `20261202222910` already contains the private office mappings and service translation objects. Reconcile a forward delta before continuing.

1. Reconcile the reviewed staging snapshot and this migration. Check the appointment status and time columns, service durations, seat triggers, function ownership and exposed schemas. Inventory any consumers of legacy `locations.operating_hours` and reconcile their schedules with the company owner. The new calendar has a separate representation. An office acquires rules only when its first calendar is confirmed.
2. Before enrollment, obtain approved company IDs and names, office IDs, and calendar administrator user IDs. An operator records those exact relationships in the private `companies`, `offices` and `administrators` tables. Every office belongs to one company and each enrolled administrator also needs a current Admin role. The migration starts with empty mappings. Keep enrollment outside the browser. Stop if mappings conflict or legacy hours have an unresolved source.
3. In staging, apply the reviewed database change before releasing its UI. Account for PostgreSQL time zone data and verify the actual Admin roles against two synthetic companies. Preview a closure with an existing reservation, simulate a failed save, reload, then verify the rejection of a new booking and successful check-in of the existing one. Check the staff and kiosk paths, walk-in cutoff, midnight and local daylight-saving transitions. Compare the audit record with the preview. The read-only staging catalog includes the private calendar schema.
4. Calendar authorization covers this feature. Other historical Admin capabilities operate at project scope. Use company-isolated projects or complete and verify company isolation for those other capabilities before offering a shared database to mutually untrusted companies. Manager reporting, Power User actions and supervisor exceptions need their own approved scope.
5. For a UI rollback, retain the calendar tables and revisions. Saved rules continue to apply at the database. Where an operational correction is necessary, preview and confirm a corrected calendar through the verified editor. Retain the audit trail.

## Office service translations

A company administrator opens **Locations & Services → Services**, edits an existing office service and selects a visitor language. The translated service name and description (including visitor instructions) save independently of the base service. An empty field uses the saved service field. Clearing both removes that language entry. Shared services and offices without an approved company mapping continue to use their saved content.

Before rollout, compare the managed staging catalog with the reviewed migration `20261202203259_office_service_translations.sql`. Check the existing service SELECT and UPDATE grants and row policies, the company–office and administrator mappings, and the owner, grants and current projection of `public_signage_board(uuid)`. Stop on differences that affect visibility or edit rights. The translation editor requires a current Admin, enrollment for that office’s company and permission to update the underlying service. Each organization reviews its own public wording. Enter only visitor-facing content.

Apply only the reviewed forward change in approved staging before its UI. Never replay the calendar or translation migration over an [existing service release](service-release-preflight.md). Run `npm --prefix tests/integration run test:browser -- --service-translations` on a **disposable** PostgreSQL 15 fixture with the browser-suite prerequisites. Append `--firefox` for the second engine. The fixture seeds an office service and the administrator supplies English, Spanish and Haitian Creole text through the service editor. The journey covers booking, confirmation lookup, virtual queue selection, kiosk, remote and mobile status, and lobby signage. It checks the saved Portuguese fallback, a missing individual field, stale edits and denied writes. The public board displays only the translated service label. Visitor instructions belong on personal screens.

Repeat the two-ticket journey with the actual staging roles and customer-reviewed copy. Confirm ticket numbers, office names, rank and service duration in each language. A UI rollback can retain the additive translation rows and board field. Customer wording review, hosted schema compatibility and hosted behavior require separate sign-off.

## Remaining release gates

- Measure the two-second target with real Supabase Realtime and independent browser sessions at two locations. Verify recovery after socket loss, WAL publication membership and revision RLS. Public events should carry exactly `location_id` and `revision`.
- Verify Auth sign-in, recovery email callbacks, OAuth allowlists and sign-out with staging identities. Verify the profile/role trigger and any separate signup webhook configuration. Audit historical staff assignments with the owner before changing existing users.
- Verify manager reports and overrides against approved location scopes and real RLS. The repository contains a historical single-role constraint and singular role functions. The UI and protected Edge handlers read only the signed-in account’s assignments through current_account_roles(). The directory still reads through its existing RLS. Verify schema and account provisioning before enabling role edits, and record which Power User actions require a separate staff assignment.
- Repeat local GoTrue account creation and activation with staging callbacks and a capture-only mail sink. Verify the hosted service/location write policies, attachment policies, mobile notification preferences, physical ticket print/scan and assistive technology. The mobile browser test verifies the configured wait, persisted device-alert setting and live change. Virtual check-in and cancellation run through the real form. Repeat the known-total report fixture with staging policies and approved manager locations. The local service editor test checks an admin update and a denied Power User update against the historical RLS policies. That denial is a product gap for location-scoped Power User management. Override controls are unavailable pending an authorized workflow.
- Direct email/SMS uses caller-scoped reads and an explicit server delivery switch. Leave providers disabled in staging. The SMS preview uses an in-browser sample. Inbound SMS also requires the server-side inbound switch and validates the published URL and all form fields using the Twilio SDK. The signed handler returns TwiML and records each provider message ID in the same transaction as the appointment update. Test with synthetic signed forms and disposable PostgreSQL. Automatic reminders and voice are unavailable. Capture test-provider receipts and delivery-failure behavior separately before live messaging.
- Exercise hosted backup recovery to a separate approved target, including point-in-time recovery, Auth and storage. Record recovery time and data loss against the owner’s objectives. Record realtime lag, oldest pending work, transition failures, sending errors and rollback ownership in the staging release record. Roll back the frontend and preserve booking receipts during rollback. Do not drop the receipt table or rewrite migration history to clear drift.

## Current scope of evidence

Local results apply to the tested commit. Record a separate CI result for its published SHA and a separate hosted staging result.

| Surface | Local verification | Open release check |
| --- | --- | --- |
| Customer, remote, virtual and mobile | Booking receipt after response loss, check-in, rank and wait, mobile preferences, cancellation | Hosted auth callbacks and WAN freshness |
| Kiosk, signage and staff | Two distinct tickets, 37- and 8-minute services, staff call and serve, revision and polling modes, ordinary staff break and return across reload, PDF receipt and retry | Physical print/scan, hosted availability schema, multi-location reconnect |
| Manager, Power User and admin | Report UI and JSON export with known totals, manager visibility under historical RLS, combined-role portal, account directory, profile edit through existing RLS, service edit success and denial, admin account creation, duplicate and customer activation through real local Auth, admin health and SMS preview | Manager overrides, staging Auth configuration and callbacks, Power User service writes under historical RLS, approved cross-location scopes |
| Accessibility and translation | Booking and kiosk keyboard errors, focus and confirmation, remote live announcements, axe scans, browser accessibility snapshots, four language cases, ticket timeout and extension | Full WCAG 2.1 AA evaluation across routes, locales, assistive technology and devices |
| Delivery and operations | Fail-closed project selection, offline provider contracts, signed inbound callbacks, duplicate delivery, built PWA offline lookup and static cache, build, migration drift checks, cold restore and named-point WAL recovery | Provider sandbox receipts, automatic reminders and voice, production-shaped restore and incident recovery |

Hosted acceptance is pending. The branch uses a disposable PostgreSQL schema reconstructed from the checked-in contracts and the repository's policies. Reconcile the hosted schema before applying forward changes.
