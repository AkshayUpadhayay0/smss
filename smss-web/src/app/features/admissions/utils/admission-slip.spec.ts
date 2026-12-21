import { AdmissionDetail } from '../models/admission.model';
import { admissionSlipHtml } from './admission-slip';

const detail = (over: Partial<AdmissionDetail> = {}): AdmissionDetail => ({
  admissionId: 1, applicationNumber: 'ADM20260001', applicantFullName: 'Asha Verma', applicantFirstName: 'Asha', applicantMiddleName: null, applicantLastName: 'Verma',
  statusName: 'APPLICATION_SUBMITTED', applicationDate: '2026-11-01T00:00:00', dateOfBirth: '2018-05-14', academicYearId: 7, academicYearName: '2026-27',
  appliedClassId: 3, appliedClassName: 'Class 1', admissionTypeId: 1, admissionTypeName: 'New Admission',
  guardianName: 'Ravi Verma', guardianRelationship: 'FATHER', guardianMobileNumber: '9876543210', aadharNumberMasked: 'XXXX XXXX 7788', createdAt: '', updatedAt: '',
  ...over,
});

describe('admissionSlipHtml', () => {
  it('prints the application number, school, applicant, class, year, type, guardian and the received date', () => {
    const html = admissionSlipHtml(detail(), 'Delhi Public School');
    for (const text of ['Delhi Public School', 'ADM20260001', 'Asha Verma', 'Class 1', '2026-27', 'New Admission', 'Ravi Verma (Father)', '9876543210', 'Application added', '01 Nov 2026', '14 May 2018']) {
      expect(html).toContain(text);
    }
  });

  it('says in words that it is a receipt and not an admission while the application is only added', () => {
    expect(admissionSlipHtml(detail(), 'S')).toContain('not a confirmation of admission');
    expect(admissionSlipHtml(detail({ statusName: 'ADMITTED' }), 'S')).toContain('confirmed and the student admitted');
    expect(admissionSlipHtml(detail({ statusName: 'REJECTED' }), 'S')).toContain('marked "Rejected"');
  });

  it('never prints the Aadhaar number, not even masked', () => {
    const html = admissionSlipHtml(detail(), 'S');
    expect(html).not.toContain('7788');
    expect(html.toLowerCase()).not.toContain('aadhar');
  });

  it('escapes anything typed by a person, so a name cannot inject markup', () => {
    const html = admissionSlipHtml(detail({ applicantFirstName: '<img src=x onerror=alert(1)>', applicantLastName: '', guardianName: '"><script>x()</script>' }), '<b>School</b>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>x()');
    expect(html).not.toContain('<b>School</b>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('shows a dash for a missing value and a generic heading when the school name is unknown', () => {
    const html = admissionSlipHtml(detail({ appliedClassName: null, guardianMobileNumber: '' }), '');
    expect(html).toContain('<strong>—</strong>');
    expect(html).toContain('<h1>School</h1>');
  });
});
