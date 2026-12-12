
const { Telegraf } = require("telegraf");

// بررسی توکن ربات
if (!process.env.BOT_TOKEN) {
    throw new Error("BOT_TOKEN در متغیرهای محیطی تنظیم نشده است.");
}

const bot = new Telegraf(process.env.BOT_TOKEN);

// دستور شروع
bot.start(async (ctx) => {
    await ctx.reply(
        "سلام! به ربات مدیریت وظایف خوش آمدی.\n\nبرای دریافت آیدی عددی خودت دستور زیر را بفرست:\n/myid"
    );
});

// دریافت آیدی عددی
bot.command("myid", async (ctx) => {
    const telegramId = ctx.from.id;

    await ctx.reply(
        `آیدی عددی تلگرام شما:\n\n${telegramId}`
    );

    console.log("Telegram ID:", telegramId);
});

// مدیریت پیام‌های دریافتی
bot.on("message", async (ctx) => {
    console.log("پیام جدید از تلگرام:");
    console.log("User ID:", ctx.from.id);
    console.log("Username:", ctx.from.username || "ندارد");
});

// مدیریت خطاهای ربات
bot.catch((error) => {
    console.error("خطای ربات:", error);
});

// راه‌اندازی ربات
async function startBot() {
    try {
        console.log("در حال اتصال ربات به تلگرام...");

        await bot.launch();

        console.log("Telegram bot is running.");
    } catch (error) {
        console.error("خطا در اتصال ربات به تلگرام:");
        console.error(error);

        throw error;
    }
}

// توقف ربات
function stopBot(signal) {
    console.log("در حال توقف ربات...");
    bot.stop(signal);
}

module.exports = {
    bot,
    startBot,
    stopBot
};
