(() => {
  "use strict";

  const STORAGE_KEY = "prowatch_en_user_scripts_v2";
  const FONT_KEY = "prowatch_en_script_font_px_v1";
  const SYNC_STORAGE_KEY = "prowatch_en_slide_sync_v1";
  const CHANNEL_NAME = "prowatch-presenter-sync";

  const SAMPLE_SCRIPTS = [
    {
      slide: 1,
      title: "Cover — ProWatch AI",
      cue: "Smile, look at the teachers, then gesture toward the watch on the right",
      paragraphs: [
        "Good morning, teachers and everyone. I'm **Le Huu Dan**, a student here at **BTEC FPT College International**. Today, I'd like to present my final project: **ProWatch AI, an Edge Device Smartwatch**.",
        "Most health watches today still need the internet and cloud servers to analyze your data. In my project, I wanted to flip that, so I built an **edge device** that runs **TinyML** right on the **XIAO ESP32-S3** chip.",
        "As you can see on the right, this is the real smartwatch I built."
      ]
    },
    {
      slide: 2,
      title: "Agenda",
      cue: "Glance down the 6 sections briefly",
      paragraphs: [
        "Here's a quick look at what I'll cover today. I'll start with why I chose edge AI and my main goals, then show you the watch hardware I built. After that, I'll walk through my TinyML model, activity tracking, and BLE optimization, followed by the mobile app and database. At the end, I'll share my test results and do a short live demo.",
        "And of course, we'll have time for Q&A right after the demo."
      ]
    },
    {
      slide: 3,
      title: "Why Shift to the Edge",
      cue: "Gesture left for the problems, then right for the solution",
      paragraphs: [
        "So why run AI right on the watch instead of the cloud? Looking at the current challenges, commercial health watches are often expensive for everyday users. Meanwhile, traditional cloud-based IoT devices depend on the internet, which adds network delay and interrupts AI analysis when the connection drops, and constantly sending raw health data to external servers isn't great for privacy.",
        "That's why ProWatch AI focuses on three simple things: **offline real-time alerts** wherever you are, **low-cost open hardware**, and **local privacy**, processing everything on the wrist first, and only syncing small, encrypted records.",
        "So those are the problems I wanted to solve."
      ]
    },
    {
      slide: 4,
      title: "Target Audience, Objectives & Purpose",
      cue: "Sweep hand across the 3 cards naturally",
      paragraphs: [
        "I built this project with three groups in mind: older people who need constant heart rate and SpO₂ checks, active users tracking workouts and sleep, and everyday users or makers who just want an affordable, private watch.",
        "To make that happen, I focused on three clear goals: designing a low-power **XIAO ESP32-S3** watch with Bluetooth, integrating **TinyML** on the watch, and pairing it with an easy-to-use mobile app. At the end of the day, my goal is simple: making reliable health alerts accessible to regular people.",
        "With those goals in mind, let me show you the real watch I built."
      ]
    },
    {
      slide: 5,
      title: "Hardware Design",
      cue: "Point to the schematic, then the two real prototype photos",
      paragraphs: [
        "Here's what's inside the watch. The brain is a **Seeed XIAO ESP32-S3**. Over **I²C**, it reads two sensors: the **MAX30102** for heart rate and SpO₂, and the **MPU6050** for motion. It has a **1.54-inch screen**, **3 touch buttons**, and runs on a **Li-Po battery**.",
        "And over on the right are two real photos of my working prototype. It has a clean, eye-catching interface and a small, lightweight design.",
        "Of course, hardware is only half the story. The big question is: how do we actually get an AI model to run on a tiny chip like this?"
      ]
    },
    {
      slide: 6,
      title: "TinyML Pipeline: Data to Firmware",
      cue: "Follow the 5 steps left to right",
      paragraphs: [
        "Here's the **5-step TinyML pipeline** I used to go from raw data to firmware. I start by collecting health data, cleaning it up, and labeling the risk levels, then training and testing the model.",
        "Now, a normal trained model is way too heavy for a microcontroller, so in step four, I **quantize it to INT8** to shrink the size. Finally, I convert it into a **C++ byte array** and flash it directly into the firmware, so **TFLite Micro** can run real-time risk checks right on the wrist.",
        "Let's open the hood and look at the neural network itself."
      ]
    },
    {
      slide: 7,
      title: "Neural Architecture & Edge Inference",
      cue: "Gesture to the network diagram, then the key specs",
      paragraphs: [
        "Looking here, you can see a very simple **neural network** diagram. After cleaning and **Z-score scaling** (`z = (x − μ) / σ`), **6 inputs** (`HR`, `SpO₂`, `Temp`, `Height`, `Weight`, and `BMI`) pass through just two small hidden layers of **8** and **6 neurons**, and a **Sigmoid output** gives the `risk_level`.",
        "Because it's so lightweight, the whole model is only **3,104 Bytes (~3.03 KB)**, fits inside **4 KB of RAM**, runs in **~1.2 ms**, and still hits **99.97% accuracy**.",
        "Even though the accuracy is high, please note that this is only a reference value and it can still be wrong."
      ]
    },
    {
      slide: 8,
      title: "Activity Recognition Algorithm",
      cue: "Point top-to-bottom along the flowchart: Sensor → Filter → Peak check → Walk/Run/Rest → right branch Sleep",
      paragraphs: [
        "First, the watch reads data from the **MPU6050** sensor, and then filters out noise through calculation. Based on that result, it checks for motion peaks to count steps or track rest time. Finally, using step speed and heart rate, it detects the user's current activity.",
        "Now we've got both risk and activity running on the wrist. The next challenge is sending all this data to the phone without draining the battery."
      ]
    },
    {
      slide: 9,
      title: "Protocol Optimization: JSON to Binary",
      cue: "Point to JSON vs Binary, then the 3 wins",
      paragraphs: [
        "Here, I compare sending **JSON** and **Binary** over BLE. A **JSON** string takes about **120 bytes** and splits across multiple packets, while **Binary** takes just **18 bytes** (85% smaller).",
        "So **Binary** clearly has a big advantage here: the whole payload fits into **one single BLE packet** with no splitting delay. Combined with **batch transmission** and **adaptive sampling**, the watch wakes the Bluetooth radio less often and saves a lot of battery."
      ]
    },
    {
      slide: 10,
      title: "Software Ecosystem Architecture",
      cue: "Sweep across the 4 tiers",
      paragraphs: [
        "Here's how the **4 software layers** work together. The **watch** sends live data over **BLE 5.0** to the **React Native** mobile app. Then the app syncs via **REST and WebSocket** to the **Spring Boot** backend for **JWT** authentication and logic, and stores all health history in **Supabase PostgreSQL**."
      ]
    },
    {
      slide: 11,
      title: "Mobile App (1/2)",
      cue: "Point across the 4 screens",
      paragraphs: [
        "Here are the four main screens of the mobile app: **Home**, **Heart**, **Sport**, and **Statistics**. They let users check live heart rate, steps, workouts, and daily health trends at a glance."
      ]
    },
    {
      slide: 12,
      title: "Mobile App (2/2)",
      cue: "Gesture across the 4 Settings screens",
      paragraphs: [
        "And here are the **Settings** screens for managing the watch and personalizing the app. Users can pair Bluetooth, forward call and message alerts, switch languages, adjust text size, and turn on **2FA**."
      ]
    },
    {
      slide: 13,
      title: "Backend & Database (ERD)",
      cue: "Point to the ERD on the left, then the security layers on the right",
      paragraphs: [
        "On the left is my simple **4-table PostgreSQL ERD** storing users, profiles, devices, and health records.",
        "To keep user data safe, the backend focuses on four security highlights: **Stateless JWT** to verify every REST and WebSocket request and keep user data separate, **TOTP 2FA** as a second lock if a password leaks, **AES-256 encryption** to protect sensitive profiles and health data, and **API Rate Limiting** per IP and account to block spam and brute-force attacks."
      ]
    },
    {
      slide: 14,
      title: "AI Experimental Benchmarks",
      cue: "Point to Accuracy on the left, Loss on the right",
      paragraphs: [
        "For AI testing across **15 epochs**, accuracy reaches **99.97%** and loss drops smoothly to **0.011**. Both train and validation lines stay closely aligned, showing good learning with no overfitting."
      ]
    },
    {
      slide: 15,
      title: "Real-World System Performance",
      cue: "Point to the 3 big numbers: 1.2 ms, ~3.5 Hours, Stable Run",
      paragraphs: [
        "On the real **XIAO ESP32-S3** watch, the system hits three key targets: **1.2 ms** inference speed for instant alerts, about **3.5 hours** of battery life, and **stable continuous operation** with clean sensor readings and reliable BLE sync."
      ]
    },
    {
      slide: 16,
      title: "Contributions & Future Roadmap",
      cue: "Gesture to the 3 contribution cards on the left, then F1–F3 on the right",
      paragraphs: [
        "To wrap up, I have three core contributions: an **End-to-End Platform**, **On-Device TinyML**, and **8-Byte Binary & 50Hz IMU** tracking. For future work, I plan to add **BLE OTA updates**, **expanded sensors with TinyLSTM / 1D-CNN**, and a **custom PCB with multi-day deep sleep**. Now, let me show you the live demo!"
      ]
    },
    {
      slide: 17,
      title: "Demo",
      cue: "Hold up the ProWatch AI smartwatch and open the mobile app",
      paragraphs: [
        "Let's jump into the live demo. Right here on my wrist, I'll show how **ProWatch AI** reads live heart rate and SpO₂, runs the **TinyML** risk check completely offline, and sends updates over **BLE** to my mobile app in real time."
      ]
    },
    {
      slide: 18,
      title: "Thank You",
      cue: "Smile, make eye contact with the teachers",
      paragraphs: [
        "And that wraps up my presentation and live demo. Thank you so much for your time and attention, teachers. I'd love to hear your feedback and answer any questions you have!"
      ]
    }
  ];

  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
      return true;
    } catch (_) {
      return false;
    }
  }

  function loadUserScripts() {
    const raw = safeStorageGet(STORAGE_KEY);
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveAllUserScripts(map) {
    safeStorageSet(STORAGE_KEY, JSON.stringify(map || {}));
  }

  function getUserScript(slideIdx) {
    const map = loadUserScripts();
    const key = String(slideIdx);
    if (Object.prototype.hasOwnProperty.call(map, key) && typeof map[key] === "string") {
      return map[key];
    }
    return formatSampleText(SAMPLE_SCRIPTS[slideIdx]);
  }

  function setUserScript(slideIdx, text) {
    const map = loadUserScripts();
    map[String(slideIdx)] = typeof text === "string" ? text : "";
    saveAllUserScripts(map);
    return map;
  }

  function formatSampleText(entry) {
    if (!entry) return "";
    const parts = [];
    if (entry.cue) parts.push(`[${entry.cue}]`);
    if (Array.isArray(entry.paragraphs) && entry.paragraphs.length) {
      parts.push(entry.paragraphs.join("\n\n"));
    }
    return parts.join("\n\n");
  }

  function loadSampleForSlide(slideIdx) {
    const entry = SAMPLE_SCRIPTS[slideIdx];
    const text = formatSampleText(entry);
    if (text) setUserScript(slideIdx, text);
    return text;
  }

  function loadAllSamples() {
    const map = {};
    SAMPLE_SCRIPTS.forEach((entry, idx) => {
      const text = formatSampleText(entry);
      if (text) map[String(idx)] = text;
    });
    saveAllUserScripts(map);
    return map;
  }

  function loadFontSize(fallback = 18) {
    const raw = safeStorageGet(FONT_KEY);
    const num = raw ? parseInt(raw, 10) : NaN;
    if (Number.isNaN(num)) return fallback;
    return Math.max(13, Math.min(32, num));
  }

  function saveFontSize(px) {
    const clamped = Math.max(13, Math.min(32, Math.round(px)));
    safeStorageSet(FONT_KEY, String(clamped));
    return clamped;
  }

  function appendInlineTokens(parent, line) {
    const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    let lastIdx = 0;
    let match;
    while ((match = tokenRe.exec(line)) !== null) {
      if (match.index > lastIdx) {
        parent.appendChild(document.createTextNode(line.slice(lastIdx, match.index)));
      }
      const token = match[0];
      if (token.startsWith("**") && token.endsWith("**")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.appendChild(strong);
      } else if (token.startsWith("`") && token.endsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.appendChild(code);
      } else if (token.startsWith("*") && token.endsWith("*")) {
        const em = document.createElement("em");
        em.textContent = token.slice(1, -1);
        parent.appendChild(em);
      }
      lastIdx = match.index + token.length;
    }
    if (lastIdx < line.length) {
      parent.appendChild(document.createTextNode(line.slice(lastIdx)));
    }
  }

  function renderScriptToElement(container, rawText, emptyHint) {
    if (!container) return;
    container.innerHTML = "";
    const trimmed = (rawText || "").trim();
    if (!trimmed) {
      const emptyEl = document.createElement("div");
      emptyEl.className = "script-empty-state";
      emptyEl.textContent = emptyHint || "No script entered for this slide yet.";
      container.appendChild(emptyEl);
      return;
    }

    const blocks = trimmed.split(/\n\s*\n/);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i].trim();
      if (!block) continue;

      if (block.startsWith("[") && block.endsWith("]") && !block.slice(1, -1).includes("\n")) {
        const cueEl = document.createElement("div");
        cueEl.className = "script-cue-pill";
        cueEl.textContent = block.slice(1, -1).trim();
        frag.appendChild(cueEl);
        continue;
      }

      const p = document.createElement("p");
      p.className = "script-para";
      const lines = block.split("\n");
      for (let j = 0; j < lines.length; j++) {
        if (j > 0) p.appendChild(document.createElement("br"));
        appendInlineTokens(p, lines[j]);
      }
      frag.appendChild(p);
    }
    container.appendChild(frag);
  }

  window.__PROWATCH_EN_SCRIPTS = SAMPLE_SCRIPTS;
  window.__PROWATCH_SCRIPT_STORE = {
    STORAGE_KEY,
    FONT_KEY,
    SYNC_STORAGE_KEY,
    CHANNEL_NAME,
    loadUserScripts,
    saveAllUserScripts,
    getUserScript,
    setUserScript,
    loadSampleForSlide,
    loadAllSamples,
    loadFontSize,
    saveFontSize,
    renderScriptToElement,
    safeStorageGet,
    safeStorageSet
  };
})();
