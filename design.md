# BusinessOS — UI Design Specification

## 1. Visual source of truth

**Reference supplied by the team:** https://businessos-2.ai.studio/

The reference page was reachable as a URL during documentation preparation, but its page content was not exposed in a readable form to the inspection tool. Therefore this document does not claim to have verified its exact colours, fonts, spacing, component shapes or screen layouts. Treat the live reference as the visual source of truth and compare the implementation against it in a browser before release.

Do not invent a replacement visual identity. Capture screenshots of the reference's desktop and mobile states and record exact design tokens in the table below when the team can inspect the page directly.

## 2. Product information architecture

```text
BusinessOS
├── Onboarding
│   ├── Sign in / Sign up
│   ├── Create business profile
│   └── Select business type
├── Shared application shell
│   ├── Overview / Dashboard
│   ├── Customers
│   ├── Reports / Insights
│   └── Settings
├── DukaanOS
│   ├── Products & inventory
│   ├── Orders
│   ├── Purchases
│   └── Billing
├── StationeryOS
│   ├── Catalogue & inventory
│   ├── Orders / bulk orders
│   └── Billing
├── ClothingOS
│   ├── Products & variants
│   ├── Variant stock
│   ├── Orders
│   └── Billing
└── GymOS
    ├── Membership plans
    ├── Members
    ├── Attendance
    ├── Payments
    └── Renewals
```

## 3. Shared design principles

- One consistent application shell across all four workspaces.
- Business type should be visible so the owner always knows which workspace is active.
- Use plain language suitable for small-business operators.
- Prioritise frequent actions: add product, create order, record sale, find customer, mark attendance.
- Use clear empty, loading, error, success and permission-denied states.
- Make destructive actions explicit and confirm them.
- Keep forms short; group fields by task.
- Design mobile-responsive layouts because owners and staff may use phones.
- Use accessible contrast, keyboard focus, labels and sufficiently large touch targets.

## 4. Component boundaries

Build reusable components before duplicating workspace pages:
- `AppShell`, `Sidebar` / `MobileNav`, `Topbar`
- `BusinessSwitcher`, `WorkspaceHeader`
- `MetricCard`, `DataTable`, `SearchBar`, `FilterBar`
- `FormField`, `Select`, `Dialog`, `ConfirmDialog`
- `EmptyState`, `LoadingState`, `ErrorState`, `Toast`
- `OrderStatusBadge`, `StockStatus`, `CustomerSummary`

Workspace pages should compose these shared components rather than implement independent design systems.

## 5. Design tokens to extract from the live reference

| Token | Value to record from reference |
|---|---|
| Font family and weights | Inspect reference |
| Primary / brand colour | Inspect reference |
| Secondary and accent colours | Inspect reference |
| Page background / surface colours | Inspect reference |
| Text and muted text colours | Inspect reference |
| Border colour and radius scale | Inspect reference |
| Spacing scale | Inspect reference |
| Shadow/elevation | Inspect reference |
| Button heights and variants | Inspect reference |
| Breakpoints | Inspect reference |

Use CSS variables or Tailwind theme tokens once values have been verified. Avoid scattering literal hex values through components.

## 6. Responsive behavior

- Desktop: persistent navigation and content area, matching reference.
- Tablet: compact navigation; keep primary actions visible.
- Mobile: single-column content, drawer/bottom navigation as appropriate to reference, tables become cards or horizontally scroll only where necessary.
- WhatsApp workflow is customer-facing and should be tested independently from the owner dashboard.

## 7. UI acceptance checklist

- [ ] Compare key screens against the supplied reference URL.
- [ ] Verify desktop and mobile screenshots.
- [ ] All four business types open the correct workspace.
- [ ] Shared components look and behave consistently.
- [ ] Forms have validation and clear error messages.
- [ ] No critical action is hidden below the fold on mobile.
- [ ] Loading, empty, error and success states exist.
- [ ] No real API keys or secrets appear in client bundles.
