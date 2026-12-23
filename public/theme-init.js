(() => {
  try {
    const validPalettes = new Set([
      "teal",
      "cobalt",
      "emerald",
      "amber",
      "rose",
      "violet",
      "sky",
      "mono",
    ]);
    const validDensities = new Set(["compact", "default", "comfortable"]);
    const validRadii = new Set(["sharp", "default", "round"]);

    const rawPalette = localStorage.getItem("tailcn-color-theme") || "teal";
    document.documentElement.dataset.colorTheme = validPalettes.has(rawPalette)
      ? rawPalette
      : "teal";

    const rawDensity = localStorage.getItem("tailcn-ui-density") || "default";
    document.documentElement.dataset.density = validDensities.has(rawDensity)
      ? rawDensity
      : "default";

    const rawRadius = localStorage.getItem("tailcn-ui-radius") || "default";
    document.documentElement.dataset.radius = validRadii.has(rawRadius)
      ? rawRadius
      : "default";

    const mode = localStorage.getItem("tailcn-theme") || "system";
    const sysDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (mode === "dark" || (mode === "system" && sysDark)) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  } catch {
    /* ignore storage restrictions */
  }
})();
