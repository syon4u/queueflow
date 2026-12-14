# QueueFlow

QueueFlow helps service offices manage appointments and walk-ins. Visitors can
book, check in and follow their ticket. Staff can call the next visitor,
take a break, hand a visit to an authorized colleague and finish service.

## Explore a sample queue

Use **Try the interactive demo** on the landing or pricing page, or open
`/demo` on this build. Choose a service and join behind A-104. Call and
complete that 37-minute visit. A-105 advances from position 2 to position 1,
and its wait drops to zero. Call A-105 to see the desk number on the
visitor ticket and lobby display. Reset or reload to start over.

The sample runs entirely in memory. The demo link starts a separate document
so session recovery does not run on that page. Switching interface languages
preserves the current step. Once the app has cached its assets, the sample
also works offline. The separate visitor links for booking, check-in, status
and appointment lookup use the configured backend. Use disposable fixtures
for those workflows.

## Branch status

The overhaul branch and the deployed Pages build have different database
requirements. Check [release verification](docs/release-verification.md) and
[service release compatibility](docs/service-release-preflight.md) before
planning a deployment. The calendar and translation migrations overlap with
already shipped objects. Existing rate limits, labels, role boundaries and
office assignments must survive a reviewed upgrade.

## Key Features

- **Virtual queue & remote booking** — customers join a queue or book a time
  slot from the web, with live position and wait-time updates
  (`src/components/queue/VirtualQueueJoin.tsx`)
- **QR check-in** — scan-to-check-in and ticket lookup at the door
  (`src/components/queue/QRCodeScanner.tsx`)
- **Role-based access control** — distinct Customer, Clerk/Staff, Manager,
  Power User, and Admin experiences enforced end-to-end
  (`src/context/AuthContext.tsx`, route guards in `src/components/ProtectedRoute.tsx`)
- **Staff dashboard** — live queue list, call/complete/no-show actions,
  appointment table, notifications, and keyboard shortcuts
  (`src/pages/StaffPage.tsx`)
- **Analytics & AI-assisted scheduling** — predictive demand/staffing
  dashboards plus a lightweight wait-time estimator and business-insights
  charts built on real appointment data
  (`src/components/admin/AdvancedAnalyticsTab.tsx`, `src/hooks/use-business-insights.ts`)
- **Post-visit CSAT surveys** — in-app customer satisfaction capture after
  each visit (`src/components/customer/CustomerSurveyModal.tsx`)
- **Document attachments** — staff can attach ID scans, forms, and other
  paperwork to an appointment via private, signed-URL storage
  (`src/components/documents/`)
- **Digital signage & kiosk modes** — lobby "Now Serving" display and a
  walk-in kiosk interface (`src/pages/DigitalSignagePage.tsx`, `src/pages/KioskPage.tsx`)
- **Internationalization** — English, Spanish, Haitian Creole and Portuguese
  visitor journeys, with fallback to the original service labels
- **Progressive Web App** — installable app shell and same-origin fonts.
  Appointment mutations require connectivity.

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix primitives)
- **State & data**: React Context, TanStack Query, SWR
- **Backend**: Supabase (Postgres, Auth, Row-Level Security, Storage, Edge Functions)
- **Charts**: Recharts
- **i18n**: i18next / react-i18next
- **Testing**: Vitest, React Testing Library
- **PWA**: vite-plugin-pwa

## Getting Started

### Prerequisites

- Node.js 20 or higher
- npm 9 or higher
- A Supabase project (for auth, database, and storage — see `supabase/` for
  schema migrations and edge functions)

### Installation

```sh
# Clone the repository
git clone --branch codex/queueflow-overhaul https://github.com/syon4u/queueflow.git
cd queueflow

# Install dependencies
npm ci

# Use .env.example to configure an isolated loopback Supabase target.
# The standalone /demo route also works without a running backend.

# Start the development server
npm run dev
```

### Building & Linting

```sh
npm run build   # production build (dist/)
npm run lint     # ESLint
npm run preview  # preview the production build locally
```

### Testing

```sh
npm test              # run all tests
npm run test:watch    # watch mode
npm run test:ui       # Vitest UI
npm run test:coverage # coverage report
```

## Project Structure

```
src/
  components/   UI building blocks (landing, staff, admin, customer, documents, ui/*)
  context/      Auth and Queue React contexts
  hooks/        Data-fetching and business-logic hooks
  i18n/         Localization resources
  pages/        Route-level page components
  services/     API/service-layer helpers
supabase/
  migrations/   Database schema & RLS policy history
  functions/    Edge functions (metrics, reminders, SMS webhook, etc.)
docs/
  PRD-QueueFlow-2.0.md   Full product requirements document
  gap-analysis.md        Detailed status vs. the PRD, by feature
```

## Deployment

The separate `queueflow-demo` repository serves compiled GitHub Pages assets.
Pushing source to the overhaul branch runs CI. Publishing the website requires
a separate coordinated release. Vite builds `404.html` and `demo/index.html`
for direct visits. For a subpath, `vite build --base=/<path>/` sets the
router basename and asset paths together.

Run `npx vitest run` for the component tests. The disposable browser harness
in [release verification](docs/release-verification.md) also accepts
`--demo`, `--booking-review` and `--staff-filters`. Use each with and without
`--firefox`. The tests use synthetic records and block outbound delivery.

## License

Proprietary. All rights reserved. This codebase and associated documentation
are prepared for sale/transfer; no license is granted for use, copying, or
distribution except as agreed in writing with the owner.


### Environment and release checks

Copy the loopback settings from `.env.example` and supply a local public key for development. A hosted build requires an explicit `VITE_QUEUEFLOW_TARGET` of `staging` or `production`, a matching `VITE_SUPABASE_PROJECT_ID`, the project HTTPS URL and its publishable or legacy anon key. Use `vite build --mode staging` for staging. A missing target or a mismatch fails the build. Use the admin SMS command preview for offline checks.

See [release verification](docs/release-verification.md) for the local browser journey and the hosted acceptance gates.
