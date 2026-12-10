import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { environment } from '../../../../environments/environment';
import { UserManualsApiError } from '@core/models/user-manual-error.model';
import { UserManualsApiService } from './user-manuals.service';

describe('UserManualsApiService', () => {
  let service: UserManualsApiService;
  let http: HttpTestingController;
  const baseUrl = `${environment.apiUrl}/api/v1/manuals`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(UserManualsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const failure = (): { status: number; statusText: string } => ({
    status: 500,
    statusText: 'Server Error',
  });

  it('should turn a JSON error body of the list into the code it carries', done => {
    service.list().subscribe({
      error: (error: unknown) => {
        expect(error).toBeInstanceOf(UserManualsApiError);
        expect((error as UserManualsApiError).code).toBe(
          'manuals_manifest_missing'
        );
        done();
      },
    });

    http
      .expectOne(`${baseUrl}/`)
      .flush({ code: 'manuals_manifest_missing', message: 'x' }, failure());
  });

  it('should read the code from the Blob error body of a download', done => {
    service.download('student-guide').subscribe({
      error: (error: unknown) => {
        expect((error as UserManualsApiError).code).toBe(
          'manuals_file_missing'
        );
        done();
      },
    });

    http
      .expectOne(`${baseUrl}/student-guide/download`)
      .flush(
        new Blob([
          JSON.stringify({ code: 'manuals_file_missing', message: 'x' }),
        ]),
        failure()
      );
  });

  it('should read the code from a Problem Details body, as JSON and as a Blob', done => {
    const problem = {
      type: 'https://tools.ietf.org/html/rfc9110#section-15.5.5',
      title: 'Not Found',
      status: 404,
      detail: 'This user manual does not exist.',
      code: 'manuals_not_found',
      traceId: '00-abc-01',
    };
    service.download('missing-manual').subscribe({
      error: (error: unknown) => {
        expect((error as UserManualsApiError).code).toBe('manuals_not_found');
        service.list().subscribe({
          error: (listError: unknown) => {
            expect((listError as UserManualsApiError).code).toBe(
              'manuals_not_found'
            );
            done();
          },
        });
        http
          .expectOne(`${baseUrl}/`)
          .flush(problem, { status: 404, statusText: 'Not Found' });
      },
    });
    http
      .expectOne(`${baseUrl}/missing-manual/download`)
      .flush(new Blob([JSON.stringify(problem)]), {
        status: 404,
        statusText: 'Not Found',
      });
  });

  it('should leave the code empty for an unknown code or a body that is not JSON', done => {
    service.download('student-guide').subscribe({
      error: (error: unknown) => {
        expect((error as UserManualsApiError).code).toBeNull();
        done();
      },
    });

    http
      .expectOne(`${baseUrl}/student-guide/download`)
      .flush(new Blob(['<html>Bad gateway</html>']), failure());
  });
});
