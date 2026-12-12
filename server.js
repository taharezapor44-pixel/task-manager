
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const { pool, initDatabase } = require("./database/db");
const { startBot, stopBot } = require("./src/bot/bot");

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.static("website"));

// بررسی اتصال سرور و دیتابیس
app.get("/api/health", async (req, res) => {
    try {
        const result = await pool.query("SELECT NOW() AS current_time");

        res.json({
            success: true,
            message: "سرور و دیتابیس متصل هستند.",
            databaseTime: result.rows[0].current_time
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false });
    }
});

// مدیریت مسیرهای ناموجود
app.use((req, res) => {
    res.status(404).json({
        message: "مسیر موردنظر پیدا نشد."
    });
});

const PORT = process.env.PORT || 3000;

let server;

async function startServer() {
    try {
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
