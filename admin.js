/* ==========================================================================
   南崗國中 115 寒假體驗營 - 承辦人管理後台 Logic
   ========================================================================== */

(function () {
  "use strict";

  const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbxWXF_HSzwY5ug-9zg07OrVOYAp5EW1EOiqPomv7f6kSBapeqFiToX2jTK0SoUS43Zu/exec";
  const TOKEN_KEY = "ngjh115_admin_token";

  let authToken = sessionStorage.getItem(TOKEN_KEY) || "";
  let allRecords = [];
  let currentLiveMode = "not_open";
  let currentConfig = {
    maxCapacity: 50,
    openTime: "2026-12-24 00:00",
    deadline: "2027-01-15 23:59",
    manualClosed: false,
    sendEmail: true
  };
  let toastTimer = null;

  // ---- DOM Elements ----
  const loginScreen = document.getElementById("loginScreen");
  const dashboardView = document.getElementById("dashboardView");
  const loginForm = document.getElementById("loginForm");
  const adminPasswordInput = document.getElementById("adminPassword");
  const pwdToggleBtn = document.getElementById("pwdToggleBtn");
  const loginError = document.getElementById("loginError");
  const loginBtn = document.getElementById("loginBtn");
  const loginSpinner = document.getElementById("loginSpinner");
  const loginBtnText = document.getElementById("loginBtnText");

  const recordsTbody = document.getElementById("recordsTbody");
  const searchInput = document.getElementById("searchInput");
  const filterStatus = document.getElementById("filterStatus");
  const filterGrade = document.getElementById("filterGrade");
  const sortOrder = document.getElementById("sortOrder");
  const filterCareOnly = document.getElementById("filterCareOnly");
  const showFullIdCheck = document.getElementById("showFullIdCheck");
  const toastEl = document.getElementById("toast");

  // ---- Helpers ----
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 3000);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function maskNationalId(id) {
    const clean = String(id || "").trim();
    if (clean.length < 7) return clean;
    return clean.slice(0, 4) + "***" + clean.slice(7);
  }

  function hasSpecialCare(rec) {
    const diet = String(rec.diet || "").trim();
    const health = String(rec.health || "").trim();
    const hasDiet = diet && diet !== "無" && diet !== "無特殊禁忌";
    const hasHealth = health && health !== "無" && health !== "無特殊狀況";
    return hasDiet || hasHealth;
  }

  async function apiPost(payload) {
    const response = await fetch(GAS_WEB_APP_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    });
    return response.json();
  }

  // ---- Auth ----
  pwdToggleBtn.addEventListener("click", () => {
    const isPwd = adminPasswordInput.type === "password";
    adminPasswordInput.type = isPwd ? "text" : "password";
  });

  function setLoginLoading(loading) {
    loginBtn.disabled = loading;
    loginSpinner.hidden = !loading;
    loginBtnText.textContent = loading ? "驗證中..." : "登入管理後台";
  }

  function switchToLogin(msg) {
    authToken = "";
    sessionStorage.removeItem(TOKEN_KEY);
    dashboardView.hidden = true;
    loginScreen.hidden = false;
    adminPasswordInput.value = "";
    if (msg) {
      loginError.textContent = msg;
      loginError.hidden = false;
    }
  }

  function switchToDashboard() {
    loginScreen.hidden = true;
    dashboardView.hidden = false;
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.hidden = true;
    const password = adminPasswordInput.value.trim();
    if (!password) {
      loginError.textContent = "請輸入管理密碼。";
      loginError.hidden = false;
      return;
    }

    try {
      setLoginLoading(true);
      const res = await apiPost({ action: "admin_login", password });
      if (!res || !res.ok || !res.token) {
        loginError.textContent = (res && res.error) || "登入失敗，請確認密碼與後端是否已更新部署。";
        loginError.hidden = false;
        return;
      }
      authToken = res.token;
      sessionStorage.setItem(TOKEN_KEY, authToken);
      switchToDashboard();
      await loadDashboardData();
    } catch (err) {
      loginError.textContent = "無法連線至 Google Apps Script，請確認網路與後端部署狀態。";
      loginError.hidden = false;
    } finally {
      setLoginLoading(false);
    }
  });

  document.getElementById("logoutBtn").addEventListener("click", async () => {
    const tok = authToken;
    switchToLogin();
    showToast("已安全登出");
    if (tok) {
      apiPost({ action: "admin_logout", token: tok }).catch(() => {});
    }
  });

  // ---- Load Dashboard Data ----
  async function loadDashboardData() {
    recordsTbody.innerHTML = '<tr><td colspan="9" class="empty-cell">資料載入中...</td></tr>';
    try {
      const res = await apiPost({ action: "admin_get_data", token: authToken });
      if (!res || !res.ok) {
        if (res && res.code === "UNAUTHORIZED") {
          switchToLogin("登入逾時，請重新輸入密碼登入。");
          return;
        }
        recordsTbody.innerHTML = `<tr><td colspan="9" class="empty-cell">${escapeHtml((res && res.error) || "資料讀取失敗")}</td></tr>`;
        return;
      }

      allRecords = res.records || [];
      if (res.config) currentConfig = res.config;
      if (res.liveMode) currentLiveMode = res.liveMode;

      renderControlBanner();
      renderStats();
      renderSettingsForm();
      renderTable();
    } catch (err) {
      recordsTbody.innerHTML = '<tr><td colspan="9" class="empty-cell">網路連線異常，請點右上角「重新整理」再試。</td></tr>';
    }
  }

  function toDatetimeLocalValue(str) {
    if (!str) return "";
    const m = String(str).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[\sT](\d{1,2}):(\d{2}))?/);
    if (!m) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${m[1]}-${pad(m[2])}-${pad(m[3])}T${pad(m[4] || "00")}:${pad(m[5] || "00")}`;
  }

  function fromDatetimeLocalValue(val) {
    if (!val) return "";
    return String(val).trim().replace("T", " ").slice(0, 16);
  }

  const liveModeBadge = document.getElementById("liveModeBadge");
  const liveScheduleText = document.getElementById("liveScheduleText");
  const quickToggleBtn = document.getElementById("quickToggleBtn");
  const quickScheduleForm = document.getElementById("quickScheduleForm");
  const quickOpenTimeInput = document.getElementById("quickOpenTime");
  const quickDeadlineInput = document.getElementById("quickDeadline");
  const applyScheduleBtn = document.getElementById("applyScheduleBtn");

  function renderControlBanner() {
    liveModeBadge.className = "control-badge mode-" + currentLiveMode;
    quickToggleBtn.classList.remove("btn-open-now", "btn-pause-now");
    quickToggleBtn.disabled = false;

    liveScheduleText.textContent = `排程期間：${currentConfig.openTime || "未設定"} ～ ${currentConfig.deadline || "未設定"}`;
    quickOpenTimeInput.value = toDatetimeLocalValue(currentConfig.openTime || "2026-12-24 00:00");
    quickDeadlineInput.value = toDatetimeLocalValue(currentConfig.deadline || "2027-01-15 23:59");

    if (currentLiveMode === "open") {
      liveModeBadge.textContent = "🟢 前台狀態：開放報名中";
      quickToggleBtn.textContent = "🔴 暫停／關閉線上報名";
      quickToggleBtn.classList.add("btn-pause-now");
      quickToggleBtn.dataset.target = "pause";
    } else if (currentLiveMode === "waitlist") {
      liveModeBadge.textContent = "🟠 前台狀態：正取已滿・開放候補登記";
      quickToggleBtn.textContent = "🔴 暫停／關閉線上報名";
      quickToggleBtn.classList.add("btn-pause-now");
      quickToggleBtn.dataset.target = "pause";
    } else if (currentLiveMode === "not_open") {
      liveModeBadge.textContent = "⏳ 前台狀態：尚未開放報名（等待排程時間）";
      quickToggleBtn.textContent = "🟢 立即提前開放報名";
      quickToggleBtn.classList.add("btn-open-now");
      quickToggleBtn.dataset.target = "open_now";
    } else {
      liveModeBadge.textContent = currentConfig.manualClosed
        ? "🔴 前台狀態：已手動暫停報名"
        : "📌 前台狀態：已過報名截止時間";
      quickToggleBtn.textContent = "🟢 立即開放線上報名";
      quickToggleBtn.classList.add("btn-open-now");
      quickToggleBtn.dataset.target = "open_now";
    }
  }

  quickToggleBtn.addEventListener("click", async () => {
    const target = quickToggleBtn.dataset.target;
    if (!target) return;

    const confirmMsg =
      target === "pause"
        ? "確定要立即「暫停／關閉」前台線上報名嗎？（家長將無法填寫表單）"
        : "確定要立即「開放」前台線上報名嗎？（若尚未到原訂開始時間，開始時間將調整為現在）";
    if (!window.confirm(confirmMsg)) return;

    quickToggleBtn.disabled = true;
    quickToggleBtn.textContent = "切換中...";
    try {
      const res = await apiPost({
        action: "admin_quick_toggle",
        token: authToken,
        target
      });
      if (!res || !res.ok) {
        if (res && res.code === "UNAUTHORIZED") {
          switchToLogin("登入逾時，請重新登入。");
          return;
        }
        showToast((res && res.error) || "切換失敗");
        renderControlBanner();
        return;
      }
      if (res.config) currentConfig = res.config;
      if (res.liveMode) currentLiveMode = res.liveMode;
      renderControlBanner();
      renderSettingsForm();
      showToast(target === "pause" ? "已暫停前台線上報名！" : "已立即開放前台線上報名！");
    } catch (err) {
      showToast("連線失敗，狀態未變更");
      renderControlBanner();
    }
  });

  quickScheduleForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const openTime = fromDatetimeLocalValue(quickOpenTimeInput.value);
    const deadline = fromDatetimeLocalValue(quickDeadlineInput.value);
    if (!openTime || !deadline) {
      showToast("請完整選擇報名起始與截止時間");
      return;
    }
    if (openTime >= deadline) {
      showToast("報名截止時間必須晚於起始時間");
      return;
    }

    applyScheduleBtn.disabled = true;
    applyScheduleBtn.textContent = "套用中...";
    try {
      const res = await apiPost({
        action: "admin_update_config",
        token: authToken,
        openTime,
        deadline,
        manualClosed: false
      });
      if (!res || !res.ok) {
        if (res && res.code === "UNAUTHORIZED") {
          switchToLogin("登入逾時，請重新登入。");
          return;
        }
        showToast((res && res.error) || "起訖時間套用失敗");
        return;
      }
      if (res.config) currentConfig = res.config;
      if (res.liveMode) currentLiveMode = res.liveMode;
      renderControlBanner();
      renderSettingsForm();
      showToast("✅ 已確認並套用報名起訖時間！");
    } catch (err) {
      showToast("連線失敗，未能套用時間");
    } finally {
      applyScheduleBtn.disabled = false;
      applyScheduleBtn.textContent = "✅ 確認套用報名起訖時間";
    }
  });

  function renderStats() {
    const cap = Number(currentConfig.maxCapacity) || 50;
    let regular = 0;
    let waitlist = 0;
    let cancelled = 0;
    let g6 = 0;
    let g5 = 0;
    let care = 0;

    allRecords.forEach((r) => {
      if (r.status === "正取登記" || r.status === "正取") regular++;
      else if (r.status === "候補登記" || r.status === "候補") waitlist++;
      else if (r.status === "已取消") cancelled++;

      if (r.status !== "已取消") {
        if (r.grade === "六年級") g6++;
        else if (r.grade === "五年級") g5++;
        if (hasSpecialCare(r)) care++;
      }
    });

    document.getElementById("statRegular").textContent = regular;
    document.getElementById("statCap").textContent = cap;
    const remain = Math.max(0, cap - regular);
    document.getElementById("statRemainText").textContent =
      remain > 0 ? `尚餘 ${remain} 個正取名額` : "正取名額已滿（前台自動顯示候補）";

    document.getElementById("statWaitlist").textContent = waitlist;
    document.getElementById("statCancelled").textContent = cancelled;
    document.getElementById("statG6").textContent = g6;
    document.getElementById("statG5").textContent = g5;
    document.getElementById("statCare").textContent = care;
  }

  function getFilteredRecords() {
    const q = searchInput.value.trim().toLowerCase();
    const st = filterStatus.value;
    const gr = filterGrade.value;
    const careOnly = filterCareOnly.checked;
    const sort = sortOrder.value;

    let list = allRecords.filter((r) => {
      if (st !== "all" && r.status !== st) return false;
      if (gr !== "all" && r.grade !== gr) return false;
      if (careOnly && !hasSpecialCare(r)) return false;
      if (q) {
        const hay = [r.refCode, r.studentName, r.schoolName, r.guardianName, r.guardianPhone, r.note]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list = list.slice();
    if (sort === "time_desc") {
      list.sort((a, b) => b.rowNumber - a.rowNumber);
    } else if (sort === "grade_priority") {
      const rank = (g) => (g === "六年級" ? 1 : g === "五年級" ? 2 : 3);
      list.sort((a, b) => rank(a.grade) - rank(b.grade) || a.rowNumber - b.rowNumber);
    } else {
      list.sort((a, b) => a.rowNumber - b.rowNumber);
    }
    return list;
  }

  function getStatusSelectClass(status) {
    if (status === "正取登記" || status === "正取") return "st-regular";
    if (status === "候補登記" || status === "候補") return "st-waitlist";
    return "st-cancelled";
  }

  function renderTable() {
    const list = getFilteredRecords();
    const showFullId = showFullIdCheck.checked;

    document.getElementById("visibleCount").textContent = list.length;
    document.getElementById("totalCount").textContent = allRecords.length;

    if (list.length === 0) {
      recordsTbody.innerHTML = '<tr><td colspan="9" class="empty-cell">目前沒有符合條件的報名資料。</td></tr>';
      return;
    }

    recordsTbody.innerHTML = list
      .map((r, idx) => {
        const idText = showFullId ? r.nationalId : maskNationalId(r.nationalId);
        const careHtml = [];
        if (r.diet && r.diet !== "無") careHtml.push(`<span class="care-badge">飲食：${escapeHtml(r.diet)}</span>`);
        if (r.health && r.health !== "無") careHtml.push(`<span class="care-badge">健康：${escapeHtml(r.health)}</span>`);
        const careDisplay = careHtml.length ? careHtml.join("<br>") : '<span class="cell-sub">無特殊註記</span>';

        return `
          <tr class="${r.status === "已取消" ? "row-cancelled" : ""}" data-row="${r.rowNumber}" data-ref="${escapeHtml(r.refCode)}">
            <td>${idx + 1}</td>
            <td>
              <span class="code-chip">${escapeHtml(r.refCode)}</span>
              <span class="cell-sub">${escapeHtml(r.submitTime)}</span>
            </td>
            <td>
              <select class="status-select ${getStatusSelectClass(r.status)}" data-action="status">
                <option value="正取登記" ${r.status === "正取登記" ? "selected" : ""}>正取登記</option>
                <option value="候補登記" ${r.status === "候補登記" ? "selected" : ""}>候補登記</option>
                <option value="已取消" ${r.status === "已取消" ? "selected" : ""}>已取消</option>
              </select>
            </td>
            <td>
              <span class="cell-main">${escapeHtml(r.studentName)}</span>
              <span class="cell-sub">${escapeHtml(r.gender)}</span>
            </td>
            <td>
              <span class="cell-main">${escapeHtml(r.schoolName)}</span>
              <span class="cell-sub">${escapeHtml(r.grade)} ${escapeHtml(r.className)}</span>
            </td>
            <td>
              <span class="cell-main">${escapeHtml(idText)}</span>
              <span class="cell-sub">${escapeHtml(r.birthDateRoc || r.birthDate)}</span>
            </td>
            <td>${careDisplay}</td>
            <td>
              <span class="cell-main">${escapeHtml(r.guardianName)}（${escapeHtml(r.guardianRelation)}）</span>
              <span class="cell-sub">${escapeHtml(r.guardianPhone)}</span>
              <span class="cell-sub">${escapeHtml(r.pickup)}</span>
            </td>
            <td>
              <div class="note-box">
                <input type="text" class="note-input" value="${escapeHtml(r.note)}" placeholder="如：已繳費、A隊" />
                <button type="button" class="note-save-btn" data-action="save-note">存</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // ---- Inline Row Updates ----
  recordsTbody.addEventListener("change", async (e) => {
    const select = e.target.closest('select[data-action="status"]');
    if (!select) return;

    const tr = select.closest("tr");
    const rowNumber = Number(tr.dataset.row);
    const refCode = tr.dataset.ref;
    const newStatus = select.value;

    select.disabled = true;
    try {
      const res = await apiPost({
        action: "admin_update_row",
        token: authToken,
        rowNumber,
        refCode,
        status: newStatus
      });
      if (!res || !res.ok) {
        if (res && res.code === "UNAUTHORIZED") {
          switchToLogin("登入逾時，請重新登入。");
          return;
        }
        showToast((res && res.error) || "狀態更新失敗");
        await loadDashboardData();
        return;
      }

      const target = allRecords.find((r) => r.rowNumber === rowNumber);
      if (target) target.status = newStatus;
      renderStats();
      renderTable();
      showToast(`已更新 ${refCode} 為「${newStatus}」`);
    } catch (err) {
      showToast("連線失敗，無法更新狀態");
    } finally {
      select.disabled = false;
    }
  });

  recordsTbody.addEventListener("click", async (e) => {
    const btn = e.target.closest('button[data-action="save-note"]');
    if (!btn) return;

    const tr = btn.closest("tr");
    const rowNumber = Number(tr.dataset.row);
    const refCode = tr.dataset.ref;
    const noteInput = tr.querySelector(".note-input");
    const note = noteInput.value.trim();

    btn.disabled = true;
    btn.textContent = "...";
    try {
      const res = await apiPost({
        action: "admin_update_row",
        token: authToken,
        rowNumber,
        refCode,
        note
      });
      if (!res || !res.ok) {
        showToast((res && res.error) || "備註儲存失敗");
        return;
      }
      const target = allRecords.find((r) => r.rowNumber === rowNumber);
      if (target) target.note = note;
      showToast(`已儲存 ${refCode} 備註`);
    } catch (err) {
      showToast("連線失敗，備註未儲存");
    } finally {
      btn.disabled = false;
      btn.textContent = "存";
    }
  });

  // ---- Filter Listeners ----
  [searchInput, filterStatus, filterGrade, sortOrder, filterCareOnly, showFullIdCheck].forEach((el) => {
    el.addEventListener("input", renderTable);
    el.addEventListener("change", renderTable);
  });

  document.getElementById("refreshBtn").addEventListener("click", async () => {
    await loadDashboardData();
    showToast("已重新載入最新名單");
  });

  // ---- CSV Export (UTF-8 BOM for Excel) ----
  function exportToCsv(records, filename) {
    if (!records.length) {
      showToast("目前沒有可匯出的資料");
      return;
    }
    const headers = [
      "登記編號", "報名狀態", "承辦備註", "填表時間", "學生姓名", "性別",
      "就讀國小", "年級", "班級", "身分證字號", "出生年月日(西元)", "出生年月日(民國)",
      "飲食禁忌/過敏", "特殊健康狀況", "緊急聯絡人", "與學生關係", "聯絡手機", "電子信箱", "放學接送方式"
    ];

    const escapeCsv = (val) => {
      const s = String(val || "").replace(/"/g, '""');
      return `"${s}"`;
    };

    const lines = [headers.map(escapeCsv).join(",")];
    records.forEach((r) => {
      lines.push(
        [
          r.refCode, r.status, r.note, r.submitTime, r.studentName, r.gender,
          r.schoolName, r.grade, r.className, r.nationalId, r.birthDate, r.birthDateRoc,
          r.diet, r.health, r.guardianName, r.guardianRelation, r.guardianPhone, r.guardianEmail, r.pickup
        ]
          .map(escapeCsv)
          .join(",")
      );
    });

    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`已匯出 ${records.length} 筆資料`);
  }

  document.getElementById("exportFilteredBtn").addEventListener("click", () => {
    exportToCsv(getFilteredRecords(), "南崗國中115寒假體驗營_篩選名單.csv");
  });

  document.getElementById("exportRegularBtn").addEventListener("click", () => {
    const regulars = allRecords.filter((r) => r.status === "正取登記" || r.status === "正取");
    exportToCsv(regulars, "南崗國中115寒假體驗營_正取保險名冊.csv");
  });

  // ---- Tabs ----
  const tabBtns = document.querySelectorAll(".tab-btn");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      tabBtns.forEach((b) => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-selected", String(b === btn));
      });
      document.getElementById("tab-list").hidden = target !== "list";
      document.getElementById("tab-settings").hidden = target !== "settings";
    });
  });

  // ---- Settings Form ----
  function renderSettingsForm() {
    document.getElementById("cfgMaxCapacity").value = currentConfig.maxCapacity || 50;
    document.getElementById("cfgOpenTime").value = toDatetimeLocalValue(currentConfig.openTime || "2026-12-24 00:00");
    document.getElementById("cfgDeadline").value = toDatetimeLocalValue(currentConfig.deadline || "2027-01-15 23:59");
    document.getElementById("cfgManualClosed").checked = Boolean(currentConfig.manualClosed);
    document.getElementById("cfgSendEmail").checked = Boolean(currentConfig.sendEmail);
    document.getElementById("cfgNewPassword").value = "";
  }

  document.getElementById("settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById("saveSettingsBtn");
    const maxCapacity = Number(document.getElementById("cfgMaxCapacity").value);
    const openTime = fromDatetimeLocalValue(document.getElementById("cfgOpenTime").value);
    const deadline = fromDatetimeLocalValue(document.getElementById("cfgDeadline").value);
    const manualClosed = document.getElementById("cfgManualClosed").checked;
    const sendEmail = document.getElementById("cfgSendEmail").checked;
    const newPassword = document.getElementById("cfgNewPassword").value.trim();

    if (newPassword && newPassword.length < 4) {
      showToast("新密碼長度至少需 4 碼");
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "儲存中...";
    try {
      const payload = {
        action: "admin_update_config",
        token: authToken,
        maxCapacity,
        openTime,
        deadline,
        manualClosed,
        sendEmail
      };
      if (newPassword) payload.newPassword = newPassword;

      const res = await apiPost(payload);
      if (!res || !res.ok) {
        if (res && res.code === "UNAUTHORIZED") {
          switchToLogin("登入逾時，請重新登入。");
          return;
        }
        showToast((res && res.error) || "設定儲存失敗");
        return;
      }

      currentConfig = res.config || { maxCapacity, openTime, deadline, manualClosed, sendEmail };
      if (res.liveMode) currentLiveMode = res.liveMode;
      document.getElementById("cfgNewPassword").value = "";
      renderControlBanner();
      renderStats();
      showToast(newPassword ? "系統設定與新密碼已儲存！" : "系統設定已儲存並立即生效！");
    } catch (err) {
      showToast("連線失敗，設定未儲存");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "💾 儲存系統設定";
    }
  });

  // ---- Auto-restore session if token exists ----
  if (authToken) {
    switchToDashboard();
    loadDashboardData();
  }
})();
