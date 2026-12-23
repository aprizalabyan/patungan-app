# Architecture

## Stack

| Concern | Choice | Version range (package.json) |
|---|---|---|
| UI | React | ^19.3.1 |
| Build / dev server | Vite (+ `@vitejs/plugin-react`) | ^8.3.5 |
| Language | TypeScript, `strict` | ^7.0.2 |
| Routing | React Router (`react-router`) | ^8.5.1 |
| Server state | TanStack Query | ^5.105.0 |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite` | ^4.3.3 |
| HTTP | Browser Fetch API behind `apiClient` | n/a |
| Tests | Vitest + Testing Library (jsdom) | vitest ^5.0.5 |

Node.js >= 22.22. No global state library: server data lives in TanStack Query, auth in a React context, ephemeral UI
state in component state, shareable list state in the URL.

## Progressive web app

`vite-plugin-pwa` generates the web manifest and service worker during production builds. The worker precaches the
static app shell and uses the built `index.html` as the navigation fallback, including for client-side routes. It has
no runtime API caching: `/api/v1` responses can contain private financial data, and authentication uses a memory-only
access token plus a backend-managed HttpOnly cookie. Offline mode therefore loads the app shell only; authenticated
and public data views still need a network connection. The service worker uses automatic updates and is not
registered by the Vite development server.

TypeScript flags worth knowing (`tsconfig.json`): `strict`, `noUnusedLocals`, `noUnusedParameters`,
`verbatimModuleSyntax` (use `import type` for type-only imports), `isolatedModules`. Path alias `@/*` → `src/*`
(also configured in `vite.config.ts`).

## Folder structure

```
src/
  main.tsx               Entry: BrowserRouter > AppProviders > AppRoutes
  AppProviders.tsx       QueryClientProvider > ToastProvider > AuthProvider; createQueryClient defaults
  AppRoutes.tsx          Route table
  index.css              Tailwind import + base styles
  pages/                 One component per route (compose features + ui; little logic)
  components/
    ui/                  Reusable, domain-agnostic building blocks
    layout/              AppLayout (treasurer), PublicLayout, Logo
  features/
    auth/                AuthProvider, authContext/useAuth, ProtectedRoute
    events/              useEvents.ts (queries/mutations), mode-aware event/contribution dialogs, summary panel, contributions table
    friends/             useFriends.ts, FriendFormDialog
    payments/            usePayments.ts, account form, event account picker, contribution payment dialog (record / show / cancel)
    public/              usePublicEvents.ts
  services/              apiClient, config, session, errors, constants, queryKeys, *Service.ts
  hooks/                 useDebouncedValue, useCopyToClipboard, usePageParam/useSearchParamState
  types/api.ts           API request/response types (single file)
  utils/                 format, labels, validation, whatsapp, publicUrl, clipboard, cn
  test/                  setup.ts, utils.tsx (mockApi, renderApp, fixtures)
```

Layering (dependencies point downward only):

```
pages  →  features (hooks + feature components)  →  services  →  apiClient  →  fetch
            ↘ components/ui, hooks, utils, types (leaf-level helpers)
```

- `pages/` never call `services/` directly except through a feature hook.
- `services/` has no React and no UI imports (except `errors.ts` message strings, which are plain data).
- `components/ui/` knows nothing about events or friends.

## Routing

`src/AppRoutes.tsx` (React Router `Routes`/`Route`):

- `/login` → `LoginPage`
- `/public` (`PublicLayout`): index → `PublicEventsPage`; `events/:eventId` → `PublicEventPage`. **Not** behind auth.
- `ProtectedRoute` > `AppLayout`: `/` → `DashboardPage`, `events`, `events/:eventId`, `friends`, `payment-accounts`.
- `*` → `NotFoundPage`.

Build links with literal English paths; use `publicEventPath(id)` / `publicEventUrl(id)` from `utils/publicUrl.ts`
for public links. List state (page, filters, search, `new` flag) lives in the query string through
`usePageParam` / `useSearchParamState` so pages are linkable and survive reloads. The production host must serve
`index.html` for unknown paths (client-side routing).

## Authentication

Files: `services/session.ts`, `services/apiClient.ts`, `services/authService.ts`,
`features/auth/{AuthProvider,authContext,ProtectedRoute}.tsx`, `pages/LoginPage.tsx`.

Authentication now uses the refresh-cookie contract documented in [AUTHENTICATION.md](AUTHENTICATION.md). Access
tokens live in per-tab JavaScript memory only. Login, refresh and logout requests include cookies; ordinary API
requests omit cookies and attach the in-memory Bearer token. Initialization refreshes the cookie session before any
protected route renders, then loads `/auth/me`. A 401 on a protected request triggers one shared refresh and retries
the request once. Web Locks serialize refreshes across tabs; the legacy fallback is best-effort and documented with
its limits. The post-login redirect target remains an in-app path starting with a single `/`.

## Data fetching (TanStack Query)

`createQueryClient()` in `AppProviders.tsx`:

- `staleTime` 30 s; `refetchOnWindowFocus` on.
- Query retry: never for `ApiError` with status < 500; otherwise up to 2 retries. Mutations never retry.
- Public event queries additionally skip retry on 404 (`usePublicEvents.ts`).

Query keys are centralized in `services/queryKeys.ts` and are hierarchical so a prefix invalidates a subtree:

| Key | Meaning |
|---|---|
| `['auth','me']` | current user |
| `['friends', 'list', params]` | friends page |
| `['events', 'list', params]` | events page (`events.lists` = prefix) |
| `['events', 'everything']` | all events across pages (dashboard) |
| `['events', 'detail', id]` | one event |
| `['events', 'summary', id]` | backend summary for one event (shared by detail, list rows, dashboard) |
| `['events', 'contributions', id, params]` | participants of an event |
| `['events', 'payment-accounts', id]` | accounts offered by an event (`events.paymentAccountsAll` = prefix) |
| `['payment-accounts', 'list', params]` | all global payment accounts |
| `['public', 'events', params]`, `['public','event', id]`, `['public','summary', id]` | public data |

Hooks (all in `features/*/use*.ts`) wrap `services/*`. Components must use these hooks.

### Invalidation matrix

| Mutation | Cache effect |
|---|---|
| Create event | seed `detail`; invalidate event lists and `everything` |
| Update event | set `detail`; invalidate lists, `everything` and `summary(id)` (target drives progress) |
| Delete event | remove `detail`, `summary`, `contributions`, `paymentAccounts` for the id; invalidate lists and `everything` |
| Add / delete contribution | invalidate the event's `contributions`, `summary`, `detail`, event lists, and `everything` queries |
| Update contribution | write the returned row into cached contribution lists (shows `paid_at` immediately), then invalidate both as above |
| Create payment account | invalidate `['payment-accounts']` |
| Update / (de)activate payment account | invalidate `['payment-accounts']`, every event's account list and all event summaries (breakdown shows the current identity) |
| Replace event accounts (PUT) | set `events.paymentAccounts(id)` from the response; invalidate `summary(id)` |
| Record / cancel the payment | write the returned contribution into the cached rows (`applyContributionRow`), then invalidate `contributions(eventId)` + `summary(eventId)` (via `invalidateContributionData`); on a 409 refetch the same, and on `payment_account_*` also the account lists |

Event detail passes the API `payment_mode` into its participant form, table and summary. In `paid_only`, the add dialog
loads the event's available accounts and submits account/date/payment notes together with the contribution; the normal
contribution invalidation refreshes both participant rows and summary. In `track_status`, the add flow does not load
accounts and keeps the existing later payment dialog flow.
| Create / delete friend | invalidate `['friends']` |
| Update friend | invalidate `['friends']` and `['events','contributions']` (embedded names) |

When you add a mutation, extend this table and make sure everything derived from the changed data is refetched from
the backend. Do not patch totals by hand.

### Multi-page loads

`useAllEvents` and `useAllContributions` walk every page at `MAX_PAGE_SIZE` (100) because the dashboard and event
detail need complete sets. `useEventSummaries` fans out one summary request per event ID and returns a Map plus
aggregate loading/error state.

## UI building blocks (`src/components/ui`)

`Button` (+ `buttonClasses` for links), `Card`/`CardHeader`/`StatCard`, `Badge` (`PaymentStatusBadge`,
`EventStatusBadge`, `VisibilityBadge`), `TextField`/`TextAreaField`/`SelectField`/`CheckboxField`, `AmountField`,
`Dialog` + `ConfirmDialog` (its `message` may hold a form field, used for the optional cancel reason), `Toast` (`ToastProvider`, `useToast`), `DataTable`, `Pagination`, `ProgressBar`,
`Spinner`/`LoadingState`, `EmptyState`/`ErrorState`/`InlineError`, `PageHeader`. Prefer these over ad-hoc markup;
extend them rather than duplicating.

Conventions:

- **Visual language**: warm neutral backgrounds with a monochromatic sage palette: Evergreen `#344C3D` is the primary
  action/icon color, with Sage Hint/Mint `#BFCFBB`, Sage `#8EA58C`, and Moss `#738A6E` for soft surfaces, borders and
  gradients. Keep surfaces readable and restrained; red remains destructive and amber indicates pending. Join
  conditional classes with `cn()`.
- **Dialogs**: `Dialog` traps focus, closes on Escape/backdrop (unless `dismissible={false}` during submit), and restores
  focus. Mark the preferred initial focus target with `data-autofocus`. Form dialogs mount their form only while open
  so state resets from fresh props.
- **Tables**: `DataTable` is one semantic table that reflows into individual sage-accented cards below `md`; each cell
  shows its column header as a label on mobile (`hideMobileLabel` for title/action cells). Do not build a second mobile
  layout.
- **Forms**: controlled inputs, `noValidate`, client validation first (field errors under inputs), then submit. On
  failure show field errors from `getFieldErrors` and a general message from `getErrorMessage` in `InlineError`.
  Required fields use the `required` prop for the asterisk; every input has a visible label.
- **State screens**: every data view handles loading (`LoadingState`), error (`ErrorState` with retry), empty
  (`EmptyState` with an action) and not-found states.
- **Feedback**: success and recoverable failures use toasts; failures inside a dialog stay inside the dialog.
- **Accessibility**: skip link in `AppLayout`, labelled navigation landmarks, `aria-live` toast region,
  `aria-invalid`/`aria-describedby` on fields, `role="progressbar"` with `aria-valuetext`, descriptive `aria-label`s on
  row actions that include the person's name.

## Testing architecture

- `src/test/setup.ts`: jest-dom matchers, cleanup, clears `sessionStorage` after each test.
- `src/test/utils.tsx`:
  - `mockApi(routes)` stubs `fetch` with a table keyed `"METHOD /path"` (path relative to the API base, no query).
    Function values receive the recorded call. Unmocked requests throw, failing the test. Returns `{calls, routes}`;
    mutate `routes[...]` mid-test to simulate server state changing.
  - `renderApp(route, {loggedIn})` renders the real app (providers + routes) in a `MemoryRouter`, with a
    non-retrying `QueryClient`, and a `location` probe (`data-testid="location"`).
  - `apiError`, `page`, and fixture factories (`makeEvent`, `makeSummary`, `makeFriend`, `makeContribution`, `user`).
- Tests are colocated: `features/*/*.test.tsx`, `services/apiClient.test.ts`, `utils/*.test.ts`.
