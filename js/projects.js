/*
 * projects.js - projects.html
 *   Lists the home businesses (makers). Built from the product_catalog
 *   view in Supabase, so a new maker appears as soon as a product is added.
 */

async function loadProjectsPage() {
    const grid = $("#projects-grid");
    if (!supabaseClient) {
        grid.innerHTML = "";
        return;
    }

    const { data, error } = await fetchProjects();
    grid.removeAttribute("aria-busy");
    if (error) {
        grid.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    if (!data.length) {
        grid.innerHTML = `
        <div class="empty-state empty-state--wide">
            <img class="empty-icon" src="${BRAND.icon}" alt="">
            <p>${tr("لا توجد مشاريع بعد.", "No home businesses yet.")}</p>
        </div>`;
        return;
    }

    const products = data.reduce((sum, p) => sum + p.count, 0);
    $("#projects-count").textContent = tr(
        `${countLabel(data.length, PROJECT_FORMS)} تعرض ${countLabel(products, PRODUCT_FORMS)} في بيتنا.`,
        `${countLabel(data.length, PROJECT_FORMS)} showing ${countLabel(products, PRODUCT_FORMS)} on Baytna.`);
    grid.innerHTML = data.map(projectCardHtml).join("");
}

loadProjectsPage();
