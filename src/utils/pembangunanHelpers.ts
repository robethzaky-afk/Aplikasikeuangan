import { FinancialTransaction, Student } from '../types';

/**
 * Mengecek apakah sebuah transaksi termasuk dalam buku kas Infak / Dana Pembangunan.
 */
export function isPembangunanTransaction(t: FinancialTransaction): boolean {
  if (t.isPembangunan === true) return true;
  if (t.category === 'INFAQ_PEMBANGUNAN') return true;
  if (t.category.startsWith('INFAQ_PEMBANGUNAN_')) return true;
  if (t.category === 'WAKAF_PEMBANGUNAN') return true;
  if (t.category === 'MUTASI_SUBSIDI_MADRASAH') return true;
  if (t.category.startsWith('BANGUNAN_')) return true;
  if (t.category === 'PEMBANGUNAN_INCOME_LAIN') return true;
  return false;
}

/**
 * Mengecek apakah sebuah transaksi adalah pemasukan infak pembangunan (bukan mutasi subsidi kas umum).
 */
export function isPembangunanMurniIncome(t: FinancialTransaction): boolean {
  if (t.type !== 'INCOME') return false;
  if (t.category === 'MUTASI_SUBSIDI_MADRASAH') return false;
  return isPembangunanTransaction(t);
}

/**
 * Mengecek apakah transaksi pemasukan pembangunan berpotensi merupakan setoran siswa.
 */
export function isStudentInfaqIncome(t: FinancialTransaction): boolean {
  if (!isPembangunanMurniIncome(t)) return false;
  if (t.studentId) return true;
  if (
    t.category === 'INFAQ_PEMBANGUNAN_SISWA' ||
    t.category === 'INFAQ_PEMBANGUNAN' ||
    t.category === 'PEMBANGUNAN_INCOME_LAIN' ||
    t.category === 'WAKAF_PEMBANGUNAN'
  ) {
    return true;
  }
  return false;
}

const normalizeText = (val?: string): string =>
  String(val || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

/**
 * Mencocokkan transaksi pemasukan Infak Pembangunan ke ID siswa secara akurat.
 * Mendukung pencocokan langsung via studentId, maupun fallback cerdas via nama siswa / payerOrPayee
 * + kelas/NIS apabila data tersinkron dari cloud tanpa kolom student_id.
 */
export function resolvePembangunanStudentId(
  t: FinancialTransaction,
  students: Student[]
): string | undefined {
  if (!isStudentInfaqIncome(t)) return undefined;

  // 1. Prioritas utama: studentId eksplisit
  if (t.studentId) {
    const cleanId = String(t.studentId).trim();
    const direct = students.find((s) => String(s.id).trim() === cleanId);
    if (direct) return direct.id;
    // Tetap kembalikan cleanId jika transaksi eksplisit punya studentId (mis. siswa belum termuat/lulus)
    if (cleanId) return cleanId;
  }

  // 2. Fallback: cocokkan studentName atau payerOrPayee dengan nama siswa terdaftar
  const candidateNames = [t.studentName, t.payerOrPayee]
    .map(normalizeText)
    .filter(Boolean);

  if (candidateNames.length === 0) return undefined;

  for (const cand of candidateNames) {
    const exactMatches = students.filter((s) => normalizeText(s.name) === cand);
    if (exactMatches.length === 1) {
      return exactMatches[0].id;
    }
    if (exactMatches.length > 1) {
      // Disambiguasi menggunakan classGroup atau NIS jika ada nama kembar
      const trxClass = normalizeText(t.classGroup);
      if (trxClass) {
        const byClass = exactMatches.find(
          (s) =>
            normalizeText(s.classGroup) === trxClass ||
            String(s.grade) === trxClass
        );
        if (byClass) return byClass.id;
      }
      const descNorm = normalizeText(t.description);
      const byNis = exactMatches.find(
        (s) => s.nis && descNorm.includes(normalizeText(s.nis))
      );
      if (byNis) return byNis.id;
      return exactMatches[0].id;
    }
  }

  return undefined;
}

/**
 * Menghitung ringkasan terbayar per siswa secara konsisten untuk seluruh komponen UI & laporan.
 */
export function buildStudentInfaqPaidMap(
  transactions: FinancialTransaction[],
  students: Student[],
  cutoffDate?: string
): Map<string, { total: number; count: number; lastDate: string }> {
  const paidMap = new Map<string, { total: number; count: number; lastDate: string }>();
  const normalizedCutoff = (cutoffDate || '').slice(0, 10);

  transactions.forEach((t) => {
    if (!isStudentInfaqIncome(t)) return;
    if (normalizedCutoff) {
      const tDate = (t.date || '').slice(0, 10);
      if (tDate && tDate > normalizedCutoff) return;
    }

    const matchedStudentId = resolvePembangunanStudentId(t, students);
    if (!matchedStudentId) return;

    const current = paidMap.get(matchedStudentId) || {
      total: 0,
      count: 0,
      lastDate: t.date || '-',
    };
    paidMap.set(matchedStudentId, {
      total: current.total + (Number(t.amount) || 0),
      count: current.count + 1,
      lastDate:
        t.date && (current.lastDate === '-' || t.date > current.lastDate)
          ? t.date
          : current.lastDate,
    });
  });

  return paidMap;
}
