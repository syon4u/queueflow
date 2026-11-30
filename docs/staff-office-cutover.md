# Staff office migration release gate

Hold the release until the owner has accounted for every clerk and appointment writer. Migration `20261130032918_explicit_staff_offices_and_handoff.sql` creates an empty private grant ledger and activates the office policies in the same migration. An existing clerk can lose access as soon as the migration commits, even with the previous frontend still serving traffic.

## Appointment creators in the branch

| Entry point | Write path | Cutover check |
| --- | --- | --- |
| `/customer` booking | `CustomerPage` → `useCustomerAppointmentFlow` → `useBookingRequest('booking')` → `public_create_appointment_once` | Repeat a scheduled booking with its original request ID and recover the same receipt. |
| `/virtual-queue` remote join | `VirtualQueueJoin` → `useBookingRequest('virtual')` → the same RPC | Creates a scheduled visit. Subsequent check-in updates that visit. |
| `/kiosk` walk-in | `KioskPage` → `useBookingRequest('kiosk')` → the same RPC with `p_check_in=true` | Creates a checked-in visit. The kiosk scheduled-arrival scan and typed code use `kiosk_check_in` on an existing visit. |
| `/staff` Appointments → New Appointment | `StaffMainContent` → `EnhancedAppointmentTable` → `CreateAppointmentDialog` → `staff_book_existing_customer`. The older `StaffAppointmentTable` also uses this dialog. | The invoker RPC uses the caller's visible customer, service, selected office and request UUID. Rehearse both offices and denial outside a grant. |
| Compatibility API | `src/lib/publicQueue.ts` selects `public_create_appointment` if the caller supplies no request ID. The three routed customer flows above supply one. | Existing no-ID callers can book. Retries require the same request ID on the `_once` contract to deduplicate. |

The public SQL writer originated in `20260906190000_public_queue_rpcs.sql`. Its current insert and the retry wrapper are in `20261129143558_atomic_queue_operations.sql`. The staff insert is in `20261129192207_staff_appointment_commands.sql`. The staff-office migration restricts anonymous table inserts and applies office and customer-visibility checks to authenticated clerk inserts. Keep the permission model intact when converting a caller. A service-role importer can bypass ordinary RLS and still requires review.

**Five direct appointment inserts remain in four first-party files.** No mounted booking route in this branch reaches them. Check deployed and cached versions separately.

| Source | Caller found in source |
| --- | --- |
| `src/hooks/appointment-form/useAppointmentCreation.ts` | `useAppointmentForm` calls its creation mutation. The remaining consumer imports form types for `ConfirmationStep`. |
| `src/hooks/appointment-scheduling/useAppointmentSubmission.ts` | Both new-customer and existing-customer submissions insert directly. `useAppointmentScheduling` exposes them to `ScheduleAppointmentCard`; no mounted consumer found. |
| `src/hooks/customer/useEnhancedAppointmentForm.ts` | `createAppointmentWithValidation` inserts directly. No caller found. |
| `src/utils/demo-data.ts` | `populateDemoData` inserts via `DemoDataControls`. No mounted consumer found. Keep demo population out of release rehearsals. |

The repository Edge `appointments` check-in and `queue-actions` handlers act on existing visits. The queue-scheduling dialog inserts a `queue_schedule` event. The historical demo seed file `20260906154500_seed_demo_appointment_history.sql` contains only comments and `SELECT 1`; its recorded hosted body needs reconciliation. Under `tests/integration`, setup SQL and API/browser journeys create disposable appointments for queue, staff, report, load, arrival, recovery and native delivery tests.

## Office assignment writers

The migration defines `queue_private.staff_offices(staff_id, location_id)`, revokes API table privileges, and creates its revision trigger. `my_staff_office_ids` reads scope for the caller. The selector in `useStaffOffices` chooses among returned offices. Taking over a visit changes `appointments.assigned_staff_id`. Neither action inserts a new office grant.

No application page, Edge handler, migration seed or release script in this branch populates the ledger. The integration-only writers are in `tests/integration/{cluster,database,handoff-db,load,native-journey,personal-ticket,staff-commands,staff-offices,staff-roster-preflight}.mjs`. Each runs against the disposable fixture. The signup trigger, `assign-default-role` and `admin-provision-account` deal with identity and membership. Provisioning a Staff account alone supplies zero ledger rows. The legacy employee form includes a location field, but `useEmployeeMutations` saves profile details and roles, and `useEmployeeQueries` returns a null location. The profile-management mutations also omit office grants.

A profile's current office, a system default, a prior visit, a recent shift or an office shown in an older UI can prompt a question for the roster owner. Only the owner's explicit mapping authorizes each pair, including a clerk's second office. The validator never selects the profile location or derives grants from visit history.

## Coordinator dry run on approved staging

1. Obtain the staging project reference from the approved target record and independently confirm it with the staging owner. Obtain an owner-approved, versioned roster covering every `user_roles` Staff member, including multi-role, inactive and dual-office records. Resolve any stale identity or disputed office with the owner. Obtain equivalent staging Auth, profile and location UUIDs through the approved staging process. Keep the roster, its approval record and the report private.
2. Use the JSON shape in `tests/integration/fixtures/approved-staff-offices.synthetic.json`. It contains two fictional clerks and three approved pairs. Supply an approval record ID, the exact target project reference and one UUID pair per authorized assignment. The coordinator verifies the approval independently. A string in a JSON file cannot establish its provenance.
3. Install the locked reader dependency with `npm ci --prefix tests/integration`. Supply `QUEUEFLOW_TARGET=staging`, `QUEUEFLOW_STAGING_PROJECT_REF`, `QUEUEFLOW_STAGING_DB_USER` and `QUEUEFLOW_STAGING_DB_PASSWORD` through the approved execution environment. The two invocations below use the independently confirmed reference and the same private file. Run the second after the authorized staging load.

```sh
node scripts/staging-staff-roster.mjs plan "$EXPECTED_STAGING_REF" "$APPROVED_ROSTER"
node scripts/staging-staff-roster.mjs verify "$EXPECTED_STAGING_REF" "$APPROVED_ROSTER"
```

Use an existing read-only staging database identity with complete visibility of the required columns. These are `auth.users.id`, `profiles.id`, `user_roles.(user_id,role)`, `locations.id`, `appointments.(assigned_staff_id,location_id,status)` and both ledger columns after migration. The CLI shares the catalog preflight's canonical direct TLS host and production-reference refusal. It accepts no URL, pooler, custom host, write flag or loader. Each read uses one repeatable-read, read-only transaction with a statement timeout and always rolls back. Setting `row_security=off` makes PostgreSQL error if the reader would see a policy-filtered inventory. Stop if the approved reader cannot see the data.

**Plan** accepts an absent ledger. It rejects unknown Auth users, missing profiles, role mismatches, unknown offices, duplicate input pairs, omitted Staff, previously loaded pairs missing from the approval and in-progress visits without an approved clerk/office pair. **Verify** additionally requires a real ledger with the exact approved set. Exit 0 passes the requested phase, 1 reports data discrepancies, and 2 means invalid input, unsafe target or incomplete inspection. Treat every nonzero exit as a hold. Record the roster SHA-256, phase, candidate commit and timestamp privately. Both phases must use the same approved bytes. Neither phase writes grants.

## Rehearsal order and stop conditions

1. Reconcile staging migration history and schema to the reviewed candidate. Inspect relevant views, definer routines, RLS, triggers, Auth and the queue publication. Establish an approved recovery point and test restoration. Use the release verification guide for the catalog and restore checks. [Release verification](release-verification.md)
2. Account for every writer. Compare the deployed frontend and service-worker assets and hosted function versions with their source. Ask integration owners for the booking endpoint, identity/role, office scope, retry behavior and staging smoke evidence. Include mobile clients, external booking systems, API consumers, scheduled jobs, webhooks, importers, database functions, direct SQL and service-role scripts. Inspect authorized staging request/query evidence covering scheduled jobs and offline client refresh. The repository cannot enumerate deployed versions, cached bundles, third-party code, real usage or database-only jobs. **Hold** if any integration is unaccounted for or still inserts into the table directly. Move it to the appropriate customer or scoped staff command and repeat its staging smoke test.
3. Run **plan** and compare the approved file with the complete operational roster office by office. A pre-migration database cannot identify all offices a clerk should retain. Resolve every potential loss of access, including secondary offices and in-progress visits, before cutover. Hold on any difference until the owner corrects the mapping or explicitly resolves the operational discrepancy. Never fill gaps from the profile/default office.
4. Drain or pause staging traffic and freeze roster/role changes for the rehearsal. Re-run **plan**. The authorized migration operator applies the reconciled migration and loads only the reviewed pairs in the protected window. Prefer one reviewed transaction when supported by the migration runner. Keep traffic paused across commits otherwise. A new clerk created after the inventory also needs explicit approval and assignment.
5. Run **verify** with the same digest. Recheck catalog differences and exercise the coordinated staging build through single-office denial, dual-office booking/call/serve, same-office break handoff, customer/virtual booking, a kiosk walk-in and wrong-office arrival rejection. Rehearse known integrations, reconnect and recovery. Keep connected freshness and silent-socket recovery timings separate. Resume staging traffic only after the ledger, journeys and caller checks pass.
6. If the ledger is empty, a clerk loses access, a writer fails or evidence is incomplete, keep traffic paused. Before commit, the operator can roll back the coordinated transaction. After commit, use the rehearsed, owner-approved recovery procedure and verify the database and client together before reopening. A frontend rollback alone leaves the new database policies active.

Managed staging still needs the independently confirmed target and reader, reconciled schema and restore evidence, explicit full roster and approval, deployed caller inventory with owner sign-off, and an authorized staging load and journey rehearsal. Disposable PostgreSQL tests cover validation logic only.
