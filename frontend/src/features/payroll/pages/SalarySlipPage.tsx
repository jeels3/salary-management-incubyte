import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import { PayrollApiError, payrollErrorMessage, type PayrollApi } from "../api/payroll-api";
import { SalarySlipView } from "../components/SalarySlipView";
import type { SalarySlip } from "../schemas/payroll.schemas";

export function SalarySlipPage({ api }: { api: PayrollApi }) {
  const { id = "" } = useParams();
  const { session, expireSession } = useAuth();
  const [slip, setSlip] = useState<SalarySlip | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (!session || !id) {
      return;
    }
    let cancelled = false;
    api.getSalarySlipByPayrollId(id).then(
      (loaded) => {
        if (cancelled) {
          return;
        }
        setSlip(loaded);
        setErrorMessage("");
        setLoading(false);
      },
      (error) => {
        if (cancelled) {
          return;
        }
        if (error instanceof PayrollApiError && error.status === 401) {
          expireSession();
          return;
        }
        setErrorMessage(payrollErrorMessage(error));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, expireSession, id, session]);

  async function handleDownloadPdf() {
    if (!slip) {
      return;
    }
    setErrorMessage("");
    setDownloading(true);
    try {
      await api.downloadSalarySlipPdfByPayrollId(
        slip.payrollRecordId,
        `salary-slip-${slip.employee.employeeCode}-${slip.periodLabel}.pdf`,
      );
    } catch (error) {
      if (error instanceof PayrollApiError && error.status === 401) {
        expireSession();
        return;
      }
      setErrorMessage(payrollErrorMessage(error));
    } finally {
      setDownloading(false);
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
