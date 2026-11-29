# QueueFlow modernization roadmap

Baseline: consolidated repository, main at `7944684`. Preserve the working customer,
kiosk, staff, manager and signage flows; modernize in reviewable slices rather than
replacing the app wholesale. Use an isolated database with synthetic data for integration
tests. No live migration or deployment is part of this initial slice.

| Sequence | Workstream and current evidence | Release gate |
| --- | --- | --- |
| 1 | **Queue integrity.** Kiosk, public booking and virtual queue share `src/lib/publicQueue.ts` and the public queue RPCs in `supabase/migrations`. The kiosk now prevents duplicate in-flight submits in one browser view. That does not guarantee exactly-once creation after timeouts, retries or across devices. | Database-enforced request idempotency and atomic capacity/check-in transitions; staging tests for concurrent submissions, retries, time zones and transitions through staff completion. Verify ETA counts only checked-in, unprocessed tickets and uses service durations. |
| 2 | **Access boundaries and release isolation.** Existing frontend route guards and Supabase policies are distinct layers. The historical live walkthrough was not a full permission matrix; the document-storage and signage migrations also need regression coverage. | Fresh replay on an isolated project; prove server-side role/location/tenant boundaries with synthetic accounts; public signage exposes only approved fields; verify backup and rollback before any live change. |
| 3 | **Customer, kiosk and staff usability.** Existing screens and signage are present, contrary to some older gap-analysis rows. The production build reports a large initial chunk. | Complete browser journeys from booking or walk-in through check-in, call and completion; multilingual, keyboard and touch testing; test printer and scanner hardware; measure the initial bundle and front-desk performance on representative hardware. |
| 4 | **Operations and enterprise integration.** The product PRD calls for messaging commands, a versioned API/webhooks and SSO. Treat these as separate deliverables, after the core queue and permission gates. | Retry-safe messaging and integration contracts, monitored service-level targets, per-site rollout and rollback runbooks. Do not claim procurement readiness without references, hardware delivery and support coverage. |

## Local baseline and checks

The GitHub CI already runs typecheck, lint, Vitest and build. Local checks can run
without connecting to a production database:

```sh
npm ci
npx tsc -p tsconfig.app.json --noEmit
npm run lint
npx vitest run
npm run build
```

The new kiosk suite exercises location, service and customer entry through the actual
page with a mocked appointment call and ticket rendering. It covers duplicate submit,
busy-state navigation, successful reset, and retry after a reported failure. Real
Supabase behavior, printing, multi-device concurrency and ambiguous network failures
are not verified by these component tests.

## Queue integrity on the overhaul branch

Public booking, virtual join and kiosk send a UUID per submission. The database
stores the request digest and appointment reference in a private receipt table.
A retry returns the current ticket for the original inputs. Reusing the key
with changed inputs fails. When browser session storage and Web Crypto are
available, re-entering the same form in the same tab after a reload recovers
the pending key. Independent submissions with different keys can book the
same service up to its configured limit. The original unkeyed RPC and return
shape remain available to older clients.

The appointment trigger serializes admissions per location, including direct
writes. Scheduled bookings use the service's configured capacity at the exact
scheduled instant. Walk-ins and arrivals use the active 24-hour queue, the
location maximum less its buffer, and applicable active hourly capacity limits.
An hourly service rule limits admission to that service based on the location's
current load, as in the existing throttling screen. Rules use the database
time zone captured when the migration runs. Confirm the intended site time
zone against administrator-entered hours before rollout, especially for a
multi-zone installation. The staff dashboard uses the caller's existing RLS
permissions for call, serve, no-show, and undo. Each transition commits its
audit entry with the appointment update.

### Isolated verification

From the repository root with Node 20 or later, run the following commands.

```sh
npm ci
npm ci --prefix tests/integration
npm --prefix tests/integration test
npm --prefix tests/integration run test:browser
```

The database suite starts a new PostgreSQL 17 cluster on loopback. It checks
concurrent create, last-seat and check-in attempts, mismatched replay input,
two-seat bookings, staff ownership, atomic audit rollback, undo, direct
inserts and anonymous permissions. The browser suite also needs a PostgREST
executable on PATH (or `POSTGREST_BIN`) and a Playwright-compatible Chromium
installation (or `CHROMIUM_BIN`). It opens independent customer, kiosk, staff
and signage contexts against local PostgREST. It drops a committed booking
response, re-enters the booking, checks in remotely, and verifies both tickets,
their ranks and the 37- and 8-minute service workload through staff completion.
The runner prints the observed refresh delays. Staff refreshes on its 30-second
poll and after its own mutations. Customer status and signage poll at 10 seconds.

On the 2026-11-29 local run, the kiosk walk-in appeared on open signage in
4.8 seconds and on the staff dashboard in 25.1 seconds. After Mark Served,
the staff row cleared in 0.3 seconds, the booked customer's status changed to
completed in 4.5 seconds, the walk-in moved to #1 in 6.1 seconds, and signage
removed the served ticket in 9.6 seconds. All three portals displayed the
walk-in's estimated wait falling from 37 minutes to zero. These timings
measure one Chromium run with polling and local PostgREST. The browser
reloaded only the booking form to test recovery of the lost response.

The historical migrations start after creation of the core tables. The fixture
supplies that base schema, binds the historical capacity trigger, and applies
the queue migrations and the relevant checked-in RLS policy definitions. Auth
is represented by a locally signed staff session. Hosted sign-in, Realtime
push and a full Supabase migration replay still need an isolated staging run.
Inventory the installed triggers and indexes there, confirm per-site limits and
time zones, and validate the approved role/location matrix before release.
