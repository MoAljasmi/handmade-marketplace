/*
 * my-products.js - my-products.html (owners of an approved home business)
 *   SELECT  the seller's own products (product_catalog filtered by business_id)
 *           and their sales (get_seller_stats function)
 *   INSERT  a new product, with its photo uploaded to Supabase Storage
 *   UPDATE  the text, price, stock and photo of a product
 *   DELETE  a product that has never been ordered
 *   RPC     get_seller_orders(): the order lines of the seller's products,
 *           without the customer's name, phone or address
 *   The product form opens under the products table from "Add a product"
 *   or a row's "Edit" button.
 *   The RLS policies on product only let a user change the products of
 *   their own approved business, so this page cannot touch anyone else's.
 */

const PHOTO_BUCKET = "product-images";
const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const PHOTO_MAX_BYTES = 2 * 1024 * 1024;   // 2 MB, the same limit as the storage bucket
const PRODUCT_COLUMNS = "product_id, name, name_ar, description, description_ar, materials, materials_ar, price, stock, image_url, category_id, category_name, category_name_ar, created_at";

let seller = null;          // the logged-in user
let sellerBusiness = null;  // their approved business
let sellerProducts = [];
let sellerSales = new Map(); // product_id -> { units_sold, revenue }
let categories = [];
let editingId = null;       // product being edited, or null when adding a new one

/* ---------- Gates: no business yet, or not approved yet ---------- */
function showGate(business) {
    const pending = business && business.status === "pending";
    const title = !business
        ? tr("ليس لديك مشروع منزلي بعد", "You don't have a home business yet")
        : pending
            ? tr("طلب مشروعك قيد المراجعة", "Your business is being reviewed")
            : tr("لم يُقبل طلب مشروعك", "Your business was not approved");
    const text = !business
        ? tr("سجّل مشروعك المنزلي أولًا. بعد موافقة فريق بيتنا تضيف منتجاتك من هذه الصفحة.",
             "Register your home business first. Once the Baytna team approves it, you add your products on this page.")
        : pending
            ? tr("تقدر تضيف منتجاتك بعد موافقة فريق بيتنا على طلبك.", "You can add your products once the Baytna team approves your request.")
            : tr("عدّل بيانات مشروعك وأعد إرسال الطلب للمراجعة.", "Edit your business details and send the request again for review.");
    $("#seller-links").innerHTML = "";
    $("#seller").innerHTML = `
    <div class="empty-state">
        <img class="empty-icon" src="${BRAND.icon}" alt="">
        ${business ? `<p>${businessStatusBadge(business.status)}</p>` : ""}
        <h2>${title}</h2>
        <p>${text}</p>
        <a href="sell.html" class="btn">${business ? tr("بيانات مشروعي", "My business details") : tr("سجّل مشروعك", "Register your business")}</a>
    </div>`;
}

/* ---------- Page layout ---------- */
function sellerKpi(label, value, note = "") {
    return `
    <div class="kpi">
        <p class="kpi__label">${label}</p>
        <p class="kpi__value">${value}</p>
        ${note ? `<p class="kpi__note">${note}</p>` : ""}
    </div>`;
}

function categoryOptionsHtml() {
    return categories.map(c => `<option value="${c.category_id}">${escapeHtml(loc(c, "name"))}</option>`).join("");
}

/* The form is hidden until the seller clicks "Add a product" or "Edit";
   it opens under the products table. */
function productFormHtml() {
    return `
    <form id="product-form" class="card form product-form" novalidate hidden aria-labelledby="product-form-title">
        <h2 id="product-form-title">${tr("أضف منتجًا", "Add a product")}</h2>
        <div class="field-grid field-grid--3">
            <div class="field">
                <label for="pCategory">${tr("القسم", "Category")}</label>
                <select id="pCategory" name="category" required>
                    <option value="">${tr("اختر القسم", "Choose a category")}</option>
                    ${categoryOptionsHtml()}
                </select>
            </div>
            <div class="field">
                <label for="pPrice">${tr("السعر (درهم، شامل الضريبة)", "Price (AED, VAT included)")}</label>
                <input type="number" id="pPrice" name="price" min="1" max="100000" step="0.01" inputmode="decimal" required>
            </div>
            <div class="field">
                <label for="pStock">${tr("الكمية في المخزون", "Units in stock")}</label>
                <input type="number" id="pStock" name="stock" min="0" max="10000" step="1" inputmode="numeric" required>
            </div>
        </div>
        <div class="field-grid">
            <div class="field">
                <label for="pNameAr">${tr("اسم المنتج بالعربي", "Product name in Arabic")}</label>
                <input type="text" id="pNameAr" name="nameAr" dir="rtl" lang="ar" maxlength="120" required>
            </div>
            <div class="field">
                <label for="pName">${tr("اسم المنتج بالإنجليزي", "Product name in English")}</label>
                <input type="text" id="pName" name="nameEn" dir="ltr" lang="en" maxlength="120" required>
            </div>
        </div>
        <div class="field-grid">
            <div class="field">
                <label for="pDescAr">${tr("الوصف بالعربي", "Description in Arabic")}</label>
                <textarea id="pDescAr" name="descriptionAr" dir="rtl" lang="ar" rows="3" maxlength="2000" required></textarea>
            </div>
            <div class="field">
                <label for="pDesc">${tr("الوصف بالإنجليزي", "Description in English")}</label>
                <textarea id="pDesc" name="descriptionEn" dir="ltr" lang="en" rows="3" maxlength="2000" required></textarea>
            </div>
        </div>
        <div class="field-grid">
            <div class="field">
                <label for="pMaterialsAr">${tr("المواد بالعربي", "Materials in Arabic")}</label>
                <input type="text" id="pMaterialsAr" name="materialsAr" dir="rtl" lang="ar" maxlength="160">
            </div>
            <div class="field">
                <label for="pMaterials">${tr("المواد بالإنجليزي", "Materials in English")}</label>
                <input type="text" id="pMaterials" name="materialsEn" dir="ltr" lang="en" maxlength="160">
            </div>
        </div>
        <div class="field">
            <label for="pPhoto">${tr("صورة المنتج", "Product photo")}</label>
            <div class="photo-field">
                <img id="photo-preview" class="photo-preview" src="images/categories/gifts.svg" alt="" width="72" height="90">
                <input type="file" id="pPhoto" name="photo" accept="image/jpeg,image/png,image/webp" aria-describedby="photo-hint">
            </div>
            <p id="photo-hint" class="hint">${tr("JPG أو PNG أو WebP، حتى 2 ميجابايت. الصورة الطولية (4:5) تظهر بأفضل شكل.",
                                                "JPG, PNG or WebP, up to 2 MB. A portrait (4:5) photo looks best.")}</p>
        </div>
        <div id="product-message" class="alert" hidden></div>
        <div class="form-actions">
            <button type="submit" class="btn">${tr("أضف المنتج", "Add product")}</button>
            <button type="button" id="close-form" class="btn btn--ghost">${tr("إلغاء", "Cancel")}</button>
        </div>
    </form>`;
}

function renderLayout() {
    const name = dbText(loc(sellerBusiness, "name"));
    $("#seller-subtitle").innerHTML = tr(`منتجات ${name}. أضف منتجاتك وحدّث أسعارها ومخزونها.`,
                                         `Products of ${name}. Add your products and keep their prices and stock up to date.`);
    $("#seller-links").innerHTML = `
        <a href="${projectUrl(sellerBusiness.name)}" class="btn btn--ghost">${tr("صفحة مشروعي", "My business page")}</a>
        <a href="account.html#business" class="btn btn--ghost">${tr("إدارة المشروع", "Manage business")}</a>`;

    $("#seller").innerHTML = `
    <section id="seller-kpis" class="kpi-grid" aria-label="${tr("أرقام مشروعك", "Your figures")}"></section>
    <div class="seller-layout">
        <section class="card seller-products" aria-labelledby="seller-products-title">
            <div class="card-head">
                <h2 id="seller-products-title">${tr("منتجات المشروع", "Your products")}</h2>
                <button type="button" id="add-product" class="btn btn--small" aria-expanded="false" aria-controls="product-form">
                    <span aria-hidden="true">+</span> ${tr("أضف منتجًا", "Add a product")}
                </button>
            </div>
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th scope="col">${tr("المنتج", "Product")}</th>
                            <th scope="col">${tr("السعر", "Price")}</th>
                            <th scope="col">${tr("المخزون", "Stock")}</th>
                            <th scope="col">${tr("المبيع", "Sold")}</th>
                            <th scope="col"><span class="sr-only">${tr("إجراءات", "Actions")}</span></th>
                        </tr>
                    </thead>
                    <tbody id="seller-rows"></tbody>
                </table>
            </div>
        </section>
        ${productFormHtml()}
        <section class="card seller-orders" aria-labelledby="seller-orders-title">
            <div class="card-head">
                <h2 id="seller-orders-title">${tr("طلبات منتجاتي", "Orders for my products")}</h2>
                <span id="seller-orders-badge"></span>
            </div>
            <p class="muted">${tr("جهّز منتجات كل طلب جديد خلال يومي عمل ثم اضغط «جاهز للاستلام». فريق بيتنا يستلمها منك ويوصلها للعميل، والدفع عند الاستلام.",
                                  "Prepare the products of each new order within two working days, then press “Ready for pickup”. The Baytna team collects them from you and delivers them; the customer pays on delivery.")}</p>
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th scope="col">${tr("الطلب", "Order")}</th>
                            <th scope="col">${tr("التاريخ", "Date")}</th>
                            <th scope="col">${tr("المنتجات", "Products")}</th>
                            <th scope="col">${tr("الإمارة", "Emirate")}</th>
                            <th scope="col">${tr("الحالة", "Status")}</th>
                            <th scope="col"><span class="sr-only">${tr("التجهيز", "Preparation")}</span></th>
                        </tr>
                    </thead>
                    <tbody id="seller-order-rows">
                        <tr><td colspan="6" class="muted">${tr("جارٍ التحميل...", "Loading...")}</td></tr>
                    </tbody>
                </table>
            </div>
        </section>
    </div>`;

    const form = $("#product-form");
    form.addEventListener("submit", saveProduct);
    form.photo.addEventListener("change", previewPhoto);
    $("#close-form").addEventListener("click", () => closeForm(true));
    $("#add-product").addEventListener("click", onAddClick);
    $("#seller-rows").addEventListener("click", onRowClick);
    $("#seller-order-rows").addEventListener("click", markReady);
}

function renderKpis() {
    const units = sellerProducts.reduce((sum, p) => sum + Number(p.stock), 0);
    const sold = [...sellerSales.values()].reduce((sum, s) => sum + Number(s.units_sold), 0);
    const revenue = [...sellerSales.values()].reduce((sum, s) => sum + Number(s.revenue), 0);
    const low = sellerProducts.filter(p => p.stock <= 5).length;
    $("#seller-kpis").innerHTML = [
        sellerKpi(tr("المنتجات", "Products"), sellerProducts.length, low ? tr(`${low} بمخزون منخفض`, `${low} low on stock`) : ""),
        sellerKpi(tr("في المخزون", "In stock"), units, tr("قطعة", "units")),
        sellerKpi(tr("القطع المباعة", "Units sold"), sold, tr("بدون الطلبات الملغاة", "Excluding cancelled orders")),
        sellerKpi(tr("إيرادات المبيعات", "Sales revenue"), formatMoney(revenue))
    ].join("");
}

function stockCell(stock) {
    const css = stock <= 0 ? "stock--out" : stock <= 5 ? "stock--low" : "stock--in";
    return `<span class="${css}">${stock}</span>`;
}

function renderRows() {
    const rows = $("#seller-rows");
    if (!sellerProducts.length) {
        rows.innerHTML = `<tr><td colspan="5" class="muted">${tr("لم تضف أي منتج بعد. اضغط «أضف منتجًا» لإضافة أول منتج.", "You haven't added any products yet. Click Add a product to add your first one.")}</td></tr>`;
        return;
    }
    rows.innerHTML = sellerProducts.map(p => {
        const name = loc(p, "name");
        const sales = sellerSales.get(Number(p.product_id));
        return `
        <tr>
            <td>
                <div class="product-cell">
                    <img class="table-thumb" src="${escapeHtml(productImage(p))}" alt="" width="48" height="60" loading="lazy">
                    <span>
                        <a href="product-detail.html?id=${p.product_id}">${dbText(name)}</a><br>
                        <span class="muted small-link">${dbText(loc(p, "category_name"))}</span>
                    </span>
                </div>
            </td>
            <td>${formatMoney(p.price)}</td>
            <td>${stockCell(p.stock)}</td>
            <td>${sales ? sales.units_sold : 0}</td>
            <td>
                <div class="row-actions">
                    <button type="button" class="btn btn--ghost btn--small" data-edit="${p.product_id}"
                        aria-label="${escapeHtml(tr(`تعديل ${name}`, `Edit ${name}`))}">${tr("تعديل", "Edit")}</button>
                    <button type="button" class="btn btn--ghost btn--danger btn--small" data-delete="${p.product_id}"
                        aria-label="${escapeHtml(tr(`حذف ${name}`, `Delete ${name}`))}">${tr("حذف", "Delete")}</button>
                </div>
            </td>
        </tr>`;
    }).join("");
}

/* ---------- Loading ---------- */
async function loadProducts() {
    const [products, sales] = await Promise.all([
        supabaseClient
            .from("product_catalog")
            .select(PRODUCT_COLUMNS)
            .eq("business_id", sellerBusiness.business_id)
            .order("created_at", { ascending: false }),
        supabaseClient.rpc("get_seller_stats")
    ]);
    if (products.error || sales.error) {
        showToast(friendlyError(products.error || sales.error), "error");
        return;
    }
    sellerProducts = products.data;
    sellerSales = new Map(sales.data.map(s => [Number(s.product_id), s]));
    renderKpis();
    renderRows();
}

/* Orders that include this seller's products. Baytna delivers, so the
   seller sees what to prepare but not who ordered it or where they live. */
const SELLER_STEPS = {
    todo: ["بانتظار تجهيزك", "Waiting for you", "pending"],
    ready: ["جاهز، بانتظار الاستلام", "Ready, waiting for pickup", "processing"],
    picked: ["استلمه فريق بيتنا", "Picked up by Baytna", "delivered"]
};

// One entry per order, with this seller's lines in it
function groupSellerOrders(lines) {
    const orders = new Map();
    lines.forEach(line => {
        if (!orders.has(line.order_id)) orders.set(line.order_id, { ...line, lines: [] });
        orders.get(line.order_id).lines.push(line);
    });
    return [...orders.values()];
}

// The seller's own part of an open order: to prepare, ready or picked up
function sellerStep(order) {
    if (order.status !== "pending" && order.status !== "processing") return null;
    if (order.lines.every(l => l.picked_up_at)) return "picked";
    if (order.lines.every(l => l.ready_at)) return "ready";
    return "todo";
}

function sellerOrderRowHtml(order) {
    const step = sellerStep(order);
    const badge = step
        ? `<span class="badge badge--${SELLER_STEPS[step][2]}">${tr(SELLER_STEPS[step][0], SELLER_STEPS[step][1])}</span>`
        : `<span class="badge badge--status badge--${escapeHtml(order.status)}">${escapeHtml(statusName(order.status))}</span>`;
    const products = order.lines.map(l =>
        `<a href="product-detail.html?id=${l.product_id}">${dbText(loc(l, "name"))}</a> <span class="muted">&times; ${l.quantity}</span>`).join("<br>");
    return `
        <tr>
            <td>#${order.order_id}</td>
            <td>${formatDate(order.order_date)}</td>
            <td>${products}</td>
            <td>${escapeHtml(emirateName(order.shipping_city))}</td>
            <td>${badge}</td>
            <td>${step === "todo"
                ? `<button type="button" class="btn btn--small" data-ready="${order.order_id}">${tr("جاهز للاستلام", "Ready for pickup")}</button>`
                : ""}</td>
        </tr>`;
}

async function loadSellerOrders() {
    const rows = $("#seller-order-rows");
    const { data, error } = await supabaseClient.rpc("get_seller_orders");
    if (error) {
        rows.innerHTML = `<tr><td colspan="6"><p class="alert alert--error">${escapeHtml(friendlyError(error))}</p></td></tr>`;
        return;
    }
    const orders = groupSellerOrders(data);
    const toPrepare = orders.filter(o => sellerStep(o) === "todo").length;
    $("#seller-orders-badge").innerHTML = toPrepare
        ? `<span class="badge badge--pending">${tr(`بانتظار التجهيز: ${toPrepare}`, `To prepare: ${toPrepare}`)}</span>`
        : "";
    rows.innerHTML = orders.length
        ? orders.map(sellerOrderRowHtml).join("")
        : `<tr><td colspan="6" class="muted">${tr("لا توجد طلبات على منتجاتك بعد.", "There are no orders for your products yet.")}</td></tr>`;
}

// One click: the database marks only this seller's products in the order
async function markReady(event) {
    const button = event.target.closest("[data-ready]");
    if (!button) return;
    const id = Number(button.dataset.ready);
    button.disabled = true;
    const { error } = await supabaseClient.rpc("mark_order_ready", { p_order_id: id });
    if (error) {
        button.disabled = false;
        showToast(friendlyError(error), "error");
        loadSellerOrders();
        return;
    }
    showToast(tr(`طلب #${id} جاهز للاستلام. سيمرّ فريق بيتنا لاستلامه منك.`,
                 `Order #${id} is ready for pickup. The Baytna team will collect it from you.`));
    loadSellerOrders();
}

/* ---------- Photo upload (Supabase Storage) ---------- */
function previewPhoto() {
    const file = $("#product-form").photo.files[0];
    const preview = $("#photo-preview");
    if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
    if (!file) {
        preview.src = currentPhotoUrl() || "images/categories/gifts.svg";
        return;
    }
    const url = URL.createObjectURL(file);
    preview.dataset.objectUrl = url;
    preview.src = url;
}

function currentPhotoUrl() {
    const product = sellerProducts.find(p => Number(p.product_id) === editingId);
    return product ? product.image_url : null;
}

/* Photos are saved in a folder named after the user's id. The storage
   policy only accepts uploads into that folder from an approved seller. */
async function uploadPhoto(file) {
    const path = `${seller.id}/${Date.now()}.${PHOTO_TYPES[file.type]}`;
    const { error } = await supabaseClient.storage
        .from(PHOTO_BUCKET)
        .upload(path, file, { contentType: file.type, cacheControl: "31536000", upsert: false });
    if (error) return { error };
    const { data } = supabaseClient.storage.from(PHOTO_BUCKET).getPublicUrl(path);
    return { url: data.publicUrl, path };
}

/* The storage path of a photo this seller uploaded, or null for any other picture */
function ownPhotoPath(url) {
    const marker = `/storage/v1/object/public/${PHOTO_BUCKET}/`;
    const at = (url || "").indexOf(marker);
    if (at < 0) return null;
    const path = decodeURIComponent(url.slice(at + marker.length));
    return path.startsWith(`${seller.id}/`) ? path : null;
}

async function removePhoto(path) {
    if (!path) return;
    const { error } = await supabaseClient.storage.from(PHOTO_BUCKET).remove([path]);
    if (error) console.warn("Old photo was not removed", error.message);
}

/* ---------- Add / edit ---------- */
function readForm(form) {
    return {
        category_id: Number(form.category.value),
        name_ar: form.nameAr.value.trim(),
        name: form.nameEn.value.trim(),
        description_ar: form.descriptionAr.value.trim(),
        description: form.descriptionEn.value.trim(),
        materials_ar: form.materialsAr.value.trim() || null,
        materials: form.materialsEn.value.trim() || null,
        price: Number(form.price.value),
        stock: Number(form.stock.value)
    };
}

function validateProduct(form, v, file) {
    if (!v.category_id) return [form.category, tr("اختر القسم.", "Choose a category.")];
    if (v.name_ar.length < 2) return [form.nameAr, tr("اكتب اسم المنتج بالعربي.", "Enter the product name in Arabic.")];
    if (v.name.length < 2) return [form.nameEn, tr("اكتب اسم المنتج بالإنجليزي.", "Enter the product name in English.")];
    if (/[؀-ۿ]/.test(v.name)) return [form.nameEn, tr("اكتب الاسم الإنجليزي بحروف إنجليزية.", "Write the English name in English letters.")];
    if (!v.description_ar) return [form.descriptionAr, tr("اكتب وصف المنتج بالعربي.", "Enter the description in Arabic.")];
    if (!v.description) return [form.descriptionEn, tr("اكتب وصف المنتج بالإنجليزي.", "Enter the description in English.")];
    if (!/^\d+(\.\d{1,2})?$/.test(form.price.value) || v.price < 1 || v.price > 100000) {
        return [form.price, tr("اكتب سعرًا من 1 إلى 100,000 درهم.", "Enter a price from AED 1 to AED 100,000.")];
    }
    if (form.stock.value === "" || !Number.isInteger(v.stock) || v.stock < 0 || v.stock > 10000) {
        return [form.stock, tr("اكتب كمية من 0 إلى 10,000.", "Enter a stock from 0 to 10,000.")];
    }
    if (!file && !editingId) return [form.photo, tr("أضف صورة للمنتج.", "Add a photo of the product.")];
    if (file && !PHOTO_TYPES[file.type]) return [form.photo, tr("اختر صورة بصيغة JPG أو PNG أو WebP.", "Choose a JPG, PNG or WebP photo.")];
    if (file && file.size > PHOTO_MAX_BYTES) return [form.photo, tr("حجم الصورة أكبر من 2 ميجابايت.", "The photo is larger than 2 MB.")];
    return null;
}

async function saveProduct(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#product-message");
    const button = form.querySelector("button[type=submit]");
    const values = readForm(form);
    const file = form.photo.files[0];

    const problem = validateProduct(form, values, file);
    if (problem) {
        showMessage(message, problem[1], "error");
        problem[0].focus();
        return;
    }

    showMessage(message, "");
    button.disabled = true;
    const oldPhoto = editingId ? currentPhotoUrl() : null;
    let upload = null;
    if (file) {
        upload = await uploadPhoto(file);
        if (upload.error) {
            button.disabled = false;
            showMessage(message, tr("تعذّر رفع الصورة. حاول مرة أخرى.", "The photo could not be uploaded. Please try again."), "error");
            console.error(upload.error);
            return;
        }
        values.image_url = upload.url;
    }

    // INSERT a new product into the seller's business, or UPDATE one of theirs
    const query = editingId
        ? supabaseClient.from("product").update(values).eq("product_id", editingId)
        : supabaseClient.from("product").insert({ ...values, business_id: sellerBusiness.business_id });
    const { data, error } = await query.select("product_id");
    button.disabled = false;

    if (error || !data.length) {
        if (upload) removePhoto(upload.path);
        showMessage(message, error ? friendlyError(error) : tr("ليست لديك صلاحية لتعديل هذا المنتج.", "You are not allowed to change this product."), "error");
        return;
    }

    if (upload && oldPhoto) removePhoto(ownPhotoPath(oldPhoto));
    showToast(editingId ? tr("حُفظت تعديلات المنتج.", "The product was updated.") : tr("أُضيف المنتج إلى المتجر.", "The product was added to the shop."));
    closeForm(true);
    await loadProducts();
}

function startEdit(id) {
    const p = sellerProducts.find(row => Number(row.product_id) === id);
    if (!p) return;
    editingId = id;
    const form = $("#product-form");
    form.reset();
    form.category.value = String(p.category_id);
    form.nameAr.value = p.name_ar || "";
    form.nameEn.value = p.name || "";
    form.descriptionAr.value = p.description_ar || "";
    form.descriptionEn.value = p.description || "";
    form.materialsAr.value = p.materials_ar || "";
    form.materialsEn.value = p.materials || "";
    form.price.value = p.price;
    form.stock.value = p.stock;
    previewPhoto();
    $("#product-form-title").textContent = tr(`تعديل ${loc(p, "name")}`, `Edit ${loc(p, "name")}`);
    form.querySelector("button[type=submit]").textContent = tr("حفظ التعديلات", "Save changes");
    showMessage($("#product-message"), "");
    showForm();
}

function resetForm() {
    editingId = null;
    const form = $("#product-form");
    form.reset();
    previewPhoto();
    $("#product-form-title").textContent = tr("أضف منتجًا", "Add a product");
    form.querySelector("button[type=submit]").textContent = tr("أضف المنتج", "Add product");
    showMessage($("#product-message"), "");
}

function showForm() {
    const form = $("#product-form");
    form.hidden = false;
    $("#add-product").setAttribute("aria-expanded", String(!editingId));
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    form.category.focus({ preventScroll: true });
}

function closeForm(focusButton) {
    resetForm();
    $("#product-form").hidden = true;
    $("#add-product").setAttribute("aria-expanded", "false");
    if (focusButton) $("#add-product").focus();
}

/* "Add a product" opens an empty form, switches from editing to adding,
   or closes the form when it is already open for a new product */
function onAddClick() {
    if (!$("#product-form").hidden && !editingId) {
        closeForm(false);
        return;
    }
    resetForm();
    showForm();
}

/* ---------- Delete ---------- */
async function deleteProduct(button) {
    const id = Number(button.dataset.delete);
    const product = sellerProducts.find(p => Number(p.product_id) === id);
    const confirmed = await confirmDialog({
        title: tr(`حذف «${product ? dbText(loc(product, "name")) : "#" + id}»؟`,
                  `Delete “${product ? dbText(loc(product, "name")) : "#" + id}”?`),
        text: tr("يختفي المنتج وصورته من المتجر، ولا يمكن التراجع عن الحذف.",
                 "The product and its photo leave the shop. This can't be undone."),
        confirmLabel: tr("حذف المنتج", "Delete product")
    });
    if (!confirmed) return;
    button.disabled = true;

    // DELETE: allowed only for the owner's products; orders keep a foreign key to product
    const { data, error } = await supabaseClient
        .from("product")
        .delete()
        .eq("product_id", id)
        .select("product_id");
    button.disabled = false;

    if (error && error.code === "23503") {
        showToast(tr("هذا المنتج موجود في طلبات سابقة، لذلك لا يمكن حذفه. اجعل مخزونه 0 ليتوقف بيعه.",
                     "This product is part of earlier orders, so it can't be deleted. Set its stock to 0 to stop selling it."), "error");
        return;
    }
    if (error || !data.length) {
        showToast(error ? friendlyError(error) : tr("ليست لديك صلاحية لحذف هذا المنتج.", "You are not allowed to delete this product."), "error");
        return;
    }
    if (product) removePhoto(ownPhotoPath(product.image_url));
    if (editingId === id) closeForm(false);
    showToast(tr("حُذف المنتج.", "The product was deleted."));
    await loadProducts();
}

function onRowClick(event) {
    const edit = event.target.closest("[data-edit]");
    if (edit) {
        startEdit(Number(edit.dataset.edit));
        return;
    }
    const remove = event.target.closest("[data-delete]");
    if (remove) deleteProduct(remove);
}

/* ---------- Start ---------- */
async function initSeller() {
    if (!supabaseClient) {
        $("#seller").innerHTML = "";
        return;
    }
    seller = await requireLogin();
    if (!seller) return;

    const [business, cats] = await Promise.all([
        supabaseClient
            .from("businesses")
            .select("business_id, name, name_ar, city, status")
            .eq("owner_id", seller.id)
            .maybeSingle(),
        supabaseClient
            .from("category")
            .select("category_id, name, name_ar")
            .order(IS_EN ? "name" : "name_ar")
    ]);
    if (business.error || cats.error) {
        $("#seller").innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(business.error || cats.error))}</p>`;
        return;
    }
    if (!business.data || business.data.status !== "approved") {
        showGate(business.data);
        return;
    }

    sellerBusiness = business.data;
    categories = cats.data;
    renderLayout();
    await Promise.all([loadProducts(), loadSellerOrders()]);
}

initSeller();
