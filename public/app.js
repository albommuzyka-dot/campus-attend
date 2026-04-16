const STATUS_LABELS = {
  present: "Присутствовал",
  late: "Опоздал",
  absent: "Отсутствовал",
  excused: "Уважительная причина",
};

const isLocalAccess = ["localhost", "127.0.0.1"].includes(window.location.hostname);

if (!isLocalAccess) {
  localStorage.removeItem("campus-token");
}

const state = {
  token: isLocalAccess ? localStorage.getItem("campus-token") || "" : "",
  user: null,
  teachers: [],
  groups: [],
  subjects: [],
  sessions: [],
  users: [],
  report: null,
};

const els = {
  loginPanel: document.querySelector("#loginPanel"),
  appPanel: document.querySelector("#appPanel"),
  loginForm: document.querySelector("#loginForm"),
  loginEmail: document.querySelector("#loginEmail"),
  loginPassword: document.querySelector("#loginPassword"),
  loginMessage: document.querySelector("#loginMessage"),
  currentUser: document.querySelector("#currentUser"),
  logoutBtn: document.querySelector("#logoutBtn"),
  appMessage: document.querySelector("#appMessage"),
  adminCreds: document.querySelector("#adminCreds"),
  teacherCreds: document.querySelector("#teacherCreds"),
  showQrBtn: document.querySelector("#showQrBtn"),
  qrPanel: document.querySelector("#qrPanel"),
  qrImage: document.querySelector("#qrImage"),
  qrUrl: document.querySelector("#qrUrl"),
  tabs: [...document.querySelectorAll(".tab")],
  tabPanels: [...document.querySelectorAll(".tab-panel")],
  summaryCards: document.querySelector("#summaryCards"),
  recentSessions: document.querySelector("#recentSessions"),
  statusTotals: document.querySelector("#statusTotals"),
  usersList: document.querySelector("#usersList"),
  userForm: document.querySelector("#userForm"),
  userFullName: document.querySelector("#userFullName"),
  userEmail: document.querySelector("#userEmail"),
  userPassword: document.querySelector("#userPassword"),
  userRole: document.querySelector("#userRole"),
  groupsList: document.querySelector("#groupsList"),
  groupForm: document.querySelector("#groupForm"),
  groupName: document.querySelector("#groupName"),
  groupCurator: document.querySelector("#groupCurator"),
  subjectsList: document.querySelector("#subjectsList"),
  subjectForm: document.querySelector("#subjectForm"),
  subjectName: document.querySelector("#subjectName"),
  subjectTeacher: document.querySelector("#subjectTeacher"),
  attendanceForm: document.querySelector("#attendanceForm"),
  attendanceGroup: document.querySelector("#attendanceGroup"),
  attendanceSubject: document.querySelector("#attendanceSubject"),
  attendanceDate: document.querySelector("#attendanceDate"),
  attendanceNotes: document.querySelector("#attendanceNotes"),
  attendanceTable: document.querySelector("#attendanceTable"),
  sessionsList: document.querySelector("#sessionsList"),
  attendanceRowTemplate: document.querySelector("#attendanceRowTemplate"),
};

els.attendanceDate.value = new Date().toISOString().slice(0, 10);

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: {
      "Content-Type": "application/json",
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Ошибка запроса.");
  }

  return data;
}

function setMessage(target, message, isError = false) {
  target.textContent = message;
  target.style.color = isError ? "var(--red)" : "var(--muted)";
}

function setTab(name) {
  els.tabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.tab === name);
  });

  els.tabPanels.forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${name}`);
  });
}

function renderAuthState() {
  const authenticated = Boolean(state.token && state.user);
  els.loginPanel.classList.toggle("panel-hidden", authenticated);
  els.appPanel.classList.toggle("panel-hidden", !authenticated);

  const isAdmin = state.user?.role === "admin";
  document.querySelectorAll(".admin-only").forEach((el) => {
    el.style.display = isAdmin ? "" : "none";
  });

  if (authenticated) {
    els.currentUser.textContent = `${state.user.fullName} • ${state.user.role === "admin" ? "Администратор" : "Преподаватель"}`;
    setTab("dashboard");
  }
}

function renderSummary() {
  if (!state.report) return;

  const summary = [
    ["Группы", state.report.summary.groups],
    ["Студенты", state.report.summary.students],
    ["Занятия", state.report.summary.sessions],
    ["Посещаемость", `${state.report.summary.attendanceRate}%`],
    ["Дисциплины", state.report.summary.subjects],
    ["Пользователи", state.report.summary.users],
  ];

  els.summaryCards.innerHTML = summary
    .map(
      ([label, value]) => `
        <article class="metric-card">
          <span>${label}</span>
          <strong>${value}</strong>
        </article>
      `,
    )
    .join("");

  els.statusTotals.innerHTML = Object.entries(state.report.statusTotals)
    .map(
      ([key, value]) => `
        <div class="collection-card">
          <span class="status-pill status-${key}">${STATUS_LABELS[key]}</span>
          <strong>${value}</strong>
        </div>
      `,
    )
    .join("");

  els.recentSessions.innerHTML =
    state.report.recentSessions
      .map(
        (session) => `
          <div class="collection-card">
            <header>
              <strong>${session.subjectName}</strong>
              <span class="tag">${session.sessionDate}</span>
            </header>
            <span>${session.groupName}</span>
            <span class="muted">${session.teacherName}</span>
          </div>
        `,
      )
      .join("") || '<p class="muted">Пока нет проведенных занятий.</p>';
}

function renderUsers() {
  els.usersList.innerHTML =
    state.users
      .map(
        (user) => `
          <article class="collection-card">
            <header>
              <strong>${user.fullName}</strong>
              <span class="tag">${user.role === "admin" ? "Администратор" : "Преподаватель"}</span>
            </header>
            <span>${user.email}</span>
          </article>
        `,
      )
      .join("") || '<p class="muted">Пользователи не найдены.</p>';
}

function renderGroups() {
  els.groupsList.innerHTML =
    state.groups
      .map(
        (group) => `
          <article class="collection-card">
            <header>
              <strong>${group.name}</strong>
              <span class="tag">${group.students.length} студентов</span>
            </header>
            <span>${group.curator}</span>
            <button type="button" class="ghost-button" data-group-students="${group.id}">Редактировать студентов</button>
          </article>
        `,
      )
      .join("") || '<p class="muted">Группы пока не созданы.</p>';
}

function renderSubjects() {
  const teacherOptions = state.teachers
    .map((teacher) => `<option value="${teacher.id}">${teacher.fullName}</option>`)
    .join("");

  els.subjectTeacher.innerHTML = teacherOptions;
  els.subjectsList.innerHTML =
    state.subjects
      .map(
        (subject) => `
          <article class="collection-card">
            <header>
              <strong>${subject.name}</strong>
              <span class="tag">ID ${subject.id}</span>
            </header>
            <span>${subject.teacherName}</span>
          </article>
        `,
      )
      .join("") || '<p class="muted">Дисциплины не назначены.</p>';
}

function renderAttendanceSelectors() {
  els.attendanceGroup.innerHTML = state.groups
    .map((group) => `<option value="${group.id}">${group.name}</option>`)
    .join("");

  els.attendanceSubject.innerHTML = state.subjects
    .map((subject) => `<option value="${subject.id}">${subject.name}</option>`)
    .join("");
}

function renderAttendanceTable() {
  const groupId = Number(els.attendanceGroup.value);
  const subjectId = Number(els.attendanceSubject.value);
  const date = els.attendanceDate.value;
  const group = state.groups.find((item) => item.id === groupId);

  if (!group || !subjectId) {
    els.attendanceTable.className = "table-wrap empty";
    els.attendanceTable.textContent = "Выберите группу и дисциплину, чтобы отметить посещаемость.";
    return;
  }

  els.attendanceTable.className = "table-wrap";
  const session = state.sessions.find(
    (item) => item.groupId === groupId && item.subjectId === subjectId && item.sessionDate === date,
  );

  const table = document.createElement("table");
  table.innerHTML = `
    <thead>
      <tr>
        <th>Студент</th>
        <th>Код</th>
        <th>Статус</th>
      </tr>
    </thead>
    <tbody></tbody>
  `;

  const tbody = table.querySelector("tbody");
  group.students.forEach((student) => {
    const row = els.attendanceRowTemplate.content.firstElementChild.cloneNode(true);
    row.dataset.studentId = student.id;
    row.querySelector(".student-name").textContent = student.fullName;
    row.querySelector(".student-code").textContent = student.studentCode;
    const existing = session?.attendance.find((entry) => entry.studentId === student.id);
    row.querySelector(".status-select").value = existing?.status || "present";
    tbody.append(row);
  });

  els.attendanceNotes.value = session?.notes || "";
  els.attendanceTable.replaceChildren(table);
}

function renderSessions() {
  els.sessionsList.innerHTML =
    state.sessions
      .map(
        (session) => `
          <article class="collection-card">
            <header>
              <strong>${session.subjectName}</strong>
              <span class="tag">${session.sessionDate}</span>
            </header>
            <span>${session.groupName}</span>
            <span>${session.teacherName}</span>
            <span class="muted">${session.notes || "Без комментария"}</span>
          </article>
        `,
      )
      .join("") || '<p class="muted">Занятия пока не сохранены.</p>';
}

function renderAll() {
  renderAuthState();
  renderSummary();
  renderUsers();
  renderGroups();
  renderSubjects();
  renderAttendanceSelectors();
  renderAttendanceTable();
  renderSessions();
}

async function loadDemoCreds() {
  if (!isLocalAccess) {
    els.adminCreds.textContent = "Скрыто в публичном режиме";
    els.teacherCreds.textContent = "Скрыто в публичном режиме";
    els.loginEmail.value = "";
    els.loginPassword.value = "";
    return;
  }

  const creds = await api("/api/meta/demo-credentials");
  els.adminCreds.textContent = `${creds.admin.email} / ${creds.admin.password}`;
  els.teacherCreds.textContent = `${creds.teacher.email} / ${creds.teacher.password}`;
  els.loginEmail.value = creds.admin.email;
  els.loginPassword.value = creds.admin.password;
}

async function toggleAndroidQr() {
  const isHidden = els.qrPanel.classList.contains("hidden");
  if (!isHidden) {
    els.qrPanel.classList.add("hidden");
    els.showQrBtn.textContent = "Показать QR-код для Android";
    return;
  }

  try {
    els.showQrBtn.disabled = true;
    els.showQrBtn.textContent = "Генерация QR...";
    let publicUrl = window.location.origin;
    let qrImageUrl = "";

    try {
      const data = await api(`/api/meta/android-qr?t=${Date.now()}`, {
        headers: {
          "Cache-Control": "no-cache",
        },
      });
      publicUrl = data.url || publicUrl;
      qrImageUrl = data.qrDataUrl || "";
    } catch {
      qrImageUrl = "";
    }

    if (!qrImageUrl) {
      qrImageUrl = `https://quickchart.io/qr?size=320&text=${encodeURIComponent(publicUrl)}`;
    }

    els.qrImage.src = qrImageUrl;
    els.qrUrl.href = publicUrl;
    els.qrUrl.textContent = publicUrl;
    els.qrImage.onerror = () => {
      els.qrUrl.textContent = `${publicUrl} (откройте вручную, QR недоступен)`;
      els.showQrBtn.textContent = "QR недоступен, ссылка готова";
    };
    els.qrPanel.classList.remove("hidden");
    els.showQrBtn.textContent = "Скрыть QR-код";
  } catch {
    els.showQrBtn.textContent = "Ошибка QR, попробуйте снова";
  } finally {
    els.showQrBtn.disabled = false;
  }
}

async function loadBootstrap() {
  const data = await api("/api/bootstrap");
  state.user = data.user;
  state.teachers = data.teachers;
  state.groups = data.groups;
  state.subjects = data.subjects;
  state.sessions = data.sessions;
  state.report = data.report;

  if (state.user.role === "admin") {
    state.users = await api("/api/users");
  } else {
    state.users = [];
  }

  renderAll();
}

els.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const data = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: els.loginEmail.value.trim(),
        password: els.loginPassword.value,
      }),
    });

    state.token = data.token;
    state.user = data.user;
    localStorage.setItem("campus-token", state.token);
    setMessage(els.loginMessage, "");
    await loadBootstrap();
  } catch (error) {
    setMessage(els.loginMessage, error.message, true);
  }
});

els.logoutBtn.addEventListener("click", () => {
  state.token = "";
  state.user = null;
  state.teachers = [];
  state.groups = [];
  state.subjects = [];
  state.sessions = [];
  state.users = [];
  state.report = null;
  localStorage.removeItem("campus-token");
  renderAll();
});

els.tabs.forEach((tab) => {
  tab.addEventListener("click", () => setTab(tab.dataset.tab));
});

els.userForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/users", {
      method: "POST",
      body: JSON.stringify({
        fullName: els.userFullName.value.trim(),
        email: els.userEmail.value.trim(),
        password: els.userPassword.value,
        role: els.userRole.value,
      }),
    });
    els.userForm.reset();
    await loadBootstrap();
    setMessage(els.appMessage, "Пользователь создан.");
  } catch (error) {
    setMessage(els.appMessage, error.message, true);
  }
});

els.groupForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/groups", {
      method: "POST",
      body: JSON.stringify({
        name: els.groupName.value.trim(),
        curator: els.groupCurator.value.trim(),
      }),
    });
    els.groupForm.reset();
    await loadBootstrap();
    setMessage(els.appMessage, "Группа создана.");
  } catch (error) {
    setMessage(els.appMessage, error.message, true);
  }
});

els.groupsList?.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-group-students]");
  if (!button) return;

  const groupId = Number(button.dataset.groupStudents);
  const group = state.groups.find((item) => item.id === groupId);
  if (!group) return;

  const value = window.prompt(
    "Введите список студентов в формате ФИО | код, по одному в строке",
    group.students.map((student) => `${student.fullName} | ${student.studentCode}`).join("\n"),
  );

  if (value === null) return;

  const students = value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [fullName, studentCode] = line.split("|").map((part) => part.trim());
      return {
        fullName,
        studentCode: studentCode || `${group.name}-${index + 1}`,
      };
    });

  try {
    await api(`/api/groups/${groupId}/students`, {
      method: "POST",
      body: JSON.stringify({ students }),
    });
    await loadBootstrap();
    setMessage(els.appMessage, "Список студентов обновлен.");
  } catch (error) {
    setMessage(els.appMessage, error.message, true);
  }
});

els.subjectForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/subjects", {
      method: "POST",
      body: JSON.stringify({
        name: els.subjectName.value.trim(),
        teacherId: Number(els.subjectTeacher.value),
      }),
    });
    els.subjectForm.reset();
    await loadBootstrap();
    setMessage(els.appMessage, "Дисциплина назначена.");
  } catch (error) {
    setMessage(els.appMessage, error.message, true);
  }
});

els.attendanceForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const attendance = [...els.attendanceTable.querySelectorAll("tbody tr")].map((row) => ({
    studentId: Number(row.dataset.studentId),
    status: row.querySelector(".status-select").value,
  }));

  if (!attendance.length) {
    setMessage(els.appMessage, "В выбранной группе нет студентов.", true);
    return;
  }

  try {
    await api("/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        groupId: Number(els.attendanceGroup.value),
        subjectId: Number(els.attendanceSubject.value),
        sessionDate: els.attendanceDate.value,
        notes: els.attendanceNotes.value.trim(),
        attendance,
      }),
    });
    await loadBootstrap();
    renderAttendanceTable();
    setMessage(els.appMessage, "Занятие и посещаемость сохранены.");
  } catch (error) {
    setMessage(els.appMessage, error.message, true);
  }
});

els.attendanceGroup.addEventListener("change", renderAttendanceTable);
els.attendanceSubject.addEventListener("change", renderAttendanceTable);
els.attendanceDate.addEventListener("change", renderAttendanceTable);
els.showQrBtn?.addEventListener("click", toggleAndroidQr);

(async function init() {
  try {
    await loadDemoCreds();
    if (state.token) {
      await loadBootstrap();
    } else {
      renderAuthState();
    }
  } catch (error) {
    setMessage(els.loginMessage, error.message, true);
  }
})();

if ("serviceWorker" in navigator) {
  // Disable SW to avoid stale cached frontend in demo/public mode.
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => registration.unregister());
  });
}
