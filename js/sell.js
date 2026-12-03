/*
 * sell.js - sell.html
 *   Registration and general information for home businesses. A logged-in
 *   customer sends a request (INSERT into businesses) and can edit it while
 *   it is under review or after it is rejected (UPDATE). Once approved, the
 *   business details are managed from account.html. The database decides
 *   the rest: one business per account (unique owner_id), new requests start
 *   as "pending", and only an administrator can approve them (review_business).
 *   The form itself is in business-form.js.
 */

let sellUser = null;
let myBusiness = null;

function loginPromptHtml() {
    return `
    <div class="card status-card">
        <h2>${tr("ابدأ بحسابك في بيتنا", "Start with your Baytna account")}</h2>
        <p>${tr("تحتاج حسابًا في بيتنا لتسجيل مشروعك. سجّل دخولك، أو أنشئ حسابًا جديدًا مجانًا.",
                "You need a Baytna account to register your business. Log in, or create a free account.")}</p>
        <div class="form-actions">
            <a class="btn" href="login.html?redirect=sell.html">${tr("تسجيل الدخول", "Log in")}</a>
            <a class="btn btn--ghost" href="register.html?redirect=sell.html">${tr("إنشاء حساب", "Create account")}</a>
        </div>
    </div>`;
}

function statusCardHtml(business) {
    const name = dbText(loc(business, "name"));
    if (business.status === "approved") {
        return `
        <div class="card status-card status-card--approved">
            ${businessStatusBadge(business.status)}
            <h2>${tr(`مشروعك ${name} معتمد`, `${name} is approved`)}</h2>
            <p>${tr("تقدر الآن تضيف منتجاتك وتعدّل أسعارها ومخزونها، وتدير بيانات مشروعك من حسابك.",
                    "You can now add your products and manage their prices and stock. Your business details are managed from your account.")}</p>
            <div class="form-actions">
                <a href="my-products.html" class="btn">${tr("إدارة منتجاتي", "Manage my products")}</a>
                <a href="account.html#business" class="btn btn--ghost">${tr("إدارة المشروع", "Manage business")}</a>
            </div>
        </div>`;
    }
    if (business.status === "rejected") {
        return `
        <div class="card status-card status-card--rejected">
            ${businessStatusBadge(business.status)}
            <h2>${tr(`لم يُقبل طلب ${name}`, `${name} was not approved`)}</h2>
            <p>${tr("راجع شروط البيع، ثم عدّل بيانات مشروعك أدناه وأعد إرسال الطلب ليُراجع من جديد.",
                    "Check the conditions for selling, then edit your details below and send the request again for a new review.")}</p>
        </div>`;
    }
    return `
    <div class="card status-card status-card--pending">
        ${businessStatusBadge(business.status)}
        <h2>${tr("طلبك قيد المراجعة", "Your request is being reviewed")}</h2>
        <p>${tr(`أرسلت طلب تسجيل ${name} في ${formatDate(business.created_at)}. بعد موافقة فريق بيتنا تقدر تضيف منتجاتك، وتقدر تعدّل بيانات الطلب في أي وقت.`,
                `You sent the request for ${name} on ${formatDate(business.created_at)}. Once the Baytna team approves it you can add your products. You can edit the details at any time.`)}</p>
    </div>`;
}

function renderPanel() {
    const panel = $("#sell-panel");
    // After approval the details are edited from account.html, so only the status shows here
    if (myBusiness && myBusiness.status === "approved") {
        panel.innerHTML = statusCardHtml(myBusiness);
        return;
    }
    panel.innerHTML = (myBusiness ? statusCardHtml(myBusiness) : "") + businessFormHtml({
        heading: myBusiness ? tr("بيانات الطلب", "Request details") : tr("طلب تسجيل مشروع منزلي", "Register your home business"),
        submitLabel: !myBusiness
            ? tr("أرسل الطلب", "Send request")
            : myBusiness.status === "rejected"
                ? tr("أعد إرسال الطلب", "Send it again for review")
                : tr("حفظ التعديلات", "Save changes"),
        withTerms: !myBusiness
    });
    const form = $("#business-form");
    if (myBusiness) fillBusinessForm(form, myBusiness);
    form.addEventListener("submit", saveBusiness);
}

async function saveBusiness(event) {
    event.preventDefault();
    const isNew = !myBusiness;
    const wasRejected = !isNew && myBusiness.status === "rejected";
    const saved = await submitBusinessForm(event.currentTarget, myBusiness);
    if (!saved) return;

    myBusiness = saved;
    renderPanel();
    showToast(isNew
        ? tr("أُرسل طلبك. سنراجعه قريبًا.", "Your request was sent. We will review it soon.")
        : wasRejected
            ? tr("أُعيد إرسال طلبك للمراجعة.", "Your request was sent again for review.")
            : tr("حُفظت بيانات طلبك.", "Your request details were saved."));
    $("#sell-panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function initSell() {
    const panel = $("#sell-panel");
    if (!supabaseClient) {
        panel.innerHTML = "";
        return;
    }
    sellUser = await getCurrentUser();
    if (!sellUser) {
        panel.innerHTML = loginPromptHtml();
        return;
    }

    const { data, error } = await loadOwnBusiness(sellUser.id);

    if (error) {
        panel.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    myBusiness = data;
    renderPanel();
}

initSell();
