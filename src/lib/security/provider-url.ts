const knownProviderHosts = new Set(["api.deepseek.com", "api.openai.com"]);

export function isAllowedProviderUrl(value: string) {
  try {
    const url = new URL(value);
    const extraHosts = (process.env.ALLOWED_MODEL_HOSTS ?? "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean);
    const hostAllowed = knownProviderHosts.has(url.hostname.toLowerCase()) || extraHosts.includes(url.hostname.toLowerCase());
    return url.protocol === "https:" && hostAllowed && !url.username && !url.password && (!url.port || url.port === "443");
  } catch {
    return false;
  }
}
