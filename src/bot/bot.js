
const { Telegraf, Markup } = require("telegraf");
const { pool } = require("../../database/db");

if (!process.env.BOT_TOKEN) {
    throw new Error("BOT_TOKEN تنظیم نشده است.");
}

if (!process.env.OWNER_TELEGRAM_ID) {
    throw new Error("OWNER_TELEGRAM_ID تنظیم نشده است.");
}

const bot = new Telegraf(process.env.BOT_TOKEN);

// وضعیت مکالمه کاربر
const userStates = new Map();

// =====================================
// بررسی مالک
// =====================================

async function getOwner(ctx) {
    if (!ctx.from) return null;

    const telegramId = String(ctx.from.id);

    if (telegramId !== String(process.env.OWNER_TELEGRAM_ID)) {
        await ctx.reply("شما اجازه استفاده از این ربات را ندارید.");
        return null;
    }

    const result = await pool.query(
        `SELECT id FROM users
         WHERE telegram_chat_id = $1
         AND is_owner = TRUE`,
        [telegramId]
    );

    if (result.rows.length === 0) {
        await ctx.reply("حساب مالک در دیتابیس پیدا نشد.");
        return null;
    }

    return result.rows[0].id;
}

// =====================================
// منوی اصلی
// =====================================

function mainMenu() {
    return Markup.inlineKeyboard([
        [
            Markup.button.callback("➕ افزودن وظیفه", "add_task"),
            Markup.button.callback("📋 لیست وظایف", "list_tasks")
        ],
        [
            Markup.button.callback("✏️ ویرایش وظیفه", "edit_task"),
            Markup.button.callback("✅ انجام‌شده‌ها", "completed_tasks")
        ],
        [
            Markup.button.callback("🗑 حذف وظیفه", "delete_task"),
            Markup.button.callback("📅 برنامه هفتگی", "weekly_tasks")
        ],
        [
            Markup.button.callback("📊 آمار و گزارش", "task_stats")
        ],
        [
            Markup.button.callback("ℹ️ راهنما", "help")
        ]
    ]);
}

async function showMainMenu(ctx, edit = false) {
    const message =
        "سلام! 👋\n\n" +
        "به ربات مدیریت وظایف خوش آمدی.\n\n" +
        "از منوی زیر بخش موردنظرت رو انتخاب کن:";

    if (edit) {
        try {
            await ctx.editMessageText(message, mainMenu());
            return;
        } catch (error) {
            // اگر پیام قابل ویرایش نبود، پیام جدید ارسال می‌شود.
        }
    }

    await ctx.reply(message, mainMenu());
}

// =====================================
// نمایش منوی اصلی با /start
// =====================================

bot.start(async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        userStates.delete(ctx.from.id);

        await showMainMenu(ctx);

    } catch (error) {
        console.error("Start error:", error);
        await ctx.reply("خطا در اجرای ربات.");
    }
});

// =====================================
// بازگشت به منوی اصلی
// =====================================

bot.action("main_menu", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        userStates.delete(ctx.from.id);

        await ctx.answerCbQuery();
        await showMainMenu(ctx, true);

    } catch (error) {
        console.error("Main menu error:", error);
    }
});

// =====================================
// لغو عملیات
// =====================================

bot.action("cancel_action", async (ctx) => {
    userStates.delete(ctx.from.id);

    await ctx.answerCbQuery("عملیات لغو شد.");

    await showMainMenu(ctx, true);
});

// =====================================
// افزودن وظیفه
// =====================================

bot.action("add_task", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        userStates.set(ctx.from.id, {
            action: "add"
        });

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            "➕ افزودن وظیفه\n\n" +
            "عنوان وظیفه جدید رو ارسال کن.\n\n" +
            "حداکثر ۱۰۰ کاراکتر.",
            Markup.inlineKeyboard([
                [Markup.button.callback("لغو", "cancel_action")]
            ])
        );

    } catch (error) {
        console.error("Add menu error:", error);
    }
});

// =====================================
// نمایش همه وظایف
// =====================================

async function showTasks(ctx, ownerId, completed = null) {
    let query = `
        SELECT id, title, completed, priority, due_at
        FROM tasks
        WHERE user_id = $1
    `;

    const params = [ownerId];

    if (completed !== null) {
        query += " AND completed = $2";
        params.push(completed);
    }

    query += " ORDER BY created_at DESC LIMIT 30";

    const result = await pool.query(query, params);

    if (result.rows.length === 0) {
        return ctx.editMessageText(
            "هیچ وظیفه‌ای در این بخش وجود ندارد.",
            Markup.inlineKeyboard([
                [Markup.button.callback("بازگشت به منو", "main_menu")]
            ])
        );
    }

    const buttons = result.rows.map(task => {
        const status = task.completed ? "✅" : "⏳";

        return [
            Markup.button.callback(
                `${status} ${task.title.slice(0, 35)} (#${task.id})`,
                `task_info_${task.id}`
            )
        ];
    });

    buttons.push([
        Markup.button.callback("بازگشت به منو", "main_menu")
    ]);

    const message = result.rows.map(task => {
        const status = task.completed ? "انجام شده" : "در انتظار";

        return (
            `شناسه: ${task.id}\n` +
            `عنوان: ${task.title}\n` +
            `وضعیت: ${status}`
        );
    }).join("\n\n");

    await ctx.editMessageText(
        "📋 فهرست وظایف:\n\n" + message,
        Markup.inlineKeyboard(buttons)
    );
}

bot.action("list_tasks", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await ctx.answerCbQuery();

        await showTasks(ctx, ownerId);

    } catch (error) {
        console.error("List tasks error:", error);
        await ctx.reply("خطا در دریافت وظایف.");
    }
});

// =====================================
// نمایش وظایف انجام‌شده
// =====================================

bot.action("completed_tasks", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await ctx.answerCbQuery();

        await showTasks(ctx, ownerId, true);

    } catch (error) {
        console.error("Completed tasks error:", error);
    }
});

// =====================================
// انتخاب یک وظیفه
// =====================================

bot.action(/^task_info_(\d+)$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(ctx.match[1]);

        const result = await pool.query(
            `SELECT id, title, completed, priority, due_at
             FROM tasks
             WHERE id = $1 AND user_id = $2`,
            [taskId, ownerId]
        );

        if (result.rows.length === 0) {
            await ctx.answerCbQuery("وظیفه پیدا نشد.");
            return;
        }

        const task = result.rows[0];

        const message =
            `📌 جزئیات وظیفه\n\n` +
            `شناسه: ${task.id}\n` +
            `عنوان: ${task.title}\n` +
            `وضعیت: ${task.completed ? "انجام شده" : "در انتظار"}\n` +
            `اولویت: ${task.priority}`;

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            message,
            Markup.inlineKeyboard([
                [
                    Markup.button.callback(
                        task.completed ? "بازگرداندن به در انتظار" : "علامت‌گذاری انجام‌شده",
                        `toggle_${task.id}`
                    )
                ],
                [
                    Markup.button.callback("✏️ ویرایش عنوان", `edit_${task.id}`),
                    Markup.button.callback("🗑 حذف", `delete_${task.id}`)
                ],
                [
                    Markup.button.callback("بازگشت به منو", "main_menu")
                ]
            ])
        );

    } catch (error) {
        console.error("Task info error:", error);
    }
});

// =====================================
// تغییر وضعیت وظیفه
// =====================================

bot.action(/^toggle_(\d+)$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(ctx.match[1]);

        const result = await pool.query(
            `UPDATE tasks
             SET completed = NOT completed
             WHERE id = $1 AND user_id = $2
             RETURNING completed`,
            [taskId, ownerId]
        );

        if (result.rowCount === 0) {
            await ctx.answerCbQuery("وظیفه پیدا نشد.");
            return;
        }

        await ctx.answerCbQuery("وضعیت وظیفه تغییر کرد.");

        await showTasks(ctx, ownerId);

    } catch (error) {
        console.error("Toggle task error:", error);
    }
});

// =====================================
// ویرایش وظیفه
// =====================================

bot.action("edit_task", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await ctx.answerCbQuery();

        await showTasks(ctx, ownerId);

    } catch (error) {
        console.error("Edit menu error:", error);
    }
});

bot.action(/^edit_(\d+)$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(ctx.match[1]);

        const result = await pool.query(
            `SELECT id FROM tasks
             WHERE id = $1 AND user_id = $2`,
            [taskId, ownerId]
        );

        if (result.rowCount === 0) {
            await ctx.answerCbQuery("وظیفه پیدا نشد.");
            return;
        }

        userStates.set(ctx.from.id, {
            action: "edit",
            taskId
        });

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            "✏️ ویرایش وظیفه\n\n" +
            "عنوان جدید وظیفه رو ارسال کن:",
            Markup.inlineKeyboard([
                [Markup.button.callback("لغو", "cancel_action")]
            ])
        );

    } catch (error) {
        console.error("Edit task error:", error);
    }
});

// =====================================
// حذف وظیفه
// =====================================

bot.action("delete_task", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await ctx.answerCbQuery();

        await showTasks(ctx, ownerId);

    } catch (error) {
        console.error("Delete menu error:", error);
    }
});

bot.action(/^delete_(\d+)$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(ctx.match[1]);

        const result = await pool.query(
            `SELECT id, title FROM tasks
             WHERE id = $1 AND user_id = $2`,
            [taskId, ownerId]
        );

        if (result.rowCount === 0) {
            await ctx.answerCbQuery("وظیفه پیدا نشد.");
            return;
        }

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            `آیا از حذف این وظیفه مطمئنی؟\n\n${result.rows[0].title}`,
            Markup.inlineKeyboard([
                [
                    Markup.button.callback("بله، حذف شود", `confirm_delete_${taskId}`)
                ],
                [
                    Markup.button.callback("لغو", "main_menu")
                ]
            ])
        );

    } catch (error) {
        console.error("Delete confirm error:", error);
    }
});

bot.action(/^confirm_delete_(\d+)$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(ctx.match[1]);

        const result = await pool.query(
            `DELETE FROM tasks
             WHERE id = $1 AND user_id = $2
             RETURNING id`,
            [taskId, ownerId]
        );

        await ctx.answerCbQuery(
            result.rowCount ? "وظیفه حذف شد." : "وظیفه پیدا نشد."
        );

        await showTasks(ctx, ownerId);

    } catch (error) {
        console.error("Delete task error:", error);
    }
});

// =====================================
// برنامه هفتگی
// =====================================

bot.action("weekly_tasks", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const result = await pool.query(
            `SELECT id, title, due_at, completed
             FROM tasks
             WHERE user_id = $1
             AND due_at >= CURRENT_DATE
             AND due_at < CURRENT_DATE + INTERVAL '7 days'
             ORDER BY due_at ASC`,
            [ownerId]
        );

        await ctx.answerCbQuery();

        if (result.rows.length === 0) {
            return ctx.editMessageText(
                "📅 برای هفت روز آینده وظیفه زمان‌بندی‌شده‌ای ثبت نشده است.",
                Markup.inlineKeyboard([
                    [Markup.button.callback("بازگشت به منو", "main_menu")]
                ])
            );
        }

        const message = result.rows.map(task => {
            const date = new Date(task.due_at).toLocaleDateString("fa-IR");

            return (
                `${task.completed ? "✅" : "⏳"} ${task.title}\n` +
                `تاریخ: ${date}`
            );
        }).join("\n\n");

        await ctx.editMessageText(
            "📅 برنامه هفت روز آینده:\n\n" + message,
            Markup.inlineKeyboard([
                [Markup.button.callback("بازگشت به منو", "main_menu")]
            ])
        );

    } catch (error) {
        console.error("Weekly tasks error:", error);
        await ctx.reply("خطا در دریافت برنامه هفتگی.");
    }
});

// =====================================
// آمار و گزارش
// =====================================

bot.action("task_stats", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const result = await pool.query(
            `SELECT
                COUNT(*) AS total,
                COUNT(*) FILTER (WHERE completed = TRUE) AS completed,
                COUNT(*) FILTER (WHERE completed = FALSE) AS pending
             FROM tasks
             WHERE user_id = $1`,
            [ownerId]
        );

        const stats = result.rows[0];

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            "📊 گزارش وظایف\n\n" +
            `📌 کل وظایف: ${stats.total}\n` +
            `✅ انجام‌شده: ${stats.completed}\n` +
            `⏳ باقی‌مانده: ${stats.pending}`,
            Markup.inlineKeyboard([
                [Markup.button.callback("بازگشت به منو", "main_menu")]
            ])
        );

    } catch (error) {
        console.error("Stats error:", error);
    }
});

// =====================================
// راهنما
// =====================================

bot.action("help", async (ctx) => {
    await ctx.answerCbQuery();

    await ctx.editMessageText(
        "ℹ️ راهنمای ربات\n\n" +
        "➕ افزودن وظیفه: ثبت وظیفه جدید\n" +
        "📋 لیست وظایف: مشاهده وظایف\n" +
        "✏️ ویرایش: تغییر عنوان وظیفه\n" +
        "✅ انجام‌شده‌ها: مشاهده وظایف تکمیل‌شده\n" +
        "🗑 حذف: حذف وظیفه با تأیید\n" +
        "📅 برنامه هفتگی: مشاهده وظایف دارای تاریخ سررسید\n" +
        "📊 آمار: مشاهده گزارش وظایف\n\n" +
        "برای بازگشت از دکمه زیر استفاده کن.",
        Markup.inlineKeyboard([
            [Markup.button.callback("بازگشت به منو", "main_menu")]
        ])
    );
});

// =====================================
// دریافت پیام متنی برای افزودن و ویرایش
// =====================================

bot.on("text", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const state = userStates.get(ctx.from.id);

        if (!state) return;

        const title = ctx.message.text.trim();

        if (title.startsWith("/")) return;

        if (!title) {
            return ctx.reply("عنوان نمی‌تواند خالی باشد.");
        }

        if (title.length > 100) {
            return ctx.reply("عنوان نباید بیشتر از ۱۰۰ کاراکتر باشد.");
        }

        if (state.action === "add") {
            await pool.query(
                `INSERT INTO tasks (user_id, title)
                 VALUES ($1, $2)`,
                [ownerId, title]
            );

            userStates.delete(ctx.from.id);

            await ctx.reply(
                "✅ وظیفه با موفقیت ثبت شد.",
                mainMenu()
            );

        } else if (state.action === "edit") {
            const result = await pool.query(
                `UPDATE tasks
                 SET title = $1
                 WHERE id = $2 AND user_id = $3
                 RETURNING id`,
                [title, state.taskId, ownerId]
            );

            userStates.delete(ctx.from.id);

            if (result.rowCount === 0) {
                return ctx.reply("وظیفه پیدا نشد.", mainMenu());
            }

            await ctx.reply(
                "✅ عنوان وظیفه با موفقیت ویرایش شد.",
                mainMenu()
            );
        }

    } catch (error) {
        console.error("Text handler error:", error);
        await ctx.reply("خطا در انجام عملیات.");
    }
});

// =====================================
// دستور نمایش آیدی
// =====================================

bot.command("myid", async (ctx) => {
    await ctx.reply(`آیدی عددی شما:\n${ctx.from.id}`);
});

// =====================================
// دستورهای قدیمی
// =====================================

bot.command("add", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const title = ctx.message.text
            .replace(/^\/add(@\w+)?\s*/i, "")
            .trim();

        if (!title || title.length > 100) {
            return ctx.reply("عنوان معتبر وارد کن.");
        }

        await pool.query(
            `INSERT INTO tasks (user_id, title)
             VALUES ($1, $2)`,
            [ownerId, title]
        );

        await ctx.reply("✅ وظیفه ثبت شد.");

    } catch (error) {
        console.error(error);
        await ctx.reply("خطا در ثبت وظیفه.");
    }
});

bot.command("tasks", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await showTasksAsMessage(ctx, ownerId);

    } catch (error) {
        console.error(error);
        await ctx.reply("خطا در دریافت وظایف.");
    }
});

async function showTasksAsMessage(ctx, ownerId) {
    const result = await pool.query(
        `SELECT id, title, completed
         FROM tasks
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [ownerId]
    );

    if (result.rows.length === 0) {
        return ctx.reply("هنوز وظیفه‌ای ثبت نکرده‌ای.");
    }

    const message = result.rows.map(task => {
        return `${task.id}. ${task.title}\nوضعیت: ${task.completed ? "انجام‌شده" : "در انتظار"}`;
    }).join("\n\n");

    await ctx.reply("📋 فهرست وظایف:\n\n" + message);
}

bot.command("done", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(
            ctx.message.text.replace(/^\/done(@\w+)?\s*/i, "").trim()
        );

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return ctx.reply("شناسه معتبر وارد کن. مثال: /done 1");
        }

        const result = await pool.query(
            `UPDATE tasks
             SET completed = TRUE
             WHERE id = $1 AND user_id = $2
             RETURNING id`,
            [taskId, ownerId]
        );

        await ctx.reply(
            result.rowCount ? "✅ وظیفه تکمیل شد." : "وظیفه پیدا نشد."
        );

    } catch (error) {
        console.error(error);
        await ctx.reply("خطا در تکمیل وظیفه.");
    }
});

bot.command("delete", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(
            ctx.message.text.replace(/^\/delete(@\w+)?\s*/i, "").trim()
        );

        if (!Number.isSafeInteger(taskId) || taskId <= 0) {
            return ctx.reply("شناسه معتبر وارد کن. مثال: /delete 1");
        }

        const result = await pool.query(
            `DELETE FROM tasks
             WHERE id = $1 AND user_id = $2
             RETURNING id`,
            [taskId, ownerId]
        );

        await ctx.reply(
            result.rowCount ? "🗑 وظیفه حذف شد." : "وظیفه پیدا نشد."
        );

    } catch (error) {
        console.error(error);
        await ctx.reply("خطا در حذف وظیفه.");
    }
});

// =====================================
// مدیریت خطاها
// =====================================

bot.catch((error) => {
    console.error("Bot error:", error);
});

// =====================================
// راه‌اندازی و توقف ربات
// =====================================

async function startBot() {
    console.log("در حال اتصال ربات به تلگرام...");

    await bot.launch();

    console.log("Telegram bot is running.");
}

function stopBot(signal) {
    bot.stop(signal);
}

module.exports = {
    bot,
    startBot,
    stopBot
};
