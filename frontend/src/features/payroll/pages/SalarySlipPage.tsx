import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import { payrollErrorMessage, type PayrollApi } from "../api/payroll-api";
import {
  salarySlipByPayrollIdQueryOptions,
  useDownloadSalarySlipPdfMutation,
} from "../api/payroll-queries";
import { SalarySlipView } from "../components/SalarySlipView";

export function SalarySlipPage({ api }: { api: PayrollApi }) {
  const { id = "" } = useParams();
  const { session } = useAuth();
  const [downloadError, setDownloadError] = useState("");

  const slipQuery = useQuery(
    salarySlipByPayrollIdQueryOptions(api, id, Boolean(session)),
  );
  const downloadMutation = useDownloadSalarySlipPdfMutation(api);

  const slip = slipQuery.data ?? null;
  const loading = slipQuery.isPending;
  const downloading = downloadMutation.isPending;
  const errorMessage =
    downloadError ||
    (slipQuery.isError ? payrollErrorMessage(slipQuery.error) : "");

  async function handleDownloadPdf() {
    if (!slip) {
      return;
    }
    setDownloadError("");
    try {
      await downloadMutation.mutateAsync({
        mode: "byPayrollId",
        id: slip.payrollRecordId,
        fallbackFilename: `salary-slip-${slip.employee.employeeCode}-${slip.periodLabel}.pdf`,
      });
    } catch (error) {
      setDownloadError(payrollErrorMessage(error));
    }
  }

  return (
    <WorkspaceLayout>
      <div className="back-row">
        <Link to={id ? `/payroll/${id}` : "/payroll"} className="back-link">
          ← Back to payroll record
        </Link>
      </div>

      {errorMessage ? (
        <div role="alert" className="form-alert">
          {errorMessage}
        </div>
      ) : null}

      {loading ? (
        <p className="directory-summary">Loading salary slip...</p>
      ) : slip ? (
        <SalarySlipView
          slip={slip}
          downloading={downloading}
          onDownloadPdf={() => void handleDownloadPdf()}
          showFullPageLink={false}
        />
      ) : null}
    </WorkspaceLayout>
  );
}
