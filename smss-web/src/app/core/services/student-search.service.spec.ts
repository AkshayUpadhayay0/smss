import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { StudentSearchService } from './student-search.service';

const API = environment.apiUrl;
const env = <T>(data: T) => ({ status: true, statusCode: 200, message: 'ok', data });

describe('StudentSearchService', () => {
  let http: HttpTestingController;
  let svc: StudentSearchService;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    svc = TestBed.inject(StudentSearchService);
  });
  afterEach(() => http.verify());

  it('sends the term and scope (never a school id), and the year only for PROMOTION_OUTCOME', () => {
    let rows: unknown[] = [];
    svc.search('ann', 'LIVE', 5).subscribe((r) => (rows = r));
    const live = http.expectOne((r) => r.url === `${API}/api/Student/search`);
    expect(live.request.method).toBe('GET');
    expect(live.request.params.keys().sort()).toEqual(['q', 'scope']);
    live.flush(env([{ studentId: 'S1' }]));
    expect(rows).toHaveLength(1);
    svc.search('ann', 'PROMOTION_OUTCOME', 5).subscribe();
    const promo = http.expectOne((r) => r.url === `${API}/api/Student/search`);
    expect(promo.request.params.get('yearId')).toBe('5');
    expect(promo.request.params.has('schoolId')).toBe(false);
    promo.flush(env(null));
  });
});
