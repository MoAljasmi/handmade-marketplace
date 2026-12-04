/*
 * app.js - shared code loaded on every page
 *   - creates the Supabase client
 *   - draws the header (navigation, search, account, cart) and footer
 *   - small helpers: money, dates, stars, product cards, messages
 *   The interface is in Arabic (default, right to left) or English
 *   (left to right). i18n.js sets the language before this file runs.
 */

const STORE = {
    name: tr("بيتنا", "Baytna"),
    tagline: tr("من بيوتهم إلى بيتك", "From their homes to yours"),
    vatRate: 0.05,          // UAE VAT 5% (already included in prices)
    deliveryFee: 15,        // AED
    freeDeliveryFrom: 200,  // AED
    maxQuantity: 20
};

/* Values are saved in English in the database; Arabic labels are shown in Arabic */
const EMIRATES = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"];
const EMIRATE_NAMES = {
    "Abu Dhabi": "أبوظبي",
    "Dubai": "دبي",
    "Sharjah": "الشارقة",
    "Ajman": "عجمان",
    "Umm Al Quwain": "أم القيوين",
    "Ras Al Khaimah": "رأس الخيمة",
    "Fujairah": "الفجيرة"
};

const STATUS_NAMES = {
    pending: ["قيد الانتظار", "Pending"],
    processing: ["قيد التجهيز", "Processing"],
    shipped: ["قيد التوصيل", "Out for delivery"],
    delivered: ["تم التوصيل", "Delivered"],
    cancelled: ["ملغي", "Cancelled"]
};

const BUSINESS_STATUS = {
    pending: ["قيد المراجعة", "Under review"],
    approved: ["معتمد", "Approved"],
    rejected: ["غير مقبول", "Not approved"]
};

const PAYMENT_NAMES = {
    cash_on_delivery: ["الدفع نقدًا عند الاستلام", "Cash on delivery"],
    card_on_delivery: ["الدفع بالبطاقة عند الاستلام", "Card on delivery"]
};

const BRAND = {
    primary: "images/brand/Baytna-Primary.svg",
    reversed: "images/brand/Baytna-Reversed.svg",
    icon: "images/brand/Baytna-Icon.svg"
};

/* ---------- Supabase client ---------- */
const isSupabaseConfigured =
    typeof SUPABASE_URL === "string" &&
    SUPABASE_URL.startsWith("https://") &&
    typeof SUPABASE_KEY === "string" &&
    !SUPABASE_KEY.startsWith("YOUR_");

const supabaseClient = isSupabaseConfigured && window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

/* ---------- DOM helpers ---------- */
function $(selector, root = document) {
    return root.querySelector(selector);
}

function $all(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
}

/* Every value that comes from the database is escaped before it is put
   into HTML, so a review like <script>...</script> is shown as text. */
function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[ch]));
}

/* Text from the database (names, reviews, e-mails) may be in English or
   Arabic. <bdi> isolates it so its punctuation and direction stay correct
   whatever the direction of the page. */
function dbText(value) {
    return `<bdi>${escapeHtml(value)}</bdi>`;
}

const numberFormatter = new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const decimalFormatter = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* Arabic: "145 د.إ"   English: "AED 145"   (7.38 keeps its decimals) */
function formatMoney(amount) {
    const value = Number(amount) || 0;
    const text = Number.isInteger(value) ? numberFormatter.format(value) : decimalFormatter.format(value);
    return IS_EN ? `AED ${text}` : `${text} د.إ`;
}

function formatDate(value) {
    return new Date(value).toLocaleDateString(IS_EN ? "en-GB" : "ar-AE-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
}

function emirateName(value) {
    return IS_EN ? value || "" : EMIRATE_NAMES[value] || value || "";
}

function statusName(value) {
    const names = STATUS_NAMES[value];
    return names ? tr(names[0], names[1]) : value || "";
}

function paymentName(value) {
    const names = PAYMENT_NAMES[value];
    return names ? tr(names[0], names[1]) : value || "";
}

function businessStatusName(value) {
    const names = BUSINESS_STATUS[value];
    return names ? tr(names[0], names[1]) : value || "";
}

function businessStatusBadge(status) {
    const kind = { pending: "pending", approved: "success", rejected: "rejected" }[status] || "muted";
    return `<span class="badge badge--${kind}">${escapeHtml(businessStatusName(status))}</span>`;
}

function emirateOptionsHtml() {
    return EMIRATES.map(e => `<option value="${e}">${emirateName(e)}</option>`).join("");
}

/* Counts with the right plural form.
   Arabic: 1 منتج واحد, 2 منتجان, 3-10 منتجات, 11+ منتجًا
   English: 1 product, 2 products */
function countLabel(count, forms) {
    const n = Number(count) || 0;
    if (IS_EN) {
        if (n === 0) return forms.enZero || `0 ${forms.en[1]}`;
        return `${n} ${n === 1 ? forms.en[0] : forms.en[1]}`;
    }
    if (n === 0) return forms.zero || `0 ${forms.many}`;
    if (n === 1) return forms.one;
    if (n === 2) return forms.two;
    if (n >= 3 && n <= 10) return `${n} ${forms.few}`;
    return `${n} ${forms.many}`;
}

const PRODUCT_FORMS = {
    zero: "لا توجد منتجات", one: "منتج واحد", two: "منتجان", few: "منتجات", many: "منتجًا",
    enZero: "No products", en: ["product", "products"]
};
const REVIEW_FORMS = {
    zero: "لا توجد تقييمات", one: "تقييم واحد", two: "تقييمان", few: "تقييمات", many: "تقييمًا",
    enZero: "No reviews", en: ["review", "reviews"]
};
const PROJECT_FORMS = {
    zero: "لا توجد مشاريع", one: "مشروع منزلي واحد", two: "مشروعان منزليان", few: "مشاريع منزلية", many: "مشروعًا منزليًا",
    enZero: "No home businesses", en: ["home business", "home businesses"]
};

function getParam(name) {
    return new URLSearchParams(window.location.search).get(name);
}

function currentPageWithQuery() {
    const page = window.location.pathname.split("/").pop() || "index.html";
    return page + window.location.search;
}

/* Only allow redirects to our own pages (prevents open-redirect attacks) */
function safeRedirectTarget(value) {
    return /^[a-z0-9-]+\.html(\?[a-z0-9=&%_.-]*)?$/i.test(value || "") ? value : "index.html";
}

/* ---------- Messages ---------- */
function showMessage(element, text, type = "info") {
    if (!element) return;
    element.className = `alert alert--${type}`;
    element.textContent = text;
    element.hidden = !text;
}

function showToast(text, type = "success") {
    let root = $("#toast-root");
    if (!root) {
        root = document.createElement("div");
        root.id = "toast-root";
        root.setAttribute("role", "status");
        root.setAttribute("aria-live", "polite");
        document.body.appendChild(root);
    }
    const toast = document.createElement("div");
    toast.className = `toast toast--${type}`;
    toast.textContent = text;
    root.appendChild(toast);
    setTimeout(() => toast.classList.add("is-leaving"), 2600);
    setTimeout(() => toast.remove(), 3000);
}

/* One window to confirm an action that can't be undone (cancel, reject,
   delete). Resolves to true when the user confirms. Callers escape any
   text that comes from the database. */
function confirmDialog({ title, text = "", confirmLabel }) {
    let dialog = $("#confirm-dialog");
    if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.id = "confirm-dialog";
        dialog.className = "confirm-dialog";
        dialog.setAttribute("aria-labelledby", "confirm-title");
        // a click on the dark backdrop closes the window
        dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
        document.body.appendChild(dialog);
    }
    dialog.innerHTML = `
        <form method="dialog">
            <h2 id="confirm-title">${title}</h2>
            ${text ? `<p>${text}</p>` : ""}
            <div class="form-actions">
                <button type="submit" value="confirm" class="btn btn--danger-solid">${confirmLabel}</button>
                <button type="submit" value="back" class="btn btn--ghost" autofocus>${tr("رجوع", "Go back")}</button>
            </div>
        </form>`;
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise(resolve => {
        dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    });
}

/* Messages raised by the order rules in the database */
const ORDER_ERRORS = [
    ["Order status cannot change", "لا يمكن نقل الطلب إلى هذه الحالة. حدّث الصفحة لرؤية حالته الحالية.", "The order can't move to this status. Refresh the page to see its current status."],
    ["This order can no longer be prepared", "هذا الطلب أُلغي أو خرج للتوصيل، فلا يحتاج تجهيزًا. حدّث الصفحة.", "This order was cancelled or is already out for delivery. Refresh the page."],
    ["This order can no longer be picked up", "هذا الطلب أُلغي أو خرج للتوصيل. حدّث الصفحة.", "This order was cancelled or is already out for delivery. Refresh the page."],
    ["Nothing is ready to pick up", "لا توجد منتجات جاهزة للاستلام من هذا المشروع. حدّث الصفحة.", "Nothing is ready to pick up from this business. Refresh the page."],
    ["No home business has this order ready", "لم يجهّز أي مشروع منتجاته في هذا الطلب بعد.", "No business has its products ready in this order yet."],
    ["Baytna has not picked up every product", "لم تُستلم كل منتجات الطلب من المشاريع بعد.", "Not every product of this order has been picked up yet."]
];

/* Friendly text for common Supabase errors */
function friendlyError(error) {
    const unexpected = tr("حدث خطأ غير متوقع. حاول مرة أخرى.", "Something went wrong. Please try again.");
    if (!error) return unexpected;
    const message = error.message || "";
    const orderError = ORDER_ERRORS.find(([start]) => message.startsWith(start));
    if (orderError) return tr(orderError[1], orderError[2]);
    if (error.code === "42501") return tr("ليست لديك صلاحية للقيام بهذا الإجراء.", "You are not allowed to do this.");
    if (error.code === "23505") return tr("هذا السجل موجود مسبقًا.", "This already exists.");
    if (error.code === "23503") return tr("لا يمكن حذف هذا السجل لأنه مرتبط بطلبات سابقة.", "This can't be deleted because it is part of earlier orders.");
    if (error.code === "23514") return tr("بعض القيم غير صالحة. راجع الحقول وحاول مرة أخرى.", "Some values are not valid. Check the fields and try again.");
    if (error.code === "P0002") return tr("تمت مراجعة هذا الطلب مسبقًا.", "This request was already reviewed.");
    if (message.includes("Failed to fetch")) return tr("تعذّر الاتصال بالخادم. تحقّق من اتصالك بالإنترنت.", "Could not reach the server. Check your internet connection.");
    if (message.startsWith("Not enough stock")) {
        const name = (message.match(/"(.*)"/) || [])[1];
        if (!name) return tr("الكمية المتوفرة لا تكفي طلبك.", "There is not enough stock for your order.");
        return tr(`الكمية المتوفرة من «${name}» لا تكفي طلبك.`, `There is not enough stock of "${name}" for your order.`);
    }
    if (message.includes("User already registered")) return tr("هذا البريد الإلكتروني مسجّل مسبقًا. سجّل الدخول بدلًا من ذلك.", "This e-mail is already registered. Please log in instead.");
    if (message.includes("rate limit")) return tr("محاولات كثيرة في وقت قصير. انتظر قليلًا ثم حاول مرة أخرى.", "Too many attempts. Please wait a moment and try again.");
    if (message.includes("Password should")) return tr("كلمة المرور قصيرة أو ضعيفة. اختر كلمة مرور أقوى.", "The password is too short or weak. Choose a stronger one.");
    console.error(error);
    return unexpected;
}

/* ---------- Icons ---------- */
const ICONS = {
    cart: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14l-1.2 10.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/></svg>`,
    addCart: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7h14l-1.2 10.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 7Z"/><path d="M12 10v6M9 13h6"/></svg>`,
    search: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>`,
    user: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.4-3.6 4.2-5.2 7.5-5.2s6.1 1.6 7.5 5.2"/></svg>`,
    arrow: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>`
};

/* ---------- Product display helpers ---------- */
const TINTS = ["#EEF2E8", "#F7EBDD", "#F5E4DC", "#E6ECDF", "#FAF1E2", "#EFE9DC"];

function tintFor(id) {
    return TINTS[Number(id) % TINTS.length];
}

function productImage(product) {
    return product.image_url || "images/categories/gifts.svg";
}

function projectUrl(name) {
    return `project.html?name=${encodeURIComponent(name || "")}`;
}

function starsHtml(rating, label = true) {
    const value = Number(rating) || 0;
    const full = Math.round(value);
    let stars = "";
    for (let i = 1; i <= 5; i++) {
        stars += `<span class="star${i <= full ? " is-on" : ""}" aria-hidden="true">&#9733;</span>`;
    }
    const text = label ? tr(`التقييم ${value.toFixed(1)} من 5`, `Rated ${value.toFixed(1)} out of 5`) : "";
    return `<span class="stars" ${label ? `role="img" aria-label="${text}"` : 'aria-hidden="true"'}>${stars}</span>`;
}

function stockBadge(stock) {
    if (stock <= 0) return `<span class="badge badge--muted">${tr("نفدت الكمية", "Sold out")}</span>`;
    if (stock <= 5) return `<span class="badge badge--warn">${tr(`بقي ${stock} فقط`, `Only ${stock} left`)}</span>`;
    return "";
}

/* Products shown on the page, so "Add to cart" buttons can find them */
const productCache = new Map();

function cacheProducts(list) {
    (list || []).forEach(p => productCache.set(Number(p.product_id), p));
}

/* Product card: 4:5 picture, product name, home business (project) name and price */
function productCardHtml(p) {
    const soldOut = p.stock <= 0;
    const url = `product-detail.html?id=${encodeURIComponent(p.product_id)}`;
    const reviews = Number(p.review_count) || 0;
    const name = loc(p, "name");
    const soldOutText = tr("نفدت الكمية", "Sold out");
    return `
    <article class="product-card">
        <a href="${url}" class="product-card__media" style="background:${tintFor(p.product_id)}" tabindex="-1" aria-hidden="true">
            <img src="${escapeHtml(productImage(p))}" alt="" loading="lazy">
            ${stockBadge(p.stock)}
        </a>
        <div class="product-card__body">
            <h3 class="product-card__title"><a href="${url}" dir="auto">${escapeHtml(name)}</a></h3>
            <a class="product-card__artisan" href="${projectUrl(p.artisan)}">
                <img src="${BRAND.icon}" alt="" width="18" height="18">${dbText(loc(p, "artisan"))}
            </a>
            ${reviews ? `<div class="rating-line">${starsHtml(p.avg_rating)}<span>(${reviews})</span></div>` : ""}
            <div class="product-card__footer">
                <span class="price">${formatMoney(p.price)}</span>
                <button type="button" class="icon-btn" data-add-to-cart="${p.product_id}" ${soldOut ? "disabled" : ""}
                    aria-label="${soldOut ? soldOutText : escapeHtml(tr(`أضف ${name} إلى السلة`, `Add ${name} to cart`))}" title="${soldOut ? soldOutText : tr("أضف إلى السلة", "Add to cart")}">
                    ${ICONS.addCart}
                </button>
            </div>
        </div>
    </article>`;
}

/* ---------- Home businesses (projects) ----------
   A project is built from the real product data: every distinct maker
   (product.artisan) in the product_catalog view is one home business. */
async function fetchProjects() {
    const { data, error } = await supabaseClient
        .from("product_catalog")
        .select("product_id, artisan, artisan_ar, image_url, category_name, category_name_ar, price, stock")
        .order("product_id");
    if (error) return { error };

    const groups = new Map();
    data.forEach(p => {
        if (!groups.has(p.artisan)) groups.set(p.artisan, []);
        groups.get(p.artisan).push(p);
    });

    const projects = [...groups.entries()].map(([name, products]) => ({
        name,                                   // English name, used in the page link
        label: loc(products[0], "artisan"),     // name shown on screen
        count: products.length,
        categories: [...new Set(products.map(p => loc(p, "category_name")))],
        image: products[0].image_url,
        firstId: products[0].product_id,
        minPrice: Math.min(...products.map(p => Number(p.price)))
    }));
    projects.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, LANG));
    return { data: projects };
}

function projectCardHtml(project) {
    return `
    <a class="project-card" href="${projectUrl(project.name)}">
        <span class="project-card__media" style="background:${tintFor(project.firstId)}">
            <img src="${escapeHtml(project.image || BRAND.icon)}" alt="">
        </span>
        <span>
            <span class="project-card__name">${dbText(project.label)}</span>
            <span class="project-card__meta">${countLabel(project.count, PRODUCT_FORMS)} · ${tr("من", "from")} ${formatMoney(project.minPrice)}</span>
            <span class="project-card__meta">${project.categories.map(dbText).join(tr("، ", ", "))}</span>
        </span>
    </a>`;
}

function skeletonCards(count = 4) {
    return Array.from({ length: count }, () => '<div class="product-card product-card--skeleton" aria-hidden="true"></div>').join("");
}

/* ---------- Authentication helpers ---------- */
async function getCurrentUser() {
    if (!supabaseClient) return null;
    const { data } = await supabaseClient.auth.getSession();
    return data.session ? data.session.user : null;
}

/* Sends visitors who are not logged in to the login page */
async function requireLogin() {
    const user = await getCurrentUser();
    if (!user) {
        window.location.href = `login.html?redirect=${encodeURIComponent(currentPageWithQuery())}`;
        return null;
    }
    return user;
}

async function checkIsAdmin() {
    if (!supabaseClient) return false;
    const { data, error } = await supabaseClient.rpc("is_admin");
    return !error && data === true;
}

/* true when the logged-in user owns an approved home business */
async function checkIsSeller() {
    if (!supabaseClient) return false;
    const { data, error } = await supabaseClient.rpc("has_approved_business");
    return !error && data === true;
}

async function logOut() {
    if (supabaseClient) await supabaseClient.auth.signOut();
    window.location.href = "index.html";
}

/* ---------- Header and footer ---------- */
function renderHeader(user, isAdmin, isSeller) {
    const header = $("#site-header");
    if (!header) return;
    const page = document.body.dataset.page;
    const link = (href, label, keys, extra = "") => {
        const active = keys.split(" ").includes(page);
        return `<a href="${href}" class="nav__link${active ? " is-active" : ""}${extra}"${active ? ' aria-current="page"' : ""}>${label}</a>`;
    };
    const accountHref = user ? "account.html" : "login.html";
    const accountLabel = user ? tr("حسابي", "My account") : tr("تسجيل الدخول", "Log in");
    const accountActive = ["account", "login", "register"].includes(page);
    const menuLabel = open => open ? tr("إغلاق القائمة", "Close menu") : tr("فتح القائمة", "Open menu");

    header.innerHTML = `
    <div class="container header__inner">
        <a href="index.html" class="logo">
            <img src="${BRAND.primary}" alt="${tr("بيتنا", "Baytna")}" width="150" height="55">
        </a>
        <nav id="main-nav" class="nav" aria-label="${tr("القائمة الرئيسية", "Main menu")}">
            ${link("products.html", tr("المنتجات", "Products"), "products product")}
            ${link("projects.html", tr("المشاريع المنزلية", "Home businesses"), "projects project")}
            ${link("about.html", tr("عن بيتنا", "About Baytna"), "about")}
            ${isSeller ? link("my-products.html", tr("منتجاتي", "My products"), "seller") : ""}
            ${isAdmin ? link("dashboard.html", tr("لوحة التحكم", "Dashboard"), "dashboard") : ""}
            ${user
                ? `<button type="button" class="nav__link nav__button nav__mobile-only" data-logout>${tr("تسجيل الخروج", "Log out")}</button>`
                : link("register.html", tr("إنشاء حساب", "Create account"), "register", " nav__mobile-only")}
            ${languageButtonHtml("nav__link nav__button nav__mobile-only", true)}
        </nav>
        <div class="header__actions">
            <form class="header-search" role="search" action="products.html">
                <label for="header-q" class="sr-only">${tr("ابحث في المنتجات", "Search products")}</label>
                <input type="search" id="header-q" name="q" placeholder="${tr("ابحث عن منتج أو مشروع", "Search products")}" autocomplete="off">
                <button type="submit" aria-label="${tr("بحث", "Search")}">${ICONS.search}</button>
            </form>
            ${languageButtonHtml("lang-switch", false)}
            <a href="${accountHref}" class="header-icon${accountActive ? " is-active" : ""}" aria-label="${accountLabel}">
                ${user ? `<img class="account-avatar" src="${BRAND.icon}" alt="" width="32" height="32">` : ICONS.user}
                <span class="header-icon__label" aria-hidden="true">${accountLabel}</span>
            </a>
            <a href="cart.html" class="header-icon${page === "cart" ? " is-active" : ""}" aria-label="${tr("السلة", "Cart")}">
                ${ICONS.cart}<span class="cart-count" id="cart-count" aria-hidden="true">0</span>
            </a>
            <a href="products.html" class="header-icon nav__mobile-only" aria-label="${tr("البحث في المنتجات", "Search products")}">${ICONS.search}</a>
            <button type="button" class="nav-toggle" aria-expanded="false" aria-controls="main-nav" aria-label="${menuLabel(false)}">
                <span></span><span></span><span></span>
            </button>
        </div>
    </div>`;

    const toggle = $(".nav-toggle", header);
    const nav = $("#main-nav", header);
    toggle.addEventListener("click", () => {
        const open = nav.classList.toggle("is-open");
        toggle.setAttribute("aria-expanded", String(open));
        toggle.setAttribute("aria-label", menuLabel(open));
    });

    $all("[data-logout]", header).forEach(button => button.addEventListener("click", logOut));
    bindLanguageButtons(header);

    const search = $("#header-q", header);
    if (search && page === "products") search.value = getParam("q") || "";

    if (typeof updateCartCount === "function") updateCartCount();
}

/* Button that switches between Arabic and English. Its text is written in
   the other language, so it carries that language's lang attribute. */
function languageButtonHtml(className, longLabel) {
    const label = IS_EN ? (longLabel ? "العربية" : "عربي") : (longLabel ? "English" : "EN");
    const title = IS_EN ? "عرض الموقع بالعربية" : "View the site in English";
    return `<button type="button" class="${className}" data-lang-switch lang="${IS_EN ? "ar" : "en"}" title="${title}">${label}</button>`;
}

function bindLanguageButtons(root) {
    $all("[data-lang-switch]", root).forEach(button =>
        button.addEventListener("click", () => setLanguage(IS_EN ? "ar" : "en")));
}

function renderFooter() {
    const footer = $("#site-footer");
    if (!footer) return;
    footer.innerHTML = `
    <div class="container footer__grid">
        <div class="footer__brand">
            <a href="index.html" class="logo"><img src="${BRAND.reversed}" alt="${tr("بيتنا", "Baytna")}" width="150" height="55"></a>
            <p class="footer__tagline">${STORE.tagline}</p>
            <p>${tr("اكتشف منتجات المشاريع المنزلية في الإمارات في مكان واحد.", "Discover products from home businesses across the UAE in one place.")}</p>
        </div>
        <div>
            <h3>${tr("تسوّق", "Shop")}</h3>
            <a href="products.html">${tr("كل المنتجات", "All products")}</a>
            <a href="projects.html">${tr("المشاريع المنزلية", "Home businesses")}</a>
            <a href="products.html?sort=newest">${tr("وصل حديثًا", "New arrivals")}</a>
            <a href="sell.html">${tr("بِع في بيتنا", "Sell on Baytna")}</a>
        </div>
        <div>
            <h3>${tr("السياسات", "Policies")}</h3>
            <a href="about.html#delivery">${tr("التوصيل", "Delivery")}</a>
            <a href="about.html#payment">${tr("الدفع والأسعار", "Payment and prices")}</a>
            <a href="about.html#privacy">${tr("الخصوصية", "Privacy")}</a>
            <a href="about.html#reviews">${tr("التقييمات", "Reviews")}</a>
        </div>
        <div>
            <h3>${tr("حسابك", "Your account")}</h3>
            <a href="account.html">${tr("طلباتي", "My orders")}</a>
            <a href="cart.html">${tr("السلة", "Cart")}</a>
            <a href="about.html">${tr("عن بيتنا", "About Baytna")}</a>
            ${languageButtonHtml("footer__lang", true)}
        </div>
    </div>
    <div class="container footer__bottom">
        <p>&copy; ${new Date().getFullYear()} ${tr("بيتنا. مشروع طلابي لمادة INT424.", "Baytna. A student project for INT424.")}</p>
        <p>${tr("الأسعار بالدرهم الإماراتي وتشمل ضريبة القيمة المضافة 5%.", "Prices are in UAE dirhams and include 5% VAT.")}</p>
    </div>`;
    bindLanguageButtons(footer);
}

function showSetupNotice() {
    const main = $("main");
    if (!main || supabaseClient) return;
    const notice = document.createElement("div");
    notice.className = "container";
    notice.innerHTML = `<div class="alert alert--warn setup-notice">${tr(
        `<strong>قاعدة البيانات غير متصلة.</strong> أضف رابط مشروع Supabase والمفتاح العام في
        <code>js/config.js</code>، ثم شغّل <code>database/database.sql</code> في محرر SQL.`,
        `<strong>The database is not connected.</strong> Add your Supabase project URL and publishable key to
        <code>js/config.js</code>, then run <code>database/database.sql</code> in the SQL Editor.`)}</div>`;
    main.prepend(notice);
}

/* ---------- Start every page ---------- */
applyLanguage();

async function initLayout() {
    renderHeader(null, false, false);
    renderFooter();
    showSetupNotice();
    const user = await getCurrentUser();
    if (user) {
        renderHeader(user, false, false);
        const [admin, seller] = await Promise.all([checkIsAdmin(), checkIsSeller()]);
        if (admin || seller) renderHeader(user, admin, seller);
    }
}

initLayout();
