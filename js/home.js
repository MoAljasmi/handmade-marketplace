/*
 * home.js - index.html
 *   SELECT categories, featured products and home businesses from Supabase,
 *   and the visitor's own business to hide banners they don't need
 */

async function loadCategories() {
    const grid = $("#category-grid");
    if (!supabaseClient) {
        grid.innerHTML = "";
        return;
    }

    const { data, error } = await supabaseClient
        .from("category")
        .select("category_id, name, name_ar, slug, description, description_ar, image_url")
        .order("category_id");

    grid.removeAttribute("aria-busy");
    if (error) {
        grid.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }

    grid.innerHTML = data.map(c => `
        <a class="category-card" href="products.html?category=${encodeURIComponent(c.slug)}">
            <img src="${escapeHtml(c.image_url || "images/categories/gifts.svg")}" alt="" loading="lazy">
            <span class="category-card__name">${dbText(loc(c, "name"))}</span>
            <span class="category-card__text">${dbText(loc(c, "description") || "")}</span>
        </a>`).join("");
}

async function loadFeatured() {
    const grid = $("#featured-grid");
    if (!supabaseClient) {
        grid.innerHTML = "";
        return;
    }
    grid.innerHTML = skeletonCards(4);

    const { data, error } = await supabaseClient
        .from("product_catalog")
        .select("*")
        .eq("is_featured", true)
        .order("avg_rating", { ascending: false })
        .limit(4);

    if (error) {
        grid.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    cacheProducts(data);
    grid.innerHTML = data.length
        ? data.map(productCardHtml).join("")
        : `<p class="empty-state empty-state--wide">${tr("لا توجد منتجات مختارة حاليًا.", "No featured products right now.")}</p>`;
}

async function loadHomeProjects() {
    const grid = $("#project-grid");
    if (!supabaseClient) {
        grid.innerHTML = "";
        return;
    }
    const { data, error } = await fetchProjects();
    if (error) {
        grid.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    grid.innerHTML = data.slice(0, 6).map(projectCardHtml).join("");
}

/* Logged-in customers don't need the sign-up banner, and owners of a home
   business (approved or under review) don't need the "Sell on Baytna" one */
async function hideMemberBanners() {
    const user = await getCurrentUser();
    if (!user) return;
    $("#join-section").hidden = true;
    const { data } = await supabaseClient
        .from("businesses")
        .select("business_id")
        .eq("owner_id", user.id)
        .maybeSingle();
    if (data) $("#sell-band").hidden = true;
}

loadCategories();
loadFeatured();
loadHomeProjects();
hideMemberBanners();
