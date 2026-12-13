
"use strict";

// ================================
// عناصر صفحه
// ================================

const daysGrid = document.getElementById("daysGrid");
const taskList = document.getElementById("taskList");
const taskForm = document.getElementById("taskForm");

const taskTitle = document.getElementById("taskTitle");
const taskDueDate = document.getElementById("taskDueDate");
const taskPriority = document.getElementById("taskPriority");

const reminderEnabled = document.getElementById("reminderEnabled");
const reminderFields = document.getElementById("reminderFields");
const reminderDate = document.getElementById("reminderDate");
const reminderTime = document.getElementById("reminderTime");

const weekRange = document.getElementById("weekRange");
const selectedDayTitle = document.getElementById("selectedDayTitle");
const selectedDaySubtitle = document.getElementById("selectedDaySubtitle");
const taskCounter = document.getElementById("taskCounter");

const API_URL = "/api/tasks";

let tasks = [];
let csrfToken = null;
let isLoading = false;

// ================================
// ابزارهای عمومی
// ================================

const faNumber = value =>
    new Intl.NumberFormat("fa-IR").format(value);

function toEnglishDigits(value) {
    const persian = "۰۱۲۳۴۵۶۷۸۹";
    const arabic = "٠١٢٣٤٥٦٧٨٩";

    return String(value)
        .replace(/[۰-۹]/g, digit => persian.indexOf(digit))
        .replace(/[٠-٩]/g, digit => arabic.indexOf(digit));
}

function getIranToday() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Tehran",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const get = type =>
        parts.find(part => part.type === type).value;

    return `${get("year")}-${get("month")}-${get("day")}`;
}

function fromISODate(value) {
    const [year, month, day] = value.split("-").map(Number);

    return new Date(Date.UTC(year, month - 1, day, 12));
}

function toISODate(date) {
    return [
        date.getUTCFullYear(),
        String(date.getUTCMonth() + 1).padStart(2, "0"),
        String(date.getUTCDate()).padStart(2, "0")
    ].join("-");
}

function addDays(dateString, amount) {
    const date = fromISODate(dateString);

    date.setUTCDate(date.getUTCDate() + amount);

    return toISODate(date);
}

function formatDate(dateString) {
    if (!dateString) return "تاریخ مشخص نشده";

    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        timeZone: "UTC",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(fromISODate(dateString));
}

function formatTime(time) {
    if (!time) return "";

    return time
        .split(":")
        .map(part => faNumber(Number(part)))
        .join(":");
}

// ================================
// تقویم شمسی و تبدیل تاریخ
// ================================

function getIranISODate(date) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Tehran",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const get = type =>
        parts.find(part => part.type === type).value;

    return `${get("year")}-${get("month")}-${get("day")}`;
}

function initializeJalaliDatepickers() {
    if (
        typeof jQuery === "undefined" ||
        !jQuery.fn.pDatepicker
    ) {
        console.error("کتابخانه تقویم شمسی بارگذاری نشده است.");
        alert("تقویم شمسی بارگذاری نشد. اتصال اینترنت را بررسی کن.");
        return;
    }

    [taskDueDate, reminderDate].forEach(input => {
        jQuery(input).pDatepicker({
            format: "YYYY/MM/DD",
            initialValue: false,
            autoClose: true,
            observer: true,

            calendar: {
                persian: {
                    locale: "fa"
                }
            },

            onSelect: function(unix) {
                input.dataset.isoDate =
                    getIranISODate(new Date(unix));
            }
        });
    });
}

function getSelectedISODate(input) {
    return input.dataset.isoDate || "";
}

function clearSelectedDate(input) {
    input.value = "";
    delete input.dataset.isoDate;
}

function setSelectedDate(input, isoDate) {
    if (!isoDate) {
        clearSelectedDate(input);
        return;
    }

    const date = fromISODate(isoDate);

    input.dataset.isoDate = isoDate;

    input.value = new Intl.DateTimeFormat(
        "en-US-u-ca-persian",
        {
            timeZone: "UTC",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }
    ).format(date).replace(/\//g, "/");
}

// ================================
// ساخت روزهای هفته
// ================================

const jalaliFormatter = new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian",
    {
        timeZone: "UTC",
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }
);

const jalaliPartsFormatter = new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian",
    {
        timeZone: "UTC",
        day: "numeric",
        month: "long"
    }
);

const weekdayFormatter = new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian",
    {
        timeZone: "UTC",
        weekday: "long"
    }
);

const today = getIranToday();

const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index);
    const fullDate = fromISODate(date);

    return {
        date,
        fullDate,
        weekday: weekdayFormatter.format(fullDate)
    };
});

let selectedDate = today;

// ================================
// دریافت توکن CSRF
// ================================

async function getCsrfToken() {
    const response = await fetch("/api/csrf-token", {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store"
    });

    const data = await response.json();

    if (!response.ok || !data.csrfToken) {
        throw new Error("دریافت توکن امنیتی ناموفق بود.");
    }

    csrfToken = data.csrfToken;

    return csrfToken;
}

// ================================
// ارتباط با سرور
// ================================

async function apiRequest(url, options = {}) {
    const method = (options.method || "GET").toUpperCase();

    const headers = {
        ...(options.headers || {})
    };

    if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";
    }

    if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
        const token = csrfToken || await getCsrfToken();

        headers["X-CSRF-Token"] = token;
    }

    const response = await fetch(url, {
        ...options,
        method,
        headers,
        credentials: "same-origin"
    });

    let data = {};

    try {
        data = await response.json();
    } catch {
        data = {};
    }

    if (response.status === 401) {
        window.location.href = "/login.html";
        throw new Error("نشست شما پایان یافته است.");
    }

    if (!response.ok) {
        if (response.status === 403) {
            csrfToken = null;
        }

        throw new Error(data.message || "خطا در ارتباط با سرور.");
    }

    return data;
}

// ================================
// تبدیل وظایف دریافتی از دیتابیس
// ================================

function normalizeTask(task) {
    return {
        id: task.id,
        title: task.title,
        priority: task.priority || "medium",
        completed: Boolean(task.completed),

        date: task.due_date || (
            task.due_at
                ? String(task.due_at).slice(0, 10)
                : null
        ),

        reminderDate: task.reminder_date || null,
        reminderTime: task.reminder_time || "",
        reminderSent: Boolean(task.reminder_sent)
    };
}

// ================================
// دریافت وظایف
// ================================

async function loadTasks() {
    if (isLoading) return;

    try {
        isLoading = true;

        taskList.innerHTML =
            '<div class="empty-state">در حال دریافت وظایف...</div>';

        const data = await apiRequest(API_URL);

        tasks = Array.isArray(data.tasks)
            ? data.tasks.map(normalizeTask)
            : [];

        renderDays();
        renderTasks();

    } catch (error) {
        console.error("Load tasks error:", error);

        taskList.innerHTML =
            '<div class="empty-state">دریافت وظایف ناموفق بود. دوباره تلاش کن.</div>';

    } finally {
        isLoading = false;
    }
}

// ================================
// نمایش روزهای هفته
// ================================

function renderDays() {
    daysGrid.innerHTML = "";

    weekDays.forEach(day => {
        const dayTasks = tasks.filter(
            task => task.date === day.date
        );

        const card = document.createElement("button");

        card.type = "button";
        card.className = "day-card";

        if (day.date === selectedDate) {
            card.classList.add("active");
        }

        const name = document.createElement("span");
        name.className = "day-name";
        name.textContent = day.weekday;

        const dateParts = jalaliPartsFormatter.formatToParts(
            day.fullDate
        );

        const dayNumber = dateParts.find(
            part => part.type === "day"
        ).value;

        const monthName = dateParts.find(
            part => part.type === "month"
        ).value;

        const number = document.createElement("strong");
        number.className = "day-number";
        number.textContent = dayNumber;

        const month = document.createElement("span");
        month.className = "day-month";
        month.textContent = monthName;

        const count = document.createElement("span");
        count.className = "day-count";

        count.textContent =
            `${faNumber(dayTasks.length)} وظیفه`;

        card.append(name, number, month, count);

        card.addEventListener("click", () => {
            selectedDate = day.date;

            setSelectedDate(taskDueDate, selectedDate);

            renderDays();
            renderTasks();
        });

        daysGrid.appendChild(card);
    });

    weekRange.textContent =
        `${jalaliFormatter.format(weekDays[0].fullDate)} تا ${jalaliFormatter.format(weekDays[6].fullDate)}`;
}

// ================================
// نمایش وظایف روز انتخاب‌شده
// ================================

function renderTasks() {
    const selectedDay = weekDays.find(
        day => day.date === selectedDate
    );

    if (!selectedDay) return;

    selectedDayTitle.textContent =
        selectedDate === today
            ? "وظایف امروز"
            : `وظایف ${selectedDay.weekday}`;

    selectedDaySubtitle.textContent =
        jalaliFormatter.format(selectedDay.fullDate);

    const dayTasks = tasks
        .filter(task => task.date === selectedDate)
        .sort((a, b) => {
            if (a.completed !== b.completed) {
                return Number(a.completed) - Number(b.completed);
            }

            return Number(b.id) - Number(a.id);
        });

    taskCounter.textContent =
        `${faNumber(dayTasks.length)} وظیفه`;

    taskList.innerHTML = "";

    if (dayTasks.length === 0) {
        const empty = document.createElement("div");

        empty.className = "empty-state";
        empty.textContent =
            "برای این روز هنوز وظیفه‌ای ثبت نشده است.";

        taskList.appendChild(empty);

        return;
    }

    dayTasks.forEach(task => {
        const card = document.createElement("div");
        card.className = "task-card";

        const checkbox = document.createElement("input");

        checkbox.type = "checkbox";
        checkbox.className = "task-check";
        checkbox.checked = task.completed;

        checkbox.setAttribute("aria-label", "تکمیل وظیفه");

        checkbox.addEventListener("change", async () => {
            checkbox.disabled = true;

            try {
                await apiRequest(
                    `${API_URL}/${task.id}/complete`,
                    { method: "PATCH" }
                );

                await loadTasks();

            } catch (error) {
                alert(error.message);

                checkbox.checked = task.completed;
                checkbox.disabled = false;
            }
        });

        const details = document.createElement("div");
        details.className = "task-details";

        if (task.completed) {
            details.classList.add("completed");
        }

        const title = document.createElement("strong");
        title.textContent = task.title;

        const meta = document.createElement("div");
        meta.className = "task-meta";

        const date = document.createElement("span");
        date.textContent =
            `تاریخ انجام: ${formatDate(task.date)}`;

        meta.appendChild(date);

        const priority = document.createElement("span");

        priority.className =
            `priority ${task.priority}`;

        const priorityNames = {
            low: "اولویت کم",
            medium: "اولویت متوسط",
            high: "اولویت زیاد"
        };

        priority.textContent =
            priorityNames[task.priority] || "اولویت متوسط";

        details.append(title, meta, priority);

        if (task.reminderDate && task.reminderTime) {
            const reminder = document.createElement("small");

            reminder.className = "task-reminder";

            reminder.textContent =
                `یادآوری: ${formatDate(task.reminderDate)} - ${formatTime(task.reminderTime)}`;

            details.appendChild(reminder);
        }

        const deleteButton = document.createElement("button");

        deleteButton.type = "button";
        deleteButton.className = "delete-button";
        deleteButton.textContent = "×";

        deleteButton.setAttribute("aria-label", "حذف وظیفه");

        deleteButton.addEventListener("click", async () => {
            if (!confirm("آیا از حذف این وظیفه مطمئنی؟")) {
                return;
            }

            deleteButton.disabled = true;

            try {
                await apiRequest(
                    `${API_URL}/${task.id}`,
                    { method: "DELETE" }
                );

                await loadTasks();

            } catch (error) {
                alert(error.message);
                deleteButton.disabled = false;
            }
        });

        card.append(checkbox, details, deleteButton);

        taskList.appendChild(card);
    });
}

// ================================
// فعال و غیرفعال کردن یادآوری
// ================================

reminderEnabled.addEventListener("change", () => {
    reminderFields.hidden = !reminderEnabled.checked;

    reminderDate.required = reminderEnabled.checked;
    reminderTime.required = reminderEnabled.checked;

    if (!reminderEnabled.checked) {
        clearSelectedDate(reminderDate);
        reminderTime.value = "";
    }
});

// ================================
// افزودن وظیفه جدید
// ================================

taskForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (isLoading) return;

    const title = taskTitle.value.trim();
    const dueDate = getSelectedISODate(taskDueDate);
    const priority = taskPriority.value;

    const hasReminder = reminderEnabled.checked;

    const selectedReminderDate = hasReminder
        ? getSelectedISODate(reminderDate)
        : null;

    const selectedReminderTime = hasReminder
        ? toEnglishDigits(reminderTime.value)
        : null;

    if (!title) {
        alert("عنوان وظیفه را وارد کن.");
        return;
    }

    if (!dueDate) {
        alert("تاریخ انجام وظیفه را از تقویم انتخاب کن.");
        return;
    }

    if (hasReminder) {
        if (!selectedReminderDate || !selectedReminderTime) {
            alert("روز و ساعت یادآوری را وارد کن.");
            return;
        }

        if (selectedReminderDate >= dueDate) {
            alert("روز یادآوری باید قبل از روز انجام وظیفه باشد.");
            return;
        }
    }

    const submitButton = taskForm.querySelector(
        'button[type="submit"]'
    );

    if (submitButton) {
        submitButton.disabled = true;
    }

    try {
        await apiRequest(API_URL, {
            method: "POST",

            body: JSON.stringify({
                title,
                priority,
                dueDate,
                reminderDate: selectedReminderDate,
                reminderTime: selectedReminderTime
            })
        });

        taskForm.reset();

        reminderFields.hidden = true;
        reminderDate.required = false;
        reminderTime.required = false;

        clearSelectedDate(reminderDate);
        setSelectedDate(taskDueDate, selectedDate);

        await loadTasks();

        alert("وظیفه با موفقیت ثبت شد.");

    } catch (error) {
        alert(error.message);

    } finally {
        if (submitButton) {
            submitButton.disabled = false;
        }
    }
});

// ================================
// شروع برنامه
// ================================

initializeJalaliDatepickers();

setSelectedDate(taskDueDate, selectedDate);

reminderFields.hidden = true;

reminderDate.required = false;
reminderTime.required = false;

loadTasks();
