const DEFAULT_API_URL = "https://api.flagsmith.com/api/v1";
const REQUIRED_SETTINGS = [
  "FLAGSMITH_API_TOKEN",
  "FLAGSMITH_ENVIRONMENT_ID",
  "FLAGSMITH_DASHBOARD_PASSWORD",
];

function sendJson(res, status, body) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.status(status).json(body);
}

function configuration() {
  const missing = REQUIRED_SETTINGS.filter((name) => !process.env[name]?.trim());
  const environmentId = Number(process.env.FLAGSMITH_ENVIRONMENT_ID);
  let configurationMessage = "";

  if (!missing.includes("FLAGSMITH_ENVIRONMENT_ID") && !Number.isSafeInteger(environmentId)) {
    missing.push("FLAGSMITH_ENVIRONMENT_ID");
    configurationMessage = "FLAGSMITH_ENVIRONMENT_ID must be the numeric environment ID from Flagsmith.";
  }

  let baseUrl;
  try {
    baseUrl = new URL(process.env.FLAGSMITH_API_URL || DEFAULT_API_URL);
    if (baseUrl.protocol !== "https:") throw new Error("Unsupported protocol");
  } catch {
    return { error: "FLAGSMITH_API_URL must be a valid HTTPS URL.", missing };
  }

  return {
    missing,
    configurationMessage,
    token: process.env.FLAGSMITH_API_TOKEN?.trim(),
    environmentId,
    dashboardPassword: process.env.FLAGSMITH_DASHBOARD_PASSWORD,
    baseUrl: baseUrl.toString().replace(/\/+$/, ""),
  };
}

function missingConfigurationMessage(missing, configurationMessage) {
  return {
    code: "configuration_required",
    message: configurationMessage || "Flagsmith is not connected yet. Add the required server-side environment variables in Vercel to switch from the interactive demo to live flags.",
    missing,
  };
}

function requireDashboardPassword(req, config) {
  const supplied = req.headers["x-dashboard-password"];
  return typeof supplied === "string" && supplied.length > 0 && supplied === config.dashboardPassword;
}

function flagsmithError(status) {
  if (status === 401) return "Flagsmith rejected the management token. Check FLAGSMITH_API_TOKEN.";
  if (status === 403) return "This Flagsmith token does not have permission to manage this environment.";
  if (status === 404) return "The Flagsmith environment or feature state was not found. Check the environment ID.";
  if (status === 429) return "Flagsmith rate-limited this request. Wait a moment and try again.";
  return `Flagsmith returned an unexpected response (${status}).`;
}

async function requestFlagsmith(config, pathname, options = {}) {
  const response = await fetch(`${config.baseUrl}${pathname}`, {
    ...options,
    headers: {
      Accept: "application/json",
      Authorization: `Api-Key ${config.token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });

  if (!response.ok) {
    throw Object.assign(new Error(flagsmithError(response.status)), { status: response.status });
  }

  if (response.status === 204) return null;
  return response.json();
}

async function getResults(config, pathname) {
  const firstPage = await requestFlagsmith(config, pathname);
  if (Array.isArray(firstPage)) return firstPage;

  const results = [...(Array.isArray(firstPage?.results) ? firstPage.results : [])];
  let next = firstPage?.next;
  let pages = 0;
  const apiOrigin = new URL(config.baseUrl).origin;

  while (next && pages < 4) {
    const nextUrl = new URL(next, config.baseUrl);
    if (nextUrl.origin !== apiOrigin || !nextUrl.pathname.startsWith(new URL(config.baseUrl).pathname)) {
      throw new Error("Flagsmith returned an unexpected pagination URL.");
    }
    const basePath = new URL(config.baseUrl).pathname.replace(/\/+$/, "");
    const relativePath = nextUrl.pathname.slice(basePath.length) || "/";
    const page = await requestFlagsmith(config, `${relativePath}${nextUrl.search}`);
    results.push(...(Array.isArray(page?.results) ? page.results : []));
    next = page?.next;
    pages += 1;
  }

  return results;
}

function getDemoFlags() {
  return [
    { id: 101, stateId: 1001, name: "New recipe editor", key: "new_recipe_editor", description: "A faster, block-based editor for creating and editing recipes.", area: "Product", enabled: true, value: "editor-v2", owner: "Avery Chen", updated: "4 min ago", environment: "Production" },
    { id: 102, stateId: 1002, name: "Smart ingredient scaling", key: "smart_ingredient_scaling", description: "Scale quantities while keeping pantry-friendly measurements.", area: "AI & search", enabled: true, value: "true", owner: "Noah Williams", updated: "18 min ago", environment: "Production" },
    { id: 103, stateId: 1003, name: "Guided cooking mode", key: "guided_cooking_mode", description: "Step-by-step cooking view with hands-free timers.", area: "Mobile", enabled: false, value: "false", owner: "Mina Patel", updated: "1 hr ago", environment: "Production" },
    { id: 104, stateId: 1004, name: "Seasonal discovery feed", key: "seasonal_discovery_feed", description: "Recipes and ingredients tuned to the local season.", area: "Discovery", enabled: true, value: "true", owner: "Avery Chen", updated: "2 hr ago", environment: "Production" },
    { id: 105, stateId: 1005, name: "Shared shopping lists", key: "shared_shopping_lists", description: "Invite a household to plan one grocery list together.", area: "Collaboration", enabled: false, value: "false", owner: "Leo Martin", updated: "Yesterday", environment: "Production" },
    { id: 106, stateId: 1006, name: "Nutrition insights", key: "nutrition_insights", description: "An at-a-glance nutrition summary for saved recipes.", area: "Wellness", enabled: true, value: "summary", owner: "Noah Williams", updated: "Yesterday", environment: "Production" },
    { id: 107, stateId: 1007, name: "Community recipe notes", key: "community_recipe_notes", description: "Helpful notes shared by home cooks who made the dish.", area: "Community", enabled: true, value: "true", owner: "Mina Patel", updated: "2 days ago", environment: "Production" },
    { id: 108, stateId: 1008, name: "One-tap meal plan", key: "one_tap_meal_plan", description: "A weekly meal plan made from a few saved favorites.", area: "Experiments", enabled: false, value: "false", owner: "Leo Martin", updated: "3 days ago", environment: "Production" },
  ];
}

async function loadLiveFlags(config) {
  const environments = await getResults(config, "/environments/?page_size=100");
  const environment = environments.find((item) => Number(item.id) === config.environmentId);
  if (!environment) {
    throw Object.assign(new Error("That Flagsmith environment ID was not found for this token. Check FLAGSMITH_ENVIRONMENT_ID and token permissions."), { status: 404 });
  }

  const projectId = Number(environment.project);
  if (!Number.isSafeInteger(projectId)) {
    throw new Error("Flagsmith did not return a project for this environment.");
  }

  const featurePath = `/projects/${projectId}/features/?environment=${config.environmentId}&page_size=100`;
  const statePath = `/features/featurestates/?environment=${config.environmentId}`;
  const [features, states] = await Promise.all([
    getResults(config, featurePath),
    getResults(config, statePath),
  ]);
  const statesByFeature = new Map(states.map((state) => [Number(state.feature), state]));

  return {
    environment: environment.name || "Flagsmith environment",
    flags: features.map((feature) => {
      const state = statesByFeature.get(Number(feature.id));
      return {
        id: Number(feature.id),
        stateId: state?.id ?? null,
        name: feature.name || `Feature ${feature.id}`,
        key: feature.name || `feature_${feature.id}`,
        description: feature.description || "No description has been added in Flagsmith yet.",
        area: feature.type === 1 ? "Boolean" : "Remote config",
        enabled: Boolean(state?.enabled),
        value: state?.feature_state_value ?? feature.initial_value ?? null,
        owner: "Flagsmith",
        updated: state?.updated_at ? new Date(state.updated_at).toLocaleString() : "Environment default",
        environment: environment.name || "Connected environment",
      };
    }),
  };
}

function toSafeError(error) {
  const status = Number.isInteger(error?.status) ? error.status : 502;
  return { status, body: { code: "flagsmith_request_failed", message: error?.message || "Could not reach Flagsmith. Check the API URL and try again." } };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Vary", "X-Dashboard-Password");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return sendJson(res, 405, { code: "method_not_allowed", message: "Use GET or POST." });
  }

  const config = configuration();
  if (config.error) return sendJson(res, 500, { code: "invalid_configuration", message: config.error });
  if (config.missing.length) {
    return sendJson(res, 200, { mode: "demo", ...missingConfigurationMessage(config.missing, config.configurationMessage), environment: "Production · demo", flags: getDemoFlags() });
  }

  if (!requireDashboardPassword(req, config)) {
    return sendJson(res, 401, {
      code: "dashboard_password_required",
      message: "Enter the dashboard password configured for this Vercel deployment to view live Flagsmith data.",
    });
  }

  if (req.method === "GET") {
    try {
      const live = await loadLiveFlags(config);
      return sendJson(res, 200, { mode: "live", environment: live.environment, flags: live.flags });
    } catch (error) {
      const safe = toSafeError(error);
      return sendJson(res, safe.status, { ...safe.body, mode: "live" });
    }
  }

  const body = req.body;
  const stateId = Number(body?.stateId);
  if (!Number.isSafeInteger(stateId) || stateId < 1 || typeof body?.enabled !== "boolean") {
    return sendJson(res, 400, { code: "invalid_request", message: "A valid stateId and enabled value are required." });
  }

  try {
    const live = await loadLiveFlags(config);
    const target = live.flags.find((flag) => flag.stateId === stateId);
    if (!target) {
      return sendJson(res, 404, { code: "flag_state_not_found", message: "That feature state does not belong to the configured Flagsmith environment. Refresh the dashboard and try again." });
    }
    await requestFlagsmith(config, `/features/featurestates/${stateId}/`, {
      method: "PATCH",
      body: JSON.stringify({ enabled: body.enabled }),
    });
    return sendJson(res, 200, { ok: true, stateId, enabled: body.enabled });
  } catch (error) {
    const safe = toSafeError(error);
    return sendJson(res, safe.status, safe.body);
  }
}
