/*
 * i18n.js - Arabic / English switch (loaded in <head> on every page)
 *   Arabic is the default language. The visitor's choice is saved in
 *   localStorage, and the page direction is set before anything is drawn.
 *   - Static text: Arabic is written in the HTML, English in data-en
 *     attributes (data-en-placeholder, data-en-aria-label, ... for attributes).
 *   - Text built in JavaScript: tr("عربي", "English").
 *   - Text from the database: loc(row, "name") picks name_ar or name.
 */
const LANG_KEY = "baytna_lang";

const LANG = (() => {
    try {
        return localStorage.getItem(LANG_KEY) === "en" ? "en" : "ar";
    } catch (e) {
        return "ar";
    }
})();

const IS_EN = LANG === "en";

document.documentElement.lang = LANG;
document.documentElement.dir = IS_EN ? "ltr" : "rtl";

function tr(ar, en) {
    return IS_EN ? en : ar;
}

/* Arabic value from the database when the page is in Arabic, English otherwise */
function loc(row, field) {
    if (!row) return "";
    const arabic = row[`${field}_ar`];
    return !IS_EN && arabic ? arabic : row[field];
}

function setLanguage(lang) {
    try {
        localStorage.setItem(LANG_KEY, lang === "en" ? "en" : "ar");
    } catch (e) {
        /* private mode: the switch lasts for this page only */
    }
    window.location.reload();
}

const I18N_ATTRIBUTES = ["placeholder", "aria-label", "title", "alt", "content"];

/* Replaces the Arabic static text with the English text written next to it */
function applyLanguage(root = document) {
    if (!IS_EN) return;
    root.querySelectorAll("[data-en]").forEach(el => {
        el.textContent = el.getAttribute("data-en");
    });
    root.querySelectorAll("[data-en-html]").forEach(el => {
        el.innerHTML = el.getAttribute("data-en-html");
    });
    I18N_ATTRIBUTES.forEach(attribute => {
        root.querySelectorAll(`[data-en-${attribute}]`).forEach(el => {
            el.setAttribute(attribute, el.getAttribute(`data-en-${attribute}`));
        });
    });
}
