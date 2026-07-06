import type { Bundle, DiagnosticReport } from "fhir/r4";

export interface ReportSummary {
  id: string;
  title: string;
  status: string;
  conclusion: string;
  issuedAt: Date | null;
  issuedAtDisplay: string;
  encounterId: string | null;
  basedOnReferences: string[];
  bodySiteTerms: string[];
  tokens: string[];
  resource: DiagnosticReport;
}

export interface LinkedReportPair {
  radiologyReport: ReportSummary;
  pathologyReport: ReportSummary | null;
  daysToFollowUp: number | null;
  confidence: "high" | "medium" | "low";
  rationale: string[];
}

export type ReportMatchMode = "comprehensive" | "date-only";

const REPORT_DATE_FALLBACK = "Unknown date";

function parseReferenceId(reference: string | undefined): string | null {
  if (!reference) {
    return null;
  }

  const cleaned = reference.split("#")[0].trim();
  if (!cleaned) {
    return null;
  }

  const parts = cleaned.split("/").filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3);
}

function getReportDate(report: DiagnosticReport): Date | null {
  const candidate =
    report.issued ||
    report.effectiveDateTime ||
    report.effectivePeriod?.end ||
    report.effectivePeriod?.start ||
    report.meta?.lastUpdated;

  if (!candidate) {
    return null;
  }

  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getDisplayTitle(report: DiagnosticReport): string {
  return (
    report.code?.text ||
    report.code?.coding?.[0]?.display ||
    report.conclusionCode?.[0]?.text ||
    report.conclusionCode?.[0]?.coding?.[0]?.display ||
    "Untitled report"
  );
}

function getBodySiteTerms(report: DiagnosticReport): string[] {
  return (
    report.code?.coding
      ?.flatMap((coding) => [coding.display, coding.code])
      .filter((value): value is string => Boolean(value))
      .map((value) => value.toLowerCase()) || []
  );
}

function createSummary(report: DiagnosticReport): ReportSummary {
  const issuedAt = getReportDate(report);
  const title = getDisplayTitle(report);
  const conclusion = report.conclusion || "No conclusion documented";

  const textCandidates = [
    title,
    conclusion,
    report.code?.text,
    report.code?.coding?.map((coding) => coding.display).join(" "),
    report.code?.coding?.map((coding) => coding.code).join(" "),
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ");

  return {
    id: report.id || "unknown",
    title,
    status: report.status || "unknown",
    conclusion,
    issuedAt,
    issuedAtDisplay: issuedAt
      ? issuedAt.toLocaleDateString()
      : REPORT_DATE_FALLBACK,
    encounterId: parseReferenceId(report.encounter?.reference),
    basedOnReferences:
      report.basedOn
        ?.map((reference) => parseReferenceId(reference.reference))
        .filter((value): value is string => Boolean(value)) || [],
    bodySiteTerms: getBodySiteTerms(report),
    tokens: tokenize(textCandidates),
    resource: report,
  };
}

function getSharedValueCount(left: string[], right: string[]): number {
  const rightSet = new Set(right);
  return left.reduce((count, item) => (rightSet.has(item) ? count + 1 : count), 0);
}

function getDaysBetween(start: Date, end: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / msPerDay));
}

interface MatchResult {
  score: number;
  daysToFollowUp: number;
  rationale: string[];
}

function scoreMatch(
  radiology: ReportSummary,
  pathology: ReportSummary,
  matchMode: ReportMatchMode
): MatchResult | null {
  if (!radiology.issuedAt || !pathology.issuedAt) {
    return null;
  }

  if (pathology.issuedAt.getTime() < radiology.issuedAt.getTime()) {
    return null;
  }

  let score = 0;
  const rationale: string[] = [];

  const daysToFollowUp = getDaysBetween(radiology.issuedAt, pathology.issuedAt);

  if (matchMode === "date-only") {
    // Date-only mode intentionally ignores content/context and prioritizes the
    // earliest subsequent pathology as a starting review workflow.
    if (daysToFollowUp <= 7) {
      score += 80;
      rationale.push("Earliest pathology follow-up within 7 days");
    } else if (daysToFollowUp <= 30) {
      score += 65;
      rationale.push("Earliest pathology follow-up within 30 days");
    } else if (daysToFollowUp <= 90) {
      score += 50;
      rationale.push("Earliest pathology follow-up within 90 days");
    } else if (daysToFollowUp <= 365) {
      score += 35;
      rationale.push("Earliest pathology follow-up within 1 year");
    } else {
      score += 20;
      rationale.push("Earliest pathology follow-up after 1 year");
    }

    return { score, daysToFollowUp, rationale };
  }

  if (pathology.basedOnReferences.includes(radiology.id)) {
    score += 70;
    rationale.push("Pathology report references the radiology report");
  }

  if (radiology.encounterId && radiology.encounterId === pathology.encounterId) {
    score += 30;
    rationale.push("Shared encounter context");
  }

  const sharedBodySites = getSharedValueCount(
    radiology.bodySiteTerms,
    pathology.bodySiteTerms
  );
  if (sharedBodySites > 0) {
    score += Math.min(30, sharedBodySites * 10);
    rationale.push("Shared anatomical/body-site terminology");
  }

  const sharedTokens = getSharedValueCount(radiology.tokens, pathology.tokens);
  if (sharedTokens > 0) {
    score += Math.min(20, sharedTokens * 2);
    rationale.push("Similar report terminology");
  }

  if (daysToFollowUp <= 7) {
    score += 22;
    rationale.push("Pathology followed within 7 days");
  } else if (daysToFollowUp <= 30) {
    score += 14;
    rationale.push("Pathology followed within 30 days");
  } else if (daysToFollowUp <= 90) {
    score += 8;
    rationale.push("Pathology followed within 90 days");
  } else if (daysToFollowUp > 365) {
    score -= 20;
  }

  if (score < 25) {
    return null;
  }

  return { score, daysToFollowUp, rationale };
}

function confidenceFromScore(score: number): "high" | "medium" | "low" {
  if (score >= 70) {
    return "high";
  }

  if (score >= 45) {
    return "medium";
  }

  return "low";
}

export function extractDiagnosticReports(bundle: Bundle | undefined): DiagnosticReport[] {
  if (!bundle?.entry?.length) {
    return [];
  }

  return bundle.entry
    .map((entry) => entry.resource)
    .filter(
      (resource): resource is DiagnosticReport =>
        resource?.resourceType === "DiagnosticReport"
    );
}

export function buildLinkedReportPairs(
  radiologyBundle: Bundle | undefined,
  pathologyBundle: Bundle | undefined,
  options?: { matchMode?: ReportMatchMode }
): LinkedReportPair[] {
  const matchMode = options?.matchMode ?? "comprehensive";

  const radiologyReports = extractDiagnosticReports(radiologyBundle)
    .map(createSummary)
    .sort((left, right) => {
      const leftDate = left.issuedAt?.getTime() ?? 0;
      const rightDate = right.issuedAt?.getTime() ?? 0;
      return rightDate - leftDate;
    });

  const pathologyReports = extractDiagnosticReports(pathologyBundle)
    .map(createSummary)
    .sort((left, right) => {
      const leftDate = left.issuedAt?.getTime() ?? 0;
      const rightDate = right.issuedAt?.getTime() ?? 0;
      return leftDate - rightDate;
    });

  const usedPathologyIds = new Set<string>();

  return radiologyReports.map((radiologyReport) => {
    let bestPathology: ReportSummary | null = null;
    let bestScore = -Infinity;
    let bestDaysToFollowUp: number | null = null;
    let bestRationale: string[] = [];

    for (const pathologyReport of pathologyReports) {
      if (usedPathologyIds.has(pathologyReport.id)) {
        continue;
      }

      const match = scoreMatch(radiologyReport, pathologyReport, matchMode);
      if (!match) {
        continue;
      }

      if (match.score > bestScore) {
        bestPathology = pathologyReport;
        bestScore = match.score;
        bestDaysToFollowUp = match.daysToFollowUp;
        bestRationale = match.rationale;
      }
    }

    if (bestPathology) {
      usedPathologyIds.add(bestPathology.id);
      return {
        radiologyReport,
        pathologyReport: bestPathology,
        daysToFollowUp: bestDaysToFollowUp,
        confidence: confidenceFromScore(bestScore),
        rationale: bestRationale,
      };
    }

    return {
      radiologyReport,
      pathologyReport: null,
      daysToFollowUp: null,
      confidence: "low",
      rationale: ["No confidently linked pathology follow-up report found"],
    };
  });
}
