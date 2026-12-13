
"use strict";

const { Pool } = require("pg");

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes("localhost")
        ? false
        : { rejectUnauthorized: false },

    // منطقه زمانی تمام اتصال‌های دیتابیس
    options: "-c timezone=Asia/Tehran"
});

pool.on("error", (error) => {
    console.error("خطای دیتابیس:", error.message);
});

async function initDatabase() {
    // جدول کاربران
    await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
            id SERIAL PRIMARY KEY,
            telegram_chat_id BIGINT UNIQUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `);

    await pool.query(`
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS is_owner BOOLEAN NOT NULL DEFAULT FALSE;
    `);

    await pool.query(`
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS link_code VARCHAR(10);
    `);

    await pool.query(`
        ALTER TABLE users
        ADD COLUMN IF NOT EXISTS link_code_expires_at TIMESTAMP;
    `);

    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS users_single_owner
        ON users (is_owner)
        WHERE is_owner = TRUE;
    `);

    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS users_unique_link_code
        ON users (link_code)
        WHERE link_code IS NOT NULL;
    `);

    // جدول وظایف
    await pool.query(`
        CREATE TABLE IF NOT EXISTS tasks (
            id SERIAL PRIMARY KEY,
            user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
            title VARCHAR(100) NOT NULL,
            priority VARCHAR(10) NOT NULL DEFAULT 'medium',
            completed BOOLEAN NOT NULL DEFAULT FALSE,
            due_at TIMESTAMP NULL,
            reminder_at TIMESTAMPTZ NULL,
            reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // افزودن ستون‌ها برای دیتابیس‌های قبلی
    await pool.query(`
        ALTER TABLE tasks
        ADD COLUMN IF NOT EXISTS reminder_at TIMESTAMP NULL;
    `);

    await pool.query(`
        ALTER TABLE tasks
        ADD COLUMN IF NOT EXISTS reminder_sent
        BOOLEAN NOT NULL DEFAULT FALSE;
    `);

    // حذف موقت محدودیت قدیمی
    await pool.query(`
        ALTER TABLE tasks
        DROP CONSTRAINT IF EXISTS tasks_reminder_before_due;
    `);

    // تبدیل زمان یادآوری به زمان استاندارد
    await pool.query(`
        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = 'public'
                AND table_name = 'tasks'
                AND column_name = 'reminder_at'
                AND data_type = 'timestamp without time zone'
            ) THEN
                ALTER TABLE tasks
                ALTER COLUMN reminder_at TYPE TIMESTAMPTZ
                USING reminder_at AT TIME ZONE 'Asia/Tehran';
            END IF;
        END
        $$;
    `);

    // محدودیت یادآوری باید قبل از روز انجام باشد
    await pool.query(`
        ALTER TABLE tasks
        ADD CONSTRAINT tasks_reminder_before_due
        CHECK (
            reminder_at IS NULL
            OR (
                due_at IS NOT NULL
                AND
                (reminder_at AT TIME ZONE 'Asia/Tehran')::date
                < due_at::date
            )
        );
    `);

    // ایندکس یادآوری‌های ارسال‌نشده
    await pool.query(`
        CREATE INDEX IF NOT EXISTS tasks_pending_reminders
        ON tasks (reminder_at)
        WHERE reminder_at IS NOT NULL
        AND reminder_sent = FALSE
        AND completed = FALSE;
    `);

    // ایجاد حساب مالک در صورت نبودن
    await pool.query(`
        INSERT INTO users (is_owner)
        VALUES (TRUE)
        ON CONFLICT (is_owner) WHERE is_owner = TRUE
        DO NOTHING;
    `);

    const ownerResult = await pool.query(`
        SELECT id FROM users
        WHERE is_owner = TRUE
        LIMIT 1;
    `);

    if (ownerResult.rows.length === 0) {
        throw new Error("حساب مالک در دیتابیس پیدا نشد.");
    }

    const ownerId = ownerResult.rows[0].id;

    // بررسی آیدی تلگرام مالک
    const telegramId = process.env.OWNER_TELEGRAM_ID;

    if (!telegramId || !/^\d+$/.test(telegramId)) {
        throw new Error("OWNER_TELEGRAM_ID معتبر نیست.");
    }

    await pool.query(`
        UPDATE users
        SET telegram_chat_id = $1
        WHERE id = $2;
    `, [telegramId, ownerId]);

    // انتقال وظایف قدیمی بدون مالک
    await pool.query(`
        UPDATE tasks
        SET user_id = $1
        WHERE user_id IS NULL;
    `, [ownerId]);

    console.log("جداول دیتابیس با موفقیت آماده شدند.");
    console.log("منطقه زمانی: Asia/Tehran");
    console.log("حساب مالک به تلگرام متصل شد.");
}

module.exports = {
    pool,
    initDatabase
};
