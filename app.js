(() => {
  const DEMO_STORAGE_KEY = "mise-demo-flags-v1";
  const DEMO_FLAGS = [
    { id: 101, stateId: 1001, name: "New recipe editor", key: "new_recipe_editor", description: "A faster, block-based editor for creating and editing recipes.", area: "Product", enabled: true, value: "editor-v2", owner: "Avery Chen", updated: "4 min ago" },
    { id: 102, stateId: 1002, name: "Smart ingredient scaling", key: "smart_ingredient_scaling", description: "Scale quantities while keeping pantry-friendly measurements.", area: "AI & search", enabled: true, value: "true", owner: "Noah Williams", updated: "18 min ago" },
    { id: 103, stateId: 1003, name: "Guided cooking mode", key: "guided_cooking_mode", description: "Step-by-step cooking view with hands-free timers.", area: "Mobile", enabled: false, value: "false", owner: "Mina Patel", updated: "1 hr ago" },
    { id: 104, stateId: 1004, name: "Seasonal discovery feed", key: "seasonal_discovery_feed", description: "Recipes and ingredients tuned to the local season.", area: "Discovery", enabled: true, value: "true", owner: "Avery Chen", updated: "2 hr ago" },
    { id: 105, stateId: 1005, name: "Shared shopping lists", key: "shared_shopping_lists", description: "Invite a household to plan one grocery list together.", area: "Collaboration", enabled: false, value: "false", owner: "Leo Martin", updated: "Yesterday" },
    { id: 106, stateId: 1006, name: "Nutrition insights", key: "nutrition_insights", description: "An at-a-glance nutrition summary for saved recipes.", area: "Wellness", enabled: true, value: "summary", owner: "Noah Williams", updated: "Yesterday" },
    { id: 107, stateId: 1007, name: "Community recipe notes", key: "community_recipe_notes", description: "Helpful notes shared by home cooks who made the dish.", area: "Community", enabled: true, value: "true", owner: "Mina Patel", updated: "2 days ago" },
    { id: 108, stateId: 1008, name: "One-tap meal plan", key: "one_tap_meal_plan", description: "A weekly meal plan made from a few saved favorites.", area: "Experiments", enabled: false, value: "false", owner: "Leo Martin", updated: "3 days ago" },
  ];
  const ACTIVITY_SEED = [
    { initials: "AC", tone: "", person: "Avery Chen", action: "enabled", key: "new_recipe_editor", time: "4 min", description: "A small first taste for the new editor." },
    { initials: "NW", tone: "coral", person: "Noah Williams", action: "updated", key: "smart_ingredient_scaling", time: "18 min", description: "Adjusted the recipe scaling experience." },
    { initials: "MP", tone: "lilac", person: "Mina Patel", action: "paused", key: "guided_cooking_mode", time: "1 hr", description: "Taking another pass at the mobile flow." },
  ];
  const REQUIRED_ENV = [
    { variable: "FLAGSMITH_API_TOKEN", element: "env-status-token" },
    { variable: "FLAGSMITH_ENVIRONMENT_ID", element: "env-status-id" },
    { variable: "FLAGSMITH_DASHBOARD_PASSWORD", element: "env-status-password" },
  ];

  let state = {
    mode: "demo",
    flags: readDemoFlags(),
    environment: "Production",
    missing: REQUIRED_ENV.map((item) => item.variable),
    connectionError: "",
    configurationMessage: "",
  };
  let filter = "all";
  let sortAlphabetically = false;
  let dashboardPassword = "";
  let recentActivity = [];
  let toastTimer;

  function readDemoFlags() {
    let overrides = {};
    try {
      overrides = JSON.parse(localStorage.getItem(DEMO_STORAGE_KEY) || "{}");
      if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) overrides = {};
    } catch (error) {
      console.warn("Mise could not read local demo preferences.", error);
    }
    return DEMO_FLAGS.map((flag) => ({
      ...flag,
      enabled: typeof overrides[flag.key] === "boolean" ? overrides[flag.key] : flag.enabled,
    }));
  }

  function saveDemoFlags() {
    try {
      const overrides = Object.fromEntries(state.flags.map((flag) => [flag.key, flag.enabled]));
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(overrides));
    } catch (error) {
      console.warn("Mise could not save demo preferences.", error);
      showToast("This browser could not save that demo change.");
    }
  }

  function showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3000);
  }

  async function fetchFlags() {
    const response = await fetch("/api/flags", {
      headers: dashboardPassword ? { "X-Dashboard-Password": dashboardPassword } : {},
      cache: "no-store",
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  }

  async function loadFlags({ quiet = false } = {}) {
    const refresh = document.getElementById("refresh-button");
    refresh.disabled = true;
    refresh.setAttribute("aria-label", "Refreshing Flagsmith data");
    if (!quiet) {
      setConnectionState("loading");
      document.getElementById("connection-label").textContent = "Checking Flagsmith";
    }

    try {
      const { response, data } = await fetchFlags();
      if (response.status === 401 && data.code === "dashboard_password_required") {
        state = {
          ...state,
          mode: "locked",
          flags: readDemoFlags(),
          environment: "Production",
          connectionError: "",
          missing: [],
          configurationMessage: "",
        };
        updateConnection();
        renderAll();
        return;
      }

      if (!response.ok) throw new Error(data.message || `Flagsmith request failed (${response.status}).`);

      if (data.mode === "demo") {
        state = {
          mode: "demo",
          flags: applyDemoOverrides(data.flags),
          environment: data.environment || "Demo kitchen",
          missing: Array.isArray(data.missing) ? data.missing : [],
          connectionError: "",
          configurationMessage: data.configurationMessage || "",
        };
      } else if (data.mode === "live" && Array.isArray(data.flags)) {
        state = {
          mode: "live",
          flags: data.flags,
          environment: data.environment || "Connected environment",
          missing: [],
          connectionError: "",
          configurationMessage: "",
        };
      } else {
        throw new Error(data.message || "Flagsmith returned an unexpected response.");
      }
    } catch (error) {
      state = {
        ...state,
        mode: "error",
        flags: readDemoFlags(),
        environment: "Demo snapshot",
        connectionError: error instanceof Error ? error.message : "Could not reach the Flagsmith service.",
      };
    } finally {
      refresh.disabled = false;
      refresh.setAttribute("aria-label", "Refresh flags");
      updateConnection();
      renderAll();
    }
  }

  function applyDemoOverrides(flags) {
    if (!Array.isArray(flags)) return readDemoFlags();
    let overrides = {};
    try {
      overrides = JSON.parse(localStorage.getItem(DEMO_STORAGE_KEY) || "{}");
    } catch {
      overrides = {};
    }
    return flags.map((flag) => ({
      ...flag,
      enabled: typeof overrides[flag.key] === "boolean" ? overrides[flag.key] : Boolean(flag.enabled),
    }));
  }

  function setConnectionState(status) {
    document.getElementById("connection-state").className = `connection-state${status === "live" ? " connected" : status === "error" ? " error" : ""}`;
  }

  function updateConnection() {
    const label = document.getElementById("connection-label");
    const banner = document.getElementById("integration-banner");
    const title = document.getElementById("integration-title");
    const message = document.getElementById("integration-message");
    const action = document.getElementById("integration-action");
    const chip = document.querySelector(".environment-chip");
    const chipText = document.getElementById("environment-chip-text");
    const passwordForm = document.getElementById("password-form");
    const activityLabel = document.getElementById("activity-scope-label");

    banner.classList.remove("live", "has-error");
    chip.classList.remove("live-chip");
    passwordForm.hidden = state.mode !== "locked";

    if (state.mode === "live") {
      setConnectionState("live");
      label.textContent = "Flagsmith connected";
      title.textContent = `Live Flagsmith · ${state.environment}`;
      message.textContent = "These feature states come from your configured Flagsmith environment. Switches update that environment.";
      action.textContent = "Connection details →";
      banner.classList.add("live");
      chip.classList.add("live-chip");
      chipText.textContent = "Live";
      activityLabel.textContent = "SESSION";
    } else if (state.mode === "locked") {
      setConnectionState("locked");
      label.textContent = "Dashboard locked";
      title.textContent = "Your live environment is protected.";
      message.textContent = "Enter the shared dashboard password in setup to view its Flagsmith flags. Demo sample is shown below.";
      action.textContent = "Unlock dashboard →";
      chipText.textContent = "Preview only";
      activityLabel.textContent = "SAMPLE";
    } else if (state.mode === "error") {
      setConnectionState("error");
      label.textContent = "Connection needs attention";
      title.textContent = "Showing the interactive demo.";
      message.textContent = state.connectionError || "Flagsmith could not be reached. Check the setup and try again.";
      action.textContent = "Review setup →";
      banner.classList.add("has-error");
      chipText.textContent = "Demo snapshot";
      activityLabel.textContent = "SAMPLE";
    } else {
      setConnectionState("demo");
      label.textContent = "Demo mode";
      title.textContent = "Interactive demo · Flagsmith integration ready";
      message.textContent = state.configurationMessage || (state.missing.length
        ? `Sample flags are safe to explore. Add ${state.missing.join(", ")} in Vercel when you're ready to connect.`
        : "Explore the control room with realistic sample flags. Connect your own environment securely when you’re ready.");
      action.textContent = "View setup →";
      chipText.textContent = "Demo snapshot";
      activityLabel.textContent = "SAMPLE";
    }
  }

  function formatValue(value) {
    if (value === null || value === undefined || value === "") return "No value";
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch {
        return "JSON value";
      }
    }
    return String(value);
  }

  function iconForFlag(flag, index) {
    const icons = ["◈", "✳", "↗", "⌁", "◉", "◇", "⊹", "⌘"];
    return icons[index % icons.length];
  }

  function visibleFlags() {
    const query = document.getElementById("flag-search").value.trim().toLowerCase();
    let flags = state.flags.filter((flag) => {
      const matchesFilter = filter === "all" || (filter === "enabled" ? flag.enabled : !flag.enabled);
      const haystack = `${flag.name} ${flag.key} ${flag.description} ${flag.area}`.toLowerCase();
      return matchesFilter && (!query || haystack.includes(query));
    });
    if (sortAlphabetically) flags = [...flags].sort((a, b) => a.name.localeCompare(b.name));
    return flags;
  }

  function renderFlags() {
    const list = document.getElementById("flag-list");
    const empty = document.getElementById("empty-state");
    const flags = visibleFlags();
    list.replaceChildren();

    flags.forEach((flag, index) => {
      const row = document.createElement("article");
      row.className = "flag-row";
      const symbol = document.createElement("span");
      symbol.className = "flag-symbol";
      symbol.setAttribute("aria-hidden", "true");
      symbol.textContent = iconForFlag(flag, index);

      const main = document.createElement("span");
      main.className = "flag-main";
      const name = document.createElement("span");
      name.className = "flag-name";
      name.textContent = flag.name;
      const key = document.createElement("code");
      key.className = "flag-key";
      key.textContent = flag.key;
      const description = document.createElement("span");
      description.className = "flag-description";
      description.textContent = flag.description;
      main.append(name, key, description);

      const area = document.createElement("span");
      area.className = "flag-area";
      area.textContent = flag.area || "Feature";

      const value = document.createElement("span");
      value.className = "flag-value";
      const valueLabel = document.createElement("span");
      valueLabel.textContent = "VALUE";
      const valueChip = document.createElement("code");
      valueChip.className = `value-chip${flag.enabled ? " enabled" : ""}`;
      valueChip.textContent = formatValue(flag.value);
      value.append(valueLabel, valueChip);

      const switchCell = document.createElement("span");
      switchCell.className = "flag-switch-cell";
      const toggle = document.createElement("button");
      toggle.className = "switch";
      toggle.type = "button";
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(Boolean(flag.enabled)));
      toggle.setAttribute("aria-label", `${flag.enabled ? "Disable" : "Enable"} ${flag.name}`);
      toggle.title = state.mode === "demo"
        ? "Demo only. Connect Flagsmith to change a real flag."
        : `Set ${flag.name} ${flag.enabled ? "off" : "on"}`;
      toggle.disabled = state.mode === "locked" || state.mode === "error" || (state.mode === "live" && !flag.stateId);
      toggle.addEventListener("click", () => toggleFlag(flag));
      switchCell.append(toggle);
      row.append(symbol, main, area, value, switchCell);
      list.append(row);
    });

    empty.hidden = flags.length !== 0;
    document.getElementById("visible-count").textContent = String(flags.length).padStart(2, "0");
    document.getElementById("list-footer-copy").textContent = flags.length === state.flags.length
      ? `Showing all ${state.flags.length} feature flags`
      : `Showing ${flags.length} of ${state.flags.length} feature flags`;
    document.getElementById("show-all-button").hidden = filter === "all" && !document.getElementById("flag-search").value.trim();
  }

  function renderStats() {
    const enabled = state.flags.filter((flag) => flag.enabled).length;
    document.getElementById("stat-total").textContent = String(state.flags.length).padStart(2, "0");
    document.getElementById("stat-enabled").textContent = String(enabled).padStart(2, "0");
    document.getElementById("stat-progress").textContent = String(state.flags.length - enabled).padStart(2, "0");
    document.getElementById("stat-total-hint").textContent = state.mode === "live" ? "in connected environment" : "in this demo environment";
    document.getElementById("stat-environment").textContent = state.environment;
    document.getElementById("nav-flag-count").textContent = String(state.flags.length).padStart(2, "0");
  }

  function renderActivity() {
    const activityList = document.getElementById("activity-list");
    const entries = recentActivity.length
      ? recentActivity.slice(0, 3)
      : state.mode === "demo"
        ? ACTIVITY_SEED
        : [];
    activityList.replaceChildren();
    if (!entries.length) {
      const empty = document.createElement("p");
      empty.className = "activity-empty";
      empty.textContent = state.mode === "live"
        ? "No changes made in this tab yet. Your Flagsmith audit history lives in the Flagsmith project."
        : "No recent activity to show.";
      activityList.append(empty);
      return;
    }

    entries.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "activity-item";
      const avatar = document.createElement("span");
      avatar.className = `activity-avatar${entry.tone ? ` ${entry.tone}` : ""}`;
      avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = entry.initials;
      const copy = document.createElement("span");
      copy.className = "activity-copy";
      const action = document.createElement("span");
      const actor = document.createElement("strong");
      actor.textContent = entry.person;
      action.append(actor, ` ${entry.action} `);
      const code = document.createElement("code");
      code.textContent = entry.key;
      action.append(code);
      const description = document.createElement("span");
      description.textContent = entry.description;
      copy.append(action, description);
      const time = document.createElement("span");
      time.className = "activity-time";
      time.textContent = entry.time;
      item.append(avatar, copy, time);
      activityList.append(item);
    });
  }

  function renderAll() {
    renderFlags();
    renderStats();
    renderActivity();
    renderSetupStatus();
  }

  async function toggleFlag(flag) {
    const previousValue = flag.enabled;
    const updatedValue = !previousValue;
    flag.enabled = updatedValue;
    renderFlags();
    renderStats();

    if (state.mode === "demo" || state.mode === "error") {
      if (state.mode === "demo") saveDemoFlags();
      recentActivity.unshift({
        initials: "AC",
        tone: "",
        person: state.mode === "demo" ? "Demo mode" : "Preview",
        action: updatedValue ? "enabled" : "disabled",
        key: flag.key,
        time: "just now",
        description: state.mode === "demo" ? "A local preview change. No Flagsmith environment was touched." : "Preview change only. Connect Flagsmith to update a real feature.",
      });
      renderActivity();
      showToast(state.mode === "demo" ? `${flag.name} changed in the local demo only.` : "Preview only. Connect Flagsmith to change a real flag.");
      return;
    }

    const toggle = [...document.querySelectorAll(".switch")].find((button) => button.getAttribute("aria-label")?.includes(flag.name));
    if (toggle) toggle.disabled = true;
    try {
      const response = await fetch("/api/flags", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Dashboard-Password": dashboardPassword,
        },
        body: JSON.stringify({ stateId: flag.stateId, enabled: updatedValue }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || `Flagsmith could not update that flag (${response.status}).`);
      recentActivity.unshift({
        initials: "YOU",
        tone: "",
        person: "You",
        action: updatedValue ? "enabled" : "disabled",
        key: flag.key,
        time: "just now",
        description: "Updated in the connected Flagsmith environment.",
      });
      showToast(`${flag.name} ${updatedValue ? "enabled" : "disabled"} in ${state.environment}.`);
    } catch (error) {
      flag.enabled = previousValue;
      showToast(error instanceof Error ? error.message : "Could not update Flagsmith. The switch was restored.");
    } finally {
      renderAll();
    }
  }

  function showSetupError(message) {
    const element = document.getElementById("setup-error");
    element.textContent = message;
    element.hidden = false;
  }

  function clearSetupError() {
    const element = document.getElementById("setup-error");
    element.textContent = "";
    element.hidden = true;
  }

  function renderSetupStatus() {
    const missing = new Set(state.missing);
    for (const item of REQUIRED_ENV) {
      const element = document.getElementById(item.element);
      const configured = !missing.has(item.variable);
      element.textContent = configured ? "Configured" : "Required";
      element.classList.toggle("configured", configured);
    }
    if (state.mode === "error" && state.connectionError) showSetupError(state.connectionError);
    else if (!document.getElementById("password-form").hidden) clearSetupError();
  }

  function openSetup() {
    clearSetupError();
    document.getElementById("setup-backdrop").hidden = false;
    if (state.mode === "locked") {
      document.getElementById("dashboard-password").focus();
    } else {
      document.getElementById("setup-close").focus();
    }
  }

  function closeSetup() {
    document.getElementById("setup-backdrop").hidden = true;
    clearSetupError();
  }

  document.getElementById("setup-button").addEventListener("click", openSetup);
  document.getElementById("integration-action").addEventListener("click", openSetup);
  document.getElementById("setup-close").addEventListener("click", closeSetup);
  document.getElementById("setup-done").addEventListener("click", closeSetup);
  document.getElementById("setup-backdrop").addEventListener("click", (event) => {
    if (event.target.id === "setup-backdrop") closeSetup();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !document.getElementById("setup-backdrop").hidden) closeSetup();
    if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      document.getElementById("flag-search").focus();
    }
  });

  document.getElementById("password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    dashboardPassword = document.getElementById("dashboard-password").value;
    clearSetupError();
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    button.textContent = "Checking…";
    try {
      const { response, data } = await fetchFlags();
      if (!response.ok) throw new Error(data.message || "The password could not unlock the dashboard.");
      if (data.mode !== "live") throw new Error("Flagsmith environment variables are not configured in Vercel yet.");
      state = {
        mode: "live",
        flags: data.flags,
        environment: data.environment || "Connected environment",
        missing: [],
        connectionError: "",
        configurationMessage: "",
      };
      document.getElementById("dashboard-password").value = "";
      closeSetup();
      updateConnection();
      renderAll();
      showToast(`Connected to ${state.environment}. Live flag data is ready.`);
    } catch (error) {
      dashboardPassword = "";
      showSetupError(error instanceof Error ? error.message : "Could not connect to Flagsmith.");
    } finally {
      button.disabled = false;
      button.innerHTML = 'Unlock live flags <span aria-hidden="true">→</span>';
    }
  });

  document.getElementById("refresh-button").addEventListener("click", () => loadFlags());
  document.getElementById("flag-search").addEventListener("input", renderFlags);
  document.querySelectorAll(".filter-tab").forEach((button) => {
    button.addEventListener("click", () => {
      filter = button.dataset.filter;
      document.querySelectorAll(".filter-tab").forEach((item) => {
        const selected = item === button;
        item.classList.toggle("active", selected);
        item.setAttribute("aria-pressed", String(selected));
      });
      renderFlags();
    });
  });
  document.getElementById("show-all-button").addEventListener("click", () => {
    filter = "all";
    document.getElementById("flag-search").value = "";
    document.querySelectorAll(".filter-tab").forEach((item) => {
      const selected = item.dataset.filter === "all";
      item.classList.toggle("active", selected);
      item.setAttribute("aria-pressed", String(selected));
    });
    renderFlags();
  });
  document.getElementById("sort-button").addEventListener("click", () => {
    sortAlphabetically = !sortAlphabetically;
    document.getElementById("sort-button").setAttribute("aria-label", sortAlphabetically ? "Restore original flag order" : "Sort flags alphabetically");
    renderFlags();
  });
  document.getElementById("create-flag-button").addEventListener("click", () => {
    if (state.mode === "live") {
      showToast("Create a flag in your Flagsmith project, then refresh to manage it here.");
    } else {
      showToast("Demo controls are for previews. Connect Flagsmith to manage real feature flags.");
    }
  });

  updateConnection();
  renderAll();
  loadFlags({ quiet: true });
})();
