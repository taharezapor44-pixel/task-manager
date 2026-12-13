
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);

const { pool, initDatabase } = require("./database/db");
const { startBot, stopBot } = require("./src/bot/bot");

const app = express();

app.set("trust proxy", 1);

app.use(cors({
    origin: true,
    credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// تنظیمات نشست ورود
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

// بررسی ورود مالک
function requireAuth(req, res, next) {
    if (req.session && req.session.authenticated === true) {
        return next();
    }

    if (req.path.startsWith("/api/")) {
        return res.status(401).json({
            success: false,
            message: "ابتدا وارد حساب شوید."
        });
    }

    return res.redirect("/login.html");
}

// صفحه ورود
app.get("/login.html", (req, res) => {
    if (req.session?.authenticated) {
        return res.redirect("/dashboard.html");
    }

    res.sendFile("login.html", {
        root: "website"
    });
});

// ورود
app.post("/api/login", async (req, res) => {
    try {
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
                console.error(error);
                return res.status(500).json({
                    success: false,
                    message: "خطا در ایجاد نشست ورود."
                });
            }

            req.session.authenticated = true;

            req.session.save((saveError) => {
                if (saveError) {
                    console.error(saveError);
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
    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            success: false,
            message: "خطای سرور."
        });
    }
});

// خروج
app.post("/api/logout", requireAuth, (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                success: false,
                message: "خروج ناموفق بود."
            });
        }

        res.clearCookie("task_manager_session");
        res.json({ success: true });
    });
});

// بررسی وضعیت ورود
app.get("/api/auth/status", (req, res) => {
    res.json({
        authenticated: req.session?.authenticated === true
    });
});

// محافظت از داشبورد و صفحات خصوصی
app.get("/dashboard.html", requireAuth, (req, res) => {
    res.sendFile("dashboard.html", {
        root: "website"
    });
});

app.get("/weekly.html", requireAuth, (req, res) => {
    res.sendFile("weekly.html", {
        root: "website"
    });
});

// فایل‌های عمومی سایت
app.use(express.static("website", {
    index: "index.html"
}));

// سلامت سرور و دیتابیس
app.get("/api/health", async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT NOW() AS current_time"
        );

        res.json({
            success: true,
            databaseTime: result.rows[0].current_time
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false });
    }
});

// مسیرهای ناموجود
app.use((req, res) => {
    res.status(404).json({
        message: "مسیر موردنظر پیدا نشد."
    });
});

const PORT = process.env.PORT || 3000;

let server;

async function startServer() {
    try {
        if (!process.env.SESSION_SECRET ||
            !process.env.DASHBOARD_PASSWORD) {
            throw new Error("تنظیمات ورود در فایل محیطی ناقص است.");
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
