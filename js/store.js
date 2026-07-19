const KEY = "opsdash.settings.v1";

const DEFAULTS = {
  githubToken: "",
  rakuten: { appId: "", accessKey: "", affiliateId: "" },
  accounts: [],
  activeAccountId: null,
  demo: false,
};

let cache = null;

export function getSettings() {
  if (!cache) {
    try {
      cache = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    } catch {
      cache = { ...DEFAULTS };
    }
  }
  return cache;
}

export function saveSettings(patch) {
  cache = { ...getSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(cache));
  return cache;
}

export function activeAccount() {
  const s = getSettings();
  return s.accounts.find((a) => a.id === s.activeAccountId) || s.accounts[0] || null;
}

export function isConfigured() {
  const s = getSettings();
  return s.demo || (s.githubToken && s.accounts.length > 0);
}
