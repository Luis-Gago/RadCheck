import { useMemo, useState } from "react";
import type { Bundle } from "fhir/r4";
import { FileScan, Microscope, Link2 } from "lucide-react";
import { DataCard } from "./DataCard";
import {
  buildLinkedReportPairs,
  type ReportMatchMode,
} from "../../fhir/utils/reportLinking";

interface ReportFollowUpDashboardProps {
  radiologyReportsData: Bundle | undefined;
  pathologyReportsData: Bundle | undefined;
  isLoadingRadiology: boolean;
  radiologyError: Error | null;
  isLoadingPathology: boolean;
  pathologyError: Error | null;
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

export function ReportFollowUpDashboard({
  radiologyReportsData,
  pathologyReportsData,
  isLoadingRadiology,
  radiologyError,
  isLoadingPathology,
  pathologyError,
}: ReportFollowUpDashboardProps) {
  const [matchMode, setMatchMode] = useState<ReportMatchMode>("comprehensive");
  const [showUnmatchedOnly, setShowUnmatchedOnly] = useState(false);

  const linkedPairs = useMemo(
    () =>
      buildLinkedReportPairs(radiologyReportsData, pathologyReportsData, {
        matchMode,
      }),
    [radiologyReportsData, pathologyReportsData, matchMode]
  );

  const visiblePairs = useMemo(
    () =>
      showUnmatchedOnly
        ? linkedPairs.filter((pair) => !pair.pathologyReport)
        : linkedPairs,
    [linkedPairs, showUnmatchedOnly]
  );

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
              {linkedPairs.slice(0, 3).map((pair) => (
                <div key={pair.radiologyReport.id} className="text-sm">
                  <p className="font-medium text-gray-900">
                    {pair.radiologyReport.title}
                  </p>
                  <p className="text-gray-600">
                    {pair.radiologyReport.issuedAtDisplay}
                  </p>
                </div>
              ))}
              {linkedPairs.length > 3 && (
                <p className="text-xs text-gray-500">+{linkedPairs.length - 3} more</p>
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
              {linkedPairs
                .filter((pair) => pair.pathologyReport)
                .slice(0, 3)
                .map((pair) => (
                  <div key={pair.pathologyReport?.id} className="text-sm">
                    <p className="font-medium text-gray-900">
                      {pair.pathologyReport?.title}
                    </p>
                    <p className="text-gray-600">
                      {pair.pathologyReport?.issuedAtDisplay}
                    </p>
                  </div>
                ))}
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
              onClick={() => setShowUnmatchedOnly((previous) => !previous)}
              className={`inline-flex items-center rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                showUnmatchedOnly
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {showUnmatchedOnly ? "Showing unmatched only" : "Show unmatched only"}
            </button>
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

          {!isLoadingRadiology &&
            !isLoadingPathology &&
            !radiologyError &&
            !pathologyError &&
            visiblePairs.length === 0 && (
              <div className="text-gray-500">
                {linkedPairs.length === 0
                  ? "No radiology reports available for this patient."
                  : "No unmatched radiology reports found for the current filter."}
              </div>
            )}

          {!isLoadingRadiology &&
            !isLoadingPathology &&
            !radiologyError &&
            !pathologyError &&
            visiblePairs.length > 0 && (
              <div className="space-y-4">
                {visiblePairs.map((pair) => (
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
            )}
        </div>
      </div>
    </div>
  );
}
