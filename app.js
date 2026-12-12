(() => {
  const DEFAULT_DURATIONS = {
    focus: 25,
    shortBreak: 5,
    longBreak: 15,
  };
  const MODE_META = {
    focus: {
      badge: "Focus Session",
      idleStatus: "Ready to focus",
      runningStatus: "Focusing...",
      completeStatus: "Session complete!",
    },
    shortBreak: {
      badge: "Short Break",
      idleStatus: "Ready for a short break",
      runningStatus: "Resting...",
      completeStatus: "Break complete!",
    },
    longBreak: {
      badge: "Long Break",
      idleStatus: "Ready for a long break",
      runningStatus: "Recharging...",
      completeStatus: "Break complete!",
    },
  };
  const BASE_TITLE = "Pomodoro Study Timer";
  const STORAGE_KEYS = {
    tasks: "pomodoro_study_tasks_v1",
    stats: "pomodoro_study_stats_v1",
    sound: "pomodoro_sound_prefs_v1",
    settings: "pomodoro_settings_v1",
  };

  const cardEl = document.querySelector(".timer-card");
  const modeBadgeEl = document.getElementById("mode-badge");
  const modeTabButtons = Array.from(document.querySelectorAll(".mode-tab"));
  const settingsBtn = document.getElementById("settings-btn");
  const settingsPanel = document.getElementById("settings-panel");
  const settingsCancelBtn = document.getElementById("settings-cancel-btn");
  const settingFocusInput = document.getElementById("setting-focus-minutes");
  const settingShortBreakInput = document.getElementById(
    "setting-short-break-minutes"
  );
  const settingLongBreakInput = document.getElementById(
    "setting-long-break-minutes"
  );

  const displayEl = document.getElementById("timer-display");
  const statusEl = document.getElementById("timer-status");
  const progressCircle = document.getElementById("progress-circle");
  const startBtn = document.getElementById("start-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const resetBtn = document.getElementById("reset-btn");

  const sessionsTodayEl = document.getElementById("sessions-today");
  const totalFocusMinutesEl = document.getElementById("total-focus-minutes");
  const activeTaskBannerEl = document.getElementById("active-task-banner");
  const activeTaskLabelEl = document.getElementById("active-task-label");

  const taskForm = document.getElementById("task-form");
  const taskInput = document.getElementById("task-input");
  const taskListEl = document.getElementById("task-list");
  const tasksEmptyEl = document.getElementById("tasks-empty");
  const tasksCountEl = document.getElementById("tasks-count");

  const soundButtons = Array.from(document.querySelectorAll(".sound-btn"));
  const soundVolumeInput = document.getElementById("sound-volume");
  const soundVolumeValueEl = document.getElementById("sound-volume-value");

  const radius = progressCircle.r.baseVal.value;
  const circumference = 2 * Math.PI * radius;
  progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;

  let durations = loadDurations();
  let currentMode = "focus";
  let modeTotalMs = getModeTotalMs(currentMode);
  let remainingMs = modeTotalMs;
  let endTimeMs = null;
  let intervalId = null;
  let state = "idle"; // "idle" | "running" | "paused" | "complete"

  function clampMinutes(value, fallback) {
    const num = Math.round(Number(value));
    if (!Number.isFinite(num) || num < 1) return fallback;
    return Math.min(120, num);
  }

  function loadDurations() {
    const saved = readStorage(STORAGE_KEYS.settings, null);
    if (!saved) return { ...DEFAULT_DURATIONS };
    return {
      focus: clampMinutes(saved.focus, DEFAULT_DURATIONS.focus),
      shortBreak: clampMinutes(saved.shortBreak, DEFAULT_DURATIONS.shortBreak),
      longBreak: clampMinutes(saved.longBreak, DEFAULT_DURATIONS.longBreak),
    };
  }

  function saveDurations() {
    writeStorage(STORAGE_KEYS.settings, durations);
  }

  function getModeTotalMs(mode) {
    return durations[mode] * 60 * 1000;
  }

  function getLocalDateKey() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function readStorage(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage write failures (e.g. private browsing quota limits).
    }
  }

  function loadStats() {
    const today = getLocalDateKey();
    const saved = readStorage(STORAGE_KEYS.stats, null);
    if (!saved) {
      return { date: today, sessionsToday: 0, totalFocusMinutes: 0 };
    }
    const totalFocusMinutes =
      typeof saved.totalFocusMinutes === "number" && saved.totalFocusMinutes >= 0
        ? saved.totalFocusMinutes
        : 0;
    const sessionsToday =
      saved.date === today &&
      typeof saved.sessionsToday === "number" &&
      saved.sessionsToday >= 0
        ? saved.sessionsToday
        : 0;
    return { date: today, sessionsToday, totalFocusMinutes };
  }

  function loadTaskState() {
    const saved = readStorage(STORAGE_KEYS.tasks, null);
    if (!saved || !Array.isArray(saved.tasks)) {
      return { tasks: [], activeTaskId: null };
    }
    const tasks = saved.tasks.filter(
      (task) =>
        task &&
        typeof task.id === "string" &&
        typeof task.text === "string" &&
        task.text.trim().length > 0
    ).map((task) => ({
      id: task.id,
      text: task.text.trim(),
      completed: Boolean(task.completed),
    }));
    const activeExists = tasks.some(
      (task) => task.id === saved.activeTaskId && !task.completed
    );
    return {
      tasks,
      activeTaskId: activeExists ? saved.activeTaskId : null,
    };
  }

  let stats = loadStats();
  let taskState = loadTaskState();
  writeStorage(STORAGE_KEYS.stats, stats);

  function saveStats() {
    writeStorage(STORAGE_KEYS.stats, stats);
  }

  function saveTaskState() {
    writeStorage(STORAGE_KEYS.tasks, taskState);
  }

  function formatTime(ms) {
    const clampedSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(clampedSeconds / 60);
    const seconds = clampedSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  function playCompletionChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const startAt = ctx.currentTime + idx * 0.14;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, startAt);
        gain.gain.setValueAtTime(0.001, startAt);
        gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startAt);
        osc.stop(startAt + 0.46);
      });
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy.
    }
  }

  function renderStats() {
    const today = getLocalDateKey();
    if (stats.date !== today) {
      stats.date = today;
      stats.sessionsToday = 0;
      saveStats();
    }
    sessionsTodayEl.textContent = String(stats.sessionsToday);
    totalFocusMinutesEl.textContent = String(stats.totalFocusMinutes);
  }

  function renderActiveTaskBanner() {
    const activeTask = taskState.tasks.find(
      (task) => task.id === taskState.activeTaskId
    );
    if (activeTask) {
      activeTaskLabelEl.textContent = activeTask.text;
      activeTaskBannerEl.hidden = false;
    } else {
      activeTaskLabelEl.textContent = "";
      activeTaskBannerEl.hidden = true;
    }
  }

  function renderTasks() {
    taskListEl.innerHTML = "";
    const { tasks, activeTaskId } = taskState;

    const doneCount = tasks.filter((task) => task.completed).length;
    tasksCountEl.textContent =
      tasks.length === 0
        ? "0 tasks"
        : `${doneCount}/${tasks.length} done`;
    tasksEmptyEl.hidden = tasks.length > 0;

    tasks.forEach((task) => {
      const li = document.createElement("li");
      li.className = "task-item";
      if (task.id === activeTaskId) li.classList.add("is-active");
      if (task.completed) li.classList.add("is-completed");

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "task-checkbox";
      checkbox.checked = task.completed;
      checkbox.setAttribute("aria-label", `Mark "${task.text}" as complete`);
      checkbox.addEventListener("change", () => toggleTaskComplete(task.id));

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = "task-select-btn";
      selectBtn.setAttribute(
        "aria-pressed",
        String(task.id === activeTaskId)
      );
      selectBtn.addEventListener("click", () => selectActiveTask(task.id));

      const textSpan = document.createElement("span");
      textSpan.className = "task-text";
      textSpan.textContent = task.text;
      selectBtn.appendChild(textSpan);

      if (task.id === activeTaskId) {
        const activeTag = document.createElement("span");
        activeTag.className = "task-active-tag";
        activeTag.textContent = "Active";
        selectBtn.appendChild(activeTag);
      }

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "task-delete-btn";
      deleteBtn.textContent = "×";
      deleteBtn.setAttribute("aria-label", `Delete "${task.text}"`);
      deleteBtn.addEventListener("click", () => deleteTask(task.id));

      li.appendChild(checkbox);
      li.appendChild(selectBtn);
      li.appendChild(deleteBtn);
      taskListEl.appendChild(li);
    });

    renderActiveTaskBanner();
  }

  function addTask(rawText) {
    const text = rawText.trim();
    if (!text) return;
    const id =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    taskState.tasks.push({ id, text, completed: false });
    saveTaskState();
    renderTasks();
  }

  function selectActiveTask(taskId) {
    const target = taskState.tasks.find((task) => task.id === taskId);
    if (!target || target.completed) return;
    taskState.activeTaskId = taskState.activeTaskId === taskId ? null : taskId;
    saveTaskState();
    renderTasks();
  }

  function toggleTaskComplete(taskId) {
    const target = taskState.tasks.find((task) => task.id === taskId);
    if (!target) return;
    target.completed = !target.completed;
    if (target.completed && taskState.activeTaskId === taskId) {
      taskState.activeTaskId = null;
    }
    saveTaskState();
    renderTasks();
  }

  function deleteTask(taskId) {
    taskState.tasks = taskState.tasks.filter((task) => task.id !== taskId);
    if (taskState.activeTaskId === taskId) {
      taskState.activeTaskId = null;
    }
    saveTaskState();
    renderTasks();
  }

  function renderModeControls() {
    const meta = MODE_META[currentMode];
    modeBadgeEl.textContent = meta.badge;
    cardEl.classList.toggle("mode-shortBreak", currentMode === "shortBreak");
    cardEl.classList.toggle("mode-longBreak", currentMode === "longBreak");
    modeTabButtons.forEach((btn) => {
      const isSelected = btn.dataset.mode === currentMode;
      btn.classList.toggle("is-selected", isSelected);
      btn.setAttribute("aria-selected", String(isSelected));
    });
  }

  function syncSettingsInputs() {
    settingFocusInput.value = String(durations.focus);
    settingShortBreakInput.value = String(durations.shortBreak);
    settingLongBreakInput.value = String(durations.longBreak);
  }

  function switchMode(nextMode) {
    if (!MODE_META[nextMode]) return;
    stopInterval();
    endTimeMs = null;
    currentMode = nextMode;
    modeTotalMs = getModeTotalMs(currentMode);
    remainingMs = modeTotalMs;
    state = "idle";
    renderModeControls();
    renderTimer();
  }

  function renderTimer() {
    const meta = MODE_META[currentMode];
    const formatted = formatTime(remainingMs);
    displayEl.textContent = formatted;

    const progress = modeTotalMs > 0 ? remainingMs / modeTotalMs : 0;
    const offset = circumference * (1 - progress);
    progressCircle.style.strokeDashoffset = `${offset}`;

    cardEl.classList.toggle("is-running", state === "running");
    cardEl.classList.toggle("is-complete", state === "complete");

    if (state === "idle") {
      statusEl.textContent = meta.idleStatus;
      document.title = BASE_TITLE;
    } else if (state === "running") {
      statusEl.textContent = meta.runningStatus;
      document.title = `${formatted} — ${BASE_TITLE}`;
    } else if (state === "paused") {
      statusEl.textContent = "Paused";
      document.title = `${formatted} (Paused) — ${BASE_TITLE}`;
    } else if (state === "complete") {
      statusEl.textContent = meta.completeStatus;
      document.title = `Done! — ${BASE_TITLE}`;
    }

    startBtn.disabled = state === "running" || state === "complete";
    pauseBtn.disabled = state !== "running";
  }

  function recordCompletedSession() {
    if (currentMode !== "focus") return;
    const today = getLocalDateKey();
    if (stats.date !== today) {
      stats.date = today;
      stats.sessionsToday = 0;
    }
    stats.sessionsToday += 1;
    stats.totalFocusMinutes += durations.focus;
    saveStats();
    renderStats();
  }

  function stopInterval() {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function tick() {
    if (state !== "running" || endTimeMs === null) return;
    remainingMs = Math.max(0, endTimeMs - Date.now());

    if (remainingMs <= 0) {
      remainingMs = 0;
      endTimeMs = null;
      state = "complete";
      stopInterval();
      recordCompletedSession();
      renderTimer();
      playCompletionChime();
      return;
    }

    renderTimer();
  }

  function startTimer() {
    if (state === "running" || remainingMs <= 0) return;
    endTimeMs = Date.now() + remainingMs;
    state = "running";
    stopInterval();
    intervalId = setInterval(tick, 200);
    renderTimer();
  }

  function pauseTimer() {
    if (state !== "running") return;
    remainingMs = Math.max(0, endTimeMs - Date.now());
    endTimeMs = null;
    state = "paused";
    stopInterval();
    renderTimer();
  }

  function resetTimer() {
    stopInterval();
    endTimeMs = null;
    modeTotalMs = getModeTotalMs(currentMode);
    remainingMs = modeTotalMs;
    state = "idle";
    renderTimer();
  }

  modeTabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      switchMode(btn.dataset.mode);
    });
  });

  settingsBtn.addEventListener("click", () => {
    const willOpen = settingsPanel.hidden;
    if (willOpen) {
      syncSettingsInputs();
    }
    settingsPanel.hidden = !willOpen;
    settingsBtn.setAttribute("aria-expanded", String(willOpen));
  });

  settingsCancelBtn.addEventListener("click", () => {
    settingsPanel.hidden = true;
    settingsBtn.setAttribute("aria-expanded", "false");
  });

  settingsPanel.addEventListener("submit", (event) => {
    event.preventDefault();
    durations = {
      focus: clampMinutes(settingFocusInput.value, durations.focus),
      shortBreak: clampMinutes(
        settingShortBreakInput.value,
        durations.shortBreak
      ),
      longBreak: clampMinutes(settingLongBreakInput.value, durations.longBreak),
    };
    saveDurations();
    syncSettingsInputs();
    settingsPanel.hidden = true;
    settingsBtn.setAttribute("aria-expanded", "false");
    resetTimer();
  });

  startBtn.addEventListener("click", startTimer);
  pauseBtn.addEventListener("click", pauseTimer);
  resetBtn.addEventListener("click", resetTimer);

  taskForm.addEventListener("submit", (event) => {
    event.preventDefault();
    addTask(taskInput.value);
    taskInput.value = "";
    taskInput.focus();
  });

  document.addEventListener("keydown", (event) => {
    if (event.repeat) return;
    const target = event.target;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }

    if (event.code === "Space") {
      if (document.activeElement && document.activeElement.tagName === "BUTTON") {
        return;
      }
      event.preventDefault();
      if (state === "running") {
        pauseTimer();
      } else if (state === "idle" || state === "paused") {
        startTimer();
      }
    } else if (event.key === "r" || event.key === "R") {
      resetTimer();
    }
  });

  let soundMode = "off"; // "off" | "rain" | "white"
  let soundVolume = loadSoundVolume();
  let ambientCtx = null;
  let ambientGainNode = null;
  let activeSoundNodes = [];
  let soundGeneration = 0;

  function loadSoundVolume() {
    const saved = readStorage(STORAGE_KEYS.sound, null);
    if (
      saved &&
      typeof saved.volume === "number" &&
      saved.volume >= 0 &&
      saved.volume <= 100
    ) {
      return Math.round(saved.volume);
    }
    return 45;
  }

  function saveSoundVolume() {
    writeStorage(STORAGE_KEYS.sound, { volume: soundVolume });
  }

  function getTargetGain(mode, volumePercent) {
    if (mode === "off" || volumePercent <= 0) return 0;
    const normalized = Math.pow(volumePercent / 100, 1.6);
    const maxGain = mode === "rain" ? 0.55 : 0.28;
    return normalized * maxGain;
  }

  function createNoiseBuffer(ctx, kind) {
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === "pink") {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
      return buffer;
    }

    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  function teardownSoundNodes(nodes, gainNode) {
    if (!nodes.length && !gainNode) return;
    if (ambientCtx && gainNode) {
      try {
        gainNode.gain.setTargetAtTime(0, ambientCtx.currentTime, 0.025);
      } catch {
        // Ignore ramp error if context closed.
      }
    }
    setTimeout(() => {
      nodes.forEach((node) => {
        try {
          if (typeof node.stop === "function") node.stop();
        } catch {
          // Already stopped.
        }
        try {
          node.disconnect();
        } catch {
          // Already disconnected.
        }
      });
      if (gainNode) {
        try {
          gainNode.disconnect();
        } catch {
          // Already disconnected.
        }
      }
    }, 90);
  }

  function renderSoundControls() {
    soundButtons.forEach((btn) => {
      const isSelected = btn.dataset.sound === soundMode;
      btn.classList.toggle("is-selected", isSelected);
      btn.setAttribute("aria-pressed", String(isSelected));
    });
    soundVolumeInput.value = String(soundVolume);
    soundVolumeValueEl.textContent = `${soundVolume}%`;
  }

  async function setFocusSound(nextMode) {
    soundMode = nextMode;
    renderSoundControls();

    soundGeneration += 1;
    const currentGen = soundGeneration;

    const prevNodes = activeSoundNodes;
    const prevGain = ambientGainNode;
    activeSoundNodes = [];
    ambientGainNode = null;
    teardownSoundNodes(prevNodes, prevGain);

    if (nextMode === "off") return;

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!ambientCtx) {
        ambientCtx = new AudioCtx();
      }
      if (ambientCtx.state === "suspended") {
        await ambientCtx.resume();
      }
      if (currentGen !== soundGeneration || soundMode !== nextMode) return;

      const masterGain = ambientCtx.createGain();
      masterGain.gain.setValueAtTime(0, ambientCtx.currentTime);
      masterGain.gain.setTargetAtTime(
        getTargetGain(nextMode, soundVolume),
        ambientCtx.currentTime,
        0.05
      );
      masterGain.connect(ambientCtx.destination);

      const createdNodes = [];

      if (nextMode === "white") {
        const source = ambientCtx.createBufferSource();
        source.buffer = createNoiseBuffer(ambientCtx, "white");
        source.loop = true;

        const filter = ambientCtx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(7500, ambientCtx.currentTime);

        source.connect(filter);
        filter.connect(masterGain);
        source.start();
        createdNodes.push(source, filter);
      } else if (nextMode === "rain") {
        const bodySource = ambientCtx.createBufferSource();
        bodySource.buffer = createNoiseBuffer(ambientCtx, "pink");
        bodySource.loop = true;

        const highpass = ambientCtx.createBiquadFilter();
        highpass.type = "highpass";
        highpass.frequency.setValueAtTime(160, ambientCtx.currentTime);

        const lowpass = ambientCtx.createBiquadFilter();
        lowpass.type = "lowpass";
        lowpass.frequency.setValueAtTime(1150, ambientCtx.currentTime);
        lowpass.Q.setValueAtTime(0.5, ambientCtx.currentTime);

        const bodyGain = ambientCtx.createGain();
        bodyGain.gain.setValueAtTime(0.85, ambientCtx.currentTime);

        bodySource.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(bodyGain);
        bodyGain.connect(masterGain);
        bodySource.start();
        createdNodes.push(bodySource, highpass, lowpass, bodyGain);

        const patterSource = ambientCtx.createBufferSource();
        patterSource.buffer = createNoiseBuffer(ambientCtx, "white");
        patterSource.loop = true;

        const bandpass = ambientCtx.createBiquadFilter();
        bandpass.type = "bandpass";
        bandpass.frequency.setValueAtTime(2400, ambientCtx.currentTime);
        bandpass.Q.setValueAtTime(0.8, ambientCtx.currentTime);

        const patterGain = ambientCtx.createGain();
        patterGain.gain.setValueAtTime(0.14, ambientCtx.currentTime);

        const lfo = ambientCtx.createOscillator();
        lfo.type = "sine";
        lfo.frequency.setValueAtTime(0.16, ambientCtx.currentTime);

        const lfoGain = ambientCtx.createGain();
        lfoGain.gain.setValueAtTime(0.05, ambientCtx.currentTime);

        lfo.connect(lfoGain);
        lfoGain.connect(patterGain.gain);

        patterSource.connect(bandpass);
        bandpass.connect(patterGain);
        patterGain.connect(masterGain);

        patterSource.start();
        lfo.start();
        createdNodes.push(patterSource, bandpass, patterGain, lfo, lfoGain);
      }

      ambientGainNode = masterGain;
      activeSoundNodes = createdNodes;
    } catch {
      soundMode = "off";
      renderSoundControls();
    }
  }

  function updateSoundVolume(rawValue) {
    soundVolume = Math.min(100, Math.max(0, Number(rawValue) || 0));
    saveSoundVolume();
    soundVolumeValueEl.textContent = `${soundVolume}%`;
    if (ambientCtx && ambientGainNode && soundMode !== "off") {
      ambientGainNode.gain.setTargetAtTime(
        getTargetGain(soundMode, soundVolume),
        ambientCtx.currentTime,
        0.03
      );
    }
  }

  soundButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      setFocusSound(btn.dataset.sound || "off");
    });
  });

  soundVolumeInput.addEventListener("input", (event) => {
    updateSoundVolume(event.target.value);
  });

  renderStats();
  renderTasks();
  renderModeControls();
  syncSettingsInputs();
  renderTimer();
  renderSoundControls();
})();
