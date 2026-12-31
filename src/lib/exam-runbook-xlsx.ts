import ExcelJS from "exceljs";
import {
  EXAM_RUNBOOK_PHASES,
  EXAM_RUNBOOK_PHASE_LABEL,
  type ExamRunbookCheck,
  type ExamRunbookItem,
} from "./exam-runbook";

/** 시험일 런북 엑셀(.xlsx) 내보내기 — 5단계 시트 + 스타일(헤더 채움·테두리·줄바꿈·고정 행) */

const HEADERS = [
  "영역",
  "시간",
  "항목",
  "진행여부",
  "업무 관련 링크",
  "비고",
  "복사문구",
] as const;

const COLUMN_WIDTHS = [14, 12, 48, 10, 36, 26, 32];

const ARGB = {
  ink: "FF191F28",
  mutedInk: "FF6B7684",
  headerFill: "FFEBF4FF",
  headerBorder: "FFC5DCFF",
  border: "FFD9DEE5",
  groupTintA: "FFFFFFFF",
  groupTintB: "FFF6F9FD",
  areaFill: "FFEDF3FB",
} as const;

type ThinBorder = Partial<ExcelJS.Borders>;

function thinBorder(color: string): ThinBorder {
  const side: ExcelJS.Border = { style: "thin", color: { argb: color } };
  return { top: side, left: side, bottom: side, right: side };
}

export type ExamRunbookXlsxInput = {
  items: ExamRunbookItem[];
  checks: Pick<ExamRunbookCheck, "itemId" | "checked">[];
  occurrenceDate: string;
};

export async function buildExamRunbookXlsx(
  input: ExamRunbookXlsxInput,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Totd";
  workbook.created = new Date();
  workbook.modified = new Date();

  const checkedIds = new Set(
    input.checks.filter((c) => c.checked).map((c) => c.itemId),
  );

  for (const phase of EXAM_RUNBOOK_PHASES) {
    const sheetName = EXAM_RUNBOOK_PHASE_LABEL[phase.id];
    const ws = workbook.addWorksheet(sheetName, {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    COLUMN_WIDTHS.forEach((width, idx) => {
      ws.getColumn(idx + 1).width = width;
    });

    // 헤더 행 (1행 고정)
    const header = ws.addRow([...HEADERS]);
    header.height = 22;
    header.eachCell((cell) => {
      cell.font = {
        name: "Malgun Gothic",
        size: 11,
        bold: true,
        color: { argb: ARGB.ink },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: ARGB.headerFill },
      };
      cell.alignment = {
        horizontal: "center",
        vertical: "middle",
        wrapText: true,
      };
      cell.border = thinBorder(ARGB.headerBorder);
    });

    const list = input.items
      .filter((item) => item.phase === phase.id)
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder);

    let groupIndex = -1;
    let prevArea: string | null = null;
    let currentRange: { startRow: number; endRow: number } | null = null;
    const groupRanges: { startRow: number; endRow: number }[] = [];

    list.forEach((item, idx) => {
      const areaLabel = item.area.trim() || "공통";
      const isAreaStart = areaLabel !== prevArea;
      const rowNumber = idx + 2; // 1행은 헤더

      if (isAreaStart) {
        groupIndex += 1;
        if (currentRange) groupRanges.push(currentRange);
        currentRange = { startRow: rowNumber, endRow: rowNumber };
        prevArea = areaLabel;
      } else if (currentRange) {
        currentRange.endRow = rowNumber;
      }

      const checked = checkedIds.has(item.id);
      const row = ws.addRow([
        isAreaStart ? areaLabel : "",
        item.timeLabel,
        item.title,
        checked ? "o" : "",
        item.linksText,
        item.note,
        item.templateCopyText,
      ]);

      const rowFill = groupIndex % 2 === 0 ? ARGB.groupTintA : ARGB.groupTintB;

      for (let c = 1; c <= HEADERS.length; c += 1) {
        const cell = row.getCell(c);
        const isAreaCell = c === 1;
        cell.border = thinBorder(ARGB.border);
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: isAreaCell ? ARGB.areaFill : rowFill },
        };
        cell.font = {
          name: "Malgun Gothic",
          size: 10,
          bold: isAreaCell,
          strike: c === 3 && checked,
          color: {
            argb: checked && c === 3 ? ARGB.mutedInk : ARGB.ink,
          },
        };
        cell.alignment = {
          horizontal: c === 1 || c === 2 || c === 4 ? "center" : "left",
          vertical: isAreaCell ? "middle" : "top",
          wrapText: true,
        };
      }
    });

    if (currentRange) groupRanges.push(currentRange);

    // 같은 영역이 연속된 행은 영역 칸을 세로로 병합 (스프레드시트처럼)
    for (const range of groupRanges) {
      if (range.endRow > range.startRow) {
        ws.mergeCells(range.startRow, 1, range.endRow, 1);
      }
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}
