/*
 * confirmation.js - order-confirmation.html
 *   SELECT the new order together with its items (RLS: own orders only)
 */

async function loadConfirmation() {
    const box = $("#confirmation");
    const user = await requireLogin();
    if (!user) return;

    const orderId = Number(getParam("order"));
    if (!Number.isInteger(orderId) || orderId <= 0) {
        box.innerHTML = `<p class="alert alert--error">${tr("الطلب غير موجود.", "Order not found.")}</p>`;
        return;
    }

    const { data: order, error } = await supabaseClient
        .from("orders")
        .select("order_id, order_date, status, shipping_name, shipping_phone, shipping_city, shipping_address, payment_method, subtotal, delivery_fee, vat, total, order_items(quantity, unit_price, product(product_id, name, name_ar, image_url))")
        .eq("order_id", orderId)
        .maybeSingle();

    if (error || !order) {
        box.innerHTML = `<p class="alert alert--error">${error ? escapeHtml(friendlyError(error)) : tr("الطلب غير موجود.", "Order not found.")}</p>`;
        return;
    }

    box.innerHTML = `
    <div class="confirmation__head">
        <div class="check-circle" aria-hidden="true"><img src="${BRAND.icon}" alt=""></div>
        <h1>${tr("شكرًا لطلبك!", "Thank you for your order!")}</h1>
        <p>${tr(
            `استلمنا طلبك رقم <strong>#${order.order_id}</strong> بتاريخ ${formatDate(order.order_date)}. أصحاب المشاريع يجهّزون منتجاتك الآن.`,
            `We received order <strong>#${order.order_id}</strong> on ${formatDate(order.order_date)}. The makers are preparing your products now.`)}</p>
    </div>

    <div class="confirmation__grid">
        <section class="card">
            <h2>${tr("المنتجات", "Products")}</h2>
            <ul class="summary-list">
                ${order.order_items.map(item => `
                <li>
                    <span class="summary-thumb" style="background:${tintFor(item.product.product_id)}"><img src="${escapeHtml(productImage(item.product))}" alt=""></span>
                    <span class="summary-name">${dbText(loc(item.product, "name"))} <span class="muted">&times; ${item.quantity}</span></span>
                    <span>${formatMoney(item.unit_price * item.quantity)}</span>
                </li>`).join("")}
            </ul>
            ${totalsHtml({ subtotal: Number(order.subtotal), delivery: Number(order.delivery_fee), vat: Number(order.vat), total: Number(order.total) })
                .replace(/<p class="hint">[\s\S]*<\/p>/, "")}
        </section>
        <section class="card">
            <h2>${tr("التوصيل", "Delivery")}</h2>
            <p><strong>${dbText(order.shipping_name)}</strong><br>
               ${dbText(order.shipping_address)}<br>
               ${escapeHtml(emirateName(order.shipping_city))}${tr("، الإمارات", ", UAE")}<br>
               <bdi>${escapeHtml(order.shipping_phone)}</bdi></p>
            <h2>${tr("الدفع", "Payment")}</h2>
            <p>${escapeHtml(paymentName(order.payment_method))}.
               ${tr(`جهّز مبلغ ${formatMoney(order.total)} عند وصول المندوب.`, `Please have ${formatMoney(order.total)} ready when the courier arrives.`)}</p>
            <p><span class="badge badge--status badge--${escapeHtml(order.status)}">${escapeHtml(statusName(order.status))}</span></p>
        </section>
    </div>

    <div class="form-actions form-actions--center">
        <a href="account.html#orders" class="btn">${tr("عرض طلباتي", "View my orders")}</a>
        <a href="products.html" class="btn btn--ghost">${tr("مواصلة التسوّق", "Continue shopping")}</a>
    </div>`;
}

loadConfirmation();
