// Set inventory quantity for all Kix catalog variants in Wix Stores.
//
//   pnpm catalog:inventory        (sets quantity to 2)
//   pnpm catalog:inventory 10     (sets quantity to 10)
//   pnpm catalog:inventory 0      (marks all out of stock)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const rawArg = process.argv[2];
const quantity = rawArg === undefined ? 2 : Number(rawArg);

if (!Number.isInteger(quantity) || quantity < 0) {
  throw new Error(
    `Invalid quantity "${rawArg}". Expected a non-negative integer.`,
  );
}

const siteId = JSON.parse(
  readFileSync(resolve(ROOT, "wix.config.json"), "utf8"),
).siteId;
if (!siteId) throw new Error("wix.config.json has no siteId.");

const out = execFileSync(
  resolve(ROOT, "node_modules/.bin/wix"),
  ["token", "--site", siteId],
  {
    encoding: "utf8",
    cwd: ROOT,
    stdio: ["ignore", "pipe", "ignore"],
  },
);
const token = out.match(/[A-Za-z0-9._-]{40,}/)?.[0];
if (!token)
  throw new Error(
    "Could not retrieve Wix CLI site token. Run `pnpm exec wix login`.",
  );

const api = async (method, path, body) => {
  const res = await fetch(`https://wixapis.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "wix-site-id": siteId,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(
      `${method} ${path} (${res.status}): ${JSON.stringify(json)}`,
    );
  return json;
};

const { products = [] } = await api("POST", "/stores/v3/products/query", {
  query: { paging: { limit: 100 } },
});
const kix = products.filter((p) => p.slug?.startsWith("kix-"));

const { inventoryItems = [] } = await api(
  "POST",
  "/stores/v3/inventory-items/query",
  {
    query: { paging: { limit: 500 } },
  },
);
const byVariant = new Map(inventoryItems.map((i) => [i.variantId, i]));

let updated = 0;
for (const p of kix) {
  const { product } = await api("GET", `/stores/v3/products/${p.id}`);
  for (const v of product.variantsInfo?.variants ?? []) {
    const existing = byVariant.get(v.id);
    if (existing) {
      await api("PATCH", `/stores/v3/inventory-items/${existing.id}`, {
        inventoryItem: {
          revision: existing.revision,
          trackQuantity: true,
          quantity,
        },
      });
    } else {
      await api("POST", "/stores/v3/inventory-items", {
        inventoryItem: {
          productId: p.id,
          variantId: v.id,
          trackQuantity: true,
          quantity,
        },
      });
    }
    updated++;
  }
}

console.log(
  `Updated ${updated} variants across ${kix.length} Kix products to quantity: ${quantity}`,
);
