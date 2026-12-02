import { useEffect, useId, useState } from "react";
import { Select } from "../../../shared/components/Select";
import { WorkspaceLayout } from "../../../shared/components/WorkspaceLayout";
import { useAuth } from "../../auth/state/auth-context";
import { FxApiError, fxErrorMessage, type FxApi } from "../api/fx-api";
import {
  currencyFormSchema,
  fxConvertFormSchema,
  fxRateFormSchema,
  type Currency,
  type FxConversionResult,
  type FxRate,
} from "../schemas/fx.schemas";

function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function FxRatesPage({ api }: { api: FxApi }) {
  const { session, expireSession } = useAuth();
  const today = formatLocalDate(new Date());

  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [fxRates, setFxRates] = useState<FxRate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadCount, setReloadCount] = useState(0);

  const [currencyCode, setCurrencyCode] = useState("");
  const [currencyName, setCurrencyName] = useState("");
  const [decimalPrecision, setDecimalPrecision] = useState("2");
  const [currencyError, setCurrencyError] = useState("");
  const [currencySuccess, setCurrencySuccess] = useState("");
  const [currencySubmitting, setCurrencySubmitting] = useState(false);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);

  const [rateCurrencyCode, setRateCurrencyCode] = useState("");
  const [ratePerUsd, setRatePerUsd] = useState("");
  const [rateEffectiveDate, setRateEffectiveDate] = useState(today);
  const [rateError, setRateError] = useState("");
  const [rateSuccess, setRateSuccess] = useState("");
  const [rateSubmitting, setRateSubmitting] = useState(false);

  const [convertCurrencyCode, setConvertCurrencyCode] = useState("USD");
  const [convertAmount, setConvertAmount] = useState("");
  const [convertAsOf, setConvertAsOf] = useState(today);
  const [convertError, setConvertError] = useState("");
  const [convertResult, setConvertResult] = useState<{
    currencyCode: string;
    amount: string;
    asOf: string;
    result: FxConversionResult;
  } | null>(null);
  const [converting, setConverting] = useState(false);

  const currencySectionHeadingId = useId();
  const rateSectionHeadingId = useId();
  const convertSectionHeadingId = useId();
  const currencyCodeId = useId();
  const currencyNameId = useId();
  const decimalPrecisionId = useId();
  const rateCurrencyId = useId();
  const ratePerUsdId = useId();
  const rateDateId = useId();
  const convertCurrencyId = useId();
  const convertAmountId = useId();
  const convertDateId = useId();

  useEffect(() => {
    if (!session) {
      return;
    }
    let cancelled = false;
    Promise.all([api.listCurrencies(true), api.listFxRates()]).then(
      ([currencyList, rateList]) => {
        if (cancelled) {
          return;
        }
        setCurrencies(currencyList);
        setFxRates(rateList);
        setRateCurrencyCode((current) => {
          if (current && currencyList.some((c) => c.isActive && c.code !== "USD" && c.code === current)) {
            return current;
          }
          return currencyList.find((c) => c.isActive && c.code !== "USD")?.code ?? "";
        });
        setConvertCurrencyCode((current) => {
          if (current && currencyList.some((c) => c.isActive && c.code === current)) {
            return current;
          }
          return currencyList.find((c) => c.isActive)?.code ?? "USD";
        });
        setLoadError("");
        setLoading(false);
      },
      (error) => {
        if (cancelled) {
          return;
        }
        if (error instanceof FxApiError && error.status === 401) {
          expireSession();
          return;
        }
        setLoadError(fxErrorMessage(error));
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, expireSession, reloadCount, session]);

  const activeCurrencies = currencies.filter((currency) => currency.isActive);
  const activeNonUsdCurrencies = activeCurrencies.filter((currency) => currency.code !== "USD");

  async function handleCreateCurrency(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setCurrencyError("");
    setCurrencySuccess("");
    const parsed = currencyFormSchema.safeParse({
      code: currencyCode,
      name: currencyName,
      decimalPrecision: Number(decimalPrecision),
      isActive: true,
    });
    if (!parsed.success) {
      setCurrencyError(parsed.error.issues[0]?.message ?? "Check the currency details and try again.");
      return;
    }

    setCurrencySubmitting(true);
    try {
      const created = await api.createCurrency(parsed.data);
      setCurrencyCode("");
      setCurrencyName("");
      setDecimalPrecision("2");
      setCurrencySuccess(`Added currency ${created.code} (${created.name}).`);
      setRateCurrencyCode(created.code);
      setReloadCount((count) => count + 1);
    } catch (error) {
      if (error instanceof FxApiError && error.status === 401) {
        expireSession();
        return;
      }
      setCurrencyError(fxErrorMessage(error));
    } finally {
      setCurrencySubmitting(false);
    }
  }

  async function handleToggleCurrency(currency: Currency) {
    if (!session || currency.code === "USD") {
      return;
    }
    setCurrencyError("");
    setCurrencySuccess("");
    setTogglingCode(currency.code);
    try {
      const updated = await api.updateCurrency(currency.code, {
        isActive: !currency.isActive,
      });
      setCurrencySuccess(
        `${updated.code} is now ${updated.isActive ? "active" : "inactive"}.`,
      );
      setReloadCount((count) => count + 1);
    } catch (error) {
      if (error instanceof FxApiError && error.status === 401) {
        expireSession();
        return;
      }
      setCurrencyError(fxErrorMessage(error));
    } finally {
      setTogglingCode(null);
    }
  }

  async function handleCreateRate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setRateError("");
    setRateSuccess("");
    const parsed = fxRateFormSchema.safeParse({
      currencyCode: rateCurrencyCode,
      ratePerUsd,
      effectiveDate: rateEffectiveDate,
    });
    if (!parsed.success) {
      setRateError(parsed.error.issues[0]?.message ?? "Check the FX rate details and try again.");
      return;
    }

    setRateSubmitting(true);
    try {
      const created = await api.createFxRate(parsed.data);
      setRatePerUsd("");
      setRateSuccess(
        `Saved FX rate 1 USD = ${created.ratePerUsd} ${created.currencyCode} effective ${created.effectiveDate}.`,
      );
      setReloadCount((count) => count + 1);
    } catch (error) {
      if (error instanceof FxApiError && error.status === 401) {
        expireSession();
        return;
      }
      setRateError(fxErrorMessage(error));
    } finally {
      setRateSubmitting(false);
    }
  }

  async function handleConvert(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) {
      return;
    }
    setConvertError("");
    const parsed = fxConvertFormSchema.safeParse({
      currencyCode: convertCurrencyCode,
      amount: convertAmount,
      asOf: convertAsOf,
    });
    if (!parsed.success) {
      setConvertError(parsed.error.issues[0]?.message ?? "Check the conversion inputs and try again.");
      return;
    }

    setConverting(true);
    try {
      const result = await api.convertToUsd(parsed.data);
      setConvertResult({
        currencyCode: parsed.data.currencyCode.toUpperCase(),
        amount: parsed.data.amount,
        asOf: parsed.data.asOf,
        result,
      });
    } catch (error) {
      if (error instanceof FxApiError && error.status === 401) {
        expireSession();
        return;
      }
      setConvertError(fxErrorMessage(error));
    } finally {
      setConverting(false);
    }
  }

  return (
    <WorkspaceLayout>
      <div className="page-header-row">
        <div>
          <span className="section-tag"><span className="tag-line" />COMPENSATION &amp; FX</span>
          <h1>Currencies and FX rates</h1>
          <p className="workspace-description">
            Manage supported currencies, record effective-dated USD exchange rates, and verify historical conversions.
          </p>
        </div>
      </div>
      {loadError ? (
        <div role="alert" className="form-alert">
          {loadError}
        </div>
      ) : null}

      <div className="fx-top-grid">
        <section className="panel-card" aria-labelledby={currencySectionHeadingId}>
          <div className="panel-header">
            <h2 id={currencySectionHeadingId}>Supported currencies</h2>
          </div>
          <p className="panel-helper">
            Enable currencies for salary packages and payroll. USD is the reporting base currency.
          </p>

          <form onSubmit={handleCreateCurrency} className="section-form-block" noValidate>
            <div className="form-grid">
              <div className="field">
                <label htmlFor={currencyCodeId}>Currency code</label>
                <input
                  id={currencyCodeId}
                  type="text"
                  maxLength={3}
                  value={currencyCode}
                  onChange={(event) => setCurrencyCode(event.target.value.toUpperCase())}
                  placeholder="SGD"
                />
              </div>

              <div className="field">
                <label htmlFor={currencyNameId}>Currency name</label>
                <input
                  id={currencyNameId}
                  type="text"
                  maxLength={80}
                  value={currencyName}
                  onChange={(event) => setCurrencyName(event.target.value)}
                  placeholder="Singapore Dollar"
                />
              </div>

              <div className="field">
                <label htmlFor={decimalPrecisionId}>Decimal precision</label>
                <Select
                  id={decimalPrecisionId}
                  value={decimalPrecision}
                  onChange={(nextValue) => setDecimalPrecision(nextValue)}
                  options={[
                    { value: "0", label: "0 decimals" },
                    { value: "1", label: "1 decimal" },
                    { value: "2", label: "2 decimals" },
                    { value: "3", label: "3 decimals" },
                    { value: "4", label: "4 decimals" },
                  ]}
                />
              </div>
            </div>

            <div className="form-actions">
              <button type="submit" className="primary-button inline-button" disabled={currencySubmitting}>
                {currencySubmitting ? "Adding currency..." : "Add currency"}
              </button>
            </div>
          </form>

          {currencyError ? (
            <div role="alert" className="form-alert">
              {currencyError}
            </div>
          ) : null}
          {currencySuccess ? <div className="form-success">{currencySuccess}</div> : null}

          {loading ? (
            <p className="directory-summary">Loading currencies...</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Precision</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {currencies.map((currency) => (
                    <tr key={currency.code}>
                      <td className="mono-cell">{currency.code}</td>
                      <td>{currency.name}</td>
                      <td className="mono-cell">{currency.decimalPrecision}</td>
                      <td className="nowrap-cell">
                        <span
                          className={`status-pill ${
                            currency.isActive ? "active" : "inactive"
                          }`}
                        >
                          {currency.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="nowrap-cell">
                        <button
                          type="button"
                          className="secondary-button compact-button"
                          disabled={currency.code === "USD" || togglingCode === currency.code}
                          onClick={() => handleToggleCurrency(currency)}
                        >
                          {currency.code === "USD"
                            ? "Base currency"
                            : togglingCode === currency.code
                              ? "Updating..."
                              : currency.isActive
                                ? "Deactivate"
                                : "Activate"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel-card" aria-labelledby={rateSectionHeadingId}>
          <div className="panel-header">
            <h2 id={rateSectionHeadingId}>Exchange rates</h2>
          </div>
          <p className="panel-helper">
            Enter local currency units per 1 USD (e.g., 1 USD = 85.00 INR). Recorded effective-dated rates are immutable.
          </p>

          <form onSubmit={handleCreateRate} className="section-form-block" noValidate>
            <div className="form-grid">
              <div className="field">
                <label htmlFor={rateCurrencyId}>Currency</label>
                <Select
                  id={rateCurrencyId}
                  value={rateCurrencyCode}
                  disabled={activeNonUsdCurrencies.length === 0}
                  placeholder="No non-USD currency"
                  onChange={(nextValue) => setRateCurrencyCode(nextValue)}
                  options={activeNonUsdCurrencies.map((currency) => ({
                    value: currency.code,
                    label: `${currency.code} — ${currency.name}`,
                  }))}
                />
              </div>

              <div className="field">
                <label htmlFor={ratePerUsdId}>Rate per USD</label>
                <input
                  id={ratePerUsdId}
                  type="text"
                  inputMode="decimal"
                  value={ratePerUsd}
                  onChange={(event) => setRatePerUsd(event.target.value)}
                  placeholder="85.000000"
                />
              </div>

              <div className="field">
                <label htmlFor={rateDateId}>Effective date</label>
                <input
                  id={rateDateId}
                  type="date"
                  value={rateEffectiveDate}
                  onChange={(event) => setRateEffectiveDate(event.target.value)}
                />
              </div>
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="primary-button inline-button"
                disabled={rateSubmitting || activeNonUsdCurrencies.length === 0}
              >
                {rateSubmitting ? "Saving rate..." : "Save rate"}
              </button>
            </div>
          </form>

          {rateError ? (
            <div role="alert" className="form-alert">
              {rateError}
            </div>
          ) : null}
          {rateSuccess ? <div className="form-success">{rateSuccess}</div> : null}

          {loading ? (
            <p className="directory-summary">Loading exchange rates...</p>
          ) : fxRates.length === 0 ? (
            <p className="directory-summary">No FX rates recorded yet.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table data-table-compact">
                <thead>
                  <tr>
                    <th>Currency</th>
                    <th>Rate per USD</th>
                    <th>Effective date</th>
                    <th>Recorded</th>
                  </tr>
                </thead>
                <tbody>
                  {fxRates.map((rate) => (
                    <tr key={rate.id}>
                      <td className="mono-cell">{rate.currencyCode}</td>
                      <td className="mono-cell">{rate.ratePerUsd}</td>
                      <td className="mono-cell">{rate.effectiveDate}</td>
                      <td className="mono-cell">{rate.createdAt.slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="panel-card" aria-labelledby={convertSectionHeadingId}>
        <div className="panel-header">
          <h2 id={convertSectionHeadingId}>USD conversion tester</h2>
        </div>
        <p className="panel-helper">
          Check how local amounts convert to USD using the latest rate effective on or before the selected as-of date.
        </p>

        <form onSubmit={handleConvert} noValidate>
          <div className="form-grid">
            <div className="field">
              <label htmlFor={convertCurrencyId}>Currency</label>
              <Select
                id={convertCurrencyId}
                value={convertCurrencyCode}
                onChange={(nextValue) => setConvertCurrencyCode(nextValue)}
                options={activeCurrencies.map((currency) => ({
                  value: currency.code,
                  label: `${currency.code} — ${currency.name}`,
                }))}
              />
            </div>

            <div className="field">
              <label htmlFor={convertAmountId}>Local amount</label>
              <input
                id={convertAmountId}
                type="text"
                inputMode="decimal"
                value={convertAmount}
                onChange={(event) => setConvertAmount(event.target.value)}
                placeholder="100000"
              />
            </div>

            <div className="field">
              <label htmlFor={convertDateId}>As-of date</label>
              <input
                id={convertDateId}
                type="date"
                value={convertAsOf}
                onChange={(event) => setConvertAsOf(event.target.value)}
              />
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="primary-button inline-button" disabled={converting}>
              {converting ? "Converting..." : "Convert to USD"}
            </button>
          </div>
        </form>

        {convertError ? (
          <div role="alert" className="form-alert" style={{ marginTop: "16px", marginBottom: 0 }}>
            {convertError}
          </div>
        ) : null}

        {convertResult ? (
          <div
            role="status"
            style={{ marginTop: "16px", marginBottom: 0 }}
            className={convertResult.result.conversionAvailable ? "form-success" : "form-alert"}
          >
            {convertResult.result.conversionAvailable
              ? `${convertResult.result.usdAmount} USD (from ${convertResult.amount} ${convertResult.currencyCode} at rate ${convertResult.result.appliedFxRate} effective ${convertResult.result.effectiveDate})`
              : `USD conversion is unavailable for ${convertResult.currencyCode} as of ${convertResult.asOf} because no effective FX rate exists on or before that date.`}
          </div>
        ) : null}
      </section>
    </WorkspaceLayout>
  );
}
