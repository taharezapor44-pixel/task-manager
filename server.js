
require("dotenv").config();

const express = require("express");
const path = require("path");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const rateLimit = require("express-rate-limit");
const { csrfSync } = require("csrf-sync");

const { pool, initDatabase } = require("./database/db");
const { startBot, stopBot } = require("./src/bot/bot");
const taskRoutes = require("./src/routes/tasks");

const app = express();

app.set("trust proxy", 1);

app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: false }));

// محدودیت تلاش ورود
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "تعداد تلاش‌ها زیاد است. ۱۵ دقیقه بعد دوباره امتحان کن."
    }
});

// مدیریت نشست‌ها
app.use(session({
    store: new PgSession({
        pool,
        tableName: "user_sessions",
        createTableIfMissing: true
    }),
    name: "task_manager_session",
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        maxAge: 1000 * 60 * 60 * 24
    }
}));

// احراز هویت
function requireAuth(req, res, next) {
    if (req.session?.authenticated === true) {
        return next();
    }

    if (req.originalUrl.startsWith("/api/")) {
        return res.status(401).json({
            success: false,
            message: "ابتدا وارد حساب شوید."
        });
    }

    return res.redirect("/login.html");
}

// تنظیمات CSRF
const {
    generateToken,
    csrfSynchronisedProtection,
    invalidCsrfTokenError
} = csrfSync({
    getTokenFromRequest: (req) => req.headers["x-csrf-token"]
});

// دریافت توکن امنیتی
app.get("/api/csrf-token", (req, res) => {
    res.set("Cache-Control", "no-store");

    res.json({
        csrfToken: generateToken(req)
    });
});

// صفحه ورود
app.get("/login.html", (req, res) => {
    if (req.session?.authenticated) {
        return res.redirect("/dashboard.html");
    }

    res.sendFile(
        path.join(__dirname, "website", "login.html")
    );
});

// ورود مالک
app.post(
    "/api/login",
    loginLimiter,
    csrfSynchronisedProtection,
    (req, res) => {
        const password = req.body.password;

        if (
            typeof password !== "string" ||
            !process.env.DASHBOARD_PASSWORD ||
            password !== process.env.DASHBOARD_PASSWORD
        ) {
            return res.status(401).json({
                success: false,
                message: "رمز عبور اشتباه است."
            });
        }

        req.session.regenerate((error) => {
            if (error) {
                console.error("Session error:", error);

                return res.status(500).json({
                    success: false,
                    message: "ایجاد نشست ناموفق بود."
                });
            }

            req.session.authenticated = true;

            req.session.save((saveError) => {
                if (saveError) {
                    console.error("Session save error:", saveError);

                    return res.status(500).json({
                        success: false,
                        message: "ذخیره نشست ناموفق بود."
                    });
                }

                res.json({
                    success: true,
                    message: "ورود موفقیت‌آمیز بود."
                });
            });
        });
    }
);

// خروج از حساب
app.post(
    "/api/logout",
    requireAuth,
    csrfSynchronisedProtection,
    (req, res) => {
        req.session.destroy((error) => {
            if (error) {
                console.error("Logout error:", error);

                return res.status(500).json({
                    success: false,
                    message: "خروج ناموفق بود."
                });
            }

            res.clearCookie("task_manager_session", {
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "strict"
            });

            res.json({
                success: true,
                message: "با موفقیت خارج شدی."
            });
        });
    }
);

// بررسی وضعیت ورود
app.get("/api/auth/status", (req, res) => {
    res.set("Cache-Control", "no-store");

    res.json({
        authenticated: req.session?.authenticated === true
    });
});

// محافظت از داشبورد
app.get("/dashboard.html", requireAuth, (req, res) => {
    res.sendFile(
        path.join(__dirname, "website", "dashboard.html")
    );
});

// محافظت از برنامه هفتگی
app.get("/weekly.html", requireAuth, (req, res) => {
    res.sendFile(
        path.join(__dirname, "website", "weekly.html")
    );
});

// محافظت از سایر صفحات HTML
app.use((req, res, next) => {
    const publicPages = [
        "/index.html",
        "/login.html"
    ];

    if (
        req.method === "GET" &&
        req.path.toLowerCase().endsWith(".html") &&
        !publicPages.includes(req.path)
    ) {
        return requireAuth(req, res, next);
    }

    next();
});

// محافظت از API وظایف
app.use(
    "/api/tasks",
    requireAuth,
    csrfSynchronisedProtection,
    taskRoutes
);

// سلامت سرور
app.get("/api/health", async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT NOW() AS current_time"
        );

        res.json({
            success: true,
            message: "سرور و دیتابیس متصل هستند.",
            databaseTime: result.rows[0].current_time
        });

    } catch (error) {
        console.error("Health check error:", error);

        res.status(500).json({
            success: false
        });
    }
});

// فایل‌های عمومی سایت
app.use(express.static(
    path.join(__dirname, "website")
));

// مسیرهای ناموجود
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "مسیر موردنظر پیدا نشد."
    });
});

// مدیریت خطاها
app.use((error, req, res, next) => {
    if (error === invalidCsrfTokenError) {
        return res.status(403).json({
            success: false,
            message: "درخواست معتبر نیست. صفحه را تازه‌سازی کن."
        });
    }

    console.error("Server error:", error);

    res.status(500).json({
        success: false,
        message: "خطای داخلی سرور."
    });
});

// شروع سرور
const PORT = process.env.PORT || 3000;

let server;

async function startServer() {
    try {
        if (
            !process.env.SESSION_SECRET ||
            !process.env.DASHBOARD_PASSWORD
        ) {
            throw new Error("تنظیمات ورود ناقص است.");
        }

        await initDatabase();

        server = app.listen(PORT, "0.0.0.0", () => {
            console.log(`Server running on port ${PORT}`);
        });

        await startBot();

    } catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
}

// خاموش کردن صحیح سرور
async function shutdown(signal) {
    console.log(`Received ${signal}. Shutting down...`);

    stopBot(signal);

    if (server) {
        server.close(async () => {
            await pool.end();
            process.exit(0);
        });
    } else {
        await pool.end();
        process.exit(0);
    }
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

startServer();
