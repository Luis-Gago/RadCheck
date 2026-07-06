import { describe, expect, it } from "vitest";
import type { Bundle } from "fhir/r4";
import { buildLinkedReportPairs, extractDiagnosticReports } from "./reportLinking";

function createDiagnosticReportBundle(reports: Record<string, unknown>[]): Bundle {
  return {
    resourceType: "Bundle",
    type: "searchset",
    total: reports.length,
    entry: reports.map((resource) => ({ resource })),
  } as unknown as Bundle;
}

describe("extractDiagnosticReports", () => {
  it("returns only DiagnosticReport resources", () => {
    const bundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "dr-1",
        status: "final",
        code: { text: "CT Chest" },
      },
      {
        resourceType: "Observation",
        id: "obs-1",
      },
    ]);

    const reports = extractDiagnosticReports(bundle);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.id).toBe("dr-1");
  });

  it("handles empty input", () => {
    expect(extractDiagnosticReports(undefined)).toEqual([]);
  });
});

describe("buildLinkedReportPairs", () => {
  it("links radiology and pathology reports when encounter and timeline align", () => {
    const radiologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "rad-1",
        status: "final",
        code: {
          text: "CT chest with contrast",
          coding: [{ system: "http://loinc.org", code: "24627-2", display: "CT chest" }],
        },
        encounter: { reference: "Encounter/enc-1" },
        issued: "2026-01-05T10:00:00Z",
        conclusion: "Right upper lobe lung mass",
      },
    ]);

    const pathologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "pat-1",
        status: "final",
        code: {
          text: "Lung biopsy pathology",
          coding: [{ code: "lung", display: "Lung" }],
        },
        encounter: { reference: "Encounter/enc-1" },
        issued: "2026-01-10T11:00:00Z",
        conclusion: "Adenocarcinoma confirmed",
      },
    ]);

    const pairs = buildLinkedReportPairs(radiologyBundle, pathologyBundle);

    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.radiologyReport.id).toBe("rad-1");
    expect(pairs[0]?.pathologyReport?.id).toBe("pat-1");
    expect(pairs[0]?.daysToFollowUp).toBe(5);
    expect(pairs[0]?.confidence === "high" || pairs[0]?.confidence === "medium").toBe(true);
  });

  it("does not link pathology that predates radiology", () => {
    const radiologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "rad-1",
        status: "final",
        code: { text: "MRI brain" },
        issued: "2026-02-20T10:00:00Z",
      },
    ]);

    const pathologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "pat-1",
        status: "final",
        code: { text: "Brain tissue pathology" },
        issued: "2026-02-01T10:00:00Z",
      },
    ]);

    const pairs = buildLinkedReportPairs(radiologyBundle, pathologyBundle);

    expect(pairs[0]?.pathologyReport).toBeNull();
    expect(pairs[0]?.daysToFollowUp).toBeNull();
  });

  it("uses basedOn reference as strongest signal", () => {
    const radiologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "rad-99",
        status: "final",
        code: { text: "Mammogram" },
        issued: "2026-03-01T09:00:00Z",
      },
    ]);

    const pathologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "pat-a",
        status: "final",
        code: { text: "Breast pathology" },
        issued: "2026-03-05T12:00:00Z",
        basedOn: [{ reference: "DiagnosticReport/rad-99" }],
      },
      {
        resourceType: "DiagnosticReport",
        id: "pat-b",
        status: "final",
        code: { text: "Breast pathology" },
        issued: "2026-03-03T12:00:00Z",
      },
    ]);

    const pairs = buildLinkedReportPairs(radiologyBundle, pathologyBundle);

    expect(pairs[0]?.pathologyReport?.id).toBe("pat-a");
    expect(pairs[0]?.confidence).toBe("high");
  });

  it("can switch to date-only matching mode", () => {
    const radiologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "rad-1",
        status: "final",
        code: { text: "CT abdomen" },
        issued: "2026-04-01T10:00:00Z",
      },
    ]);

    const pathologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "pat-nearest",
        status: "final",
        code: { text: "Pathology report" },
        issued: "2026-04-03T10:00:00Z",
      },
      {
        resourceType: "DiagnosticReport",
        id: "pat-later",
        status: "final",
        code: { text: "Pathology report" },
        issued: "2026-05-10T10:00:00Z",
      },
    ]);

    const pairs = buildLinkedReportPairs(radiologyBundle, pathologyBundle, {
      matchMode: "date-only",
    });

    expect(pairs[0]?.pathologyReport?.id).toBe("pat-nearest");
    expect(pairs[0]?.daysToFollowUp).toBe(2);
    expect(pairs[0]?.rationale.join(" ").toLowerCase()).toContain("earliest");
  });
});
