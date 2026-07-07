import { useMemo } from "react";
import type { Bundle, DiagnosticReport } from "fhir/r4";
import { useToken } from "../../auth";
import { useTokenExpiryDisplay } from "../../auth/hooks/useTokenExpiryDisplay";
import { useTokenRefresh } from "../../auth/hooks/useTokenRefresh";
import {
  useR4PatientData,
  useR4PatientsByIdsData,
  useR4EncounterData,
  useR4RadiologyReportsData,
  useR4PathologyReportsData,
} from "../../fhir/hooks/useFhirData";
import type { StorageRepository } from "../../../core/storage";
import { storage } from "../../../core/storage";
import Config from "../../../environment/config.json";
import { PatientBanner } from "./PatientBanner";
import { Tabs } from "../../../components/Tabs";
import { FhirDataViewer } from "./FhirDataViewer";
import { ReportFollowUpDashboard } from "./ReportFollowUpDashboard";

function getFHIRBaseUrl(storage: StorageRepository): string | null {
  return storage.getItem(Config.STORAGE_KEYS.FHIR_BASE_URL);
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const payloadSegment = token.split(".")[1];
    if (!payloadSegment) {
      return null;
    }

    const base64 = payloadSegment.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const json = atob(padded);
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function getCurrentProviderReference(token: ReturnType<typeof useToken>["token"]):
  | string
  | undefined {
  if (!token) {
    return undefined;
  }

  if (typeof token.fhirUser === "string" && token.fhirUser.length > 0) {
    return token.fhirUser;
  }

  if (typeof token.id_token === "string" && token.id_token.length > 0) {
    const payload = decodeJwtPayload(token.id_token);
    const fhirUserClaim = payload?.fhirUser;
    if (typeof fhirUserClaim === "string" && fhirUserClaim.length > 0) {
      return fhirUserClaim;
    }
  }

  return undefined;
}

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

function getPatientIdsFromReports(bundle: Bundle | undefined): string[] {
  if (!bundle?.entry?.length) {
    return [];
  }

  return bundle.entry
    .map((entry) => entry.resource)
    .filter(
      (resource): resource is DiagnosticReport =>
        resource?.resourceType === "DiagnosticReport"
    )
    .map((report) => parseReferenceId(report.subject?.reference))
    .filter((id): id is string => Boolean(id));
}

export function PatientDataPage() {
  const fhirURL = getFHIRBaseUrl(storage);
  const { token } = useToken();
  const hasPatientContext = Boolean(token?.patient);
  const providerReference = getCurrentProviderReference(token);
  const expiryInfo = useTokenExpiryDisplay(token);
  const { refreshToken, refreshError, isRefreshing, isSuccess } =
    useTokenRefresh();
  const {
    data: patientData,
    isLoading,
    error,
  } = useR4PatientData(fhirURL, token?.access_token || "", token);

  const {
    data: encounterData,
    isLoading: isLoadingEncounter,
    error: encounterError,
  } = useR4EncounterData(fhirURL, token?.access_token || "", token?.encounter);

  const {
    data: radiologyReportsData,
    isLoading: isLoadingRadiologyReports,
    error: radiologyReportsError,
  } = useR4RadiologyReportsData(
    fhirURL,
    token?.access_token || "",
    token?.patient,
    providerReference
  );

  const {
    data: pathologyReportsData,
    isLoading: isLoadingPathologyReports,
    error: pathologyReportsError,
  } = useR4PathologyReportsData(
    fhirURL,
    token?.access_token || "",
    token?.patient,
    radiologyReportsData
  );

  const reportPatientIds = useMemo(
    () =>
      Array.from(
        new Set([
          ...getPatientIdsFromReports(radiologyReportsData),
          ...getPatientIdsFromReports(pathologyReportsData),
        ])
      ),
    [radiologyReportsData, pathologyReportsData]
  );

  const {
    data: reportPatientsData,
    isLoading: isLoadingReportPatients,
    error: reportPatientsError,
  } = useR4PatientsByIdsData(
    fhirURL,
    token?.access_token || "",
    reportPatientIds
  );

  return (
    <div>
      {hasPatientContext && (
        <PatientBanner patient={patientData} isLoading={isLoading} />
      )}

      <div className="container mx-auto px-8 py-8">
        <p>
          This dashboard focuses on radiology reports and links each read to the
          most likely subsequent pathology follow-up so radiologists can close
          the diagnostic loop.
        </p>
        {!hasPatientContext && (
          <p className="mt-2 text-sm text-gray-600">
            Running in all-patients mode (no SMART patient context). Matches are
            constrained to reports from the same patient.
          </p>
        )}
        {!providerReference && (
          <p className="mt-2 text-sm text-amber-700">
            Provider identity was not available in the token; performer-based
            radiology filtering is not currently active.
          </p>
        )}
      </div>

      <div className="container mx-auto px-8">
        <Tabs
          tabs={[
            {
              id: "overview",
              label: "Overview",
              content: (
                <div className="space-y-6">
                  {!patientData && (
                    <div className="mt-4">
                      {isLoading && (
                        <div className="text-gray-600">
                          Loading patient data...
                        </div>
                      )}

                      {error && (
                        <div className="text-red-600">
                          Error loading patient data: {(error as Error).message}
                        </div>
                      )}

                      {!isLoading && !error && !patientData && (
                        <div className="text-gray-500">
                          {hasPatientContext
                            ? "No patient data available. Make sure you have a valid token and patient context."
                            : "No single patient context detected. Population-level report view is active."}
                        </div>
                      )}
                    </div>
                  )}

                  <ReportFollowUpDashboard
                    radiologyReportsData={radiologyReportsData}
                    pathologyReportsData={pathologyReportsData}
                    patientsData={reportPatientsData}
                    fhirBaseUrl={fhirURL}
                    accessToken={token?.access_token}
                    isLoadingRadiology={isLoadingRadiologyReports}
                    radiologyError={radiologyReportsError}
                    isLoadingPathology={isLoadingPathologyReports}
                    pathologyError={pathologyReportsError}
                    isLoadingPatients={isLoadingReportPatients}
                    patientsError={reportPatientsError as Error | null}
                  />
                </div>
              ),
            },
            {
              id: "fhir-data",
              label: "Data Viewer",
              content: (
                <FhirDataViewer
                  patientData={patientData}
                  tokenData={token}
                  isLoadingPatient={isLoading}
                  patientError={error}
                  encounterData={encounterData}
                  isLoadingEncounter={isLoadingEncounter}
                  encounterError={encounterError}
                  radiologyReportsData={radiologyReportsData}
                  isLoadingRadiologyReports={isLoadingRadiologyReports}
                  radiologyReportsError={radiologyReportsError}
                  pathologyReportsData={pathologyReportsData}
                  isLoadingPathologyReports={isLoadingPathologyReports}
                  pathologyReportsError={pathologyReportsError}
                  expiryInfo={expiryInfo}
                  onRefreshToken={refreshToken}
                  isRefreshing={isRefreshing}
                  refreshError={refreshError}
                  refreshSuccess={isSuccess}
                />
              ),
            },
          ]}
          defaultActiveTab="overview"
        />
      </div>
    </div>
  );
}