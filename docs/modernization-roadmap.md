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
