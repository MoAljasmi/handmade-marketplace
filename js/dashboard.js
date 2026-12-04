/*
 * dashboard.js - dashboard.html (administrators only)
 *   - calls the get_dashboard_stats() database function (RPC)
 *   - draws KPI cards, charts (Chart.js) and tables
 *   - UPDATE: restock a low-stock product (RLS: admins only)
 *   - SELECT pending home business requests, and approve or reject them
 *     with the review_business() function (administrators only)
 *   - SELECT every order with its items, and UPDATE orders.status to move
 *     an order forward (RLS: administrators only; a trigger allows only
 *     the next step, and cancelling puts the products back in stock)
 */

const CHART_COLORS = ["#173D33", "#BB6047", "#C9D5BC", "#28634F", "#E3A58E", "#52645A", "#8FA986"];
const charts = {};

function kpiHtml(label, value, note = "") {
    return `
    <div class="kpi">
        <p class="kpi__label">${label}</p>
        <p class="kpi__value">${value}</p>
        ${note ? `<p class="kpi__note">${note}</p>` : ""}
    </div>`;
}

function renderKpis(s) {
    $("#kpis").innerHTML = [
        kpiHtml(tr("إجمالي المبيعات", "Total sales"), formatMoney(s.total_sales), tr("بدون الطلبات الملغاة", "Excluding cancelled orders")),
        kpiHtml(tr("الطلبات", "Orders"), s.total_orders, tr(`${s.cancelled_orders} ملغي`, `${s.cancelled_orders} cancelled`)),
        kpiHtml(tr("متوسط الطلب", "Average order"), formatMoney(s.avg_order_value)),
        kpiHtml(tr("المنتجات", "Products"), s.total_products, tr(`${s.total_stock_units} قطعة في المخزون`, `${s.total_stock_units} units in stock`)),
        kpiHtml(tr("العملاء", "Customers"), s.total_customers),
        kpiHtml(tr("المشاريع المنزلية", "Home businesses"), s.total_businesses,
            s.pending_businesses ? tr(`${s.pending_businesses} بانتظار المراجعة`, `${s.pending_businesses} waiting for review`) : tr("لا توجد طلبات جديدة", "No new requests")),
        kpiHtml(tr("متوسط التقييم", "Average rating"), `${Number(s.avg_rating).toFixed(1)} &#9733;`, countLabel(s.total_reviews, REVIEW_FORMS)),
        kpiHtml(tr("مخزون منخفض", "Low stock"), s.low_stock.length, tr("5 قطع أو أقل", "5 units or fewer"))
    ].join("");
}

function drawChart(id, config) {
    if (typeof Chart === "undefined") {
        $(`#${id}`).replaceWith(Object.assign(document.createElement("p"), {
            className: "muted",
            textContent: tr("تعذّر تحميل الرسوم البيانية (تحقّق من اتصالك بالإنترنت).", "The charts could not load (check your internet connection).")
        }));
        return;
    }
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), config);
}

function renderCharts(s) {
    if (typeof Chart !== "undefined") {
        Chart.defaults.font.family = IS_EN
            ? '"Noto Sans", "Segoe UI", Arial, sans-serif'
            : '"Noto Sans Arabic", "Segoe UI", Tahoma, sans-serif';
        Chart.defaults.color = "#52645A";
    }
    // Arabic charts read right to left: the x axis is reversed and the y axis sits on the right
    const rtl = !IS_EN;
    const dateLocale = IS_EN ? "en-GB" : "ar-AE-u-nu-latn";
    const revenueLabel = tr("الإيرادات (درهم)", "Revenue (AED)");
    const common = {
        responsive: true,
        maintainAspectRatio: false,
        locale: dateLocale,
        plugins: { legend: { display: false }, tooltip: { rtl } }
    };
    const axes = { x: { reverse: rtl }, y: { beginAtZero: true, position: rtl ? "right" : "left" } };

    drawChart("chart-category", {
        type: "bar",
        data: {
            labels: s.sales_by_category.map(r => loc(r, "category")),
            datasets: [{ label: revenueLabel, data: s.sales_by_category.map(r => Number(r.revenue)), backgroundColor: CHART_COLORS[0], borderRadius: 8 }]
        },
        options: { ...common, scales: axes }
    });

    drawChart("chart-days", {
        type: "line",
        data: {
            labels: s.sales_last_14_days.map(r => new Date(r.day).toLocaleDateString(dateLocale, { day: "numeric", month: "short" })),
            datasets: [{ label: revenueLabel, data: s.sales_last_14_days.map(r => Number(r.revenue)), borderColor: CHART_COLORS[1], backgroundColor: "rgba(187,96,71,.12)", fill: true, tension: 0.3 }]
        },
        options: { ...common, scales: axes }
    });

    drawChart("chart-status", {
        type: "doughnut",
        data: {
            labels: s.orders_by_status.map(r => statusName(r.status)),
            datasets: [{ data: s.orders_by_status.map(r => r.orders), backgroundColor: CHART_COLORS }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", rtl }, tooltip: { rtl } } }
    });
}

function tableRows(rows, columns, empty) {
    if (!rows.length) return `<tr><td colspan="${columns.length}" class="muted">${empty}</td></tr>`;
    return rows.map(row => `<tr>${columns.map(col => `<td>${col(row)}</td>`).join("")}</tr>`).join("");
}

function renderTables(s) {
    $("#top-products").innerHTML = tableRows(s.top_products, [
        r => `<a href="product-detail.html?id=${r.product_id}">${dbText(loc(r, "name"))}</a>`,
        r => r.units_sold,
        r => formatMoney(r.revenue)
    ], tr("لا توجد مبيعات بعد.", "No sales yet."));

    $("#top-rated").innerHTML = tableRows(s.top_rated, [
        r => `<a href="product-detail.html?id=${r.product_id}">${dbText(loc(r, "name"))}</a>`,
        r => `${Number(r.avg_rating).toFixed(1)} &#9733;`,
        r => r.review_count
    ], tr("لا توجد تقييمات بعد.", "No reviews yet."));

    $("#low-stock").innerHTML = tableRows(s.low_stock, [
        r => `<a href="product-detail.html?id=${r.product_id}">${dbText(loc(r, "name"))}</a>`,
        r => `<span class="${r.stock === 0 ? "text-danger" : "text-warn"}">${r.stock}</span>`,
        r => `<form class="restock-form" data-product="${r.product_id}" data-stock="${r.stock}">
                 <label class="sr-only" for="restock-${r.product_id}">${tr("عدد القطع المضافة", "Units to add")}</label>
                 <input id="restock-${r.product_id}" type="number" min="1" max="500" value="10" required>
                 <button type="submit" class="btn btn--small">${tr("أضف للمخزون", "Add stock")}</button>
              </form>`
    ], tr("كل المنتجات لديها مخزون كافٍ.", "Every product has enough stock."));
}

async function restock(event) {
    const form = event.target.closest(".restock-form");
    if (!form) return;
    event.preventDefault();
    const add = Number(form.querySelector("input").value);
    if (!Number.isInteger(add) || add < 1) return;
    const newStock = Number(form.dataset.stock) + add;

    // UPDATE: only administrators pass the RLS policy on product
    const { error } = await supabaseClient
        .from("product")
        .update({ stock: newStock })
        .eq("product_id", Number(form.dataset.product));

    if (error) {
        showToast(friendlyError(error), "error");
        return;
    }
    showToast(tr(`أصبح المخزون ${newStock} قطعة`, `Stock is now ${newStock} units`));
    loadDashboard();
}

/* ---------- Home business requests ---------- */
function requestCardHtml(b) {
    const owner = b.owner || {};
    const otherName = IS_EN ? b.name_ar : b.name;
    const about = loc(b, "description");
    return `
    <article class="request-card">
        <div>
            <h3>${dbText(loc(b, "name"))}</h3>
            ${otherName ? `<p class="muted">${dbText(otherName)}</p>` : ""}
        </div>
        <div class="request-card__meta">
            <span>${escapeHtml(emirateName(b.city))}</span>
            <span>${tr("أُرسل", "Sent")} ${formatDate(b.created_at)}</span>
            ${owner.full_name ? `<span>${dbText(owner.full_name)}</span>` : ""}
            ${owner.email ? `<span dir="ltr">${escapeHtml(owner.email)}</span>` : ""}
            ${owner.phone ? `<span dir="ltr">${escapeHtml(owner.phone)}</span>` : ""}
        </div>
        ${about ? `<p dir="auto">${escapeHtml(about)}</p>` : `<p class="muted">${tr("لم يكتب نبذة عن المشروع.", "No description given.")}</p>`}
        <div class="row-actions">
            <button type="button" class="btn btn--small" data-review="${b.business_id}" data-approve="true">${tr("اعتماد المشروع", "Approve")}</button>
            <button type="button" class="btn btn--ghost btn--danger btn--small" data-review="${b.business_id}" data-approve="false">${tr("رفض", "Reject")}</button>
        </div>
    </article>`;
}

async function loadRequests() {
    const list = $("#business-requests");
    // SELECT pending requests with the owner's contact details (RLS: admins see every row)
    const { data, error } = await supabaseClient
        .from("businesses")
        .select("business_id, name, name_ar, city, description, description_ar, created_at, owner:customers(full_name, email, phone)")
        .eq("status", "pending")
        .order("created_at");
    if (error) {
        list.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    list.innerHTML = data.length
        ? data.map(requestCardHtml).join("")
        : `<p class="muted">${tr("لا توجد طلبات بانتظار المراجعة.", "No requests are waiting for review.")}</p>`;
}

async function reviewBusiness(event) {
    const button = event.target.closest("[data-review]");
    if (!button) return;
    const approve = button.dataset.approve === "true";
    if (!approve) {
        const name = button.closest(".request-card").querySelector("h3").innerHTML;
        const confirmed = await confirmDialog({
            title: tr(`رفض طلب ${name}؟`, `Reject ${name}?`),
            text: tr("يرى صاحب المشروع أن طلبه رُفض، ويستطيع تعديله وإرساله مرة أخرى.",
                     "The owner sees that the request was rejected and can edit it and send it again."),
            confirmLabel: tr("رفض الطلب", "Reject request")
        });
        if (!confirmed) return;
    }
    $all("button", button.parentElement).forEach(b => { b.disabled = true; });

    const { error } = await supabaseClient.rpc("review_business", {
        p_business_id: Number(button.dataset.review),
        p_approve: approve
    });
    if (error) {
        $all("button", button.parentElement).forEach(b => { b.disabled = false; });
        showToast(friendlyError(error), "error");
        if (error.code === "P0002") loadDashboard();
        return;
    }
    showToast(approve ? tr("اعتُمد المشروع، ويقدر صاحبه الآن يضيف منتجاته.", "The business was approved. Its owner can now add products.")
                      : tr("رُفض الطلب.", "The request was rejected."));
    loadDashboard();
}

/* ---------- Orders ----------
   Each home business presses "Ready for pickup" on My products. Here an
   administrator records the pickup from each business (one click). When
   every product is picked up the database moves the order to "Out for
   delivery", and the administrator marks it delivered. */
const OPEN = ["pending", "processing"];
const SHOP_STATES = {
    waiting: ["بانتظار تجهيز المشروع", "Waiting for the business", "pending"],
    team: ["بدون حساب بائع، يجهزه فريق بيتنا", "No seller account, prepared by Baytna", "muted"],
    ready: ["جاهز للاستلام", "Ready for pickup", "processing"],
    picked: ["تم الاستلام", "Picked up", "delivered"]
};
let adminOrders = [];
let orderFilter = "todo";

// The businesses in an order, each with its lines and where it stands
function orderShops(order) {
    const shops = new Map();
    order.order_items.forEach(item => {
        const product = item.product || {};
        const business = product.businesses || {};
        const id = business.business_id || product.business_id;
        if (!shops.has(id)) shops.set(id, { id, business, items: [] });
        shops.get(id).items.push(item);
    });
    return [...shops.values()].map(shop => {
        let state = null;   // no pickup steps once an order is cancelled
        if (order.status === "shipped" || order.status === "delivered") state = "picked";
        else if (OPEN.includes(order.status)) {
            if (shop.items.every(i => i.picked_up_at)) state = "picked";
            else if (shop.items.every(i => i.ready_at)) state = "ready";
            else state = shop.business.owner_id ? "waiting" : "team";
        }
        return { ...shop, state };
    });
}

// Waiting on the administrator: a business to pick up from, or a delivery
function needsAction(order) {
    if (order.status === "shipped") return true;
    return OPEN.includes(order.status) && orderShops(order).some(s => s.state === "ready" || s.state === "team");
}

const ORDER_FILTERS = [
    { key: "todo", names: ["تحتاج إجراء", "To do"], test: needsAction },
    { key: "all", names: ["الكل", "All"], test: () => true },
    ...["pending", "processing", "shipped", "delivered", "cancelled"].map(key => ({ key, test: o => o.status === key }))
];

function orderFiltersHtml() {
    return ORDER_FILTERS.map(f => {
        const label = f.names ? tr(f.names[0], f.names[1]) : statusName(f.key);
        const count = adminOrders.filter(f.test).length;
        return `<button type="button" class="chip" data-filter="${f.key}" aria-pressed="${f.key === orderFilter}">${label} <span class="chip__count">${count}</span></button>`;
    }).join("");
}

function orderShopHtml(shop) {
    const name = shop.business.name ? dbText(loc(shop.business, "name")) : "";
    const state = SHOP_STATES[shop.state];
    const canPickUp = shop.state === "ready" || shop.state === "team";
    const items = shop.items.map(item => {
        const p = item.product || {};
        return `
            <li>
                <a href="product-detail.html?id=${p.product_id}">${dbText(loc(p, "name"))}</a>
                <span class="muted">&times; ${item.quantity}</span>
                <span>${formatMoney(item.unit_price * item.quantity)}</span>
            </li>`;
    }).join("");
    return `
        <section class="order-shop">
            <header class="order-shop__head">
                <strong>${name}</strong>
                ${state ? `<span class="badge badge--${state[2]}">${tr(state[0], state[1])}</span>` : ""}
                ${canPickUp ? `<button type="button" class="btn btn--small" data-pickup="${shop.id}" data-shop="${escapeHtml(loc(shop.business, "name") || "")}">${tr("تم الاستلام", "Picked up")}</button>` : ""}
            </header>
            <ul class="order-card__items">${items}</ul>
        </section>`;
}

function adminOrderHtml(o) {
    const shops = orderShops(o);
    const phone = o.shipping_phone || "";
    let progress = "";
    if (OPEN.includes(o.status)) {
        const ready = shops.filter(s => s.state === "ready" || s.state === "picked").length;
        const picked = shops.filter(s => s.state === "picked").length;
        progress = `<p class="order-card__progress">${tr(
            `المشاريع في الطلب: ${shops.length} · جاهز ${ready} · تم الاستلام ${picked}`,
            `Businesses in this order: ${shops.length} · ready ${ready} · picked up ${picked}`)}</p>`;
    }
    let actions = "";
    if (o.status === "shipped") {
        actions = `<button type="button" class="btn btn--small" data-deliver>${tr("تم التوصيل", "Delivered")}</button>`;
    } else if (OPEN.includes(o.status)) {
        actions = `<button type="button" class="btn btn--ghost btn--danger btn--small" data-cancel-order>${tr("إلغاء الطلب", "Cancel order")}</button>`;
    }
    return `
    <article class="order-card" data-order="${o.order_id}" data-status="${escapeHtml(o.status)}">
        <header class="order-card__head">
            <div>
                <h3>${tr("طلب رقم", "Order")} #${o.order_id}</h3>
                <p class="muted">${formatDate(o.order_date)} &middot; ${escapeHtml(paymentName(o.payment_method))}</p>
            </div>
            <span class="badge badge--status badge--${escapeHtml(o.status)}">${escapeHtml(statusName(o.status))}</span>
        </header>
        <div class="order-card__delivery">
            <p><strong>${dbText(o.shipping_name)}</strong> &middot; <a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ""))}" dir="ltr">${escapeHtml(phone)}</a></p>
            <p>${escapeHtml(emirateName(o.shipping_city))} &middot; ${dbText(o.shipping_address)}</p>
            ${o.notes ? `<p class="muted">${tr("ملاحظات:", "Notes:")} ${dbText(o.notes)}</p>` : ""}
        </div>
        ${progress}
        <div class="order-shops">${shops.map(orderShopHtml).join("")}</div>
        <footer class="order-card__foot">
            <strong>${tr("الإجمالي", "Total")} ${formatMoney(o.total)}</strong>
            ${actions}
        </footer>
    </article>`;
}

function renderOrders() {
    $("#order-filters").innerHTML = orderFiltersHtml();
    const filter = ORDER_FILTERS.find(f => f.key === orderFilter);
    const shown = adminOrders.filter(filter.test);
    $("#admin-orders").innerHTML = shown.length
        ? shown.map(adminOrderHtml).join("")
        : `<p class="muted">${orderFilter === "todo"
            ? tr("لا توجد طلبات تحتاج إجراء الآن. الطلبات التي تنتظر تجهيز المشاريع تجدها في «الكل».",
                 "No orders need action right now. Orders waiting for their businesses are under “All”.")
            : tr("لا توجد طلبات بهذه الحالة.", "No orders have this status.")}</p>`;
}

async function loadOrders() {
    // SELECT the latest orders with their items, products and home businesses
    // (RLS: customers see only their own orders, administrators see every order)
    const { data, error } = await supabaseClient
        .from("orders")
        .select("order_id, order_date, status, shipping_name, shipping_phone, shipping_city, shipping_address, payment_method, notes, total, order_items(quantity, unit_price, ready_at, picked_up_at, product(product_id, name, name_ar, business_id, businesses(business_id, name, name_ar, owner_id)))")
        .order("order_date", { ascending: false })
        .limit(100);
    if (error) {
        $("#admin-orders").innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    adminOrders = data;
    renderOrders();
}

function filterOrders(event) {
    const chip = event.target.closest("[data-filter]");
    if (!chip) return;
    orderFilter = chip.dataset.filter;
    renderOrders();
    $(`[data-filter="${orderFilter}"]`).focus();
}

// After any change: show the result and reload (totals, charts and stock change too)
function orderChanged(error, message) {
    if (error) {
        showToast(friendlyError(error), "error");
        loadOrders();
        return;
    }
    showToast(message);
    loadDashboard();
}

// RPC confirm_pickup: the database checks that the business marked its
// products ready, and moves the order to "Out for delivery" after the last pickup
async function pickUp(card, id, button) {
    const { data: status, error } = await supabaseClient.rpc("confirm_pickup", {
        p_order_id: id,
        p_business_id: Number(button.dataset.pickup)
    });
    const shop = button.dataset.shop;
    orderChanged(error, status === "shipped"
        ? tr(`استُلمت كل منتجات الطلب #${id}، وهو الآن قيد التوصيل.`, `Everything in order #${id} is picked up. It is now out for delivery.`)
        : tr(`سُجّل استلام منتجات ${shop} من الطلب #${id}.`, `Pickup from ${shop} recorded for order #${id}.`));
}

// UPDATE orders.status, only if the order still has the status shown on the page
async function setOrderStatus(card, id, next) {
    const { data, error } = await supabaseClient
        .from("orders")
        .update({ status: next })
        .eq("order_id", id)
        .eq("status", card.dataset.status)
        .select("order_id");
    orderChanged(error || (data.length ? null : { message: "Order status cannot change" }),
                 tr(`الطلب #${id} أصبح: ${statusName(next)}`, `Order #${id} is now: ${statusName(next)}`));
}

async function onOrderClick(event) {
    const button = event.target.closest("[data-pickup], [data-deliver], [data-cancel-order]");
    if (!button) return;
    const card = button.closest("[data-order]");
    const id = Number(card.dataset.order);

    if ("cancelOrder" in button.dataset) {
        const confirmed = await confirmDialog({
            title: tr(`إلغاء الطلب رقم #${id}؟`, `Cancel order #${id}?`),
            text: tr("ترجع المنتجات إلى المخزون، ولا يمكن التراجع عن الإلغاء.",
                     "The products go back in stock. A cancelled order can't be restored."),
            confirmLabel: tr("إلغاء الطلب", "Cancel order")
        });
        if (!confirmed) return;
    }
    $all("button", card).forEach(b => { b.disabled = true; });
    if ("pickup" in button.dataset) await pickUp(card, id, button);
    else await setOrderStatus(card, id, "deliver" in button.dataset ? "delivered" : "cancelled");
}

async function loadDashboard() {
    const { data, error } = await supabaseClient.rpc("get_dashboard_stats");
    const page = $("#dashboard");
    // Not an administrator: only a short notice, without the page title or any figures
    if (error && error.code === "42501") {
        $("#dashboard-head").hidden = true;
        page.innerHTML = `
        <div class="empty-state empty-state--wide">
            <img class="empty-icon" src="${BRAND.icon}" alt="">
            <h1>${tr("للمشرفين فقط", "Administrators only")}</h1>
            <p>${tr("ليس لديك صلاحية لمشاهدة هذه الصفحة.", "You don't have permission to view this page.")}</p>
        </div>`;
        page.hidden = false;
        return;
    }
    $("#dashboard-head").hidden = false;
    page.hidden = false;
    if (error) {
        showToast(friendlyError(error), "error");
        return;
    }
    const time = new Date().toLocaleTimeString(IS_EN ? "en-GB" : "ar-AE-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
    $("#updated-at").textContent = tr(`آخر تحديث ${time}`, `Last updated ${time}`);
    renderKpis(data);
    renderCharts(data);
    renderTables(data);
    loadRequests();
    loadOrders();
}

async function initDashboard() {
    const user = await requireLogin();
    if (!user) return;
    $("#low-stock").addEventListener("submit", restock);
    $("#business-requests").addEventListener("click", reviewBusiness);
    $("#order-filters").addEventListener("click", filterOrders);
    $("#admin-orders").addEventListener("click", onOrderClick);
    $("#refresh").addEventListener("click", loadDashboard);
    loadDashboard();
}

initDashboard();
