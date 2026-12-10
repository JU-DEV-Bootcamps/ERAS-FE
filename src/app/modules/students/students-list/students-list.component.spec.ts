import {
  ComponentFixture,
  TestBed,
  fakeAsync,
  flushMicrotasks,
  tick,
} from '@angular/core/testing';
import { StudentsListComponent } from './students-list.component';
import { HttpClientModule } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { ActivatedRoute, provideRouter } from '@angular/router';
import Keycloak from 'keycloak-js';
import { EventEmitter } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { StudentProfileSummaryModalComponent } from './student-profile-summary-modal/student-profile-summary-modal.component';
import { StudentService } from '@core/services/api/student.service';
import { FeatureFlagsService } from '@core/components/feature-flags/feature-flags.service';
import { FEATURE_FLAGS } from '@core/components/feature-flags/feature-flags';
import { CsvCheckerService } from '@core/services/csv-checker.service';
import { EventAction, EventLoad } from '@core/models/load';
import { StudentModel, StudentModelFlat } from '@core/models/student.model';
import { ServerResponse } from '@core/services/interfaces/server.type';
import { ModalStudentDetailComponent } from '@shared/components/modals/modal-student-detail/modal-student-detail.component';
import { ModalStudentDetailV2Component } from '@shared/components/modals/modal-student-detail/v2/modal-student-detail-v2.component';
import { ImportModalComponent } from '@modules/imports/components/import-modal/import-modal.component';
import { ImportPreviewStudentsComponent } from '@modules/imports/components/import-preview-students/import-preview-students.component';
import { MandatoryColumns } from '@modules/imports/components/import-preview-students/import-preview-students.model';
import { StudentImport } from '@core/services/interfaces/student.interface';
import { StudentModelPreview } from '@shared/components/list/types/preview';
import { ListComponent } from '@shared/components/list/list.component';
import { CohortService } from '@core/services/api/cohort.service';
import { CohortModel } from '@core/models/cohort.model';
import { ApiResponse } from '@core/models/api-response.model';
import { ToastNotificationService } from '@core/services/toast-notification.service';
import { ModalDeleteConfirmationService } from '@shared/components/modals/modal-delete-confirmation/modal-delete-confirmation.service';
import { ModalDeleteConfirmationComponent } from '@shared/components/modals/modal-delete-confirmation/modal-delete-confirmation.component';
import { NewStudentModalComponent } from './new-student-modal/new-student-modal.component';
import { StudentProfileSummaryModel } from '@core/models/student-profile-summary.model';
import { StudentRegistrationModel } from '@core/models/student-registration.model';
import { HttpErrorResponse } from '@angular/common/http';
import { ERASPermissions } from '@core/services/permissions/permission.policies';
import { PermissionsService } from '@core/services/permissions/permissions.service';

const mockActivatedRoute = {
  snapshot: { paramMap: { get: () => null } },
  params: of({}),
  queryParams: of({}),
};

const buildStudent = (overrides: Partial<StudentModel> = {}): StudentModel =>
  ({
    id: 1,
    uuid: 'uuid-1',
    name: 'Ana Perez',
    email: 'ana@test.com',
    isImported: true,
    cohortId: 1,
    cohort: 'Cohort A',
    isSelected: false,
    audit: {},
    studentDetail: {
      studentId: 100,
      enrolledCourses: 5,
      gradedCourses: 4,
      timeDeliveryRate: 0.8,
      avgScore: 90,
      coursesUnderAvg: 1,
      pureScoreDiff: 2,
      standardScoreDiff: 0.5,
      lastAccessDays: 3,
    },
    ...overrides,
  }) as StudentModel;

interface ListLike {
  areExportedAllItems: boolean;
  exportToCSV(): Promise<void>;
  exportToPdf(): Promise<void>;
}

interface StudentsListComponentPrivate {
  handlePreviewImport(
    file: File,
    instance: ImportModalComponent,
    dialogRef: MatDialogRef<ImportModalComponent>
  ): Promise<void>;
  submitImport(
    rows: StudentModelFlat[],
    json: StudentImport[],
    preview: ImportPreviewStudentsComponent,
    previewRef: MatDialogRef<ImportPreviewStudentsComponent>
  ): void;
  convertToModel(row: Record<string, string>): StudentModelPreview;
  flattenStudentModel(data: StudentModel[]): StudentModelFlat[];
  prepareDialog(): MatDialogRef<ImportPreviewStudentsComponent>;
}

const asPrivate = (cmp: StudentsListComponent): StudentsListComponentPrivate =>
  cmp as unknown as StudentsListComponentPrivate;

describe('StudentsListComponent', () => {
  let component: StudentsListComponent;
  let fixture: ComponentFixture<StudentsListComponent>;

  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let studentServiceSpy: jasmine.SpyObj<StudentService>;
  let featureFlagsSpy: jasmine.SpyObj<FeatureFlagsService>;
  let csvCheckerSpy: jasmine.SpyObj<CsvCheckerService>;
  let cohortServiceSpy: jasmine.SpyObj<CohortService>;
  let toastSpy: jasmine.SpyObj<ToastNotificationService>;
  let deleteConfirmationSpy: jasmine.SpyObj<ModalDeleteConfirmationService>;
  let permissionsSpy: jasmine.SpyObj<PermissionsService>;

  beforeEach(async () => {
    dialogSpy = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    dialogSpy.open.and.returnValue({
      componentInstance: {},
      close: jasmine.createSpy('close'),
      afterClosed: () => of(undefined),
    } as unknown as MatDialogRef<unknown>);

    studentServiceSpy = jasmine.createSpyObj<StudentService>('StudentService', [
      'getData',
      'postData',
      'getStudentProfile',
      'getStudentProfileSummary',
      'deleteStudent',
    ]);
    studentServiceSpy.getData.and.returnValue(
      of({ items: [buildStudent()], count: 1 })
    );

    featureFlagsSpy = jasmine.createSpyObj<FeatureFlagsService>(
      'FeatureFlagsService',
      ['isEnabled']
    );
    featureFlagsSpy.isEnabled.and.returnValue(false);

    csvCheckerSpy = jasmine.createSpyObj<CsvCheckerService>(
      'CsvCheckerService',
      ['validateCSV', 'getErrors', 'getCSVData']
    );
    csvCheckerSpy.validateCSV.and.returnValue(Promise.resolve());
    csvCheckerSpy.getErrors.and.returnValue([]);
    csvCheckerSpy.getCSVData.and.returnValue([]);

    cohortServiceSpy = jasmine.createSpyObj<CohortService>('CohortService', [
      'getCohorts',
    ]);
    cohortServiceSpy.getCohorts.and.returnValue(
      of({
        body: [{ id: 3, name: 'Cohort 3' }],
        success: true,
        message: '',
        validationErrors: null,
      } as unknown as ApiResponse<CohortModel[]>)
    );
    toastSpy = jasmine.createSpyObj<ToastNotificationService>(
      'ToastNotificationService',
      ['showToast']
    );
    deleteConfirmationSpy =
      jasmine.createSpyObj<ModalDeleteConfirmationService>(
        'ModalDeleteConfirmationService',
        ['confirmDelete']
      );
    deleteConfirmationSpy.confirmDelete.and.returnValue({
      afterClosed: () => of(true),
    } as unknown as MatDialogRef<ModalDeleteConfirmationComponent>);

    permissionsSpy = jasmine.createSpyObj<PermissionsService>(
      'PermissionsService',
      ['can']
    );
    permissionsSpy.can.and.returnValue(true);

    await TestBed.configureTestingModule({
      imports: [StudentsListComponent, HttpClientModule],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
        { provide: Keycloak, useValue: {} },
        { provide: MatDialog, useValue: dialogSpy },
        { provide: StudentService, useValue: studentServiceSpy },
        { provide: FeatureFlagsService, useValue: featureFlagsSpy },
        { provide: CsvCheckerService, useValue: csvCheckerSpy },
        { provide: CohortService, useValue: cohortServiceSpy },
        { provide: ToastNotificationService, useValue: toastSpy },
        { provide: PermissionsService, useValue: permissionsSpy },
        {
          provide: ModalDeleteConfirmationService,
          useValue: deleteConfirmationSpy,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(StudentsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('loadStudents', () => {
    it('should populate students, dataStudents and totalStudents on success', () => {
      expect(component.students.length).toBe(1);
      expect(component.dataStudents.data.length).toBe(1);
      expect(component.totalStudents).toBe(1);
      expect(component.isLoading).toBeFalse();
    });

    it('should preserve isSelected for students already present in the list', () => {
      component.students = [
        {
          ...component.students[0],
          isSelected: true,
        },
      ];

      component.loadStudents();

      expect(component.students[0].isSelected).toBeTrue();
    });

    it('should default isSelected to false for students not previously present', () => {
      component.students = [];
      component.loadStudents();

      expect(component.students[0].isSelected).toBeFalse();
    });

    it('should handle errors while loading students', () => {
      const consoleErrorSpy = spyOn(console, 'error');
      studentServiceSpy.getData.and.returnValue(
        throwError(() => new Error('network error'))
      );

      component.loadStudents();

      expect(component.isLoading).toBeFalse();
      expect(consoleErrorSpy).toHaveBeenCalledWith(jasmine.any(Error));
    });
  });

  describe('handleLoadCalled', () => {
    it('should update pagination and reload students', () => {
      const loadSpy = spyOn(component, 'loadStudents');
      const event: EventLoad = { page: 2, pageSize: 25 };

      component.handleLoadCalled(event);

      expect(component.pagination).toEqual({ page: 2, pageSize: 25 });
      expect(loadSpy).toHaveBeenCalled();
    });
  });

  describe('onPageChange', () => {
    it('should update pagination and reload students', () => {
      const loadSpy = spyOn(component, 'loadStudents');

      component.onPageChange({
        pageIndex: 3,
        pageSize: 50,
        length: 100,
      });

      expect(component.pagination).toEqual({ page: 3, pageSize: 50 });
      expect(loadSpy).toHaveBeenCalled();
    });
  });

  describe('handleActionCalled', () => {
    it('should open student details when the student is found', () => {
      const detailsSpy = spyOn(component, 'openStudentDetails');
      const event = {
        item: { id: component.students[0].id },
      } as unknown as EventAction;

      component.handleActionCalled(event);

      expect(detailsSpy).toHaveBeenCalledWith(component.students[0]);
    });

    it('should warn when the student is not found', () => {
      const consoleWarnSpy = spyOn(console, 'warn');
      const event = { item: { id: 'non-existent' } } as unknown as EventAction;

      component.handleActionCalled(event);

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        'Student not found on array.'
      );
    });
  });

  describe('openStudentDetails', () => {
    it('should open the V1 modal when the feature flag is disabled', () => {
      featureFlagsSpy.isEnabled.and.returnValue(false);

      component.openStudentDetails(component.students[0]);

      expect(featureFlagsSpy.isEnabled).toHaveBeenCalledWith(
        FEATURE_FLAGS.studentDetails
      );
      expect(dialogSpy.open).toHaveBeenCalledWith(
        ModalStudentDetailComponent,
        jasmine.objectContaining({
          data: { studentId: component.students[0].id },
        })
      );
    });

    it('should open the V2 modal when the feature flag is enabled', () => {
      featureFlagsSpy.isEnabled.and.returnValue(true);

      component.openStudentDetails(component.students[0]);

      expect(dialogSpy.open).toHaveBeenCalledWith(
        ModalStudentDetailV2Component,
        jasmine.objectContaining({
          data: { studentId: component.students[0].id },
        })
      );
    });
  });

  describe('exportToCSV', () => {
    it('should call the list export, toggling isGenerating', async () => {
      const listSpy = jasmine.createSpyObj<ListLike>('ListComponent', [
        'exportToCSV',
        'exportToPdf',
      ]);
      listSpy.exportToCSV.and.returnValue(Promise.resolve());
      component.listComponent =
        listSpy as unknown as ListComponent<StudentModelFlat>;

      const promise = component.exportToCSV();
      expect(component.isGenerating).toBeTrue();

      await promise;

      expect(listSpy.exportToCSV).toHaveBeenCalled();
      expect(listSpy.areExportedAllItems).toBeTrue();
      expect(component.isGenerating).toBeFalse();
    });

    it('should reset isGenerating even when the export throws', async () => {
      const listSpy = jasmine.createSpyObj<ListLike>('ListComponent', [
        'exportToCSV',
        'exportToPdf',
      ]);
      listSpy.exportToCSV.and.returnValue(Promise.reject(new Error('fail')));
      component.listComponent =
        listSpy as unknown as ListComponent<StudentModelFlat>;

      await expectAsync(component.exportToCSV()).toBeRejected();

      expect(component.isGenerating).toBeFalse();
    });

    it('should not start a new export while one is already in progress', async () => {
      const listSpy = jasmine.createSpyObj<ListLike>('ListComponent', [
        'exportToCSV',
        'exportToPdf',
      ]);
      listSpy.exportToCSV.and.returnValue(Promise.resolve());
      component.listComponent =
        listSpy as unknown as ListComponent<StudentModelFlat>;
      component.isGenerating = true;

      await component.exportToCSV();

      expect(listSpy.exportToCSV).not.toHaveBeenCalled();
    });
  });

  describe('exportToPdf', () => {
    it('should call the list PDF export, toggling isGenerating', async () => {
      const listSpy = jasmine.createSpyObj<ListLike>('ListComponent', [
        'exportToCSV',
        'exportToPdf',
      ]);
      listSpy.exportToPdf.and.returnValue(Promise.resolve());
      component.listComponent =
        listSpy as unknown as ListComponent<StudentModelFlat>;

      await component.exportToPdf();

      expect(listSpy.exportToPdf).toHaveBeenCalled();
      expect(listSpy.areExportedAllItems).toBeTrue();
      expect(component.isGenerating).toBeFalse();
    });

    it('should not start a new PDF export while one is already in progress', async () => {
      const listSpy = jasmine.createSpyObj<ListLike>('ListComponent', [
        'exportToCSV',
        'exportToPdf',
      ]);
      listSpy.exportToPdf.and.returnValue(Promise.resolve());
      component.listComponent =
        listSpy as unknown as ListComponent<StudentModelFlat>;
      component.isGenerating = true;

      await component.exportToPdf();

      expect(listSpy.exportToPdf).not.toHaveBeenCalled();
    });
  });

  describe('loadStudents complete', () => {
    it('should set isLoading to false when the observable completes', () => {
      component.isLoading = true;
      studentServiceSpy.getData.and.returnValue(of({ items: [], count: 0 }));

      component.loadStudents();

      expect(component.isLoading).toBeFalse();
      expect(component.students).toEqual([]);
    });
  });

  describe('loadAllStudents', () => {
    it('should fetch every page until all students are loaded', async () => {
      studentServiceSpy.getData.and.returnValues(
        of({ items: [buildStudent({ id: 1 })], count: 2 }),
        of({ items: [buildStudent({ id: 2 })], count: 2 })
      );

      await component.loadAllStudents();

      expect(studentServiceSpy.getData).toHaveBeenCalledWith({
        page: 0,
        pageSize: 100,
      });
      expect(studentServiceSpy.getData).toHaveBeenCalledWith({
        page: 1,
        pageSize: 100,
      });
      expect(component.allStudents.map(s => s.id)).toEqual([1, 2]);
    });

    it('should resolve without populating allStudents on error', async () => {
      studentServiceSpy.getData.and.returnValue(
        throwError(() => new Error('network error'))
      );

      await component.loadAllStudents();

      expect(component.allStudents).toEqual([]);
    });
  });

  describe('onExportRequested', () => {
    it('should load all students only the first time', async () => {
      const loadAllSpy = spyOn(component, 'loadAllStudents').and.returnValue(
        Promise.resolve()
      );

      await component.onExportRequested('csv');
      await component.onExportRequested('pdf');

      expect(loadAllSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('onExporting', () => {
    it('should update the isExporting signal', async () => {
      await component.onExporting(true);
      expect(component.isExporting()).toBeTrue();

      await component.onExporting(false);
      expect(component.isExporting()).toBeFalse();
    });
  });

  describe('openImportModal', () => {
    let importModalInstance: {
      config: unknown;
      dialogRef: unknown;
      isLoading: boolean;
      fileSelected: EventEmitter<File>;
      preloadFile: jasmine.Spy;
    };
    let importModalRef: {
      componentInstance: typeof importModalInstance;
      close: jasmine.Spy;
    };

    beforeEach(() => {
      importModalInstance = {
        config: undefined,
        dialogRef: undefined,
        isLoading: false,
        fileSelected: new EventEmitter<File>(),
        preloadFile: jasmine.createSpy('preloadFile'),
      };
      importModalRef = {
        componentInstance: importModalInstance,
        close: jasmine.createSpy('close'),
      };
      dialogSpy.open.and.returnValue(
        importModalRef as unknown as MatDialogRef<unknown>
      );
    });

    it('should open the import modal without preloading a file', () => {
      component.openImportModal();

      expect(dialogSpy.open).toHaveBeenCalledWith(
        ImportModalComponent,
        jasmine.objectContaining({ panelClass: 'import-modal-dialog' })
      );
      expect(importModalInstance.preloadFile).not.toHaveBeenCalled();
    });

    it('should preload the restored file when provided', () => {
      const file = new File(['content'], 'students.csv');

      component.openImportModal(file);

      expect(importModalInstance.preloadFile).toHaveBeenCalledWith(file);
    });

    it('should mark the modal as loading and trigger preview handling on file selection', () => {
      const handlePreviewSpy = spyOn(
        asPrivate(component),
        'handlePreviewImport'
      ).and.returnValue(Promise.resolve());
      const file = new File(['content'], 'students.csv');

      component.openImportModal();
      importModalInstance.fileSelected.emit(file);

      expect(importModalInstance.isLoading).toBeTrue();
      expect(handlePreviewSpy).toHaveBeenCalledWith(
        file,
        importModalInstance as unknown as ImportModalComponent,
        importModalRef as unknown as MatDialogRef<ImportModalComponent>
      );
    });
  });

  describe('handlePreviewImport (private)', () => {
    let importModalInstance: { isLoading: boolean };
    let importModalRef: { close: jasmine.Spy };
    let previewInstance: {
      title?: string;
      rows: unknown[];
      errorsInHeaders: string[];
      columns: unknown[];
      dialogRef: unknown;
      isLoading: boolean;
      cancelled: EventEmitter<void>;
      cancelledExit: EventEmitter<void>;
      confirmed: EventEmitter<{ rows: StudentModelFlat[] }>;
    };
    let previewRef: {
      componentInstance: typeof previewInstance;
      close: jasmine.Spy;
    };
    const file = new File(['content'], 'students.csv');

    beforeEach(() => {
      importModalInstance = { isLoading: true };
      importModalRef = { close: jasmine.createSpy('close') };

      previewInstance = {
        title: undefined,
        rows: [],
        errorsInHeaders: [],
        columns: [],
        dialogRef: undefined,
        isLoading: false,
        cancelled: new EventEmitter<void>(),
        cancelledExit: new EventEmitter<void>(),
        confirmed: new EventEmitter<{ rows: StudentModelFlat[] }>(),
      };
      previewRef = {
        componentInstance: previewInstance,
        close: jasmine.createSpy('close'),
      };

      dialogSpy.open.and.returnValue(
        previewRef as unknown as MatDialogRef<unknown>
      );
    });

    it('should stop loading and not open a preview when CSV validation fails', async () => {
      csvCheckerSpy.validateCSV.and.returnValue(Promise.reject('invalid'));

      await asPrivate(component).handlePreviewImport(
        file,
        importModalInstance as unknown as ImportModalComponent,
        importModalRef as unknown as MatDialogRef<ImportModalComponent>
      );

      expect(importModalInstance.isLoading).toBeFalse();
      expect(dialogSpy.open).not.toHaveBeenCalled();
    });

    it('should open a header-only preview when structural CSV errors are found', async () => {
      csvCheckerSpy.getErrors.and.returnValue(['Row NaN: malformed row']);

      await asPrivate(component).handlePreviewImport(
        file,
        importModalInstance as unknown as ImportModalComponent,
        importModalRef as unknown as MatDialogRef<ImportModalComponent>
      );

      expect(importModalInstance.isLoading).toBeFalse();
      expect(importModalRef.close).toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalledWith(
        ImportPreviewStudentsComponent,
        jasmine.objectContaining({
          panelClass: 'import-preview-students-dialog',
        })
      );
      expect(previewInstance.rows).toEqual([]);
      expect(previewInstance.columns).toEqual([...MandatoryColumns]);
    });

    it('should reopen the import modal when the header-only preview is cancelled', async () => {
      csvCheckerSpy.getErrors.and.returnValue(['Too few fields on row 2']);
      dialogSpy.open.calls.reset();

      await asPrivate(component).handlePreviewImport(
        file,
        importModalInstance as unknown as ImportModalComponent,
        importModalRef as unknown as MatDialogRef<ImportModalComponent>
      );
      dialogSpy.open.calls.reset();

      const reopenedInstance = {
        config: undefined,
        dialogRef: undefined,
        isLoading: false,
        fileSelected: new EventEmitter<File>(),
        preloadFile: jasmine.createSpy('preloadFile'),
      };
      dialogSpy.open.and.returnValue({
        componentInstance: reopenedInstance,
        close: jasmine.createSpy('close'),
      } as unknown as MatDialogRef<unknown>);

      previewInstance.cancelled.emit();

      expect(dialogSpy.open).toHaveBeenCalledWith(
        ImportModalComponent,
        jasmine.any(Object)
      );
      expect(reopenedInstance.preloadFile).toHaveBeenCalledWith(file);
    });

    it('should close both dialogs when the header-only preview is exited', async () => {
      csvCheckerSpy.getErrors.and.returnValue(['Too many fields on row 3']);

      await asPrivate(component).handlePreviewImport(
        file,
        importModalInstance as unknown as ImportModalComponent,
        importModalRef as unknown as MatDialogRef<ImportModalComponent>
      );

      previewInstance.cancelledExit.emit();

      expect(previewRef.close).toHaveBeenCalled();
      expect(importModalRef.close).toHaveBeenCalled();
    });

    it('should build a full row preview when there are no structural CSV errors', async () => {
      csvCheckerSpy.getErrors.and.returnValue([]);
      csvCheckerSpy.getCSVData.and.returnValue([
        {
          SISId: 'uuid-9',
          Name: 'Carlos Ruiz',
          Email: 'carlos@test.com',
          Id: '9',
          EnrolledCourses: '3',
          GradedCourses: '2',
          TimelySubmissions: '0.6',
          AverageScore: '75',
          CoursesBelowAverage: '1',
          RawScoreDifference: '1',
          StandardScoreDifference: '0.1',
          DaysSinceLastAccess: '2',
        },
      ]);

      await asPrivate(component).handlePreviewImport(
        file,
        importModalInstance as unknown as ImportModalComponent,
        importModalRef as unknown as MatDialogRef<ImportModalComponent>
      );

      expect(importModalInstance.isLoading).toBeFalse();
      expect(importModalRef.close).toHaveBeenCalled();
      expect(previewInstance.title).toBe('Import Students');
      expect(previewInstance.rows.length).toBe(1);
      expect(previewInstance.columns.length).toBeGreaterThanOrEqual(
        MandatoryColumns.length
      );
    });

    it('should call submitImport when the full preview is confirmed', async () => {
      csvCheckerSpy.getErrors.and.returnValue([]);
      csvCheckerSpy.getCSVData.and.returnValue([]);
      const submitImportSpy = spyOn(asPrivate(component), 'submitImport');

      await asPrivate(component).handlePreviewImport(
        file,
        importModalInstance as unknown as ImportModalComponent,
        importModalRef as unknown as MatDialogRef<ImportModalComponent>
      );

      const confirmResult: { rows: StudentModelFlat[] } = { rows: [] };
      previewInstance.confirmed.emit(confirmResult);

      expect(previewInstance.isLoading).toBeTrue();
      expect(submitImportSpy).toHaveBeenCalledWith(
        confirmResult.rows,
        [],
        previewInstance as unknown as ImportPreviewStudentsComponent,
        previewRef as unknown as MatDialogRef<ImportPreviewStudentsComponent>
      );
    });
  });

  describe('submitImport (private)', () => {
    const rows: StudentModelFlat[] = [{ uuid: 'uuid-9' } as StudentModelFlat];
    const json: StudentImport[] = [
      { SISId: 'uuid-9' } as unknown as StudentImport,
    ];
    let previewInstance: { isLoading: boolean };
    let previewRef: { close: jasmine.Spy };

    beforeEach(() => {
      previewInstance = { isLoading: true };
      previewRef = { close: jasmine.createSpy('close') };
    });

    it('should reload the students list and close the preview on success', () => {
      const loadSpy = spyOn(component, 'loadStudents');
      studentServiceSpy.postData.and.returnValue(
        of({ message: 'Imported successfully' } as unknown as ServerResponse)
      );

      asPrivate(component).submitImport(
        rows,
        json,
        previewInstance as unknown as ImportPreviewStudentsComponent,
        previewRef as unknown as MatDialogRef<ImportPreviewStudentsComponent>
      );

      expect(component.isLoading).toBeFalse();
      expect(previewRef.close).toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalled();
      expect(loadSpy).toHaveBeenCalled();
    });

    it('should show the generic 500 error message', () => {
      studentServiceSpy.postData.and.returnValue(
        throwError(() => ({ status: 500 }))
      );

      asPrivate(component).submitImport(
        rows,
        json,
        previewInstance as unknown as ImportPreviewStudentsComponent,
        previewRef as unknown as MatDialogRef<ImportPreviewStudentsComponent>
      );

      expect(component.isLoading).toBeFalse();
      expect(previewRef.close).toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalled();
    });

    it('should build field-level messages for a 400 validation error', () => {
      studentServiceSpy.postData.and.returnValue(
        throwError(() => ({
          status: 400,
          error: {
            errors: {
              title: [],
              'Model.Email': [],
              'Model.Name': [],
            },
          },
        }))
      );

      asPrivate(component).submitImport(
        rows,
        json,
        previewInstance as unknown as ImportPreviewStudentsComponent,
        previewRef as unknown as MatDialogRef<ImportPreviewStudentsComponent>
      );

      expect(component.isLoading).toBeFalse();
      expect(previewRef.close).toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalled();
    });

    it('should list the invalid fields of a Problem Details validation error', () => {
      studentServiceSpy.postData.and.returnValue(
        throwError(() => ({
          status: 400,
          error: {
            type: 'https://tools.ietf.org/html/rfc9110#section-15.5.1',
            title: 'One or more validation errors occurred.',
            status: 400,
            errors: {
              Students: ['The Students field is required.'],
              '[0].Email': ['The JSON value could not be converted.'],
            },
            traceId: '00-abc-01',
          },
        }))
      );

      asPrivate(component).submitImport(
        rows,
        json,
        previewInstance as unknown as ImportPreviewStudentsComponent,
        previewRef as unknown as MatDialogRef<ImportPreviewStudentsComponent>
      );

      expect(dialogSpy.open).toHaveBeenCalledWith(
        jasmine.anything(),
        jasmine.objectContaining({
          data: jasmine.objectContaining({
            details: [
              'The property Email cannot be converted to the required type.',
            ],
          }),
        })
      );
    });

    it('should show the detail of a Problem Details 400 that has no field errors', () => {
      studentServiceSpy.postData.and.returnValue(
        throwError(() => ({
          status: 400,
          error: {
            title: 'Bad Request',
            status: 400,
            detail: 'An error occurred during the import process',
            traceId: '00-abc-01',
          },
        }))
      );

      asPrivate(component).submitImport(
        rows,
        json,
        previewInstance as unknown as ImportPreviewStudentsComponent,
        previewRef as unknown as MatDialogRef<ImportPreviewStudentsComponent>
      );

      expect(dialogSpy.open).toHaveBeenCalledWith(
        jasmine.anything(),
        jasmine.objectContaining({
          data: jasmine.objectContaining({
            details: ['An error occurred during the import process'],
          }),
        })
      );
    });

    it('should fall back to an unknown-error message for any other status', () => {
      studentServiceSpy.postData.and.returnValue(
        throwError(() => ({ status: 418, message: 'teapot' }))
      );

      asPrivate(component).submitImport(
        rows,
        json,
        previewInstance as unknown as ImportPreviewStudentsComponent,
        previewRef as unknown as MatDialogRef<ImportPreviewStudentsComponent>
      );

      expect(component.isLoading).toBeFalse();
      expect(previewRef.close).toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalled();
    });
  });

  describe('convertToModel (private)', () => {
    it('should parse a raw CSV row into a StudentModelPreview', () => {
      const row = {
        Id: '42',
        EnrolledCourses: '6',
        GradedCourses: '5',
        TimelySubmissions: '0.9',
        AverageScore: '88',
        CoursesBelowAverage: '1',
        RawScoreDifference: '2',
        StandardScoreDifference: '0.3',
        DaysSinceLastAccess: '4',
        SISId: 'uuid-42',
        Name: 'Luis Vega',
        Email: 'luis@test.com',
      };

      const result = asPrivate(component).convertToModel(row);

      expect(result).toEqual(
        jasmine.objectContaining({
          studentId: 42,
          enrolledCourses: 6,
          gradedCourses: 5,
          uuid: 'uuid-42',
          name: 'Luis Vega',
          email: 'luis@test.com',
        })
      );
    });
  });

  describe('flattenStudentModel (private)', () => {
    it('should map nested studentDetail fields to a flat structure', () => {
      const student = buildStudent({ id: 7 });

      const result = asPrivate(component).flattenStudentModel([student]);

      expect(result[0]).toEqual(
        jasmine.objectContaining({
          id: 7,
          studentId: student.studentDetail.studentId,
          avgScore: student.studentDetail.avgScore,
        })
      );
    });
  });

  describe('prepareDialog (private)', () => {
    it('should open the ImportPreviewStudentsComponent dialog', () => {
      asPrivate(component).prepareDialog();

      expect(dialogSpy.open).toHaveBeenCalledWith(
        ImportPreviewStudentsComponent,
        jasmine.objectContaining({
          panelClass: 'import-preview-students-dialog',
        })
      );
    });
  });

  describe('handleActionCalled — not found branch', () => {
    it('should warn when student is not in the list', () => {
      const warnSpy = spyOn(console, 'warn');
      const event = { item: { id: 9999 } } as unknown as EventAction;

      component.handleActionCalled(event);

      expect(warnSpy).toHaveBeenCalledWith('Student not found on array.');
    });
  });

  describe('loadStudents — preserves isSelected', () => {
    it('should keep isSelected true for already-selected students', () => {
      studentServiceSpy.getData.and.returnValue(
        of({ items: [buildStudent({ id: 1 })], count: 1 })
      );
      component.students = [
        { ...buildStudent({ id: 1 }), isSelected: true } as StudentModel & {
          isSelected: boolean;
        },
      ] as unknown as typeof component.students;

      component.loadStudents();

      expect(component.students[0].isSelected).toBeTrue();
    });

    it('should set isSelected false for new students not in existing list', () => {
      studentServiceSpy.getData.and.returnValue(
        of({ items: [buildStudent({ id: 99 })], count: 1 })
      );
      component.students = [];

      component.loadStudents();

      expect(component.students[0].isSelected).toBeFalse();
    });
  });

  describe('exportToPdf — guard', () => {
    it('should not start export when isGenerating is true', async () => {
      const listSpy = jasmine.createSpyObj<ListLike>('ListComponent', [
        'exportToCSV',
        'exportToPdf',
      ]);
      listSpy.exportToPdf.and.returnValue(Promise.resolve());
      component.listComponent =
        listSpy as unknown as ListComponent<StudentModelFlat>;
      component.isGenerating = true;

      await component.exportToPdf();

      expect(listSpy.exportToPdf).not.toHaveBeenCalled();
    });
  });

  describe('onExporting', () => {
    it('should set isExporting signal to true and then false', async () => {
      await component.onExporting(true);
      expect(component.isExporting()).toBeTrue();
      await component.onExporting(false);
      expect(component.isExporting()).toBeFalse();
    });
  });

  describe('loadAllStudents — error handling', () => {
    it('should resolve with empty allStudents on API error', async () => {
      studentServiceSpy.getData.and.returnValue(
        throwError(() => new Error('network error'))
      );

      await component.loadAllStudents();

      expect(component.allStudents).toEqual([]);
    });
  });

  describe('openNewStudentModal', () => {
    it('should load the cohorts and open the modal with them', () => {
      component.openNewStudentModal();

      expect(cohortServiceSpy.getCohorts).toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalledWith(
        NewStudentModalComponent,
        jasmine.objectContaining({
          data: { cohorts: [{ label: 'Cohort 3', value: 3 }] },
        })
      );
      expect(component.isOpeningStudentModal).toBeFalse();
    });

    it('should reload the list only when the modal reports a saved student', () => {
      const loadSpy = spyOn(component, 'loadStudents');
      dialogSpy.open.and.returnValue({
        afterClosed: () => of(true),
      } as unknown as MatDialogRef<unknown>);

      component.openNewStudentModal();

      expect(loadSpy).toHaveBeenCalled();
    });

    it('should not reload the list when the modal is dismissed', () => {
      const loadSpy = spyOn(component, 'loadStudents');
      dialogSpy.open.and.returnValue({
        afterClosed: () => of(undefined),
      } as unknown as MatDialogRef<unknown>);

      component.openNewStudentModal();

      expect(loadSpy).not.toHaveBeenCalled();
    });

    it('should ignore clicks while the modal data is still loading', () => {
      component.isOpeningStudentModal = true;

      component.openNewStudentModal();

      expect(cohortServiceSpy.getCohorts).not.toHaveBeenCalled();
    });

    it('should show an error toast and release the button when cohorts fail to load', () => {
      spyOn(console, 'error');
      cohortServiceSpy.getCohorts.and.returnValue(
        throwError(() => new Error('boom'))
      );

      component.openNewStudentModal();

      expect(dialogSpy.open).not.toHaveBeenCalled();
      expect(toastSpy.showToast).toHaveBeenCalledWith(
        jasmine.objectContaining({ type: 'error' }),
        true
      );
      expect(component.isOpeningStudentModal).toBeFalse();
    });
  });

  describe('edit and delete actions', () => {
    const manualEvent = (actionId: string): EventAction =>
      ({
        item: { id: 1 },
        data: { id: actionId },
      }) as unknown as EventAction;

    it('should offer the profile to every student and delete only to manually created ones', () => {
      const view = component.actionDatas.find(a => a.id === 'viewProfile') as {
        isVisible?: (item: unknown) => boolean;
      };
      const remove = component.actionDatas.find(
        a => a.id === 'deleteStudent'
      ) as { isVisible: (item: unknown) => boolean };

      expect(view.isVisible).toBeUndefined();
      expect(
        remove.isVisible({ hasProfile: false, isImported: false })
      ).toBeFalse();
      expect(
        remove.isVisible({ hasProfile: true, isImported: false })
      ).toBeTrue();
      expect(
        remove.isVisible({ hasProfile: true, isImported: true })
      ).toBeFalse();
    });

    it('should open the profile summary modal fetching on demand', () => {
      component.handleActionCalled(manualEvent('profileSummary'));

      expect(studentServiceSpy.getStudentProfileSummary).not.toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalledWith(
        StudentProfileSummaryModalComponent,
        jasmine.objectContaining({ data: { studentId: 1 } })
      );
    });

    it('should open the profile modal with the loaded profile', () => {
      const profile = {
        studentId: 1,
        firstName: 'Ana',
      } as StudentRegistrationModel;
      studentServiceSpy.getStudentProfileSummary.and.returnValue(of(profile));

      component.handleActionCalled(manualEvent('viewProfile'));

      expect(studentServiceSpy.getStudentProfileSummary).toHaveBeenCalledWith(
        1
      );
      expect(dialogSpy.open).toHaveBeenCalledWith(
        NewStudentModalComponent,
        jasmine.objectContaining({
          data: { cohorts: [], student: profile, hasProfile: false },
        })
      );
    });

    it('should tell the modal when the student already has a profile', () => {
      const profile = { studentId: 1 } as StudentRegistrationModel;
      studentServiceSpy.getStudentProfileSummary.and.returnValue(of(profile));
      component.students = component.students.map(s => ({
        ...s,
        hasProfile: true,
      }));

      component.handleActionCalled(manualEvent('viewProfile'));

      expect(dialogSpy.open).toHaveBeenCalledWith(
        NewStudentModalComponent,
        jasmine.objectContaining({
          data: { cohorts: [], student: profile, hasProfile: true },
        })
      );
    });

    it('[641-align-student-modal-fields/AC-17] opens the record with the profile of the selected student only', () => {
      // GIVEN the Students list with Ana (id 42) and Luis (id 43), and the profile of Luis
      const luis = {
        studentId: 43,
        firstName: 'Luis',
        cohortId: 3,
      } as StudentProfileSummaryModel;
      studentServiceSpy.getStudentProfileSummary.and.returnValue(of(luis));
      component.students = [
        { ...component.students[0], id: 42, name: 'Ana Torres' },
        { ...component.students[0], id: 43, name: 'Luis Anaya' },
      ];

      // WHEN a user opens the student record of Luis
      component.handleActionCalled({
        item: { id: 43 },
        data: { id: 'viewProfile' },
      } as unknown as EventAction);

      // THEN only the profile of student 43 is requested, and the record opens with his data
      expect(
        studentServiceSpy.getStudentProfileSummary
      ).toHaveBeenCalledOnceWith(43);
      expect(studentServiceSpy.getStudentProfile).not.toHaveBeenCalled();
      expect(dialogSpy.open).toHaveBeenCalledWith(
        NewStudentModalComponent,
        jasmine.objectContaining({
          data: jasmine.objectContaining({
            student: jasmine.objectContaining({
              studentId: 43,
              firstName: 'Luis',
              cohortName: 'Cohort 3',
            }),
          }),
        })
      );
    });

    it('should show an error toast when the profile cannot be loaded', () => {
      spyOn(console, 'error');
      studentServiceSpy.getStudentProfileSummary.and.returnValue(
        throwError(() => new Error('boom'))
      );

      component.handleActionCalled(manualEvent('viewProfile'));

      expect(dialogSpy.open).not.toHaveBeenCalled();
      expect(toastSpy.showToast).toHaveBeenCalled();
    });

    it('should delete the student after confirmation and reload the list', () => {
      const loadSpy = spyOn(component, 'loadStudents');
      studentServiceSpy.deleteStudent.and.returnValue(of(undefined));

      component.handleActionCalled(manualEvent('deleteStudent'));

      expect(deleteConfirmationSpy.confirmDelete).toHaveBeenCalledWith(
        jasmine.objectContaining({
          title: 'Delete student',
          subtitle: jasmine.stringContaining('Ana Perez'),
        })
      );
      expect(studentServiceSpy.deleteStudent).toHaveBeenCalledWith(1);
      expect(loadSpy).toHaveBeenCalled();
    });

    it('should not delete when the confirmation is declined', () => {
      deleteConfirmationSpy.confirmDelete.and.returnValue({
        afterClosed: () => of(false),
      } as unknown as MatDialogRef<ModalDeleteConfirmationComponent>);

      component.handleActionCalled(manualEvent('deleteStudent'));

      expect(studentServiceSpy.deleteStudent).not.toHaveBeenCalled();
    });

    it('should surface the server message when the delete is rejected', () => {
      spyOn(console, 'error');
      studentServiceSpy.deleteStudent.and.returnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 409,
              error: { title: 'Conflict', detail: 'Student has related data' },
            })
        )
      );

      component.handleActionCalled(manualEvent('deleteStudent'));

      expect(toastSpy.showToast).toHaveBeenCalledWith(
        jasmine.objectContaining({
          message: 'Student has related data',
          type: 'error',
        }),
        true
      );
    });
  });

  describe('openStudentDetails — feature flag', () => {
    it('should open V2 modal when feature flag is enabled', () => {
      featureFlagsSpy.isEnabled.and.returnValue(true);
      component.openStudentDetails(component.students[0]);
      expect(dialogSpy.open).toHaveBeenCalledWith(
        ModalStudentDetailV2Component,
        jasmine.any(Object)
      );
    });

    it('should open V1 modal when feature flag is disabled', () => {
      featureFlagsSpy.isEnabled.and.returnValue(false);
      component.openStudentDetails(component.students[0]);
      expect(dialogSpy.open).toHaveBeenCalledWith(
        ModalStudentDetailComponent,
        jasmine.any(Object)
      );
    });
  });

  describe('search by name', () => {
    const DEBOUNCE_MS = 300;

    const searchInput = (): HTMLInputElement =>
      fixture.nativeElement.querySelector('.students-search input');
    const clearButton = (): HTMLButtonElement | null =>
      fixture.nativeElement.querySelector('.students-search-clear');
    const typeSearch = (text: string): void => {
      const input = searchInput();
      input.value = text;
      input.dispatchEvent(new Event('input'));
    };
    const lastGetDataCall = () => studentServiceSpy.getData.calls.mostRecent();

    beforeEach(() => {
      studentServiceSpy.getData.calls.reset();
    });

    it('[642-search-students-by-name/AC-6] shows the search input above the list without the clear button', () => {
      const root: HTMLElement = fixture.nativeElement;
      const input = searchInput();
      const list = root.querySelector('app-list') as HTMLElement;

      expect(input).toBeTruthy();
      expect(input.placeholder).toBe('Search by name');
      expect(
        input.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(clearButton()).toBeNull();
    });

    it('[642-search-students-by-name/AC-7] sends one request with the typed text after the 300 ms pause', fakeAsync(() => {
      typeSearch('j');
      tick(100);
      typeSearch('jo');
      tick(100);
      typeSearch('jos');
      tick(DEBOUNCE_MS - 1);

      expect(studentServiceSpy.getData).not.toHaveBeenCalled();

      tick(1);

      expect(studentServiceSpy.getData).toHaveBeenCalledTimes(1);
      expect(lastGetDataCall().args).toEqual([
        { page: 0, pageSize: 10 },
        'jos',
      ]);
    }));

    it('[642-search-students-by-name/AC-8] clear button empties the input and reloads the full list', fakeAsync(() => {
      typeSearch('jos');
      tick(DEBOUNCE_MS);
      fixture.detectChanges();
      studentServiceSpy.getData.calls.reset();

      clearButton()!.click();
      tick(DEBOUNCE_MS);
      fixture.detectChanges();

      expect(searchInput().value).toBe('');
      expect(clearButton()).toBeNull();
      expect(studentServiceSpy.getData).toHaveBeenCalledTimes(1);
      expect(lastGetDataCall().args).toEqual([{ page: 0, pageSize: 10 }]);
    }));

    it('[642-search-students-by-name/AC-9] shows "No students found." when the search has no matches', fakeAsync(() => {
      studentServiceSpy.getData.and.returnValue(of({ items: [], count: 0 }));

      typeSearch('zzzz');
      tick(DEBOUNCE_MS);
      fixture.detectChanges();

      const message = fixture.nativeElement.querySelector(
        'app-empty-data-message .description'
      );
      expect(message.textContent).toContain('No students found.');
      expect(searchInput().value).toBe('zzzz');
      expect(clearButton()).toBeTruthy();
    }));

    it('[642-search-students-by-name/AC-10] keeps the search when the user changes page', fakeAsync(() => {
      typeSearch('garcia');
      tick(DEBOUNCE_MS);
      studentServiceSpy.getData.calls.reset();

      component.handleLoadCalled({ page: 1, pageSize: 10 });
      fixture.detectChanges();

      expect(lastGetDataCall().args).toEqual([
        { page: 1, pageSize: 10 },
        'garcia',
      ]);
      expect(searchInput().value).toBe('garcia');
    }));

    it('[642-search-students-by-name/AC-11] a new search goes back to the first page keeping the page size', fakeAsync(() => {
      component.handleLoadCalled({ page: 2, pageSize: 25 });
      studentServiceSpy.getData.calls.reset();

      typeSearch('ana');
      tick(DEBOUNCE_MS);

      expect(studentServiceSpy.getData).toHaveBeenCalledTimes(1);
      expect(lastGetDataCall().args).toEqual([
        { page: 0, pageSize: 25 },
        'ana',
      ]);
    }));

    it('[642-search-students-by-name/AC-12] keeps the search after opening and closing a student modal', fakeAsync(() => {
      typeSearch('jose');
      tick(DEBOUNCE_MS);
      fixture.detectChanges();
      const namesBefore = component.students.map(s => s.name);
      studentServiceSpy.getStudentProfileSummary.and.returnValue(
        of({ studentId: 1 } as StudentRegistrationModel)
      );
      dialogSpy.open.and.returnValue({
        afterClosed: () => of(true),
      } as unknown as MatDialogRef<NewStudentModalComponent>);
      studentServiceSpy.getData.calls.reset();

      component.handleActionCalled({
        item: { id: 1 },
        data: { id: 'viewProfile' },
      } as unknown as EventAction);
      fixture.detectChanges();

      expect(searchInput().value).toBe('jose');
      expect(component.students.map(s => s.name)).toEqual(namesBefore);
      expect(lastGetDataCall().args).toEqual([
        { page: 0, pageSize: 10 },
        'jose',
      ]);
    }));

    it('[642-search-students-by-name/AC-13] exports only the students matching the active search', fakeAsync(() => {
      studentServiceSpy.getData.and.returnValue(
        of({ items: [buildStudent({ id: 1 })], count: 1 })
      );
      component.onExportRequested('csv');
      flushMicrotasks();
      expect(component.allStudents.map(s => s.id)).toEqual([1]);

      const matches = [2, 3, 4].map(id =>
        buildStudent({ id, name: `Jose ${id}` })
      );
      studentServiceSpy.getData.and.returnValue(
        of({ items: matches, count: 3 })
      );
      typeSearch('jose');
      tick(DEBOUNCE_MS);
      studentServiceSpy.getData.calls.reset();

      component.onExportRequested('csv');
      flushMicrotasks();

      expect(studentServiceSpy.getData).toHaveBeenCalledWith(
        { page: 0, pageSize: 100 },
        'jose'
      );
      expect(component.allStudents.map(s => s.id)).toEqual([2, 3, 4]);
    }));
  });

  describe('as an ERAS Professional', () => {
    const professionalView = () => {
      permissionsSpy.can.and.callFake(
        permission => permission !== ERASPermissions.CAN_MANAGE_STUDENTS
      );
      fixture = TestBed.createComponent(StudentsListComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    };
    const actionEvent = (actionId: string): EventAction =>
      ({
        item: { id: 1 },
        data: { id: actionId },
      }) as unknown as EventAction;

    it('[643-add-student-interventions/AC-22] a Professional opens the profile of an assigned student with the Interventions section', () => {
      // GIVEN an ERAS Professional; the API returns only the students of their assigned assessments
      professionalView();
      const profile = {
        studentId: 1,
        firstName: 'Ana',
      } as StudentRegistrationModel;
      studentServiceSpy.getStudentProfileSummary.and.returnValue(of(profile));

      // WHEN they open the profile of a listed student
      component.handleActionCalled(actionEvent('viewProfile'));

      // THEN the student record opens (it hosts the Interventions section) with that profile
      expect(component.students.map(student => student.id)).toEqual([1]);
      expect(component.actionDatas.map(action => action.id)).toContain(
        'viewProfile'
      );
      expect(dialogSpy.open).toHaveBeenCalledWith(
        NewStudentModalComponent,
        jasmine.objectContaining({
          data: { cohorts: [], student: profile, hasProfile: false },
        })
      );
    });

    it('[643-add-student-interventions/AC-30] hides every student action from a Professional', () => {
      // GIVEN an ERAS Professional who opens the Students section
      // WHEN the list is shown
      professionalView();

      // THEN there is no action to create, import, export, edit or delete a student
      const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
      expect(text).not.toContain('Import');
      expect(text).not.toContain('Export');
      expect(text).not.toContain('New Student');
      expect(component.actionDatas.map(action => action.id)).toEqual([
        'viewProfile',
        'profileSummary',
      ]);
      expect(component.itemsAreSelectable).toBeFalse();
    });

    it('keeps the search for a Professional', () => {
      professionalView();

      expect(
        (fixture.nativeElement as HTMLElement).querySelector('.students-search')
      ).not.toBeNull();
    });
  });
});
