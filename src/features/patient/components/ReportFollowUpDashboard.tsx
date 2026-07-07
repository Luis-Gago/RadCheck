import { useMemo, useState } from "react";
import type { Bundle, Patient } from "fhir/r4";
import { FileScan, Microscope, Link2 } from "lucide-react";
import { DataCard } from "./DataCard";
import {
  buildLinkedReportPairs,
  type ReportMatchMode,
} from "../../fhir/utils/reportLinking";

interface ReportFollowUpDashboardProps {
  radiologyReportsData: Bundle | undefined;
  pathologyReportsData: Bundle | undefined;
  patientsData: Bundle | undefined;
  isLoadingRadiology: boolean;
  radiologyError: Error | null;
  isLoadingPathology: boolean;
  pathologyError: Error | null;
  isLoadingPatients: boolean;
  patientsError: Error | null;
}

function toCount(bundle: Bundle | undefined): number | undefined {
  if (!bundle) {
    return undefined;
  }

  return bundle.total ?? bundle.entry?.length ?? 0;
}

function getConfidenceClasses(confidence: "high" | "medium" | "low"): string {
  if (confidence === "high") {
    return "bg-emerald-100 text-emerald-800";
  }

  if (confidence === "medium") {
    return "bg-amber-100 text-amber-800";
  }

  return "bg-gray-100 text-gray-700";
}

function getDisplayName(patient: Patient | null): string {
  if (!patient) {
    return "Unknown patient";
  }

  const preferredName =
    patient.name?.find((name) => name.use === "official") || patient.name?.[0];
  if (!preferredName) {
    return patient.id || "Unknown patient";
  }

  const given = preferredName.given?.join(" ") || "";
  const family = preferredName.family || "";
  const fullName = `${given} ${family}`.trim();

  return fullName || patient.id || "Unknown patient";
}

function getAge(birthDate: string | undefined): string {
  if (!birthDate) {
    return "Unknown";
  }

  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) {
    return "Unknown";
  }

  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const monthDiff = now.getMonth() - dob.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < dob.getDate())) {
    age -= 1;
  }

  return String(Math.max(age, 0));
}

function getSex(gender: Patient["gender"]): string {
  if (!gender) {
    return "Unknown";
  }

  return gender.charAt(0).toUpperCase() + gender.slice(1);
}

function getMrn(patient: Patient | null): string {
  if (!patient?.identifier?.length) {
    return "Unknown";
  }

  const preferred =
    patient.identifier.find((identifier) => {
      const joined = `${identifier.system || ""} ${identifier.type?.text || ""}`.toLowerCase();
      return (
        joined.includes("mrn") ||
        joined.includes("medicalrecord") ||
        joined.includes("medical record")
      );
    }) || patient.identifier[0];

  return preferred?.value || "Unknown";
}

function confidenceRank(confidence: "high" | "medium" | "low"): number {
  if (confidence === "high") {
    return 3;
  }
  if (confidence === "medium") {
    return 2;
  }
  return 1;
}

export function ReportFollowUpDashboard({
  radiologyReportsData,
  pathologyReportsData,
  patientsData,
  isLoadingRadiology,
  radiologyError,
  isLoadingPathology,
  pathologyError,
  isLoadingPatients,
  patientsError,
}: ReportFollowUpDashboardProps) {
  const previewLimit = 3;
  const [matchMode, setMatchMode] = useState<ReportMatchMode>("comprehensive");
  const [showHighConfidenceOnly, setShowHighConfidenceOnly] = useState(true);
  const [showUnmatchedOnly, setShowUnmatchedOnly] = useState(false);
  const [showAllRadiologyPreview, setShowAllRadiologyPreview] = useState(false);
  const [showAllPathologyPreview, setShowAllPathologyPreview] = useState(false);
  const [sortMode, setSortMode] = useState<"confidence" | "newest">(
    "confidence"
  );

  const handleToggleHighConfidenceOnly = () => {
    setShowHighConfidenceOnly((previous) => {
      const next = !previous;
      if (next) {
        setShowUnmatchedOnly(false);
      }
      return next;
    });
  };

  const linkedPairs = useMemo(
    () =>
      buildLinkedReportPairs(radiologyReportsData, pathologyReportsData, {
        matchMode,
      }),
    [radiologyReportsData, pathologyReportsData, matchMode]
  );

  const visiblePairs = useMemo(
    () => {
      let filteredPairs = linkedPairs;

      if (showHighConfidenceOnly) {
        filteredPairs = filteredPairs.filter((pair) => pair.confidence === "high");
      }

      if (showUnmatchedOnly) {
        filteredPairs = filteredPairs.filter((pair) => !pair.pathologyReport);
      }

      return filteredPairs;
    },
    [linkedPairs, showHighConfidenceOnly, showUnmatchedOnly]
  );

  const pathologyPreviewPairs = useMemo(
    () => linkedPairs.filter((pair) => pair.pathologyReport),
    [linkedPairs]
  );

  const visibleRadiologyPreviewPairs = useMemo(
    () =>
      showAllRadiologyPreview
        ? linkedPairs
        : linkedPairs.slice(0, previewLimit),
    [linkedPairs, showAllRadiologyPreview, previewLimit]
  );

  const visiblePathologyPreviewPairs = useMemo(
    () =>
      showAllPathologyPreview
        ? pathologyPreviewPairs
        : pathologyPreviewPairs.slice(0, previewLimit),
    [pathologyPreviewPairs, showAllPathologyPreview, previewLimit]
  );

  const patientById = useMemo(() => {
    const map = new Map<string, Patient>();

    patientsData?.entry
      ?.map((entry) => entry.resource)
      .filter((resource): resource is Patient => resource?.resourceType === "Patient")
      .forEach((patient) => {
        if (patient.id) {
          map.set(patient.id, patient);
        }
      });

    return map;
  }, [patientsData]);

  const groupedPairs = useMemo(() => {
    const grouped = new Map<string, typeof visiblePairs>();

    visiblePairs.forEach((pair) => {
      const subjectId = pair.radiologyReport.subjectId || "unknown";
      const existing = grouped.get(subjectId) || [];
      existing.push(pair);
      grouped.set(subjectId, existing);
    });

    const sortedGroups = Array.from(grouped.entries()).map(([patientId, pairs]) => {
      const sortedPairs = [...pairs].sort((left, right) => {
        const rightDate = right.radiologyReport.issuedAt?.getTime() ?? 0;
        const leftDate = left.radiologyReport.issuedAt?.getTime() ?? 0;

        if (sortMode === "newest") {
          const dateDiff = rightDate - leftDate;
          if (dateDiff !== 0) {
            return dateDiff;
          }

          return (
            confidenceRank(right.confidence) - confidenceRank(left.confidence)
          );
        }

        const confidenceDiff =
          confidenceRank(right.confidence) - confidenceRank(left.confidence);
        if (confidenceDiff !== 0) {
          return confidenceDiff;
        }

        return rightDate - leftDate;
      });

      const patient = patientId !== "unknown" ? patientById.get(patientId) || null : null;
      const patientName = getDisplayName(patient);
      const patientMrn = getMrn(patient);

      return {
        patientId,
        patient,
        patientName,
        patientMrn,
        pairs: sortedPairs,
      };
    });

    return sortedGroups.sort((left, right) => {
      const nameCompare = left.patientName.localeCompare(right.patientName);
      if (nameCompare !== 0) {
        return nameCompare;
      }

      const mrnCompare = left.patientMrn.localeCompare(right.patientMrn);
      if (mrnCompare !== 0) {
        return mrnCompare;
      }

      return left.patientId.localeCompare(right.patientId);
    });
  }, [visiblePairs, patientById, sortMode]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <DataCard
          title="Radiology Reports"
          icon={<FileScan className="h-5 w-5" />}
          count={toCount(radiologyReportsData)}
          isLoading={isLoadingRadiology}
          error={radiologyError}
        >
          {radiologyReportsData?.entry && radiologyReportsData.entry.length > 0 && (
            <div className="space-y-2">
              {visibleRadiologyPreviewPairs.map((pair) => (
                <div key={pair.radiologyReport.id} className="text-sm">
                  <p className="font-medium text-gray-900">
                    {pair.radiologyReport.title}
                  </p>
                  <p className="text-gray-600">
                    {pair.radiologyReport.issuedAtDisplay}
                  </p>
                </div>
              ))}
              {linkedPairs.length > previewLimit && (
                <button
                  type="button"
                  onClick={() => setShowAllRadiologyPreview((previous) => !previous)}
                  className="text-xs font-medium text-indigo-700 hover:text-indigo-900"
                >
                  {showAllRadiologyPreview
                    ? "Show less"
                    : `+${linkedPairs.length - previewLimit} more`}
                </button>
              )}
            </div>
          )}
        </DataCard>

        <DataCard
          title="Pathology Reports"
          icon={<Microscope className="h-5 w-5" />}
          count={toCount(pathologyReportsData)}
          isLoading={isLoadingPathology}
          error={pathologyError}
        >
          {pathologyReportsData?.entry && pathologyReportsData.entry.length > 0 && (
            <div className="space-y-2">
              {visiblePathologyPreviewPairs.map((pair) => (
                <div key={pair.pathologyReport?.id} className="text-sm">
                  <p className="font-medium text-gray-900">
                    {pair.pathologyReport?.title}
                  </p>
                  <p className="text-gray-600">
                    {pair.pathologyReport?.issuedAtDisplay}
                  </p>
                </div>
              ))}
              {pathologyPreviewPairs.length > previewLimit && (
                <button
                  type="button"
                  onClick={() => setShowAllPathologyPreview((previous) => !previous)}
                  className="text-xs font-medium text-indigo-700 hover:text-indigo-900"
                >
                  {showAllPathologyPreview
                    ? "Show less"
                    : `+${pathologyPreviewPairs.length - previewLimit} more`}
                </button>
              )}
            </div>
          )}
        </DataCard>
      </div>

      <div className="divide-y divide-gray-200 overflow-hidden rounded-lg bg-white shadow-sm">
        <div className="px-4 py-5 sm:px-6">
          <div className="flex items-center space-x-3">
            <Link2 className="h-5 w-5 text-gray-400" />
            <h3 className="text-base font-semibold leading-6 text-gray-900">
              Radiology to Pathology Follow-up
            </h3>
            <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-800">
              {visiblePairs.length}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-md border border-gray-200 bg-gray-50 p-1">
              <button
                type="button"
                onClick={() => setMatchMode("date-only")}
                className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                  matchMode === "date-only"
                    ? "bg-white text-gray-900 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Time/Date only
              </button>
              <button
                type="button"
                onClick={() => setMatchMode("comprehensive")}
                className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                  matchMode === "comprehensive"
                    ? "bg-white text-gray-900 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Full matching
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleHighConfidenceOnly}
              className={`inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                showHighConfidenceOnly
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {showHighConfidenceOnly
                ? "Showing high confidence only"
                : "Show high confidence only"}
            </button>

            <button
              type="button"
              onClick={() => setShowUnmatchedOnly((previous) => !previous)}
              disabled={showHighConfidenceOnly}
              className={`inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                showHighConfidenceOnly
                  ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400"
                  : showUnmatchedOnly
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {showUnmatchedOnly ? "Showing unmatched only" : "Show unmatched only"}
            </button>

            <div className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 p-1">
              <span className="px-2 text-xs font-medium text-gray-600">Sort by</span>
              <button
                type="button"
                onClick={() => setSortMode("confidence")}
                className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                  sortMode === "confidence"
                    ? "bg-white text-gray-900 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Confidence
              </button>
              <button
                type="button"
                onClick={() => setSortMode("newest")}
                className={`rounded px-3 py-1.5 text-xs font-medium transition ${
                  sortMode === "newest"
                    ? "bg-white text-gray-900 shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Newest
              </button>
            </div>
          </div>
        </div>

        <div className="px-4 py-5 sm:p-6">
          {(isLoadingRadiology || isLoadingPathology) && (
            <div className="text-gray-600">Loading report timeline...</div>
          )}

          {(radiologyError || pathologyError) && (
            <div className="text-red-600">
              Error loading report timeline: {radiologyError?.message || pathologyError?.message}
            </div>
          )}

          {!radiologyError && !pathologyError && patientsError && (
            <div className="text-amber-700">
              Patient details could not be loaded for headers: {patientsError.message}
            </div>
          )}

          {(isLoadingPatients && !isLoadingRadiology && !isLoadingPathology) && (
            <div className="text-gray-600">Loading patient demographic headers...</div>
          )}

          {!isLoadingRadiology &&
            !isLoadingPathology &&
            !radiologyError &&
            !pathologyError &&
            visiblePairs.length === 0 && (
              <div className="text-gray-500">
                {linkedPairs.length === 0
                  ? "No radiology reports available for this patient."
                  : "No report pairs found for the current filter."}
              </div>
            )}

          {!isLoadingRadiology &&
            !isLoadingPathology &&
            !radiologyError &&
            !pathologyError &&
            visiblePairs.length > 0 && (
              <div className="space-y-6">
                {groupedPairs.map((group) => {
                  const patient = group.patient;
                  const patientName = getDisplayName(patient);
                  const patientAge = getAge(patient?.birthDate);
                  const patientSex = getSex(patient?.gender);
                  const patientMrn = getMrn(patient);

                  return (
                    <div key={group.patientId} className="rounded-md border border-gray-200">
                      <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
                        <p className="text-sm font-semibold text-gray-900">{patientName}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-700">
                          <span>Age: {patientAge}</span>
                          <span>Sex: {patientSex}</span>
                          <span>MRN: {patientMrn}</span>
                          <span>Patient ID: {group.patientId}</span>
                        </div>
                      </div>

                      <div className="space-y-4 p-4">
                        {group.pairs.map((pair) => (
                          <div
                            key={pair.radiologyReport.id}
                            className="rounded-md border border-gray-200 p-4"
                          >
                            <div className="grid gap-4 md:grid-cols-2">
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                  Radiology
                                </p>
                                <p className="mt-1 text-sm font-semibold text-gray-900">
                                  {pair.radiologyReport.title}
                                </p>
                                <p className="text-sm text-gray-600">
                                  {pair.radiologyReport.issuedAtDisplay}
                                </p>
                                <p className="mt-2 text-sm text-gray-700 line-clamp-3">
                                  {pair.radiologyReport.conclusion}
                                </p>
                              </div>

                              <div>
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    Pathology Follow-up
                                  </p>
                                  <span
                                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getConfidenceClasses(
                                      pair.confidence
                                    )}`}
                                  >
                                    {pair.confidence} confidence
                                  </span>
                                </div>

                                {pair.pathologyReport ? (
                                  <>
                                    <p className="mt-1 text-sm font-semibold text-gray-900">
                                      {pair.pathologyReport.title}
                                    </p>
                                    <p className="text-sm text-gray-600">
                                      {pair.pathologyReport.issuedAtDisplay}
                                      {pair.daysToFollowUp !== null && (
                                        <span className="ml-2 text-xs text-gray-500">
                                          ({pair.daysToFollowUp} days later)
                                        </span>
                                      )}
                                    </p>
                                    <p className="mt-2 text-sm text-gray-700 line-clamp-3">
                                      {pair.pathologyReport.conclusion}
                                    </p>
                                  </>
                                ) : (
                                  <p className="mt-1 text-sm text-gray-500">
                                    No subsequent pathology report confidently linked yet.
                                  </p>
                                )}
                              </div>
                            </div>

                            <p className="mt-3 text-xs text-gray-500">
                              Match rationale: {pair.rationale.join("; ")}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
