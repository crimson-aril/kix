# 16 · Missing storefront, support, company, membership and legal pages

Status: approved

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** "see the prompts/ folder and write a new md file to create the missing astro pages

## limitations

## 404: Not found

### Paths are -

/customize
/help
/help/shipping
/help/returns
/account/orders
/help/size-guide
/about
/about/sustainability
/careers
/news

(Expanded at approval to also include `/membership`, `/terms`, `/privacy`, and `src/pages/404.astro`, and to match Home page shipping/returns perks.)

## Goal

Every route listed in `limitations.md` — plus the remaining unbuilt links across the site (`/membership`, `/terms`, `/privacy`, and a custom `404.astro`) — renders a real Kix page in the shared `SiteLayout` at desktop (`1440px`) and phone (`390px`) widths with zero 404s. Shoppers can browse 3D-customizable sneakers on `/customize` and jump straight into 3D customization on the product page, view member perks and saved-design benefits on `/membership`, check order status on `/account/orders`, read shipping/returns/size-guide/legal/company pages built with existing design-system primitives, and see a branded 404 page for unknown paths.

## Out of scope

- Building a separate standalone 3D canvas/editor on `/customize` (the existing lazy `ShoeViewer` and `CustomizePanel` on `/products/[slug]` stay the single customizer and cart integration).
- Inventing carrier names, transit days, star ratings, stock levels, job openings with salaries, or sustainability percentages beyond the user-confirmed Home perks.
- Creating new Wix CMS collections, modifying Stores products/prices, adding pnpm dependencies, or running `release`.

## Decisions

**Answered by you:**

- **Shipping & Returns copy (`/help/shipping`, `/help/returns`):** Match the user-confirmed Home page perks (`src/data/mock.ts` `memberPerks`: Free Shipping on orders over `$100`, 30-day easy returns), while noting that shipping rates/taxes are calculated at Wix's hosted checkout and custom-coded (`KIX-…`) pairs are made to order.
- **Additional unbuilt routes:** Include `/membership` (linked from header `SiteLayout`), `/terms` and `/privacy` (linked from `create-account.astro`), and `src/pages/404.astro` alongside the 10 paths in `limitations.md`.

**Defaults picked:**

- **Shared `SiteLayout` and existing primitives:** All new pages wrap in `SiteLayout` and compose existing primitives (`FormCard`, `InfoBlock`, `PerkCard`, `SpecTable`, `FeatureList`, `SectionHeading`, `ProductCard`, `Button`, `Badge`, `ui-page-title`) with layout rules in `src/styles/site.css` and token-only editorial rules in `src/styles/global.css`. No new color, font, radius, or motion tokens.
- **`/customize` is a live Wix-backed customization hub, not a duplicate 3D studio:**
  - Queries `sports` products (`fetchCategoryBySlug("sports")` → `fetchProductsByCategory`, 3 sub-requests) in parallel with a new `listProductModels()` helper in `src/wix/models/product-models.ts` (`POST /wix-data/v2/items/query` on `ProductModels`, 1 sub-request; `read: ANYONE`).
  - Only sneakers that have a valid `ProductModels` row render as customizable cards (so held/unmodeled products like `kix-court-1-retro` in plan 15 are not promoted as 3D-ready unless present in `ProductModels`).
  - Each card links to `/products/<slug>?customize=1`, reusing `ProductCard.astro` via a new optional `href?: string` prop.
  - Also explains the 4 customizable zones (`Upper`, `Sole`, `Laces`, `Accent`), displays the live 16-color `PALETTE` swatches from `src/wix/models/palette.ts` (non-interactive swatches), explains `KIX-…` design codes, and links to `/account#saved-designs-title`.
  - Handles empty/error states honestly (`ui-empty` with a link to `/shop`).
- **`?customize=1` deep link on `/products/[slug]`:**
  - `src/pages/products/[slug].astro` adds `"customize"` to `deepLink` so the 3D-first experiment (plan 14) skips assignment on explicit customization links.
  - `ProductView.tsx` checks `?customize=1` on mount (without waiting for `member.loading` when no `?design=`/`?code=`/`?resume=` is present), strips `customize` via `history.replaceState`, opens 3D (`gallery.open3d()`), and opens `CustomizePanel` (`design.openPanel()` + `track("design_customize_opened")`) when `model` is present (or shows `"3D isn't available for this sneaker."` in the gallery note when `model` is null).
- **`/account/orders` reuses `fetchMemberOrders` in a dedicated Order Status page:**
  - Sets `Cache-Control: private, no-store` and `X-Robots-Tag: noindex`.
  - Extracts the Orders markup from `src/pages/account.astro` into a shared `src/components/OrderList.astro` so `/account` and `/account/orders` share one implementation.
  - When `fetchCurrentMember()` returns a member, renders `OrderList` (`fetchMemberOrders(member.id, 10)`) plus `initOrders` for local-timezone dates and `order_list` error reporting, and a link to `/account`.
  - When signed out, shows a clean `FormCard` with a primary `Button` to `/login?returnTo=%2Faccount%2Forders` and guest confirmation-email guidance.
- **`/membership`:**
  - Highlights the confirmed `memberPerks` from `src/data/mock.ts` (`Free Shipping`, `Easy Returns`, `Exclusive Access`), saved 3D designs (`SavedDesigns`), and order history (`/account/orders`), with direct CTAs to `/create-account`, `/login`, `/account`, and `/customize`. Does not query `fetchCurrentMember()` on the server so `/membership` stays fast and cache-friendly; `AccountMenu` already handles header auth state.
- **Size Guide (`/help/size-guide`) without fit claims:**
  - Shows US Men's / Women's / Youth sizing tables matching the catalog range (`7`–`12` adult, `1Y`–`7Y` youth) and simple foot-measurement steps using `SpecTable` and `InfoBlock`.
- **Company, Legal & 404 pages (`/about`, `/about/sustainability`, `/careers`, `/news`, `/terms`, `/privacy`, `404.astro`):**
  - Strictly follows `AGENTS.md` Brand & Voice rules (no real brand names, no invented certifications/percentages, no fake job openings or salaries).
  - `/news` reads live `new-arrivals` products from Wix (`fetchCategoryBySlug("new-arrivals")` → `fetchProductsByCategory(..., { limit: 3 })`, 3 sub-requests, guarded with empty fallback) alongside Kix 3D studio & customization highlights.
  - `/terms` and `/privacy` give clear, plain-language Terms of Service and Privacy Policy pages matching Kix's actual data/auth/checkout/PostHog behavior (`Wix Members`, `Wix eCommerce` hosted checkout, `SavedDesigns`, PostHog session/event privacy without typed search/PII).
  - `src/pages/404.astro` sets `Astro.response.status = 404` and renders a branded "Page not found" view in `SiteLayout` with links to `/` and `/shop` (matching `.explore-missing.ui-empty`).
- **No new PostHog events:** Existing `$pageview` covers page views; `/customize` links into PDP where `design_customize_opened` fires; `/account/orders` reuses `initOrders` (`captureError(..., "order_list")`).

## Context

- **Project rules & history:** `AGENTS.md`, `prompts/03-home-page.md`, `prompts/04-sign-in-and-create-account.md`, `prompts/05-wix-members.md`, `prompts/08-explore-page.md`, `prompts/09-product-page.md`, `prompts/10-product-3d-models.md`, `prompts/12-customize-and-saved-designs.md`, `prompts/13-cart-checkout-and-orders.md`, `prompts/14-product-3d-first-experiment.md`, `prompts/15-import-kix-catalog-assets.md`.
- **Where routes are linked today:**
  - `src/layouts/SiteLayout.astro` (`/customize`, `/membership`)
  - `src/data/mock.ts` (`/customize`, `memberPerks`)
  - `src/components/SiteFooter.astro` (`/customize`, `/help`, `/help/shipping`, `/help/returns`, `/account/orders`, `/help/size-guide`, `/about`, `/about/sustainability`, `/careers`, `/news`)
  - `src/pages/create-account.astro` (`/terms`, `/privacy`)
- **Code inspected:**
  - `src/pages/account.astro`, `src/pages/products/[slug].astro`, `src/pages/cart.astro`, `src/pages/shop.astro`, `src/pages/design-system.astro`, `src/pages/create-account.astro`
  - `src/components/ui/{Button,FormCard,InfoBlock,PerkCard,SpecTable,FeatureList,SectionHeading,ProductCard,SiteNav,Badge}.astro`
  - `src/components/ui/ProductGallery.tsx`, `src/components/storefront/ProductView.tsx`, `src/hooks/storefront/useDesign.ts`
  - `src/wix/models/{product-models,presets,palette}.ts`
  - `src/wix/storefront/{catalog,member-orders,orders}.ts`, `src/wix/members/members.ts`, `src/scripts/orders.ts`
  - `src/styles/{global,site}.css`
- **Installed versions (`package.json` / `node_modules`):** `astro` `7.4.13`, `@wix/astro` `3.1.2`, `@wix/ecom` `1.0.2708`, `@wix/stores` `1.0.1010`, `@lucide/astro` `1.84.0`, `lucide-react` `1.84.0`, `react` `18.3.1`.
- **Docs verified:**
  - Astro routing & `404.astro` (`output: "server"`): <https://docs.astro.build/en/guides/routing/>
  - Wix Data Query Data Items (`POST /wix-data/v2/items/query`): <https://dev.wix.com/docs/api-reference/business-solutions/cms/data-items/query-data-items.md>

## Approach

### Routes & files

| Path | Astro page | Data / Wix calls | Sub-requests |
| --- | --- | --- | --- |
| `/customize` | `src/pages/customize.astro` | `fetchCategoryBySlug("sports")`, `fetchProductsByCategory`, `listProductModels()` | 4 |
| `/account/orders` | `src/pages/account/orders.astro` | `fetchCurrentMember()`, `fetchMemberOrders()` when signed in | 0–4 |
| `/membership` | `src/pages/membership.astro` | Uses `memberPerks` from `src/data/mock.ts` | 0 |
| `/help` | `src/pages/help/index.astro` | Static hub + internal links | 0 |
| `/help/shipping` | `src/pages/help/shipping.astro` | Confirmed perk (`$100+` free shipping) + Wix checkout info | 0 |
| `/help/returns` | `src/pages/help/returns.astro` | Confirmed perk (`30-day` returns) + custom `KIX-…` note | 0 |
| `/help/size-guide` | `src/pages/help/size-guide.astro` | Static size chart matching catalog range | 0 |
| `/about` | `src/pages/about/index.astro` | Static brand story | 0 |
| `/about/sustainability` | `src/pages/about/sustainability.astro` | Static material/process notes | 0 |
| `/careers` | `src/pages/careers.astro` | Static team overview (no fake listings) | 0 |
| `/news` | `src/pages/news.astro` | `fetchCategoryBySlug("new-arrivals")`, `fetchProductsByCategory` (limit 3) | 3 |
| `/terms` | `src/pages/terms.astro` | Static storefront terms | 0 |
| `/privacy` | `src/pages/privacy.astro` | Static privacy & analytics disclosures | 0 |
| `/404` (unmatched) | `src/pages/404.astro` | `Astro.response.status = 404` | 0 |

Every dynamic page stays well below the 20 sub-request limit and wraps all Wix reads in `Promise.allSettled` / `try/catch` with `console.error` logging and honest fallback/empty UI.

### Data & component updates

1. **`src/wix/models/product-models.ts`:** Add `listProductModels(): Promise<Map<string, ProductModel>>` calling `POST /wix-data/v2/items/query` (`dataCollectionId: "ProductModels"`, `paging: { limit: 100 }`), validating each row with `toModel()`, returning `new Map()` on failure (logged, non-fatal).
2. **`src/components/ui/ProductCard.astro`:** Add optional `href?: string` prop defaulting to `` `/products/${p.slug}` `` so `/customize` can link cards to `` `/products/${p.slug}?customize=1` ``.
3. **`src/pages/products/[slug].astro` & `src/components/storefront/ProductView.tsx`:**
   - Add `"customize"` to `deepLink` in `[slug].astro`.
   - In `ProductView.tsx`, detect `?customize=1` on mount, strip it via `history.replaceState`, open 3D (`galleryRef.current?.open3d()`), and call `design.openPanel()` + `track("design_customize_opened", { product_id: product.id })` when `model` is present (or `galleryRef.current?.showNote("3D isn't available for this sneaker.")` when `model` is null). Keep existing `design`/`code`/`resume` handling intact.
4. **`src/components/OrderList.astro` (extracted from `src/pages/account.astro`):**
   - Renders the order list, empty state, and `data-orders` / `data-orders-error` container used by `initOrders`.
   - Shared by `src/pages/account.astro` and `src/pages/account/orders.astro`.
5. **Shared editorial layout & styles (`src/styles/site.css` + `src/styles/global.css`):**
   - Centered `.editorial` container (`min(1080px, 100% - 2 * var(--site-inset))`), breadcrumb trail (`.ui-breadcrumbs`), `ui-page-title` heading, lead copy (`--color-text-secondary`), card grids (`.editorial__grid`, `.editorial__perks`), and `.ui-palette-preview` dots reusing `--color-swatch-border` and `--shadow-swatch`.
   - Breakpoints at `1023px` and `767px` stack cleanly to 1 column at `390px` with zero horizontal overflow and `>= 44px` tap targets.
6. **`src/components/SiteFooter.astro`:** Update the outdated `// Routes for pages the store will add; they 404 until built` comment.

## Steps

Each step ends with `pnpm run check` passing.

- [ ] 1. **Models list & OrderList extraction.** Add `listProductModels()` to `src/wix/models/product-models.ts`; extract `src/components/OrderList.astro` from `src/pages/account.astro` and update `account.astro` to render it. (check: `pnpm run check`; `/account` markup unchanged.)
- [ ] 2. **Product deep-link & card href.** Add optional `href?: string` to `src/components/ui/ProductCard.astro`; add `"customize"` to `deepLink` in `src/pages/products/[slug].astro` and `?customize=1` mount handling in `src/components/storefront/ProductView.tsx`. (check: `pnpm run check`; `/products/<slug>?customize=1` opens 3D and `CustomizePanel` and cleans the URL.)
- [ ] 3. **Editorial & hub styling.** Add token-only editorial/breadcrumb/palette-preview classes in `src/styles/global.css` and `.editorial` / `.customize-hub` / `.orders-page` layout rules in `src/styles/site.css`. (check: `pnpm run check`.)
- [ ] 4. **Create `/customize`, `/account/orders`, and `/membership`.** Add `src/pages/customize.astro`, `src/pages/account/orders.astro`, and `src/pages/membership.astro`. (check: `pnpm run check`; HTTP 200 on all three; `private, no-store` and `noindex` on `/account/orders`.)
- [ ] 5. **Create `/help/*`, `/terms`, and `/privacy`.** Add `src/pages/help/{index,shipping,returns,size-guide}.astro`, `src/pages/terms.astro`, and `src/pages/privacy.astro`. (check: `pnpm run check`; HTTP 200 on all 6 routes.)
- [ ] 6. **Create company pages, `404.astro`, and update footer comment.** Add `src/pages/{about/index,about/sustainability,careers,news,404}.astro` and update `src/components/SiteFooter.astro`. (check: `pnpm run check`; HTTP 200 on company pages, HTTP 404 on unknown paths.)
- [ ] 7. **Checks & browser verification.** Run `pnpm run check` and `pnpm run build` under Node `24.18.0+`, plus local route/layout verification at `1440px` and `390px` (recording any sandbox/tooling limitations truthfully). (check: build & check output, route checks.)
- [ ] 8. **Close out.** Update `Result`, set `Status: done`, update `prompts/README.md`, and propose any `AGENTS.md` updates if needed.

## Files

- **Create:**
  - `src/components/OrderList.astro`
  - `src/pages/customize.astro`
  - `src/pages/account/orders.astro`
  - `src/pages/membership.astro`
  - `src/pages/help/index.astro`, `src/pages/help/shipping.astro`, `src/pages/help/returns.astro`, `src/pages/help/size-guide.astro`
  - `src/pages/about/index.astro`, `src/pages/about/sustainability.astro`, `src/pages/careers.astro`, `src/pages/news.astro`
  - `src/pages/terms.astro`, `src/pages/privacy.astro`, `src/pages/404.astro`
- **Change:**
  - `src/wix/models/product-models.ts` (`listProductModels()`)
  - `src/components/ui/ProductCard.astro` (optional `href` prop)
  - `src/pages/account.astro` (use `OrderList.astro`)
  - `src/pages/products/[slug].astro` (`"customize"` in `deepLink`)
  - `src/components/storefront/ProductView.tsx` (`?customize=1` handling)
  - `src/components/SiteFooter.astro` (update comment)
  - `src/styles/global.css`, `src/styles/site.css` (editorial/hub primitives and layout)
  - `prompts/README.md` (index update at close-out)

## Acceptance criteria

- WHEN a visitor requests any of the 10 paths from `limitations.md` or `/membership`, `/terms`, `/privacy` THE SITE SHALL respond with HTTP 200 and render inside `SiteLayout`; WHEN an unknown path is requested THE SITE SHALL render `src/pages/404.astro` with HTTP 404.
- WHEN a shopper opens `/customize` THE SITE SHALL show only visible sneakers that have a valid `ProductModels` row in Wix, linking each to `/products/<slug>?customize=1`, and SHALL show an empty state with a `/shop` link if none are available.
- WHEN a shopper opens `/products/<slug>?customize=1` on a product with a 3D model THE SITE SHALL open the 3D view and `CustomizePanel` and remove `customize` from the address bar.
- WHEN a signed-in member opens `/account/orders` THE SITE SHALL render their Wix orders using the shared `OrderList` component and `private, no-store` / `noindex` headers; WHEN signed out THE SITE SHALL offer a sign-in link with `returnTo=/account/orders`.
- WHEN a visitor opens `/help/shipping` or `/help/returns` THE PAGE SHALL match Kix's confirmed Home perks (`Free Shipping` over `$100`, `30-day` easy returns) alongside accurate Wix checkout and custom-pair notes.
- WHEN any new page opens at `1440px` or `390px` THE PAGE SHALL have zero horizontal overflow, valid heading hierarchy (`h1` → `h2`), and `>= 44px` tap targets.
- `pnpm run check` and `pnpm run build` SHALL pass with zero errors.

## Verification

- `pnpm run check` and `pnpm run build` output under Node `24.18.0+`.
- HTTP status checks confirming `200` for all 13 built routes and `404` for an unmatched path, plus `private, no-store` / `noindex` on `/account/orders`.
- Browser verification at `1440px` and `390px` (screenshots + `scrollWidth <= innerWidth`, tap target sizes, Tab navigation).
- Functional verification of `/customize` → `/products/<slug>?customize=1` opening 3D + `CustomizePanel`.

## Risks and open questions

- **Wix data availability:** If the current Wix site has no `ProductModels` items published yet or `new-arrivals` is empty, `/customize` and `/news` show their empty states until those Wix items are imported.
- **Home perk consistency:** `/help/shipping` and `/help/returns` now align with `mock.ts` (`$100+` free shipping, `30-day` returns); PDP (`products/[slug].astro`) and Cart (`CartView.tsx`) still display neutral checkout copy (`Calculated at checkout`, `Per our store policy`).
- **Sandbox command runner:** During planning, `run_command` failed with `fork/exec /usr/sbin/bash: no such file or directory`. Local build/browser checks will be attempted again during execution and any remaining environment failure reported directly.
- **Cost:** Zero new dependencies, zero Wix AI credits, zero paid services, and no release in this plan.

## Result

Filled at close-out.
