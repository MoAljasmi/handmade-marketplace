/*
 * dashboard.js - dashboard.html (administrators only)
 *   - calls the get_dashboard_stats() database function (RPC)
 *   - draws KPI cards, charts (Chart.js) and tables
 *   - UPDATE: restock a low-stock product (RLS: admins only)
 *   - SELECT pending home business requests, and approve or reject them
 *     with the review_business() function (administrators only)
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
    // Rejecting asks for a second click
    if (!approve && !button.classList.contains("is-confirming")) {
        button.classList.add("is-confirming");
        button.textContent = tr("تأكيد الرفض", "Confirm reject");
        setTimeout(() => {
            button.classList.remove("is-confirming");
            button.textContent = tr("رفض", "Reject");
        }, 5000);
        return;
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

async function loadDashboard() {
    const { data, error } = await supabaseClient.rpc("get_dashboard_stats");
    if (error && error.code !== "42501") {
        showToast(friendlyError(error), "error");
        return;
    }
    if (error) {
        $("#dashboard").innerHTML = `
        <div class="empty-state empty-state--wide">
            <img class="empty-icon" src="${BRAND.icon}" alt="">
            <h2>${tr("للمشرفين فقط", "Administrators only")}</h2>
            <p>${tr("تعرض هذه الصفحة أرقام المبيعات، لذلك تظهر لحسابات المشرفين فقط.", "This page shows sales figures, so only administrator accounts can open it.")}</p>
            <p class="hint">${tr("لجعل حسابك مشرفًا، شغّل هذا الأمر في محرر SQL في Supabase:", "To make your account an administrator, run this in the Supabase SQL Editor:")}<br>
            <code>update customers set is_admin = true where email = 'your-email';</code></p>
        </div>`;
        return;
    }
    const time = new Date().toLocaleTimeString(IS_EN ? "en-GB" : "ar-AE-u-nu-latn", { hour: "2-digit", minute: "2-digit" });
    $("#updated-at").textContent = tr(`آخر تحديث ${time}`, `Last updated ${time}`);
    renderKpis(data);
    renderCharts(data);
    renderTables(data);
    loadRequests();
}

async function initDashboard() {
    const user = await requireLogin();
    if (!user) return;
    $("#low-stock").addEventListener("submit", restock);
    $("#business-requests").addEventListener("click", reviewBusiness);
    $("#refresh").addEventListener("click", loadDashboard);
    loadDashboard();
}

initDashboard();
