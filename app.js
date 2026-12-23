/* ==========================================================================
   南崗國中 115 學年度寒假學區國小多元特色體驗營 - Frontend Logic (GAS 串接版)
   ========================================================================== */

(function () {
  "use strict";

  // ========================================================================
  // 【重要設定】請將您部署完成的 Google Apps Script 網頁應用程式網址貼在下方引號內
  // 範例："https://script.google.com/macros/s/AKfycbxxxxxxxx/exec"
  // ========================================================================
  const GAS_WEB_APP_URL = "https://script.google.com/macros/s/AKfycbxWXF_HSzwY5ug-9zg07OrVOYAp5EW1EOiqPomv7f6kSBapeqFiToX2jTK0SoUS43Zu/exec";

  // Registration status: "loading" | "not_open" | "open" | "waitlist" | "closed"
  // （由後端 Apps Script 判定，全程不揭露實際已報名人數）
  let currentMode = "loading";
  let scheduleInfo = { maxCapacity: 50, openTime: "2026-12-24 00:00", deadline: "2027-01-15 23:59" };
  let isSubmitting = false;

  function updateCapacityText(cap) {
    document.querySelectorAll(".js-max-cap").forEach((el) => {
      el.textContent = String(cap);
    });
  }

  // ---- Helper: ROC Date formatting ----
  function formatRocDate(dateObj) {
    const rocYear = dateObj.getFullYear() - 1911;
    const m = dateObj.getMonth() + 1;
    const d = dateObj.getDate();
    return `民國 ${rocYear} 年 ${m} 月 ${d} 日`;
  }

  function formatScheduleToRoc(str) {
    if (!str) return "";
    const m = String(str).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}:\d{2}))?/);
    if (!m) return str;
    const rocY = Number(m[1]) - 1911;
    const mo = Number(m[2]);
    const day = Number(m[3]);
    const time = m[4] ? ` ${m[4]}` : "";
    return `民國 ${rocY} 年 ${mo} 月 ${day} 日${time}`;
  }

  // Taiwan National ID validation (format + checksum)
  function validateTaiwanId(raw) {
    const id = raw.trim().toUpperCase();
    if (!/^[A-Z][1289]\d{8}$/.test(id)) return false;

    const letterMap = {
      A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34,
      J: 18, K: 19, L: 20, M: 21, N: 22, O: 35, P: 23, Q: 24, R: 25,
      S: 26, T: 27, U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33
    };

    const code = letterMap[id[0]];
    const n1 = Math.floor(code / 10);
    const n2 = code % 10;
    const weights = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1];
    const digits = [n1, n2, ...id.slice(1).split("").map(Number)];
    const sum = digits.reduce((acc, d, idx) => acc + d * weights[idx], 0);
    return sum % 10 === 0;
  }

  function validateTaiwanPhone(raw) {
    const cleaned = raw.replace(/[\s-]/g, "");
    return /^09\d{8}$/.test(cleaned);
  }

  // ---- Init Today Date ----
  const todayRocDateEl = document.getElementById("todayRocDate");
  if (todayRocDateEl) {
    todayRocDateEl.textContent = formatRocDate(new Date());
  }

  // ---- Mobile Menu ----
  const mobileMenuBtn = document.getElementById("mobileMenuBtn");
  const mobileNav = document.getElementById("mobileNav");
  if (mobileMenuBtn && mobileNav) {
    mobileMenuBtn.addEventListener("click", () => {
      const isOpen = !mobileNav.hidden;
      mobileNav.hidden = isOpen;
      mobileMenuBtn.setAttribute("aria-expanded", String(!isOpen));
    });

    mobileNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobileNav.hidden = true;
        mobileMenuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  // ---- Course Filter Tabs ----
  const filterBtns = document.querySelectorAll(".filter-btn");
  const courseCards = document.querySelectorAll(".course-card");

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.filter;
      filterBtns.forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");

      courseCards.forEach((card) => {
        card.hidden = target !== "all" && card.dataset.category !== target;
      });
    });
  });

  // ---- Schedule Day Tabs ----
  const dayTabs = document.querySelectorAll(".day-tab");
  const dayPanels = {
    day1: document.getElementById("panel-day1"),
    day2: document.getElementById("panel-day2")
  };

  dayTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const selected = tab.dataset.day;
      dayTabs.forEach((t) => {
        t.classList.remove("active");
        t.setAttribute("aria-selected", "false");
      });
      tab.classList.add("active");
      tab.setAttribute("aria-selected", "true");

      Object.entries(dayPanels).forEach(([key, panel]) => {
        if (panel) panel.hidden = key !== selected;
      });
    });
  });

  // ---- Conditional Form Fields & Live Helpers ----
  const studentNameInput = document.getElementById("studentName");
  const consentStudentPreview = document.getElementById("consentStudentPreview");
  if (studentNameInput && consentStudentPreview) {
    studentNameInput.addEventListener("input", () => {
      const val = studentNameInput.value.trim();
      consentStudentPreview.textContent = val || "（請填寫上方學生姓名）";
    });
  }

  const birthDateInput = document.getElementById("birthDate");
  const rocDateHint = document.getElementById("rocDateHint");
  if (birthDateInput && rocDateHint) {
    birthDateInput.addEventListener("change", () => {
      if (!birthDateInput.value) {
        rocDateHint.textContent = "（辦理保險用）";
        return;
      }
      const [y, m, d] = birthDateInput.value.split("-").map(Number);
      rocDateHint.textContent = `（民國 ${y - 1911} 年 ${m} 月 ${d} 日）`;
    });
  }

  const allergyWrap = document.getElementById("allergyWrap");
  const allergyDetail = document.getElementById("allergyDetail");
  document.querySelectorAll('input[name="dietType"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      const show = radio.value === "過敏原" && radio.checked;
      allergyWrap.hidden = !show;
      if (!show) allergyDetail.value = "";
    });
  });

  const healthWrap = document.getElementById("healthWrap");
  const healthDetail = document.getElementById("healthDetail");
  document.querySelectorAll('input[name="healthType"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      const show = radio.value === "有" && radio.checked;
      healthWrap.hidden = !show;
      if (!show) healthDetail.value = "";
    });
  });

  const pickupOtherWrap = document.getElementById("pickupOtherWrap");
  const pickupOtherDetail = document.getElementById("pickupOtherDetail");
  document.querySelectorAll('input[name="pickupMethod"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      const show = radio.value === "其他" && radio.checked;
      pickupOtherWrap.hidden = !show;
      if (!show) pickupOtherDetail.value = "";
    });
  });

  // ---- Dynamic Registration Mode (Open / Waitlist / Closed) ----
  const els = {
    heroStatusPill: document.getElementById("heroStatusPill"),
    heroStatusText: document.getElementById("heroStatusText"),
    heroCtaBtn: document.getElementById("heroCtaBtn"),
    heroCtaText: document.getElementById("heroCtaText"),
    navCtaBtn: document.getElementById("navCtaBtn"),
    mobileNavCta: document.getElementById("mobileNavCta"),
    stickySub: document.getElementById("stickySub"),
    stickyCtaBtn: document.getElementById("stickyCtaBtn"),
    regStatusBanner: document.getElementById("regStatusBanner"),
    regBannerIcon: document.getElementById("regBannerIcon"),
    regBannerTitle: document.getElementById("regBannerTitle"),
    regBannerText: document.getElementById("regBannerText"),
    form: document.getElementById("registrationForm"),
    formAlert: document.getElementById("formAlert"),
    loadingCard: document.getElementById("loadingStateCard"),
    notOpenCard: document.getElementById("notOpenStateCard"),
    notOpenTimeDesc: document.getElementById("notOpenTimeDesc"),
    closedCard: document.getElementById("closedStateCard"),
    submitBtn: document.getElementById("submitBtn"),
    submitSpinner: document.getElementById("submitSpinner"),
    submitBtnText: document.getElementById("submitBtnText"),
    submitFootnote: document.getElementById("submitFootnote")
  };

  function showFormAlert(message) {
    if (!els.formAlert) return;
    els.formAlert.textContent = message;
    els.formAlert.hidden = false;
    els.formAlert.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function hideFormAlert() {
    if (!els.formAlert) return;
    els.formAlert.textContent = "";
    els.formAlert.hidden = true;
  }

  function setSubmittingState(loading) {
    isSubmitting = loading;
    els.submitBtn.disabled = loading;
    els.submitSpinner.hidden = !loading;
    if (loading) {
      els.submitBtnText.textContent = "資料送出中，請稍候...";
    } else {
      els.submitBtnText.textContent =
        currentMode === "waitlist" ? "確認送出候補登記" : "確認送出線上報名";
    }
  }

  function applyRegistrationMode(mode) {
    currentMode = mode;

    els.heroStatusPill.classList.remove("status-open", "status-waitlist", "status-closed", "status-pending");
    els.regStatusBanner.classList.remove("banner-open", "banner-waitlist", "banner-closed", "banner-pending");
    els.heroCtaBtn.classList.remove("is-waitlist");
    els.navCtaBtn.classList.remove("is-waitlist");
    els.stickyCtaBtn.classList.remove("is-waitlist");
    els.submitBtn.classList.remove("is-waitlist");

    const cap = Number(scheduleInfo.maxCapacity) || 50;
    updateCapacityText(cap);
    const rocOpen = formatScheduleToRoc(scheduleInfo.openTime);
    const rocDeadline = formatScheduleToRoc(scheduleInfo.deadline);

    if (mode === "loading") {
      els.heroStatusPill.classList.add("status-pending");
      els.heroStatusText.textContent = "正在確認線上報名開放狀態...";
      els.regStatusBanner.classList.add("banner-pending");
      els.regBannerIcon.textContent = "⏳";
      els.regBannerTitle.textContent = "正在連線確認報名開放狀態...";
      els.regBannerText.textContent = "請稍候片刻。";
      els.loadingCard.hidden = false;
      els.notOpenCard.hidden = true;
      els.form.hidden = true;
      els.closedCard.hidden = true;
    } else if (mode === "not_open") {
      els.heroStatusPill.classList.add("status-pending");
      els.heroStatusText.textContent = "目前尚未開放報名｜報名期間：115/12/24（四）～ 116/1/15（五）";
      els.heroCtaText.textContent = "查看開放報名時間";
      els.navCtaBtn.textContent = "12/24 開放報名";
      els.mobileNavCta.textContent = "查看開放報名時間";
      els.stickySub.textContent = "尚未開放｜12/24～1/15 報名";
      els.stickyCtaBtn.textContent = "查看時間";

      els.regStatusBanner.classList.add("banner-pending");
      els.regBannerIcon.textContent = "🗓️";
      els.regBannerTitle.textContent = "目前尚未開放線上報名（報名期間：115/12/24 ～ 116/1/15）";
      els.regBannerText.textContent = `系統將於 ${rocOpen} 準時開放填寫，至 ${rocDeadline} 止，請家長安心等候、無需著急。`;

      if (els.notOpenTimeDesc) {
        els.notOpenTimeDesc.innerHTML =
          `本營隊將於 <strong>${rocOpen}</strong> 正式開放線上報名，報名期間至 <strong>${rocDeadline}</strong> 止（限額 ${cap} 名，六年級優先錄取，額滿轉列候補）。`;
      }

      els.loadingCard.hidden = true;
      els.notOpenCard.hidden = false;
      els.form.hidden = true;
      els.closedCard.hidden = true;
    } else if (mode === "open") {
      els.heroStatusPill.classList.add("status-open");
      els.heroStatusText.textContent = "線上報名開放中｜115/12/24（四）～ 116/1/15（五）";
      els.heroCtaText.textContent = "立即線上報名";
      els.navCtaBtn.textContent = "立即線上報名";
      els.mobileNavCta.textContent = "立即線上報名";
      els.stickySub.textContent = `限額 ${cap} 名・費用 $200`;
      els.stickyCtaBtn.textContent = "立即報名";

      els.regStatusBanner.classList.add("banner-open");
      els.regBannerIcon.textContent = "✅";
      els.regBannerTitle.textContent = `目前開放線上報名（限額 ${cap} 名，額滿轉列候補）`;
      els.regBannerText.textContent =
        "本營隊以國小六年級應屆畢業生優先錄取，最終正取／候補名單將於 116 年 1 月 19 日（二）公告於南崗國中校網並通知各國小。";

      els.loadingCard.hidden = true;
      els.notOpenCard.hidden = true;
      els.form.hidden = false;
      els.closedCard.hidden = true;
      if (!isSubmitting) els.submitBtnText.textContent = "確認送出線上報名";
      els.submitFootnote.textContent = "送出後系統將立即顯示報名回執，建議家長截圖保存。";
    } else if (mode === "waitlist") {
      els.heroStatusPill.classList.add("status-waitlist");
      els.heroStatusText.textContent = "正取名額已滿｜現正開放「候補登記」";
      els.heroCtaText.textContent = "前往登記候補";
      els.navCtaBtn.textContent = "登記候補";
      els.mobileNavCta.textContent = "前往登記候補";
      els.stickySub.textContent = "正取已滿・開放候補登記";
      els.stickyCtaBtn.textContent = "登記候補";

      els.heroCtaBtn.classList.add("is-waitlist");
      els.navCtaBtn.classList.add("is-waitlist");
      els.stickyCtaBtn.classList.add("is-waitlist");
      els.submitBtn.classList.add("is-waitlist");

      els.regStatusBanner.classList.add("banner-waitlist");
      els.regBannerIcon.textContent = "🟠";
      els.regBannerTitle.textContent = `正取名額（${cap} 名）已額滿，目前開放「候補登記」`;
      els.regBannerText.textContent =
        "您仍可填寫下方表單登記候補。若正取學員取消或審核後有釋出名額，本校將依序通知遞補，並於 116/1/19（二）公告最終錄取名單。";

      els.loadingCard.hidden = true;
      els.notOpenCard.hidden = true;
      els.form.hidden = false;
      els.closedCard.hidden = true;
      if (!isSubmitting) els.submitBtnText.textContent = "確認送出候補登記";
      els.submitFootnote.textContent = "候補登記不需預繳費用，待通知遞補錄取後於報到日現場繳交即可。";
    } else {
      els.heroStatusPill.classList.add("status-closed");
      els.heroStatusText.textContent = "目前未開放線上報名｜1/19 公告錄取名單";
      els.heroCtaText.textContent = "查看公告資訊";
      els.navCtaBtn.textContent = "未開放報名";
      els.mobileNavCta.textContent = "未開放報名";
      els.stickySub.textContent = "目前未開放報名";
      els.stickyCtaBtn.textContent = "查看公告";

      els.regStatusBanner.classList.add("banner-closed");
      els.regBannerIcon.textContent = "📌";
      els.regBannerTitle.textContent = "目前未開放線上報名";
      els.regBannerText.textContent = "如有疑問請洽南崗國中教務處 049-2222460 分機 221。";

      els.loadingCard.hidden = true;
      els.notOpenCard.hidden = true;
      els.form.hidden = true;
      els.closedCard.hidden = false;
    }
  }

  // ---- Fetch live registration status from GAS on page load ----
  async function syncStatusFromServer() {
    if (!GAS_WEB_APP_URL) {
      applyRegistrationMode("open");
      return;
    }
    try {
      const res = await fetch(GAS_WEB_APP_URL, { method: "GET" });
      const data = await res.json();
      if (data && data.ok && data.mode) {
        if (Number(data.maxCapacity) > 0) scheduleInfo.maxCapacity = Number(data.maxCapacity);
        if (data.openTime) scheduleInfo.openTime = data.openTime;
        if (data.deadline) scheduleInfo.deadline = data.deadline;
        applyRegistrationMode(data.mode);
      } else {
        applyRegistrationMode("closed");
      }
    } catch (err) {
      console.warn("狀態同步異常：", err);
      applyRegistrationMode("closed");
    }
  }

  // ---- Form Validation & Submit ----
  function setFieldError(key, msg, inputEl) {
    const errEl = document.getElementById(`err-${key}`);
    if (errEl) errEl.textContent = msg;
    if (inputEl) inputEl.classList.toggle("is-invalid", Boolean(msg));
  }

  function clearAllErrors() {
    hideFormAlert();
    document.querySelectorAll(".error-msg").forEach((el) => (el.textContent = ""));
    document.querySelectorAll(".is-invalid").forEach((el) => el.classList.remove("is-invalid"));
  }

  const receiptModal = document.getElementById("receiptModal");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const registerAnotherBtn = document.getElementById("registerAnotherBtn");

  function openReceipt(data, serverResult) {
    const isWaitlist = Boolean(serverResult.isWaitlist);
    const badge = document.getElementById("receiptBadge");
    const title = document.getElementById("receiptTitle");
    const subtitle = document.getElementById("receiptSubtitle");
    const reminder = document.getElementById("receiptReminder");

    badge.classList.toggle("is-waitlist", isWaitlist);
    badge.textContent = isWaitlist ? "候補登記完成" : "線上報名登記成功";
    title.textContent = isWaitlist ? "已收到您的候補登記！" : "已完成線上報名登記！";
    subtitle.textContent = isWaitlist
      ? "建議家長截圖保存此畫面。若有釋出名額將依序電話通知遞補，並於 116/1/19（二）公告錄取名單。"
      : "建議家長立即截圖保存此畫面。正式錄取名單將於 116/1/19（二）公告於南崗國中校網並通知各國小。";

    document.getElementById("rec-code").textContent = serverResult.refCode;
    document.getElementById("rec-type").textContent = isWaitlist
      ? "候補梯次登記"
      : "正取梯次登記（待 1/19 公告確認）";
    document.getElementById("rec-student").textContent = `${data.studentName}（${data.gender}）`;
    document.getElementById("rec-school").textContent = `${data.schoolName}國小 ${data.grade} ${data.className}班`;
    document.getElementById("rec-contact").textContent = `${data.guardianName}（${data.guardianRelation}）${data.guardianPhone}`;
    document.getElementById("rec-pickup").textContent = data.pickupDisplay;
    document.getElementById("rec-time").textContent = serverResult.submitTime;

    reminder.innerHTML = isWaitlist
      ? "<strong>📌 候補提醒：</strong>候補登記暫不需繳交費用，待教務處通知遞補錄取後，於 1/25 報到現場繳交 200 元即可。"
      : "<strong>📌 報到提醒：</strong>錄取後請於 116/1/25（一）12:40 用完午餐至「南崗國中科技中心一樓」報到，並現場繳交 200 元活動費。";

    receiptModal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeReceipt() {
    receiptModal.hidden = true;
    document.body.style.overflow = "";
  }

  if (closeModalBtn) closeModalBtn.addEventListener("click", closeReceipt);
  if (receiptModal) {
    receiptModal.addEventListener("click", (e) => {
      if (e.target === receiptModal) closeReceipt();
    });
  }
  if (registerAnotherBtn) {
    registerAnotherBtn.addEventListener("click", () => {
      els.form.reset();
      allergyWrap.hidden = true;
      healthWrap.hidden = true;
      pickupOtherWrap.hidden = true;
      consentStudentPreview.textContent = "（請填寫上方學生姓名）";
      rocDateHint.textContent = "（辦理保險用）";
      clearAllErrors();
      closeReceipt();
      els.form.scrollIntoView({ behavior: "smooth" });
    });
  }

  els.form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    clearAllErrors();

    let firstInvalidEl = null;
    const markInvalid = (key, msg, el) => {
      setFieldError(key, msg, el);
      if (!firstInvalidEl) firstInvalidEl = el || document.getElementById(`err-${key}`);
    };

    const studentName = studentNameInput.value.trim();
    const genderRadio = els.form.querySelector('input[name="gender"]:checked');
    const schoolName = document.getElementById("schoolName").value.trim().replace(/國小$/, "");
    const grade = document.getElementById("grade").value;
    const className = document.getElementById("className").value.trim().replace(/班$/, "");
    const nationalIdInput = document.getElementById("nationalId");
    const nationalId = nationalIdInput.value.trim().toUpperCase();
    const birthDate = birthDateInput.value;

    const dietType = els.form.querySelector('input[name="dietType"]:checked')?.value || "無";
    const healthType = els.form.querySelector('input[name="healthType"]:checked')?.value || "無";

    const guardianNameInput = document.getElementById("guardianName");
    const guardianName = guardianNameInput.value.trim();
    const guardianRelationInput = document.getElementById("guardianRelation");
    const guardianRelation = guardianRelationInput.value;
    const guardianPhoneInput = document.getElementById("guardianPhone");
    const guardianPhone = guardianPhoneInput.value.trim().replace(/[\s-]/g, "");
    const guardianEmail = document.getElementById("guardianEmail").value.trim();
    const pickupRadio = els.form.querySelector('input[name="pickupMethod"]:checked');
    const consentCheckbox = document.getElementById("parentConsent");

    if (!studentName) markInvalid("studentName", "請填寫學生姓名", studentNameInput);
    if (!genderRadio) markInvalid("gender", "請選擇學生性別");
    if (!schoolName) markInvalid("schoolName", "請填寫就讀國小名稱", document.getElementById("schoolName"));
    if (!grade) markInvalid("grade", "請選擇年級", document.getElementById("grade"));
    if (!className) markInvalid("className", "請填寫班級", document.getElementById("className"));

    if (!nationalId) {
      markInvalid("nationalId", "請填寫身分證字號（辦理保險用）", nationalIdInput);
    } else if (!validateTaiwanId(nationalId)) {
      markInvalid("nationalId", "身分證字號格式或檢查碼不正確，請再確認", nationalIdInput);
    }

    if (!birthDate) markInvalid("birthDate", "請選擇出生年月日", birthDateInput);

    if (dietType === "過敏原" && !allergyDetail.value.trim()) {
      markInvalid("dietType", "請填寫過敏食材，以利安排點心與家政課", allergyDetail);
    }

    if (healthType === "有" && !healthDetail.value.trim()) {
      markInvalid("healthType", "請簡要說明特殊健康狀況", healthDetail);
    }

    if (!guardianName) markInvalid("guardianName", "請填寫緊急聯絡人姓名", guardianNameInput);
    if (!guardianRelation) markInvalid("guardianRelation", "請選擇與學生關係", guardianRelationInput);

    if (!guardianPhone) {
      markInvalid("guardianPhone", "請填寫聯絡手機", guardianPhoneInput);
    } else if (!validateTaiwanPhone(guardianPhone)) {
      markInvalid("guardianPhone", "請填寫正確的 10 碼手機號碼（例如 0912345678）", guardianPhoneInput);
    }

    if (!pickupRadio) {
      markInvalid("pickupMethod", "請選擇放學接送方式");
    } else if (pickupRadio.value === "其他" && !pickupOtherDetail.value.trim()) {
      markInvalid("pickupMethod", "請說明其他接送方式", pickupOtherDetail);
    }

    if (!consentCheckbox.checked) {
      markInvalid("parentConsent", "請勾選同意家長同意書內容", consentCheckbox);
    }

    if (firstInvalidEl) {
      firstInvalidEl.scrollIntoView({ behavior: "smooth", block: "center" });
      if (typeof firstInvalidEl.focus === "function") firstInvalidEl.focus();
      return;
    }

    if (!GAS_WEB_APP_URL) {
      showFormAlert("尚未設定 Google Apps Script 網址！請依「部署說明.md」將部署後的網址貼入 app.js 的 GAS_WEB_APP_URL。");
      return;
    }

    const dietDisplay =
      dietType === "過敏原" ? `過敏原：${allergyDetail.value.trim()}` : dietType;
    const healthDisplay =
      healthType === "有" ? `有：${healthDetail.value.trim()}` : "無";
    const pickupDisplay =
      pickupRadio.value === "其他" ? `其他（${pickupOtherDetail.value.trim()}）` : pickupRadio.value;

    const payload = {
      studentName,
      gender: genderRadio.value,
      schoolName,
      grade,
      className,
      nationalId,
      birthDate,
      dietDisplay,
      healthDisplay,
      guardianName,
      guardianRelation,
      guardianPhone,
      guardianEmail,
      pickupDisplay
    };

    try {
      setSubmittingState(true);
      // 使用 text/plain 避免 Google Apps Script 跨網域 CORS preflight 問題
      const response = await fetch(GAS_WEB_APP_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload)
      });

      const result = await response.json();
      if (!result || !result.ok) {
        if (result && result.code === "CLOSED") {
          applyRegistrationMode("closed");
        } else if (result && result.code === "NOT_OPEN") {
          applyRegistrationMode("not_open");
        }
        showFormAlert((result && result.error) || "送出失敗，請稍後再試一次。");
        return;
      }

      if (result.nextMode) {
        applyRegistrationMode(result.nextMode);
      }
      openReceipt(payload, result);
    } catch (err) {
      showFormAlert("網路連線異常，請確認網路狀態後再點選一次送出；若持續發生請洽教務處 049-2222460 分機 221。");
    } finally {
      setSubmittingState(false);
    }
  });

  // Initialize UI (loading first so form never flashes before status check) & sync from GAS
  applyRegistrationMode("loading");
  syncStatusFromServer();
})();
