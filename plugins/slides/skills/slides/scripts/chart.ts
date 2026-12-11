export type ChartSpec = {
  type: string;
  data: { labels?: unknown[]; datasets: { label?: string; data: unknown[] }[] };
  options?: Record<string, unknown>;
};

export const CHART_TYPES = ["bar", "line", "doughnut", "pie", "radar", "scatter", "bubble", "polarArea"];
export const MAX_SERIES = 8;
export const MAX_PIE_SERIES = 1;

/** Read a ```chart block's JSON as a Chart.js config, refusing one that would draw wrongly. */
export function readChart(source: string): ChartSpec {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    throw new Error(`chart JSON does not parse: ${(error as Error).message}`);
  }
  if (!isRecord(parsed)) {
    throw new Error("a chart is a JSON object with type and data");
  }
  const { type, data, options } = parsed;
  if (typeof type !== "string" || !CHART_TYPES.includes(type)) {
    throw new Error(`chart type must be one of ${CHART_TYPES.join(", ")}`);
  }
  if (!isRecord(data) || !Array.isArray(data.datasets) || data.datasets.length === 0) {
    throw new Error("chart data needs at least one dataset");
  }
  if (data.datasets.length > MAX_SERIES) {
    throw new Error(`a chart holds at most ${MAX_SERIES} series; fold the rest into "Other"`);
  }
  if ((type === "pie" || type === "doughnut") && data.datasets.length > MAX_PIE_SERIES) {
    throw new Error("a pie or doughnut chart holds one dataset");
  }
  const pointwise = type === "scatter" || type === "bubble";
  const labels = data.labels;
  if (!pointwise && (!Array.isArray(labels) || labels.length === 0)) {
    throw new Error("chart data needs labels");
  }
  data.datasets.forEach((dataset, index) => {
    if (!isRecord(dataset) || !Array.isArray(dataset.data)) {
      throw new Error(`dataset ${index + 1} needs a data array`);
    }
    if (dataset.type !== undefined && (typeof dataset.type !== "string" || !CHART_TYPES.includes(dataset.type))) {
      throw new Error(`dataset ${index + 1} type must be one of ${CHART_TYPES.join(", ")}`);
    }
    if (!pointwise && Array.isArray(labels) && dataset.data.length !== labels.length) {
      throw new Error(
        `dataset ${index + 1} has ${dataset.data.length} values for ${labels.length} labels`,
      );
    }
    if (data.datasets.length > 1 && typeof dataset.label !== "string") {
      throw new Error(`dataset ${index + 1} needs a label: more than one series needs a legend`);
    }
  });
  if (options !== undefined && !isRecord(options)) {
    throw new Error("chart options must be an object");
  }
  const scales = isRecord(options) && isRecord(options.scales) ? Object.keys(options.scales) : [];
  const across = isRecord(options) && options.indexAxis === "y";
  const valueAxes = scales.filter((axis) => (across ? /^x/ : /^y/).test(axis));
  if (valueAxes.length > 1) {
    throw new Error("a chart has one value axis; split two measures into two charts");
  }
  const scaleOptions = isRecord(options) && isRecord(options.scales) ? options.scales : {};
  if (type === "bar" && valueAxes.some((axis) => cutsBars(scaleOptions[axis]))) {
    throw new Error("start a bar chart's value axis at zero: a bar's length is its value; use a line chart for change");
  }
  return parsed as ChartSpec;
}

function cutsBars(scale: unknown): boolean {
  if (!isRecord(scale) || scale.type === "logarithmic") {
    return false;
  }
  return scale.beginAtZero === false || (typeof scale.min === "number" && scale.min > 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
