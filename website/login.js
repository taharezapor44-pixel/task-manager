
"use strict";

const loginForm = document.getElementById("loginForm");
const passwordInput = document.getElementById("password");
const errorMessage = document.getElementById("errorMessage");
const loginButton = document.getElementById("loginButton");

let csrfToken = null;

// ================================
// دریافت توکن امنیتی
// ================================

async function getCsrfToken() {
    const response = await fetch("/api/csrf-token", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.csrfToken) {
        throw new Error("دریافت توکن امنیتی ناموفق بود.");
    }

    csrfToken = data.csrfToken;

    return csrfToken;
}

// ================================
// بررسی وضعیت ورود
// ================================

async function checkLogin() {
    try {
        const response = await fetch("/api/auth/status", {
            credentials: "same-origin",
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error("بررسی وضعیت ورود ناموفق بود.");
        }

        const data = await response.json();

        if (data.authenticated) {
            window.location.replace("/dashboard.html");
            return;
        }

        await getCsrfToken();

    } catch (error) {
        console.error("Auth check error:", error);

        errorMessage.textContent =
            "ارتباط با سرور برقرار نشد. صفحه را دوباره بارگذاری کن.";
    }
}

// ================================
// ارسال فرم ورود
// ================================

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const password = passwordInput.value;

    if (!password.trim()) {
        errorMessage.textContent = "رمز عبور را وارد کن.";
        return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "در حال بررسی...";
    errorMessage.textContent = "";

    try {
        if (!csrfToken) {
            await getCsrfToken();
        }

        const response = await fetch("/api/login", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            },
            body: JSON.stringify({ password })
        });

        const data = await response.json();

        if (!response.ok) {
            if (response.status === 403) {
                csrfToken = null;
                await getCsrfToken();
            }

            errorMessage.textContent =
                data.message || "ورود ناموفق بود.";

            return;
        }

        window.location.replace("/dashboard.html");

    } catch (error) {
        console.error("Login error:", error);

        errorMessage.textContent =
            "ارتباط با سرور برقرار نشد. دوباره تلاش کن.";

    } finally {
        loginButton.disabled = false;
        loginButton.textContent = "ورود به داشبورد";
    }
});

// ================================
// شروع برنامه
// ================================

checkLogin();
