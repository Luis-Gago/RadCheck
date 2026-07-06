import { useToken } from "../../auth";
import { useTokenExpiryDisplay } from "../../auth/hooks/useTokenExpiryDisplay";
import { useTokenRefresh } from "../../auth/hooks/useTokenRefresh";
import {
  useR4PatientData,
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

export function PatientDataPage() {
  const fhirURL = getFHIRBaseUrl(storage);
  const { token } = useToken();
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
    token?.patient
  );

  const {
    data: pathologyReportsData,
    isLoading: isLoadingPathologyReports,
    error: pathologyReportsError,
  } = useR4PathologyReportsData(
    fhirURL,
    token?.access_token || "",
    token?.patient
  );

  return (
    <div>
      <PatientBanner patient={patientData} isLoading={isLoading} />

      <div className="container mx-auto px-8 py-8">
        <p>
          This dashboard focuses on radiology reports and links each read to the
          most likely subsequent pathology follow-up so radiologists can close
          the diagnostic loop.
        </p>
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
                          No patient data available. Make sure you have a valid
                          token and patient context.
                        </div>
                      )}
                    </div>
                  )}

                  <ReportFollowUpDashboard
                    radiologyReportsData={radiologyReportsData}
                    pathologyReportsData={pathologyReportsData}
                    isLoadingRadiology={isLoadingRadiologyReports}
                    radiologyError={radiologyReportsError}
                    isLoadingPathology={isLoadingPathologyReports}
                    pathologyError={pathologyReportsError}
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