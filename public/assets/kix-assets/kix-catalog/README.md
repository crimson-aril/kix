# Kix catalog export

The 12 Kix sneakers as they are on the live Kix store on 2026-11-04: product data, every product photo, the optimized 3D models and the color data that recolors them. Use it to set up the same products on a new Wix store.

Everything here comes from Wix (Stores, Media, the `ProductModels` CMS collection), so it matches what shoppers see. Wix IDs are left out: they belong to the old site, and a new site makes its own.

## What's inside

```
kix-catalog/
├── README.md                 this file
├── catalog.json              all 12 products at a glance, and the category tree
├── categories/               the 5 sport category images (basketball, lifestyle, running, skate, training)
└── products/
    └── <slug>/               one folder per sneaker, named by its URL slug
        ├── product.json      everything needed to recreate the product
        ├── model.glb         the optimized 3D model the live site serves (under 5 MB)
        └── photos/
            └── <color>.png   one 1024×1024 photo per colorway, named after the color
```

## The products

| Product | Price | Colors | Sizes | Model |
|---|---|---|---|---|
| Kix Circuit Trainer | $99 | Cloud White · Coral Glow | 10 | 1.77 MB |
| Kix Court 1 Retro | $229 | Team Red / White · Black / Sail | 10 | 2.17 MB |
| Kix Drill TR | $109 | Black / Blaze · Stone | 10 | 3.42 MB |
| Kix Meridian Premium | $159 | Sail / Black · White / Sage | 10 | 2.23 MB |
| Kix Mini Court | $69 | Royal Purple · Sky Blue | 7 (kids) | 1.89 MB |
| Kix Nightshift High | $189 | Black / White · Black / Crimson | 10 | 1.90 MB |
| Kix Orbit High | $119 | Grape / Teal · Petal Pink | 10 | 1.94 MB |
| Kix Pacer 2 | $149 | Graphite / Volt · Ocean Blue | 10 | 4.53 MB |
| Kix Sandlot Suede | $119 | Wheat · Mocha | 10 | 2.21 MB |
| Kix Strap High LX | $179 | Berry / Pink Foam · Burgundy / Sail | 10 | 1.92 MB |
| Kix Summit High | $139 | Forest / Gum · Navy / Gum | 10 | 2.99 MB |
| Kix Tempo Run | $139 | Silver / Sky · Lavender Mist | 10 | 1.93 MB |

All prices are USD, one price per product (every size and color costs the same), stock untracked.

## Categories

`catalog.json → categories` lists each one with its parent, image and products.

- **Top level:** Men, Women, Kids, Sports.
- **Under Sports:** Lifestyle, Running, Basketball, Skate, Training, each with an image in `categories/`.
- **Curated lists:** New Arrivals (Court 1 Retro, Strap High LX, Summit High) and Popular (Meridian Premium, Nightshift High, Orbit High, Sandlot Suede).

Wix's automatic "All Products" category is left out: the new store makes its own.

## product.json fields

| Field | What it holds |
|---|---|
| `name`, `slug`, `productType` | Product name, URL slug, `PHYSICAL` |
| `price` | `{ amount, currency }` |
| `descriptionHtml` | The description, as simple HTML paragraphs |
| `categories` | Category slugs (see `catalog.json`) |
| `options.colors[]` | Each color's `name`, swatch `hex`, and its photo file(s) |
| `options.sizes[]`, `options.sizeOptionName` | Size choices, in order, and the option's name ("Size") |
| `customTextFields[]` | The optional "Design code" text field shoppers' saved designs fill in (max 20 characters) |
| `infoSections[]` | Features, Materials and Care, as `{ title, html }` |
| `photos[]` | Each photo's file, color, alt text, size, and which one is the main image |
| `variants[]` | Every color × size combination with its price and stock |
| `model` | The 3D model: see below |

### model

| Field | What it holds |
|---|---|
| `file`, `bytes` | `model.glb` and its size |
| `madeFromColor` | The colorway the model was made from in Tripo Studio. Its own colors match this one |
| `rotateYDegrees` | Turn to apply so the shoe faces the viewer's default angle |
| `zones` | Which recolorable zones it has: `upper`, `sole`, `laces`, `accent` |
| `parts[]` | Each mesh in the GLB (`tripo_part_N`), the zone it belongs to, and a readable label |
| `colorPresets[]` | For each color option, the hex color of each zone, so the 3D shoe matches the photo |

The models already have neutral shading baked in, so a preset color shows true on screen. They were shrunk with glTF Transform and need no Draco decoder.

## Setting these products up on a new Wix site

1. **Categories.** Create the categories in Wix Stores with the same slugs and nesting. Upload the 5 images from `categories/`.
2. **Products.** For each folder, create the product from `product.json`: name, slug, price, description, a Color option with each color's `hex` as its swatch, a Size option with `sizes` in order, the optional "Design code" text field, and the Features, Materials and Care info sections. Give each section a name unique to the product (for example `kix-pacer-2-features`), because Wix shares info sections that have the same name.
3. **Photos.** Upload `photos/` to the product, put the `main: true` photo first, and link each photo to its color.
4. **3D models.** Upload each `model.glb` to Wix Media, then copy its file URL.
5. **Model data.** If the new site uses the same 3D viewer, create a CMS collection like `ProductModels`, with one row per product:
   - row ID: the new product's ID;
   - `modelUrl`: the Media URL from step 4;
   - `parts`: from `model.parts`, keeping `node` (the `mesh` value) and `zone`;
   - `presets`: from `model.colorPresets`, with each `color` name replaced by that color choice's new `choiceId`.

## Known limits

- **Placeholder photos.** These 6 photos were generated by Wix AI and need replacing before real use:
  - Nightshift High (both photos are low-tops, and they show two different shoes);
  - Drill TR (two different shoes);
  - Court 1 Retro (the panel layout is close to a real brand's high-top).

  Orbit High, Sandlot Suede, Tempo Run and Pacer 2 were borderline on whether both photos show the same shoe.
- **Fewer zones on some models.** Only Circuit Trainer, Court 1 Retro and Meridian Premium have laces. Nightshift High has only upper and sole. Black / Crimson, Graphite / Volt and Grape / Teal show without their accent color in 3D, because it sits on parts that can't be recolored separately.
- **Made-up brand.** Kix, its product names and descriptions are fictional. Prices are placeholders. Stock levels, reviews and ratings were never part of the data.
- **Model size.** Pacer 2 (4.53 MB) is close to the 5 MB limit the old site set for models.
