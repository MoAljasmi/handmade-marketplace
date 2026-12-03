/*
 * project.js - project.html?name=...
 *   One home business: its name, picture, a short description built from
 *   its real data, and all of its products (SELECT from product_catalog).
 */

const projectName = (getParam("name") || "").trim();

function showProjectNotFound() {
    $("#project").removeAttribute("aria-busy");
    $("#project").innerHTML = `
    <div class="empty-state">
        <img class="empty-icon" src="${BRAND.icon}" alt="">
        <h1>${tr("المشروع غير موجود", "Home business not found")}</h1>
        <p>${tr("ربما تغيّر اسم المشروع أو لم تعد منتجاته معروضة.", "Its name may have changed, or its products are no longer listed.")}</p>
        <a href="projects.html" class="btn">${tr("كل المشاريع المنزلية", "All home businesses")}</a>
    </div>`;
    $("#project-products-section").hidden = true;
}

async function loadProject() {
    if (!supabaseClient) {
        $("#project").innerHTML = "";
        return;
    }
    if (!projectName) {
        showProjectNotFound();
        return;
    }

    const { data, error } = await supabaseClient
        .from("product_catalog")
        .select("*")
        .eq("artisan", projectName)
        .order("is_featured", { ascending: false })
        .order(IS_EN ? "name" : "name_ar");

    if (error) {
        $("#project").innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    if (!data.length) {
        showProjectNotFound();
        return;
    }

    cacheProducts(data);
    const title = loc(data[0], "artisan");
    document.title = `${title} | ${STORE.name}`;
    $("#breadcrumb-name").innerHTML = dbText(title);

    const categories = [...new Set(data.map(p => loc(p, "category_name")))].map(dbText);
    // Arabic: "أ وب وج"   English: "A, B and C"
    const categoryList = IS_EN
        ? (categories.length > 1 ? `${categories.slice(0, -1).join(", ")} and ${categories[categories.length - 1]}` : categories[0])
        : categories.join(" و");
    const reviews = data.reduce((sum, p) => sum + (Number(p.review_count) || 0), 0);
    const rated = data.filter(p => Number(p.review_count) > 0);
    const average = rated.length
        ? rated.reduce((sum, p) => sum + Number(p.avg_rating) * Number(p.review_count), 0) / reviews
        : 0;
    const prices = data.map(p => Number(p.price));
    const cover = data[0];

    $("#project").removeAttribute("aria-busy");
    $("#project").innerHTML = `
    <section class="project-hero">
        <div class="project-hero__media" style="background:${tintFor(cover.product_id)}">
            <img src="${escapeHtml(productImage(cover))}" alt="">
        </div>
        <div>
            <p class="eyebrow">${tr("مشروع منزلي في بيتنا", "A home business on Baytna")}</p>
            <h1>${dbText(title)}</h1>
            <p>${tr(
                `يعرض هذا المشروع ${countLabel(data.length, PRODUCT_FORMS)} في ${categoryList}. الأسعار من ${formatMoney(Math.min(...prices))} إلى ${formatMoney(Math.max(...prices))}، والتوصيل لكل الإمارات.`,
                `This business offers ${countLabel(data.length, PRODUCT_FORMS)} in ${categoryList}. Prices range from ${formatMoney(Math.min(...prices))} to ${formatMoney(Math.max(...prices))}, with delivery across the UAE.`)}</p>
            <div class="project-hero__facts">
                <span>${countLabel(data.length, PRODUCT_FORMS)}</span>
                <span>${reviews ? `${average.toFixed(1)} &#9733; · ${countLabel(reviews, REVIEW_FORMS)}` : tr("لا توجد تقييمات بعد", "No reviews yet")}</span>
            </div>
        </div>
    </section>`;

    $("#project-products").innerHTML = data.map(productCardHtml).join("");
}

loadProject();
