(() => {
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();
  const palette = ["--accent", "--warm", "--cool", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"].map(
    (name) => (name.startsWith("--") ? token(name) : name),
  );
  const sections = JSON.parse(document.getElementById("deck-sections").textContent);
  const footer = {
    root: document.querySelector(".reveal"),
    section: document.querySelector(".deck-section"),
    page: document.querySelector(".deck-page"),
  };
  const charts = new Map();
  const compact = new Intl.NumberFormat("en", { notation: "compact" });
  const powerOfTen = (value) => value >= 1 && Math.abs(Math.log10(value) % 1) < 1e-9;

  const ratio = () => Math.min(4, (window.devicePixelRatio || 1) * Math.max(1, Reveal.getScale()));

  const withAlpha = (hex, alpha) => {
    const value = hex.replace("#", "");
    const [r, g, b] = [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16));
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  const themed = (spec) => {
    const config = structuredClone(spec);
    const round = config.type === "pie" || config.type === "doughnut" || config.type === "polarArea";
    config.data.datasets.forEach((dataset, index) => {
      const color = palette[index % palette.length];
      if (round) {
        dataset.backgroundColor ??= dataset.data.map((_, at) => palette[at % palette.length]);
        dataset.borderColor ??= token("--paper");
        dataset.borderWidth ??= 2;
        return;
      }
      dataset.backgroundColor ??= config.type === "line" || config.type === "radar" ? withAlpha(color, 0.14) : color;
      dataset.borderColor ??= color;
      dataset.borderWidth ??= config.type === "bar" ? 0 : 2.5;
      dataset.borderRadius ??= config.type === "bar" ? 4 : undefined;
      dataset.pointRadius ??= config.type === "line" ? 4 : undefined;
      dataset.tension ??= config.type === "line" ? 0.3 : undefined;
    });
    config.options = config.options ?? {};
    Object.values(config.options.scales ?? {}).forEach((scale) => {
      if (scale.type === "logarithmic") {
        scale.ticks = {
          callback: (value) => (powerOfTen(value) ? compact.format(value) : null),
          ...(scale.ticks ?? {}),
        };
      }
    });
    config.options.responsive = false;
    config.options.devicePixelRatio = ratio();
    const animation = config.options.animation;
    config.options.animation =
      animation === false ? false : { duration: 900, easing: "easeOutQuart", ...(animation ?? {}) };
    config.options.plugins = config.options.plugins ?? {};
    const legend = config.options.plugins.legend;
    config.options.plugins.legend =
      legend === false
        ? false
        : {
            display: config.data.datasets.length > 1 || round,
            position: "top",
            align: "start",
            ...(legend ?? {}),
            labels: { usePointStyle: true, pointStyle: "rectRounded", padding: 18, ...(legend?.labels ?? {}) },
          };
    return config;
  };

  const drawCharts = (slide) => {
    slide.querySelectorAll("figure.chart").forEach((figure) => {
      charts.get(figure)?.destroy();
      const spec = JSON.parse(figure.querySelector("script").textContent);
      const canvas = figure.querySelector("canvas");
      canvas.width = figure.offsetWidth;
      canvas.height = figure.offsetHeight;
      charts.set(figure, new Chart(canvas, themed(spec)));
    });
  };

  const resizeCharts = () => {
    charts.forEach((chart, figure) => {
      chart.options.devicePixelRatio = ratio();
      chart.resize(figure.offsetWidth, figure.offsetHeight);
    });
  };

  const clearCharts = (slide) => {
    slide?.querySelectorAll("figure.chart").forEach((figure) => {
      charts.get(figure)?.destroy();
      charts.delete(figure);
    });
  };

  const showStep = (block) => {
    const steps = JSON.parse(block.dataset.steps);
    const shown = block.querySelectorAll(".code-step.visible").length;
    const lit = new Set(shown > 0 ? steps[shown - 1] : []);
    block.classList.toggle("stepping", shown > 0);
    block.querySelectorAll(".line").forEach((line) => {
      line.classList.toggle("lit", lit.has(Number(line.dataset.line)));
    });
  };

  const showSteps = (slide) => {
    slide?.querySelectorAll(".code-block[data-steps]").forEach(showStep);
  };

  const orient = (slide) => {
    const kind = slide.dataset.kind;
    const number = Number(slide.dataset.section);
    footer.root.classList.toggle("is-bold", kind === "cover" || kind === "section");
    footer.section.textContent = number > 0 && kind !== "section" ? sections[number] ?? "" : "";
    footer.page.textContent = `${Reveal.getIndices(slide).h + 1} / ${Reveal.getTotalSlides()}`;
  };

  Chart.defaults.font.family = token("--sans");
  Chart.defaults.font.size = 16;
  Chart.defaults.color = token("--ink-2");
  Chart.defaults.borderColor = token("--rule");
  Chart.defaults.scale.grid.color = token("--rule");
  Chart.defaults.scale.border.display = false;
  Chart.defaults.plugins.tooltip.backgroundColor = token("--ink");
  Chart.defaults.plugins.tooltip.padding = 12;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;

  Reveal.initialize({
    hash: true,
    width: 1280,
    height: 720,
    margin: 0.04,
    center: false,
    controls: true,
    progress: true,
    slideNumber: false,
    transition: "fade",
    transitionSpeed: "fast",
    backgroundTransition: "fade",
    plugins: [RevealNotes],
  });

  const skip = (offset) => {
    const target = Reveal.getIndices().h + offset;
    if (target >= 0 && target < Reveal.getTotalSlides()) {
      Reveal.slide(target, 0, -1);
    }
  };

  Reveal.addKeyBinding({ keyCode: 84, key: "T", description: "Contents" }, () => Reveal.slide(1));
  Reveal.addKeyBinding({ keyCode: 40, key: "↓", description: "Next slide, from its start" }, () => skip(1));
  Reveal.addKeyBinding({ keyCode: 38, key: "↑", description: "Previous slide, from its start" }, () => skip(-1));

  Reveal.on("ready", ({ currentSlide }) => {
    orient(currentSlide);
    drawCharts(currentSlide);
    showSteps(currentSlide);
  });

  Reveal.on("slidechanged", ({ currentSlide, previousSlide }) => {
    clearCharts(previousSlide);
    orient(currentSlide);
    drawCharts(currentSlide);
    showSteps(currentSlide);
  });

  Reveal.on("resize", resizeCharts);
  Reveal.on("fragmentshown", () => showSteps(Reveal.getCurrentSlide()));
  Reveal.on("fragmenthidden", () => showSteps(Reveal.getCurrentSlide()));
})();
