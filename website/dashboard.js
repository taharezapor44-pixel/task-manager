
const taskForm = document.getElementById("taskForm");
const taskInput = document.getElementById("taskInput");
const taskPriority = document.getElementById("taskPriority");
const taskList = document.getElementById("taskList");

const dateFilter = document.getElementById("dateFilter");
const statusFilter = document.getElementById("statusFilter");

const API_URL = "/api/tasks";

let tasks = [];
let isLoading = false;

const numberFa = number =>
    new Intl.NumberFormat("fa-IR").format(number);

// تاریخ محلی
function toISODate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getToday() {
    return toISODate(new Date());
}

function addDays(dateString, days) {
    const date = new Date(`${dateString}T12:00:00`);
    date.setDate(date.getDate() + days);
    return toISODate(date);
}

const today = getToday();
const lastAllowedDate = addDays(today, 7);

// تبدیل اطلاعات دیتابیس به ساختار موردنیاز سایت
function normalizeTask(task) {
    const createdAt = task.created_at
        ? new Date(task.created_at)
        : new Date();

    return {
        id: task.id,
        title: task.title,
        priority: task.priority,
        completed: task.completed,
        date: toISODate(createdAt)
    };
}

// تاریخ امروز در داشبورد
document.getElementById("todayDate").textContent =
    new Intl.DateTimeFormat("fa-IR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }).format(new Date());

// ارتباط با API
async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "خطا در ارتباط با سرور");
    }

    return data;
}

// دریافت وظایف از دیتابیس
async function loadTasks() {
    try {
        isLoading = true;

        taskList.innerHTML =
            '<div class="empty-state">در حال دریافت وظایف...</div>';

        const data = await apiRequest(API_URL);

        tasks = data.tasks.map(normalizeTask);

        isLoading = false;
        renderTasks();

    } catch (error) {
        isLoading = false;

        console.error("Load tasks error:", error);

        taskList.innerHTML =
            '<div class="empty-state">دریافت وظایف ناموفق بود. اتصال اینترنت را بررسی کن.</div>';
    }
}

// فیلتر وظایف
function getVisibleTasks() {
    const selectedDate = dateFilter.value;
    const selectedStatus = statusFilter.value;

    return tasks.filter(task => {

        let dateMatches = true;
        let statusMatches = true;

        if (selectedDate === "today") {
            dateMatches = task.date === today;
        }

        if (selectedDate === "week") {
            dateMatches =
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

    }).sort((a, b) => a.date.localeCompare(b.date));
}

// نمایش وظایف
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

        // تغییر وضعیت در دیتابیس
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

        info.append(title, priority);

        const deleteButton = document.createElement("button");
        deleteButton.className = "delete-task";
        deleteButton.type = "button";
        deleteButton.textContent = "×";
        deleteButton.setAttribute("aria-label", "حذف وظیفه");

        // حذف از دیتابیس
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

// آمار داشبورد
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

// افزودن وظیفه به دیتابیس
taskForm.addEventListener("submit", async event => {

    event.preventDefault();

    const title = taskInput.value.trim();
    const priority = taskPriority.value;

    if (!title || isLoading) return;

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
                priority
            })
        });

        taskInput.value = "";
        taskPriority.value = "medium";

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

// فیلترها
dateFilter.addEventListener("change", renderTasks);
statusFilter.addEventListener("change", renderTasks);

// منوی موبایل
document.getElementById("menuToggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
});

document.querySelectorAll(".side-link").forEach(link => {
    link.addEventListener("click", () => {
        document.getElementById("sidebar").classList.remove("open");
    });
});

// شروع برنامه
loadTasks();
