import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { StaffLoginService } from './staff-login.service';

describe('StaffLoginService', () => {
  let service: StaffLoginService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(StaffLoginService);
    http = TestBed.inject(HttpTestingController);
  });

  it('sends only the filters that are filled in', () => {
    service.list(' ann ', '').subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/StaffLogins'));
    expect(req.request.params.get('search')).toBe('ann');
    expect(req.request.params.has('roleId')).toBe(false);
    req.flush({ status: true, statusCode: 200, message: 'ok', data: [] });
  });

  it('asks for the password of one login only when called, with the id encoded', () => {
    service.password('AUS001EM001').subscribe((p) => expect(p.password).toBe('x'));
    const req = http.expectOne((r) => r.url.endsWith('/api/StaffLogins/AUS001EM001/password'));
    req.flush({ status: true, statusCode: 200, message: 'ok', data: { loginId: 'AUS001EM001', password: 'x' } });
  });
});
