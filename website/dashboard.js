
"use strict";

// ================================
// عناصر صفحه
// ================================

const taskForm = document.getElementById("taskForm");
const taskInput = document.getElementById("taskInput");
const taskPriority = document.getElementById("taskPriority");
const taskDueDate = document.getElementById("taskDueDate");

const reminderEnabled = document.getElementById("reminderEnabled");
const reminderFields = document.getElementById("reminderFields");
const reminderDate = document.getElementById("reminderDate");
const reminderTime = document.getElementById("reminderTime");

const taskList = document.getElementById("taskList");

const dateFilter = document.getElementById("dateFilter");
const statusFilter = document.getElementById("statusFilter");

const menuToggle = document.getElementById("menuToggle");
const sidebar = document.getElementById("sidebar");
const logoutButton = document.getElementById("logoutButton");
const todayDateElement = document.getElementById("todayDate");

const API_URL = "/api/tasks";

let tasks = [];
let isLoading = false;
let csrfToken = null;

// ================================
// ابزارهای عمومی
// ================================

const numberFa = number =>
    new Intl.NumberFormat("fa-IR").format(number);

// تاریخ میلادی با منطقه زمانی ایران
function getIranISODate(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Tehran",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const year = parts.find(p => p.type === "year").value;
    const month = parts.find(p => p.type === "month").value;
    const day = parts.find(p => p.type === "day").value;

    return `${year}-${month}-${day}`;
}

function getToday() {
    return getIranISODate();
}

function addDays(dateString, days) {
    const date = new Date(`${dateString}T12:00:00Z`);

    date.setUTCDate(date.getUTCDate() + days);

    return date.toISOString().slice(0, 10);
}

// نمایش تاریخ میلادی به شمسی
function formatDate(dateString) {
    if (!dateString) return "تاریخ مشخص نشده";

    const date = new Date(`${dateString}T12:00:00Z`);

    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        timeZone: "UTC",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(date);
}

function getDatePart(value) {
    if (!value) return null;

    if (typeof value === "string") {
        return value.slice(0, 10);
    }

    return getIranISODate(new Date(value));
}

function getTimePart(value) {
    if (!value) return "";

    if (typeof value === "string") {
        const match = value.match(/T(\d{2}:\d{2})| (\d{2}:\d{2})/);
        return match ? match[1] || match[2] : "";
    }

    const date = new Date(value);

    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

// ================================
// تبدیل تاریخ انتخاب‌شده شمسی
// به تاریخ استاندارد میلادی
// ================================

function initializeJalaliDatepickers() {
    if (
        typeof jQuery === "undefined" ||
        typeof jQuery.fn.pDatepicker !== "function"
    ) {
        alert("بارگذاری تقویم شمسی ناموفق بود. اتصال اینترنت را بررسی کن.");
        return;
    }

    [taskDueDate, reminderDate].forEach(input => {
        if (!input) return;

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
            onSelect: function (unix) {
                input.dataset.isoDate = getIranISODate(
                    new Date(unix)
                );
            }
        });
    });
}

function getSelectedISODate(input) {
    return input?.dataset.isoDate || "";
}

function clearSelectedDate(input) {
    if (!input) return;

    input.value = "";
    delete input.dataset.isoDate;
}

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

        throw new Error(data.message || "خطا در ارتباط با سرور");
    }

    return data;
}

// ================================
// تبدیل اطلاعات وظایف
// ================================

function normalizeTask(task) {
    return {
        id: task.id,
        title: task.title,
        priority: task.priority,
        completed: task.completed,

        date: task.due_date || getDatePart(task.due_at),

        reminderDate: task.reminder_date || null,
        reminderTime: task.reminder_time || "",

        reminderSent: task.reminder_sent
    };
}

// ================================
// تاریخ امروز داشبورد
// ================================

if (todayDateElement) {
    todayDateElement.textContent =
        new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
            timeZone: "Asia/Tehran",
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        }).format(new Date());
}

// ================================
// فعال‌سازی تقویم شمسی
// ================================

initializeJalaliDatepickers();

// ================================
// فعال و غیرفعال کردن یادآوری
// ================================

if (reminderEnabled && reminderFields) {
    reminderEnabled.addEventListener("change", () => {
        reminderFields.hidden = !reminderEnabled.checked;

        reminderDate.required = reminderEnabled.checked;
        reminderTime.required = reminderEnabled.checked;

        if (!reminderEnabled.checked) {
            clearSelectedDate(reminderDate);
            reminderTime.value = "";
        }
    });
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
// فیلتر وظایف
// ================================

function getVisibleTasks() {
    const selectedDate = dateFilter.value;
    const selectedStatus = statusFilter.value;

    const today = getToday();
    const lastAllowedDate = addDays(today, 7);

    return tasks.filter(task => {
        let dateMatches = true;
        let statusMatches = true;

        if (selectedDate === "today") {
            dateMatches = task.date === today;
        }

        if (selectedDate === "week") {
            dateMatches =
                task.date &&
                task.date >= today &&
                task.date <= lastAllowedDate;
        }

        if (selectedStatus === "completed") {
            statusMatches = task.completed;
        }

        if (selectedStatus === "pending") {
            statusMatches = !task.completed;
        }

        return dateMatches && statusMatches;

    }).sort((a, b) => {
        return (a.date || "9999-99-99")
            .localeCompare(b.date || "9999-99-99");
    });
}

// ================================
// نمایش وظایف
// ================================

function renderTasks() {
    const visibleTasks = getVisibleTasks();

    taskList.innerHTML = "";

    if (visibleTasks.length === 0) {
        taskList.innerHTML =
            '<div class="empty-state">برای این بخش وظیفه‌ای وجود ندارد.</div>';
    }

    visibleTasks.forEach(task => {
        const item = document.createElement("div");
        item.className = "task-item";

        const checkbox = document.createElement("input");

        checkbox.type = "checkbox";
        checkbox.className = "task-check";
        checkbox.checked = task.completed;
        checkbox.setAttribute("aria-label", "تغییر وضعیت وظیفه");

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

        const info = document.createElement("div");
        info.className = "task-info";

        if (task.completed) {
            info.classList.add("completed");
        }

        const title = document.createElement("strong");
        title.textContent = task.title;

        const priority = document.createElement("span");
        priority.className = `priority ${task.priority}`;

        const priorityNames = {
            low: "اولویت کم",
            medium: "اولویت متوسط",
            high: "اولویت زیاد"
        };

        priority.textContent =
            priorityNames[task.priority] || "اولویت متوسط";

        const date = document.createElement("small");
        date.textContent = task.date
            ? `تاریخ انجام: ${formatDate(task.date)}`
            : "بدون تاریخ انجام";

        info.append(title, priority, date);

        if (task.reminderDate && task.reminderTime) {
            const reminder = document.createElement("small");

            reminder.className = "task-reminder";

            reminder.textContent =
                `یادآوری: ${formatDate(task.reminderDate)} - ${task.reminderTime}`;

            info.appendChild(reminder);
        }

        const deleteButton = document.createElement("button");

        deleteButton.className = "delete-task";
        deleteButton.type = "button";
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

        item.append(checkbox, info, deleteButton);
        taskList.appendChild(item);
    });

    updateStats();
}

// ================================
// آمار داشبورد
// ================================

function updateStats() {
    const total = tasks.length;

    const completed = tasks.filter(
        task => task.completed
    ).length;

    const pending = total - completed;

    const progress = total === 0
        ? 0
        : Math.round((completed / total) * 100);

    document.getElementById("totalCount").textContent =
        numberFa(total);

    document.getElementById("completedCount").textContent =
        numberFa(completed);

    document.getElementById("pendingCount").textContent =
        numberFa(pending);

    document.getElementById("progressCount").textContent =
        numberFa(progress) + "٪";

    document.getElementById("circlePercent").textContent =
        numberFa(progress) + "٪";

    document.getElementById("reportCompleted").textContent =
        numberFa(completed);

    document.getElementById("reportPending").textContent =
        numberFa(pending);

    document.getElementById("progressCircle").style.background =
        `conic-gradient(var(--green) ${progress}%, #29372f ${progress}%)`;

    document.getElementById("progressMessage").textContent =
        progress === 100 && total > 0
            ? "عالی! همه کارها انجام شدند."
            : progress > 0
                ? "ادامه بده!"
                : "شروع کن!";
}

// ================================
// افزودن وظیفه
// ================================

taskForm.addEventListener("submit", async event => {
    event.preventDefault();

    const title = taskInput.value.trim();
    const priority = taskPriority.value;

    // دریافت تاریخ میلادی متناظر با تاریخ شمسی انتخاب‌شده
    const dueDate = getSelectedISODate(taskDueDate);

    const hasReminder = reminderEnabled.checked;

    const selectedReminderDate = hasReminder
        ? getSelectedISODate(reminderDate)
        : null;

    const selectedReminderTime = hasReminder
        ? reminderTime.value
        : null;

    if (!title || isLoading) return;

    if (taskDueDate.value && !dueDate) {
        alert("تاریخ انجام را دوباره از تقویم انتخاب کن.");
        return;
    }

    if (hasReminder) {
        if (!dueDate) {
            alert("برای تنظیم یادآوری، ابتدا تاریخ انجام وظیفه را وارد کن.");
            return;
        }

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
                dueDate: dueDate || null,
                reminderDate: selectedReminderDate,
                reminderTime: selectedReminderTime
            })
        });

        taskForm.reset();

        clearSelectedDate(taskDueDate);
        clearSelectedDate(reminderDate);

        reminderFields.hidden = true;
        reminderDate.required = false;
        reminderTime.required = false;

        dateFilter.value = "all";
        statusFilter.value = "all";

        await loadTasks();

    } catch (error) {
        alert(error.message);

    } finally {
        if (submitButton) {
            submitButton.disabled = false;
        }
    }
});

// ================================
// فیلترها
// ================================

dateFilter.addEventListener("change", renderTasks);
statusFilter.addEventListener("change", renderTasks);

// ================================
// منوی موبایل
// ================================

if (menuToggle && sidebar) {
    menuToggle.addEventListener("click", () => {
        sidebar.classList.toggle("open");
    });
}

document.querySelectorAll(".side-link").forEach(link => {
    link.addEventListener("click", () => {
        sidebar?.classList.remove("open");
    });
});

// ================================
// خروج از حساب
// ================================

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        const confirmed = confirm(
            "آیا می‌خواهی از حساب خود خارج شوی؟"
        );

        if (!confirmed) return;

        logoutButton.disabled = true;

        try {
            await apiRequest("/api/logout", {
                method: "POST"
            });

            csrfToken = null;

            window.location.href = "/login.html";

        } catch (error) {
            alert(error.message);
            logoutButton.disabled = false;
        }
    });
}

// ================================
// شروع برنامه
// ================================

loadTasks();
