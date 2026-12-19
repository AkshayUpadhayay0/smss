import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LoginDirectoryService, loginState, loginStateTone } from './login-directory.service';

describe('LoginDirectoryService', () => {
  let service: LoginDirectoryService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(LoginDirectoryService);
    http = TestBed.inject(HttpTestingController);
  });

  it('sends only the filters that are filled in (students)', () => {
    service.students(' asha ', '').subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/StudentLogins'));
    expect(req.request.params.get('search')).toBe('asha');
    expect(req.request.params.has('classId')).toBe(false);
    req.flush({ status: true, statusCode: 200, message: 'ok', data: [] });
  });

  it('sends the class when one is picked', () => {
    service.students('', '7').subscribe();
    const req = http.expectOne((r) => r.url.endsWith('/api/StudentLogins'));
    expect(req.request.params.get('classId')).toBe('7');
    expect(req.request.params.has('search')).toBe(false);
    req.flush({ status: true, statusCode: 200, message: 'ok', data: [] });
  });

  it('asks the guardian endpoint', () => {
    service.guardians('').subscribe();
    http.expectOne((r) => r.url.endsWith('/api/GuardianLogins')).flush({ status: true, statusCode: 200, message: 'ok', data: [] });
  });

  it('names the state of a login', () => {
    expect(loginState({ hasLogin: false, passwordSet: false, isActive: false })).toBe('No login');
    expect(loginState({ hasLogin: true, passwordSet: false, isActive: true })).toBe('Waiting for password');
    expect(loginState({ hasLogin: true, passwordSet: true, isActive: true })).toBe('Active');
    expect(loginState({ hasLogin: true, passwordSet: true, isActive: false })).toBe('Inactive');
    expect(loginStateTone('Active')).toBe('green');
    expect(loginStateTone('No login')).toBe('gray');
  });
});
