/*
 * product-detail.js - product-detail.html
 *   SELECT one product, its reviews and related products.
 *   Reviews: INSERT (new review), UPDATE (edit own review),
 *   DELETE (remove own review). RLS only lets verified buyers review.
 */

const productId = Number(getParam("id"));
let currentProduct = null;
let currentUser = null;
let myReview = null;

async function loadProduct() {
    const container = $("#product");
    if (!supabaseClient) {
        container.innerHTML = "";
        return;
    }
    if (!Number.isInteger(productId) || productId <= 0) {
        showNotFound();
        return;
    }

    const { data, error } = await supabaseClient
        .from("product_catalog")
        .select("*")
        .eq("product_id", productId)
        .maybeSingle();

    container.removeAttribute("aria-busy");
    if (error) {
        container.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    if (!data) {
        showNotFound();
        return;
    }

    currentProduct = data;
    cacheProducts([data]);
    document.title = `${loc(data, "name")} | ${STORE.name}`;
    renderProduct(data);
}

function showNotFound() {
    $("#product").removeAttribute("aria-busy");
    $("#product").innerHTML = `
    <div class="empty-state empty-state--wide">
        <img class="empty-icon" src="${BRAND.icon}" alt="">
        <h1>${tr("المنتج غير موجود", "Product not found")}</h1>
        <p>${tr("ربما حُذف هذا المنتج أو تغيّر رابطه.", "This product may have been removed or its link has changed.")}</p>
        <a href="products.html" class="btn">${tr("العودة إلى المنتجات", "Back to products")}</a>
    </div>`;
    $("#reviews-section").hidden = true;
    $("#related-section").hidden = true;
}

function stockText(p) {
    if (p.stock <= 0) return tr("نفدت الكمية", "Sold out");
    if (p.stock <= 5) return tr(`بقي ${p.stock} فقط في المخزون`, `Only ${p.stock} left in stock`);
    return tr(`متوفر (${p.stock} قطعة)`, `In stock (${p.stock} pieces)`);
}

function renderProduct(p) {
    const soldOut = p.stock <= 0;
    const maxQty = Math.min(p.stock, STORE.maxQuantity);
    const reviews = Number(p.review_count) || 0;
    const name = loc(p, "name");
    const materials = loc(p, "materials");
    $("#breadcrumb-category").innerHTML =
        `<a href="products.html?category=${encodeURIComponent(p.category_slug)}">${dbText(loc(p, "category_name"))}</a>`;
    $("#breadcrumb-name").innerHTML = dbText(name);

    $("#product").innerHTML = `
    <div class="product-detail__media" style="background:${tintFor(p.product_id)}">
        <img src="${escapeHtml(productImage(p))}" alt="${escapeHtml(name)}">
    </div>
    <div class="product-detail__info">
        <a class="project-chip" href="${projectUrl(p.artisan)}">
            <img src="${BRAND.icon}" alt="" width="30" height="30">
            <span>${tr("من مشروع", "By")} ${dbText(loc(p, "artisan"))}</span>
        </a>
        <h1>${dbText(name)}</h1>
        <p class="eyebrow">${dbText(loc(p, "category_name"))}</p>
        <div>
            <a href="#reviews-section" class="rating-line">
                ${starsHtml(p.avg_rating)}
                <span>${Number(p.avg_rating).toFixed(1)} · ${countLabel(reviews, REVIEW_FORMS)}</span>
            </a>
        </div>
        <p class="product-detail__price">${formatMoney(p.price)} <span class="muted">${tr("شامل الضريبة", "VAT included")}</span></p>
        <p class="stock ${soldOut ? "stock--out" : p.stock <= 5 ? "stock--low" : "stock--in"}">${stockText(p)}</p>
        <p class="product-detail__description">${dbText(loc(p, "description"))}</p>
        ${materials ? `<p><strong>${tr("الخامات:", "Materials:")}</strong> ${dbText(materials)}</p>` : ""}

        <form id="add-form" class="add-form">
            <label for="quantity">${tr("الكمية", "Quantity")}</label>
            <input type="number" id="quantity" name="quantity" min="1" max="${Math.max(maxQty, 1)}" value="1" ${soldOut ? "disabled" : ""} required>
            <button type="submit" class="btn btn--large" ${soldOut ? "disabled" : ""}>${soldOut ? tr("نفدت الكمية", "Sold out") : tr("أضف إلى السلة", "Add to cart")}</button>
        </form>

        <ul class="perks">
            <li>${tr("توصيل لكل الإمارات السبع خلال 2 إلى 4 أيام عمل", "Delivery to all seven emirates in 2 to 4 working days")}</li>
            <li>${tr(`توصيل مجاني للطلبات من ${formatMoney(STORE.freeDeliveryFrom)}`, `Free delivery on orders from ${formatMoney(STORE.freeDeliveryFrom)}`)}</li>
            <li>${tr("ادفع نقدًا أو بالبطاقة عند استلام طلبك", "Pay by cash or card when your order arrives")}</li>
        </ul>
    </div>`;

    const form = $("#add-form");
    form.addEventListener("submit", event => {
        event.preventDefault();
        const qty = Number(form.quantity.value);
        if (!Number.isInteger(qty) || qty < 1 || qty > maxQty) {
            showToast(tr(`اختر كمية بين 1 و${maxQty}.`, `Choose a quantity between 1 and ${maxQty}.`), "error");
            return;
        }
        const added = Cart.add(p, qty);
        if (added === 0) {
            showToast(tr("كل الكمية المتوفرة موجودة في سلتك بالفعل.", "All the available stock is already in your cart."), "error");
        } else if (added < qty) {
            showToast(tr(`أُضيفت ${added} فقط بسبب الكمية المتوفرة.`, `Only ${added} added because of the available stock.`), "error");
        } else {
            showToast(tr(`أُضيف «${name}» إلى السلة`, `"${name}" was added to your cart`));
        }
    });
}

/* ---------- Reviews ---------- */
async function loadReviews() {
    if (!supabaseClient || !currentProduct) return;

    const { data, error } = await supabaseClient
        .from("reviews")
        .select("review_id, customer_id, reviewer_name, rating, comment, created_at, updated_at")
        .eq("product_id", productId)
        .order("created_at", { ascending: false });

    if (error) {
        $("#review-list").innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }

    myReview = currentUser ? data.find(r => r.customer_id === currentUser.id) || null : null;
    renderReviewSummary(data);
    renderReviewList(data);
    renderReviewForm();
}

function renderReviewSummary(reviews) {
    const count = reviews.length;
    const average = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : 0;
    const bars = [5, 4, 3, 2, 1].map(star => {
        const n = reviews.filter(r => r.rating === star).length;
        const pct = count ? Math.round((n / count) * 100) : 0;
        return `
        <div class="bar-row">
            <span>${star} &#9733;</span>
            <span class="bar"><span style="width:${pct}%"></span></span>
            <span class="muted">${n}</span>
        </div>`;
    }).join("");

    $("#review-summary").innerHTML = `
        <p class="review-summary__score">${average.toFixed(1)}</p>
        ${starsHtml(average)}
        <p class="muted">${countLabel(count, REVIEW_FORMS)}</p>
        <div class="bars">${bars}</div>`;
}

function renderReviewList(reviews) {
    const list = $("#review-list");
    if (reviews.length === 0) {
        list.innerHTML = `
        <div class="empty-state">
            <img class="empty-icon" src="${BRAND.icon}" alt="">
            <p>${tr("لا توجد تقييمات بعد. من يشتري هذا المنتج يمكنه أن يكون أول من يقيّمه.", "No reviews yet. Buy this product and be the first to review it.")}</p>
        </div>`;
        return;
    }
    list.innerHTML = reviews.map(r => `
        <article class="review${currentUser && r.customer_id === currentUser.id ? " review--mine" : ""}">
            <header>
                ${starsHtml(r.rating)}
                <strong>${dbText(r.reviewer_name)}</strong>
                <span class="badge badge--success">${tr("مشترٍ موثّق", "Verified buyer")}</span>
                <span class="muted">${formatDate(r.created_at)}${r.updated_at ? tr(" (معدّل)", " (edited)") : ""}</span>
            </header>
            ${r.comment ? `<p>${dbText(r.comment)}</p>` : ""}
        </article>`).join("");
}

function renderReviewForm() {
    const box = $("#review-form-box");
    if (!currentUser) {
        const loginLink = `login.html?redirect=${encodeURIComponent(currentPageWithQuery())}`;
        box.innerHTML = `<p style="margin:0">${tr(
            `اشتريت هذا المنتج؟ <a href="${loginLink}">سجّل الدخول</a> لتكتب تقييمك.`,
            `Bought this product? <a href="${loginLink}">Log in</a> to write a review.`)}</p>`;
        return;
    }

    const editing = Boolean(myReview);
    const starName = n => IS_EN
        ? `${n} star${n === 1 ? "" : "s"}`
        : (n === 1 ? "نجمة واحدة" : n === 2 ? "نجمتان" : `${n} نجوم`);
    box.innerHTML = `
    <form id="review-form" class="review-form" novalidate>
        <h3>${editing ? tr("عدّل تقييمك", "Edit your review") : tr("اكتب تقييمك", "Write a review")}</h3>
        <fieldset class="star-input">
            <legend>${tr("تقييمك", "Your rating")}</legend>
            ${[5, 4, 3, 2, 1].map(n => `
                <input type="radio" id="star-${n}" name="rating" value="${n}" ${myReview && myReview.rating === n ? "checked" : ""}>
                <label for="star-${n}" title="${starName(n)}">&#9733;<span class="sr-only">${starName(n)}</span></label>`).join("")}
        </fieldset>
        <label for="comment">${tr("رأيك في المنتج (اختياري)", "Your opinion (optional)")}</label>
        <textarea id="comment" name="comment" rows="4" maxlength="1000" placeholder="${tr("ما الذي أعجبك فيه؟", "What did you like about it?")}">${escapeHtml(myReview ? myReview.comment || "" : "")}</textarea>
        <div id="review-message" class="alert" hidden></div>
        <div class="form-actions">
            <button type="submit" class="btn">${editing ? tr("حفظ التعديل", "Save changes") : tr("أرسل التقييم", "Submit review")}</button>
            ${editing ? `<button type="button" class="btn btn--ghost btn--danger" id="delete-review">${tr("احذف التقييم", "Delete review")}</button>` : ""}
        </div>
        <p class="hint">${tr("يمكن فقط لمن طلب هذا المنتج أن يقيّمه.", "Only customers who ordered this product can review it.")}</p>
    </form>`;

    const form = $("#review-form");
    form.addEventListener("submit", submitReview);
    const del = $("#delete-review");
    if (del) del.addEventListener("click", deleteReview);
}

async function submitReview(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#review-message");
    const rating = Number(new FormData(form).get("rating"));
    const comment = form.comment.value.trim();

    if (!rating) {
        showMessage(message, tr("اختر تقييمًا من نجمة إلى خمس نجوم.", "Choose a rating from one to five stars."), "error");
        return;
    }

    const button = form.querySelector("button[type=submit]");
    button.disabled = true;

    let result;
    if (myReview) {
        // UPDATE: change my existing review
        result = await supabaseClient
            .from("reviews")
            .update({ rating, comment: comment || null })
            .eq("review_id", myReview.review_id);
    } else {
        // INSERT: new review (RLS checks that I bought this product)
        result = await supabaseClient
            .from("reviews")
            .insert({ product_id: productId, rating, comment: comment || null });
    }

    button.disabled = false;
    if (result.error) {
        const text = result.error.code === "42501"
            ? tr("يمكن فقط لمن طلب هذا المنتج أن يقيّمه.", "Only customers who ordered this product can review it.")
            : friendlyError(result.error);
        showMessage(message, text, "error");
        return;
    }

    showToast(myReview ? tr("حُفظ تعديل تقييمك", "Your review was updated") : tr("شكرًا لتقييمك!", "Thank you for your review!"));
    await refreshAfterReviewChange();
}

async function deleteReview(event) {
    const button = event.currentTarget;
    if (button.dataset.confirm !== "yes") {
        button.dataset.confirm = "yes";
        button.textContent = tr("اضغط مرة أخرى للحذف", "Click again to delete");
        return;
    }
    // DELETE: remove my review
    const { error } = await supabaseClient.from("reviews").delete().eq("review_id", myReview.review_id);
    if (error) {
        showMessage($("#review-message"), friendlyError(error), "error");
        return;
    }
    showToast(tr("حُذف تقييمك", "Your review was deleted"));
    await refreshAfterReviewChange();
}

async function refreshAfterReviewChange() {
    await loadProduct();
    await loadReviews();
}

/* ---------- Related products ---------- */
async function loadRelated() {
    if (!supabaseClient || !currentProduct) return;
    const { data, error } = await supabaseClient
        .from("product_catalog")
        .select("*")
        .eq("category_id", currentProduct.category_id)
        .neq("product_id", productId)
        .gt("stock", 0)
        .limit(4);

    if (error || !data.length) {
        $("#related-section").hidden = true;
        return;
    }
    cacheProducts(data);
    $("#related-grid").innerHTML = data.map(productCardHtml).join("");
}

async function initProductPage() {
    currentUser = await getCurrentUser();
    await loadProduct();
    if (!currentProduct) return;
    loadReviews();
    loadRelated();
}

initProductPage();
