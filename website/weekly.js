
const daysGrid = document.getElementById("daysGrid");
const taskList = document.getElementById("taskList");
const taskForm = document.getElementById("taskForm");

const taskTitle = document.getElementById("taskTitle");
const taskTime = document.getElementById("taskTime");
const taskPriority = document.getElementById("taskPriority");
const reminderCount = document.getElementById("reminderCount");
const reminderFields = document.getElementById("reminderFields");

const faNumber = value =>
    new Intl.NumberFormat("fa-IR").format(value);

const jalaliFormatter = new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian",
    {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    }
);

const jalaliPartsFormatter = new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian",
    {
        day: "numeric",
        month: "long"
    }
);

const weekdayFormatter = new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian",
    { weekday: "long" }
);

function toISODate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function fromISODate(value) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(year, month - 1, day, 12);
}

function addDays(date, amount) {
    const result = new Date(date);
    result.setDate(result.getDate() + amount);
    return result;
}

const today = new Date();
today.setHours(12, 0, 0, 0);

const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index);

    return {
        date: toISODate(date),
        fullDate: date,
        weekday: weekdayFormatter.format(date),
        parts: jalaliPartsFormatter.format(date)
    };
});

let selectedDate = weekDays[0].date;
let tasks = [];

try {
    const saved = JSON.parse(localStorage.getItem("weeklyTasks"));
    if (Array.isArray(saved)) tasks = saved;
} catch {
    tasks = [];
}

function saveTasks() {
    localStorage.setItem("weeklyTasks", JSON.stringify(tasks));
}

function renderDays() {
    daysGrid.innerHTML = "";

    weekDays.forEach(day => {
        const dayTasks = tasks.filter(task => task.date === day.date);
        const card = document.createElement("button");

        card.type = "button";
        card.className = "day-card";

        if (day.date === selectedDate) {
            card.classList.add("active");
        }

        const name = document.createElement("span");
        name.className = "day-name";
        name.textContent = day.weekday;

        const dateParts = jalaliPartsFormatter.formatToParts(day.fullDate);
        const dayNumber = dateParts.find(part => part.type === "day").value;

        const number = document.createElement("strong");
        number.className = "day-number";
        number.textContent = dayNumber;

        const month = document.createElement("span");
        month.className = "day-month";
        month.textContent =
            dateParts.find(part => part.type === "month").value;

        const count = document.createElement("span");
        count.className = "day-count";
        count.textContent = `${faNumber(dayTasks.length)} وظیفه`;

        card.append(name, number, month, count);

        card.addEventListener("click", () => {
            selectedDate = day.date;
            renderDays();
            renderTasks();
        });

        daysGrid.appendChild(card);
    });

    document.getElementById("weekRange").textContent =
        `${jalaliFormatter.format(weekDays[0].fullDate)} تا ${jalaliFormatter.format(weekDays[6].fullDate)}`;
}

function renderTasks() {
    const selectedDay = weekDays.find(day => day.date === selectedDate);

    document.getElementById("selectedDayTitle").textContent =
        selectedDay.date === toISODate(today)
            ? "وظایف امروز"
            : `وظایف ${selectedDay.weekday}`;

    document.getElementById("selectedDaySubtitle").textContent =
        jalaliFormatter.format(selectedDay.fullDate);

    const dayTasks = tasks
        .filter(task => task.date === selectedDate)
        .sort((a, b) => a.time.localeCompare(b.time));

    document.getElementById("taskCounter").textContent =
        `${faNumber(dayTasks.length)} وظیفه`;

    taskList.innerHTML = "";

    if (dayTasks.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.textContent = "برای این روز هنوز وظیفه‌ای ثبت نشده است.";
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

        checkbox.addEventListener("change", () => {
            task.completed = checkbox.checked;
            saveTasks();
            renderDays();
            renderTasks();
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

        const time = document.createElement("span");
        time.textContent = `ساعت انجام: ${toPersianTime(task.time)}`;

        const reminders = document.createElement("span");
        reminders.textContent =
            `${faNumber(task.reminders.length)} یادآوری`;

        meta.append(time, reminders);

        const priority = document.createElement("span");
        priority.className = `priority ${task.priority}`;

        const priorityNames = {
            low: "اولویت کم",
            medium: "اولویت متوسط",
            high: "اولویت زیاد"
        };

        priority.textContent =
            priorityNames[task.priority] || "اولویت متوسط";

        details.append(title, meta, priority);

        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "delete-button";
        deleteButton.textContent = "×";
        deleteButton.setAttribute("aria-label", "حذف وظیفه");

        deleteButton.addEventListener("click", () => {
            tasks = tasks.filter(item => item.id !== task.id);
            saveTasks();
            renderDays();
            renderTasks();
        });

        card.append(checkbox, details, deleteButton);
        taskList.appendChild(card);
    });
}

function toPersianTime(time) {
    return time
        .split(":")
        .map(part => faNumber(Number(part)))
        .join(":");
}

function toEnglishDigits(value) {
    const persian = "۰۱۲۳۴۵۶۷۸۹";
    const arabic = "٠١٢٣٤٥٦٧٨٩";

    return String(value)
        .replace(/[۰-۹]/g, digit => persian.indexOf(digit))
        .replace(/[٠-٩]/g, digit => arabic.indexOf(digit));
}

function isValidTime(value) {
    const normalized = toEnglishDigits(value).trim();
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(normalized);
}

function normalizeTime(value) {
    return toEnglishDigits(value).trim();
}

function renderReminderInputs() {
    const count = Number(reminderCount.value);

    reminderFields.innerHTML = "";

    const heading = document.createElement("div");
    heading.className = "reminder-title";
    heading.textContent = count === 0
        ? "برای این وظیفه یادآوری تنظیم نشده است."
        : "ساعت هر یادآوری را وارد کن:";

    reminderFields.appendChild(heading);

    if (count === 0) return;

    const inputs = document.createElement("div");
    inputs.className = "reminder-inputs";

    for (let index = 0; index < count; index++) {
        const row = document.createElement("div");
        row.className = "reminder-input-row";

        const label = document.createElement("label");
        label.textContent = `یادآوری ${faNumber(index + 1)}`;

        const input = document.createElement("input");
        input.type = "text";
        input.inputMode = "numeric";
        input.placeholder = "مثلاً ۱۵:۳۰";
        input.maxLength = 5;
        input.required = true;
        input.className = "reminder-time";
        input.setAttribute("aria-label", label.textContent);

        row.append(label, input);
        inputs.appendChild(row);
    }

    reminderFields.appendChild(inputs);
}

reminderCount.addEventListener("change", renderReminderInputs);

taskForm.addEventListener("submit", event => {
    event.preventDefault();

    const title = taskTitle.value.trim();
    const time = normalizeTime(taskTime.value);
    const reminderInputs = [
        ...document.querySelectorAll(".reminder-time")
    ];

    if (!title) return;

    if (!isValidTime(time)) {
        alert("ساعت انجام را به شکل ۱۶:۰۰ وارد کن.");
        return;
    }

    const reminders = reminderInputs.map(input =>
        normalizeTime(input.value)
    );

    if (reminders.some(value => !isValidTime(value))) {
        alert("ساعت تمام یادآوری‌ها را به شکل ۱۵:۳۰ وارد کن.");
        return;
    }

    if (reminders.some(value => value >= time)) {
        alert("ساعت یادآوری باید قبل از ساعت انجام وظیفه باشد.");
        return;
    }

    if (new Set(reminders).size !== reminders.length) {
        alert("ساعت یادآوری‌ها نباید تکراری باشند.");
        return;
    }

    tasks.push({
        id: Date.now(),
        title,
        date: selectedDate,
        time,
        priority: taskPriority.value,
        reminders,
        completed: false
    });

    saveTasks();

    taskTitle.value = "";
    taskTime.value = "";
    taskPriority.value = "medium";
    reminderCount.value = "2";

    renderReminderInputs();
    renderDays();
    renderTasks();
});

renderReminderInputs();
renderDays();
renderTasks();
