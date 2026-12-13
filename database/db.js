
const { Pool } = require("pg");

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes("localhost")
        ? false
        : { rejectUnauthorized: false }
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

    // افزودن ستون‌های موردنیاز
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

    // جلوگیری از ایجاد چند حساب مالک
    await pool.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS users_single_owner
        ON users (is_owner)
        WHERE is_owner = TRUE;
    `);

    // جلوگیری از کد اتصال تکراری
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
            reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // ایجاد حساب مالک در صورت نبودن
    await pool.query(`
        INSERT INTO users (is_owner)
        VALUES (TRUE)
        ON CONFLICT (is_owner) WHERE is_owner = TRUE
        DO NOTHING;
    `);

    // پیدا کردن حساب مالک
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

    // اتصال آیدی تلگرام به حساب مالک
    await pool.query(`
        UPDATE users
        SET telegram_chat_id = $1
        WHERE id = $2;
    `, [telegramId, ownerId]);

    // انتقال وظایف قدیمی به حساب مالک
    await pool.query(`
        UPDATE tasks
        SET user_id = $1
        WHERE user_id IS NULL;
    `, [ownerId]);

    console.log("جداول دیتابیس با موفقیت آماده شدند.");
    console.log("حساب مالک به تلگرام متصل شد.");
    console.log("شناسه حساب مالک:", ownerId);
}

module.exports = {
    pool,
    initDatabase
};
