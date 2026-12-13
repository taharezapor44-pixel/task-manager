
const express = require("express");
const router = express.Router();

const { pool } = require("../../database/db");

// دریافت تمام وظایف مالک
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                id,
                title,
                priority,
                completed,
                due_at,
                created_at
            FROM tasks
            WHERE user_id = (
                SELECT id FROM users WHERE is_owner = TRUE LIMIT 1
            )
            ORDER BY created_at DESC
        `);

        res.json({
            success: true,
            tasks: result.rows
        });

    } catch (error) {
        console.error("Get tasks error:", error);

        res.status(500).json({
            success: false,
            message: "دریافت وظایف ناموفق بود."
        });
    }
});

// افزودن وظیفه
router.post("/", async (req, res) => {
    try {
        const { title, priority } = req.body;

        if (
            typeof title !== "string" ||
            !title.trim() ||
            title.trim().length > 100
        ) {
            return res.status(400).json({
                success: false,
                message: "عنوان وظیفه معتبر نیست."
            });
        }

        const allowedPriorities = ["low", "medium", "high"];

        const selectedPriority = allowedPriorities.includes(priority)
            ? priority
            : "medium";

        const result = await pool.query(`
            INSERT INTO tasks (user_id, title, priority)
            VALUES (
                (SELECT id FROM users WHERE is_owner = TRUE LIMIT 1),
                $1,
                $2
            )
            RETURNING *
        `, [title.trim(), selectedPriority]);

        res.status(201).json({
            success: true,
            task: result.rows[0]
        });

    } catch (error) {
        console.error("Add task error:", error);

        res.status(500).json({
            success: false,
            message: "ثبت وظیفه ناموفق بود."
        });
    }
});

// تکمیل وظیفه
router.patch("/:id/complete", async (req, res) => {
    try {
        const taskId = Number(req.params.id);

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return res.status(400).json({
                success: false,
                message: "شناسه وظیفه معتبر نیست."
            });
        }

        const result = await pool.query(`
            UPDATE tasks
            SET completed = NOT completed
            WHERE id = $1
            AND user_id = (
                SELECT id FROM users WHERE is_owner = TRUE LIMIT 1
            )
            RETURNING *
        `, [taskId]);

        if (result.rowCount === 0) {
            return res.status(404).json({
                success: false,
                message: "وظیفه پیدا نشد."
            });
        }

        res.json({
            success: true,
            task: result.rows[0]
        });

    } catch (error) {
        console.error("Complete task error:", error);

        res.status(500).json({
            success: false,
            message: "تغییر وضعیت وظیفه ناموفق بود."
        });
    }
});

// حذف وظیفه
router.delete("/:id", async (req, res) => {
    try {
        const taskId = Number(req.params.id);

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return res.status(400).json({
                success: false,
                message: "شناسه وظیفه معتبر نیست."
            });
        }

        const result = await pool.query(`
            DELETE FROM tasks
            WHERE id = $1
            AND user_id = (
                SELECT id FROM users WHERE is_owner = TRUE LIMIT 1
            )
            RETURNING id
        `, [taskId]);

        if (result.rowCount === 0) {
            return res.status(404).json({
                success: false,
                message: "وظیفه پیدا نشد."
            });
        }

        res.json({
            success: true,
            message: "وظیفه حذف شد."
        });

    } catch (error) {
        console.error("Delete task error:", error);

        res.status(500).json({
            success: false,
            message: "حذف وظیفه ناموفق بود."
        });
    }
});

module.exports = router;
