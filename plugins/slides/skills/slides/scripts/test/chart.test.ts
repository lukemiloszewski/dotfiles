import { describe, expect, test } from "bun:test";
import { readChart } from "../chart.ts";

const chart = (value: unknown): string => JSON.stringify(value);
const series = (label: string, data: number[]) => ({ label, data });

describe("readChart", () => {
  test("accepts a labelled bar chart", () => {
    const spec = readChart(chart({ type: "bar", data: { labels: ["a", "b"], datasets: [series("n", [1, 2])] } }));

    expect(spec.type).toBe("bar");
  });

  test.each([
    [{ y: { type: "logarithmic", min: 1 } }, undefined],
    [{ y: { min: 0 } }, undefined],
    [{ y: { min: -5 } }, undefined],
  ])("lets a bar chart's value axis %j include zero", (scales) => {
    const spec = { type: "bar", data: { labels: ["a"], datasets: [series("n", [1])] }, options: { scales } };

    expect(readChart(chart(spec)).type).toBe("bar");
  });

  test.each([
    ["{", /does not parse/],
    [
      chart({ type: "bar", data: { labels: ["a"], datasets: [series("n", [9])] }, options: { scales: { y: { min: 5 } } } }),
      /start a bar chart's value axis at zero/,
    ],
    [
      chart({
        type: "bar",
        data: { labels: ["a"], datasets: [series("n", [9])] },
        options: { indexAxis: "y", scales: { x: { beginAtZero: false } } },
      }),
      /start a bar chart's value axis at zero/,
    ],
    [chart({ type: "sankey", data: { datasets: [] } }), /type must be one of/],
    [chart({ type: "bar", data: { labels: ["a"], datasets: [series("n", [1, 2])] } }), /2 values for 1 labels/],
    [
      chart({ type: "line", data: { labels: ["a"], datasets: [{ data: [1] }, { data: [2] }] } }),
      /needs a label/,
    ],
    [
      chart({
        type: "line",
        data: { labels: ["a"], datasets: [series("x", [1])] },
        options: { scales: { y: {}, y1: {} } },
      }),
      /one value axis/,
    ],
    [
      chart({ type: "bar", data: { labels: ["a"], datasets: [{ label: "n", type: "sankey", data: [1] }] } }),
      /dataset 1 type must be one of/,
    ],
    [
      chart({
        type: "bar",
        data: { labels: ["a"], datasets: [series("x", [1])] },
        options: { indexAxis: "y", scales: { x: {}, x2: {} } },
      }),
      /one value axis/,
    ],
  ])("refuses %s", (source, message) => {
    expect(() => readChart(source)).toThrow(message);
  });
});
