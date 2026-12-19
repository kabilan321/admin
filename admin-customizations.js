/**
 * Ecozynth changes to the Medusa admin dashboard.
 *
 * Only used while the admin is being built (`medusa build` / `medusa develop`):
 * medusa-config.js requires this file from inside `admin.vite`, so the
 * production server never loads it.
 *
 *  1. Tab title "Ecozynth Admin" and light theme by default.
 *  2. Ecozynth logo instead of the Medusa logo (login, reset, invite).
 *  3. "Create product" form (Products → Create; the Aqua / Solar pages have
 *     their own simpler "Add product" form):
 *     - step 1: Medusa's "product with variants" section removed; Medusa's
 *       long "Description" replaced by "Short description" (the website
 *       shows only the short one).
 *     - step 2: only Categories and one Price. Shipping profile and sales
 *       channel are filled in automatically. The category decides whether
 *       the product is Aqua or Solar.
 *     - step 3 (variants grid): only Title, "In stock" and the INR price.
 *     Aqua / Solar custom fields are filled in on the product page.
 *  4. Medusa's long "Description" also removed from the product page's
 *     "Edit" drawer and General section; Metadata, JSON, Options, Variants and
 *     Attributes boxes hidden there (price and stock are edited in the
 *     "Price & Stock" widget instead).
 *     Products list: "Categories" column instead of "Collection".
 *     Main menu: "Aqua", "Solar" and "Custom fields" right below Products.
 *  5. No "(Optional)" text next to field labels anywhere in the admin. The
 *     fields stay optional; only the label text is hidden.
 *
 * Patches 2 to 5 edit Medusa's dashboard source by exact text match. If a
 * Medusa upgrade changes that source, the patch is skipped with a warning and
 * the build still succeeds; the admin just shows Medusa's original version.
 */
const fs = require("fs");
const path = require("path");

const ADMIN_TITLE = "Ecozynth Admin";

/** Product fields of the create form (saved to the product's metadata). */
const SHORT_DESCRIPTION = ["short_description", "Short description"];
// Fixed extra text fields on step 1 of "Create product". Empty: Ecozynth's
// product fields depend on Aqua / Solar and are managed under "Custom fields"
// (filled in on the product page, or in the Aqua / Solar "Add product" form).
const DETAIL_FIELDS = [];

/** Sizes offered on step 2 of "Create product" (none for Ecozynth), and the price currency. */
const SIZES = [];
const CURRENCY = "inr";

// 1. Title and theme ---------------------------------------------------------
// The theme default only applies until someone picks a theme in the user menu
// (Medusa stores that choice under "medusa_admin_theme").
const brandingHead = `
    <title>${ADMIN_TITLE}</title>
    <script>
      (function () {
        try {
          if (!localStorage.getItem("medusa_admin_theme")) {
            localStorage.setItem("medusa_admin_theme", "light");
          }
        } catch (e) {}
        try {
          var native = Object.getOwnPropertyDescriptor(Document.prototype, "title");
          Object.defineProperty(document, "title", {
            configurable: true,
            get: function () { return native.get.call(this); },
            set: function () { native.set.call(this, ${JSON.stringify(ADMIN_TITLE)}); },
          });
        } catch (e) {}
      })();
    </script>`;

// 2. Logo and browser-tab icon -------------------------------------------------
function pngDataUri(file) {
  return `data:image/png;base64,${fs.readFileSync(path.join(__dirname, file)).toString("base64")}`;
}
let logoDataUri;
function getLogoDataUri() {
  if (!logoDataUri) logoDataUri = pngDataUri("src/admin/assets/ecozynth-logo.png");
  return logoDataUri;
}
// Medusa's index.html has an empty placeholder icon; swap in the Ecozynth mark
const PLACEHOLDER_FAVICON = /<link rel="icon" href="data:," data-placeholder-favicon\s*\/?>/;
function faviconTag() {
  return `<link rel="icon" type="image/png" href="${pngDataUri("src/admin/assets/ecozynth-icon.png")}" />`;
}

const AVATAR_BOX = "function AvatarBox({ checked }) {";

function patchLogo(code) {
  return code.replace(
    AVATAR_BOX,
    `function AvatarBox() {
  return jsx("img", {
    src: ${JSON.stringify(getLogoDataUri())},
    alt: "Ecozynth",
    style: { width: 200, maxWidth: "100%", height: "auto", marginBottom: 20 }
  });
}
function MedusaAvatarBox({ checked }) {`
  );
}

// 3. Create product form -----------------------------------------------------
const CREATE_FORM_MARKER = "var ProductCreateGeneralSection = (";
// Medusa's long Description field is replaced by our Short description
// (the website shows only the short one)
const DESCRIPTION_FIELD =
  /\/\* @__PURE__ \*\/ jsx\(\s*Form\.Field,\s*\{\s*control: form\.control,\s*name: "description",[\s\S]*?products\.fields\.description\.placeholder"\)\s*\}\s*\)\s*\}\)\s*\]\s*\}\);\s*\}\s*\}\s*\)/;
// The other fields go after it, at the end of the General section
const GENERAL_SECTION_END =
  /\)\s*\]\s*\}\);\s*\};(\s*\/\/ src\/routes\/products\/product-create\/components\/product-create-details-form\/components\/product-create-details-media-section)/;
// Add the typed values to the request that creates the product
const NORMALIZE_CALL = /normalizeProductFormValues\(\{(\s*\.\.\.payload,)/;
// Step 1: remove Medusa's "product with variants" section (sizes are on step 2)
const VARIANTS_SECTION =
  /\/\* @__PURE__ \*\/ jsx\d*\(Divider, \{\}\),\s*\/\* @__PURE__ \*\/ jsx\d*\(ProductCreateVariantsSection, \{ form \}\)/;
// Step 2: replace Medusa's Organize section with Categories + Sizes + Price
const ORGANIZE_SECTION = /jsx\d*\(ProductCreateOrganizationSection, \{ form \}\)/;

const createFormHelpers = `
// --- Ecozynth: extra product fields (see admin-customizations.js) ---
var ECOZYNTH_SHORT_DESCRIPTION = ${JSON.stringify(SHORT_DESCRIPTION)};
var ECOZYNTH_DETAIL_FIELDS = ${JSON.stringify(DETAIL_FIELDS)};
function EcozynthTextField({ form, name, label, multiline }) {
  return jsx(Form.Field, {
    control: form.control,
    name: "ecozynth_meta." + name,
    render: ({ field }) => jsxs(Form.Item, { children: [
      jsx(Form.Label, { children: label }),
      jsx(Form.Control, { children: jsx(multiline ? Textarea : Input, { ...field, value: field.value ?? "" }) })
    ] })
  });
}
function EcozynthShortDescription({ form }) {
  return jsx(EcozynthTextField, { form, name: ECOZYNTH_SHORT_DESCRIPTION[0], label: ECOZYNTH_SHORT_DESCRIPTION[1], multiline: true });
}
function EcozynthDetailFields({ form }) {
  if (!ECOZYNTH_DETAIL_FIELDS.length) return null;
  return jsx("div", {
    className: "grid grid-cols-1 gap-4 md:grid-cols-2",
    children: ECOZYNTH_DETAIL_FIELDS.map(([name, label]) => jsx(EcozynthTextField, { form, name, label }, name))
  });
}
// Step 2 hides Shipping profile and Sales channels. Sales channels already
// default to the store's default channel; give the shipping profile the
// store's default too, otherwise the product could not be shipped.
function EcozynthShippingProfileDefault({ form }) {
  useEffect(() => {
    if (form.getValues("shipping_profile_id")) return;
    let cancelled = false;
    sdk.admin.shippingProfile.list({ limit: 100 }).then(({ shipping_profiles }) => {
      if (cancelled || form.getValues("shipping_profile_id")) return;
      const profile = shipping_profiles.find((p) => p.type === "default") || shipping_profiles[0];
      if (profile) form.setValue("shipping_profile_id", profile.id);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [form]);
  return null;
}
var ECOZYNTH_SIZES = ${JSON.stringify(SIZES)};
var ECOZYNTH_CURRENCY = ${JSON.stringify(CURRENCY)};
function ecozynthSetPrice(variant, price) {
  const prices = { ...(variant.prices || {}) };
  if (price === "" || price === undefined || price === null) delete prices[ECOZYNTH_CURRENCY];
  else prices[ECOZYNTH_CURRENCY] = price;
  return { ...variant, prices };
}
// Turn the ticked sizes into Medusa's "Size" option with one variant per size.
// No sizes ticked = Medusa's normal single default variant.
// priceForAll: set this price on every size; otherwise only on newly added sizes,
// so prices changed per size on the last step are kept.
function ecozynthApplySizes(form, sizes, price, priceForAll) {
  const previous = form.getValues("variants") || [];
  const priced = (variant, isNew) => (priceForAll || isNew ? ecozynthSetPrice(variant, price) : variant);
  if (!sizes.length) {
    const old = previous.find((v) => v.is_default);
    form.setValue("enable_variants", false);
    form.setValue("options", [{ title: "Default option", values: ["Default option value"] }]);
    form.setValue("variants", decorateVariantsWithDefaultValues([priced({
      inventory: [{ inventory_item_id: "", required_quantity: "" }],
      ...(old || {}),
      title: "Default variant",
      should_create: true,
      variant_rank: 0,
      options: { "Default option": "Default option value" },
      is_default: true
    }, !old)]));
    return;
  }
  form.setValue("enable_variants", true);
  form.setValue("options", [{ title: "Size", values: sizes }]);
  form.setValue("variants", decorateVariantsWithDefaultValues(sizes.map((size, index) => {
    const old = previous.find((v) => v.options && v.options.Size === size);
    return priced({
      inventory: [{ inventory_item_id: "", required_quantity: "" }],
      ...(old || {}),
      title: size,
      options: { Size: size },
      should_create: true,
      variant_rank: index,
      is_default: false
    }, !old);
  })));
}
function EcozynthOrganizeSection({ form }) {
  const enabled = useWatch({ control: form.control, name: "enable_variants" });
  const options = useWatch({ control: form.control, name: "options" }) || [];
  const price = useWatch({ control: form.control, name: "ecozynth_price" }) ?? "";
  const sizeOption = enabled ? options.find((o) => o.title === "Size") : null;
  const selected = sizeOption ? sizeOption.values : [];
  const toggleSize = (size, checked) => ecozynthApplySizes(
    form,
    ECOZYNTH_SIZES.filter((s) => (s === size ? checked : selected.includes(s))),
    price,
    false
  );
  const changePrice = (value) => {
    form.setValue("ecozynth_price", value);
    ecozynthApplySizes(form, selected, value, true);
  };
  const hint = (text) => jsx("span", { className: "txt-small text-ui-fg-subtle", children: text });
  return jsxs("div", { className: "flex flex-col gap-y-8", children: [
    jsx(Heading, { level: "h2", children: "Organize" }),
    jsx(Form.Field, {
      control: form.control,
      name: "categories",
      render: ({ field }) => jsxs(Form.Item, { children: [
        jsx(Form.Label, { children: "Categories" }),
        jsx(Form.Control, { children: jsx(CategoryCombobox, { ...field }) }),
        hint("Pick a category under Aqua or Solar: it decides which shop page the product appears on."),
        jsx(Form.ErrorMessage, {})
      ] })
    }),
    ECOZYNTH_SIZES.length === 0 ? null : jsxs("div", { className: "flex flex-col gap-y-3", children: [
      jsx(Label, { size: "small", weight: "plus", children: "Sizes" }),
      jsx("div", {
        role: "group",
        "aria-label": "Sizes",
        style: { display: "flex", flexWrap: "wrap", gap: 10 },
        children: ECOZYNTH_SIZES.map((size) => {
          const on = selected.includes(size);
          return jsx(Button, {
            type: "button",
            size: "large",
            variant: on ? "primary" : "secondary",
            "aria-pressed": on,
            style: { minWidth: 64, justifyContent: "center" },
            onClick: () => toggleSize(size, !on),
            children: size
          }, size);
        })
      }),
      hint(
        selected.length
          ? selected.length + (selected.length === 1 ? " size" : " sizes") + " selected: " + selected.join(", ") + ". Click a size again to remove it."
          : "Click the sizes this product comes in. Customers pick one on the website. Leave all unselected for a product without sizes."
      )
    ] }),
    jsxs("div", { className: "flex flex-col gap-y-2", children: [
      jsx(Label, { htmlFor: "ecozynth-price", size: "small", weight: "plus", children: "Price (INR)" }),
      jsx(Input, {
        id: "ecozynth-price",
        type: "number",
        min: 0,
        step: "any",
        placeholder: "3990",
        value: price,
        onChange: (e) => changePrice(e.target.value)
      }),
      hint(ECOZYNTH_SIZES.length
        ? "Used for every size. You can still change the price of a single size on the last step."
        : "Price including GST. You can still change it on the last step.")
    ] })
  ] });
}
function ecozynthWithMetadata(form, normalize) {
  return (values) => {
    let product = normalize(values);
    const typed = form.getValues("ecozynth_meta") || {};
    const metadata = {};
    for (const key of Object.keys(typed)) {
      const value = typeof typed[key] === "string" ? typed[key].trim() : "";
      if (value) metadata[key] = value;
    }
    if (Object.keys(metadata).length) product = { ...product, metadata };

    // "In stock" column (last step): sizes with a number get stock tracking;
    // the backend sets the numbers once the product exists
    // (src/workflows/hooks/product-stock.ts). Empty = not tracked.
    const stock = (form.getValues("variants") || [])
      .filter((v) => v.should_create && v.ecozynth_stock !== undefined && v.ecozynth_stock !== null && v.ecozynth_stock !== "")
      .map((v) => ({ title: v.title, quantity: Math.floor(Number(v.ecozynth_stock)) }))
      .filter((s) => Number.isFinite(s.quantity) && s.quantity >= 0);
    if (stock.length) {
      const titles = new Set(stock.map((s) => s.title));
      product = {
        ...product,
        variants: (product.variants || []).map((v) => (titles.has(v.title) ? { ...v, manage_inventory: true } : v)),
        additional_data: { ...(product.additional_data || {}), ecozynth_stock: stock }
      };
    }
    return product;
  };
}
`;

function patchCreateForm(code) {
  const anchors = [DESCRIPTION_FIELD, GENERAL_SECTION_END, NORMALIZE_CALL, VARIANTS_SECTION, ORGANIZE_SECTION];
  if (!anchors.every((re) => re.test(code))) {
    return null;
  }
  return (
    code
      .replace(DESCRIPTION_FIELD, "jsx(EcozynthShortDescription, { form })")
      .replace(
        GENERAL_SECTION_END,
        `),\n    jsx(EcozynthDetailFields, { form }),\n    jsx(EcozynthShippingProfileDefault, { form })\n  ] });\n};$1`
      )
      .replace(NORMALIZE_CALL, `ecozynthWithMetadata(form, normalizeProductFormValues)({$1`)
      .replace(VARIANTS_SECTION, "null")
      .replace(ORGANIZE_SECTION, "jsx(EcozynthOrganizeSection, { form })") +
    createFormHelpers
  );
}

// 4. No long Description elsewhere ------------------------------------------
// The product page's "Edit" drawer and its General section show Medusa's long
// description; remove both (the Short description is in "Product details").
const EDIT_FORM_MARKER = "var EditProductForm = (";
const EDIT_DESCRIPTION_FIELD =
  /\/\* @__PURE__ \*\/ jsx\(\s*Form\.Field,\s*\{\s*control: form\.control,\s*name: "description",[\s\S]*?jsx\(Form\.ErrorMessage, \{\}\)\s*\]\s*\}\);\s*\}\s*\}\s*\)/;
const DETAIL_DESCRIPTION_MARKER = 'title: t("fields.description"), value: product.description';
const DETAIL_DESCRIPTION_ROW =
  /\/\* @__PURE__ \*\/ jsx\d*\(SectionRow, \{ title: t\("fields\.description"\), value: product\.description \}\),/;

// Last step of "Create product" (variants grid): only Title, "In stock" and the
// INR price. SKU, option, inventory and region-price columns are removed.
const VARIANTS_GRID_MARKER = "var ProductCreateVariantsForm = (";
const VARIANTS_GRID_COLUMNS = /columnHelper(\d*)\.column\(\{\s*id: "options",[\s\S]*?(?=\.\.\.createDataGridPriceColumns\(\{)/;
const VARIANTS_GRID_TITLE = /columnHelper\d*\.column\(\{\s*id: "title",[\s\S]*?(jsx\d*)\(DataGrid\.TextCell, \{ context \}\);\s*\}\s*\}\),/;
const VARIANTS_GRID_REGION_PRICES = /(\.\.\.createDataGridPriceColumns\(\{\s*currencies,\s*)regions,/;

// Typing a price in one row fills the same price into the other sizes that
// don't have one yet (each size can still be changed on its own)
const VARIANTS_GRID_COMPONENT = /(var ProductCreateVariantsForm = \(\{[^)]*\}\) => \{)/;
const variantsGridHelpers = `
// --- Ecozynth: price auto-fill in the variants grid (see admin-customizations.js) ---
function ecozynthUsePriceAutofill(form) {
  const variants = useWatch({ control: form.control, name: "variants" }) || [];
  useEffect(() => {
    const empty = (p) => p === undefined || p === null || p === "";
    const rows = variants.map((v, i) => ({ v, i })).filter(({ v }) => v && v.should_create);
    const first = rows.map(({ v }) => v.prices && v.prices.inr).find((p) => !empty(p));
    if (empty(first)) return;
    rows.forEach(({ v, i }) => {
      if (empty(v.prices && v.prices.inr)) form.setValue(\`variants.\${i}.prices.inr\`, first);
    });
  }, [variants, form]);
}
`;

function patchVariantsGrid(code) {
  const block = code.match(VARIANTS_GRID_COLUMNS);
  const title = block && block[0].match(VARIANTS_GRID_TITLE);
  if (!block || !title || !VARIANTS_GRID_REGION_PRICES.test(code) || !VARIANTS_GRID_COMPONENT.test(code)) return null;
  const helper = `columnHelper${block[1]}`;
  const jsxFn = title[1];
  const stockColumn = `${helper}.column({
        id: "ecozynth_stock",
        name: "In stock",
        header: "In stock",
        field: (context) => \`variants.\${context.row.original.originalIndex}.ecozynth_stock\`,
        type: "number",
        cell: (context) => {
          return ${jsxFn}(DataGrid.NumberCell, { context, min: 0, placeholder: "Not tracked" });
        }
      }),
      `;
  return (
    code
      .replace(VARIANTS_GRID_COLUMNS, `${title[0]}\n      ${stockColumn}`)
      .replace(VARIANTS_GRID_REGION_PRICES, "$1regions: [],")
      .replace(VARIANTS_GRID_COMPONENT, "$1\n  ecozynthUsePriceAutofill(form);") + variantsGridHelpers
  );
}

// Product page: no Metadata, JSON, Options, Variants or Attributes boxes.
// Sizes, price and stock are all edited in the "Sizes, Price & Stock" widget
// (src/admin/widgets/price-stock.tsx).
const DETAIL_PAGE_MARKER = 'widgetsZonePrefix: "product.details"';
const DETAIL_DEFAULT_ENTRIES = "detailPageDefaultEntries(product)";
const DETAIL_OPTION_VARIANT_ENTRIES =
  /\/\* @__PURE__ \*\/ jsx\d*\(LayoutComposer\.Entry, \{ id: "Product(?:Option|Variant)Section",[^\n]*\n/g;
const DETAIL_ATTRIBUTE_ENTRY =
  /\/\* @__PURE__ \*\/ jsx\d*\(LayoutComposer\.Entry, \{ id: "ProductAttributeSection", children: \/\* @__PURE__ \*\/ jsx\d*\(ProductAttributeSection, \{ product \}\) \}\)/;

function patchDetailPageBoxes(code) {
  const optionVariantCount = (code.match(DETAIL_OPTION_VARIANT_ENTRIES) || []).length;
  if (!code.includes(DETAIL_DEFAULT_ENTRIES) || optionVariantCount !== 2 || !DETAIL_ATTRIBUTE_ENTRY.test(code)) {
    return null;
  }
  return code
    .replace(DETAIL_DEFAULT_ENTRIES, "detailPageDefaultEntries(product, { metadata: false, jsonView: false })")
    .replace(DETAIL_OPTION_VARIANT_ENTRIES, "")
    .replace(DETAIL_ATTRIBUTE_ENTRY, "null");
}

// Products list: "Categories" column (all categories of each product) instead
// of "Collection". The column hook is shared by every product table; the
// products list page also asks the API for the category names.
const PRODUCT_COLUMNS_MARKER = "src/hooks/table/columns/use-product-table-columns.tsx";
const COLLECTION_COLUMN = /\.\.\.canReadCollections \? \[\s*columnHelper\.accessor\("collection",[\s\S]*?\] : \[\],/;
const PRODUCT_LIST_MARKER = "src/routes/products/product-list/loader.ts";
const LIST_FIELDS = '"+categories.id,+categories.name"';
const LIST_LOADER_KEY = /(productsQueryKeys\.list\(\{\s*limit: 20,\s*offset: 0,\s*is_giftcard: false)(\s*\}\))/;
const LIST_LOADER_CALL = "sdk.admin.product.list({ limit: 20, offset: 0, is_giftcard: false })";
const LIST_QUERY = /(useProducts\(\s*\{\s*\.\.\.searchParams,\s*is_giftcard: false)(\s*\},)/;

function patchCategoryColumn(code) {
  if (!COLLECTION_COLUMN.test(code)) return null;
  return code.replace(
    COLLECTION_COLUMN,
    `columnHelper.display({
        id: "categories",
        header: () => jsx("div", { className: "flex h-full w-full items-center", children: jsx("span", { className: "truncate", children: "Categories" }) }),
        cell: ({ row }) => {
          const names = (row.original.categories || []).map((c) => c.name).filter(Boolean);
          return jsx("div", { className: "flex h-full w-full items-center overflow-hidden", children: jsx("span", { className: "truncate", title: names.join(", "), children: names.length ? names.join(", ") : "-" }) });
        }
      }),`
  );
}

function patchProductListFields(code) {
  if (!LIST_LOADER_KEY.test(code) || !code.includes(LIST_LOADER_CALL) || !LIST_QUERY.test(code)) return null;
  return code
    .replace(LIST_LOADER_KEY, `$1,\n    fields: ${LIST_FIELDS}$2`)
    .replace(LIST_LOADER_CALL, `sdk.admin.product.list({ limit: 20, offset: 0, is_giftcard: false, fields: ${LIST_FIELDS} })`)
    .replace(LIST_QUERY, `$1,\n      fields: ${LIST_FIELDS}$2`);
}

// Main menu: "Aqua", "Solar" and "Custom fields" as their own items right
// below Products (pages: src/admin/routes/aqua, solar and custom-fields).
// Icons are drawn inline (15x15 like Medusa's) so no extra imports are needed.
const SIDEBAR_MARKER = "var useCoreRoutes = ";
const SIDEBAR_AFTER_PRODUCTS = /(\n(\s*)\.\.\.canReadInventory \? \[)/;
const SIDEBAR_JSX = /(jsx\d*)\(Tag, \{\}\)/;
const SIDEBAR_ITEMS = [
  {
    label: "Aqua",
    to: "/aqua",
    path: "M7.5 1.75S3.5 6.1 3.5 9a4 4 0 0 0 8 0c0-2.9-4-7.25-4-7.25Z",
  },
  {
    label: "Solar",
    to: "/solar",
    path: "M7.5 1v1.25M7.5 12.75V14M1 7.5h1.25M12.75 7.5H14M2.9 2.9l.9.9M11.2 11.2l.9.9M2.9 12.1l.9-.9M11.2 3.8l.9-.9M10 7.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  },
  {
    label: "Custom fields",
    to: "/custom-fields",
    path: "M2.5 3.5h10M2.5 7.5h10M2.5 11.5h6",
  },
  {
    label: "Leads",
    to: "/leads",
    path: "M5.5 6.5a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5ZM1.5 13c0-2.2 1.8-4 4-4s4 1.8 4 4M10 2.5a2.25 2.25 0 0 1 0 4.25M11.5 9.25c1.2.5 2 1.95 2 3.75",
  },
  {
    label: "Chatbot",
    to: "/chatbot",
    path: "M2 3.5A1.5 1.5 0 0 1 3.5 2h8A1.5 1.5 0 0 1 13 3.5v5.5a1.5 1.5 0 0 1-1.5 1.5H6.5L3.5 13v-2.5A1.5 1.5 0 0 1 2 9V3.5ZM5.5 6.25h.01M7.5 6.25h.01M9.5 6.25h.01",
  },
];

function patchSidebar(code) {
  const jsxFn = code.match(SIDEBAR_JSX);
  if (!jsxFn || !SIDEBAR_AFTER_PRODUCTS.test(code)) return null;
  const j = jsxFn[1];
  return code.replace(SIDEBAR_AFTER_PRODUCTS, (_m, all, indent) => {
    const items = SIDEBAR_ITEMS.map(
      (item) =>
        `\n${indent}{\n${indent}  icon: ${j}("svg", { width: 15, height: 15, viewBox: "0 0 15 15", fill: "none", stroke: "currentColor", strokeWidth: 1.3, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, children: ${j}("path", { d: ${JSON.stringify(item.path)} }) }),\n${indent}  label: ${JSON.stringify(item.label)},\n${indent}  to: ${JSON.stringify(item.to)}\n${indent}},`
    ).join("");
    return `${items}${all}`;
  });
}

function patchEditForm(code) {
  return EDIT_DESCRIPTION_FIELD.test(code) ? code.replace(EDIT_DESCRIPTION_FIELD, "null") : null;
}

function patchDetailDescription(code) {
  return DETAIL_DESCRIPTION_ROW.test(code) ? code.replace(DETAIL_DESCRIPTION_ROW, "") : null;
}

// 5. Hide "(Optional)" -------------------------------------------------------
// Medusa writes "(", t("fields.optional"), ")" inside a muted text element,
// both in its shared Form.Label and in a few one-off forms. Emptying it hides
// the text everywhere without making any field required.
const OPTIONAL_MARKER = 't("fields.optional")';
const OPTIONAL_TEXT = /"\(",\s*t\("fields\.optional"\),\s*"\)"/g;

function patchOptionalLabels(code) {
  return code.replace(OPTIONAL_TEXT, "");
}

// Patch runner -----------------------------------------------------------------
const DASHBOARD_FILE = /@medusajs[\\/]dashboard[\\/]dist[\\/].*\.mjs$/;
const PATCHES = [
  { name: "logo", marker: AVATAR_BOX, apply: patchLogo },
  { name: "create product fields", marker: CREATE_FORM_MARKER, apply: patchCreateForm },
  { name: "edit form description", marker: EDIT_FORM_MARKER, apply: patchEditForm },
  { name: "product page description", marker: DETAIL_DESCRIPTION_MARKER, apply: patchDetailDescription },
  { name: "create product variants grid", marker: VARIANTS_GRID_MARKER, apply: patchVariantsGrid },
  { name: "product page boxes", marker: DETAIL_PAGE_MARKER, apply: patchDetailPageBoxes },
  { name: "products list categories column", marker: PRODUCT_COLUMNS_MARKER, apply: patchCategoryColumn },
  { name: "main menu Aqua / Solar / Custom fields", marker: SIDEBAR_MARKER, apply: patchSidebar },
  { name: "products list category fields", marker: PRODUCT_LIST_MARKER, apply: patchProductListFields },
  { name: "hide optional labels", marker: OPTIONAL_MARKER, apply: patchOptionalLabels },
];

function patchDashboardFile(code) {
  let out = code;
  let changed = false;
  for (const p of PATCHES) {
    if (!out.includes(p.marker)) continue;
    const next = p.apply(out);
    if (next && next !== out) {
      out = next;
      changed = true;
    } else {
      console.warn(`[ecozynth-admin] Could not apply "${p.name}" patch; Medusa's dashboard source has changed.`);
    }
  }
  return changed ? out : null;
}

const vitePlugin = {
  name: "ecozynth-admin-customizations",
  transformIndexHtml(html) {
    const withIcon = PLACEHOLDER_FAVICON.test(html)
      ? html.replace(PLACEHOLDER_FAVICON, faviconTag())
      : html.replace(/<head>/i, `<head>${faviconTag()}`);
    return withIcon.replace(/<head>/i, `<head>${brandingHead}`);
  },
  // Production build (medusa build)
  transform(code, id) {
    if (!DASHBOARD_FILE.test(id.split("?")[0])) return null;
    return patchDashboardFile(code);
  },
};

// Development server: Vite pre-bundles the dashboard with esbuild, which
// skips the transform above, so apply the same patches there.
const esbuildPlugin = {
  name: "ecozynth-admin-customizations",
  setup(build) {
    build.onLoad({ filter: DASHBOARD_FILE }, async (args) => {
      const code = await fs.promises.readFile(args.path, "utf8");
      const patched = patchDashboardFile(code);
      return patched ? { contents: patched, loader: "js" } : undefined;
    });
  },
};

/** Additions merged into Medusa's own admin Vite config. */
function viteConfig() {
  return {
    plugins: [vitePlugin],
    optimizeDeps: { esbuildOptions: { plugins: [esbuildPlugin] } },
  };
}

module.exports = { viteConfig };
