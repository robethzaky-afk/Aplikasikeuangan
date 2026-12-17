import * as XLSX from 'xlsx';
import {
  ACADEMIC_MONTHS,
  AcademicMonth,
  FinancialTransaction,
  SchoolProfile,
  Student,
  SyahriahPaymentRecord,
} from '../types';
import { formatDateIndo, formatRupiah } from './formatters';

export interface TanggunganExportOptions {
  cutoffMonth: AcademicMonth;
  cutoffDate: string; // YYYY-MM-DD
  useDateCutoff: boolean;
  gradeFilter: number | 'ALL';
  statusFilter: 'AKTIF' | 'ALL';
  onlyWithArrears: boolean;
  includeSyahriah: boolean;
  includeInfaqPembangunan: boolean;
}

export interface StudentTanggunganRow {
  student: Student;
  ratePerMonth: number;
  requiredMonths: AcademicMonth[];
  paidMonthsInRange: AcademicMonth[];
  unpaidMonthsInRange: AcademicMonth[];
  allPaidMonths: AcademicMonth[];
  kewajibanSyahriah: number;
  terbayarSyahriah: number;
  tunggakanSyahriah: number;
  targetInfak: number;
  terbayarInfak: number;
  tunggakanInfak: number;
  totalTanggungan: number;
  statusLabel: 'LUNAS' | 'ADA TANGGUNGAN' | 'BEBAS SYAHRIAH';
}

export interface TanggunganComputationResult {
  rows: StudentTanggunganRow[];
  summary: {
    totalStudents: number;
    lunasCount: number;
    arrearsCount: number;
    exemptCount: number;
    totalKewajibanSyahriah: number;
    totalTerbayarSyahriah: number;
    totalTunggakanSyahriah: number;
    totalTargetInfak: number;
    totalTerbayarInfak: number;
    totalTunggakanInfak: number;
    grandTotalTanggungan: number;
  };
}

/**
 * Mengonversi angka bulan kalender (1-12) menjadi nama AcademicMonth (Juli - Juni)
 */
export function calendarMonthToAcademicMonth(calendarMonth1to12: number): AcademicMonth {
  const map: Record<number, AcademicMonth> = {
    7: 'Juli',
    8: 'Agustus',
    9: 'September',
    10: 'Oktober',
    11: 'November',
    12: 'Desember',
    1: 'Januari',
    2: 'Februari',
    3: 'Maret',
    4: 'April',
    5: 'Mei',
    6: 'Juni',
  };
  return map[calendarMonth1to12] || 'Desember';
}

/**
 * Mendapatkan tahun label untuk bulan akademik berdasarkan tahun pelajaran (misal "2025/2026")
 */
export function getAcademicMonthYearLabel(
  month: AcademicMonth,
  academicYear: string
): string {
  const match = (academicYear || '').match(/(\d{4})\s*\/\s*(\d{4})/);
  if (!match) return month;
  const startYear = match[1];
  const endYear = match[2];
  const idx = ACADEMIC_MONTHS.indexOf(month);
  const year = idx <= 5 ? startYear : endYear;
  return `${month} ${year}`;
}

/**
 * Mengecek apakah sebuah transaksi termasuk kategori pemasukan infak pembangunan siswa
 */
function isPembangunanIncomeForStudent(t: FinancialTransaction): boolean {
  if (t.type !== 'INCOME' || !t.studentId) return false;
  if (t.isPembangunan === true) return true;
  if (t.category === 'INFAQ_PEMBANGUNAN') return true;
  if (t.category.startsWith('INFAQ_PEMBANGUNAN_')) return true;
  if (t.category === 'WAKAF_PEMBANGUNAN') return true;
  if (t.category === 'PEMBANGUNAN_INCOME_LAIN') return true;
  return false;
}

/**
 * Menghitung rekapitulasi tanggungan seluruh siswa berdasarkan filter dan batas bulan/tanggal
 */
export function computeStudentTanggungan(
  students: Student[],
  syahriahPayments: SyahriahPaymentRecord[],
  transactions: FinancialTransaction[],
  schoolProfile: SchoolProfile,
  options: TanggunganExportOptions
): TanggunganComputationResult {
  const cutoffIdx = ACADEMIC_MONTHS.indexOf(options.cutoffMonth);
  const effectiveIdx = cutoffIdx >= 0 ? cutoffIdx : ACADEMIC_MONTHS.length - 1;
  const requiredMonths = ACADEMIC_MONTHS.slice(0, effectiveIdx + 1);
  const targetInfakPerStudent = schoolProfile.targetInfaqPembangunan || 500000;
  const standardRate = schoolProfile.standardSyahriah || 20000;
  const normalizedCutoffDate = (options.cutoffDate || '').slice(0, 10);

  // Kumpulkan bulan terbayar per siswa (memperhatikan filter cutoffDate jika aktif)
  const paidMonthsByStudent = new Map<string, Set<AcademicMonth>>();
  syahriahPayments.forEach((p) => {
    if (options.useDateCutoff && normalizedCutoffDate) {
      const pDate = (p.paymentDate || '').slice(0, 10);
      if (pDate && pDate > normalizedCutoffDate) return;
    }
    const existing = paidMonthsByStudent.get(p.studentId) || new Set<AcademicMonth>();
    (p.months || []).forEach((m) => existing.add(m));
    paidMonthsByStudent.set(p.studentId, existing);
  });

  // Kumpulkan total pembayaran Infak Pembangunan per siswa (memperhatikan filter cutoffDate jika aktif)
  const paidInfakByStudent = new Map<string, number>();
  transactions.forEach((t) => {
    if (!isPembangunanIncomeForStudent(t) || !t.studentId) return;
    if (options.useDateCutoff && normalizedCutoffDate) {
      const tDate = (t.date || '').slice(0, 10);
      if (tDate && tDate > normalizedCutoffDate) return;
    }
    paidInfakByStudent.set(
      t.studentId,
      (paidInfakByStudent.get(t.studentId) || 0) + (t.amount || 0)
    );
  });

  // Filter & urutkan siswa
  const filteredStudents = students
    .filter((s) => (options.statusFilter === 'AKTIF' ? s.status === 'AKTIF' : true))
    .filter((s) => (options.gradeFilter === 'ALL' ? true : s.grade === options.gradeFilter))
    .sort((a, b) => a.grade - b.grade || a.classGroup.localeCompare(b.classGroup) || a.name.localeCompare(b.name));

  const allRows: StudentTanggunganRow[] = filteredStudents.map((student) => {
    const paidSet = paidMonthsByStudent.get(student.id) || new Set<AcademicMonth>();
    const allPaidMonths = ACADEMIC_MONTHS.filter((m) => paidSet.has(m));

    const ratePerMonth = student.isExempt ? 0 : student.monthlySyahriah || standardRate;
    const paidMonthsInRange = student.isExempt
      ? [...requiredMonths]
      : requiredMonths.filter((m) => paidSet.has(m));
    const unpaidMonthsInRange = student.isExempt
      ? []
      : requiredMonths.filter((m) => !paidSet.has(m));

    const kewajibanSyahriah = student.isExempt ? 0 : requiredMonths.length * ratePerMonth;
    const terbayarSyahriah = student.isExempt ? 0 : paidMonthsInRange.length * ratePerMonth;
    const tunggakanSyahriah = student.isExempt ? 0 : unpaidMonthsInRange.length * ratePerMonth;

    const targetInfak = targetInfakPerStudent;
    const terbayarInfak = paidInfakByStudent.get(student.id) || 0;
    const tunggakanInfak = Math.max(0, targetInfak - terbayarInfak);

    const totalTanggungan =
      (options.includeSyahriah ? tunggakanSyahriah : 0) +
      (options.includeInfaqPembangunan ? tunggakanInfak : 0);

    let statusLabel: 'LUNAS' | 'ADA TANGGUNGAN' | 'BEBAS SYAHRIAH' = 'LUNAS';
    if (totalTanggungan > 0) {
      statusLabel = 'ADA TANGGUNGAN';
    } else if (student.isExempt && !options.includeInfaqPembangunan) {
      statusLabel = 'BEBAS SYAHRIAH';
    }

    return {
      student,
      ratePerMonth,
      requiredMonths,
      paidMonthsInRange,
      unpaidMonthsInRange,
      allPaidMonths,
      kewajibanSyahriah,
      terbayarSyahriah,
      tunggakanSyahriah,
      targetInfak,
      terbayarInfak,
      tunggakanInfak,
      totalTanggungan,
      statusLabel,
    };
  });

  const rows = options.onlyWithArrears
    ? allRows.filter((r) => r.totalTanggungan > 0)
    : allRows;

  const summary = rows.reduce(
    (acc, r) => {
      acc.totalStudents += 1;
      if (r.totalTanggungan > 0) {
        acc.arrearsCount += 1;
      } else {
        acc.lunasCount += 1;
      }
      if (r.student.isExempt) {
        acc.exemptCount += 1;
      }
      acc.totalKewajibanSyahriah += r.kewajibanSyahriah;
      acc.totalTerbayarSyahriah += r.terbayarSyahriah;
      acc.totalTunggakanSyahriah += r.tunggakanSyahriah;
      acc.totalTargetInfak += r.targetInfak;
      acc.totalTerbayarInfak += r.terbayarInfak;
      acc.totalTunggakanInfak += r.tunggakanInfak;
      acc.grandTotalTanggungan += r.totalTanggungan;
      return acc;
    },
    {
      totalStudents: 0,
      lunasCount: 0,
      arrearsCount: 0,
      exemptCount: 0,
      totalKewajibanSyahriah: 0,
      totalTerbayarSyahriah: 0,
      totalTunggakanSyahriah: 0,
      totalTargetInfak: 0,
      totalTerbayarInfak: 0,
      totalTunggakanInfak: 0,
      grandTotalTanggungan: 0,
    }
  );

  return { rows, summary };
}

/**
 * Terapkan format angka ribuan (#,##0) pada kolom numerik tertentu di worksheet
 */
function applyCurrencyNumberFormat(
  ws: XLSX.WorkSheet,
  startRowZeroBased: number,
  endRowZeroBased: number,
  numericColIndices: number[]
) {
  for (let r = startRowZeroBased; r <= endRowZeroBased; r++) {
    for (const c of numericColIndices) {
      const cellAddress = XLSX.utils.encode_cell({ r, c });
      const cell = ws[cellAddress];
      if (cell && typeof cell.v === 'number') {
        cell.z = '#,##0';
      }
    }
  }
}

/**
 * Menghasilkan dan mengunduh file Excel (.xlsx) rekapitulasi tanggungan keuangan siswa
 */
export function downloadTanggunganExcel(
  students: Student[],
  syahriahPayments: SyahriahPaymentRecord[],
  transactions: FinancialTransaction[],
  schoolProfile: SchoolProfile,
  options: TanggunganExportOptions
): { filename: string; exportedCount: number } {
  const { rows, summary } = computeStudentTanggungan(
    students,
    syahriahPayments,
    transactions,
    schoolProfile,
    options
  );

  const wb = XLSX.utils.book_new();
  const cutoffIdx = ACADEMIC_MONTHS.indexOf(options.cutoffMonth);
  const monthCount = cutoffIdx >= 0 ? cutoffIdx + 1 : 12;
  const cutoffMonthLabel = getAcademicMonthYearLabel(
    options.cutoffMonth,
    schoolProfile.academicYear
  );
  const cutoffDateFormatted = options.cutoffDate
    ? formatDateIndo(options.cutoffDate)
    : formatDateIndo(new Date().toISOString().slice(0, 10));

  const scopeLabel =
    options.gradeFilter === 'ALL' ? 'Semua Kelas (1 - 6)' : `Kelas ${options.gradeFilter}`;
  const statusLabel =
    options.statusFilter === 'AKTIF' ? 'Siswa Aktif' : 'Semua Status Siswa';
  const paymentFilterLabel = options.useDateCutoff
    ? `Pembayaran tercatat s.d. tanggal ${cutoffDateFormatted}`
    : 'Seluruh pembayaran tercatat hingga saat ini';

  // =========================================================================
  // SHEET 1: REKAP TANGGUNGAN SISWA
  // =========================================================================
  const headersSheet1: string[] = [
    'No',
    'NIS',
    'NISN',
    'Nama Siswa',
    'L/P',
    'Tingkat',
    'Kelas/Rombel',
    'Nama Wali',
    'No. WA Wali',
    'Status Biaya',
  ];

  const currencyColsSheet1: number[] = [];

  if (options.includeSyahriah) {
    currencyColsSheet1.push(headersSheet1.length); // Tarif/bln
    headersSheet1.push('Tarif Syahriah/Bln (Rp)');

    currencyColsSheet1.push(headersSheet1.length); // Kewajiban
    headersSheet1.push(`Kewajiban Syahriah s.d. ${options.cutoffMonth} (Rp)`);

    currencyColsSheet1.push(headersSheet1.length); // Terbayar
    headersSheet1.push(`Syahriah Terbayar s.d. ${options.cutoffMonth} (Rp)`);

    headersSheet1.push('Jml Bln Nunggak');
    headersSheet1.push('Rincian Bulan Tunggakan');

    currencyColsSheet1.push(headersSheet1.length); // Tunggakan Syahriah
    headersSheet1.push('Tunggakan Syahriah (Rp)');
  }

  if (options.includeInfaqPembangunan) {
    currencyColsSheet1.push(headersSheet1.length); // Target Infak
    headersSheet1.push('Target Infak Pembangunan (Rp)');

    currencyColsSheet1.push(headersSheet1.length); // Terbayar Infak
    headersSheet1.push('Infak Pembangunan Terbayar (Rp)');

    currencyColsSheet1.push(headersSheet1.length); // Tunggakan Infak
    headersSheet1.push('Tunggakan Infak Pembangunan (Rp)');
  }

  headersSheet1.push('Rincian Gabungan Tanggungan');
  currencyColsSheet1.push(headersSheet1.length); // Grand Total Tanggungan
  headersSheet1.push('TOTAL SELURUH TANGGUNGAN (Rp)');
  headersSheet1.push('Status Tanggungan');

  const sheet1Aoa: (string | number)[][] = [
    [`REKAPITULASI GABUNGAN SELURUH TANGGUNGAN KEUANGAN SISWA - ${schoolProfile.name.toUpperCase()}`],
    [
      `${schoolProfile.institution} • Tahun Ajaran ${schoolProfile.academicYear} • Ruang Lingkup: ${scopeLabel} (${statusLabel})`,
    ],
    [
      `Batas Tagihan Syahriah: Juli s.d. ${cutoffMonthLabel} (${monthCount} Bulan) | ${paymentFilterLabel}`,
    ],
    [`Tanggal Unduh: ${formatDateIndo(new Date().toISOString().slice(0, 10))}`],
    [],
    headersSheet1,
  ];

  rows.forEach((r, idx) => {
    const rowData: (string | number)[] = [
      idx + 1,
      r.student.nis || '-',
      r.student.nisn || '-',
      r.student.name,
      r.student.gender,
      r.student.grade,
      r.student.classGroup,
      r.student.guardianName || '-',
      r.student.guardianPhone || '-',
      r.student.isExempt ? 'Bebas Syahriah / Yatim' : 'Reguler',
    ];

    if (options.includeSyahriah) {
      rowData.push(
        r.ratePerMonth,
        r.kewajibanSyahriah,
        r.terbayarSyahriah,
        r.unpaidMonthsInRange.length,
        r.student.isExempt
          ? 'Bebas Biaya'
          : r.unpaidMonthsInRange.length > 0
          ? r.unpaidMonthsInRange.join(', ')
          : 'Lunas s.d. ' + options.cutoffMonth,
        r.tunggakanSyahriah
      );
    }

    if (options.includeInfaqPembangunan) {
      rowData.push(r.targetInfak, r.terbayarInfak, r.tunggakanInfak);
    }

    const rincianParts: string[] = [];
    if (options.includeSyahriah && r.tunggakanSyahriah > 0) {
      rincianParts.push(
        `Syahriah ${r.unpaidMonthsInRange.length} bln (${r.unpaidMonthsInRange.map((m) => m.slice(0, 3)).join(', ')}): ${formatRupiah(r.tunggakanSyahriah)}`
      );
    }
    if (options.includeInfaqPembangunan && r.tunggakanInfak > 0) {
      rincianParts.push(`Infak Pembangunan: ${formatRupiah(r.tunggakanInfak)}`);
    }
    const rincianGabungan =
      rincianParts.length > 0
        ? rincianParts.join(' + ')
        : 'Lunas Seluruh Tanggungan';

    rowData.push(rincianGabungan, r.totalTanggungan, r.statusLabel);
    sheet1Aoa.push(rowData);
  });

  // Baris Total Sheet 1
  const totalRow1: (string | number)[] = [
    '',
    '',
    '',
    `JUMLAH TOTAL (${summary.totalStudents} Siswa)`,
    '',
    '',
    '',
    '',
    '',
    '',
  ];
  if (options.includeSyahriah) {
    totalRow1.push(
      '',
      summary.totalKewajibanSyahriah,
      summary.totalTerbayarSyahriah,
      rows.reduce((s, r) => s + r.unpaidMonthsInRange.length, 0),
      `${summary.arrearsCount} siswa menunggak`,
      summary.totalTunggakanSyahriah
    );
  }
  if (options.includeInfaqPembangunan) {
    totalRow1.push(
      summary.totalTargetInfak,
      summary.totalTerbayarInfak,
      summary.totalTunggakanInfak
    );
  }
  totalRow1.push(
    `Gabungan Syahriah + Infak Pembangunan`,
    summary.grandTotalTanggungan,
    `${summary.lunasCount} Lunas / ${summary.arrearsCount} Tanggungan`
  );
  sheet1Aoa.push(totalRow1);

  const ws1 = XLSX.utils.aoa_to_sheet(sheet1Aoa);
  const lastColIdx1 = headersSheet1.length - 1;
  ws1['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIdx1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIdx1 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: lastColIdx1 } },
    { s: { r: 3, c: 0 }, e: { r: 3, c: lastColIdx1 } },
  ];

  // Auto column widths Sheet 1
  ws1['!cols'] = headersSheet1.map((h, i) => {
    if (i === 0) return { wch: 5 };
    if (i === 1 || i === 2) return { wch: 14 };
    if (i === 3) return { wch: 28 };
    if (i === 4 || i === 5) return { wch: 9 };
    if (i === 6) return { wch: 13 };
    if (i === 7) return { wch: 22 };
    if (i === 8) return { wch: 16 };
    if (h.includes('Rincian Bulan')) return { wch: 32 };
    if (h.includes('Rincian Gabungan')) return { wch: 46 };
    if (h.includes('Status')) return { wch: 22 };
    return { wch: 22 };
  });

  applyCurrencyNumberFormat(ws1, 6, sheet1Aoa.length - 1, currencyColsSheet1);
  XLSX.utils.book_append_sheet(wb, ws1, 'Semua Tanggungan (Jadi Satu)');

  // =========================================================================
  // SHEET 2: MATRIKS SYAHRIAH PER BULAN (Jika Syahriah dipilih)
  // =========================================================================
  if (options.includeSyahriah) {
    const headersSheet2: string[] = [
      'No',
      'NIS',
      'Nama Siswa',
      'Kelas',
      'Tarif/Bln (Rp)',
      ...ACADEMIC_MONTHS.map((m, idx) =>
        idx <= (monthCount - 1) ? `${m} (Wajib)` : `${m} (Belum Batas)`
      ),
      `Lunas s.d. ${options.cutoffMonth}`,
      `Tunggakan s.d. ${options.cutoffMonth} (Rp)`,
    ];

    const sheet2Aoa: (string | number)[][] = [
      [`MATRIKS PEMBAYARAN SYAHRIAH SISWA (BATAS S.D. ${cutoffMonthLabel.toUpperCase()})`],
      [`${schoolProfile.name} • Tahun Ajaran ${schoolProfile.academicYear} • ${paymentFilterLabel}`],
      [],
      headersSheet2,
    ];

    rows.forEach((r, idx) => {
      const paidSet = new Set(r.allPaidMonths);
      const monthCells = ACADEMIC_MONTHS.map((m, mIdx) => {
        if (r.student.isExempt) return 'BEBAS';
        const isPaid = paidSet.has(m);
        if (mIdx <= (monthCount - 1)) {
          return isPaid ? 'LUNAS' : 'TUNGGAKAN';
        }
        return isPaid ? 'LUNAS (Muka)' : '-';
      });

      sheet2Aoa.push([
        idx + 1,
        r.student.nis || '-',
        r.student.name,
        r.student.classGroup,
        r.ratePerMonth,
        ...monthCells,
        r.student.isExempt
          ? `${monthCount}/${monthCount} (Bebas)`
          : `${r.paidMonthsInRange.length}/${monthCount}`,
        r.tunggakanSyahriah,
      ]);
    });

    const totalTunggakanColIdx2 = headersSheet2.length - 1;
    const totalRow2: (string | number)[] = [
      '',
      '',
      `TOTAL TUNGGAKAN SYAHRIAH S.D. ${options.cutoffMonth.toUpperCase()}`,
      '',
      '',
      ...ACADEMIC_MONTHS.map(() => ''),
      '',
      summary.totalTunggakanSyahriah,
    ];
    sheet2Aoa.push(totalRow2);

    const ws2 = XLSX.utils.aoa_to_sheet(sheet2Aoa);
    ws2['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: headersSheet2.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: headersSheet2.length - 1 } },
    ];
    ws2['!cols'] = headersSheet2.map((h, i) => {
      if (i === 0) return { wch: 5 };
      if (i === 1) return { wch: 13 };
      if (i === 2) return { wch: 26 };
      if (i === 3) return { wch: 10 };
      if (i === 4) return { wch: 15 };
      if (i >= 5 && i < 17) return { wch: 15 };
      return { wch: 24 };
    });
    applyCurrencyNumberFormat(ws2, 4, sheet2Aoa.length - 1, [4, totalTunggakanColIdx2]);
    XLSX.utils.book_append_sheet(wb, ws2, 'Matriks Syahriah');
  }

  // =========================================================================
  // SHEET 3: REKAPITULASI PER TINGKAT KELAS
  // =========================================================================
  const gradesToShow =
    options.gradeFilter === 'ALL' ? [1, 2, 3, 4, 5, 6] : [options.gradeFilter];

  const headersSheet3: string[] = [
    'Tingkat Kelas',
    'Jumlah Siswa',
    'Siswa Lunas',
    'Siswa Menunggak',
  ];
  const currencyColsSheet3: number[] = [];

  if (options.includeSyahriah) {
    currencyColsSheet3.push(headersSheet3.length);
    headersSheet3.push(`Kewajiban Syahriah s.d. ${options.cutoffMonth} (Rp)`);
    currencyColsSheet3.push(headersSheet3.length);
    headersSheet3.push('Syahriah Terbayar (Rp)');
    currencyColsSheet3.push(headersSheet3.length);
    headersSheet3.push('Tunggakan Syahriah (Rp)');
  }
  if (options.includeInfaqPembangunan) {
    currencyColsSheet3.push(headersSheet3.length);
    headersSheet3.push('Target Infak Pembangunan (Rp)');
    currencyColsSheet3.push(headersSheet3.length);
    headersSheet3.push('Infak Terbayar (Rp)');
    currencyColsSheet3.push(headersSheet3.length);
    headersSheet3.push('Tunggakan Infak Pembangunan (Rp)');
  }
  currencyColsSheet3.push(headersSheet3.length);
  headersSheet3.push('TOTAL TANGGUNGAN KELAS (Rp)');

  const sheet3Aoa: (string | number)[][] = [
    [`REKAPITULASI TANGGUNGAN KEUANGAN PER KELAS - ${schoolProfile.name.toUpperCase()}`],
    [`Batas Tagihan Syahriah: Juli s.d. ${cutoffMonthLabel} (${monthCount} Bulan) • ${paymentFilterLabel}`],
    [],
    headersSheet3,
  ];

  gradesToShow.forEach((gr) => {
    const gradeRows = rows.filter((r) => r.student.grade === gr);
    const lunasGr = gradeRows.filter((r) => r.totalTanggungan === 0).length;
    const arrearsGr = gradeRows.length - lunasGr;

    const line: (string | number)[] = [
      `Kelas ${gr}`,
      gradeRows.length,
      lunasGr,
      arrearsGr,
    ];

    if (options.includeSyahriah) {
      line.push(
        gradeRows.reduce((s, r) => s + r.kewajibanSyahriah, 0),
        gradeRows.reduce((s, r) => s + r.terbayarSyahriah, 0),
        gradeRows.reduce((s, r) => s + r.tunggakanSyahriah, 0)
      );
    }
    if (options.includeInfaqPembangunan) {
      line.push(
        gradeRows.reduce((s, r) => s + r.targetInfak, 0),
        gradeRows.reduce((s, r) => s + r.terbayarInfak, 0),
        gradeRows.reduce((s, r) => s + r.tunggakanInfak, 0)
      );
    }
    line.push(gradeRows.reduce((s, r) => s + r.totalTanggungan, 0));
    sheet3Aoa.push(line);
  });

  const totalLine3: (string | number)[] = [
    'TOTAL MADRASAH',
    summary.totalStudents,
    summary.lunasCount,
    summary.arrearsCount,
  ];
  if (options.includeSyahriah) {
    totalLine3.push(
      summary.totalKewajibanSyahriah,
      summary.totalTerbayarSyahriah,
      summary.totalTunggakanSyahriah
    );
  }
  if (options.includeInfaqPembangunan) {
    totalLine3.push(
      summary.totalTargetInfak,
      summary.totalTerbayarInfak,
      summary.totalTunggakanInfak
    );
  }
  totalLine3.push(summary.grandTotalTanggungan);
  sheet3Aoa.push(totalLine3);

  const ws3 = XLSX.utils.aoa_to_sheet(sheet3Aoa);
  ws3['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: headersSheet3.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: headersSheet3.length - 1 } },
  ];
  ws3['!cols'] = headersSheet3.map((_, i) => (i <= 3 ? { wch: 18 } : { wch: 24 }));
  applyCurrencyNumberFormat(ws3, 4, sheet3Aoa.length - 1, currencyColsSheet3);
  XLSX.utils.book_append_sheet(wb, ws3, 'Rekap Per Kelas');

  // Nama file deskriptif
  const dateSuffix = options.cutoffDate || new Date().toISOString().slice(0, 10);
  const gradeSlug = options.gradeFilter === 'ALL' ? 'SemuaKelas' : `Kelas${options.gradeFilter}`;
  const filename = `Tanggungan_Keuangan_Siswa_sd_${options.cutoffMonth}_${gradeSlug}_${dateSuffix}.xlsx`;

  XLSX.writeFile(wb, filename);

  return {
    filename,
    exportedCount: rows.length,
  };
}
