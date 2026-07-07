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

  it("allows multiple radiology reports to link to one pathology report", () => {
    const radiologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "rad-xray",
        status: "final",
        code: {
          text: "Chest X-ray",
          coding: [{ code: "RAD", display: "Radiology" }],
        },
        encounter: { reference: "Encounter/enc-chain" },
        issued: "2026-06-01T09:00:00Z",
        conclusion: "Pulmonary nodule, follow-up CT recommended",
      },
      {
        resourceType: "DiagnosticReport",
        id: "rad-ct",
        status: "final",
        code: {
          text: "CT Chest",
          coding: [{ code: "RAD", display: "Radiology" }],
        },
        encounter: { reference: "Encounter/enc-chain" },
        issued: "2026-06-05T10:00:00Z",
        conclusion: "Suspicious lesion, biopsy advised",
      },
    ]);

    const pathologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "pat-biopsy",
        status: "final",
        code: {
          text: "Lung biopsy pathology",
          coding: [{ code: "PATH", display: "Pathology" }],
        },
        encounter: { reference: "Encounter/enc-chain" },
        issued: "2026-06-10T12:00:00Z",
        conclusion: "Adenocarcinoma",
      },
    ]);

    const pairs = buildLinkedReportPairs(radiologyBundle, pathologyBundle);

    expect(pairs).toHaveLength(2);
    expect(pairs[0]?.pathologyReport?.id).toBe("pat-biopsy");
    expect(pairs[1]?.pathologyReport?.id).toBe("pat-biopsy");
  });

  it("uses identifier, relatesTo, and media comment signals with explicit rationale", () => {
    const radiologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "rad-100",
        status: "final",
        identifier: [{ system: "urn:case", value: "CASE-42" }],
        category: [
          {
            coding: [{ code: "RAD", display: "Radiology" }],
            text: "Radiology",
          },
        ],
        code: {
          text: "CT Abdomen",
          coding: [{ code: "RAD", display: "Radiology" }],
        },
        issued: "2026-07-01T08:00:00Z",
        conclusion: "Liver lesion seen",
      },
    ]);

    const pathologyBundle = createDiagnosticReportBundle([
      {
        resourceType: "DiagnosticReport",
        id: "pat-100",
        status: "final",
        identifier: [{ system: "urn:case", value: "CASE-42" }],
        category: [
          {
            coding: [{ code: "PATH", display: "Pathology" }],
            text: "Pathology",
          },
        ],
        code: {
          text: "Liver biopsy pathology",
          coding: [{ code: "PATH", display: "Pathology" }],
        },
        relatesTo: [{ target: { reference: "DiagnosticReport/rad-100" } }],
        media: [{ comment: "Correlates with CT finding in liver segment" }],
        issued: "2026-07-03T08:00:00Z",
        conclusion: "Metastatic adenocarcinoma",
      },
    ]);

    const pairs = buildLinkedReportPairs(radiologyBundle, pathologyBundle);

    expect(pairs[0]?.pathologyReport?.id).toBe("pat-100");
    expect(pairs[0]?.rationale.join(" ")).toContain("DiagnosticReport.relatesTo");
    expect(pairs[0]?.rationale.join(" ")).toContain("DiagnosticReport.identifier");
    expect(pairs[0]?.rationale.join(" ")).toContain("Category alignment");
  });
});
