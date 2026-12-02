import data from "./data/data.json" with { type: "json" };
import metaTags from "./data/meta-tags.json" with { type: "json" };

// Filofax Personal punch layout: hole centres measured from the top of a 171mm page (19-19-51-19-19)
const HOLES_MM = [22, 41, 60, 111, 130, 149];

const recipes = data
  .filter((recipe) => recipe.title)
  .sort((a, b) => a.title.localeCompare(b.title));

const searchInput = document.querySelector("#search");
const tagList = document.querySelector("#tags");
const metaTagList = document.querySelector("#meta-tags");
const tagSummary = document.querySelector("#tags-summary");
const recipeList = document.querySelector("#list");
const recipeView = document.querySelector("#recipe");
const printAllButton = document.querySelector("#print-all");
const printArea = document.querySelector("#print-area");

const printedFilter = document.querySelector("#printed-filter");

const state = { query: "", tag: null, meta: null, showPrinted: printedFilter.checked };

const h = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children.flat().filter(Boolean));
  return node;
};

const clean = (list) => (list ?? []).filter((item) => item && String(item).trim());

// Recipe content, shared by the web view and the printed sheets
const ingredientItem = ({ name, quantity, prep, optional }) => {
  const extras = [prep, optional && "optional"].filter(Boolean).join(", ");
  return h(
    "li",
    {},
    quantity && h("span", { className: "qty", textContent: quantity }),
    quantity && " ",
    name,
    extras && h("span", { className: "extra", textContent: ` (${extras})` }),
  );
};

const methodItem = ({ step, time }) =>
  h(
    "li",
    {},
    step,
    time && time !== "n/a" && h("span", { className: "time", textContent: ` (${time})` }),
  );

// Most recipes have one ingredients list and one method. A recipe made in stages (e.g. soak the fruit
// weeks ahead, then bake) uses `parts` instead: [{ title, ingredients, method }].
const recipeParts = (recipe) =>
  recipe.parts ?? [{ ingredients: recipe.ingredients, method: recipe.method }];

const allIngredients = (recipe) => recipeParts(recipe).flatMap((part) => part.ingredients ?? []);

// A recipe is a flat list of blocks so it can be split across printed pages.
// `make` builds a fresh element each time; list items share a `group` and are wrapped in one list.
// `heading` blocks are kept together with the block that follows them.
const recipeBlocks = (recipe) => {
  const meta = [recipe.serves && `Serves ${recipe.serves}`, recipe.time && `Time: ${recipe.time}`]
    .filter(Boolean)
    .join(" · ");
  const notes = clean(recipe.notes);
  const tags = clean(recipe.tags);
  const { source } = recipe;
  const heading = (text) => ({ heading: true, make: () => h("h2", { textContent: text }) });
  const paragraph = (className, text) => ({ make: () => h("p", { className, textContent: text }) });
  const items = (group, list, entries, make) =>
    entries.map((entry, index) => ({ group, list, number: index + 1, make: () => make(entry) }));
  const parts = recipeParts(recipe);
  const partBlocks = parts.flatMap((part, index) => {
    const label = (name) => (part.title ? `${name} – ${part.title}` : name);
    return [
      part.ingredients?.length && heading(label("Ingredients")),
      ...items(`ingredients-${index}`, "ul", part.ingredients ?? [], ingredientItem),
      part.method?.length && heading(label("Method")),
      ...items(`method-${index}`, "ol", part.method ?? [], methodItem),
    ];
  });

  return [
    { heading: true, make: () => h("h1", { textContent: recipe.title }) },
    meta && paragraph("meta", meta),
    ...partBlocks,
    notes.length && heading("Notes"),
    ...items("notes", "ul", notes, (note) => h("li", { textContent: note })),
    recipe.serving && heading("Serving"),
    recipe.serving && paragraph("", recipe.serving),
    source?.source && heading("Source"),
    source?.source && { make: () => h("p", {}, source.url ? h("a", { href: source.url, textContent: source.source }) : source.source) },
    tags.length && paragraph("recipe-tags", tags.join(" · ")),
  ].filter(Boolean);
};

const renderBlocks = (container, blocks) => {
  let group = null;
  let list = null;
  for (const block of blocks) {
    const node = block.make();
    if (!block.list) {
      container.append(node);
      group = null;
      continue;
    }
    if (block.group !== group) {
      group = block.group;
      list = h(block.list, block.list === "ol" ? { start: block.number } : {});
      container.append(list);
    }
    list.append(node);
  }
  return container;
};

const recipeContent = (recipe) =>
  renderBlocks(h("div", { className: "recipe-content" }), recipeBlocks(recipe));

// Web view
// Hash links are lowercase slugs (letters, digits and hyphens only) so they never need percent-encoding.
// Incoming hashes are slugged the same way, so typed or older (%20, mixed case) links keep working.
const slug = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const recipeHash = (recipe) => `#${slug(recipe.title)}`;

const currentRecipe = () => {
  let target;
  try {
    target = slug(decodeURIComponent(location.hash.slice(1)));
  } catch {
    return undefined;
  }
  return target && recipes.find((recipe) => slug(recipe.title) === target);
};

const matchesPrinted = (recipe) => state.showPrinted || !recipe.printed;

const matchesQuery = (recipe) => {
  if (!matchesPrinted(recipe)) return false;
  const query = state.query.trim().toLowerCase();
  if (!query) return true;
  const haystack = [recipe.title, ...clean(recipe.tags), ...allIngredients(recipe).map((i) => i.name)];
  return haystack.some((text) => text.toLowerCase().includes(query));
};

// Meta-tags are rules over the ordinary tags (see data/meta-tags.json), not tags stored on recipes:
// a recipe matches if it has any of `tags` (when given) and none of `exclude`.
const metaMatches = (meta, recipe) => {
  const tags = clean(recipe.tags);
  return (!meta.tags?.length || meta.tags.some((tag) => tags.includes(tag))) &&
    !meta.exclude?.some((tag) => tags.includes(tag));
};
const metaByName = new Map(metaTags.map((meta) => [meta.name, meta]));

const matchesMeta = (recipe) => !state.meta || metaMatches(metaByName.get(state.meta), recipe);
const matchesTag = (recipe) => !state.tag || clean(recipe.tags).includes(state.tag);

const matches = (recipe) => matchesQuery(recipe) && matchesMeta(recipe) && matchesTag(recipe);

const visibleRecipes = () => recipes.filter(matches);

// Chips are built once and updated in place, so the layout stays put and keyboard focus is kept.
// Each filter is single-select (clicking another chip swaps it) and the two filters narrow each other.
// Counts reflect the search plus the other filter. The selected chip stays enabled so it can be cleared.
const tagChips = new Map();
const metaChips = new Map();

const buildChips = (container, chips, names, key) => {
  container.replaceChildren(
    ...names.map((name) => {
      const chip = h("button", {
        type: "button",
        className: "chip",
        onclick: () => {
          state[key] = state[key] === name ? null : name;
          renderList();
        },
      });
      chips.set(name, chip);
      return h("li", {}, chip);
    }),
  );
};

const updateChips = (chips, key, counts) =>
  chips.forEach((chip, name) => {
    const count = counts.get(name) ?? 0;
    chip.textContent = `${name} (${count})`;
    chip.ariaPressed = String(state[key] === name);
    chip.disabled = !count && state[key] !== name;
  });

const renderTags = () => {
  const tags = new Set(recipes.flatMap((recipe) => clean(recipe.tags)));
  buildChips(tagList, tagChips, [...tags].sort((a, b) => a.localeCompare(b)), "tag");
  buildChips(metaTagList, metaChips, metaTags.map((meta) => meta.name), "meta");
};

const updateTags = () => {
  tagSummary.textContent = state.tag ? `Tags: ${state.tag}` : "Tags";

  const tagCounts = new Map();
  recipes.filter((recipe) => matchesQuery(recipe) && matchesMeta(recipe)).forEach((recipe) =>
    new Set(clean(recipe.tags)).forEach((tag) => tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)),
  );
  updateChips(tagChips, "tag", tagCounts);

  const metaCounts = new Map();
  recipes.filter((recipe) => matchesQuery(recipe) && matchesTag(recipe)).forEach((recipe) =>
    metaTags.forEach((meta) => metaMatches(meta, recipe) && metaCounts.set(meta.name, (metaCounts.get(meta.name) ?? 0) + 1)),
  );
  updateChips(metaChips, "meta", metaCounts);
};
const renderList = () => {
  updateTags();
  const shown = visibleRecipes();
  const active = currentRecipe();
  recipeList.replaceChildren(
    ...shown.map((recipe) =>
      h(
        "li",
        {},
        h("a", {
          href: recipeHash(recipe),
          textContent: recipe.title,
          ariaCurrent: recipe === active ? "page" : "false",
        }),
      ),
    ),
  );
  if (!shown.length) recipeList.append(h("li", { className: "empty", textContent: "No recipes found" }));
  printAllButton.textContent = `Print ${shown.length === recipes.length ? "all" : "these"} (${shown.length})`;
  printAllButton.disabled = !shown.length;
};

const renderRecipe = () => {
  const recipe = currentRecipe();
  if (!recipe) {
    recipeView.replaceChildren(h("p", { className: "hint", textContent: "Pick a recipe from the list to get started." }));
    return;
  }
  recipeView.replaceChildren(
    recipeContent(recipe),
    h("button", {
      type: "button",
      className: "button",
      textContent: "Print this recipe",
      onclick: () => printRecipes([recipe]),
    }),
  );
};

// Print: Filofax Personal pages (95 x 171mm) with a cut border and punch hole marks.
// A recipe that is too long for one page continues onto further pages.
const blankSheet = () => {
  const holes = HOLES_MM.map((y) => {
    const hole = h("span", { className: "sheet__hole" });
    hole.style.top = `${y}mm`;
    return hole;
  });
  const content = h("div", { className: "recipe-content" });
  return { sheet: h("div", { className: "sheet" }, ...holes, content), content };
};

// Greedily fills pages, using the scratch sheet (which must be in the DOM) to measure.
// Pages after the first start with a running title.
const paginate = (recipe, scratch) => {
  const runningTitle = (pageIndex) =>
    pageIndex === 0
      ? []
      : [{ make: () => h("p", { className: "running-title", textContent: `${recipe.title} – page ${pageIndex + 1}` }) }];
  const fits = (candidate) => {
    scratch.content.replaceChildren();
    renderBlocks(scratch.content, candidate);
    return scratch.sheet.scrollHeight <= scratch.sheet.clientHeight;
  };
  const pages = [];
  let current = [];
  for (const block of recipeBlocks(recipe)) {
    if (!current.length || fits([...runningTitle(pages.length), ...current, block])) {
      current.push(block);
      continue;
    }
    const carried = [];
    while (current.length > 1 && current.at(-1).heading) carried.unshift(current.pop());
    pages.push([...runningTitle(pages.length), ...current]);
    current = [...carried, block];
  }
  pages.push([...runningTitle(pages.length), ...current]);
  return pages;
};

const buildSheets = (recipe, scratch) => {
  const pages = paginate(recipe, scratch);
  return pages.map((blocks, index) => {
    const { sheet, content } = blankSheet();
    renderBlocks(content, blocks);
    if (index < pages.length - 1) {
      sheet.append(h("div", { className: "sheet__footer", textContent: `See page ${index + 2} →` }));
    }
    return sheet;
  });
};

const printRecipes = (list) => {
  const scratch = blankSheet();
  printArea.replaceChildren(scratch.sheet);
  const sheets = list.flatMap((recipe) => buildSheets(recipe, scratch));
  printArea.replaceChildren(...sheets);
  window.print();
};

// Events
const drawer = document.querySelector("#browser");
const menuButton = document.querySelector("#menu-button");
const scrim = document.querySelector("#scrim");

// The drawer only takes effect on narrow screens (see styles.css)
const setDrawer = (open) => {
  drawer.dataset.open = String(open);
  menuButton.setAttribute("aria-expanded", String(open));
  scrim.hidden = !open;
};

menuButton.addEventListener("click", () => setDrawer(true));
document.querySelector("#drawer-close").addEventListener("click", () => setDrawer(false));
scrim.addEventListener("click", () => setDrawer(false));
document.addEventListener("keydown", (event) => event.key === "Escape" && setDrawer(false));
// Clicking the already selected recipe doesn't change the hash, so close the drawer here too
recipeList.addEventListener("click", (event) => event.target.closest("a") && setDrawer(false));

searchInput.addEventListener("input", () => {
  state.query = searchInput.value;
  renderList();
});
printedFilter.addEventListener("change", () => {
  state.showPrinted = printedFilter.checked;
  renderList();
});
printAllButton.addEventListener("click", () => printRecipes(visibleRecipes()));
window.addEventListener("hashchange", () => {
  renderList();
  renderRecipe();
  setDrawer(false);
  window.scrollTo({ top: 0 });
});
window.addEventListener("afterprint", () => printArea.replaceChildren());

renderTags();
renderList();
renderRecipe();
setDrawer(!currentRecipe());
