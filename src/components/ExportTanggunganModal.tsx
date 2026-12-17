import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  X,
  Calendar,
  Filter,
  Download,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  Building2,
  Users,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { ACADEMIC_MONTHS, AcademicMonth } from '../types';
import {
  formatDateIndo,
  formatRupiah,
  getTodayDateString,
} from '../utils/formatters';
import {
  calendarMonthToAcademicMonth,
  computeStudentTanggungan,
  downloadTanggunganExcel,
  getAcademicMonthYearLabel,
  TanggunganExportOptions,
} from '../utils/exportTanggunganExcel';

interface ExportTanggunganModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultIncludeSyahriah?: boolean;
  defaultIncludeInfak?: boolean;
  defaultGradeFilter?: number | 'ALL';
}

export const ExportTanggunganModal: React.FC<ExportTanggunganModalProps> = ({
  isOpen,
  onClose,
  defaultIncludeSyahriah = true,
  defaultIncludeInfak = true,
  defaultGradeFilter = 'ALL',
}) => {
  const { students, syahriahPayments, transactions, schoolProfile } = useFinance();

  const todayStr = getTodayDateString();
  const initialCalendarMonth = Number(todayStr.slice(5, 7)) || new Date().getMonth() + 1;

  const [cutoffDate, setCutoffDate] = useState<string>(todayStr);
  const [cutoffMonth, setCutoffMonth] = useState<AcademicMonth>(
    calendarMonthToAcademicMonth(initialCalendarMonth)
  );
  const [useDateCutoff, setUseDateCutoff] = useState<boolean>(true);
  const [gradeFilter, setGradeFilter] = useState<number | 'ALL'>(defaultGradeFilter);
  const [statusFilter, setStatusFilter] = useState<'AKTIF' | 'ALL'>('AKTIF');
  const [onlyWithArrears, setOnlyWithArrears] = useState<boolean>(false);
  const [includeSyahriah, setIncludeSyahriah] = useState<boolean>(defaultIncludeSyahriah);
  const [includeInfaqPembangunan, setIncludeInfaqPembangunan] = useState<boolean>(defaultIncludeInfak);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  const exportOptions: TanggunganExportOptions = useMemo(
    () => ({
      cutoffMonth,
      cutoffDate,
      useDateCutoff,
      gradeFilter,
      statusFilter,
      onlyWithArrears,
      includeSyahriah,
      includeInfaqPembangunan,
    }),
    [
      cutoffMonth,
      cutoffDate,
      useDateCutoff,
      gradeFilter,
      statusFilter,
      onlyWithArrears,
      includeSyahriah,
      includeInfaqPembangunan,
    ]
  );

  const previewData = useMemo(() => {
    return computeStudentTanggungan(
      students,
      syahriahPayments,
      transactions,
      schoolProfile,
      exportOptions
    );
  }, [students, syahriahPayments, transactions, schoolProfile, exportOptions]);

  if (!isOpen) return null;

  const handleDateChange = (newDate: string) => {
    setCutoffDate(newDate);
    if (newDate && newDate.length >= 7) {
      const mNum = Number(newDate.slice(5, 7));
      if (mNum >= 1 && mNum <= 12) {
        setCutoffMonth(calendarMonthToAcademicMonth(mNum));
      }
    }
  };

  const handleSetEndOfMonthDate = (month: AcademicMonth) => {
    setCutoffMonth(month);
    const match = (schoolProfile.academicYear || '').match(/(\d{4})\s*\/\s*(\d{4})/);
    const nowYear = new Date().getFullYear();
    const startYear = match ? Number(match[1]) : nowYear;
    const endYear = match ? Number(match[2]) : nowYear + 1;
    const monthToCal: Record<AcademicMonth, number> = {
      Juli: 7,
      Agustus: 8,
      September: 9,
      Oktober: 10,
      November: 11,
      Desember: 12,
      Januari: 1,
      Februari: 2,
      Maret: 3,
      April: 4,
      Mei: 5,
      Juni: 6,
    };
    const calMonth = monthToCal[month];
    const year = calMonth >= 7 ? startYear : endYear;
    const lastDay = new Date(year, calMonth, 0).getDate();
    const formatted = `${year}-${String(calMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    setCutoffDate(formatted);
  };

  const handleDownload = () => {
    if (!includeSyahriah && !includeInfaqPembangunan) return;
    const result = downloadTanggunganExcel(
      students,
      syahriahPayments,
      transactions,
      schoolProfile,
      exportOptions
    );
    setExportFeedback(
      `Berhasil mengunduh ${result.exportedCount} data siswa (${result.filename})`
    );
    setTimeout(() => {
      setExportFeedback(null);
    }, 6000);
  };

  const cutoffMonthIndex = ACADEMIC_MONTHS.indexOf(cutoffMonth);
  const totalMonthsRequired = cutoffMonthIndex >= 0 ? cutoffMonthIndex + 1 : 12;

  return (
    <div
      id="export-tanggungan-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
    >
      <div
        id="export-tanggungan-modal-container"
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-emerald-200 my-6 animate-in fade-in zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="bg-linear-to-r from-emerald-800 via-teal-800 to-emerald-900 text-white p-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-6 h-6 text-emerald-200" />
            </div>
            <div>
              <h3 className="font-bold text-base sm:text-lg text-white leading-tight">
                Unduh Seluruh Tanggungan Keuangan Siswa (.xlsx)
              </h3>
              <p className="text-xs text-emerald-100/90 mt-0.5">
                Atur batas bulan/tanggal cut-off untuk mengekspor rekap tunggakan Syahriah &amp; Infak Pembangunan ke Excel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/75 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {exportFeedback && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center gap-2.5 text-xs text-emerald-900 animate-in fade-in">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">{exportFeedback}</span>
            </div>
          )}

          {/* Section 1: Pengaturan Batas Tanggal & Bulan */}
          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-950 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-700" />
                <span>Pengaturan Batas Waktu / Cut-off Tanggungan</span>
              </h4>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleDateChange(getTodayDateString())}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer transition-colors"
                >
                  Per Hari Ini
                </button>
                <button
                  type="button"
                  onClick={() => handleSetEndOfMonthDate('Desember')}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer transition-colors"
                >
                  Semester 1 (s.d. Des)
                </button>
                <button
                  type="button"
                  onClick={() => handleSetEndOfMonthDate('Juni')}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer transition-colors"
                >
                  Akhir Tahun (s.d. Jun)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Batas Tanggal Cut-off */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Batas Tanggal Cut-off Laporan
                </label>
                <input
                  type="date"
                  value={cutoffDate}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs sm:text-sm font-mono font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <label className="mt-2 flex items-start gap-2 cursor-pointer text-[11px] text-gray-700">
                  <input
                    type="checkbox"
                    checked={useDateCutoff}
                    onChange={(e) => setUseDateCutoff(e.target.checked)}
                    className="mt-0.5 rounded text-emerald-700 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span>
                    Hanya akui pembayaran yang tercatat s.d. tanggal{' '}
                    <strong>{cutoffDate ? formatDateIndo(cutoffDate) : '-'}</strong>
                  </span>
                </label>
              </div>

              {/* Batas Bulan Syahriah */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Tanggungan Syahriah Sampai Dengan Bulan
                </label>
                <select
                  value={cutoffMonth}
                  onChange={(e) => setCutoffMonth(e.target.value as AcademicMonth)}
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-xl text-xs sm:text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  {ACADEMIC_MONTHS.map((month, idx) => (
                    <option key={month} value={month}>
                      s.d. {getAcademicMonthYearLabel(month, schoolProfile.academicYear)} ({idx + 1} bulan wajib: Jul–{month.slice(0, 3)})
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-[11px] text-emerald-800 leading-relaxed">
                  Kewajiban Syahriah dihitung untuk <strong>{totalMonthsRequired} bulan</strong> (Juli s.d. {cutoffMonth}). Bulan setelah {cutoffMonth} belum dihitung sebagai tunggakan.
                </p>
              </div>
            </div>
          </div>

          {/* Section 2: Filter Komponen & Ruang Lingkup */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Komponen Tanggungan */}
            <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Jenis Tanggungan</span>
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setIncludeSyahriah(true);
                    setIncludeInfaqPembangunan(true);
                  }}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-md border transition-colors cursor-pointer ${
                    includeSyahriah && includeInfaqPembangunan
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                  }`}
                >
                  {includeSyahriah && includeInfaqPembangunan
                    ? '✓ Semua Jadi Satu'
                    : 'Gabungkan Semua'}
                </button>
              </div>

              <label className="flex items-center gap-2.5 p-2 bg-white rounded-lg border border-gray-200 cursor-pointer hover:border-emerald-300 transition-colors">
                <input
                  type="checkbox"
                  checked={includeSyahriah}
                  onChange={(e) => {
                    if (!e.target.checked && !includeInfaqPembangunan) return;
                    setIncludeSyahriah(e.target.checked);
                  }}
                  className="rounded text-emerald-700 focus:ring-emerald-500 cursor-pointer"
                />
                <GraduationCap className="w-4 h-4 text-emerald-700 shrink-0" />
                <div className="text-xs">
                  <span className="font-semibold text-gray-900 block">
                    Syahriah / SPP Bulanan
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Juli s.d. {cutoffMonth} ({totalMonthsRequired} bln)
                  </span>
                </div>
              </label>

              <label className="flex items-center gap-2.5 p-2 bg-white rounded-lg border border-gray-200 cursor-pointer hover:border-teal-300 transition-colors">
                <input
                  type="checkbox"
                  checked={includeInfaqPembangunan}
                  onChange={(e) => {
                    if (!e.target.checked && !includeSyahriah) return;
                    setIncludeInfaqPembangunan(e.target.checked);
                  }}
                  className="rounded text-teal-700 focus:ring-teal-500 cursor-pointer"
                />
                <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
                <div className="text-xs">
                  <span className="font-semibold text-gray-900 block">
                    Infak Pembangunan / Gedung
                  </span>
                  <span className="text-[11px] text-gray-500">
                    Target {formatRupiah(schoolProfile.targetInfaqPembangunan || 500000)} / siswa
                  </span>
                </div>
              </label>
            </div>

            {/* Filter Siswa */}
            <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/60 space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-emerald-700" />
                <span>Filter Data Siswa</span>
              </h4>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Tingkat Kelas
                  </label>
                  <select
                    value={String(gradeFilter)}
                    onChange={(e) =>
                      setGradeFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-800 cursor-pointer"
                  >
                    <option value="ALL">Semua Kelas (1-6)</option>
                    {[1, 2, 3, 4, 5, 6].map((gr) => (
                      <option key={gr} value={gr}>
                        Kelas {gr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Status Siswa
                  </label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'AKTIF' | 'ALL')}
                    className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg text-xs font-medium text-gray-800 cursor-pointer"
                  >
                    <option value="AKTIF">Siswa Aktif Saja</option>
                    <option value="ALL">Semua Status</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={onlyWithArrears}
                  onChange={(e) => setOnlyWithArrears(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500 cursor-pointer"
                />
                <span>Hanya ekspor siswa yang masih memiliki tanggungan (&gt; Rp 0)</span>
              </label>
            </div>
          </div>

          {/* Section 3: Ringkasan Pratinjau Real-Time */}
          <div className="border border-gray-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-800 uppercase tracking-wide">
                Pratinjau Data yang Akan Diunduh ({previewData.summary.totalStudents} Siswa)
              </span>
              <span className="text-[11px] text-gray-500">
                {previewData.summary.arrearsCount} menunggak • {previewData.summary.lunasCount} lunas
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 bg-white border-b border-gray-100">
              <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
                <span className="text-[11px] text-gray-500 block">Siswa Diekspor</span>
                <span className="text-sm font-bold font-mono text-gray-900">
                  {previewData.summary.totalStudents} Anak
                </span>
              </div>

              {includeSyahriah && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                  <span className="text-[11px] text-amber-800 block">
                    Tunggakan Syahriah
                  </span>
                  <span className="text-sm font-bold font-mono text-amber-950">
                    {formatRupiah(previewData.summary.totalTunggakanSyahriah)}
                  </span>
                </div>
              )}

              {includeInfaqPembangunan && (
                <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200">
                  <span className="text-[11px] text-teal-800 block">
                    Tunggakan Infak Gedung
                  </span>
                  <span className="text-sm font-bold font-mono text-teal-950">
                    {formatRupiah(previewData.summary.totalTunggakanInfak)}
                  </span>
                </div>
              )}

              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200">
                <span className="text-[11px] text-rose-800 font-semibold block">
                  Total Tanggungan
                </span>
                <span className="text-sm font-bold font-mono text-rose-900">
                  {formatRupiah(previewData.summary.grandTotalTanggungan)}
                </span>
              </div>
            </div>

            {/* Mini preview table (top 5 rows) */}
            {previewData.rows.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-gray-100 text-gray-700 font-semibold border-b border-gray-200">
                    <tr>
                      <th className="py-2 px-3">Nama Siswa</th>
                      <th className="py-2 px-2 text-center">Kelas</th>
                      {includeSyahriah && (
                        <th className="py-2 px-3 text-right">Syahriah s.d. {cutoffMonth.slice(0, 3)}</th>
                      )}
                      {includeInfaqPembangunan && (
                        <th className="py-2 px-3 text-right">Sisa Infak</th>
                      )}
                      <th className="py-2 px-3 text-right">Total Tanggungan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {previewData.rows.slice(0, 5).map((r) => (
                      <tr key={r.student.id} className="hover:bg-gray-50">
                        <td className="py-2 px-3 font-medium text-gray-900">
                          {r.student.name}
                          {r.student.isExempt && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 bg-purple-100 text-purple-800 rounded">
                              Bebas Syahriah
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-center text-gray-600">
                          {r.student.classGroup}
                        </td>
                        {includeSyahriah && (
                          <td className="py-2 px-3 text-right font-mono text-amber-800">
                            {formatRupiah(r.tunggakanSyahriah)}
                          </td>
                        )}
                        {includeInfaqPembangunan && (
                          <td className="py-2 px-3 text-right font-mono text-teal-800">
                            {formatRupiah(r.tunggakanInfak)}
                          </td>
                        )}
                        <td className="py-2 px-3 text-right font-mono font-bold text-rose-700">
                          {formatRupiah(r.totalTanggungan)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {previewData.rows.length > 5 && (
                  <div className="px-3 py-1.5 bg-gray-50 text-[11px] text-gray-500 text-center border-t border-gray-100">
                    Menampilkan 5 dari {previewData.rows.length} siswa. Seluruh data beserta Matriks &amp; Rekap Per Kelas tersedia lengkap di file Excel.
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 text-center text-xs text-gray-500 flex flex-col items-center gap-1.5">
                <AlertCircle className="w-5 h-5 text-gray-400" />
                <span>Tidak ada data siswa yang sesuai dengan filter yang dipilih.</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 bg-gray-50 border-t border-gray-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] text-gray-500">
            Format berkas: <strong>Microsoft Excel (.xlsx)</strong> •{' '}
            {includeSyahriah && includeInfaqPembangunan
              ? '1 File Terpadu (Gabungan Jadi Satu: Syahriah + Infak + Total)'
              : 'Rekap Tanggungan Siswa'}
          </div>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={previewData.rows.length === 0}
              className="px-5 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 active:scale-95 disabled:opacity-50 rounded-xl shadow-sm transition-all cursor-pointer flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>
                {includeSyahriah && includeInfaqPembangunan
                  ? 'Unduh Excel Gabungan (.xlsx)'
                  : 'Unduh Excel Tanggungan (.xlsx)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
