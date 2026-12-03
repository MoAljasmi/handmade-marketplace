/*
 * sell.js - sell.html
 *   A logged-in customer registers a home business (INSERT into businesses)
 *   and can edit its details later (UPDATE). The database decides the rest:
 *   one business per account (unique owner_id), new requests start as
 *   "pending", and only an administrator can approve them (review_business).
 */

const BUSINESS_COLUMNS = "business_id, name, name_ar, city, description, description_ar, status, created_at, reviewed_at";
const ARABIC_LETTERS = /[؀-ۿ]/;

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
            <p>${tr("تقدر الآن تضيف منتجاتك وتعدّل أسعارها ومخزونها.", "You can now add your products and manage their prices and stock.")}</p>
            <div class="form-actions">
                <a href="my-products.html" class="btn">${tr("إدارة منتجاتي", "Manage my products")}</a>
                <a href="${projectUrl(business.name)}" class="btn btn--ghost">${tr("صفحة مشروعك", "Your business page")}</a>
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

function businessFormHtml(business) {
    const submitLabel = !business
        ? tr("أرسل الطلب", "Send request")
        : business.status === "rejected"
            ? tr("أعد إرسال الطلب", "Send it again for review")
            : tr("حفظ التعديلات", "Save changes");
    return `
    <form id="business-form" class="card form" novalidate>
        <h2>${business ? tr("بيانات المشروع", "Business details") : tr("طلب تسجيل مشروع منزلي", "Register your home business")}</h2>
        <div class="field-grid">
            <div class="field">
                <label for="bizNameAr">${tr("اسم المشروع بالعربي", "Business name in Arabic")}</label>
                <input type="text" id="bizNameAr" name="nameAr" dir="rtl" lang="ar" maxlength="80" required>
            </div>
            <div class="field">
                <label for="bizName">${tr("اسم المشروع بالإنجليزي", "Business name in English")}</label>
                <input type="text" id="bizName" name="nameEn" dir="ltr" lang="en" maxlength="80" required>
            </div>
        </div>
        <div class="field">
            <label for="bizCity">${tr("الإمارة", "Emirate")}</label>
            <select id="bizCity" name="city" required>
                <option value="">${tr("اختر الإمارة", "Choose an emirate")}</option>
                ${emirateOptionsHtml()}
            </select>
        </div>
        <div class="field">
            <label for="bizDescAr">${tr("نبذة عن المشروع بالعربي", "About your business in Arabic")}</label>
            <textarea id="bizDescAr" name="descriptionAr" dir="rtl" lang="ar" rows="3" maxlength="600" aria-describedby="biz-desc-hint"></textarea>
        </div>
        <div class="field">
            <label for="bizDesc">${tr("نبذة عن المشروع بالإنجليزي", "About your business in English")}</label>
            <textarea id="bizDesc" name="descriptionEn" dir="ltr" lang="en" rows="3" maxlength="600" aria-describedby="biz-desc-hint"></textarea>
            <p id="biz-desc-hint" class="hint">${tr("ماذا تصنع ومن أي مواد. حتى 600 حرف.", "What you make and from which materials. Up to 600 characters.")}</p>
        </div>
        ${business ? "" : `
        <label class="checkbox">
            <input type="checkbox" name="terms" required>
            <span>${tr("أتعهد بأن منتجاتي مصنوعة يدويًا في بيتي، وأوافق على <a href=\"#seller-terms\">شروط البيع في بيتنا</a>.",
                       "I confirm that my products are handmade in my home, and I accept the <a href=\"#seller-terms\">conditions for selling on Baytna</a>.")}</span>
        </label>`}
        <div id="business-message" class="alert" hidden></div>
        <button type="submit" class="btn btn--block">${submitLabel}</button>
    </form>`;
}

function renderPanel() {
    $("#sell-panel").innerHTML = (myBusiness ? statusCardHtml(myBusiness) : "") + businessFormHtml(myBusiness);
    const form = $("#business-form");
    if (myBusiness) {
        form.nameAr.value = myBusiness.name_ar || "";
        form.nameEn.value = myBusiness.name || "";
        form.city.value = myBusiness.city || "";
        form.descriptionAr.value = myBusiness.description_ar || "";
        form.descriptionEn.value = myBusiness.description || "";
    }
    form.addEventListener("submit", saveBusiness);
}

function validateBusiness(form, values) {
    if (values.name_ar.length < 2) return [form.nameAr, tr("اكتب اسم المشروع بالعربي.", "Enter the business name in Arabic.")];
    if (values.name.length < 2) return [form.nameEn, tr("اكتب اسم المشروع بالإنجليزي.", "Enter the business name in English.")];
    if (ARABIC_LETTERS.test(values.name)) return [form.nameEn, tr("اكتب الاسم الإنجليزي بحروف إنجليزية.", "Write the English name in English letters.")];
    if (!EMIRATES.includes(values.city)) return [form.city, tr("اختر الإمارة.", "Choose your emirate.")];
    if (form.terms && !form.terms.checked) return [form.terms, tr("وافق على شروط البيع لإرسال الطلب.", "Accept the conditions for selling to send your request.")];
    return null;
}

async function saveBusiness(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#business-message");
    const button = form.querySelector("button[type=submit]");
    const values = {
        name: form.nameEn.value.trim(),
        name_ar: form.nameAr.value.trim(),
        city: form.city.value,
        description: form.descriptionEn.value.trim() || null,
        description_ar: form.descriptionAr.value.trim() || null
    };

    const problem = validateBusiness(form, values);
    if (problem) {
        showMessage(message, problem[1], "error");
        problem[0].focus();
        return;
    }

    button.disabled = true;
    const wasRejected = myBusiness && myBusiness.status === "rejected";
    // INSERT a new request, or UPDATE the owner's own business (RLS: owner_id = auth.uid())
    const query = myBusiness
        ? supabaseClient.from("businesses").update(values).eq("business_id", myBusiness.business_id)
        : supabaseClient.from("businesses").insert(values);
    const { data, error } = await query.select(BUSINESS_COLUMNS).single();
    button.disabled = false;

    if (error) {
        if (error.code === "23505") {
            const ownerTaken = (error.message || "").includes("owner");
            showMessage(message, ownerTaken
                ? tr("لديك مشروع مسجّل مسبقًا. حدّث الصفحة لرؤيته.", "You already have a business. Refresh the page to see it.")
                : tr("هذا الاسم مستخدم لمشروع آخر. اختر اسمًا مختلفًا.", "Another business already uses this name. Choose a different one."), "error");
            form.nameEn.focus();
            return;
        }
        showMessage(message, friendlyError(error), "error");
        return;
    }

    const isNew = !myBusiness;
    myBusiness = data;
    renderPanel();
    showToast(isNew
        ? tr("أُرسل طلبك. سنراجعه قريبًا.", "Your request was sent. We will review it soon.")
        : wasRejected
            ? tr("أُعيد إرسال طلبك للمراجعة.", "Your request was sent again for review.")
            : tr("حُفظت بيانات مشروعك.", "Your business details were saved."));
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

    // SELECT: the logged-in user's own business, if any
    const { data, error } = await supabaseClient
        .from("businesses")
        .select(BUSINESS_COLUMNS)
        .eq("owner_id", sellUser.id)
        .maybeSingle();

    if (error) {
        panel.innerHTML = `<p class="alert alert--error">${escapeHtml(friendlyError(error))}</p>`;
        return;
    }
    myBusiness = data;
    renderPanel();
}

initSell();
