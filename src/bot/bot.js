
const { Telegraf } = require("telegraf");
const { pool } = require("../../database/db");

if (!process.env.BOT_TOKEN) {
    throw new Error("BOT_TOKEN تنظیم نشده است.");
}

if (!process.env.OWNER_TELEGRAM_ID) {
    throw new Error("OWNER_TELEGRAM_ID تنظیم نشده است.");
}

const bot = new Telegraf(process.env.BOT_TOKEN);

// بررسی مالک و دریافت حساب او
async function getOwner(ctx) {
    const telegramId = String(ctx.from.id);

    if (telegramId !== String(process.env.OWNER_TELEGRAM_ID)) {
        await ctx.reply("شما اجازه استفاده از این ربات را ندارید.");
        return null;
    }

    const result = await pool.query(
        `SELECT id FROM users
         WHERE telegram_chat_id = $1 AND is_owner = TRUE`,
        [telegramId]
    );

    if (result.rows.length === 0) {
        await ctx.reply("حساب مالک در دیتابیس پیدا نشد.");
        return null;
    }

    return result.rows[0].id;
}

// دستور شروع
bot.start(async (ctx) => {
    await ctx.reply(
        "سلام! به تسک منیجر خوش آمدی.\n\n" +
        "دستورهای ربات:\n\n" +
        "/add عنوان وظیفه - افزودن وظیفه\n" +
        "/tasks - نمایش وظایف\n" +
        "/done شناسه - تکمیل وظیفه\n" +
        "/delete شناسه - حذف وظیفه\n" +
        "/myid - نمایش آیدی تلگرام"
    );
});

// نمایش آیدی تلگرام
bot.command("myid", async (ctx) => {
    await ctx.reply(`آیدی عددی شما:\n${ctx.from.id}`);
});

// افزودن وظیفه
bot.command("add", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const title = ctx.message.text
            .replace(/^\/add(@\w+)?\s*/i, "")
            .trim();

        if (!title) {
            return ctx.reply("عنوان وظیفه را وارد کن.\nمثال:\n/add مطالعه برنامه نویسی");
        }

        if (title.length > 100) {
            return ctx.reply("عنوان وظیفه نباید بیشتر از ۱۰۰ کاراکتر باشد.");
        }

        await pool.query(
            `INSERT INTO tasks (user_id, title)
             VALUES ($1, $2)`,
            [ownerId, title]
        );

        await ctx.reply("وظیفه با موفقیت ثبت شد.");
    } catch (error) {
        console.error("Add task error:", error);
        await ctx.reply("هنگام ثبت وظیفه خطایی رخ داد.");
    }
});

// نمایش وظایف
bot.command("tasks", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const result = await pool.query(
            `SELECT id, title, completed
             FROM tasks
             WHERE user_id = $1
             ORDER BY created_at DESC`,
            [ownerId]
        );

        if (result.rows.length === 0) {
            return ctx.reply("هنوز هیچ وظیفه‌ای ثبت نکرده‌ای.");
        }

        const message = result.rows.map(task => {
            const status = task.completed ? "انجام شده" : "در انتظار";
            return `${task.id}. ${task.title}\nوضعیت: ${status}`;
        }).join("\n\n");

        await ctx.reply("فهرست وظایف:\n\n" + message);
    } catch (error) {
        console.error("Tasks error:", error);
        await ctx.reply("خطا در دریافت وظایف.");
    }
});

// تکمیل وظیفه
bot.command("done", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(
            ctx.message.text.replace(/^\/done(@\w+)?\s*/i, "").trim()
        );

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return ctx.reply("شناسه معتبر وارد کن.\nمثال:\n/done 1");
        }

        const result = await pool.query(
            `UPDATE tasks
             SET completed = TRUE
             WHERE id = $1 AND user_id = $2
             RETURNING id`,
            [taskId, ownerId]
        );

        if (result.rowCount === 0) {
            return ctx.reply("این وظیفه پیدا نشد.");
        }

        await ctx.reply("وظیفه انجام‌شده علامت خورد.");
    } catch (error) {
        console.error("Done task error:", error);
        await ctx.reply("خطا در تکمیل وظیفه.");
    }
});

// حذف وظیفه
bot.command("delete", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(
            ctx.message.text.replace(/^\/delete(@\w+)?\s*/i, "").trim()
        );

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return ctx.reply("شناسه معتبر وارد کن.\nمثال:\n/delete 1");
        }

        const result = await pool.query(
            `DELETE FROM tasks
             WHERE id = $1 AND user_id = $2
             RETURNING id`,
            [taskId, ownerId]
        );

        if (result.rowCount === 0) {
            return ctx.reply("این وظیفه پیدا نشد.");
        }

        await ctx.reply("وظیفه حذف شد.");
    } catch (error) {
        console.error("Delete task error:", error);
        await ctx.reply("خطا در حذف وظیفه.");
    }
});

// مدیریت خطاها
bot.catch((error) => {
    console.error("Bot error:", error);
});

// راه‌اندازی ربات
async function startBot() {
    console.log("در حال اتصال ربات به تلگرام...");

    await bot.launch();

    console.log("Telegram bot is running.");
}

// توقف ربات
function stopBot(signal) {
    bot.stop(signal);
}

module.exports = {
    bot,
    startBot,
    stopBot
};
