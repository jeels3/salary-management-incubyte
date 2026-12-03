import PDFDocument from "pdfkit";
import type { SalarySlip, SalarySlipLineItem } from "../domain/payroll.types.js";
import type { SalarySlipPdfRenderer } from "../domain/salary-slip.js";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatMoney(value: string): string {
  const trimmed = value.trim();
  const [whole, fraction = ""] = trimmed.split(".");
  const normalizedFrac = fraction.replace(/0+$/, "");
  const targetDecimals = Math.max(2, normalizedFrac.length);
  return `${whole}.${normalizedFrac.padEnd(targetDecimals, "0")}`;
}

function formatPeriodHeading(year: number, month: number): string {
  const name = MONTH_NAMES[month - 1] ?? String(month).padStart(2, "0");
  return `${name} ${year} (${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")})`;
}

function formatEmploymentType(type: SalarySlip["employee"]["employmentType"]): string {
  switch (type) {
    case "FULL_TIME":
      return "Full-time";
    case "PART_TIME":
      return "Part-time";
    case "CONTRACT":
      return "Contract";
    default:
      return type;
  }
}

function formatBasis(item: SalarySlipLineItem): string {
  if (item.calculationType === "FIXED") {
    return item.isProratable ? "Fixed (Prorated)" : "Fixed";
  }
  const basisLabel = item.percentageBasis === "GROSS" ? "Gross" : "Basic";
  return `${item.configuredValue}% of ${basisLabel}`;
}

export class PdfkitSalarySlipRenderer implements SalarySlipPdfRenderer {
  render(slip: SalarySlip): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: "A4", margin: 40 });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk: Buffer) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      const pageLeft = 40;
      const contentWidth = 515;
      const colRight = pageLeft + contentWidth;

      doc.rect(pageLeft, 36, contentWidth, 64).fill("#0f3b44");
      doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(18).text("ACME", pageLeft + 18, 50);
      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor("#c9dde0")
        .text("Compensation & Payroll", pageLeft + 18, 72);

      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(14)
        .text("MONTHLY SALARY SLIP", pageLeft, 48, { width: contentWidth - 18, align: "right" });
      doc
        .font("Helvetica")
        .fontSize(9.5)
        .fillColor("#d9f3a4")
        .text(formatPeriodHeading(slip.periodYear, slip.periodMonth), pageLeft, 68, {
          width: contentWidth - 18,
          align: "right",
        });

      let y = 114;
      doc
        .fillColor("#5a6c72")
        .font("Helvetica")
        .fontSize(8.5)
        .text(`Slip No: ${slip.slipNumber}`, pageLeft, y)
        .text(`Status: FINALIZED`, pageLeft, y, { width: contentWidth, align: "right" });

      y += 16;
      doc.rect(pageLeft, y, contentWidth, 88).fillAndStroke("#f4f7f8", "#d7e0e3");

      const leftX = pageLeft + 14;
      const midX = pageLeft + 272;
      const infoRows: Array<[string, string, string, string]> = [
        ["Employee Name", slip.employee.fullName, "Payday Date", slip.paydayDate],
        ["Employee ID", slip.employee.employeeCode, "Paid Days", `${slip.attendance.paidDays} / ${slip.attendance.calendarDaysInMonth}`],
        ["Department", `${slip.employee.department} · ${slip.employee.jobTitle}`, "Unpaid Leave", `${slip.attendance.unpaidLeaveDays} day(s)`],
        ["Country / Type", `${slip.employee.country} (${formatEmploymentType(slip.employee.employmentType)})`, "Currency", slip.appliedFxRate ? `${slip.currencyCode} (1 USD = ${slip.appliedFxRate})` : slip.currencyCode],
      ];

      let infoY = y + 12;
      for (const [lLabel, lValue, rLabel, rValue] of infoRows) {
        doc.fillColor("#5a6c72").font("Helvetica").fontSize(8).text(lLabel, leftX, infoY);
        doc.fillColor("#1a2b30").font("Helvetica-Bold").fontSize(8.5).text(lValue, leftX + 78, infoY, { width: 170 });
        doc.fillColor("#5a6c72").font("Helvetica").fontSize(8).text(rLabel, midX, infoY);
        doc.fillColor("#1a2b30").font("Helvetica-Bold").fontSize(8.5).text(rValue, midX + 74, infoY, { width: 155 });
        infoY += 18;
      }

      y += 104;

      const drawSectionTable = (
        title: string,
        items: SalarySlipLineItem[],
        totalLabel: string,
        totalAmount: string,
        emptyText: string,
      ) => {
        if (y > 680) {
          doc.addPage();
          y = 44;
        }
        doc.fillColor("#0f3b44").font("Helvetica-Bold").fontSize(10.5).text(title, pageLeft, y);
        y += 16;

        doc.rect(pageLeft, y, contentWidth, 20).fill("#e9eff1");
        doc.fillColor("#203b44").font("Helvetica-Bold").fontSize(8.5);
        doc.text("Component", pageLeft + 10, y + 6, { width: 185 });
        doc.text("Calculation", pageLeft + 200, y + 6, { width: 130 });
        doc.text("Base", pageLeft + 335, y + 6, { width: 80, align: "right" });
        doc.text(`Amount (${slip.currencyCode})`, pageLeft + 420, y + 6, { width: 85, align: "right" });
        y += 20;

        if (items.length === 0) {
          doc.rect(pageLeft, y, contentWidth, 22).stroke("#e1e8ea");
          doc.fillColor("#5a6c72").font("Helvetica").fontSize(8.5).text(emptyText, pageLeft + 10, y + 7);
          y += 22;
        } else {
          for (const item of items) {
            if (y > 730) {
              doc.addPage();
              y = 44;
            }
            doc.rect(pageLeft, y, contentWidth, 22).stroke("#e1e8ea");
            doc.fillColor("#1a2b30").font("Helvetica").fontSize(8.5);
            doc.text(`${item.componentName} (${item.componentCode})`, pageLeft + 10, y + 7, { width: 185 });
            doc.fillColor("#5a6c72").text(formatBasis(item), pageLeft + 200, y + 7, { width: 130 });
            doc.fillColor("#1a2b30").text(formatMoney(item.baseAmount), pageLeft + 335, y + 7, { width: 80, align: "right" });
            doc.font("Helvetica-Bold").text(formatMoney(item.calculatedAmount), pageLeft + 420, y + 7, { width: 85, align: "right" });
            y += 22;
          }
        }

        doc.rect(pageLeft, y, contentWidth, 22).fill("#f4f7f8").stroke("#d7e0e3");
        doc.fillColor("#0f3b44").font("Helvetica-Bold").fontSize(9);
        doc.text(totalLabel, pageLeft + 10, y + 6, { width: 320 });
        doc.text(`${slip.currencyCode} ${formatMoney(totalAmount)}`, pageLeft + 340, y + 6, {
          width: 165,
          align: "right",
        });
        y += 32;
      };

      drawSectionTable(
        "Earnings",
        slip.earnings,
        "Gross Earnings",
        slip.totals.grossAmount,
        "No earnings recorded for this period.",
      );

      drawSectionTable(
        "Deductions",
        slip.deductions,
        "Total Deductions",
        slip.totals.deductionsAmount,
        "No deductions recorded for this period.",
      );

      if (y > 680) {
        doc.addPage();
        y = 44;
      }

      doc.rect(pageLeft, y, contentWidth, 46).fill("#0f3b44");
      doc.fillColor("#c9dde0").font("Helvetica").fontSize(9).text("NET SALARY PAYABLE", pageLeft + 14, y + 10);
      doc
        .fillColor("#ffffff")
        .font("Helvetica-Bold")
        .fontSize(15)
        .text(`${slip.currencyCode} ${formatMoney(slip.totals.netAmount)}`, pageLeft + 14, y + 23);

      if (slip.totals.netUsd) {
        doc
          .fillColor("#d9f3a4")
          .font("Helvetica-Bold")
          .fontSize(10)
          .text(`USD Equivalent: USD ${formatMoney(slip.totals.netUsd)}`, pageLeft, y + 18, {
            width: contentWidth - 14,
            align: "right",
          });
      }
      y += 60;

      if (slip.employerContributions.length > 0) {
        drawSectionTable(
          "Employer Contributions & Simplified CTC",
          slip.employerContributions,
          "Total Employer Contributions",
          slip.totals.employerContributionsAmount,
          "No employer contributions recorded.",
        );
      }

      if (y > 730) {
        doc.addPage();
        y = 44;
      }
      doc.rect(pageLeft, y, contentWidth, 24).fillAndStroke("#f4f7f8", "#d7e0e3");
      doc.fillColor("#203b44").font("Helvetica-Bold").fontSize(9).text("Simplified CTC (Gross + Employer Contributions)", pageLeft + 10, y + 7);
      doc.text(`${slip.currencyCode} ${formatMoney(slip.totals.ctcAmount)}`, pageLeft + 340, y + 7, {
        width: 165,
        align: "right",
      });
      y += 38;

      doc
        .moveTo(pageLeft, y)
        .lineTo(colRight, y)
        .strokeColor("#d7e0e3")
        .stroke();
      doc
        .fillColor("#5a6c72")
        .font("Helvetica")
        .fontSize(8)
        .text(
          `Finalized: ${slip.finalizedAt.slice(0, 10)} · Generated: ${slip.generatedAt.slice(0, 10)} · This is a system-generated salary slip from an immutable finalized payroll record.`,
          pageLeft,
          y + 8,
          { width: contentWidth },
        );

      doc.end();
    });
  }
}
