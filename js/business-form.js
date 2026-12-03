/*
 * business-form.js - shared by sell.html and account.html
 *   The home business form. sell.html uses it to register a business
 *   (INSERT) and to edit a request that is still under review; account.html
 *   uses it to edit the business after it is approved (UPDATE). RLS lets an
 *   owner change only their own row and never its status.
 */

const BUSINESS_COLUMNS = "business_id, name, name_ar, city, description, description_ar, status, created_at, reviewed_at";
const ARABIC_LETTERS = /[؀-ۿ]/;

// SELECT: the logged-in user's own business, if any
function loadOwnBusiness(userId) {
    return supabaseClient
        .from("businesses")
        .select(BUSINESS_COLUMNS)
        .eq("owner_id", userId)
        .maybeSingle();
}

function businessFormHtml({ heading, submitLabel, withTerms = false, cancelLabel = "" }) {
    const buttons = cancelLabel
        ? `<div class="form-actions">
               <button type="submit" class="btn">${submitLabel}</button>
               <button type="button" class="btn btn--ghost" data-close-form>${cancelLabel}</button>
           </div>`
        : `<button type="submit" class="btn btn--block">${submitLabel}</button>`;
    return `
    <form id="business-form" class="card form" novalidate>
        <h2>${heading}</h2>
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
        ${withTerms ? `
        <label class="checkbox">
            <input type="checkbox" name="terms" required>
            <span>${tr("أوافق على <a href=\"#seller-terms\">شروط البيع في بيتنا</a>.",
                       "I accept the <a href=\"#seller-terms\">conditions for selling on Baytna</a>.")}</span>
        </label>` : ""}
        <div id="business-message" class="alert" hidden></div>
        ${buttons}
    </form>`;
}

function fillBusinessForm(form, business) {
    form.nameAr.value = business.name_ar || "";
    form.nameEn.value = business.name || "";
    form.city.value = business.city || "";
    form.descriptionAr.value = business.description_ar || "";
    form.descriptionEn.value = business.description || "";
}

function validateBusiness(form, values) {
    if (values.name_ar.length < 2) return [form.nameAr, tr("اكتب اسم المشروع بالعربي.", "Enter the business name in Arabic.")];
    if (values.name.length < 2) return [form.nameEn, tr("اكتب اسم المشروع بالإنجليزي.", "Enter the business name in English.")];
    if (ARABIC_LETTERS.test(values.name)) return [form.nameEn, tr("اكتب الاسم الإنجليزي بحروف إنجليزية.", "Write the English name in English letters.")];
    if (!EMIRATES.includes(values.city)) return [form.city, tr("اختر الإمارة.", "Choose your emirate.")];
    if (form.terms && !form.terms.checked) return [form.terms, tr("وافق على شروط البيع لإرسال الطلب.", "Accept the conditions for selling to send your request.")];
    return null;
}

/* Validates the form, then INSERTs a new request (business = null) or
   UPDATEs the owner's business. Returns the saved row, or null after
   showing the problem in the form. */
async function submitBusinessForm(form, business) {
    const message = form.querySelector("#business-message");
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
        return null;
    }

    button.disabled = true;
    // RLS: an owner can only UPDATE the row where owner_id = auth.uid()
    const query = business
        ? supabaseClient.from("businesses").update(values).eq("business_id", business.business_id)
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
            return null;
        }
        showMessage(message, friendlyError(error), "error");
        return null;
    }
    return data;
}
