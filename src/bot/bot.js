
"use strict";

const { Telegraf, Markup } = require("telegraf");
const { pool } = require("../../database/db");

if (!process.env.BOT_TOKEN) {
    throw new Error("BOT_TOKEN تنظیم نشده است.");
}

if (!process.env.OWNER_TELEGRAM_ID) {
    throw new Error("OWNER_TELEGRAM_ID تنظیم نشده است.");
}

const bot = new Telegraf(process.env.BOT_TOKEN);
const userStates = new Map();

const OWNER_TELEGRAM_ID = String(process.env.OWNER_TELEGRAM_ID);

// =====================================
// ابزارهای تاریخ و اعتبارسنجی
// =====================================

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

function getIranToday() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Tehran",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const get = type =>
        parts.find(part => part.type === type).value;

    return `${get("year")}-${get("month")}-${get("day")}`;
}

function addDays(dateString, amount) {
    const [year, month, day] = dateString.split("-").map(Number);

    const date = new Date(
        Date.UTC(year, month - 1, day + amount, 12)
    );

    return [
        date.getUTCFullYear(),
        String(date.getUTCMonth() + 1).padStart(2, "0"),
        String(date.getUTCDate()).padStart(2, "0")
    ].join("-");
}

function formatChoiceDate(dateString) {
    if (!dateString) return "بدون تاریخ";

    const date = new Date(`${dateString}T12:00:00Z`);

    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        timeZone: "UTC",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(date);
}

function formatDate(dateString) {
    if (!dateString) return "بدون تاریخ";

    const date = new Date(`${dateString}T12:00:00Z`);

    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        timeZone: "UTC",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(date);
}

function formatPriority(priority) {
    const priorities = {
        low: "🟢 کم",
        medium: "🟡 متوسط",
        high: "🔴 زیاد"
    };

    return priorities[priority] || "متوسط";
}

// =====================================
// ساخت دکمه‌های انتخاب تاریخ
// =====================================

function getDateKeyboard(step, dueDate = null) {
    const today = getIranToday();
    const buttons = [];

    for (let i = 0; i < 7; i++) {
        const date = addDays(today, i);

        if (dueDate && date >= dueDate) {
            continue;
        }

        buttons.push(
            Markup.button.callback(
                formatChoiceDate(date),
                `${step}_${date}`
            )
        );
    }

    const rows = [];

    for (let i = 0; i < buttons.length; i += 2) {
        rows.push(buttons.slice(i, i + 2));
    }

    rows.push([
        Markup.button.callback("لغو عملیات", "cancel_action")
    ]);

    return Markup.inlineKeyboard(rows);
}

// =====================================
// بررسی مالک
// =====================================

async function getOwner(ctx) {
    if (!ctx.from) return null;

    const telegramId = String(ctx.from.id);

    if (telegramId !== OWNER_TELEGRAM_ID) {
        await ctx.reply("شما اجازه استفاده از این ربات را ندارید.");
        return null;
    }

    const result = await pool.query(
        `SELECT id
         FROM users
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

function cancelKeyboard() {
    return Markup.inlineKeyboard([
        [Markup.button.callback("لغو عملیات", "cancel_action")]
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
            // در صورت امکان‌نداشتن ویرایش، پیام جدید ارسال می‌شود.
        }
    }

    await ctx.reply(message, mainMenu());
}

// =====================================
// شروع افزودن وظیفه
// =====================================

async function startAddTask(ctx, edit = false) {
    userStates.set(ctx.from.id, {
        action: "add",
        step: "title"
    });

    const message =
        "➕ افزودن وظیفه\n\n" +
        "عنوان وظیفه جدید رو ارسال کن.\n\n" +
        "حداکثر ۱۰۰ کاراکتر.";

    if (edit) {
        await ctx.editMessageText(message, cancelKeyboard());
    } else {
        await ctx.reply(message, cancelKeyboard());
    }
}

// =====================================
// ذخیره وظیفه جدید
// =====================================

async function saveNewTask(ctx, ownerId, state) {
    const hasReminder = Boolean(
        state.reminderDate && state.reminderTime
    );

    if (state.dueDate && !isValidDate(state.dueDate)) {
        return ctx.reply("تاریخ انجام وظیفه معتبر نیست.");
    }

    if (hasReminder) {
        if (
            !state.dueDate ||
            !isValidDate(state.reminderDate) ||
            !isValidTime(state.reminderTime) ||
            state.reminderDate >= state.dueDate
        ) {
            return ctx.reply(
                "اطلاعات یادآوری معتبر نیست. لطفاً عملیات را دوباره شروع کن."
            );
        }
    }

    await pool.query(`
        INSERT INTO tasks (
            user_id,
            title,
            priority,
            due_at,
            reminder_at,
            reminder_sent
        )
        VALUES (
            $1,
            $2,
            $3,
            $4::date,
            CASE
                WHEN $5::date IS NULL THEN NULL
                ELSE (
                    ($5::date + $6::time)
                    AT TIME ZONE 'Asia/Tehran'
                )
            END,
            FALSE
        )
    `, [
        ownerId,
        state.title,
        state.priority || "medium",
        state.dueDate || null,
        hasReminder ? state.reminderDate : null,
        hasReminder ? state.reminderTime : null
    ]);

    userStates.delete(ctx.from.id);

    await ctx.reply(
        "✅ وظیفه با موفقیت ثبت شد.",
        mainMenu()
    );
}

// =====================================
// شروع ربات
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
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        userStates.delete(ctx.from.id);

        await ctx.answerCbQuery("عملیات لغو شد.");
        await showMainMenu(ctx, true);

    } catch (error) {
        console.error("Cancel action error:", error);
    }
});

// =====================================
// شروع افزودن وظیفه
// =====================================

bot.action("add_task", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await ctx.answerCbQuery();
        await startAddTask(ctx, true);

    } catch (error) {
        console.error("Add menu error:", error);
    }
});

// =====================================
// انتخاب تاریخ انجام از دکمه‌ها
// =====================================

bot.action(/^due_date_(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const state = userStates.get(ctx.from.id);

        if (!state || state.action !== "add" || state.step !== "dueDate") {
            await ctx.answerCbQuery("این عملیات منقضی شده است.");
            return;
        }

        const selectedDate = ctx.match[1];
        const today = getIranToday();

        if (
            !isValidDate(selectedDate) ||
            selectedDate < today ||
            selectedDate > addDays(today, 6)
        ) {
            await ctx.answerCbQuery("این تاریخ دیگر قابل انتخاب نیست.");
            return;
        }

        state.dueDate = selectedDate;
        state.step = "priority";

        await ctx.answerCbQuery("تاریخ انتخاب شد.");

        await ctx.editMessageText(
            `📅 تاریخ انجام:\n${formatChoiceDate(selectedDate)}\n\n` +
            "🎯 حالا اولویت وظیفه رو انتخاب کن:",
            Markup.inlineKeyboard([
                [
                    Markup.button.callback("🟢 کم", "priority_low"),
                    Markup.button.callback("🟡 متوسط", "priority_medium"),
                    Markup.button.callback("🔴 زیاد", "priority_high")
                ],
                [
                    Markup.button.callback("لغو", "cancel_action")
                ]
            ])
        );

    } catch (error) {
        console.error("Due date selection error:", error);
        await ctx.answerCbQuery("خطا در انتخاب تاریخ.");
    }
});

// =====================================
// انتخاب اولویت
// =====================================

bot.action(/^priority_(low|medium|high)$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const state = userStates.get(ctx.from.id);

        if (!state || state.action !== "add" || state.step !== "priority") {
            await ctx.answerCbQuery("این عملیات منقضی شده است.");
            return;
        }

        state.priority = ctx.match[1];
        state.step = "reminderChoice";

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            "اولویت انتخاب شد.\n\n" +
            "آیا می‌خواهی برای این وظیفه یادآوری تنظیم کنی؟",
            Markup.inlineKeyboard([
                [
                    Markup.button.callback(
                        "بله، تنظیم یادآوری",
                        "reminder_yes"
                    )
                ],
                [
                    Markup.button.callback("خیر", "reminder_no")
                ],
                [
                    Markup.button.callback("لغو", "cancel_action")
                ]
            ])
        );

    } catch (error) {
        console.error("Priority error:", error);
    }
});

// =====================================
// انتخاب یادآوری
// =====================================

bot.action("reminder_yes", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const state = userStates.get(ctx.from.id);

        if (!state || state.action !== "add" || state.step !== "reminderChoice") {
            await ctx.answerCbQuery("این عملیات منقضی شده است.");
            return;
        }

        const today = getIranToday();
        const availableDates = [];

        for (let i = 0; i < 7; i++) {
            const date = addDays(today, i);

            if (date < state.dueDate) {
                availableDates.push(date);
            }
        }

        if (availableDates.length === 0) {
            await ctx.answerCbQuery();

            await ctx.editMessageText(
                "برای این وظیفه روزی قبل از تاریخ انجام در دسترس نیست.",
                Markup.inlineKeyboard([
                    [
                        Markup.button.callback(
                            "ثبت بدون یادآوری",
                            "reminder_no"
                        )
                    ],
                    [
                        Markup.button.callback("لغو", "cancel_action")
                    ]
                ])
            );

            return;
        }

        state.step = "reminderDate";

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            "⏰ روز یادآوری رو انتخاب کن:\n\n" +
            "فقط روزهای قبل از تاریخ انجام نمایش داده شده‌اند.",
            getDateKeyboard("reminder_date", state.dueDate)
        );

    } catch (error) {
        console.error("Reminder yes error:", error);
    }
});

// =====================================
// دریافت تاریخ یادآوری
// =====================================

bot.action(/^reminder_date_(\d{4}-\d{2}-\d{2})$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const state = userStates.get(ctx.from.id);

        if (!state || state.action !== "add" || state.step !== "reminderDate") {
            await ctx.answerCbQuery("این عملیات منقضی شده است.");
            return;
        }

        const selectedDate = ctx.match[1];
        const today = getIranToday();

        if (
            !isValidDate(selectedDate) ||
            selectedDate < today ||
            selectedDate >= state.dueDate ||
            selectedDate > addDays(today, 6)
        ) {
            await ctx.answerCbQuery("این تاریخ برای یادآوری مجاز نیست.");
            return;
        }

        state.reminderDate = selectedDate;
        state.step = "reminderTime";

        await ctx.answerCbQuery("روز یادآوری انتخاب شد.");

        await ctx.editMessageText(
            `📅 روز یادآوری:\n${formatChoiceDate(selectedDate)}\n\n` +
            "🕒 حالا ساعت یادآوری رو وارد کن.\n\n" +
            "فرمت ۲۴ ساعته:\n" +
            "مثال: 08:30 یا 17:45",
            cancelKeyboard()
        );

    } catch (error) {
        console.error("Reminder date selection error:", error);
        await ctx.answerCbQuery("خطا در انتخاب تاریخ.");
    }
});

// =====================================
// ثبت بدون یادآوری
// =====================================

bot.action("reminder_no", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const state = userStates.get(ctx.from.id);

        if (!state || state.action !== "add" || state.step !== "reminderChoice") {
            // این گزینه در حالت تاریخ نامعتبر هم مجاز است.
            if (!state || state.action !== "add") {
                await ctx.answerCbQuery("این عملیات منقضی شده است.");
                return;
            }
        }

        await ctx.answerCbQuery();
        await saveNewTask(ctx, ownerId, state);

    } catch (error) {
        console.error("Reminder no error:", error);
    }
});

// =====================================
// نمایش وظایف
// =====================================

async function showTasks(ctx, ownerId, completed = null) {
    let query = `
        SELECT
            id,
            title,
            completed,
            priority,
            to_char(due_at, 'YYYY-MM-DD') AS due_date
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
                `${status} ${task.title.slice(0, 30)} (#${task.id})`,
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
            `وضعیت: ${status}\n` +
            `تاریخ انجام: ${formatDate(task.due_date)}`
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
// وظایف انجام‌شده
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
// جزئیات وظیفه
// =====================================

bot.action(/^task_info_(\d+)$/, async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const taskId = Number(ctx.match[1]);

        const result = await pool.query(
            `SELECT
                id,
                title,
                completed,
                priority,
                to_char(due_at, 'YYYY-MM-DD') AS due_date,
                to_char(
                    reminder_at AT TIME ZONE 'Asia/Tehran',
                    'YYYY-MM-DD'
                ) AS reminder_date,
                to_char(
                    reminder_at AT TIME ZONE 'Asia/Tehran',
                    'HH24:MI'
                ) AS reminder_time
             FROM tasks
             WHERE id = $1 AND user_id = $2`,
            [taskId, ownerId]
        );

        if (result.rows.length === 0) {
            await ctx.answerCbQuery("وظیفه پیدا نشد.");
            return;
        }

        const task = result.rows[0];

        const reminderText = task.reminder_date
            ? `${formatDate(task.reminder_date)} - ${task.reminder_time}`
            : "تنظیم نشده";

        const message =
            `📌 جزئیات وظیفه\n\n` +
            `شناسه: ${task.id}\n` +
            `عنوان: ${task.title}\n` +
            `وضعیت: ${task.completed ? "انجام شده" : "در انتظار"}\n` +
            `اولویت: ${formatPriority(task.priority)}\n` +
            `📅 تاریخ انجام: ${formatDate(task.due_date)}\n` +
            `⏰ یادآوری: ${reminderText}`;

        await ctx.answerCbQuery();

        await ctx.editMessageText(
            message,
            Markup.inlineKeyboard([
                [
                    Markup.button.callback(
                        task.completed
                            ? "بازگرداندن به در انتظار"
                            : "علامت‌گذاری انجام‌شده",
                        `toggle_${task.id}`
                    )
                ],
                [
                    Markup.button.callback(
                        "✏️ ویرایش عنوان",
                        `edit_${task.id}`
                    ),
                    Markup.button.callback(
                        "🗑 حذف",
                        `delete_${task.id}`
                    )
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
// منوی ویرایش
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
            `SELECT id
             FROM tasks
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
            cancelKeyboard()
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
            `SELECT id, title
             FROM tasks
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
                    Markup.button.callback(
                        "بله، حذف شود",
                        `confirm_delete_${taskId}`
                    )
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
            `SELECT
                id,
                title,
                to_char(due_at, 'YYYY-MM-DD') AS due_date,
                completed
             FROM tasks
             WHERE user_id = $1
             AND due_at >= (
                (NOW() AT TIME ZONE 'Asia/Tehran')::date
             )
             AND due_at < (
                (NOW() AT TIME ZONE 'Asia/Tehran')::date + 7
             )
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
            return (
                `${task.completed ? "✅" : "⏳"} ${task.title}\n` +
                `📅 تاریخ: ${formatDate(task.due_date)}`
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
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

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
            "تاریخ‌ها از طریق دکمه‌های شمسی انتخاب می‌شوند.\n" +
            "یادآوری‌ها بر اساس ساعت تهران تنظیم می‌شوند.",
            Markup.inlineKeyboard([
                [Markup.button.callback("بازگشت به منو", "main_menu")]
            ])
        );

    } catch (error) {
        console.error("Help error:", error);
    }
});

// =====================================
// پردازش پیام‌های متنی
// =====================================

bot.on("text", async (ctx, next) => {
    const text = ctx.message.text.trim();

    if (text.startsWith("/")) {
        return next();
    }

    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        const state = userStates.get(ctx.from.id);

        if (!state) return;

        // عنوان وظیفه
        if (state.action === "add" && state.step === "title") {
            if (!text) {
                return ctx.reply("عنوان نمی‌تواند خالی باشد.");
            }

            if (text.length > 100) {
                return ctx.reply("عنوان نباید بیشتر از ۱۰۰ کاراکتر باشد.");
            }

            state.title = text;
            state.step = "dueDate";

            return ctx.reply(
                "📅 تاریخ انجام وظیفه رو از گزینه‌های زیر انتخاب کن:",
                getDateKeyboard("due_date")
            );
        }

        // ساعت یادآوری
        if (state.action === "add" && state.step === "reminderTime") {
            if (!isValidTime(text)) {
                return ctx.reply(
                    "❌ ساعت معتبر نیست.\n" +
                    "مثلاً 08:30 یا 17:45 وارد کن."
                );
            }

            state.reminderTime = text;

            return saveNewTask(ctx, ownerId, state);
        }

        // ویرایش عنوان
        if (state.action === "edit") {
            if (!text) {
                return ctx.reply("عنوان نمی‌تواند خالی باشد.");
            }

            if (text.length > 100) {
                return ctx.reply("عنوان نباید بیشتر از ۱۰۰ کاراکتر باشد.");
            }

            const result = await pool.query(
                `UPDATE tasks
                 SET title = $1
                 WHERE id = $2 AND user_id = $3
                 RETURNING id`,
                [text, state.taskId, ownerId]
            );

            userStates.delete(ctx.from.id);

            if (result.rowCount === 0) {
                return ctx.reply("وظیفه پیدا نشد.", mainMenu());
            }

            return ctx.reply(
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
// دستور افزودن وظیفه
// =====================================

bot.command("add", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await startAddTask(ctx);

    } catch (error) {
        console.error("Add command error:", error);
        await ctx.reply("خطا در شروع افزودن وظیفه.");
    }
});

// =====================================
// دستور نمایش وظایف
// =====================================

async function showTasksAsMessage(ctx, ownerId) {
    const result = await pool.query(
        `SELECT
            id,
            title,
            completed,
            to_char(due_at, 'YYYY-MM-DD') AS due_date
         FROM tasks
         WHERE user_id = $1
         ORDER BY created_at DESC
         LIMIT 50`,
        [ownerId]
    );

    if (result.rows.length === 0) {
        return ctx.reply("هنوز وظیفه‌ای ثبت نکرده‌ای.");
    }

    const message = result.rows.map(task => {
        return (
            `${task.id}. ${task.title}\n` +
            `وضعیت: ${task.completed ? "انجام‌شده" : "در انتظار"}\n` +
            `تاریخ انجام: ${formatDate(task.due_date)}`
        );
    }).join("\n\n");

    await ctx.reply("📋 فهرست وظایف:\n\n" + message);
}

bot.command("tasks", async (ctx) => {
    try {
        const ownerId = await getOwner(ctx);
        if (!ownerId) return;

        await showTasksAsMessage(ctx, ownerId);

    } catch (error) {
        console.error("Tasks command error:", error);
        await ctx.reply("خطا در دریافت وظایف.");
    }
});

// =====================================
// دستور تکمیل وظیفه
// =====================================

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
        console.error("Done command error:", error);
        await ctx.reply("خطا در تکمیل وظیفه.");
    }
});

// =====================================
// دستور حذف وظیفه
// =====================================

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
        console.error("Delete command error:", error);
        await ctx.reply("خطا در حذف وظیفه.");
    }
});

// =====================================
// سیستم یادآوری خودکار
// =====================================

let reminderInterval = null;
let isCheckingReminders = false;
let botStarted = false;

async function sendPendingReminders() {
    if (isCheckingReminders) return;

    isCheckingReminders = true;

    try {
        for (let i = 0; i < 10; i++) {
            const client = await pool.connect();

            try {
                await client.query("BEGIN");

                const result = await client.query(`
                    SELECT
                        t.id,
                        t.title,
                        t.reminder_at,
                        u.telegram_chat_id,
                        to_char(
                            t.reminder_at AT TIME ZONE 'Asia/Tehran',
                            'YYYY-MM-DD'
                        ) AS reminder_date,
                        to_char(
                            t.reminder_at AT TIME ZONE 'Asia/Tehran',
                            'HH24:MI'
                        ) AS reminder_time
                    FROM tasks t
                    JOIN users u ON u.id = t.user_id
                    WHERE
                        t.reminder_at IS NOT NULL
                        AND t.reminder_at <= NOW()
                        AND t.reminder_sent = FALSE
                        AND t.completed = FALSE
                        AND u.is_owner = TRUE
                        AND u.telegram_chat_id IS NOT NULL
                    ORDER BY t.reminder_at ASC
                    LIMIT 1
                    FOR UPDATE OF t SKIP LOCKED
                `);

                if (result.rows.length === 0) {
                    await client.query("COMMIT");
                    break;
                }

                const task = result.rows[0];

                const message =
                    "⏰ یادآوری وظیفه\n\n" +
                    `📌 ${task.title}\n\n` +
                    `📅 تاریخ یادآوری: ${formatChoiceDate(task.reminder_date)}\n` +
                    `🕒 ساعت یادآوری: ${task.reminder_time}\n\n` +
                    "برای مشاهده وظایفت وارد سایت یا ربات شو.";

                await bot.telegram.sendMessage(
                    String(task.telegram_chat_id),
                    message
                );

                await client.query(
                    `UPDATE tasks
                     SET reminder_sent = TRUE
                     WHERE id = $1`,
                    [task.id]
                );

                await client.query("COMMIT");

                console.log(
                    `Reminder sent successfully for task ${task.id}`
                );

            } catch (error) {
                try {
                    await client.query("ROLLBACK");
                } catch (rollbackError) {
                    console.error(
                        "Reminder rollback error:",
                        rollbackError
                    );
                }

                console.error("Reminder sending error:", error);
                break;

            } finally {
                client.release();
            }
        }

    } catch (error) {
        console.error("Reminder scheduler error:", error);

    } finally {
        isCheckingReminders = false;
    }
}

function startReminderScheduler() {
    if (reminderInterval) return;

    console.log("Reminder scheduler started.");

    sendPendingReminders();

    reminderInterval = setInterval(() => {
        sendPendingReminders();
    }, 30 * 1000);
}

function stopReminderScheduler() {
    if (reminderInterval) {
        clearInterval(reminderInterval);
        reminderInterval = null;
    }
}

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
    botStarted = true;

    console.log("Telegram bot is running.");

    startReminderScheduler();
}

function stopBot(signal) {
    stopReminderScheduler();

    if (botStarted) {
        botStarted = false;
        bot.stop(signal);
    }
}

module.exports = {
    bot,
    startBot,
    stopBot
};
