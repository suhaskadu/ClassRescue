(function () {
  "use strict";

  const { ALL_FACULTY, ALL_ROOMS, TIME_SLOTS } = window.ClassRescueSolver;

  // Map clock hour (10, 11, 12, 1/13) to canonical index
  function normalizeHour(raw) {
    const n = parseInt(raw, 10);
    if (n === 10) return 10;
    if (n === 11) return 11;
    if (n === 12) return 12;
    if (n === 1 || n === 13) return 13;
    return null;
  }

  function slotsBetween(startHour, endHour) {
    const out = [];
    if (startHour <= 10 && endHour >= 11) out.push("10-11");
    if (startHour <= 11 && endHour >= 12) out.push("11-12");
    if (startHour <= 12 && endHour >= 13) out.push("12-1");
    return out;
  }

  function extractEntity(text) {
    const lower = text.toLowerCase();

    // Check faculty names first (whole word match)
    const matchedFaculty = ALL_FACULTY.filter((name) =>
      new RegExp("\\b" + name.toLowerCase() + "\\b", "i").test(lower)
    );

    // Check labs ("lab 1", "lab1", "lab 2", "lab2")
    const matchedRooms = [];
    for (const room of ALL_ROOMS) {
      if (/^lab/i.test(room)) {
        const num = room.replace(/\D+/g, "");
        if (new RegExp("\\blab\\s*" + num + "\\b", "i").test(lower)) {
          matchedRooms.push(room);
        }
      } else {
        if (new RegExp("\\b(?:room\\s*)?" + room + "\\b", "i").test(lower)) {
          // Avoid confusing room 301/302/303 with numbers inside times
          matchedRooms.push(room);
        }
      }
    }

    const totalMatches = matchedFaculty.length + matchedRooms.length;
    if (totalMatches === 1) {
      if (matchedFaculty.length === 1) {
        return { entity: matchedFaculty[0], type: "faculty", ambiguity: null };
      }
      return { entity: matchedRooms[0], type: "room", ambiguity: null };
    }

    if (totalMatches > 1) {
      const names = [...matchedFaculty, ...matchedRooms.map((r) => (/lab/i.test(r) ? r : "Room " + r))];
      return {
        entity: null,
        type: null,
        ambiguity: {
          question: `I spotted more than one resource (${names.join(", ")}). Please report one disruption at a time so I can keep each fix clear.`,
          quickReplies: names.map((n) => `${n} unavailable today`),
        },
      };
    }

    // Check for generic mentions ("lab", "room", "sir", "teacher", "faculty", "prof")
    if (/\blab\b/i.test(lower)) {
      return {
        entity: null,
        type: "room",
        ambiguity: {
          question: "Which lab is unavailable (Lab 1 or Lab 2), and for which time slots?",
          quickReplies: ["Lab 2 PCs are down today", "Lab 1 is down at 12-1"],
        },
      };
    }

    if (/\b(?:room|classroom)\b/i.test(lower)) {
      return {
        entity: null,
        type: "room",
        ambiguity: {
          question: "Which room is unavailable (Room 301, 302, or 303), and for which time?",
          quickReplies: ["Room 302 unavailable 11-12", "Room 301 unavailable 10-11"],
        },
      };
    }

    // Unknown named teacher pattern like "Sharma sir is on leave"
    const unknownProf = lower.match(/\b(?:prof\.?|mr\.?|mrs\.?|ms\.?|dr\.?)?\s*([a-z]{3,})\s+(?:sir|madam|ma'am|mam)\b/i);
    if (unknownProf && !["the", "our", "one", "some", "any", "this", "that"].includes(unknownProf[1].toLowerCase())) {
      const name = unknownProf[1].charAt(0).toUpperCase() + unknownProf[1].slice(1);
      return {
        entity: null,
        type: "faculty",
        ambiguity: {
          question: `"${name}" isn't in today's timetable. Known faculty are: ${ALL_FACULTY.join(", ")}. Who did you mean?`,
          quickReplies: ALL_FACULTY.map((f) => `${f} sir is on leave after 11`),
        },
      };
    }

    if (/\b(?:sir|madam|ma'am|mam|teacher|faculty|prof|professor)\b/i.test(lower)) {
      return {
        entity: null,
        type: "faculty",
        ambiguity: {
          question: `Which teacher is unavailable, and from what time? (Available list: ${ALL_FACULTY.join(", ")})`,
          quickReplies: [
            "Patil sir is on leave after 11",
            "Kulkarni sir is on leave today",
            "Joshi sir is on leave today",
          ],
        },
      };
    }

    return {
      entity: null,
      type: null,
      ambiguity: {
        question:
          "I couldn't tell who or what is unavailable. Please mention a teacher (Patil, Kulkarni, Joshi, Deshmukh) or a room/lab (301, 302, 303, Lab 1, Lab 2) and the time.",
        quickReplies: [
          "Patil sir is on leave after 11",
          "Lab 2 PCs are down today",
          "Room 302 needed from 11 to 12",
        ],
      },
    };
  }

  function extractSlots(text) {
    const lower = text.toLowerCase();
    // Strip room numbers so "302" never gets read as a time
    const cleaned = lower
      .replace(/\blab\s*[12]\b/g, " ")
      .replace(/\broom\s*30[123]\b/g, " ")
      .replace(/\b30[123]\b/g, " ");

    // Explicit range: "10-12", "10 to 12", "11–1", "11:00 to 12:00", "11am - 1pm"
    const rangeMatch = cleaned.match(
      /\b(10|11|12|1|13)(?::00)?\s*(?:am|pm)?\s*(?:-|–|—|to|till|until)\s*(10|11|12|1|13)(?::00)?\s*(?:am|pm)?\b/
    );
    if (rangeMatch) {
      const start = normalizeHour(rangeMatch[1]);
      const end = normalizeHour(rangeMatch[2]);
      if (start !== null && end !== null && start < end) {
        const slots = slotsBetween(start, end);
        if (slots.length) return slots;
      }
    }

    // "after 11", "post 11", "from 11", "11 onwards", "starting 11", "since 11"
    const afterMatch = cleaned.match(
      /\b(?:after|post|from|since|starting(?:\s+at)?|onwards\s+from)\s*(10|11|12|1|13)(?::00)?\s*(?:am|pm)?\b/
    );
    if (afterMatch) {
      const start = normalizeHour(afterMatch[1]);
      if (start === 10) return ["10-11", "11-12", "12-1"];
      if (start === 11) return ["11-12", "12-1"];
      if (start === 12) return ["12-1"];
      if (start === 13) return [];
    }

    const onwardsMatch = cleaned.match(
      /\b(10|11|12|1|13)(?::00)?\s*(?:am|pm)?\s*(?:onwards?|onward|and\s+after)\b/
    );
    if (onwardsMatch) {
      const start = normalizeHour(onwardsMatch[1]);
      if (start === 10) return ["10-11", "11-12", "12-1"];
      if (start === 11) return ["11-12", "12-1"];
      if (start === 12) return ["12-1"];
      if (start === 13) return [];
    }

    // "before 12", "until 12", "till 12", "upto 12"
    const beforeMatch = cleaned.match(
      /\b(?:before|until|till|up\s*to|upto|by)\s*(10|11|12|1|13)(?::00)?\s*(?:am|pm)?\b/
    );
    if (beforeMatch) {
      const end = normalizeHour(beforeMatch[1]);
      if (end === 11) return ["10-11"];
      if (end === 12) return ["10-11", "11-12"];
      if (end === 13) return ["10-11", "11-12", "12-1"];
      if (end === 10) return [];
    }

    // Period words
    if (/\b(?:first|1st)\s*(?:period|slot|lecture|class)\b/.test(cleaned)) return ["10-11"];
    if (/\b(?:second|2nd)\s*(?:period|slot|lecture|class)\b/.test(cleaned)) return ["11-12"];
    if (/\b(?:third|3rd|last)\s*(?:period|slot|lecture|class)\b/.test(cleaned)) return ["12-1"];

    // All-day phrases
    if (
      /\b(?:all\s*day|full\s*day|whole\s*day|entire\s*day|today|for\s*the\s*day|rest\s*of\s*(?:the\s*)?day|out\s*today|down\s*today|not\s*available\s*today|won't\s*come\s*today|not\s*coming\s*today)\b/.test(
        cleaned
      )
    ) {
      return TIME_SLOTS.slice();
    }

    // Single clock hour like "at 11", "11 am", "12 pm", "10:00"
    const singleMatch = cleaned.match(
      /\b(?:at\s+|for\s+|during\s+|in\s+the\s+)?(10|11|12)(?::00)?\s*(?:am|pm)?\b/
    );
    if (singleMatch) {
      const h = normalizeHour(singleMatch[1]);
      if (h === 10) return ["10-11"];
      if (h === 11) return ["11-12"];
      if (h === 12) return ["12-1"];
    }

    return null;
  }

  // Pure deterministic fallback parser (zero API key needed)
  function parseLocal(message) {
    const text = String(message || "").trim();
    if (!text) {
      return {
        is_ambiguous: true,
        clarification_question: "Please describe what went wrong (for example: \"Patil sir is on leave after 11\" or \"Lab 2 PCs are down today\").",
        quick_replies: ["Patil sir is on leave after 11", "Lab 2 PCs are down today"],
        source: "local",
      };
    }

    const ent = extractEntity(text);
    if (ent.ambiguity) {
      return {
        is_ambiguous: true,
        clarification_question: ent.ambiguity.question,
        quick_replies: ent.ambiguity.quickReplies,
        source: "local",
      };
    }

    const slots = extractSlots(text);
    if (slots === null) {
      const displayName = ent.type === "faculty" ? "Prof. " + ent.entity : /lab/i.test(ent.entity) ? ent.entity : "Room " + ent.entity;
      return {
        is_ambiguous: true,
        clarification_question: `From what time is ${displayName} unavailable today? (For example: all day, after 11, or 11–12)`,
        quick_replies: [
          `${ent.entity} unavailable all day`,
          `${ent.entity} unavailable after 11`,
          `${ent.entity} unavailable 10-11`,
          `${ent.entity} unavailable 11-12`,
          `${ent.entity} unavailable 12-1`,
        ],
        pendingEntity: ent,
        source: "local",
      };
    }

    if (slots.length === 0) {
      return {
        is_ambiguous: true,
        clarification_question: "That time falls outside today's timetable (10:00 AM – 1:00 PM). Which period is affected: 10–11, 11–12, or 12–1?",
        quick_replies: [
          `${ent.entity} unavailable 10-11`,
          `${ent.entity} unavailable 11-12`,
          `${ent.entity} unavailable 12-1`,
        ],
        source: "local",
      };
    }

    return {
      is_ambiguous: false,
      clarification_question: "",
      unavailable_resource: ent.entity,
      resource_type: ent.type,
      affected_slots: slots,
      quick_replies: [],
      source: "local",
    };
  }

  // Validate and sanitize any parsed JSON (especially from an LLM) against known data
  function sanitizeParsed(obj) {
    if (!obj || typeof obj !== "object") return null;

    if (obj.is_ambiguous) {
      return {
        is_ambiguous: true,
        clarification_question:
          String(obj.clarification_question || "").trim() ||
          "Could you clarify who or what is unavailable and from what time?",
        quick_replies: Array.isArray(obj.quick_replies) ? obj.quick_replies.slice(0, 4) : [],
        source: "gemini",
      };
    }

    const rawEntity = String(obj.unavailable_resource || "").trim();
    const matchedFac = ALL_FACULTY.find(
      (f) => f.toLowerCase() === rawEntity.replace(/^(prof\.?|dr\.?|mr\.?|mrs\.?)\s*/i, "").replace(/\s+(sir|madam|ma'am)$/i, "").toLowerCase()
    );
    const matchedRoom = ALL_ROOMS.find(
      (r) => r.toLowerCase() === rawEntity.replace(/^room\s*/i, "").toLowerCase() ||
        r.toLowerCase().replace(/\s+/g, "") === rawEntity.toLowerCase().replace(/\s+/g, "")
    );

    if (!matchedFac && !matchedRoom) {
      return {
        is_ambiguous: true,
        clarification_question: `I couldn't match "${rawEntity}" to today's timetable. Known faculty: ${ALL_FACULTY.join(", ")}. Known rooms: ${ALL_ROOMS.join(", ")}.`,
        quick_replies: ["Patil sir is on leave after 11", "Lab 2 PCs are down today"],
        source: "gemini",
      };
    }

    const validSlots = Array.isArray(obj.affected_slots)
      ? obj.affected_slots.filter((s) => TIME_SLOTS.includes(s))
      : [];

    if (validSlots.length === 0) {
      const entity = matchedFac || matchedRoom;
      return {
        is_ambiguous: true,
        clarification_question: `From what time is ${entity} unavailable today? (10–11, 11–12, 12–1, or all day)`,
        quick_replies: [
          `${entity} unavailable all day`,
          `${entity} unavailable after 11`,
          `${entity} unavailable 11-12`,
        ],
        source: "gemini",
      };
    }

    return {
      is_ambiguous: false,
      clarification_question: "",
      unavailable_resource: matchedFac || matchedRoom,
      resource_type: matchedFac ? "faculty" : "room",
      affected_slots: TIME_SLOTS.filter((s) => validSlots.includes(s)),
      quick_replies: [],
      source: "gemini",
    };
  }

  // Optional Gemini API translator (only called if user supplies a key in Settings)
  async function parseWithGemini(message, apiKey) {
    const prompt = [
      "You are the message translator for ClassRescue, a college timetable assistant.",
      "Convert the coordinator's message into strict JSON ONLY (no markdown).",
      `Known faculty: ${JSON.stringify(ALL_FACULTY)}`,
      `Known rooms/labs: ${JSON.stringify(ALL_ROOMS)}`,
      `Valid time slots (today is 10 AM to 1 PM): ${JSON.stringify(TIME_SLOTS)}`,
      'Rules: "after 11" or "post 11" or "from 11" => ["11-12","12-1"]. "today" or "all day" => ["10-11","11-12","12-1"]. "before 12" => ["10-11","11-12"].',
      'If the teacher/room is missing or unknown, OR if no time/day is mentioned, set is_ambiguous=true and write a short clarification_question. Do NOT guess.',
      'Return exact JSON shape: {"is_ambiguous": boolean, "clarification_question": string, "unavailable_resource": string, "resource_type": "faculty" | "room", "affected_slots": string[]}',
      `Coordinator message: ${JSON.stringify(message)}`,
    ].join("\n");

    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
      encodeURIComponent(apiKey);

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini API returned ${res.status}`);
    }

    const data = await res.json();
    const rawText =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text;

    if (!rawText) throw new Error("Empty response from Gemini API");

    const parsedJson = JSON.parse(rawText);
    return sanitizeParsed(parsedJson);
  }

  async function parseMessage(message, options) {
    const apiKey = options && options.apiKey ? options.apiKey.trim() : "";
    if (apiKey) {
      try {
        const aiResult = await parseWithGemini(message, apiKey);
        if (aiResult) return aiResult;
      } catch (err) {
        const fallback = parseLocal(message);
        fallback.warning = `Gemini AI fallback (${err.message}). Used built-in parser.`;
        return fallback;
      }
    }
    return parseLocal(message);
  }

  window.ClassRescueParser = {
    parseMessage,
    parseLocal,
  };
})();
