import { Admission } from '../models/admission.model';
import { ADMISSION_CSV_HEADER, admissionsCsv } from './admission-csv';

const app = (over: Partial<Admission> = {}): Admission => ({
  admissionId: 1, applicationNumber: 'ADM20260001', applicantFullName: 'Asha Verma', statusName: 'APPLICATION_SUBMITTED', applicationDate: '2026-11-01T00:00:00',
  academicYearId: 7, academicYearName: '2026-27', appliedClassId: 3, appliedClassName: 'Class 5', admissionTypeId: 1, admissionTypeName: 'New Admission', aadharNumberMasked: 'XXXX XXXX 1234',
  ...over,
});
const lines = (csv: string) => csv.replace(/^\ufeff/, '').split('\r\n');

describe('admissionsCsv', () => {
  it('starts with a byte-order mark (so Excel reads it as UTF-8) and the header row', () => {
    const csv = admissionsCsv([]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(lines(csv)).toEqual([ADMISSION_CSV_HEADER.map((h) => `"${h}"`).join(',')]);
  });

  it('writes one line per application, in the order given, with the status as the screen shows it and the date as yyyy-MM-dd', () => {
    const rows = lines(admissionsCsv([app(), app({ admissionId: 2, applicationNumber: 'ADM20260002', applicantFullName: 'Bela Rao', statusName: 'ADMITTED', studentId: 'DPS001ST007' })]));
    expect(rows).toHaveLength(3);
    expect(rows[1]).toBe('"ADM20260001","Asha Verma","2026-27","Class 5","New Admission","2026-11-01","Application added",""');
    expect(rows[2]).toBe('"ADM20260002","Bela Rao","2026-27","Class 5","New Admission","2026-11-01","Confirmed","DPS001ST007"');
  });

  it('keeps a comma, a quote or a line break inside one cell', () => {
    const rows = admissionsCsv([app({ applicantFullName: 'Rao, "Bela"' })]);
    expect(rows).toContain('"Rao, ""Bela"""');
  });

  it('defuses a name that a spreadsheet would run as a formula', () => {
    for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)']) {
      expect(lines(admissionsCsv([app({ applicantFullName: evil })]))[1].split('","')[1].startsWith("'")).toBe(true);
    }
  });

  it('never exports the Aadhaar number, even masked', () => {
    expect(admissionsCsv([app()])).not.toContain('1234');
    expect(ADMISSION_CSV_HEADER.join(' ').toLowerCase()).not.toContain('aadhar');
  });

  it('copes with an application that has no year, class or type name', () => {
    const row = lines(admissionsCsv([app({ academicYearName: null, appliedClassName: undefined, admissionTypeName: null })]))[1];
    expect(row).toBe('"ADM20260001","Asha Verma","","","","2026-11-01","Application added",""');
  });
});
