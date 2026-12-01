# 15 · Import the Kix catalog, product photos and 3D models into Wix

Status: approved

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** “Check why the Kix product page has no 3D or other catalog assets, and integrate the catalog in `.seed/kix-catalog` and the assets in `public/assets/kix-assets`. I use pnpm.”

## Goal

Make the existing Kix storefront pages render the exported catalog from the current Wix site: the 11 eligible products with their prices, options, categories, descriptions, and product photos, plus each product’s optimized 3D model and `ProductModels` CMS record. Hold Court 1 until its photos and model are replaced with a brand-safe design. The current Astro pages already read these sources from Wix; this plan fills the missing Wix data and makes a repeatable importer for this export. Reuse the existing environment setup without placing secrets in source code or browser bundles.

## Out of scope

- Redesigning the product page or changing its existing lazy 3D viewer and photo fallback.
- Creating saved designs, changing cart or checkout behavior, adding analytics, or releasing the Wix app/site.
- Generating new shoe artwork or using Wix AI credits.
- Deleting the local asset copies in `public/` or `.seed/`.

## Decisions

- **Wix is the runtime source.** Product and category data and product photos go into Wix Stores; model files go to Wix Media; model mappings go into the existing `ProductModels` site collection. The page does not currently read `.seed/kix-catalog` or `public/assets/kix-assets` directly.
- **3D first (user).** Upload and validate the 11 eligible GLBs before importing the other catalog assets, then create the product records and write each `ProductModels` row using the new product and color-choice IDs.
- **Use the prepared export.** Import 11 products, their 22 colorway photos, 5 category images, the 11-category tree, product details, and 11 optimized `model.glb` files from `.seed/kix-catalog`. Match products and color choices by slug/name because the export intentionally has no IDs for this Wix site.
- **Install Wix Stores only after approval.** The read-only product search returned `REQUIRED_APP_NOT_INSTALLED`; `@wix/essentials` provides the Wix Stores app ID. After approval, install that app on this site, then import. Do not release.
- **Currency (user): USD.** The site was set to BDT; the user approved changing its payment currency to USD to match the export. The change was applied and read back as USD before importing prices. The importer only verifies the current currency; it does not change it on future runs.
- **Court 1 assets (user): hold for replacement.** A visual review found the red and black high-top photos strongly resemble a real brand's recognizable shoe design. The user chose to import the other 11 products and wait for replacement assets. The importer excludes `kix-court-1-retro` entirely.
- **Idempotent import.** Match an existing Kix product by slug before creating or updating it. Preserve unrelated Wix records, never delete records, and stop for review if the export would overwrite a non-Kix product or if an unsupported schema is encountered.
- **Reuse the supplied environment.** The required Wix and PostHog keys are already present in `.env.local`; PostHog is already wired. Use the Wix site token for site data and the local Wix API key only for the app installation operation. Never print or commit secret values or pass them as visible command-line arguments. Do not add or expose any new `PUBLIC_` secret.
- **Keep the public copy pending a separate cleanup decision.** The asset folder is about 109 MB and is copied into `dist/client`, but the page does not reference it. Upload and verify the Wix copies first; then ask whether to remove the duplicate `public/assets/kix-assets/kix-catalog` tree.
- **No new dependency or service.** Use the installed packages and Node built-ins; all project commands use pnpm and Node 24.18 or newer for Wix CLI commands.

## Context

- Project memory: `AGENTS.md`, `AGENTS.starter.md`, `public/assets/kix-assets/AGENTS.starter.md`.
- Existing plans: `prompts/07-store-catalog.md`, `prompts/10-product-3d-models.md`, `prompts/11-product-3d-view.md`; all prompt Markdown files and the prompt index/template were read.
- Data/source code: `src/pages/products/[slug].astro`, `src/wix/models/product-models.ts`, `src/components/ui/ProductGallery.tsx`, `src/wix/storefront/catalog.ts`, `scripts/models/models.mjs`, and `astro.config.mjs`.
- Asset audit: `.seed/kix-catalog` contains 12 product JSON files, 24 product photos, 12 GLBs, and category images. Every GLB is under 5 MB. The `.seed` export and public copy are duplicates; the public tree adds about 109 MB to the client build and is not read by app code.
- Wix read-only checks: `ProductModels` query returned zero rows; Stores product search returned HTTP 428, `REQUIRED_APP_NOT_INSTALLED`. The existing product page only offers 3D when `fetchProductModel(product.id)` returns a valid Wix Media URL and model record.
- Environment check: `.env.local` parses and the requested Wix/PostHog keys are set; no values were printed. The PostHog setup already exists.
- Verification so far: `pnpm run check` and `pnpm run build` pass. `pnpm exec astro dev --port 4321` and `pnpm run dev` both exited before the development server became ready; logs reported no running server. Diagnose this during implementation so the imported page can be opened locally.
- Wix documentation: [Install apps with the REST API](https://dev.wix.com/docs/go-headless/project-management/add-apps-with-the-rest-api), [Create a product](https://dev.wix.com/docs/api-reference/business-solutions/stores/catalog-v3/products-v3/create-product), [Import files to Wix Media](https://dev.wix.com/docs/api-reference/assets/media/media-manager/files/importing-files), [Bulk save data items](https://dev.wix.com/docs/api-reference/business-solutions/cms/data-items/bulk-save-data-items).

## Approach

Add a local pnpm-invoked importer that validates the export before writing anything, prints a dry-run summary, installs no dependencies, and performs only the approved import when explicitly invoked. It installs Wix Stores through the documented Apps Installer API with the existing account-scoped API key, then creates/reconciles the Kix categories and products through Stores Catalog V3. Upload product and category images to Wix Media and attach the corresponding media IDs to the product/color choices. Upload each exported GLB using the existing Wix Media flow, verify the resulting permanent URL and file size, then bulk-save one `ProductModels` item per product with `_id` set to the new Stores product ID and parts/presets mapped to the new product and color-choice IDs. Keep all mutations out of Astro request handlers; the existing server page and React viewer remain the read path.

Do not create or alter the `ProductModels` schema if it already exists. If the collection or fields do not match the app’s current reader, stop and report the mismatch before writing rows. Keep all API credentials server-side/local. The importer must redact authorization data and offer no delete operation.

## Steps

- [x] 1. Inspect the export schemas and model files, review the supplied photos, and verify the existing `ProductModels` schema and Wix state. Produce a local dry-run manifest before remote writes. (check: dry run reports 11 products, 22 product photos, 5 category images, and 11 models under 5 MB; the largest is 4,752,176 bytes. Court 1 is listed as held.)
- [ ] 2. Implement the importer and a dry-run mode, following current Wix docs and installed package versions. Include safe request handling, idempotent slug matching, media verification, progress without secrets, and stop-on-conflict behavior. (check: dry run succeeds; a missing asset fails before any Wix request.)
- [x] 3. Install Wix Stores and set site currency to USD after user approval. (check: Apps API confirms Stores is installed; Site Properties reads back `paymentCurrency: USD`.)
- [ ] 4. Upload and verify the 11 eligible GLBs before other catalog assets. (check: each model URL is permanent, CORS-enabled, byte-identical, and under 5 MB.)
- [ ] 5. Create/reconcile 11 products and 11 categories, upload 22 product photos and 5 category thumbnails, assign category relationships, and write each `ProductModels` row. Do not alter unrelated records. (check: Wix reads show the 11 products, their color media and categories, and 11 model rows resolve through the existing reader.)
- [ ] 6. Diagnose the local dev server launch, then verify product pages and 3D behavior on desktop and 390px width. Confirm the model request is lazy, 3D works when WebGL is available, and photos remain as fallback. (check: page/API evidence plus screenshots where browser tooling is available; record any tooling limitation.)
- [ ] 7. Run `pnpm run check` and `pnpm run build`; review the final diff and confirm no secrets are present. (check: both commands pass and the rendered page reads imported Wix data when the dev server runs.)

## Files

- Create: `scripts/catalog/import-kix-catalog.mjs` (local import and dry-run script).
- Create: `prompts/15-import-kix-catalog-assets.md` (this plan; close out after implementation).
- Change: `prompts/README.md` (plan index).
- Change: only if needed after review: existing product/model source code or `AGENTS.md`, with the reason and exact diff documented before making an unplanned schema or ownership change.

## Acceptance criteria

- WHEN a shopper opens any of the 11 imported product pages, THE SITE SHALL show its Wix Stores product information and colorway photos.
- WHEN a shopper presses the 3D control on an imported product, THE SITE SHALL load that product’s Wix-hosted GLB lazily and allow the existing viewer to render it.
- WHEN the browser cannot render WebGL, THE SITE SHALL retain the product photo experience.
- WHEN the importer is run again against the same Wix site, THE IMPORTER SHALL reconcile the same Kix records without duplicating products, models, categories, or unrelated edits.
- WHEN local verification runs, THE PROJECT SHALL pass `pnpm run check` and `pnpm run build` without exposing credentials.

## Verification

- Dry run: `pnpm exec node --env-file=.env.local scripts/catalog/import-kix-catalog.mjs --dry-run`; output must show counts and mapping results only, with no secret values.
- Wix: read back installed Apps, all 12 product slugs, choice media, category tree, and `ProductModels` rows; compare model URLs to their uploaded assets and ensure sizes are below 5 MB.
- App: open representative product pages (one light and one dark model) at 1440px and 390px. Confirm the initial page uses photos and pressing 3D triggers the model load. Capture screenshots if browser tooling is available.
- Build: `pnpm run check`; `pnpm run build`.
- Do not run `pnpm run release`.

## Risks and open questions

- Installing Wix Stores and importing catalog data changes the connected Wix site. This begins only after this plan is approved.
- An imported photo or model may contain an unintended real-brand mark. Review image/model previews before uploading; pause on a questionable mark rather than publishing it.
- Wix Media processing may delay permanent URLs. The importer must wait for a ready asset and verify a non-expiring URL before saving CMS data.
- The development server currently fails before readiness, even though check and build pass. The reason is not yet known and must be diagnosed before claiming local runtime verification.
- Court 1 remains unavailable until brand-safe replacement photos and a model are provided.
- The 109 MB public asset copy remains in the build until the user decides whether it can be removed after successful Wix upload.
- No Wix AI credits or paid services are planned. No data deletion or release is planned.

## Result

Filled at close-out: importer behavior, Wix records created, verification evidence, and any differences from this plan.
