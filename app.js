const STORAGE_KEY = "campus-attend-state-v1";

const STATUS_LABELS = {
  present: "Присутствовал",
  late: "Опоздал",
  absent: "Отсутствовал",
  excused: "Уважительная причина",
};

const els = {
  groupForm: document.querySelector("#groupForm"),
  groupName: document.querySelector("#groupName"),
  groupCurator: document.querySelector("#groupCurator"),
  groupsList: document.querySelector("#groupsList"),
  attendanceForm: document.querySelector("#attendanceForm"),
  attendanceGroup: document.querySelector("#attendanceGroup"),
  attendanceSubject: document.querySelector("#attendanceSubject"),
  attendanceDate: document.querySelector("#attendanceDate"),
  attendanceTableWrap: document.querySelector("#attendanceTableWrap"),
  statsCards: document.querySelector("#statsCards"),
  exportBtn: document.querySelector("#exportBtn"),
  importInput: document.querySelector("#importInput"),
  seedBtn: document.querySelector("#seedBtn"),
  resetBtn: document.querySelector("#resetBtn"),
  toast: document.querySelector("#toast"),
  groupsCount: document.querySelector("#groupsCount"),
  studentsCount: document.querySelector("#studentsCount"),
  attendanceRate: document.querySelector("#attendanceRate"),
  studentRowTemplate: document.querySelector("#studentRowTemplate"),
};

const today = new Date().toISOString().slice(0, 10);
els.attendanceDate.value = today;

let state = loadState();

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return { groups: [], attendance: [] };
  }

  try {
    return JSON.parse(raw);
  } catch {
    return { groups: [], attendance: [] };
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function showToast(message) {
  els.toast.textContent = message;
  setTimeout(() => {
    if (els.toast.textContent === message) {
      els.toast.textContent = "";
    }
  }, 2800);
}

function seededData() {
  const groupA = {
    id: uid("group"),
    name: "ИВТ-101",
    curator: "Махмудова Дилнора",
    students: [
      { id: uid("student"), name: "Ибрагимов Шахзод" },
      { id: uid("student"), name: "Саидова Малика" },
      { id: uid("student"), name: "Юлдашев Азизбек" },
      { id: uid("student"), name: "Рахимова Ситора" },
    ],
  };

  const groupB = {
    id: uid("group"),
    name: "КТ-204",
    curator: "Каримов Бехруз",
    students: [
      { id: uid("student"), name: "Исмоилов Дониёр" },
      { id: uid("student"), name: "Турсунова Зебо" },
      { id: uid("student"), name: "Назаров Жасур" },
    ],
  };

  return {
    groups: [groupA, groupB],
    attendance: [
      {
        id: uid("record"),
        groupId: groupA.id,
        subject: "Алгоритмы",
        date: today,
        entries: groupA.students.map((student, index) => ({
          studentId: student.id,
          status: ["present", "late", "present", "absent"][index],
        })),
      },
      {
        id: uid("record"),
        groupId: groupB.id,
        subject: "Веб-разработка",
        date: today,
        entries: groupB.students.map((student, index) => ({
          studentId: student.id,
          status: ["present", "excused", "present"][index],
        })),
      },
    ],
  };
}

function getSelectedGroup() {
  return state.groups.find((group) => group.id === els.attendanceGroup.value) ?? null;
}

function calculateSummary() {
  const groups = state.groups.length;
  const students = state.groups.reduce((sum, group) => sum + group.students.length, 0);
  const entries = state.attendance.flatMap((record) => record.entries);
  const attended = entries.filter((entry) => entry.status === "present" || entry.status === "late").length;
  const rate = entries.length ? Math.round((attended / entries.length) * 100) : 0;
  return { groups, students, rate };
}

function renderGroupSelect() {
  const options = state.groups.map(
    (group) => `<option value="${group.id}">${group.name}</option>`,
  );
  els.attendanceGroup.innerHTML = options.length
    ? options.join("")
    : '<option value="">Нет доступных групп</option>';
}

function renderGroups() {
  if (!state.groups.length) {
    els.groupsList.innerHTML = `
      <div class="empty-state" style="min-height: 220px;">
        Добавьте первую группу, затем внесите студентов через кнопку "Студенты".
      </div>
    `;
    return;
  }

  els.groupsList.innerHTML = "";

  state.groups.forEach((group) => {
    const card = document.createElement("article");
    card.className = "group-card";

    card.innerHTML = `
      <header>
        <div>
          <h3>${group.name}</h3>
          <p class="group-meta">${group.curator}</p>
        </div>
        <span class="tag">${group.students.length} студентов</span>
      </header>
      <footer>
        <button class="ghost-button" data-action="students" data-group="${group.id}">Студенты</button>
        <button class="ghost-button" data-action="delete" data-group="${group.id}">Удалить</button>
      </footer>
    `;

    els.groupsList.append(card);
  });
}

function renderAttendanceTable() {
  const group = getSelectedGroup();
  if (!group || !group.students.length) {
    els.attendanceTableWrap.className = "table-wrap empty-state";
    els.attendanceTableWrap.textContent = group
      ? "В этой группе нет студентов. Добавьте их через карточку группы."
      : "Выберите или создайте группу, чтобы открыть журнал.";
    return;
  }

  const subject = els.attendanceSubject.value.trim();
  const date = els.attendanceDate.value;
  const existing = state.attendance.find(
    (record) =>
      record.groupId === group.id &&
      record.subject.toLowerCase() === subject.toLowerCase() &&
      record.date === date,
  );

  els.attendanceTableWrap.className = "table-wrap";

  const table = document.createElement("table");
  table.innerHTML = `
    <thead>
      <tr>
        <th>Студент</th>
        <th>Статус</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;

  const tbody = table.querySelector("tbody");

  group.students.forEach((student) => {
    const row = els.studentRowTemplate.content.firstElementChild.cloneNode(true);
    row.dataset.studentId = student.id;
    row.querySelector(".student-name").textContent = student.name;
    const select = row.querySelector(".status-select");
    const saved = existing?.entries.find((entry) => entry.studentId === student.id);
    select.value = saved?.status ?? "present";
    tbody.append(row);
  });

  els.attendanceTableWrap.replaceChildren(table);
}

function renderStats() {
  const totals = {
    sessions: state.attendance.length,
    present: 0,
    late: 0,
    absent: 0,
    excused: 0,
  };

  state.attendance.forEach((record) => {
    record.entries.forEach((entry) => {
      totals[entry.status] += 1;
    });
  });

  const cards = [
    { value: totals.sessions, label: "Проведено занятий" },
    { value: totals.present, label: "Присутствовали" },
    { value: totals.absent, label: "Пропуски" },
    { value: totals.excused, label: "Уважительные причины" },
  ];

  els.statsCards.innerHTML = cards
    .map(
      (card) => `
        <article class="stat-card">
          <p>${card.label}</p>
          <h3>${card.value}</h3>
        </article>
      `,
    )
    .join("");
}

function renderSummary() {
  const summary = calculateSummary();
  els.groupsCount.textContent = summary.groups;
  els.studentsCount.textContent = summary.students;
  els.attendanceRate.textContent = `${summary.rate}%`;
}

function renderAll() {
  renderGroupSelect();
  renderGroups();
  renderAttendanceTable();
  renderStats();
  renderSummary();
}

function promptStudents(groupId) {
  const group = state.groups.find((item) => item.id === groupId);
  if (!group) return;

  const existing = group.students.map((student) => student.name).join("\n");
  const value = window.prompt(
    "Введите список студентов, по одному в строке",
    existing,
  );

  if (value === null) return;

  const names = value
    .split("\n")
    .map((name) => name.trim())
    .filter(Boolean);

  group.students = names.map((name, index) => ({
    id: group.students[index]?.id ?? uid("student"),
    name,
  }));

  saveState();
  renderAll();
  showToast("Список студентов обновлен.");
}

els.groupForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const name = els.groupName.value.trim();
  const curator = els.groupCurator.value.trim();
  if (!name || !curator) return;

  state.groups.unshift({
    id: uid("group"),
    name,
    curator,
    students: [],
  });

  saveState();
  els.groupForm.reset();
  renderAll();
  els.attendanceGroup.value = state.groups[0].id;
  renderAttendanceTable();
  showToast("Группа добавлена.");
});

els.groupsList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const { action, group: groupId } = button.dataset;

  if (action === "students") {
    promptStudents(groupId);
    return;
  }

  if (action === "delete") {
    state.groups = state.groups.filter((group) => group.id !== groupId);
    state.attendance = state.attendance.filter((record) => record.groupId !== groupId);
    saveState();
    renderAll();
    showToast("Группа и связанные записи удалены.");
  }
});

els.attendanceForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const group = getSelectedGroup();
  const subject = els.attendanceSubject.value.trim();
  const date = els.attendanceDate.value;
  if (!group || !subject || !date) return;

  const entries = [...els.attendanceTableWrap.querySelectorAll("tbody tr")].map((row) => ({
    studentId: row.dataset.studentId,
    status: row.querySelector(".status-select").value,
  }));

  const existing = state.attendance.find(
    (record) =>
      record.groupId === group.id &&
      record.subject.toLowerCase() === subject.toLowerCase() &&
      record.date === date,
  );

  if (existing) {
    existing.entries = entries;
  } else {
    state.attendance.unshift({
      id: uid("record"),
      groupId: group.id,
      subject,
      date,
      entries,
    });
  }

  saveState();
  renderAll();
  showToast("Посещаемость сохранена.");
});

els.attendanceGroup.addEventListener("change", renderAttendanceTable);
els.attendanceSubject.addEventListener("input", renderAttendanceTable);
els.attendanceDate.addEventListener("change", renderAttendanceTable);

els.exportBtn.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `campus-attend-${today}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Экспорт подготовлен.");
});

els.importInput.addEventListener("change", async (event) => {
  const [file] = event.target.files;
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed.groups) || !Array.isArray(parsed.attendance)) {
      throw new Error("Invalid shape");
    }

    state = parsed;
    saveState();
    renderAll();
    showToast("Импорт выполнен.");
  } catch {
    showToast("Не удалось импортировать JSON.");
  } finally {
    els.importInput.value = "";
  }
});

els.seedBtn.addEventListener("click", () => {
  state = seededData();
  saveState();
  renderAll();
  els.attendanceSubject.value = "Алгоритмы";
  renderAttendanceTable();
  showToast("Демо-данные загружены.");
});

els.resetBtn.addEventListener("click", () => {
  const confirmed = window.confirm("Удалить все группы, студентов и журнал посещаемости?");
  if (!confirmed) return;

  state = { groups: [], attendance: [] };
  saveState();
  renderAll();
  els.attendanceSubject.value = "";
  showToast("Данные очищены.");
});

renderAll();
