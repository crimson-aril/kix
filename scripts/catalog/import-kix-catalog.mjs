// Import the prepared Kix export into Wix. Models upload first so their Media URLs can be checked
// before product photos or catalog records are written. Court 1 stays on hold for new assets.
//
//   pnpm exec node --env-file=.env.local scripts/catalog/import-kix-catalog.mjs --dry-run
//   pnpm exec node --env-file=.env.local scripts/catalog/import-kix-catalog.mjs --apply
//
// The default mode is read-only. The importer never deletes Wix data or prints credentials.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SEED = resolve(ROOT, ".seed/kix-catalog");
const STATE_PATH = resolve(SEED, ".wix-media-map.json");
const COLLECTION = "ProductModels";
const STORES_APP_ID = "215238eb-22a5-4c36-9e7b-e7c08025e04e";
const TREE = { appNamespace: "@wix/stores", treeKey: null };
const MAX_MODEL_BYTES = 5_000_000;
const CORS_ORIGIN = "http://localhost:4321";
const HELD_SLUGS = new Set();
const ZONES = new Set(["upper", "sole", "laces", "accent"]);
const sleep = (ms) =>
  new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

function apiError(status, body) {
  const detail =
    body?.details?.applicationError ?? body?.applicationError ?? body;
  const code = detail?.code ?? body?.code ?? "WIX_API_ERROR";
  const message = detail?.description ?? body?.message ?? "";
  return `${status} ${code}${message ? `: ${message}` : ""}`;
}

function loadSecrets() {
  if (process.env.WIX_API_KEY && process.env.WIX_CLIENT_ID) return;
  const envPath = resolve(ROOT, ".env.local");
  if (!existsSync(envPath))
    throw new Error(".env.local is missing; Wix credentials were not loaded.");
  try {
    process.loadEnvFile(envPath);
  } catch {
    throw new Error(
      "Could not load .env.local; secret values were not printed.",
    );
  }
}

function inspectExport() {
  if (!existsSync(resolve(SEED, "catalog.json")))
    throw new Error("Missing .seed/kix-catalog/catalog.json.");
  const catalog = readJson(resolve(SEED, "catalog.json"));
  if (catalog.currency !== "USD")
    throw new Error(
      `Expected USD catalog prices; found ${catalog.currency ?? "none"}.`,
    );
  if (!Array.isArray(catalog.products) || !Array.isArray(catalog.categories))
    throw new Error(
      "catalog.json must contain products and categories arrays.",
    );
  const folders = readdirSync(resolve(SEED, "products"), {
    withFileTypes: true,
  })
    .filter((x) => x.isDirectory())
    .map((x) => x.name)
    .sort();
  if (
    JSON.stringify(folders) !==
    JSON.stringify(catalog.products.map((x) => x.slug).sort())
  )
    throw new Error("Product slugs do not match the export folders.");

  const bySlug = new Map();
  let allPhotos = 0;
  let allModelBytes = 0;
  for (const item of catalog.products) {
    const product = readJson(
      resolve(SEED, "products", item.slug, "product.json"),
    );
    if (product.slug !== item.slug || !product.name?.startsWith("Kix "))
      throw new Error(`${item.slug}: invalid product identity.`);
    if (product.price?.currency !== catalog.currency)
      throw new Error(`${item.slug}: price currency differs from catalog.`);
    const colors = product.options?.colors ?? [];
    const sizes = product.options?.sizes ?? [];
    if (!colors.length || !sizes.length)
      throw new Error(`${item.slug}: options are incomplete.`);
    if (
      product.photos?.length !== colors.length ||
      product.variants?.length !== colors.length * sizes.length
    )
      throw new Error(`${item.slug}: photo or variant mapping is incomplete.`);
    for (const color of colors) {
      if (!/^#[0-9a-f]{6}$/i.test(color.hex))
        throw new Error(`${item.slug}: invalid color swatch.`);
      if (
        !product.photos.some(
          (photo) =>
            photo.color === color.name && photo.file === color.photos?.[0],
        )
      )
        throw new Error(
          `${item.slug}: missing photo mapping for ${color.name}.`,
        );
    }
    for (const photo of product.photos) {
      if (!existsSync(resolve(SEED, "products", item.slug, photo.file)))
        throw new Error(`${item.slug}: missing ${photo.file}.`);
      allPhotos += 1;
    }
    const modelPath = resolve(
      SEED,
      "products",
      item.slug,
      product.model?.file ?? "",
    );
    if (!existsSync(modelPath))
      throw new Error(`${item.slug}: missing model file.`);
    const model = readFileSync(modelPath);
    if (
      model.subarray(0, 4).toString("ascii") !== "glTF" ||
      model.byteLength >= MAX_MODEL_BYTES
    )
      throw new Error(`${item.slug}: invalid model or over 5 MB.`);
    if (model.byteLength !== product.model.bytes)
      throw new Error(`${item.slug}: model byte count differs from export.`);
    if (
      !(product.model.colorPresets ?? []).length ||
      product.model.colorPresets.length !== colors.length
    )
      throw new Error(`${item.slug}: model color presets are incomplete.`);
    const partNames = new Set();
    for (const part of product.model.parts ?? []) {
      if (!part.mesh || partNames.has(part.mesh) || !ZONES.has(part.zone))
        throw new Error(`${item.slug}: model parts are invalid.`);
      partNames.add(part.mesh);
    }
    if (
      !partNames.size ||
      colors.some(
        (color) =>
          !product.model.colorPresets.some(
            (preset) => preset.color === color.name,
          ),
      )
    )
      throw new Error(
        `${item.slug}: model map does not cover its parts or colors.`,
      );
    allModelBytes += model.byteLength;
    bySlug.set(item.slug, product);
  }

  const categoryMap = new Map(
    catalog.categories.map((category) => [category.slug, category]),
  );
  if (categoryMap.size !== catalog.categories.length)
    throw new Error("Category slugs are not unique.");
  for (const category of catalog.categories) {
    if (category.parent && !categoryMap.has(category.parent))
      throw new Error(`${category.slug}: parent category is missing.`);
    if (!Array.isArray(category.products))
      throw new Error(`${category.slug}: product ordering is missing.`);
    for (const slug of category.products)
      if (!bySlug.has(slug))
        throw new Error(`${category.slug}: unknown product ${slug}.`);
    if (category.image && !existsSync(resolve(SEED, category.image)))
      throw new Error(`${category.slug}: category image is missing.`);
  }
  for (const product of bySlug.values())
    for (const slug of product.categories ?? [])
      if (!categoryMap.has(slug))
        throw new Error(`${product.slug}: unknown category ${slug}.`);

  const products = catalog.products
    .filter((item) => !HELD_SLUGS.has(item.slug))
    .map((item) => bySlug.get(item.slug));
  return {
    catalog,
    products,
    bySlug,
    categories: catalog.categories,
    allProductCount: catalog.products.length,
    allPhotos,
    photoCount: products.reduce((n, product) => n + product.photos.length, 0),
    modelBytes: products.reduce((n, product) => n + product.model.bytes, 0),
    maxModelBytes: Math.max(...products.map((product) => product.model.bytes)),
    categoryImageCount: catalog.categories.filter((category) => category.image)
      .length,
    held: [...HELD_SLUGS].filter((slug) => bySlug.has(slug)),
  };
}

function printDryRun(manifest) {
  console.log(
    JSON.stringify(
      {
        mode: "dry-run; no Wix requests made",
        currency: manifest.catalog.currency,
        catalogProducts: manifest.allProductCount,
        productsToImport: manifest.products.length,
        productPhotosToImport: manifest.photoCount,
        categories: manifest.categories.length,
        categoryImages: manifest.categoryImageCount,
        modelsToImport: manifest.products.length,
        modelBytes: manifest.modelBytes,
        maxModelBytes: manifest.maxModelBytes,
        heldForReplacement: manifest.held,
        slugs: manifest.products.map((product) => product.slug),
      },
      null,
      2,
    ),
  );
}

let siteId;
let token;
function session() {
  if (token) return { siteId, token };
  siteId = readJson(resolve(ROOT, "wix.config.json")).siteId;
  if (!siteId) throw new Error("wix.config.json has no siteId.");
  try {
    const output = execFileSync(
      resolve(ROOT, "node_modules/.bin/wix"),
      ["token", "--site", siteId],
      {
        encoding: "utf8",
        cwd: ROOT,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    token = output.match(/[A-Za-z0-9._-]{40,}/)?.[0];
  } catch {
    throw new Error(
      "Could not get Wix site token. Run `pnpm exec wix login`; token output is hidden.",
    );
  }
  if (!token)
    throw new Error("Wix CLI returned no site token; token output is hidden.");
  return { siteId, token };
}

async function wix(
  method,
  path,
  body,
  { apiKey = false, allow404 = false } = {},
) {
  const current = session();
  let response;
  try {
    response = await fetch(`https://www.wixapis.com${path}`, {
      method,
      headers: {
        Authorization: apiKey
          ? process.env.WIX_API_KEY
          : `Bearer ${current.token}`,
        "wix-site-id": current.siteId,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    throw new Error(`${method} ${path}: ${error.cause?.code ?? error.message}`);
  }
  const json = await response.json().catch(() => ({}));
  if (allow404 && response.status === 404) return { response, json };
  if (!response.ok)
    throw new Error(`${method} ${path}: ${apiError(response.status, json)}`);
  return { response, json };
}

async function ensureStores() {
  if (!process.env.WIX_API_KEY) throw new Error("WIX_API_KEY is not set.");
  const { json } = await wix(
    "GET",
    "/apps-installer-service/v1/app-instances",
    undefined,
    { apiKey: true },
  );
  if ((json.appInstances ?? []).some((app) => app.appDefId === STORES_APP_ID))
    return;
  const current = session();
  const { json: installed } = await wix(
    "POST",
    "/apps-installer-service/v1/app-instance/install",
    {
      tenant: { tenantType: "SITE", id: current.siteId },
      appInstance: { appDefId: STORES_APP_ID },
    },
    { apiKey: true },
  );
  if (installed.appInstance?.appDefId !== STORES_APP_ID)
    throw new Error("Wix Stores install was not confirmed.");
  console.log("Wix Stores installed.");
}

async function verifyCurrencyAndCollection(currency) {
  const { json: properties } = await wix(
    "GET",
    "/site-properties/v4/properties?fields.paths=paymentCurrency",
  );
  if (properties.properties?.paymentCurrency !== currency)
    throw new Error(
      `Site currency is ${properties.properties?.paymentCurrency ?? "unknown"}; expected ${currency}. No prices were written.`,
    );
  const { response, json } = await wix(
    "GET",
    `/wix-data/v2/collections/${COLLECTION}`,
    undefined,
    { allow404: true },
  );
  if (response.status === 404)
    throw new Error(
      `${COLLECTION} is missing; the importer will not change its schema.`,
    );
  const expected = new Map([
    ["title", "TEXT"],
    ["productId", "TEXT"],
    ["modelUrl", "URL"],
    ["modelFileId", "TEXT"],
    ["modelBytes", "NUMBER"],
    ["madeFrom", "TEXT"],
    ["parts", "ARRAY"],
    ["presets", "ARRAY"],
  ]);
  const fields = new Map(
    (json.collection?.fields ?? []).map((field) => [field.key, field.type]),
  );
  const wrong = [...expected]
    .filter(([key, type]) => fields.get(key) !== type)
    .map(([key, type]) => `${key}:${type}`);
  if (wrong.length)
    throw new Error(
      `${COLLECTION} schema mismatch (${wrong.join(", ")}); no schema changes were made.`,
    );
  if (json.collection.permissions?.read !== "ANYONE")
    throw new Error(
      `${COLLECTION} is not public-readable; no permission changes were made.`,
    );
}

async function queryCategories() {
  const { json } = await wix("POST", "/categories/v1/categories/query", {
    query: { cursorPaging: { limit: 1000 } },
    returnNonVisibleCategories: true,
    treeReference: TREE,
  });
  return json.categories ?? [];
}

const readFields = [
  "PLAIN_DESCRIPTION",
  "VARIANT_OPTION_CHOICE_NAMES",
  "INFO_SECTION",
  "INFO_SECTION_PLAIN_DESCRIPTION",
  "MEDIA_ITEMS_INFO",
  "PRODUCT_CHOICES_MEDIA_REFERENCES",
  "DIRECT_CATEGORIES_INFO",
]
  .map((field) => `fields=${encodeURIComponent(field)}`)
  .join("&");

async function getProduct(slug) {
  const { response, json } = await wix(
    "GET",
    `/stores/v3/products/slug/${encodeURIComponent(slug)}?${readFields}`,
    undefined,
    { allow404: true },
  );
  if (response.status === 404) return null;
  if (!json.product) throw new Error(`${slug}: Wix returned no product.`);
  return json.product;
}

function verifyExistingProduct(current, seed) {
  if (current.name !== seed.name || current.slug !== seed.slug)
    throw new Error(
      `${seed.slug}: an unrelated product uses this slug; it was not overwritten.`,
    );
  const color = (current.options ?? []).find(
    (option) => option.optionRenderType === "SWATCH_CHOICES",
  );
  const size = (current.options ?? []).find(
    (option) => option.name === seed.options.sizeOptionName,
  );
  const choices = (option) =>
    (option?.choicesSettings?.choices ?? []).map((choice) => choice.name);
  if (
    seed.options.colors.some((item) => !choices(color).includes(item.name)) ||
    seed.options.sizes.some((item) => !choices(size).includes(item))
  ) {
    throw new Error(
      `${seed.slug}: existing product options are incomplete; it was left unchanged.`,
    );
  }
  if (
    (current.variantsInfo?.variants?.length ?? 0) !== seed.variants.length ||
    (current.media?.itemsInfo?.items?.length ?? 0) < seed.photos.length
  ) {
    throw new Error(
      `${seed.slug}: existing product is only partially imported; it was left unchanged.`,
    );
  }
}

function readState() {
  if (!existsSync(STATE_PATH)) return { files: {} };
  const state = readJson(STATE_PATH);
  if (!state.files || typeof state.files !== "object")
    throw new Error(".wix-media-map.json is malformed.");
  return state;
}

function writeState(state) {
  writeFileSync(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, {
    mode: 0o600,
  });
}

async function getMedia(fileId) {
  const { json } = await wix(
    "GET",
    `/site-media/v1/files/get-file-by-id?fileId=${encodeURIComponent(fileId)}`,
  );
  return json.file;
}

async function waitForMedia(fileId, expectedType) {
  for (let waited = 0; waited <= 120_000; waited += 2000) {
    const file = await getMedia(fileId);
    if (file.operationStatus === "READY") {
      if (file.mediaType !== expectedType)
        throw new Error(
          `${fileId}: media type ${file.mediaType}; expected ${expectedType}.`,
        );
      return file;
    }
    if (file.operationStatus === "FAILED")
      throw new Error(`${fileId}: Wix Media failed to process this asset.`);
    if (waited === 120_000) break;
    await sleep(2000);
  }
  throw new Error(`${fileId}: Wix Media was not ready after 120 seconds.`);
}

async function uploadAsset(
  state,
  { key, path, fileName, mimeType, mediaType },
) {
  const bytes = readFileSync(path);
  const digest = sha256(bytes);
  const previous = state.files[key];
  if (previous?.sha256 === digest && previous.fileId) {
    const { response } = await wix(
      "GET",
      `/site-media/v1/files/get-file-by-id?fileId=${encodeURIComponent(previous.fileId)}`,
      undefined,
      { allow404: true },
    );
    if (response.status !== 404) {
      const file = await waitForMedia(previous.fileId, mediaType);
      return { id: previous.fileId, file, bytes, sha256: digest };
    }
  }
  const { json } = await wix(
    "POST",
    "/site-media/v1/files/generate-upload-url",
    {
      mimeType,
      fileName,
      sizeInBytes: String(bytes.byteLength),
    },
  );
  if (!json.uploadUrl)
    throw new Error(`${key}: Wix did not return an upload URL.`);
  const uploadUrl = new URL(json.uploadUrl);
  uploadUrl.searchParams.set("filename", fileName);
  const put = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: bytes,
  });
  const uploaded = await put.json().catch(() => ({}));
  const fileId = uploaded.file?.id;
  if (!put.ok || !fileId)
    throw new Error(`${key}: upload failed with HTTP ${put.status}.`);
  state.files[key] = {
    fileId,
    sha256: digest,
    bytes: bytes.byteLength,
    fileName,
    mimeType,
  };
  writeState(state);
  const file = await waitForMedia(fileId, mediaType);
  return { id: fileId, file, bytes, sha256: digest };
}

async function uploadModel(state, product) {
  const asset = await uploadAsset(state, {
    key: `model:${product.slug}`,
    path: resolve(SEED, "products", product.slug, product.model.file),
    fileName: `kix-${product.slug}.glb`,
    mimeType: "model/gltf-binary",
    mediaType: "MODEL3D",
  });
  const modelInfo = asset.file.media?.model3d ?? {};
  const modelUrl = modelInfo.url || asset.file.url;
  const expires =
    modelInfo.urlExpirationDate ?? asset.file.urlExpirationDate ?? null;
  if (!modelUrl?.startsWith("https://static.wixstatic.com/") || expires)
    throw new Error(
      `${product.slug}: Wix did not return a permanent public model URL.`,
    );
  const served = await fetch(modelUrl, { headers: { Origin: CORS_ORIGIN } });
  const downloaded = Buffer.from(await served.arrayBuffer());
  const cors = served.headers.get("access-control-allow-origin");
  if (
    !served.ok ||
    !(cors === "*" || cors === CORS_ORIGIN) ||
    downloaded.byteLength !== asset.bytes.byteLength ||
    sha256(downloaded) !== asset.sha256
  ) {
    throw new Error(
      `${product.slug}: public model URL failed its CORS, size or SHA-256 check.`,
    );
  }
  return {
    fileId: asset.id,
    file: asset.file,
    modelUrl,
    bytes: asset.bytes.byteLength,
  };
}

async function uploadAllModels(manifest, state) {
  const models = new Map();
  for (const product of manifest.products) {
    const model = await uploadModel(state, product);
    models.set(product.slug, model);
    console.log(
      `3D first: ${product.slug} uploaded and verified (${model.bytes} bytes).`,
    );
  }
  return models;
}

function decodeHtml(html) {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function richContent(html, prefix) {
  const paragraphs = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => decodeHtml(match[1]))
    .filter(Boolean);
  if (!paragraphs.length) {
    const text = decodeHtml(html);
    if (text) paragraphs.push(text);
  }
  return {
    nodes: paragraphs.map((text, index) => ({
      type: "PARAGRAPH",
      id: `${prefix}-${index + 1}`,
      nodes: [{ type: "TEXT", textData: { text } }],
      paragraphData: { textStyle: { textAlignment: "AUTO" } },
    })),
    metadata: { version: 1 },
  };
}

function productBody(seed, photoIds) {
  const colors = seed.options.colors;
  const sizes = seed.options.sizes;
  const options = [
    {
      name: "Color",
      optionRenderType: "SWATCH_CHOICES",
      choicesSettings: {
        choices: colors.map((color) => ({
          choiceType: "ONE_COLOR",
          name: color.name,
          colorCode: color.hex,
          media: { items: [{ mediaId: photoIds.get(color.name) }] },
        })),
      },
    },
    {
      name: seed.options.sizeOptionName,
      optionRenderType: "TEXT_CHOICES",
      choicesSettings: {
        choices: sizes.map((size) => ({
          choiceType: "CHOICE_TEXT",
          name: size,
        })),
      },
    },
  ];
  const modifiers = (seed.customTextFields ?? []).map((field) => ({
    name: field.title,
    modifierRenderType: "FREE_TEXT",
    mandatory: field.required,
    freeTextSettings: {
      minCharCount: 0,
      maxCharCount: field.maxLength,
      title: field.title,
    },
  }));
  const variants = seed.variants.map((variant) => ({
    visible: true,
    choices: [
      {
        optionChoiceNames: {
          optionName: "Color",
          choiceName: variant.color,
          renderType: "SWATCH_CHOICES",
        },
      },
      {
        optionChoiceNames: {
          optionName: seed.options.sizeOptionName,
          choiceName: variant.size,
          renderType: "TEXT_CHOICES",
        },
      },
    ],
    price: {
      actualPrice: { amount: variant.price },
      ...(variant.compareAtPrice
        ? { compareAtPrice: { amount: variant.compareAtPrice } }
        : {}),
    },
    physicalProperties: {},
  }));
  const photos = [...seed.photos].sort(
    (a, b) => Number(b.main) - Number(a.main),
  );
  return {
    product: {
      name: seed.name,
      slug: seed.slug,
      productType: "PHYSICAL",
      visible: true,
      plainDescription: seed.descriptionHtml,
      physicalProperties: {},
      options,
      modifiers,
      variantsInfo: { variants },
      media: {
        itemsInfo: {
          items: photos.map((photo) => ({
            id: photoIds.get(photo.color),
            altText: photo.alt,
          })),
        },
      },
      infoSections: seed.infoSections.map((section) => ({
        uniqueName: `${seed.slug}-${section.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")}`,
        title: section.title,
        description: richContent(
          section.html,
          `${seed.slug}-${section.title.toLowerCase()}`,
        ),
      })),
    },
  };
}

function validateCategoryConflicts(manifest, existing) {
  const bySlug = new Map(existing.map((category) => [category.slug, category]));
  for (const seed of manifest.categories) {
    const current = bySlug.get(seed.slug);
    if (!current) continue;
    const expectedParent = seed.parent ? bySlug.get(seed.parent)?.id : null;
    if (
      current.name !== seed.name ||
      (seed.parent && !expectedParent) ||
      (current.parentCategory?.id ?? null) !== (expectedParent ?? null)
    ) {
      throw new Error(
        `${seed.slug}: an existing category conflicts with the export; no category was changed.`,
      );
    }
  }
}

async function createCategories(manifest, state, existing) {
  const categories = new Map(
    existing.map((category) => [category.slug, category]),
  );
  const pending = [...manifest.categories];
  while (pending.length) {
    const index = pending.findIndex(
      (category) => !category.parent || categories.has(category.parent),
    );
    if (index < 0)
      throw new Error("Category tree has a missing or cyclic parent.");
    const seed = pending.splice(index, 1)[0];
    if (categories.has(seed.slug)) continue;
    const parent = seed.parent ? categories.get(seed.parent) : null;
    const image = seed.image
      ? await uploadAsset(state, {
          key: `category:${seed.slug}`,
          path: resolve(SEED, seed.image),
          fileName: `kix-category-${seed.slug}-${basename(seed.image)}`,
          mimeType: "image/png",
          mediaType: "IMAGE",
        })
      : null;
    const body = {
      category: {
        name: seed.name,
        slug: seed.slug,
        visible: true,
        ...(parent ? { parentCategory: { id: parent.id } } : {}),
        // Category image creation accepts the complete Wix Media URL here; the API's `id` form
        // is reserved for GUIDs and Wix Media file IDs are media resource IDs, not GUIDs.
        ...(image
          ? { image: { url: image.file.url, altText: `${seed.name} sneakers` } }
          : {}),
      },
      treeReference: TREE,
    };
    const { json } = await wix("POST", "/categories/v1/categories", body);
    if (!json.category?.id)
      throw new Error(`${seed.slug}: Wix did not return a category ID.`);
    categories.set(seed.slug, json.category);
    console.log(`Category: ${seed.slug} created.`);
  }
  const all = await queryCategories();
  return new Map(all.map((category) => [category.slug, category]));
}

async function existingProducts(manifest) {
  const products = new Map();
  for (const seed of manifest.products) {
    const product = await getProduct(seed.slug);
    if (product) {
      verifyExistingProduct(product, seed);
      products.set(seed.slug, product);
      console.log(`Product: ${seed.slug} already complete; reusing.`);
    }
  }
  return products;
}

async function createProducts(manifest, state, existing) {
  const products = new Map(existing);
  for (const seed of manifest.products) {
    if (products.has(seed.slug)) continue;
    const photoIds = new Map();
    for (const photo of seed.photos) {
      const image = await uploadAsset(state, {
        key: `photo:${seed.slug}:${photo.file}`,
        path: resolve(SEED, "products", seed.slug, photo.file),
        fileName: `kix-${seed.slug}-${basename(photo.file)}`,
        mimeType: "image/png",
        mediaType: "IMAGE",
      });
      photoIds.set(photo.color, image.id);
    }
    const { json } = await wix(
      "POST",
      "/stores/v3/products",
      productBody(seed, photoIds),
    );
    if (!json.product?.id)
      throw new Error(`${seed.slug}: Wix did not return a product ID.`);
    const product = await getProduct(seed.slug);
    if (!product)
      throw new Error(`${seed.slug}: created product cannot be read by slug.`);
    products.set(seed.slug, product);
    console.log(
      `Product: ${seed.slug} created with ${seed.photos.length} photos and ${seed.variants.length} variants.`,
    );
  }
  return products;
}

async function categoryItems(categoryId) {
  const { json } = await wix(
    "POST",
    `/categories/v1/categories/${encodeURIComponent(categoryId)}/list-items`,
    {
      treeReference: TREE,
      includeItemsFromSubcategories: false,
      cursorPaging: { limit: 1000 },
    },
  );
  return json.items ?? [];
}

async function assignCategories(manifest, categories, products) {
  for (const seed of manifest.categories) {
    const category = categories.get(seed.slug);
    if (!category?.id) throw new Error(`${seed.slug}: no Wix category ID.`);
    const slugs = seed.products.filter((slug) => products.has(slug));
    if (!slugs.length) continue;
    const current = await categoryItems(category.id);
    const currentIds = new Set(current.map((item) => item.catalogItemId));
    const missing = slugs
      .map((slug) => products.get(slug))
      .filter((product) => !currentIds.has(product.id))
      .map((product) => ({ catalogItemId: product.id, appId: STORES_APP_ID }));
    if (missing.length) {
      const { json } = await wix(
        "POST",
        `/categories/v1/bulk/categories/${encodeURIComponent(category.id)}/add-items`,
        { items: missing, treeReference: TREE },
      );
      if (
        (json.bulkActionMetadata?.totalFailures ?? 0) > 0 ||
        (json.results ?? []).some((row) => row.itemMetadata?.success === false)
      ) {
        throw new Error(`${seed.slug}: Wix failed to assign product records.`);
      }
    }
    const unrelated = current.some(
      (item) =>
        !slugs.some((slug) => products.get(slug)?.id === item.catalogItemId),
    );
    if (!unrelated) {
      await wix(
        "POST",
        `/categories/v1/categories/${encodeURIComponent(category.id)}/set-arranged-items`,
        {
          items: slugs.map((slug) => ({
            catalogItemId: products.get(slug).id,
            appId: STORES_APP_ID,
          })),
          treeReference: TREE,
        },
      );
    }
  }
}

function colorChoiceIds(product) {
  const option = (product.options ?? []).find(
    (entry) => entry.optionRenderType === "SWATCH_CHOICES",
  );
  return new Map(
    (option?.choicesSettings?.choices ?? [])
      .filter((choice) => choice.choiceId && choice.name)
      .map((choice) => [choice.name, choice.choiceId]),
  );
}

async function saveModelRow(state, seed, product, uploadedModels) {
  const choices = colorChoiceIds(product);
  const presets = seed.model.colorPresets.map((preset) => {
    const choiceId = choices.get(preset.color);
    if (!choiceId)
      throw new Error(
        `${seed.slug}: Wix color choice ID missing for ${preset.color}.`,
      );
    return { choiceId, zones: preset.zones };
  });
  const model =
    uploadedModels.get(seed.slug) ?? (await uploadModel(state, seed));
  const data = {
    _id: product.id,
    title: seed.name,
    productId: product.id,
    modelUrl: model.modelUrl,
    modelFileId: model.fileId,
    modelBytes: model.bytes,
    madeFrom: seed.model.madeFromColor,
    parts: seed.model.parts.map((part) => ({
      node: part.mesh,
      zone: part.zone,
    })),
    presets,
  };
  const { json } = await wix("POST", "/wix-data/v2/bulk/items/save", {
    dataCollectionId: COLLECTION,
    dataItems: [{ id: product.id, data }],
  });
  if (!json.results?.[0]?.itemMetadata?.success)
    throw new Error(`${seed.slug}: ProductModels write failed.`);
  const { json: readBack } = await wix(
    "GET",
    `/wix-data/v2/items/${encodeURIComponent(product.id)}?dataCollectionId=${COLLECTION}`,
  );
  const saved = readBack.dataItem?.data;
  if (
    saved?.modelUrl !== model.modelUrl ||
    saved?.parts?.length !== data.parts.length ||
    saved?.presets?.length !== data.presets.length
  ) {
    throw new Error(`${seed.slug}: ProductModels read-back failed.`);
  }
  console.log(`3D mapping: ${seed.slug} attached and CMS row verified.`);
}

async function apply(manifest) {
  loadSecrets();
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 24 || (major === 24 && minor < 18))
    throw new Error(
      `Node ${process.versions.node} is too old; Wix CLI needs 24.18 or newer.`,
    );
  await ensureStores();
  await verifyCurrencyAndCollection(manifest.catalog.currency);

  // Preflight every conflict before uploading any asset or creating catalog records.
  const existingCategoryRecords = await queryCategories();
  validateCategoryConflicts(manifest, existingCategoryRecords);
  const existing = await existingProducts(manifest);
  console.log(
    `Preflight passed: ${existing.size} of ${manifest.products.length} eligible products already exist.`,
  );

  const state = readState();
  const models = await uploadAllModels(manifest, state);
  console.log(
    `3D first phase complete: ${models.size} models ready in Wix Media.`,
  );
  const categories = await createCategories(
    manifest,
    state,
    existingCategoryRecords,
  );
  const products = await createProducts(manifest, state, existing);
  await assignCategories(manifest, categories, products);
  for (const seed of manifest.products)
    await saveModelRow(state, seed, products.get(seed.slug), models);

  console.log(
    JSON.stringify(
      {
        mode: "apply complete",
        currency: manifest.catalog.currency,
        storesInstalled: true,
        products: products.size,
        productPhotos: manifest.photoCount,
        categories: manifest.categories.length,
        categoryImages: manifest.categoryImageCount,
        models: models.size,
        heldForReplacement: manifest.held,
      },
      null,
      2,
    ),
  );
}

const mode = process.argv[2];
if (!new Set(["--dry-run", "--apply"]).has(mode) || process.argv.length > 3) {
  console.error(
    "Usage: pnpm exec node --env-file=.env.local scripts/catalog/import-kix-catalog.mjs --dry-run | --apply",
  );
  process.exitCode = 2;
} else {
  try {
    const manifest = inspectExport();
    if (mode === "--dry-run") printDryRun(manifest);
    else await apply(manifest);
  } catch (error) {
    console.error(`Catalog import stopped: ${error.message}`);
    process.exitCode = 1;
  }
}
