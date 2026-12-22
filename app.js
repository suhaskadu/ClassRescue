(function () {
  "use strict";

  const Solver = window.ClassRescueSolver;
  const Parser = window.ClassRescueParser;

  let state = Solver.createInitialState();
  let lastClarification = null;

  // DOM refs
  const clashBadge = document.getElementById("clashBadge");
  const undoBtn = document.getElementById("undoBtn");
  const resetBtn = document.getElementById("resetBtn");

  const timetableBody = document.getElementById("timetableBody");
  const resourceGrid = document.getElementById("resourceGrid");

  const disruptionForm = document.getElementById("disruptionForm");
  const messageInput = document.getElementById("messageInput");
  const submitBtn = document.getElementById("submitBtn");
  const exampleChips = document.getElementById("exampleChips");

  const resultCard = document.getElementById("resultCard");
  const resultTitle = document.getElementById("resultTitle");
  const resultBody = document.getElementById("resultBody");

  const noticeCard = document.getElementById("noticeCard");
  const noticeText = document.getElementById("noticeText");
  const copyNoticeBtn = document.getElementById("copyNoticeBtn");

  const historyCard = document.getElementById("historyCard");
  const disruptionList = document.getElementById("disruptionList");

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderClashBadge() {
    const check = Solver.validateTimetable(state.schedule, state.disruptions);
    if (check.isClashFree && check.unresolvedCount === 0) {
      clashBadge.className = "status-pill ok";
      clashBadge.textContent = "0 Clashes Verified";
    } else if (check.isClashFree && check.unresolvedCount > 0) {
      clashBadge.className = "status-pill bad";
      clashBadge.textContent = `0 Clashes · ${check.unresolvedCount} Unresolved`;
    } else {
      clashBadge.className = "status-pill bad";
      clashBadge.textContent = `${check.clashes.length} Clash${check.clashes.length > 1 ? "es" : ""} Found`;
    }
  }

  function renderTimetable() {
    const sorted = state.schedule.slice().sort((a, b) => {
      const slotDiff = Solver.TIME_SLOTS.indexOf(a.time) - Solver.TIME_SLOTS.indexOf(b.time);
      if (slotDiff !== 0) return slotDiff;
      return a.className.localeCompare(b.className);
    });

    const rowsHtml = [];
    for (const s of sorted) {
      const rowClass =
        s.status === "updated"
          ? "row-updated"
          : s.status === "repaired"
          ? "row-repaired"
          : s.status === "rescheduled"
          ? "row-rescheduled"
          : s.status === "unresolved"
          ? "row-unresolved"
          : "";

      const badgeLabel =
        s.status === "updated"
          ? "Updated"
          : s.status === "repaired"
          ? "Repaired"
          : s.status === "rescheduled"
          ? "Rescheduled"
          : s.status === "unresolved"
          ? "No Solution"
          : "Scheduled";

      const badgeClass = "badge badge-" + s.status;

      const timeChanged = s.original && s.original.time !== s.time;
      const facultyChanged = s.original && s.original.faculty !== s.faculty;
      const roomChanged = s.original && s.original.room !== s.room;

      rowsHtml.push(`
        <tr class="${rowClass}${s.note ? " has-note" : ""}">
          <td class="time-cell">
            ${escapeHtml(Solver.SLOT_SHORT[s.time] || s.time)}
            ${timeChanged ? `<span class="old-val">${escapeHtml(Solver.SLOT_SHORT[s.original.time] || s.original.time)}</span>` : ""}
          </td>
          <td><span class="class-pill">${escapeHtml(s.className)}</span></td>
          <td>
            ${escapeHtml(s.subject)}
            ${s.isLab ? '<span class="lab-tag">LAB</span>' : ""}
          </td>
          <td>
            ${escapeHtml(s.faculty)}
            ${facultyChanged ? `<span class="old-val">${escapeHtml(s.original.faculty)}</span>` : ""}
          </td>
          <td>
            ${escapeHtml(Solver.formatRoom(s.room))}
            ${roomChanged ? `<span class="old-val">${escapeHtml(Solver.formatRoom(s.original.room))}</span>` : ""}
          </td>
          <td><span class="${badgeClass}">${badgeLabel}</span></td>
        </tr>
      `);

      if (s.note) {
        rowsHtml.push(`
          <tr class="${rowClass} row-note-row">
            <td colspan="6">${escapeHtml(s.note)}</td>
          </tr>
        `);
      }
    }

    timetableBody.innerHTML = rowsHtml.join("");
  }

  function renderResources() {
    const html = Solver.BASE_FREE_RESOURCES.map((res) => {
      const pills = res.freeSlots.map((slot) => {
        const blocked = Solver.isBlocked(res.name, res.type, slot, state.disruptions);
        const busy = state.schedule.some((s) => {
          if (s.time !== slot) return false;
          if (res.type === "faculty") return s.faculty.toLowerCase() === res.name.toLowerCase();
          return s.room.toLowerCase() === res.name.toLowerCase();
        });

        let cls = "slot-pill slot-free";
        let stateText = "Free";
        if (blocked) {
          cls = "slot-pill slot-blocked";
          stateText = "Out";
        } else if (busy) {
          cls = "slot-pill slot-busy";
          stateText = "Assigned";
        }

        return `<span class="${cls}" title="${escapeHtml(stateText)} during ${escapeHtml(Solver.SLOT_SHORT[slot])}">${escapeHtml(Solver.SLOT_SHORT[slot])} · ${stateText}</span>`;
      });

      const typeLabel =
        res.type === "faculty"
          ? "Faculty"
          : res.kind === "lab"
          ? "Lab"
          : "Classroom";

      return `
        <div class="resource-card">
          <div class="resource-top">
            <span class="resource-name">${escapeHtml(res.displayName || Solver.formatFaculty(res.name))}</span>
            <span class="resource-type">${typeLabel}</span>
          </div>
          <div class="slot-pills">${pills.join("")}</div>
        </div>
      `;
    });

    resourceGrid.innerHTML = html.join("");
  }

  function renderResult() {
    if (lastClarification) {
      resultCard.classList.remove("hidden");
      resultTitle.textContent = "Need Clarification";

      const quickBtns = (lastClarification.quick_replies || [])
        .map(
          (q) =>
            `<button type="button" class="chip quick-reply" data-msg="${escapeHtml(q)}">${escapeHtml(q)}</button>`
        )
        .join("");

      resultBody.innerHTML = `
        <div class="alert alert-warn">
          <div class="alert-title">Please clarify before I change anything</div>
          <div>${escapeHtml(lastClarification.clarification_question)}</div>
          ${quickBtns ? `<div class="alert-actions">${quickBtns}</div>` : ""}
        </div>
        ${
          lastClarification.warning
            ? `<div class="alert alert-info">${escapeHtml(lastClarification.warning)}</div>`
            : ""
        }
      `;
      noticeCard.classList.add("hidden");
      return;
    }

    const res = state.lastResult;
    if (!res) {
      resultCard.classList.add("hidden");
      noticeCard.classList.add("hidden");
      return;
    }

    resultCard.classList.remove("hidden");

    if (res.unresolvedAny && !res.items.some((i) => i.outcome !== "unresolved")) {
      resultTitle.textContent = "No Solution Found";
    } else if (res.repairedAny) {
      resultTitle.textContent = "Earlier Fix Repaired";
    } else {
      resultTitle.textContent = "Timetable Updated";
    }

    const blocks = [];

    if (res.warning) {
      blocks.push(`<div class="alert alert-info">${escapeHtml(res.warning)}</div>`);
    }

    if (res.affectedCount === 0) {
      blocks.push(`
        <div class="alert alert-info">
          <div class="alert-title">No classes affected</div>
          <div>${escapeHtml(res.message)}</div>
        </div>
      `);
    } else {
      for (const item of res.items) {
        if (item.outcome === "updated" || item.outcome === "resolved") {
          const altBtns = (item.alternatives || [])
            .map(
              (a) =>
                `<button type="button" class="btn btn-alt swap-alt-btn" data-session="${escapeHtml(item.sessionId)}" data-name="${escapeHtml(a.name)}">Use ${escapeHtml(a.label)} instead</button>`
            )
            .join("");

          blocks.push(`
            <div class="alert alert-ok">
              <div class="alert-title">${escapeHtml(item.className)} ${escapeHtml(item.subject)} (${escapeHtml(Solver.SLOT_SHORT[item.time])}) — Fixed</div>
              <div>${escapeHtml(item.changeType === "faculty" ? Solver.formatFaculty(item.oldValue) : Solver.formatRoom(item.oldValue))} → <strong>${escapeHtml(item.changeType === "faculty" ? Solver.formatFaculty(item.newValue) : Solver.formatRoom(item.newValue))}</strong></div>
              <div>${escapeHtml(item.reason)}</div>
              ${altBtns ? `<div class="alert-actions">${altBtns}</div>` : ""}
            </div>
          `);
        } else if (item.outcome === "repaired") {
          const altBtns = (item.alternatives || [])
            .map(
              (a) =>
                `<button type="button" class="btn btn-alt swap-alt-btn" data-session="${escapeHtml(item.sessionId)}" data-name="${escapeHtml(a.name)}">Use ${escapeHtml(a.label)} instead</button>`
            )
            .join("");

          blocks.push(`
            <div class="alert alert-warn">
              <div class="alert-title">${escapeHtml(item.className)} ${escapeHtml(item.subject)} (${escapeHtml(Solver.SLOT_SHORT[item.time])}) — Repaired</div>
              <div>${escapeHtml(item.reason)}</div>
              ${altBtns ? `<div class="alert-actions">${altBtns}</div>` : ""}
            </div>
          `);
        } else if (item.outcome === "rescheduled") {
          blocks.push(`
            <div class="alert alert-info">
              <div class="alert-title">${escapeHtml(item.className)} ${escapeHtml(item.subject)} — Rescheduled</div>
              <div>Moved from <strong>${escapeHtml(Solver.SLOT_SHORT[item.oldTime])}</strong> to <strong>${escapeHtml(Solver.SLOT_SHORT[item.newTime])}</strong> in <strong>${escapeHtml(Solver.formatRoom(item.newRoom))}</strong> with <strong>${escapeHtml(Solver.formatFaculty(item.newFaculty))}</strong>.</div>
              <div>${escapeHtml(item.reason)}</div>
            </div>
          `);
        } else {
          const opt = item.rescheduleOption;
          blocks.push(`
            <div class="alert alert-bad">
              <div class="alert-title">No solution: ${escapeHtml(item.className)} ${escapeHtml(item.subject)} (${escapeHtml(Solver.SLOT_SHORT[item.time])})</div>
              <div>${escapeHtml(item.reason)}</div>
              ${
                opt
                  ? `<div class="alert-actions">
                       <button type="button" class="btn btn-alt reschedule-btn" data-session="${escapeHtml(item.sessionId)}">
                         Optional move: ${escapeHtml(Solver.SLOT_SHORT[opt.newTime])} · ${escapeHtml(Solver.formatRoom(opt.newRoom))} · ${escapeHtml(Solver.formatFaculty(opt.newFaculty))}
                       </button>
                     </div>`
                  : ""
              }
            </div>
          `);
        }
      }
    }

    resultBody.innerHTML = blocks.join("");

    if (res.notices && res.notices.length > 0) {
      noticeCard.classList.remove("hidden");
      noticeText.textContent = res.notices.join("\n\n---\n\n");
    } else {
      noticeCard.classList.add("hidden");
    }
  }

  function renderHistory() {
    if (!state.disruptions.length) {
      historyCard.classList.add("hidden");
      return;
    }
    historyCard.classList.remove("hidden");
    disruptionList.innerHTML = state.disruptions
      .map((d, idx) => {
        const name =
          d.resource_type === "faculty"
            ? Solver.formatFaculty(d.unavailable_resource)
            : Solver.formatRoom(d.unavailable_resource);
        return `
          <div class="disruption-item">
            <strong>#${idx + 1} · ${escapeHtml(name)} unavailable (${escapeHtml(Solver.formatSlotList(d.affected_slots))})</strong>
            <div class="quote">"${escapeHtml(d.rawMessage)}"</div>
          </div>
        `;
      })
      .join("");
  }

  function renderAll() {
    renderClashBadge();
    renderTimetable();
    renderResources();
    renderResult();
    renderHistory();
    undoBtn.disabled = state.history.length === 0;
  }

  async function handleSubmit(rawText) {
    const text = String(rawText || "").trim();
    if (!text) return;

    submitBtn.disabled = true;
    submitBtn.textContent = "Checking...";

    try {
      const parsed = await Parser.parseMessage(text);
      if (parsed.is_ambiguous) {
        lastClarification = parsed;
        renderAll();
        return;
      }

      lastClarification = null;
      const { nextState, result } = Solver.applyDisruption(state, parsed, text);
      result.parserSource = parsed.source;
      if (parsed.warning) result.warning = parsed.warning;
      state = nextState;
      messageInput.value = "";
      renderAll();
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "Fix Timetable";
    }
  }

  // Events
  disruptionForm.addEventListener("submit", (e) => {
    e.preventDefault();
    handleSubmit(messageInput.value);
  });

  messageInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(messageInput.value);
    }
  });

  exampleChips.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-msg]");
    if (!btn) return;
    messageInput.value = btn.getAttribute("data-msg");
    messageInput.focus();
  });

  resultBody.addEventListener("click", (e) => {
    const quick = e.target.closest(".quick-reply");
    if (quick) {
      const msg = quick.getAttribute("data-msg");
      messageInput.value = msg;
      handleSubmit(msg);
      return;
    }

    const swap = e.target.closest(".swap-alt-btn");
    if (swap) {
      const sid = swap.getAttribute("data-session");
      const newName = swap.getAttribute("data-name");
      state = Solver.swapAlternative(state, sid, newName);
      renderAll();
      return;
    }

    const resched = e.target.closest(".reschedule-btn");
    if (resched) {
      const sid = resched.getAttribute("data-session");
      state = Solver.applyReschedule(state, sid);
      renderAll();
    }
  });

  copyNoticeBtn.addEventListener("click", async () => {
    const text = noticeText.textContent;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    copyNoticeBtn.textContent = "Copied!";
    setTimeout(() => {
      copyNoticeBtn.textContent = "Copy Notice";
    }, 1500);
  });

  undoBtn.addEventListener("click", () => {
    lastClarification = null;
    state = Solver.undo(state);
    renderAll();
  });

  resetBtn.addEventListener("click", () => {
    lastClarification = null;
    state = Solver.createInitialState();
    messageInput.value = "";
    renderAll();
  });

  // Init
  renderAll();
})();
