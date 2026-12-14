# Preserve the existing service release

Use this check **before considering a calendar or queue upgrade** on a database that already has the empty-enrollment release `20261202222910`. The command compares two local catalog snapshots. It cannot modify a database, assign an office, enroll an administrator or approve a deployment.

## Why direct replay must stop

The released schema already contains `calendar_private.companies`, `administrators`, `offices` and `public.service_translations`, including the office checks and revision trigger. The earlier branch migrations `20261130173202` and `20261202203259` attempt to create these objects. A local rehearsal on PostgreSQL 15.8 reproduced duplicate schema and duplicate relation errors. Even if enrollment was initially empty, assume there may now be saved grants, calendars and visitor text. Never drop, re-create or populate these objects based on this comparison.

The released editor uses `service_text_editable_offices()`. The branch editor requires `admin_calendar_offices()` plus calendar dependencies. Preserve the old entry point for existing clients. An administrator still needs the explicit company and office relationship and permission to edit that service. Shared services use their existing labels.

The released board abbreviates customer names, exposes the ticket suffix and includes the service ID. Its poll limit shares a 240-request, five-minute IP bucket with the queue snapshot. The branch's duration-aware replacement omits that check. The released creation, lookup, check-in and cancellation routines also contain throttles. A new overload or retry-safe RPC can bypass protections even if the old routine remains. These differences block an unreviewed upgrade.

## Run in approved staging

1. Use the [catalog reader setup](release-verification.md#read-only-staging-catalog-comparison) for an independently approved staging database with the reviewed, already-released schema and synthetic records. Keep both files outside Git. Use the current collector for both files. An old snapshot without routine definition hashes cannot pass.
2. Capture the baseline, then have its owners independently review role grants, policies, dependencies, limits, and migration history. Only after a reviewed forward change has been rehearsed on that same staging target, capture its result. The commands below contain no migration step.

```sh
node scripts/staging-catalog.mjs capture "$EXPECTED_STAGING_REF" > released.json
# Capture again after the separately approved rehearsal.
node scripts/staging-catalog.mjs capture "$EXPECTED_STAGING_REF" > candidate.json
node scripts/staging-catalog.mjs preserve-services "$EXPECTED_STAGING_REF" released.json candidate.json
```

3. Exit 0 means the tracked service contracts are preserved. It also means the overlapping objects exist, so **do not replay their CREATE statements**. Exit 1 means missing or changed contracts. Exit 2 means an invalid target or input. Stop on either error. The CLI refuses the production reference before any connection. Only the capture step connects to staging. It uses a read-only catalog transaction and never inspects application rows.
4. Run the separate full `compare` gate against an independently reviewed target catalog. Verify authorization and privacy through actual clients, including denied edits, stale changes, the original board projection, throttling, scheduled arrivals, authenticated and anonymous retry paths. Verify rollback with existing clients before releasing any UI. If a gate fails, retain the existing release and reconcile the forward delta in isolation.

## Evidence and limits

The check pins the SHA-256 of the reviewed PostgreSQL function definitions and of the 34 common column, constraint, policy and trigger entries. It checks protected relation and routine fingerprints, including grants and ownership, for drift between snapshots. It flags additional `public_*` RPCs, kiosk check-in and protected overloads for review. A changed hash can mean an intentional improvement or formatting change. Review the SQL and exercise its behavior before accepting a new fingerprint.

The local rehearsal of the reviewed release accepted 240 board requests in one window, rejected request 241, and returned a synthetic visitor's abbreviated name and ticket suffix. The repeatable test below runs the actual catalog reader on the branch fixture and models the old RPCs with fingerprints. It does not recreate the hosted environment or run the deployed functions.

```sh
QUEUEFLOW_TEST_PG_MAJOR=15 node tests/integration/service-release.mjs
QUEUEFLOW_TEST_PG_MAJOR=17 node tests/integration/service-release.mjs
```

A match cannot establish the correctness of the supplied baseline, proxy IP handling, membership data, provider settings, arbitrary new routes or all effective privileges. It does not certify the overhaul for deployment. A forward migration still needs to retain existing mappings, add only missing calendar objects, reconcile the rate-limited public API with the new queue behavior, and pass staging review.
