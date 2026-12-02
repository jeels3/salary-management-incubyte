import { useEffect, useId, useState } from "react";
import { useLocation } from "react-router-dom";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import {
  AnalyticsApiError,
  analyticsErrorMessage,
  type AnalyticsApi,
  type AnalyticsFilters,
} from "../api/analytics-api";
import type { AnalyticsMetric, SalaryAnalyticsReport } from "../schemas/analytics.schemas";

const metricLabels: Record<AnalyticsMetric, string> = {
  gross: "Gross",
  net: "Net",
  ctc: "CTC",
};

const categoryLabels: Record<string, string> = {
  EARNING: "Earning",
  DEDUCTION: "Deduction",
  EMPLOYER_CONTRIBUTION: "Employer contribution",
};

const categoryBadgeClasses: Record<string, string> = {
  EARNING: "category-badge earning",
  DEDUCTION: "category-badge deduction",
  EMPLOYER_CONTRIBUTION: "category-badge contribution",
};

const defaultFilters: AnalyticsFilters = {
  metric: "gross",
};

function formatPeriodValue(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function AnalyticsPage({ api }: { api: AnalyticsApi }) {
  const { session, expireSession } = useAuth();
  const location = useLocation();

  const [draftMetric, setDraftMetric] = useState<AnalyticsMetric>("gross");
  const [draftPeriod, setDraftPeriod] = useState("");
  const [draftCountry, setDraftCountry] = useState("");
  const [draftDepartment, setDraftDepartment] = useState("");
  const [draftEmploymentType, setDraftEmploymentType] = useState("");
  const [draftEmployeeStatus, setDraftEmployeeStatus] = useState("");
  const [draftMinUsd, setDraftMinUsd] = useState("");
  const [draftMaxUsd, setDraftMaxUsd] = useState("");
  const [appliedFilters, setAppliedFilters] = useState<AnalyticsFilters>(defaultFilters);

  const [report, setReport] = useState<SalaryAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const filtersHeadingId = useId();
  const summaryHeadingId = useId();
  const metricId = useId();
  const periodId = useId();
  const countryId = useId();
  const departmentId = useId();
  const employmentTypeId = useId();
  const employeeStatusId = useId();
  const minUsdId = useId();
  const maxUsdId = useId();

  useEffect(() => {
    if (!session) {
      return;
    }
    let cancelled = false;
    api.getSalaryAnalytics(appliedFilters).then(
      (loaded) => {
        if (cancelled) {
          return;
        }
        setReport(loaded);
        setLoadError("");
        setLoading(false);
      },
      (error) => {
        if (cancelled) {
          return;
        }
        if (error instanceof AnalyticsApiError && error.status === 401) {
          expireSession();
          return;
        }
        setLoadError(analyticsErrorMessage(error));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, appliedFilters, expireSession, location.key, session]);

  function handleApplyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const min = draftMinUsd.trim();
    const max = draftMaxUsd.trim();
    const numericPattern = /^\d+(?:\.\d{1,4})?$/;
    if ((min && !numericPattern.test(min)) || (max && !numericPattern.test(max))) {
      setLoadError("Enter valid non-negative USD salary thresholds.");
      return;
    }
    if (min && max && Number(min) > Number(max)) {
      setLoadError("Minimum USD salary cannot exceed maximum USD salary.");
      return;
    }

    let periodYear: number | undefined;
    let periodMonth: number | undefined;
    if (draftPeriod) {
      const [y, m] = draftPeriod.split("-");
      periodYear = Number(y);
      periodMonth = Number(m);
    }

    setLoadError("");
    setLoading(true);
    setAppliedFilters({
      metric: draftMetric,
      periodYear,
      periodMonth,
      country: draftCountry || undefined,
      department: draftDepartment || undefined,
      employmentType: draftEmploymentType
        ? (draftEmploymentType as "FULL_TIME" | "PART_TIME" | "CONTRACT")
        : undefined,
      employeeStatus: draftEmployeeStatus ? (draftEmployeeStatus as "ACTIVE" | "INACTIVE") : undefined,
      minSalaryUsd: min || undefined,
      maxSalaryUsd: max || undefined,
    });
  }

  function handleResetFilters() {
    setDraftMetric("gross");
    setDraftPeriod("");
    setDraftCountry("");
    setDraftDepartment("");
    setDraftEmploymentType("");
    setDraftEmployeeStatus("");
    setDraftMinUsd("");
    setDraftMaxUsd("");
    setLoadError("");
    setLoading(true);
    setAppliedFilters(defaultFilters);
  }

  const maxBucketCount =
    report && report.distribution.length > 0
      ? Math.max(1, ...report.distribution.map((bucket) => bucket.count))
      : 1;

  return (
    <WorkspaceLayout>
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />COMPENSATION DASHBOARD</span>
          <h1>Salary analytics</h1>
          <p className="workspace-description">
            Analyze USD-normalized compensation totals, averages, medians, trends, and breakdowns across finalized payroll snapshots.
          </p>
        </div>
      </div>

      <section className="panel-card filter-panel" aria-labelledby={filtersHeadingId}>
        <div className="panel-header">
          <h2 id={filtersHeadingId}>Analytics filters</h2>
        </div>

        <form onSubmit={handleApplyFilters} noValidate>
          <div className="filter-grid">
            <div className="field">
              <label htmlFor={metricId}>Reporting metric</label>
              <Select
                id={metricId}
                value={draftMetric}
                onChange={(nextValue) => setDraftMetric(nextValue as AnalyticsMetric)}
                options={[
                  { value: "gross", label: "Gross (default)" },
                  { value: "net", label: "Net" },
                  { value: "ctc", label: "CTC" },
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor={periodId}>Period</label>
              <Select
                id={periodId}
                value={draftPeriod}
                onChange={(nextValue) => setDraftPeriod(nextValue)}
                options={[
                  { value: "", label: "All finalized periods" },
                  ...(report?.filterOptions.periods.map((period) => {
                    const key = formatPeriodValue(period.periodYear, period.periodMonth);
                    return { value: key, label: key };
                  }) ?? []),
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor={countryId}>Country</label>
              <Select
                id={countryId}
                value={draftCountry}
                onChange={(nextValue) => setDraftCountry(nextValue)}
                options={[
                  { value: "", label: "All countries" },
                  ...(report?.filterOptions.countries.map((country) => ({
                    value: country,
                    label: country,
                  })) ?? []),
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor={departmentId}>Department</label>
              <Select
                id={departmentId}
                value={draftDepartment}
                onChange={(nextValue) => setDraftDepartment(nextValue)}
                options={[
                  { value: "", label: "All departments" },
                  ...(report?.filterOptions.departments.map((department) => ({
                    value: department,
                    label: department,
                  })) ?? []),
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor={employmentTypeId}>Employment type</label>
              <Select
                id={employmentTypeId}
                value={draftEmploymentType}
                onChange={(nextValue) => setDraftEmploymentType(nextValue)}
                options={[
                  { value: "", label: "All types" },
                  { value: "FULL_TIME", label: "Full time" },
                  { value: "PART_TIME", label: "Part time" },
                  { value: "CONTRACT", label: "Contract" },
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor={employeeStatusId}>Employee status</label>
              <Select
                id={employeeStatusId}
                value={draftEmployeeStatus}
                onChange={(nextValue) => setDraftEmployeeStatus(nextValue)}
                options={[
                  { value: "", label: "All statuses" },
                  { value: "ACTIVE", label: "Active" },
                  { value: "INACTIVE", label: "Inactive" },
                ]}
              />
            </div>

            <div className="field">
              <label htmlFor={minUsdId}>Minimum USD</label>
              <input
                id={minUsdId}
                type="text"
                inputMode="decimal"
                placeholder="e.g. 1000"
                value={draftMinUsd}
                onChange={(event) => setDraftMinUsd(event.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor={maxUsdId}>Maximum USD</label>
              <input
                id={maxUsdId}
                type="text"
                inputMode="decimal"
                placeholder="e.g. 10000"
                value={draftMaxUsd}
                onChange={(event) => setDraftMaxUsd(event.target.value)}
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-button inline-button">
              Apply filters
            </button>
            <button type="button" className="secondary-button inline-button" onClick={handleResetFilters}>
              Reset
            </button>
          </div>
        </form>

        {loadError ? (
          <div role="alert" className="form-alert">
            {loadError}
          </div>
        ) : null}
      </section>

      <div className="analytics-records-scroll">
        <section className="panel-card" aria-labelledby={summaryHeadingId}>
        <div className="panel-header">
          <h2 id={summaryHeadingId}>Compensation summary</h2>
        </div>

        {loading || !report ? (
          <p className="directory-summary">Loading salary analytics...</p>
        ) : (
          <>
            <div className="kpi-grid">
              <div className="kpi-card">
                <div className="kpi-label">Headcount (finalized)</div>
                <div className="kpi-value">{report.headcount}</div>
                <div className="kpi-sub">{report.recordCount} finalized record(s)</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Total {metricLabels[report.metric]} (USD)</div>
                <div className="kpi-value">{report.totals.selectedMetricUsd} USD</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Average {metricLabels[report.metric]}</div>
                <div className="kpi-value">
                  {report.averageUsd ? `${report.averageUsd} USD` : "N/A"}
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Median {metricLabels[report.metric]}</div>
                <div className="kpi-value">
                  {report.medianUsd ? `${report.medianUsd} USD` : "N/A"}
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Min / Max {metricLabels[report.metric]}</div>
                <div className="kpi-value">
                  {report.minUsd && report.maxUsd
                    ? `${report.minUsd} – ${report.maxUsd} USD`
                    : "N/A"}
                </div>
              </div>
            </div>

            {report.recordsExcludedWithoutFx > 0 ? (
              <div role="alert" className="form-alert">
                {report.recordsExcludedWithoutFx} finalized record(s) have no FX rate and were excluded from USD totals.
              </div>
            ) : null}

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>USD Totals</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net</th>
                    <th>Employer Contributions</th>
                    <th>CTC</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="mono-cell">Consolidated USD</td>
                    <td className="mono-cell">{report.totals.grossUsd} USD</td>
                    <td className="mono-cell">{report.totals.deductionsUsd} USD</td>
                    <td className="mono-cell">{report.totals.netUsd} USD</td>
                    <td className="mono-cell">{report.totals.employerContributionsUsd} USD</td>
                    <td className="mono-cell">{report.totals.ctcUsd} USD</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {report ? (
        <>
          <section className="panel-card" aria-label="Local currency totals">
            <h2>Local currency totals</h2>
            {report.localCurrencyTotals.length === 0 ? (
              <p className="directory-summary">No finalized records match the current filters.</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Currency</th>
                      <th>Records</th>
                      <th>Gross</th>
                      <th>Deductions</th>
                      <th>Net</th>
                      <th>Employer</th>
                      <th>CTC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.localCurrencyTotals.map((row) => (
                      <tr key={row.currencyCode}>
                        <td className="mono-cell">{row.currencyCode}</td>
                        <td className="mono-cell">{row.recordCount}</td>
                        <td className="mono-cell">{row.grossAmount}</td>
                        <td className="mono-cell">{row.deductionsAmount}</td>
                        <td className="mono-cell">{row.netAmount}</td>
                        <td className="mono-cell">{row.employerContributionsAmount}</td>
                        <td className="mono-cell">{row.ctcAmount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel-card" aria-label="Salary distribution">
            <h2>Salary distribution ({metricLabels[report.metric]} USD)</h2>
            {report.distribution.length === 0 ? (
              <p className="directory-summary">No distribution data available.</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>USD Band</th>
                      <th>Records</th>
                      <th>Distribution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.distribution.map((bucket) => (
                      <tr key={bucket.label}>
                        <td className="mono-cell">{bucket.label}</td>
                        <td className="mono-cell">{bucket.count}</td>
                        <td>
                          <div className="distribution-cell">
                            <div className="distribution-track">
                              <div
                                className="distribution-fill"
                                style={{
                                  width: `${Math.round((bucket.count / maxBucketCount) * 100)}%`,
                                  minWidth: bucket.count > 0 ? "6px" : "0",
                                }}
                              />
                            </div>
                            <span className="distribution-value">
                              {report.recordCount > 0
                                ? `${Math.round((bucket.count / report.recordCount) * 100)}%`
                                : "0%"}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel-card" aria-label="Monthly trend">
            <h2>Monthly trend (USD)</h2>
            {report.monthlyTrend.length === 0 ? (
              <p className="directory-summary">No monthly trend data available.</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Headcount</th>
                      <th>Records</th>
                      <th>Gross USD</th>
                      <th>Net USD</th>
                      <th>CTC USD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.monthlyTrend.map((point) => (
                      <tr key={`${point.periodYear}-${point.periodMonth}`}>
                        <td className="mono-cell">
                          {formatPeriodValue(point.periodYear, point.periodMonth)}
                        </td>
                        <td className="mono-cell">{point.headcount}</td>
                        <td className="mono-cell">{point.recordCount}</td>
                        <td className="mono-cell">{point.grossUsd}</td>
                        <td className="mono-cell">{point.netUsd}</td>
                        <td className="mono-cell">{point.ctcUsd}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel-card" aria-label="Breakdown by country and department">
            <h2>Breakdown by country &amp; department ({metricLabels[report.metric]} USD)</h2>
            {report.byCountry.length === 0 && report.byDepartment.length === 0 ? (
              <p className="directory-summary">No group breakdowns available.</p>
            ) : (
              <div className="breakdown-grid">
                <div>
                  <h3 className="breakdown-panel-title">By country</h3>
                  <div className="table-scroll">
                    <table className="data-table data-table-compact">
                      <thead>
                        <tr>
                          <th>Country</th>
                          <th>Headcount</th>
                          <th>Total USD</th>
                          <th>Average USD</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.byCountry.map((group) => (
                          <tr key={group.key}>
                            <td><strong>{group.key}</strong></td>
                            <td className="mono-cell">{group.headcount}</td>
                            <td className="mono-cell">{group.totalUsd}</td>
                            <td className="mono-cell">{group.averageUsd}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <h3 className="breakdown-panel-title">By department</h3>
                  <div className="table-scroll">
                    <table className="data-table data-table-compact">
                      <thead>
                        <tr>
                          <th>Department</th>
                          <th>Headcount</th>
                          <th>Total USD</th>
                          <th>Average USD</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.byDepartment.map((group) => (
                          <tr key={group.key}>
                            <td><strong>{group.key}</strong></td>
                            <td className="mono-cell">{group.headcount}</td>
                            <td className="mono-cell">{group.totalUsd}</td>
                            <td className="mono-cell">{group.averageUsd}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="panel-card" aria-label="Component expenditure">
            <h2>Component expenditure (USD)</h2>
            {report.byComponent.length === 0 ? (
              <p className="directory-summary">No component expenditure data available.</p>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Component</th>
                      <th>Category</th>
                      <th>Records</th>
                      <th>Total USD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.byComponent.map((comp) => (
                      <tr key={`${comp.componentCode}-${comp.category}`}>
                        <td className="mono-cell">{comp.componentCode}</td>
                        <td><strong>{comp.componentName}</strong></td>
                        <td className="nowrap-cell">
                          <span className={categoryBadgeClasses[comp.category] ?? "category-badge"}>
                            {categoryLabels[comp.category] ?? comp.category}
                          </span>
                        </td>
                        <td className="mono-cell">{comp.recordCount}</td>
                        <td className="mono-cell">{comp.totalUsd}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
      </div>
    </WorkspaceLayout>
  );
}
