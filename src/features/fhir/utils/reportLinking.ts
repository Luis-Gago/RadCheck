import type { Bundle, DiagnosticReport } from "fhir/r4";

export interface ReportSummary {
  id: string;
  subjectId: string | null;
  title: string;
  status: string;
  conclusion: string;
  issuedAt: Date | null;
  issuedAtDisplay: string;
  encounterId: string | null;
  basedOnReferences: string[];
  relatedReportReferences: string[];
  identifierValues: string[];
  categoryTokens: string[];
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

export const MATCH_CONFIG = {
  minScoreForMatch: 25,
  confidenceThresholds: {
    high: 70,
    medium: 45,
  },
  categoryMarkers: {
    radiology: ["rad", "radiology", "img", "imaging"],
    pathology: ["pat", "path", "pathology"],
  },
  weights: {
    dateOnly: {
      within7: 80,
      within30: 65,
      within90: 50,
      within365: 35,
      after365: 20,
    },
    relatesTo: 80,
    identifierPerMatch: 30,
    identifierMax: 60,
    basedOn: 70,
    categoryAligned: 15,
    categoryMismatchPenalty: -20,
    sharedEncounter: 30,
    sharedBodySitePerMatch: 10,
    sharedBodySiteMax: 30,
    sharedTokenPerMatch: 2,
    sharedTokenMax: 20,
    followUpDays: {
      within7: 22,
      within30: 14,
      within90: 8,
      beyond365Penalty: -20,
    },
  },
} as const;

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

function getCategoryTokens(report: DiagnosticReport): string[] {
  return (
    report.category
      ?.flatMap((category) => {
        const codingValues =
          category.coding
            ?.flatMap((coding) => [coding.code, coding.display])
            .filter((value): value is string => Boolean(value)) || [];

        return [...codingValues, category.text].filter(
          (value): value is string => Boolean(value)
        );
      })
      .map((value) => value.toLowerCase()) || []
  );
}

function getIdentifierValues(report: DiagnosticReport): string[] {
  return (
    report.identifier
      ?.flatMap((identifier) => {
        const values = [identifier.value];
        if (identifier.system && identifier.value) {
          values.push(`${identifier.system}|${identifier.value}`);
        }
        return values.filter((value): value is string => Boolean(value));
      })
      .map((value) => value.toLowerCase()) || []
  );
}

interface RelatesToLike {
  target?: { reference?: string; identifier?: { value?: string } };
  targetReference?: { reference?: string };
  targetIdentifier?: { value?: string };
  reference?: string;
}

function getRelatedReportReferences(report: DiagnosticReport): string[] {
  const relatesTo =
    (report as DiagnosticReport & { relatesTo?: RelatesToLike[] }).relatesTo ||
    [];

  const references = relatesTo
    .flatMap((relation) => [
      relation.target?.reference,
      relation.targetReference?.reference,
      relation.reference,
    ])
    .map((reference) => parseReferenceId(reference))
    .filter((value): value is string => Boolean(value));

  return Array.from(new Set(references));
}

function getMediaComments(report: DiagnosticReport): string[] {
  return (
    (
      report as DiagnosticReport & {
        media?: Array<{ comment?: string }>;
      }
    ).media
      ?.map((mediaEntry) => mediaEntry.comment)
      .filter((value): value is string => Boolean(value)) || []
  );
}

function hasAnyCategoryToken(tokens: string[], markers: readonly string[]): boolean {
  return tokens.some((token) => markers.some((marker) => token.includes(marker)));
}

function isRadiologyCategory(tokens: string[]): boolean {
  return hasAnyCategoryToken(tokens, MATCH_CONFIG.categoryMarkers.radiology);
}

function isPathologyCategory(tokens: string[]): boolean {
  return hasAnyCategoryToken(tokens, MATCH_CONFIG.categoryMarkers.pathology);
}

function createSummary(report: DiagnosticReport): ReportSummary {
  const issuedAt = getReportDate(report);
  const title = getDisplayTitle(report);
  const conclusion = report.conclusion || "No conclusion documented";

  const textCandidates = [
    title,
    conclusion,
    ...getMediaComments(report),
    report.code?.text,
    report.code?.coding?.map((coding) => coding.display).join(" "),
    report.code?.coding?.map((coding) => coding.code).join(" "),
  ]
    .filter((value): value is string => Boolean(value))
    .join(" ");

  return {
    id: report.id || "unknown",
    subjectId: parseReferenceId(report.subject?.reference),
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
    relatedReportReferences: getRelatedReportReferences(report),
    identifierValues: getIdentifierValues(report),
    categoryTokens: getCategoryTokens(report),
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

  if (
    radiology.subjectId &&
    pathology.subjectId &&
    radiology.subjectId !== pathology.subjectId
  ) {
    return null;
  }

  let score = 0;
  const rationale: string[] = [];

  const daysToFollowUp = getDaysBetween(radiology.issuedAt, pathology.issuedAt);

  if (matchMode === "date-only") {
    // Date-only mode intentionally ignores content/context and prioritizes the
    // earliest subsequent pathology as a starting review workflow.
    if (daysToFollowUp <= 7) {
      score += MATCH_CONFIG.weights.dateOnly.within7;
      rationale.push("Earliest pathology follow-up within 7 days");
    } else if (daysToFollowUp <= 30) {
      score += MATCH_CONFIG.weights.dateOnly.within30;
      rationale.push("Earliest pathology follow-up within 30 days");
    } else if (daysToFollowUp <= 90) {
      score += MATCH_CONFIG.weights.dateOnly.within90;
      rationale.push("Earliest pathology follow-up within 90 days");
    } else if (daysToFollowUp <= 365) {
      score += MATCH_CONFIG.weights.dateOnly.within365;
      rationale.push("Earliest pathology follow-up within 1 year");
    } else {
      score += MATCH_CONFIG.weights.dateOnly.after365;
      rationale.push("Earliest pathology follow-up after 1 year");
    }

    return { score, daysToFollowUp, rationale };
  }

  const hasRelatesToReference =
    pathology.relatedReportReferences.includes(radiology.id) ||
    radiology.relatedReportReferences.includes(pathology.id);
  if (hasRelatesToReference) {
    score += MATCH_CONFIG.weights.relatesTo;
    rationale.push("Direct DiagnosticReport.relatesTo linkage between reports");
  }

  const sharedIdentifiers = getSharedValueCount(
    radiology.identifierValues,
    pathology.identifierValues
  );
  if (sharedIdentifiers > 0) {
    score += Math.min(
      MATCH_CONFIG.weights.identifierMax,
      sharedIdentifiers * MATCH_CONFIG.weights.identifierPerMatch
    );
    rationale.push("Shared DiagnosticReport.identifier values");
  }

  if (pathology.basedOnReferences.includes(radiology.id)) {
    score += MATCH_CONFIG.weights.basedOn;
    rationale.push("Pathology report references the radiology report");
  }

  const radiologyLooksRadiology = isRadiologyCategory(radiology.categoryTokens);
  const pathologyLooksPathology = isPathologyCategory(pathology.categoryTokens);
  if (radiologyLooksRadiology && pathologyLooksPathology) {
    score += MATCH_CONFIG.weights.categoryAligned;
    rationale.push("Category alignment: radiology report paired with pathology report");
  }

  const radiologyLooksPathology = isPathologyCategory(radiology.categoryTokens);
  const pathologyLooksRadiology = isRadiologyCategory(pathology.categoryTokens);
  if (radiologyLooksPathology || pathologyLooksRadiology) {
    score += MATCH_CONFIG.weights.categoryMismatchPenalty;
    rationale.push("Category mismatch reduced confidence");
  }

  if (radiology.encounterId && radiology.encounterId === pathology.encounterId) {
    score += MATCH_CONFIG.weights.sharedEncounter;
    rationale.push("Shared encounter context");
  }

  const sharedBodySites = getSharedValueCount(
    radiology.bodySiteTerms,
    pathology.bodySiteTerms
  );
  if (sharedBodySites > 0) {
    score += Math.min(
      MATCH_CONFIG.weights.sharedBodySiteMax,
      sharedBodySites * MATCH_CONFIG.weights.sharedBodySitePerMatch
    );
    rationale.push("Shared anatomical/body-site terminology");
  }

  const sharedTokens = getSharedValueCount(radiology.tokens, pathology.tokens);
  if (sharedTokens > 0) {
    score += Math.min(
      MATCH_CONFIG.weights.sharedTokenMax,
      sharedTokens * MATCH_CONFIG.weights.sharedTokenPerMatch
    );
    rationale.push("Similar report terminology");
  }

  if (daysToFollowUp <= 7) {
    score += MATCH_CONFIG.weights.followUpDays.within7;
    rationale.push("Pathology followed within 7 days");
  } else if (daysToFollowUp <= 30) {
    score += MATCH_CONFIG.weights.followUpDays.within30;
    rationale.push("Pathology followed within 30 days");
  } else if (daysToFollowUp <= 90) {
    score += MATCH_CONFIG.weights.followUpDays.within90;
    rationale.push("Pathology followed within 90 days");
  } else if (daysToFollowUp > 365) {
    score += MATCH_CONFIG.weights.followUpDays.beyond365Penalty;
  }

  if (score < MATCH_CONFIG.minScoreForMatch) {
    return null;
  }

  return { score, daysToFollowUp, rationale };
}

function confidenceFromScore(score: number): "high" | "medium" | "low" {
  if (score >= MATCH_CONFIG.confidenceThresholds.high) {
    return "high";
  }

  if (score >= MATCH_CONFIG.confidenceThresholds.medium) {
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

  return radiologyReports.map((radiologyReport) => {
    let bestPathology: ReportSummary | null = null;
    let bestScore = -Infinity;
    let bestDaysToFollowUp: number | null = null;
    let bestRationale: string[] = [];

    for (const pathologyReport of pathologyReports) {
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
