export class FhirError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = "FhirError";
    this.statusCode = statusCode;
  }
}
import type { TokenData } from "../../auth/contexts/TokenContext";
import type { Bundle, DiagnosticReport, Encounter, Patient } from "fhir/r4";
import { useFhirQueryWithRefresh } from "./useFhirDataWithRefresh";

/**
 * Parses FHIR error responses from the server
 */
async function parseFhirError(
  response: Response,
  errorText: string,
  operationType: string
): Promise<FhirError> {
  let errorMessage = `${operationType} failed: ${response.statusText}`;
  try {
    const errorData = JSON.parse(errorText);
    if (errorData.issue?.[0]?.diagnostics) {
      errorMessage = `FHIR Error: ${errorData.issue[0].diagnostics}`;
    } else if (errorData.error) {
      errorMessage = `Error: ${errorData.error}`;
      if (errorData.error_description) {
        errorMessage += ` - ${errorData.error_description}`;
      }
    }
  } catch {
    errorMessage += ` - ${errorText}`;
  }
  return new FhirError(errorMessage, response.status);
}

interface FhirFetchOptions {
  resourceType: string;
  params?: Record<string, string>;
  id?: string;
}

/**
 * Generic function to fetch FHIR resources
 */
async function fetchFhirResource<T>(
  iss: string,
  accessToken: string,
  options: FhirFetchOptions
): Promise<T> {
  const { resourceType, params, id } = options;
  
  let url = `${iss}/${resourceType}`;
  if (id) {
    url += `/${id}`;
  } else if (params) {
    const searchParams = new URLSearchParams(params);
    url += `?${searchParams.toString()}`;
  }

  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/fhir+json",
      Accept: "application/fhir+json",
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw await parseFhirError(
      response,
      errorText,
      `Fetch ${resourceType}`
    );
  }

  return response.json();
}

async function fetchR4PatientData(
  iss: string,
  accessToken: string,
  tokenData: TokenData
): Promise<Patient> {
  if (!tokenData?.patient) {
    throw new Error("No patient ID available in token");
  }
  return fetchFhirResource<Patient>(iss, accessToken, {
    resourceType: "Patient",
    id: tokenData.patient
  });
}

async function fetchR4PatientsByIdsData(
  iss: string,
  accessToken: string,
  patientIds: string[]
): Promise<Bundle> {
  const uniqueIds = Array.from(new Set(patientIds)).filter(Boolean);

  if (uniqueIds.length === 0) {
    return {
      resourceType: "Bundle",
      type: "searchset",
      total: 0,
      entry: [],
    } as Bundle;
  }

  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "Patient",
    params: {
      _id: uniqueIds.join(","),
      _count: String(Math.max(uniqueIds.length, 25)),
    },
  });
}

async function fetchR4EncounterData(
  iss: string,
  accessToken: string,
  encounterId: string
): Promise<Encounter> {
  return fetchFhirResource<Encounter>(iss, accessToken, {
    resourceType: "Encounter",
    id: encounterId
  });
}

async function fetchR4ObservationsData(
  iss: string,
  accessToken: string,
  patientId: string
): Promise<Bundle> {
  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "Observation",
    params: {
      patient: patientId,
      category: "laboratory",
      _count: "100",
      _sort: "-date",
    }
  });
}

async function fetchR4MedicationData(
  iss: string,
  accessToken: string,
  patientId: string
): Promise<Bundle> {
  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "MedicationRequest",
    params: {
      patient: patientId,
      _count: "100",
      _sort: "-date",
    }
  });
}

async function fetchR4ConditionData(
  iss: string,
  accessToken: string,
  patientId: string
): Promise<Bundle> {
  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "Condition",
    params: {
      patient: patientId,
      _count: "100",
      _sort: "-onset-date",
    }
  });
}

async function fetchR4AllergyIntoleranceData(
  iss: string,
  accessToken: string,
  patientId: string
): Promise<Bundle> {
  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "AllergyIntolerance",
    params: {
      patient: patientId,
      _count: "100",
    }
  });
}

async function fetchR4ImmunizationData(
  iss: string,
  accessToken: string,
  patientId: string
): Promise<Bundle> {
  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "Immunization",
    params: {
      patient: patientId,
      _count: "100",
      _sort: "-date",
    }
  });
}

async function fetchR4DeviceData(
  iss: string,
  accessToken: string,
  patientId: string
): Promise<Bundle> {
  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "Device",
    params: {
      patient: patientId,
      _count: "100",
    }
  });
}

async function fetchR4VitalSignsData(
  iss: string,
  accessToken: string,
  patientId: string
): Promise<Bundle> {
  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "Observation",
    params: {
      patient: patientId,
      category: "vital-signs",
      _count: "100",
      _sort: "-date",
    }
  });
}

async function fetchR4DiagnosticReportsByCategory(
  iss: string,
  accessToken: string,
  patientId: string | undefined,
  categoryCode: string
): Promise<Bundle> {
  const params: Record<string, string> = {
    category: categoryCode,
    _count: "100",
    _sort: "-date",
  };

  if (patientId) {
    params.patient = patientId;
  }

  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "DiagnosticReport",
    params,
  });
}

async function fetchR4DiagnosticReportsData(
  iss: string,
  accessToken: string,
  patientId: string | undefined
): Promise<Bundle> {
  const params: Record<string, string> = {
    _count: "100",
    _sort: "-date",
  };

  if (patientId) {
    params.patient = patientId;
  }

  return fetchFhirResource<Bundle>(iss, accessToken, {
    resourceType: "DiagnosticReport",
    params,
  });
}

function extractDiagnosticReports(bundle: Bundle | null): DiagnosticReport[] {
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

function parseReferenceParts(reference: string | undefined): {
  resourceType: string | null;
  id: string | null;
} {
  if (!reference) {
    return { resourceType: null, id: null };
  }

  const cleaned = reference.split("#")[0].trim();
  if (!cleaned) {
    return { resourceType: null, id: null };
  }

  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length < 2) {
    return { resourceType: null, id: null };
  }

  return {
    resourceType: parts[parts.length - 2] || null,
    id: parts[parts.length - 1] || null,
  };
}

function parseReferenceId(reference: string | undefined): string | null {
  return parseReferenceParts(reference).id;
}

function filterReportsBySubjectIds(
  reports: DiagnosticReport[],
  allowedSubjectIds: Set<string>
): DiagnosticReport[] {
  if (allowedSubjectIds.size === 0) {
    return reports;
  }

  return reports.filter((report) => {
    const subjectId = parseReferenceId(report.subject?.reference);
    return Boolean(subjectId && allowedSubjectIds.has(subjectId));
  });
}

function filterReportsByPerformer(
  reports: DiagnosticReport[],
  providerReference: string | undefined
): DiagnosticReport[] {
  if (!providerReference) {
    return reports;
  }

  const provider = parseReferenceParts(providerReference);
  if (!provider.id) {
    return reports;
  }

  return reports.filter((report) => {
    const performers = report.performer || [];
    return performers.some((performer) => {
      const performerRef = parseReferenceParts(performer.reference);
      if (!performerRef.id) {
        return false;
      }

      if (performerRef.id !== provider.id) {
        return false;
      }

      // If both references include a resource type, require that they match.
      if (provider.resourceType && performerRef.resourceType) {
        return provider.resourceType === performerRef.resourceType;
      }

      return true;
    });
  });
}

function getDiagnosticReportCategoryTokens(report: DiagnosticReport): string[] {
  const categoryTerms =
    report.category
      ?.flatMap((category) => {
        const codedTerms =
          category.coding
            ?.flatMap((coding) => [coding.code, coding.display])
            .filter((value): value is string => Boolean(value)) || [];

        return [...codedTerms, category.text].filter(
          (value): value is string => Boolean(value)
        );
      })
      .map((term) => term.toLowerCase()) || [];

  const codeTextTerms =
    [report.code?.text, report.code?.coding?.[0]?.display]
      .filter((value): value is string => Boolean(value))
      .map((value) => value.toLowerCase());

  return [...categoryTerms, ...codeTextTerms];
}

function filterPathologyReports(reports: DiagnosticReport[]): DiagnosticReport[] {
  const pathologyMarkers = ["pat", "path", "pathology"];

  return reports.filter((report) => {
    const categoryTokens = getDiagnosticReportCategoryTokens(report);
    return categoryTokens.some((token) =>
      pathologyMarkers.some((marker) => token.includes(marker))
    );
  });
}

function filterRadiologyReports(reports: DiagnosticReport[]): DiagnosticReport[] {
  const radiologyMarkers = ["rad", "radiology", "imaging", "img"];

  return reports.filter((report) => {
    const categoryTokens = getDiagnosticReportCategoryTokens(report);
    return categoryTokens.some((token) =>
      radiologyMarkers.some((marker) => token.includes(marker))
    );
  });
}

function dedupeReportsById(reports: DiagnosticReport[]): DiagnosticReport[] {
  const reportMap = new Map<string, DiagnosticReport>();

  reports.forEach((report) => {
    const key = report.id || JSON.stringify(report);
    if (!reportMap.has(key)) {
      reportMap.set(key, report);
    }
  });

  return Array.from(reportMap.values());
}

function diagnosticReportsToBundle(reports: DiagnosticReport[]): Bundle {
  return {
    resourceType: "Bundle",
    type: "searchset",
    total: reports.length,
    entry: reports.map((report) => ({ resource: report })),
  } as Bundle;
}

async function tryFetchDiagnosticReportsByCategory(
  iss: string,
  accessToken: string,
  patientId: string | undefined,
  categoryCode: string
): Promise<Bundle | null> {
  try {
    return await fetchR4DiagnosticReportsByCategory(
      iss,
      accessToken,
      patientId,
      categoryCode
    );
  } catch (error) {
    // Some servers reject/ignore specific category filters. We allow a broad
    // fallback fetch for those filter-specific failures.
    if (
      error instanceof FhirError &&
      (error.statusCode === 400 || error.statusCode === 422)
    ) {
      return null;
    }

    throw error;
  }
}

async function fetchR4PathologyReportsDataResilient(
  iss: string,
  accessToken: string,
  patientId: string | undefined,
  subjectIdsToKeep: string[] = []
): Promise<Bundle> {
  const [patBundle, pathBundle] = await Promise.all([
    tryFetchDiagnosticReportsByCategory(iss, accessToken, patientId, "PAT"),
    tryFetchDiagnosticReportsByCategory(iss, accessToken, patientId, "PATH"),
  ]);

  const subjectIdsSet = new Set(subjectIdsToKeep);

  const categoryMatchedReports = dedupeReportsById(
    filterReportsBySubjectIds(
      filterPathologyReports([
        ...extractDiagnosticReports(patBundle),
        ...extractDiagnosticReports(pathBundle),
      ]),
      subjectIdsSet
    )
  );

  if (categoryMatchedReports.length > 0) {
    return diagnosticReportsToBundle(categoryMatchedReports);
  }

  const broadDiagnosticBundle = await fetchR4DiagnosticReportsData(
    iss,
    accessToken,
    patientId
  );

  const fallbackPathologyReports = dedupeReportsById(
    filterReportsBySubjectIds(
      filterPathologyReports(extractDiagnosticReports(broadDiagnosticBundle)),
      subjectIdsSet
    )
  );

  return diagnosticReportsToBundle(fallbackPathologyReports);
}

async function fetchR4RadiologyReportsDataResilient(
  iss: string,
  accessToken: string,
  patientId: string | undefined,
  providerReference: string | undefined
): Promise<Bundle> {
  const [radBundle, imgBundle] = await Promise.all([
    tryFetchDiagnosticReportsByCategory(iss, accessToken, patientId, "RAD"),
    tryFetchDiagnosticReportsByCategory(iss, accessToken, patientId, "IMG"),
  ]);

  const categoryMatchedReports = dedupeReportsById(
    filterReportsByPerformer(
      filterRadiologyReports([
        ...extractDiagnosticReports(radBundle),
        ...extractDiagnosticReports(imgBundle),
      ]),
      providerReference
    )
  );

  if (categoryMatchedReports.length > 0) {
    return diagnosticReportsToBundle(categoryMatchedReports);
  }

  const broadDiagnosticBundle = await fetchR4DiagnosticReportsData(
    iss,
    accessToken,
    patientId
  );

  const fallbackRadiologyReports = dedupeReportsById(
    filterReportsByPerformer(
      filterRadiologyReports(extractDiagnosticReports(broadDiagnosticBundle)),
      providerReference
    )
  );

  return diagnosticReportsToBundle(fallbackRadiologyReports);
}

export function useR4PatientData(
  iss: string | null,
  accessToken: string,
  tokenData: TokenData | null
) {
  return useFhirQueryWithRefresh<Patient>({
    queryKey: ["r4PatientData", iss, accessToken, tokenData?.patient],
    queryFn: () => {
      if (!iss || !accessToken || !tokenData) {
        return Promise.reject(
          new Error("Missing required parameters for fetching patient data.")
        );
      }
      return fetchR4PatientData(iss, accessToken, tokenData);
    },
    enabled: !!iss && !!accessToken && !!tokenData?.patient,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4PatientsByIdsData(
  iss: string | null,
  accessToken: string,
  patientIds: string[]
) {
  const normalizedIds = Array.from(new Set(patientIds)).sort();

  return useFhirQueryWithRefresh<Bundle>({
    queryKey: [
      "r4PatientsByIdsData",
      iss,
      accessToken,
      normalizedIds.join(","),
    ],
    queryFn: () => {
      if (!iss || !accessToken || normalizedIds.length === 0) {
        return Promise.reject(
          new Error("Missing required parameters for fetching patient data.")
        );
      }
      return fetchR4PatientsByIdsData(iss, accessToken, normalizedIds);
    },
    enabled: !!iss && !!accessToken && normalizedIds.length > 0,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4EncounterData(
  iss: string | null,
  accessToken: string,
  encounterId: string | undefined
) {
  return useFhirQueryWithRefresh<Encounter>({
    queryKey: ["r4EncounterData", iss, accessToken, encounterId],
    queryFn: () => {
      if (!iss || !accessToken || !encounterId) {
        return Promise.reject(
          new Error("Missing required parameters for fetching encounter data.")
        );
      }
      return fetchR4EncounterData(iss, accessToken, encounterId);
    },
    enabled: !!iss && !!accessToken && !!encounterId,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4ObservationsData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: ["r4ObservationsData", iss, accessToken, patientId],
    queryFn: () => {
      if (!iss || !accessToken || !patientId) {
        return Promise.reject(
          new Error(
            "Missing required parameters for fetching observations data."
          )
        );
      }
      return fetchR4ObservationsData(iss, accessToken, patientId);
    },
    enabled: !!iss && !!accessToken && !!patientId,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useR4MedicationData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: ["r4MedicationData", iss, accessToken, patientId],
    queryFn: () => fetchR4MedicationData(iss!, accessToken, patientId!),
    enabled: !!iss && !!accessToken && !!patientId,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4ConditionData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: ["r4ConditionData", iss, accessToken, patientId],
    queryFn: () => fetchR4ConditionData(iss!, accessToken, patientId!),
    enabled: !!iss && !!accessToken && !!patientId,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4AllergyIntoleranceData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: ["r4AllergyIntoleranceData", iss, accessToken, patientId],
    queryFn: () => fetchR4AllergyIntoleranceData(iss!, accessToken, patientId!),
    enabled: !!iss && !!accessToken && !!patientId,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4ImmunizationData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: ["r4ImmunizationData", iss, accessToken, patientId],
    queryFn: () => fetchR4ImmunizationData(iss!, accessToken, patientId!),
    enabled: !!iss && !!accessToken && !!patientId,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4DeviceData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: ["r4DeviceData", iss, accessToken, patientId],
    queryFn: () => fetchR4DeviceData(iss!, accessToken, patientId!),
    enabled: !!iss && !!accessToken && !!patientId,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

export function useR4VitalSignsData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: ["r4VitalSignsData", iss, accessToken, patientId],
    queryFn: () => fetchR4VitalSignsData(iss!, accessToken, patientId!),
    enabled: !!iss && !!accessToken && !!patientId,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useR4RadiologyReportsData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined,
  providerReference: string | undefined
) {
  return useFhirQueryWithRefresh<Bundle>({
    queryKey: [
      "r4RadiologyReportsData",
      iss,
      accessToken,
      patientId,
      providerReference,
    ],
    queryFn: () => {
      if (!iss || !accessToken) {
        return Promise.reject(
          new Error(
            "Missing required parameters for fetching radiology report data."
          )
        );
      }
      return fetchR4RadiologyReportsDataResilient(
        iss,
        accessToken,
        patientId,
        providerReference
      );
    },
    enabled: !!iss && !!accessToken,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

export function useR4PathologyReportsData(
  iss: string | null,
  accessToken: string,
  patientId: string | undefined,
  relatedRadiologyReportsData: Bundle | undefined
) {
  const radiologySubjectIds = Array.from(
    new Set(
      extractDiagnosticReports(relatedRadiologyReportsData || null)
        .map((report) => parseReferenceId(report.subject?.reference))
        .filter((id): id is string => Boolean(id))
    )
  ).sort();

  return useFhirQueryWithRefresh<Bundle>({
    queryKey: [
      "r4PathologyReportsData",
      iss,
      accessToken,
      patientId,
      radiologySubjectIds.join(","),
    ],
    queryFn: () => {
      if (!iss || !accessToken) {
        return Promise.reject(
          new Error(
            "Missing required parameters for fetching pathology report data."
          )
        );
      }
      return fetchR4PathologyReportsDataResilient(
        iss,
        accessToken,
        patientId,
        radiologySubjectIds
      );
    },
    enabled: !!iss && !!accessToken,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}
