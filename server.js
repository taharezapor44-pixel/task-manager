
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const { pool, initDatabase } = require("./database/db");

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

// نمایش تمام وظایف
app.get("/api/tasks", async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM tasks ORDER BY created_at DESC"
        );

        res.json({
            success: true,
            tasks: result.rows
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "خطا در دریافت وظایف" });
    }
});

// افزودن وظیفه
app.post("/api/tasks", async (req, res) => {
    try {
        const { title, priority = "medium" } = req.body;

        if (!title || !title.trim()) {
            return res.status(400).json({
                message: "عنوان وظیفه الزامی است."
            });
        }

        if (!["low", "medium", "high"].includes(priority)) {
            return res.status(400).json({
                message: "اولویت نامعتبر است."
            });
        }

        const result = await pool.query(
            `INSERT INTO tasks (title, priority)
             VALUES ($1, $2)
             RETURNING *`,
            [title.trim(), priority]
        );

        res.status(201).json({
            success: true,
            task: result.rows[0]
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "خطا در ایجاد وظیفه" });
    }
});

// ویرایش وظیفه
app.put("/api/tasks/:id", async (req, res) => {
    try {
        const { title, priority } = req.body;
        const { id } = req.params;

        if (!title || !title.trim()) {
            return res.status(400).json({
                message: "عنوان وظیفه الزامی است."
            });
        }

        if (!["low", "medium", "high"].includes(priority)) {
            return res.status(400).json({
                message: "اولویت نامعتبر است."
            });
        }

        const result = await pool.query(
            `UPDATE tasks
             SET title = $1, priority = $2
             WHERE id = $3
             RETURNING *`,
            [title.trim(), priority, id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                message: "وظیفه پیدا نشد."
            });
        }

        res.json({
            success: true,
            task: result.rows[0]
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "خطا در ویرایش وظیفه" });
    }
});

// تغییر وضعیت تکمیل وظیفه
app.patch("/api/tasks/:id/complete", async (req, res) => {
    try {
        const result = await pool.query(
            `UPDATE tasks
             SET completed = NOT completed
             WHERE id = $1
             RETURNING *`,
            [req.params.id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                message: "وظیفه پیدا نشد."
            });
        }

        res.json({
            success: true,
            task: result.rows[0]
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "خطا در تغییر وضعیت" });
    }
});

// حذف وظیفه
app.delete("/api/tasks/:id", async (req, res) => {
    try {
        const result = await pool.query(
            "DELETE FROM tasks WHERE id = $1 RETURNING *",
            [req.params.id]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({
                message: "وظیفه پیدا نشد."
            });
        }

        res.json({
            success: true,
            message: "وظیفه حذف شد."
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: "خطا در حذف وظیفه" });
    }
});

// مدیریت مسیرهای ناموجود
app.use((req, res) => {
    res.status(404).json({
        message: "مسیر موردنظر پیدا نشد."
    });
});

// راه‌اندازی سرور
const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        await initDatabase();

        app.listen(PORT, "0.0.0.0", () => {
            console.log(`Server running on port ${PORT}`);
        });
    } catch (error) {
        console.error("Server startup failed:");
        console.error(error);
        process.exit(1);
    }
}

startServer();
