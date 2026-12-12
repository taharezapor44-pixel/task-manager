
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const {
    pool,
    initDatabase
} = require("./database/db");

const app = express();

// تنظیمات اصلی
app.use(cors());
app.use(express.json());

// نمایش فایل‌های سایت از پوشه website
app.use(express.static("website"));

// مسیر اصلی سایت
app.get("/", (req, res) => {
    res.sendFile("index.html", {
        root: "website"
    });
});

// بررسی سلامت سرور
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
        console.error("Database error:", error);

        res.status(500).json({
            success: false,
            message: "اتصال به دیتابیس ناموفق بود."
        });
    }
});

// مدیریت خطاهای مسیرها
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "مسیر موردنظر پیدا نشد."
    });
});

// راه‌اندازی سرور
const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        console.log("Starting Task Manager...");

        if (!process.env.DATABASE_URL) {
            throw new Error("DATABASE_URL در تنظیمات محیطی تعریف نشده است.");
        }

        await initDatabase();

        app.listen(PORT, "0.0.0.0", () => {
            console.log(`Task Manager running on port ${PORT}`);
            console.log("Database connected successfully.");
        });

    } catch (error) {
        console.error("Server startup failed:");
        console.error(error);

        process.exit(1);
    }
}

startServer();
