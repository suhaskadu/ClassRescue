(function () {
  "use strict";

  const TIME_SLOTS = ["10-11", "11-12", "12-1"];

  const SLOT_LABELS = {
    "10-11": "10:00 AM – 11:00 AM",
    "11-12": "11:00 AM – 12:00 PM",
    "12-1": "12:00 PM – 1:00 PM",
  };

  const SLOT_SHORT = {
    "10-11": "10–11",
    "11-12": "11–12",
    "12-1": "12–1",
  };

  // Exact sample timetable from AIgnite 2026 Problem Statement (page 3)
  const INITIAL_SCHEDULE = [
    {
      id: "s1",
      time: "10-11",
      className: "SY-A",
      subject: "DSA",
      faculty: "Patil",
      room: "301",
      isLab: false,
      status: "normal",
      original: null,
      note: "",
      alternatives: [],
      rescheduleOption: null,
    },
    {
      id: "s2",
      time: "11-12",
      className: "SY-A",
      subject: "DBMS Lab",
      faculty: "Kulkarni",
      room: "Lab 2",
      isLab: true,
      status: "normal",
      original: null,
      note: "",
      alternatives: [],
      rescheduleOption: null,
    },
    {
      id: "s3",
      time: "11-12",
      className: "SY-B",
      subject: "DSA",
      faculty: "Patil",
      room: "302",
      isLab: false,
      status: "normal",
      original: null,
      note: "",
      alternatives: [],
      rescheduleOption: null,
    },
    {
      id: "s4",
      time: "12-1",
      className: "SY-B",
      subject: "Maths",
      faculty: "Joshi",
      room: "302",
      isLab: false,
      status: "normal",
      original: null,
      note: "",
      alternatives: [],
      rescheduleOption: null,
    },
  ];

  // Exact free period registry from AIgnite 2026 Problem Statement (page 3)
  // A teacher or room is free ONLY during the periods listed here.
  const BASE_FREE_RESOURCES = [
    {
      name: "Joshi",
      type: "faculty",
      kind: "faculty",
      freeSlots: ["10-11", "11-12"],
      freeLabel: "10–12",
    },
    {
      name: "Deshmukh",
      type: "faculty",
      kind: "faculty",
      freeSlots: ["11-12", "12-1"],
      freeLabel: "11–1",
    },
    {
      name: "Kulkarni",
      type: "faculty",
      kind: "faculty",
      freeSlots: ["12-1"],
      freeLabel: "12–1",
    },
    {
      name: "303",
      displayName: "Room 303",
      type: "room",
      kind: "classroom",
      freeSlots: ["10-11", "11-12", "12-1"],
      freeLabel: "10–1",
    },
    {
      name: "Lab 1",
      displayName: "Lab 1",
      type: "room",
      kind: "lab",
      freeSlots: ["12-1"],
      freeLabel: "12–1",
    },
  ];

  const ALL_FACULTY = ["Patil", "Kulkarni", "Joshi", "Deshmukh"];
  const ALL_ROOMS = ["301", "302", "303", "Lab 1", "Lab 2"];

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function isLabName(name) {
    return /lab/i.test(String(name || ""));
  }

  function formatRoom(room) {
    if (!room) return "";
    return isLabName(room) ? room : "Room " + room;
  }

  function formatFaculty(name) {
    if (!name) return "";
    return "Prof. " + name;
  }

  function formatSlotList(slots) {
    return slots.map((s) => SLOT_SHORT[s] || s).join(", ");
  }

  function createInitialState() {
    return {
      schedule: clone(INITIAL_SCHEDULE),
      disruptions: [],
      history: [],
      lastResult: null,
    };
  }

  // Check if a resource is blocked by any active disruption in the given slot
  function isBlocked(entityName, resourceType, slot, disruptions) {
    const target = entityName.toLowerCase();
    return disruptions.some(
      (d) =>
        d.resource_type === resourceType &&
        d.unavailable_resource.toLowerCase() === target &&
        d.affected_slots.includes(slot)
    );
  }

  // Independent deterministic clash validator (never relies on AI)
  function validateTimetable(schedule, disruptions) {
    const clashes = [];
    const activeDisruptions = disruptions || [];

    for (const slot of TIME_SLOTS) {
      const inSlot = schedule.filter((s) => s.time === slot);

      // 1. One teacher has two classes
      const byFaculty = new Map();
      // 2. One class has two lectures
      const byClass = new Map();
      // 3. One room has two classes
      const byRoom = new Map();

      for (const s of inSlot) {
        if (!byFaculty.has(s.faculty)) byFaculty.set(s.faculty, []);
        byFaculty.get(s.faculty).push(s);

        if (!byClass.has(s.className)) byClass.set(s.className, []);
        byClass.get(s.className).push(s);

        if (!byRoom.has(s.room)) byRoom.set(s.room, []);
        byRoom.get(s.room).push(s);

        // Lab constraint check
        if (s.isLab && !isLabName(s.room)) {
          clashes.push({
            type: "room_type",
            slot,
            message: `${s.className} ${s.subject} (${SLOT_SHORT[slot]}) is a lab session assigned to non-lab ${formatRoom(s.room)}.`,
          });
        }
      }

      for (const [faculty, list] of byFaculty.entries()) {
        if (list.length > 1) {
          clashes.push({
            type: "faculty",
            slot,
            message: `Teacher clash: ${formatFaculty(faculty)} has ${list.length} classes at ${SLOT_SHORT[slot]} (${list.map((x) => `${x.className} ${x.subject}`).join(", ")}).`,
          });
        }
      }

      for (const [cls, list] of byClass.entries()) {
        if (list.length > 1) {
          clashes.push({
            type: "class",
            slot,
            message: `Class clash: ${cls} has ${list.length} lectures at ${SLOT_SHORT[slot]} (${list.map((x) => x.subject).join(", ")}).`,
          });
        }
      }

      for (const [room, list] of byRoom.entries()) {
        if (list.length > 1) {
          clashes.push({
            type: "room",
            slot,
            message: `Room clash: ${formatRoom(room)} has ${list.length} classes at ${SLOT_SHORT[slot]} (${list.map((x) => `${x.className} ${x.subject}`).join(", ")}).`,
          });
        }
      }
    }

    // Track remaining unresolved slots separately (not a double-booking clash, just unfixed)
    const unresolved = schedule.filter((s) => {
      if (s.status === "unresolved") return true;
      return (
        isBlocked(s.faculty, "faculty", s.time, activeDisruptions) ||
        isBlocked(s.room, "room", s.time, activeDisruptions)
      );
    });

    return {
      isClashFree: clashes.length === 0,
      clashes,
      unresolvedCount: unresolved.length,
    };
  }

  // Compute live availability of every base free resource for a given schedule + disruptions
  function getAvailableCandidates(slot, resourceType, requireLab, schedule, disruptions, excludeSessionId) {
    const busyInSlot = schedule.filter(
      (s) => s.time === slot && s.id !== excludeSessionId
    );
    const busyFaculty = new Set(busyInSlot.map((s) => s.faculty.toLowerCase()));
    const busyRooms = new Set(busyInSlot.map((s) => s.room.toLowerCase()));

    const pool = BASE_FREE_RESOURCES.filter((r) => {
      if (r.type !== resourceType) return false;
      if (!r.freeSlots.includes(slot)) return false;
      if (requireLab && r.kind !== "lab") return false;
      if (isBlocked(r.name, resourceType, slot, disruptions)) return false;
      if (resourceType === "faculty" && busyFaculty.has(r.name.toLowerCase())) return false;
      if (resourceType === "room" && busyRooms.has(r.name.toLowerCase())) return false;
      return true;
    });

    // Deterministic sort: prefer least-loaded resource so busy teachers stay available for later slots
    if (resourceType === "faculty") {
      pool.sort((a, b) => {
        const loadA = schedule.filter((s) => s.faculty === a.name && s.id !== excludeSessionId).length;
        const loadB = schedule.filter((s) => s.faculty === b.name && s.id !== excludeSessionId).length;
        if (loadA !== loadB) return loadA - loadB;
        return a.name.localeCompare(b.name);
      });
    } else {
      // For non-lab rooms, prefer classrooms over labs to save labs for lab sessions
      pool.sort((a, b) => {
        if (!requireLab && a.kind !== b.kind) {
          return a.kind === "classroom" ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
    }

    return pool;
  }

  // Check if an unresolvable session can be moved to a different time slot with zero clashes
  function findRescheduleOption(session, schedule, disruptions) {
    for (const targetSlot of TIME_SLOTS) {
      if (targetSlot === session.time) continue;

      const inTargetSlot = schedule.filter((s) => s.time === targetSlot && s.id !== session.id);

      // Class must be free in target slot
      if (inTargetSlot.some((s) => s.className === session.className)) continue;

      // Determine faculty for target slot: prefer keeping current faculty if free & not blocked
      let chosenFaculty = null;
      let facultyReason = "";
      const currentFacultyBusy = inTargetSlot.some((s) => s.faculty === session.faculty);
      const currentFacultyBlocked = isBlocked(session.faculty, "faculty", targetSlot, disruptions);
      const currentFacultyListedFree = BASE_FREE_RESOURCES.some(
        (r) => r.type === "faculty" && r.name === session.faculty && r.freeSlots.includes(targetSlot)
      );

      if (!currentFacultyBusy && !currentFacultyBlocked && currentFacultyListedFree) {
        chosenFaculty = session.faculty;
        facultyReason = `${formatFaculty(session.faculty)} is free ${SLOT_SHORT[targetSlot]}`;
      } else {
        const altFac = getAvailableCandidates(
          targetSlot,
          "faculty",
          false,
          schedule,
          disruptions,
          session.id
        );
        if (altFac.length > 0) {
          chosenFaculty = altFac[0].name;
          facultyReason = `${formatFaculty(chosenFaculty)} is free ${altFac[0].freeLabel}`;
        }
      }
      if (!chosenFaculty) continue;

      // Determine room for target slot: must match lab requirement
      let chosenRoom = null;
      let roomReason = "";
      const currentRoomBusy = inTargetSlot.some((s) => s.room === session.room);
      const currentRoomBlocked = isBlocked(session.room, "room", targetSlot, disruptions);
      const currentRoomListedFree = BASE_FREE_RESOURCES.some(
        (r) => r.type === "room" && r.name === session.room && r.freeSlots.includes(targetSlot)
      );
      const currentRoomTypeOk = !session.isLab || isLabName(session.room);

      if (!currentRoomBusy && !currentRoomBlocked && currentRoomListedFree && currentRoomTypeOk) {
        chosenRoom = session.room;
        roomReason = `${formatRoom(session.room)} is free ${SLOT_SHORT[targetSlot]}`;
      } else {
        const altRooms = getAvailableCandidates(
          targetSlot,
          "room",
          session.isLab,
          schedule,
          disruptions,
          session.id
        );
        if (altRooms.length > 0) {
          chosenRoom = altRooms[0].name;
          roomReason = `${formatRoom(chosenRoom)} is free ${altRooms[0].freeLabel}`;
        }
      }
      if (!chosenRoom) continue;

      // Verify candidate schedule passes independent clash check
      const trial = clone(schedule);
      const row = trial.find((s) => s.id === session.id);
      row.time = targetSlot;
      row.faculty = chosenFaculty;
      row.room = chosenRoom;
      row.status = "rescheduled";

      const check = validateTimetable(trial, disruptions);
      if (check.isClashFree) {
        return {
          sessionId: session.id,
          newTime: targetSlot,
          newFaculty: chosenFaculty,
          newRoom: chosenRoom,
          reason: `${session.className} has no class at ${SLOT_SHORT[targetSlot]}, ${facultyReason}, and ${roomReason}.`,
        };
      }
    }
    return null;
  }

  // Format a short WhatsApp/class-group-ready notice for a single session change
  function buildNotice(item) {
    if (item.outcome === "updated" || item.outcome === "resolved" || item.outcome === "repaired") {
      const lines = [
        "ATTENTION: Class Update",
        `• Class: ${item.className} — ${item.subject}`,
        `• Time: ${SLOT_LABELS[item.time] || item.time}`,
      ];
      if (item.changeType === "faculty") {
        lines.push(`• Room: ${formatRoom(item.room)}`);
        lines.push(
          `• Substitute Faculty: ${formatFaculty(item.newValue)} (replacing ${formatFaculty(item.oldValue)})`
        );
      } else {
        lines.push(`• Faculty: ${formatFaculty(item.faculty)}`);
        lines.push(
          `• New Room: ${formatRoom(item.newValue)} (shifted from ${formatRoom(item.oldValue)})`
        );
      }
      lines.push("Please arrive on time.");
      return lines.join("\n");
    }

    if (item.outcome === "rescheduled") {
      return [
        "ATTENTION: Class Rescheduled",
        `• Class: ${item.className} — ${item.subject}`,
        `• New Time: ${SLOT_LABELS[item.newTime]} (moved from ${SLOT_LABELS[item.oldTime]})`,
        `• Faculty: ${formatFaculty(item.newFaculty)}`,
        `• Room: ${formatRoom(item.newRoom)}`,
        "Please be on time for the new slot.",
      ].join("\n");
    }

    // Unresolved / no solution
    const lines = [
      "ATTENTION: Class Hold Notice",
      `• Class: ${item.className} — ${item.subject}`,
      `• Time: ${SLOT_LABELS[item.time] || item.time}`,
      `• Status: No replacement ${item.changeType === "room" ? "room/lab" : "faculty"} is currently available.`,
      "Please wait for further updates from the coordinator.",
    ];
    return lines.join("\n");
  }

  // Explain why no same-slot candidate worked
  function explainNoSolution(session, resourceType, schedule, disruptions) {
    const slotLabel = SLOT_SHORT[session.time];
    const parts = [];

    if (resourceType === "room" && session.isLab) {
      const labsInPool = BASE_FREE_RESOURCES.filter((r) => r.type === "room" && r.kind === "lab");
      const freeNonLabs = getAvailableCandidates(
        session.time,
        "room",
        false,
        schedule,
        disruptions,
        session.id
      );

      for (const lab of labsInPool) {
        if (isBlocked(lab.name, "room", session.time, disruptions)) {
          parts.push(`${lab.displayName} is marked unavailable`);
        } else if (!lab.freeSlots.includes(session.time)) {
          parts.push(`${lab.displayName} is only free ${lab.freeLabel}`);
        } else {
          parts.push(`${lab.displayName} is already occupied at ${slotLabel}`);
        }
      }
      if (freeNonLabs.length > 0) {
        parts.push(
          `${freeNonLabs.map((r) => r.displayName || formatRoom(r.name)).join(", ")} is a regular classroom, not a lab`
        );
      }
      return `No solution available for ${session.className} ${session.subject} (${slotLabel}) because no lab is free during ${slotLabel}. ${parts.join("; ")}.`;
    }

    if (resourceType === "room") {
      const roomsInPool = BASE_FREE_RESOURCES.filter((r) => r.type === "room");
      for (const r of roomsInPool) {
        if (isBlocked(r.name, "room", session.time, disruptions)) {
          parts.push(`${r.displayName} is unavailable`);
        } else if (!r.freeSlots.includes(session.time)) {
          parts.push(`${r.displayName} is only free ${r.freeLabel}`);
        } else {
          parts.push(`${r.displayName} is already occupied`);
        }
      }
      return `No solution available for ${session.className} ${session.subject} (${slotLabel}) because no free room is available during ${slotLabel}. ${parts.join("; ")}.`;
    }

    // Faculty
    const facInPool = BASE_FREE_RESOURCES.filter((r) => r.type === "faculty");
    for (const f of facInPool) {
      if (isBlocked(f.name, "faculty", session.time, disruptions)) {
        parts.push(`${formatFaculty(f.name)} is unavailable`);
      } else if (!f.freeSlots.includes(session.time)) {
        parts.push(`${formatFaculty(f.name)} is only free ${f.freeLabel}`);
      } else {
        parts.push(`${formatFaculty(f.name)} is already teaching another class at ${slotLabel}`);
      }
    }
    return `No solution available for ${session.className} ${session.subject} (${slotLabel}) because no free teacher is available during ${slotLabel}. ${parts.join("; ")}.`;
  }

  // Main deterministic solver: starts from the CURRENT state (stateful chaining)
  function applyDisruption(currentState, parsed, rawMessage) {
    const nextSchedule = clone(currentState.schedule);
    const nextDisruptions = clone(currentState.disruptions);

    const newDisruption = {
      id: "d" + Date.now(),
      rawMessage,
      unavailable_resource: parsed.unavailable_resource,
      resource_type: parsed.resource_type,
      affected_slots: parsed.affected_slots.slice(),
    };
    nextDisruptions.push(newDisruption);

    // Find affected sessions in the CURRENT (already-updated) timetable
    const affected = nextSchedule.filter((s) => {
      if (!parsed.affected_slots.includes(s.time)) return false;
      if (parsed.resource_type === "faculty") {
        return s.faculty.toLowerCase() === parsed.unavailable_resource.toLowerCase();
      }
      return s.room.toLowerCase() === parsed.unavailable_resource.toLowerCase();
    });

    const summary = {
      disruption: newDisruption,
      affectedCount: affected.length,
      items: [],
      notices: [],
      repairedAny: false,
      unresolvedAny: false,
      clashReport: null,
      message: "",
    };

    if (affected.length === 0) {
      summary.clashReport = validateTimetable(nextSchedule, nextDisruptions);
      summary.message = `${parsed.resource_type === "faculty" ? formatFaculty(parsed.unavailable_resource) : formatRoom(parsed.unavailable_resource)} has no scheduled classes during ${formatSlotList(parsed.affected_slots)}. The timetable remains unchanged and clash-free.`;
      return {
        nextState: {
          schedule: nextSchedule,
          disruptions: nextDisruptions,
          history: [
            ...currentState.history,
            {
              schedule: clone(currentState.schedule),
              disruptions: clone(currentState.disruptions),
              lastResult: clone(currentState.lastResult),
            },
          ],
          lastResult: summary,
        },
        result: summary,
      };
    }

    for (const session of affected) {
      const wasEarlierFix =
        session.status === "updated" ||
        session.status === "repaired" ||
        session.status === "rescheduled";
      const oldValue =
        parsed.resource_type === "faculty" ? session.faculty : session.room;

      if (!session.original) {
        session.original = {
          time: session.time,
          faculty: session.faculty,
          room: session.room,
        };
      }

      const candidates = getAvailableCandidates(
        session.time,
        parsed.resource_type,
        parsed.resource_type === "room" && session.isLab,
        nextSchedule,
        nextDisruptions,
        session.id
      );

      let chosen = null;
      let trialValid = false;

      for (const candidate of candidates) {
        const trial = clone(nextSchedule);
        const row = trial.find((x) => x.id === session.id);
        if (parsed.resource_type === "faculty") {
          row.faculty = candidate.name;
        } else {
          row.room = candidate.name;
        }
        const check = validateTimetable(trial, nextDisruptions);
        if (check.isClashFree) {
          chosen = candidate;
          trialValid = true;
          break;
        }
      }

      if (chosen && trialValid) {
        const otherAlts = candidates
          .filter((c) => c.name !== chosen.name)
          .map((c) => ({
            type: parsed.resource_type,
            name: c.name,
            label:
              parsed.resource_type === "faculty"
                ? formatFaculty(c.name)
                : formatRoom(c.name),
            reason: `${c.type === "faculty" ? formatFaculty(c.name) : formatRoom(c.name)} is free ${c.freeLabel} and has no clash at ${SLOT_SHORT[session.time]}.`,
          }));

        if (parsed.resource_type === "faculty") {
          session.faculty = chosen.name;
        } else {
          session.room = chosen.name;
        }

        const outcome = wasEarlierFix ? "repaired" : "updated";
        if (wasEarlierFix) summary.repairedAny = true;

        const baseReason =
          parsed.resource_type === "faculty"
            ? `${formatFaculty(chosen.name)} is free from ${chosen.freeLabel} and has no other class at ${SLOT_SHORT[session.time]}.`
            : `${formatRoom(chosen.name)} is free from ${chosen.freeLabel}${session.isLab ? " and is a lab room" : ""} with no clash at ${SLOT_SHORT[session.time]}.`;

        const reason = wasEarlierFix
          ? `Earlier fix invalidated: ${parsed.resource_type === "faculty" ? formatFaculty(oldValue) : formatRoom(oldValue)} was previously reassigned to cover this class and is now unavailable. Repaired with ${parsed.resource_type === "faculty" ? formatFaculty(chosen.name) : formatRoom(chosen.name)} — ${baseReason}`
          : baseReason;

        session.status = outcome;
        session.note = reason;
        session.alternatives = otherAlts;
        session.rescheduleOption = null;

        const item = {
          sessionId: session.id,
          outcome,
          wasEarlierFix,
          changeType: parsed.resource_type,
          time: session.time,
          className: session.className,
          subject: session.subject,
          faculty: session.faculty,
          room: session.room,
          oldValue,
          newValue: chosen.name,
          reason,
          alternatives: otherAlts,
          rescheduleOption: null,
        };
        summary.items.push(item);
        summary.notices.push(buildNotice(item));
      } else {
        // Hallucination safeguard: NEVER invent a teacher or room
        summary.unresolvedAny = true;
        const why = explainNoSolution(
          session,
          parsed.resource_type,
          nextSchedule,
          nextDisruptions
        );
        const reason = wasEarlierFix
          ? `Earlier fix invalidated (${parsed.resource_type === "faculty" ? formatFaculty(oldValue) : formatRoom(oldValue)} is now unavailable). ${why}`
          : why;

        const rescheduleOpt = findRescheduleOption(
          session,
          nextSchedule,
          nextDisruptions
        );

        session.status = "unresolved";
        session.note = reason;
        session.alternatives = [];
        session.rescheduleOption = rescheduleOpt;

        const item = {
          sessionId: session.id,
          outcome: "unresolved",
          wasEarlierFix,
          changeType: parsed.resource_type,
          time: session.time,
          className: session.className,
          subject: session.subject,
          faculty: session.faculty,
          room: session.room,
          oldValue,
          newValue: null,
          reason,
          alternatives: [],
          rescheduleOption: rescheduleOpt,
        };
        summary.items.push(item);
        summary.notices.push(buildNotice(item));
      }
    }

    summary.clashReport = validateTimetable(nextSchedule, nextDisruptions);

    return {
      nextState: {
        schedule: nextSchedule,
        disruptions: nextDisruptions,
        history: [
          ...currentState.history,
          {
            schedule: clone(currentState.schedule),
            disruptions: clone(currentState.disruptions),
            lastResult: clone(currentState.lastResult),
          },
        ],
        lastResult: summary,
      },
      result: summary,
    };
  }

  // Allow user to switch a resolved class to another verified free alternative
  function swapAlternative(currentState, sessionId, newName) {
    const nextSchedule = clone(currentState.schedule);
    const session = nextSchedule.find((s) => s.id === sessionId);
    if (!session) return currentState;

    const alt = (session.alternatives || []).find((a) => a.name === newName);
    if (!alt) return currentState;

    const previousName = alt.type === "faculty" ? session.faculty : session.room;
    const oldAltList = session.alternatives.filter((a) => a.name !== newName);

    // Put previous choice back into alternatives if not blocked
    if (!isBlocked(previousName, alt.type, session.time, currentState.disruptions)) {
      const base = BASE_FREE_RESOURCES.find((r) => r.name === previousName);
      oldAltList.push({
        type: alt.type,
        name: previousName,
        label: alt.type === "faculty" ? formatFaculty(previousName) : formatRoom(previousName),
        reason: base
          ? `${alt.type === "faculty" ? formatFaculty(previousName) : formatRoom(previousName)} is free ${base.freeLabel} and has no clash at ${SLOT_SHORT[session.time]}.`
          : `Available at ${SLOT_SHORT[session.time]}.`,
      });
    }

    if (alt.type === "faculty") {
      session.faculty = newName;
    } else {
      session.room = newName;
    }

    const check = validateTimetable(nextSchedule, currentState.disruptions);
    if (!check.isClashFree) {
      return currentState;
    }

    session.note = alt.reason;
    session.alternatives = oldAltList;

    const nextLast = clone(currentState.lastResult);
    if (nextLast && nextLast.items) {
      const idx = nextLast.items.findIndex((x) => x.sessionId === sessionId);
      if (idx >= 0) {
        const item = nextLast.items[idx];
        item.newValue = newName;
        item.faculty = session.faculty;
        item.room = session.room;
        item.reason = alt.reason;
        item.alternatives = oldAltList;
        nextLast.notices[idx] = buildNotice(item);
      }
      nextLast.clashReport = check;
    }

    return {
      schedule: nextSchedule,
      disruptions: clone(currentState.disruptions),
      history: [
        ...currentState.history,
        {
          schedule: clone(currentState.schedule),
          disruptions: clone(currentState.disruptions),
          lastResult: clone(currentState.lastResult),
        },
      ],
      lastResult: nextLast,
    };
  }

  // Apply a verified reschedule option (e.g., move SY-A DBMS Lab 11-12 -> 12-1 in Lab 1)
  function applyReschedule(currentState, sessionId) {
    const nextSchedule = clone(currentState.schedule);
    const session = nextSchedule.find((s) => s.id === sessionId);
    if (!session || !session.rescheduleOption) return currentState;

    const opt = session.rescheduleOption;
    const oldTime = session.time;
    const oldFaculty = session.faculty;
    const oldRoom = session.room;

    if (!session.original) {
      session.original = { time: oldTime, faculty: oldFaculty, room: oldRoom };
    }

    session.time = opt.newTime;
    session.faculty = opt.newFaculty;
    session.room = opt.newRoom;
    session.status = "rescheduled";
    session.note = `Rescheduled from ${SLOT_SHORT[oldTime]} to ${SLOT_SHORT[opt.newTime]}. ${opt.reason}`;
    session.rescheduleOption = null;

    const check = validateTimetable(nextSchedule, currentState.disruptions);
    if (!check.isClashFree) return currentState;

    const item = {
      sessionId: session.id,
      outcome: "rescheduled",
      changeType: "reschedule",
      oldTime,
      newTime: opt.newTime,
      time: opt.newTime,
      className: session.className,
      subject: session.subject,
      newFaculty: opt.newFaculty,
      newRoom: opt.newRoom,
      reason: session.note,
      alternatives: [],
      rescheduleOption: null,
    };

    const nextLast = clone(currentState.lastResult);
    if (nextLast && nextLast.items) {
      const idx = nextLast.items.findIndex((x) => x.sessionId === sessionId);
      if (idx >= 0) {
        nextLast.items[idx] = item;
        nextLast.notices[idx] = buildNotice(item);
      }
      nextLast.unresolvedAny = nextSchedule.some((s) => s.status === "unresolved");
      nextLast.clashReport = check;
    }

    return {
      schedule: nextSchedule,
      disruptions: clone(currentState.disruptions),
      history: [
        ...currentState.history,
        {
          schedule: clone(currentState.schedule),
          disruptions: clone(currentState.disruptions),
          lastResult: clone(currentState.lastResult),
        },
      ],
      lastResult: nextLast,
    };
  }

  function undo(currentState) {
    if (!currentState.history.length) return currentState;
    const history = clone(currentState.history);
    const prev = history.pop();
    return {
      schedule: prev.schedule,
      disruptions: prev.disruptions,
      history,
      lastResult: prev.lastResult,
    };
  }

  window.ClassRescueSolver = {
    TIME_SLOTS,
    SLOT_LABELS,
    SLOT_SHORT,
    INITIAL_SCHEDULE,
    BASE_FREE_RESOURCES,
    ALL_FACULTY,
    ALL_ROOMS,
    isLabName,
    formatRoom,
    formatFaculty,
    formatSlotList,
    createInitialState,
    isBlocked,
    validateTimetable,
    getAvailableCandidates,
    applyDisruption,
    swapAlternative,
    applyReschedule,
    undo,
  };
})();
