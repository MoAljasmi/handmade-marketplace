/*
 * auth.js - login.html and register.html
 *   Uses Supabase Auth. Passwords are handled by Supabase and are never
 *   stored in our own tables. A database trigger creates the matching
 *   row in the customers table after registration.
 */

const page = document.body.dataset.page;
const redirectTarget = safeRedirectTarget(getParam("redirect"));

function setBusy(form, busy, label) {
    const button = form.querySelector("button[type=submit]");
    button.disabled = busy;
    if (label) button.textContent = label;
}

/* ---------- Register ---------- */
function validateRegistration(values) {
    if (values.fullName.length < 3) return tr("اكتب اسمك الكامل.", "Enter your full name.");
    if (!/^\S+@\S+\.\S+$/.test(values.email)) return tr("اكتب بريدًا إلكترونيًا صحيحًا.", "Enter a valid e-mail address.");
    if (values.phone && !/^\+?[0-9\s-]{8,15}$/.test(values.phone)) return tr("اكتب رقم جوال صحيحًا، مثل 050 123 4567.", "Enter a valid mobile number, such as 050 123 4567.");
    if (values.password.length < 8) return tr("يجب أن تكون كلمة المرور 8 أحرف على الأقل.", "The password must be at least 8 characters.");
    if (!/[A-Za-z]/.test(values.password) || !/[0-9]/.test(values.password)) return tr("يجب أن تحتوي كلمة المرور على حروف وأرقام.", "The password must contain letters and numbers.");
    if (values.password !== values.confirm) return tr("كلمتا المرور غير متطابقتين.", "The passwords do not match.");
    if (!values.terms) return tr("وافق على سياسة الخصوصية للمتابعة.", "Agree to the privacy policy to continue.");
    return "";
}

async function handleRegister(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#form-message");
    const values = {
        fullName: form.fullName.value.trim(),
        email: form.email.value.trim().toLowerCase(),
        phone: form.phone.value.trim(),
        password: form.password.value,
        confirm: form.confirm.value,
        terms: form.terms.checked
    };

    const problem = validateRegistration(values);
    if (problem) {
        showMessage(message, problem, "error");
        return;
    }
    if (!supabaseClient) {
        showMessage(message, tr("قاعدة البيانات غير متصلة بعد (راجع js/config.js).", "The database is not connected yet (see js/config.js)."), "error");
        return;
    }

    setBusy(form, true, tr("جارٍ إنشاء الحساب...", "Creating your account..."));
    const loginPage = new URL("login.html", window.location.href).href;
    const { data, error } = await supabaseClient.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
            data: { full_name: values.fullName, phone: values.phone },
            emailRedirectTo: loginPage
        }
    });
    setBusy(form, false, tr("إنشاء الحساب", "Create account"));

    if (error) {
        showMessage(message, friendlyError(error), "error");
        return;
    }

    if (data.session) {
        // E-mail confirmation is turned off: the user is logged in now
        window.location.href = redirectTarget;
    } else {
        form.reset();
        showMessage(message, tr("أُنشئ حسابك. افتح بريدك واضغط رابط التأكيد، ثم سجّل الدخول.", "Your account was created. Open your e-mail, click the confirmation link, then log in."), "success");
    }
}

/* ---------- Log in ---------- */
async function handleLogin(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $("#form-message");
    const email = form.email.value.trim().toLowerCase();
    const password = form.password.value;

    if (!email || !password) {
        showMessage(message, tr("اكتب بريدك الإلكتروني وكلمة المرور.", "Enter your e-mail and password."), "error");
        return;
    }
    if (!supabaseClient) {
        showMessage(message, tr("قاعدة البيانات غير متصلة بعد (راجع js/config.js).", "The database is not connected yet (see js/config.js)."), "error");
        return;
    }

    setBusy(form, true, tr("جارٍ تسجيل الدخول...", "Logging in..."));
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    setBusy(form, false, tr("تسجيل الدخول", "Log in"));

    if (error) {
        const text = error.message === "Email not confirmed"
            ? tr("أكّد بريدك الإلكتروني أولًا (راجع صندوق الوارد).", "Confirm your e-mail first (check your inbox).")
            : tr("البريد الإلكتروني أو كلمة المرور غير صحيحة.", "The e-mail or password is incorrect.");
        showMessage(message, text, "error");
        return;
    }
    window.location.href = redirectTarget;
}

/* Show / hide password */
$all("[data-toggle-password]").forEach(button => {
    button.addEventListener("click", () => {
        const input = document.getElementById(button.dataset.togglePassword);
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        button.textContent = show ? tr("إخفاء", "Hide") : tr("إظهار", "Show");
        button.setAttribute("aria-pressed", String(show));
    });
});

async function initAuthPage() {
    // Already logged in? Go straight on.
    const user = await getCurrentUser();
    if (user) {
        window.location.href = redirectTarget === "index.html" ? "account.html" : redirectTarget;
        return;
    }
    if (page === "register") $("#register-form").addEventListener("submit", handleRegister);
    if (page === "login") {
        $("#login-form").addEventListener("submit", handleLogin);
        if (getParam("redirect")) {
            showMessage($("#form-message"), tr("سجّل الدخول للمتابعة.", "Log in to continue."), "info");
        }
        const registerLink = $("#register-link");
        if (registerLink && getParam("redirect")) {
            registerLink.href = `register.html?redirect=${encodeURIComponent(redirectTarget)}`;
        }
    }
}

initAuthPage();
