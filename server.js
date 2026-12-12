
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const {
    pool,
    initDatabase
} = require("./database/db");

const app = express();

app.use(cors());
app.use(express.json());

// نمایش فایل‌های سایت از پوشه website
app.use(express.static("website"));

// بررسی سلامت سرور و دیتابیس
app.get("/api/health", async (req, res) => {

    try {
        const result = await pool.query("SELECT NOW() AS current_time");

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

// راه‌اندازی سرور
const PORT = process.env.PORT || 3000;

async function startServer() {

    try {

        await initDatabase();

        app.listen(PORT, () => {
            console.log(`Server running: http://localhost:${PORT}`);
        });

    } catch (error) {

        console.error("Server startup failed:", error.message);
        process.exit(1);

    }
}

startServer();
