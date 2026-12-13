
"use strict";

const express = require("express");
const router = express.Router();

const { pool } = require("../../database/db");

function isValidDate(value) {
    if (
        typeof value !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
        return false;
    }

    const date = new Date(`${value}T00:00:00Z`);

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

function isValidTime(value) {
    return typeof value === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validateTaskInput(data, requirePriority = false) {
    const {
        title,
        priority,
        dueDate,
        reminderDate,
        reminderTime
    } = data;

    if (
        typeof title !== "string" ||
        !title.trim() ||
        title.trim().length > 100
    ) {
        return "عنوان وظیفه معتبر نیست.";
    }

    if (dueDate && !isValidDate(dueDate)) {
        return "تاریخ انجام معتبر نیست.";
    }

    const hasReminder = Boolean(reminderDate || reminderTime);

    if (hasReminder) {
        if (
            !isValidDate(reminderDate) ||
            !isValidTime(reminderTime)
        ) {
            return "روز یا ساعت یادآوری معتبر نیست.";
        }

        if (!dueDate) {
            return "برای تنظیم یادآوری، تاریخ انجام را مشخص کن.";
        }

        if (reminderDate >= dueDate) {
            return "روز یادآوری باید قبل از روز انجام وظیفه باشد.";
        }
    }

    const allowedPriorities = ["low", "medium", "high"];

    if (
        requirePriority &&
        !allowedPriorities.includes(priority)
    ) {
        return "اولویت معتبر نیست.";
    }

    return null;
}

const taskDateFields = `
    to_char(due_at, 'YYYY-MM-DD') AS due_date,

    to_char(
        reminder_at AT TIME ZONE 'Asia/Tehran',
        'YYYY-MM-DD'
    ) AS reminder_date,

    to_char(
        reminder_at AT TIME ZONE 'Asia/Tehran',
        'HH24:MI'
    ) AS reminder_time
`;

// دریافت وظایف
router.get("/", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                id,
                title,
                priority,
                completed,
                due_at,
                reminder_at,
                reminder_sent,
                created_at,
                ${taskDateFields}
            FROM tasks
            WHERE user_id = (
                SELECT id FROM users
                WHERE is_owner = TRUE
                LIMIT 1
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
        const validationError = validateTaskInput(req.body);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        const {
            title,
            priority,
            dueDate,
            reminderDate,
            reminderTime
        } = req.body;

        const allowedPriorities = ["low", "medium", "high"];

        const selectedPriority = allowedPriorities.includes(priority)
            ? priority
            : "medium";

        const hasReminder = Boolean(reminderDate || reminderTime);

        const result = await pool.query(`
            INSERT INTO tasks (
                user_id,
                title,
                priority,
                due_at,
                reminder_at,
                reminder_sent
            )
            VALUES (
                (SELECT id FROM users WHERE is_owner = TRUE LIMIT 1),
                $1,
                $2,
                $3::date,
                CASE
                    WHEN $4::date IS NULL THEN NULL
                    ELSE (
                        ($4::date + $5::time)
                        AT TIME ZONE 'Asia/Tehran'
                    )
                END,
                FALSE
            )
            RETURNING
                *,
                ${taskDateFields}
        `, [
            title.trim(),
            selectedPriority,
            dueDate || null,
            hasReminder ? reminderDate : null,
            hasReminder ? reminderTime : null
        ]);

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

// ویرایش وظیفه
router.patch("/:id", async (req, res) => {
    try {
        const taskId = Number(req.params.id);

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return res.status(400).json({
                success: false,
                message: "شناسه وظیفه معتبر نیست."
            });
        }

        const validationError = validateTaskInput(req.body, true);

        if (validationError) {
            return res.status(400).json({
                success: false,
                message: validationError
            });
        }

        const {
            title,
            priority,
            dueDate,
            reminderDate,
            reminderTime
        } = req.body;

        const hasReminder = Boolean(reminderDate || reminderTime);

        const result = await pool.query(`
            UPDATE tasks
            SET
                title = $1,
                priority = $2,
                due_at = $3::date,
                reminder_at = CASE
                    WHEN $4::date IS NULL THEN NULL
                    ELSE (
                        ($4::date + $5::time)
                        AT TIME ZONE 'Asia/Tehran'
                    )
                END,
                reminder_sent = FALSE
            WHERE id = $6
            AND user_id = (
                SELECT id FROM users
                WHERE is_owner = TRUE
                LIMIT 1
            )
            RETURNING
                *,
                ${taskDateFields}
        `, [
            title.trim(),
            priority,
            dueDate || null,
            hasReminder ? reminderDate : null,
            hasReminder ? reminderTime : null,
            taskId
        ]);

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
        console.error("Edit task error:", error);

        res.status(500).json({
            success: false,
            message: "ویرایش وظیفه ناموفق بود."
        });
    }
});

// تکمیل یا بازگرداندن وظیفه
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
                SELECT id FROM users
                WHERE is_owner = TRUE
                LIMIT 1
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
                SELECT id FROM users
                WHERE is_owner = TRUE
                LIMIT 1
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
