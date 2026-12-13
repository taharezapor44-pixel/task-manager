
const loginForm = document.getElementById("loginForm");
const passwordInput = document.getElementById("password");
const errorMessage = document.getElementById("errorMessage");
const loginButton = document.getElementById("loginButton");

// اگر قبلاً وارد شده‌ای، مستقیم به داشبورد برو
async function checkLogin() {
    try {
        const response = await fetch("/api/auth/status", {
            credentials: "same-origin"
        });

        const data = await response.json();

        if (data.authenticated) {
            window.location.replace("/dashboard.html");
        }
    } catch (error) {
        console.error("Auth check error:", error);
    }
}

checkLogin();

// ارسال فرم ورود
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const password = passwordInput.value.trim();

    if (!password) {
        errorMessage.textContent = "رمز عبور را وارد کن.";
        return;
    }

    loginButton.disabled = true;
    loginButton.textContent = "در حال بررسی...";
    errorMessage.textContent = "";

    try {
        const response = await fetch("/api/login", {
            method: "POST",
            credentials: "same-origin",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ password })
        });

        const data = await response.json();

        if (!response.ok) {
            errorMessage.textContent =
                data.message || "ورود ناموفق بود.";

            return;
        }

        window.location.replace("/dashboard.html");

    } catch (error) {
        errorMessage.textContent =
            "ارتباط با سرور برقرار نشد.";

        console.error(error);

    } finally {
        loginButton.disabled = false;
        loginButton.textContent = "ورود به داشبورد";
    }
});
