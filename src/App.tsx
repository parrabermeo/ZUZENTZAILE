import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Menu,
  BookOpenCheck,
  Settings,
  Globe,
  HardDrive,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Database,
  Cloud,
} from 'lucide-react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase.js';
import {
  canTeacherViewClassSubject,
  getAllowedSubjectsForTeacher,
  isAuthorizedTeacherEmail,
} from './config/teacherPermissions';
import type {
  AppSettings,
  BackupPayload,
  ClassGroup,
  EvaluationRecord,
  GroupColor,
  Language,
  NavTab,
  PendingBatchJob,
  PendingSubjects,
  Rubric,
  SavedTestDefinition,
  StorageMode,
  StoredImageAsset,
  Student,
  SubjectId,
  ToastMessage,
} from './types';
import { translations } from './i18n/translations';
import {
  buildBackupPayload,
  downloadBackupJson,
  loadLocalWorkspace,
  loadSettings,
  loadWorkspace,
  saveSettings,
  saveWorkspace,
} from './services/storageService';
import {
  rehydrateWorkspaceImagesFromIdb,
  saveWorkspaceToIdb,
} from './services/indexedDbService';
import {
  resetFirestoreSyncCache,
  saveTeacherSettingsToFirestore,
  seedFirestoreIfEmpty,
  subscribeToFirestoreWorkspace,
  subscribeToTeacherSettings,
  syncWorkspaceDiffToFirestore,
} from './services/firestoreSyncService';
import {
  checkAndParseEvaluationBatchJob,
  getEnvGeminiApiKey,
  setSyncedGeminiApiKey,
} from './services/geminiService';
import {
  clearGmailAccessToken,
  extractAndStoreGmailTokenFromResult,
} from './services/gmailService';
import {
  getLinkedMasterFileState,
  isFileSystemAccessSupported,
  linkMasterBackupFile,
  reauthorizeAndWriteMasterFile,
  unlinkMasterBackupFile,
  writeSnapshotToLinkedFile,
  type PcAutoSaveState,
} from './services/fileSyncService';
import { LoginScreen } from './components/LoginScreen';
import { createStudentRecord, generateNextStudentCode } from './utils/studentImporter';
import { applyOfficialTermGradesSeed } from './utils/seedInitialTermGrades';
import {
  normalizeEvaluationRecord,
  normalizeSavedTestDefinition,
  resolveEvaluationSubject,
  skillToModalityEs,
} from './utils/subjects';
import { SECTION_THEMES } from './utils/sectionThemes';
import { createSampleClassroom } from './data/sampleData';
import { Sidebar } from './components/Sidebar';
import { PendingEmailsBellPopover } from './components/PendingEmailsBellPopover';
import type { TestSessionUpdatePayload } from './components/EditTestSessionModal';
import { StudentsModule } from './components/StudentsModule';
import { StudentDossierView } from './components/StudentDossierView';
import { StudentFormModal } from './components/StudentFormModal';
import { RubricsModule } from './components/RubricsModule';
import { EvaluateModule } from './components/EvaluateModule';
import {
  TestHistoryModule,
  buildTestSessions,
  type GroupedTestSession,
} from './components/TestHistoryModule';
import { ReportsModule } from './components/ReportsModule';
import { SettingsModal } from './components/SettingsModal';
import { BackupModal } from './components/BackupModal';
import { ToastContainer } from './components/ToastContainer';

export function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const initialLocal = useMemo(
    () => loadLocalWorkspace({ persistMigrationToLocalStorage: false }),
    []
  );
  const [groups, setGroups] = useState<ClassGroup[]>(initialLocal.groups);
  const [students, setStudents] = useState<Student[]>(initialLocal.students);
  const [rubrics, setRubrics] = useState<Rubric[]>(initialLocal.rubrics);
  const [savedTests, setSavedTests] = useState<SavedTestDefinition[]>(initialLocal.savedTests || []);
  const [pendingBatches, setPendingBatches] = useState<PendingBatchJob[]>(
    initialLocal.pendingBatches || []
  );
  const [checkingBatchIds, setCheckingBatchIds] = useState<Record<string, boolean>>({});
  const [storageMode, setStorageMode] = useState<StorageMode>('indexeddb');
  const [pcAutoSave, setPcAutoSave] = useState<PcAutoSaveState>(() => ({
    supported: isFileSystemAccessSupported(),
    status: isFileSystemAccessSupported() ? 'unlinked' : 'unsupported',
    fileName: null,
    lastSavedAt: null,
  }));
  const [pcSavedPulse, setPcSavedPulse] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('reports');
  const [activeSubjectFilter, setActiveSubjectFilter] = useState<SubjectId | 'all'>('all');
  const [activeDossierStudentId, setActiveDossierStudentId] = useState<string | null>(null);
  const [dossierInitialSubject, setDossierInitialSubject] = useState<SubjectId | null>(null);
  const [dossierEditStudentModal, setDossierEditStudentModal] = useState<Student | null>(null);
  const [preselectedStudentId, setPreselectedStudentId] = useState<string | null>(null);
  const [historyFocusTarget, setHistoryFocusTarget] = useState<{
    groupId: string;
    type: 'reading' | 'writing';
    sessionKey: string;
    nonce: number;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const hydratedRef = useRef(false);
  const skipNextPersistRef = useRef(false);
  const pcSaveTimerRef = useRef<number | null>(null);
  const pcPulseTimerRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const studentsRef = useRef(students);
  studentsRef.current = students;
  const pendingBatchesRef = useRef(pendingBatches);
  pendingBatchesRef.current = pendingBatches;
  const activeBatchPollRef = useRef<Set<string>>(new Set());
  const lastAutoPollAtRef = useRef<number>(0);

  const lang = settings.language;
  const t = translations[lang];

  const triggerPcSavedPulse = useCallback(() => {
    setPcSavedPulse(true);
    if (pcPulseTimerRef.current !== null) {
      window.clearTimeout(pcPulseTimerRef.current);
    }
    pcPulseTimerRef.current = window.setTimeout(() => {
      setPcSavedPulse(false);
    }, 3500);
  }, []);

  const pushToast = useCallback((message: string, type: ToastMessage['type'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  // Firebase Auth listener + strict teacher email verification + mobile redirect handling
  useEffect(() => {
    let active = true;

    getRedirectResult(auth)
      .then((redirectRes) => {
        if (redirectRes) {
          extractAndStoreGmailTokenFromResult(redirectRes);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err && typeof err === 'object' && 'code' in err) {
          const code = String((err as { code?: string }).code || '');
          if (code && code !== 'auth/popup-closed-by-user') {
            setAuthError(translations[settingsRef.current.language].auth.popupError);
          }
        }
      });

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (!user) {
        setAuthUser(null);
        setAuthLoading(false);
        return;
      }

      if (!isAuthorizedTeacherEmail(user.email)) {
        clearGmailAccessToken();
        await signOut(auth).catch(() => undefined);
        if (!active) return;
        setAuthUser(null);
        setAuthError(
          translations[settingsRef.current.language].auth.unauthorizedError(user.email || '—')
        );
        setAuthLoading(false);
        setSigningIn(false);
        return;
      }

      setAuthError(null);
      setAuthUser(user);
      setAuthLoading(false);
      setSigningIn(false);
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleSignInWithGoogle = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      extractAndStoreGmailTokenFromResult(result);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: string }).code || '')
          : '';

      // Automatic fallback to signInWithRedirect on mobile / popup-blocked browsers
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          setAuthError(t.auth.popupError);
        }
      } else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError(t.auth.popupError);
      }
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    resetFirestoreSyncCache();
    setSyncedGeminiApiKey('');
    clearGmailAccessToken();
    hydratedRef.current = false;
    await signOut(auth);
    setAuthUser(null);
    pushToast(t.toasts.signedOut, 'info');
  };

  // Once authenticated: hydrate IndexedDB (migrating localStorage if needed), seed empty Firestore,
  // and attach real-time onSnapshot listeners across grupos, alumnos, pruebas, evaluaciones, rubricas
  // plus config/teacherSettings (Gemini API key).
  useEffect(() => {
    if (!authUser) return;

    let cancelled = false;
    let unsubscribeFirestore: (() => void) | null = null;
    let unsubscribeTeacherSettings: (() => void) | null = null;

    // Subscribe to Cloud Firestore config/teacherSettings for instant cross-device API key sync
    const initialLocalOrEnvKey =
      settingsRef.current.geminiApiKey.trim() || getEnvGeminiApiKey();
    unsubscribeTeacherSettings = subscribeToTeacherSettings(
      initialLocalOrEnvKey,
      (remoteConfig) => {
        if (cancelled) return;
        const incomingKey = remoteConfig.geminiApiKey?.trim();
        if (incomingKey) {
          setSyncedGeminiApiKey(incomingKey);
        }
        setSettings((prev) => {
          const nextKey = incomingKey || prev.geminiApiKey;
          const nextModel = remoteConfig.geminiModel || prev.geminiModel;
          const nextReasoning = remoteConfig.reasoningLevel || prev.reasoningLevel || 'low';
          const nextQuality = remoteConfig.imageQualityMode || prev.imageQualityMode || 'economy';
          if (
            prev.geminiApiKey === nextKey &&
            prev.geminiModel === nextModel &&
            (prev.reasoningLevel || 'low') === nextReasoning &&
            (prev.imageQualityMode || 'economy') === nextQuality
          ) {
            return prev;
          }
          const updated: AppSettings = {
            ...prev,
            geminiApiKey: nextKey,
            geminiModel: nextModel,
            reasoningLevel: nextReasoning,
            imageQualityMode: nextQuality,
          };
          saveSettings(updated);
          return updated;
        });
      }
    );

    const bootstrapSync = async () => {
      const [localResult, linkedState] = await Promise.all([
        loadWorkspace(settingsRef.current),
        getLinkedMasterFileState(),
      ]);

      if (cancelled) return;

      const seededLocal = applyOfficialTermGradesSeed(
        localResult.state.groups,
        localResult.state.students
      );
      const localWorkspaceToUse =
        seededLocal.addedCount > 0
          ? { ...localResult.state, students: seededLocal.students }
          : localResult.state;

      skipNextPersistRef.current = seededLocal.addedCount === 0;
      setGroups(localWorkspaceToUse.groups);
      setStudents(localWorkspaceToUse.students);
      setRubrics(localWorkspaceToUse.rubrics);
      setSavedTests(localWorkspaceToUse.savedTests || []);
      setPendingBatches(localWorkspaceToUse.pendingBatches || []);
      setStorageMode(localResult.mode);
      setPcAutoSave((prev) => ({
        ...linkedState,
        lastSavedAt: prev.lastSavedAt || linkedState.lastSavedAt,
      }));
      hydratedRef.current = true;

      if (localResult.migratedFromLocalStorage) {
        pushToast(translations[settingsRef.current.language].toasts.idbMigrated, 'success');
      }

      // First-login automatic migration: if Firestore is empty and local data exists, upload everything
      try {
        const seedRes = await seedFirestoreIfEmpty(localWorkspaceToUse);
        if (!cancelled && seedRes.uploaded) {
          pushToast(translations[settingsRef.current.language].toasts.firestoreMigrated, 'success');
        }
      } catch (seedErr) {
        const msg = seedErr instanceof Error ? seedErr.message : String(seedErr);
        console.error('[Firestore seed]', seedErr);
        if (!cancelled) {
          pushToast(
            translations[settingsRef.current.language].toasts.firestoreSyncError(msg),
            'error'
          );
        }
      }

      if (cancelled) return;

      // Subscribe to real-time updates from Cloud Firestore across all 5 collections.
      // Rehydrates local Base64 images from IndexedDB so photos on this device are never lost.
      unsubscribeFirestore = subscribeToFirestoreWorkspace(
        (remoteState) => {
          void rehydrateWorkspaceImagesFromIdb(remoteState).then((hydratedRemote) => {
            if (cancelled) return;
            const seededRemote = applyOfficialTermGradesSeed(
              hydratedRemote.groups,
              hydratedRemote.students
            );
            const finalRemote =
              seededRemote.addedCount > 0
                ? { ...hydratedRemote, students: seededRemote.students }
                : hydratedRemote;

            // When idempotent seed adds missing 1. Ebaluazioa official grades, allow persist effect
            // to write them once to Cloud Firestore + IndexedDB. On subsequent snapshots, addedCount === 0.
            skipNextPersistRef.current = seededRemote.addedCount === 0;
            setGroups(finalRemote.groups);
            setStudents(finalRemote.students);
            setRubrics(finalRemote.rubrics);
            setSavedTests(finalRemote.savedTests || []);
            setPendingBatches(finalRemote.pendingBatches || []);
            setStorageMode('firestore');
            hydratedRef.current = true;

            // Keep local IndexedDB mirror completely up-to-date while preserving local Base64 images
            void saveWorkspaceToIdb(finalRemote).catch((idbErr) => {
              console.error('[IndexedDB mirror save]', idbErr);
            });
          });
        },
        (snapErr) => {
          if (!cancelled) {
            setStorageMode('indexeddb');
            pushToast(
              translations[settingsRef.current.language].toasts.firestoreSyncError(snapErr.message),
              'error'
            );
          }
        }
      );
    };

    void bootstrapSync();

    return () => {
      cancelled = true;
      if (unsubscribeFirestore) unsubscribeFirestore();
      if (unsubscribeTeacherSettings) unsubscribeTeacherSettings();
    };
  }, [authUser, pushToast]);

  // Persist workspace atomically to IndexedDB + Cloud Firestore (5 collections) + PC master file auto-save
  useEffect(() => {
    if (!authUser || !hydratedRef.current) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }

    let cancelled = false;
    const workspaceSnapshot = { groups, students, rubrics, savedTests, pendingBatches };

    // 1. Immediate atomic write to local IndexedDB (preserving full Base64 images locally)
    saveWorkspace(workspaceSnapshot, { ...settings, firebaseConfig: undefined }).catch((idbErr) => {
      console.error('[IndexedDB saveWorkspace]', idbErr);
    });

    // 2. Real-time lightweight diff sync to Cloud Firestore (ZERO Base64 images, never fails silently)
    syncWorkspaceDiffToFirestore(workspaceSnapshot)
      .then(() => {
        if (!cancelled) setStorageMode('firestore');
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[Firestore diff sync]', err);
        if (!cancelled) {
          setStorageMode('indexeddb');
          pushToast(
            translations[settingsRef.current.language].toasts.firestoreSyncError(msg),
            'error'
          );
        }
      });

    // 3. Debounced background auto-save to linked PC master .json file (if linked)
    if (pcSaveTimerRef.current !== null) {
      window.clearTimeout(pcSaveTimerRef.current);
    }

    pcSaveTimerRef.current = window.setTimeout(() => {
      if (cancelled) return;
      const payload = buildBackupPayload(workspaceSnapshot, settings);
      setPcAutoSave((prev) =>
        prev.status === 'linked-idle' || prev.status === 'saved'
          ? { ...prev, status: 'saving' }
          : prev
      );

      writeSnapshotToLinkedFile(payload).then((res) => {
        if (cancelled) return;
        if (res.status === 'unlinked' || res.status === 'unsupported') {
          setPcAutoSave((prev) => ({
            ...prev,
            status: res.status,
            fileName: null,
          }));
          return;
        }
        if (res.status === 'saved') {
          setPcAutoSave((prev) => ({
            ...prev,
            status: 'saved',
            fileName: res.fileName,
            lastSavedAt: res.savedAt || new Date().toISOString(),
            lastError: null,
          }));
          triggerPcSavedPulse();
        } else if (res.status === 'needs-permission') {
          setPcAutoSave((prev) => ({
            ...prev,
            status: 'needs-permission',
            fileName: res.fileName,
          }));
        } else if (res.status === 'error') {
          setPcAutoSave((prev) => ({
            ...prev,
            status: 'error',
            fileName: res.fileName,
            lastError: res.error || null,
          }));
        }
      });
    }, 350);

    return () => {
      cancelled = true;
      if (pcSaveTimerRef.current !== null) {
        window.clearTimeout(pcSaveTimerRef.current);
      }
    };
  }, [authUser, groups, students, rubrics, savedTests, pendingBatches, settings, triggerPcSavedPulse]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (pcSaveTimerRef.current !== null) window.clearTimeout(pcSaveTimerRef.current);
      if (pcPulseTimerRef.current !== null) window.clearTimeout(pcPulseTimerRef.current);
    };
  }, []);

  // Keep <html lang> in sync
  useEffect(() => {
    document.documentElement.lang = settings.language;
  }, [settings.language]);

  const handleLanguageChange = (nextLang: Language) => {
    const nextSettings = { ...settings, language: nextLang };
    setSettings(nextSettings);
    saveSettings(nextSettings);
  };

  const handleSaveSettings = (nextSettings: AppSettings) => {
    const cleanKey = nextSettings.geminiApiKey.trim();
    const normalized: AppSettings = { ...nextSettings, geminiApiKey: cleanKey };
    setSettings(normalized);
    saveSettings(normalized);
    setSyncedGeminiApiKey(cleanKey);

    if (authUser) {
      void saveTeacherSettingsToFirestore({
        geminiApiKey: cleanKey,
        geminiModel: normalized.geminiModel,
        reasoningLevel: normalized.reasoningLevel || 'low',
        imageQualityMode: normalized.imageQualityMode || 'economy',
        language: normalized.language,
      }).catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[Firestore saveTeacherSettings]', err);
        pushToast(
          translations[normalized.language].toasts.firestoreSyncError(msg),
          'error'
        );
      });
    }

    pushToast(translations[normalized.language].toasts.settingsSaved, 'success');
  };

  // Group CRUD
  const handleAddGroup = (data: { name: string; academicYear: string; color: GroupColor }) => {
    const newGroup: ClassGroup = {
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: data.name,
      academicYear: data.academicYear,
      color: data.color,
      createdAt: new Date().toISOString(),
    };
    setGroups((prev) => [...prev, newGroup]);
    pushToast(t.toasts.groupCreated(data.name));
  };

  const handleUpdateGroup = (
    groupId: string,
    data: { name: string; academicYear: string; color: GroupColor }
  ) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, ...data } : g))
    );
    pushToast(t.toasts.groupUpdated(data.name));
  };

  const handleDeleteGroup = (groupId: string) => {
    const target = groups.find((g) => g.id === groupId);
    if (!target || groups.length <= 1) return;
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    setStudents((prev) => prev.filter((s) => s.groupId !== groupId));
    pushToast(t.toasts.groupDeleted(target.name), 'info');
  };

  // Student CRUD
  const handleAddStudent = (data: {
    fullName: string;
    email?: string;
    pendingSubjects?: PendingSubjects;
    groupId: string;
    tags: string[];
    notes: string;
  }) => {
    const group = groups.find((g) => g.id === data.groupId) || groups[0];
    const code = generateNextStudentCode(group, students);
    const created = createStudentRecord({
      fullName: data.fullName,
      email: data.email,
      pendingSubjects: data.pendingSubjects,
      groupId: group.id,
      code,
      tags: data.tags,
      notes: data.notes,
    });
    setStudents((prev) => [...prev, created]);
    pushToast(t.toasts.studentCreated(created.fullName));
  };

  const handleUpdateStudent = (
    studentId: string,
    data: {
      fullName: string;
      email?: string;
      pendingSubjects?: PendingSubjects;
      groupId: string;
      tags: string[];
      notes: string;
    }
  ) => {
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              fullName: data.fullName,
              email: data.email?.trim() || undefined,
              pendingSubjects:
                data.pendingSubjects &&
                (data.pendingSubjects.euskera || data.pendingSubjects.lengua)
                  ? {
                      euskera: data.pendingSubjects.euskera || null,
                      lengua: data.pendingSubjects.lengua || null,
                    }
                  : undefined,
              groupId: data.groupId,
              tags: data.tags,
              notes: data.notes,
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );
    pushToast(t.toasts.studentUpdated(data.fullName));
  };

  const handleDeleteStudent = (studentId: string) => {
    const target = students.find((s) => s.id === studentId);
    if (!target) return;
    setStudents((prev) => prev.filter((s) => s.id !== studentId));
    pushToast(t.toasts.studentDeleted(target.fullName), 'info');
  };

  const handleImportStudents = (newStudents: Student[]) => {
    setStudents((prev) => [...prev, ...newStudents]);
    pushToast(t.toasts.studentsImported(newStudents.length));
  };

  const handleLoadSampleClassroom = () => {
    const sample = createSampleClassroom(groups);
    setGroups(sample.groups);
    setStudents(sample.students);
    pushToast(t.toasts.sampleLoaded);
  };

  // Rubrics CRUD (Module 2)
  const handleSaveRubric = (rubric: Rubric) => {
    setRubrics((prev) => {
      const exists = prev.some((r) => r.id === rubric.id);
      if (exists) {
        return prev.map((r) => (r.id === rubric.id ? rubric : r));
      }
      return [...prev, rubric];
    });
    pushToast(t.toasts.rubricSaved(rubric.title));
  };

  const handleDeleteRubric = (rubricId: string) => {
    const target = rubrics.find((r) => r.id === rubricId);
    if (!target) return;
    setRubrics((prev) => prev.filter((r) => r.id !== rubricId));
    pushToast(t.toasts.rubricDeleted(target.title), 'info');
  };

  const markSavedTestsUploadedForRecords = useCallback((records: EvaluationRecord[]) => {
    if (records.length === 0) return;
    const keys = new Set(
      records.map(
        (r) =>
          `${r.groupId || ''}::${resolveEvaluationSubject(r)}::${r.date}::${r.title
            .trim()
            .toLowerCase()}`
      )
    );
    const nowIso = new Date().toISOString();
    setSavedTests((prev) => {
      let changed = false;
      const next = prev.map((def) => {
        if (!def.photosPending && def.uploadStatus !== 'pending_uploads') return def;
        const defKey = `${def.groupId}::${def.asignatura}::${def.date}::${def.title
          .trim()
          .toLowerCase()}`;
        if (!keys.has(defKey)) return def;
        changed = true;
        return {
          ...def,
          photosPending: false,
          uploadStatus: 'ready' as const,
          updatedAt: nowIso,
        };
      });
      return changed ? next : prev;
    });
  }, []);

  // Save Evaluation into Student's Dossier (Module 3)
  const handleSaveEvaluation = (studentId: string, rawRecord: EvaluationRecord) => {
    const record = normalizeEvaluationRecord({
      ...rawRecord,
      studentId,
    });
    const targetStudent = students.find((s) => s.id === studentId);
    setStudents((prev) =>
      prev.map((s) => {
        if (s.id !== studentId) return s;
        // Replace if same subject + activity title + date + type already exists, otherwise append
        const sameIdx = s.evaluations.findIndex(
          (ev) =>
            ev.date === record.date &&
            ev.type === record.type &&
            resolveEvaluationSubject(ev) === resolveEvaluationSubject(record) &&
            ev.title.trim().toLowerCase() === record.title.trim().toLowerCase()
        );
        const nextEvals =
          sameIdx >= 0
            ? s.evaluations.map((ev, i) => (i === sameIdx ? record : ev))
            : [...s.evaluations, record];
        return {
          ...s,
          evaluations: nextEvals,
          updatedAt: new Date().toISOString(),
        };
      })
    );
    markSavedTestsUploadedForRecords([record]);
    if (targetStudent) {
      pushToast(t.toasts.evaluationSaved(targetStudent.fullName, record.overallScore));
    }
  };

  // Save Batch Evaluations atomically into all validated student dossiers
  const handleSaveBatchEvaluations = (
    entries: Array<{ studentId: string; record: EvaluationRecord }>
  ) => {
    if (entries.length === 0) return;
    const byStudentId = new Map(
      entries.map((e) => [
        e.studentId,
        normalizeEvaluationRecord({ ...e.record, studentId: e.studentId }),
      ])
    );
    const now = new Date().toISOString();

    setStudents((prev) =>
      prev.map((s) => {
        const record = byStudentId.get(s.id);
        if (!record) return s;
        const sameIdx = s.evaluations.findIndex(
          (ev) =>
            ev.date === record.date &&
            ev.type === record.type &&
            resolveEvaluationSubject(ev) === resolveEvaluationSubject(record) &&
            ev.title.trim().toLowerCase() === record.title.trim().toLowerCase()
        );
        const nextEvals =
          sameIdx >= 0
            ? s.evaluations.map((ev, i) => (i === sameIdx ? record : ev))
            : [...s.evaluations, record];
        return {
          ...s,
          evaluations: nextEvals,
          updatedAt: now,
        };
      })
    );
    markSavedTestsUploadedForRecords(Array.from(byStudentId.values()));

    pushToast(t.toasts.batchPdfSaved(entries.length));
  };

  // Batch API Job Management & Automatic Polling
  const handleCreatePendingBatchJob = useCallback(
    (job: PendingBatchJob) => {
      setPendingBatches((prev) => [job, ...prev.filter((item) => item.id !== job.id)]);
      pushToast(
        settingsRef.current.language === 'eu'
          ? `Batch lana bidali da (${job.items.length} entrega). Proben Historialean ikus dezakezu.`
          : `Lote Batch enviado (${job.items.length} entregas). Puedes seguirlo en Historial de pruebas.`,
        'success'
      );
    },
    [pushToast]
  );

  const handleDeletePendingBatchJob = useCallback(
    (jobId: string) => {
      setPendingBatches((prev) => prev.filter((item) => item.id !== jobId));
      pushToast(
        settingsRef.current.language === 'eu'
          ? 'Batch lana zerrendatik kendu da.'
          : 'Lote Batch eliminado de la lista.',
        'info'
      );
    },
    [pushToast]
  );

  const handleCheckBatchJob = useCallback(
    async (jobId: string, manual = false) => {
      if (activeBatchPollRef.current.has(jobId)) return;
      const job = pendingBatchesRef.current.find((item) => item.id === jobId);
      if (!job || job.status !== 'pending_batch') return;

      const apiKey = settingsRef.current.geminiApiKey.trim() || getEnvGeminiApiKey();
      if (!apiKey) {
        if (manual) {
          pushToast(
            settingsRef.current.language === 'eu'
              ? 'Konfiguratu Gemini API gakoa Ezarpenetan emaitzak egiaztatzeko.'
              : 'Configura tu clave API de Gemini en Ajustes para comprobar resultados.',
            'warning'
          );
        }
        return;
      }

      activeBatchPollRef.current.add(jobId);
      setCheckingBatchIds((prev) => ({ ...prev, [jobId]: true }));

      try {
        const groupRoster = studentsRef.current.filter((s) => s.groupId === job.groupId);
        const res = await checkAndParseEvaluationBatchJob({
          userApiKey: apiKey,
          job,
          roster: groupRoster.length > 0 ? groupRoster : studentsRef.current,
        });

        if (res.status === 'pending_batch') {
          if (manual) {
            pushToast(
              settingsRef.current.language === 'eu'
                ? `"${job.title}" prozesuan dago oraindik (${res.remoteState || 'PENDING'}).`
                : `"${job.title}" aún está en proceso (${res.remoteState || 'PENDING'}).`,
              'info'
            );
          }
          return;
        }

        if (res.status === 'failed') {
          setPendingBatches((prev) =>
            prev.map((item) =>
              item.id === jobId
                ? {
                    ...item,
                    status: 'failed',
                    errorMessage: res.error || 'Batch job failed',
                  }
                : item
            )
          );
          pushToast(
            settingsRef.current.language === 'eu'
              ? `Errorea "${job.title}" Batch lanean: ${res.error || 'Huts egin du'}`
              : `Error en el lote Batch "${job.title}": ${res.error || 'Falló'}`,
            'error'
          );
          return;
        }

        // Batch job succeeded -> save all evaluated student records immediately!
        const entries = res.entries || [];
        if (entries.length > 0) {
          const byStudentId = new Map(
            entries.map((e) => [
              e.studentId,
              normalizeEvaluationRecord({ ...e.record, studentId: e.studentId }),
            ])
          );
          const nowIso = new Date().toISOString();
          setStudents((prev) =>
            prev.map((s) => {
              const record = byStudentId.get(s.id);
              if (!record) return s;
              const sameIdx = s.evaluations.findIndex(
                (ev) =>
                  ev.date === record.date &&
                  ev.type === record.type &&
                  resolveEvaluationSubject(ev) === resolveEvaluationSubject(record) &&
                  ev.title.trim().toLowerCase() === record.title.trim().toLowerCase()
              );
              const nextEvals =
                sameIdx >= 0
                  ? s.evaluations.map((ev, i) => (i === sameIdx ? record : ev))
                  : [...s.evaluations, record];
              return { ...s, evaluations: nextEvals, updatedAt: nowIso };
            })
          );
          markSavedTestsUploadedForRecords(Array.from(byStudentId.values()));
        }

        setPendingBatches((prev) =>
          prev.map((item) =>
            item.id === jobId
              ? {
                  ...item,
                  status: 'completed',
                  completedAt: new Date().toISOString(),
                  savedCount: entries.length,
                  acknowledged: false,
                  errorMessage: undefined,
                }
              : item
          )
        );

        pushToast(
          settingsRef.current.language === 'eu'
            ? `Batch amaituta: "${job.title}" (${entries.length} ikasle gordeta)!`
            : `Batch completado: "${job.title}" (${entries.length} alumnos guardados)!`,
          'success'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[BatchPoll]', err);
        if (manual) {
          pushToast(
            settingsRef.current.language === 'eu'
              ? `Ezin izan da Batch egoera egiaztatu: ${msg}`
              : `No se pudo comprobar el lote Batch: ${msg}`,
            'error'
          );
        }
      } finally {
        activeBatchPollRef.current.delete(jobId);
        setCheckingBatchIds((prev) => {
          const next = { ...prev };
          delete next[jobId];
          return next;
        });
      }
    },
    [pushToast]
  );

  const checkAllPendingBatchesIfDue = useCallback(
    (force = false) => {
      const activeJobs = pendingBatchesRef.current.filter((j) => j.status === 'pending_batch');
      if (activeJobs.length === 0) return;
      const now = Date.now();
      if (!force && now - lastAutoPollAtRef.current < 25000) return;
      lastAutoPollAtRef.current = now;
      for (const job of activeJobs) {
        void handleCheckBatchJob(job.id, false);
      }
    },
    [handleCheckBatchJob]
  );

  const hasActivePendingBatch = useMemo(
    () => pendingBatches.some((j) => j.status === 'pending_batch'),
    [pendingBatches]
  );

  useEffect(() => {
    if (!authUser || !hasActivePendingBatch) return;

    const timer = window.setTimeout(() => {
      checkAllPendingBatchesIfDue(true);
    }, 1500);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAllPendingBatchesIfDue(false);
      }
    };
    const onFocus = () => checkAllPendingBatchesIfDue(false);

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(() => checkAllPendingBatchesIfDue(false), 60000);

    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authUser, hasActivePendingBatch, checkAllPendingBatchesIfDue]);

  const handleOpenCompletedBatch = useCallback(
    (job: PendingBatchJob) => {
      setPendingBatches((prev) =>
        prev.map((item) => (item.id === job.id ? { ...item, acknowledged: true } : item))
      );
      const sessions = buildTestSessions(groups, students, savedTests);
      const normTitle = job.title.trim().toLowerCase();
      const matched = sessions.find(
        (s) =>
          s.groupId === job.groupId &&
          s.asignatura === job.asignatura &&
          s.date === job.date &&
          s.title.trim().toLowerCase() === normTitle
      );

      setActiveDossierStudentId(null);
      setActiveTab('history');
      if (matched) {
        setHistoryFocusTarget({
          groupId: matched.groupId,
          type: matched.type,
          sessionKey: matched.key,
          nonce: Date.now(),
        });
      }
    },
    [groups, students, savedTests]
  );

  // Update a single saved evaluation inside a student's full-screen dossier
  const handleUpdateEvaluation = (studentId: string, rawUpdated: EvaluationRecord) => {
    const updated = normalizeEvaluationRecord({ ...rawUpdated, studentId });
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              evaluations: s.evaluations.map((ev) => (ev.id === updated.id ? updated : ev)),
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );
    pushToast(t.toasts.evaluationUpdated);
  };

  // Delete a single saved evaluation from a student's full-screen dossier
  const handleDeleteEvaluation = (studentId: string, evaluationId: string) => {
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              evaluations: s.evaluations.filter((ev) => ev.id !== evaluationId),
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );
    pushToast(t.toasts.evaluationDeleted, 'info');
  };

  // Save a test definition without student works yet (so it appears in Proben Historiala with 0 evaluated)
  const handleSaveTestWithoutWork = (rawTestDef: SavedTestDefinition) => {
    const testDef = normalizeSavedTestDefinition(rawTestDef);
    setSavedTests((prev) => {
      const normalizedTitle = testDef.title.trim().toLowerCase();
      const existingIdx = prev.findIndex(
        (item) =>
          item.groupId === testDef.groupId &&
          item.asignatura === testDef.asignatura &&
          item.date === testDef.date &&
          item.type === testDef.type &&
          (item.typology || '') === (testDef.typology || '') &&
          item.title.trim().toLowerCase() === normalizedTitle
      );
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx ? { ...testDef, id: item.id, createdAt: item.createdAt } : item
        );
      }
      return [testDef, ...prev];
    });
    pushToast(t.toasts.testSavedWithoutWork(testDef.title), 'success');
  };

  const handleMarkEvaluationEmailSent = (
    studentId: string,
    evaluationId: string,
    sentAtIso: string
  ) => {
    const now = new Date().toISOString();
    setStudents((prev) =>
      prev.map((s) =>
        s.id === studentId
          ? {
              ...s,
              evaluations: s.evaluations.map((ev) =>
                ev.id === evaluationId
                  ? { ...ev, emailSentAt: sentAtIso, emailNotificationDismissed: true }
                  : ev
              ),
              updatedAt: now,
            }
          : s
      )
    );
  };

  // Dismiss pending email bell notifications WITHOUT deleting any evaluation or grade
  const handleDismissPendingEmailNotifications = useCallback(
    (targets: Array<{ studentId: string; evaluationId: string }>, isBulkClear = false) => {
      if (targets.length === 0) return;
      const idsByStudent = new Map<string, Set<string>>();
      for (const item of targets) {
        let set = idsByStudent.get(item.studentId);
        if (!set) {
          set = new Set();
          idsByStudent.set(item.studentId, set);
        }
        set.add(item.evaluationId);
      }

      const now = new Date().toISOString();
      setStudents((prev) =>
        prev.map((s) => {
          const toDismiss = idsByStudent.get(s.id);
          if (!toDismiss) return s;
          return {
            ...s,
            evaluations: s.evaluations.map((ev) =>
              toDismiss.has(ev.id) ? { ...ev, emailNotificationDismissed: true } : ev
            ),
            updatedAt: now,
          };
        })
      );

      pushToast(
        settingsRef.current.language === 'eu'
          ? isBulkClear
            ? 'Bidali gabeko korreo jakinarazpen guztiak ezabatu dira.'
            : 'Korreo jakinarazpena baztertu da (ebaluazioak gordeta jarraitzen du).'
          : isBulkClear
            ? 'Se han borrado todas las notificaciones de correos pendientes.'
            : 'Notificación descartada (las evaluaciones y notas siguen intactas).',
        'info'
      );
    },
    [pushToast]
  );

  // Cascade delete all evaluations (and any saved test definition) belonging to a grouped test session
  const handleDeleteTestSession = (
    title: string,
    targets: Array<{ studentId: string; evaluationId: string }>,
    savedTestId?: string
  ) => {
    if (savedTestId) {
      setSavedTests((prev) => prev.filter((item) => item.id !== savedTestId));
    }

    if (targets.length > 0) {
      const evalIdsByStudent = new Map<string, Set<string>>();
      for (const item of targets) {
        let set = evalIdsByStudent.get(item.studentId);
        if (!set) {
          set = new Set();
          evalIdsByStudent.set(item.studentId, set);
        }
        set.add(item.evaluationId);
      }

      const now = new Date().toISOString();
      setStudents((prev) =>
        prev.map((s) => {
          const toRemove = evalIdsByStudent.get(s.id);
          if (!toRemove) return s;
          return {
            ...s,
            evaluations: s.evaluations.filter((ev) => !toRemove.has(ev.id)),
            updatedAt: now,
          };
        })
      );
    }

    pushToast(t.toasts.testSessionDeleted(title, targets.length), 'info');
  };

  // Cascade update ALL metadata of a test session across SavedTestDefinition AND every linked EvaluationRecord
  const handleUpdateTestSession = (
    session: GroupedTestSession,
    payload: TestSessionUpdatePayload
  ) => {
    const now = new Date().toISOString();
    const oldNormalizedTitle = session.title.trim().toLowerCase();

    // 1. Update matching SavedTestDefinition(s) without creating duplicates or leaving orphans
    setSavedTests((prev) => {
      let matched = false;
      const updatedList: SavedTestDefinition[] = [];

      for (const item of prev) {
        const isSameTest =
          (Boolean(session.savedTestId) && item.id === session.savedTestId) ||
          (item.groupId === session.groupId &&
            item.asignatura === session.asignatura &&
            item.date === session.date &&
            item.type === session.type &&
            (item.typology || '') === (session.typology || '') &&
            item.title.trim().toLowerCase() === oldNormalizedTitle);

        if (isSameTest) {
          if (!matched) {
            matched = true;
            updatedList.push(
              normalizeSavedTestDefinition({
                ...item,
                title: payload.title,
                date: payload.date,
                asignatura: payload.asignatura,
                language: payload.language,
                groupId: payload.groupId,
                type: payload.type,
                modalidad: payload.modalidad,
                typology: payload.typology,
                inguruneTopicId: payload.inguruneTopicId,
                inguruneTopicTitle: payload.inguruneTopicTitle,
                mathAxis: payload.mathAxis,
                mathTopicId: payload.mathTopicId,
                mathTopicTitle: payload.mathTopicTitle,
                rubricId: payload.rubricId,
                rubricTitle: payload.rubricTitle,
                context: payload.context,
                updatedAt: now,
              })
            );
          }
          // Skip any duplicate legacy test definitions matching the same old composite key
        } else {
          updatedList.push(item);
        }
      }

      return updatedList;
    });

    // 2. Cascade propagate updated metadata to all linked student EvaluationRecords
    if (session.entries.length > 0) {
      const evalIdsByStudent = new Map<string, Set<string>>();
      for (const entry of session.entries) {
        let set = evalIdsByStudent.get(entry.student.id);
        if (!set) {
          set = new Set();
          evalIdsByStudent.set(entry.student.id, set);
        }
        set.add(entry.evaluation.id);
      }

      setStudents((prev) =>
        prev.map((s) => {
          const toUpdate = evalIdsByStudent.get(s.id);
          if (!toUpdate) return s;
          return {
            ...s,
            evaluations: s.evaluations.map((ev) =>
              toUpdate.has(ev.id)
                ? normalizeEvaluationRecord({
                    ...ev,
                    title: payload.title,
                    date: payload.date,
                    asignatura: payload.asignatura,
                    language: payload.language,
                    groupId: payload.groupId,
                    type: payload.type,
                    modalidad: payload.modalidad,
                    typology: payload.typology,
                    inguruneTopicId: payload.inguruneTopicId,
                    inguruneTopicTitle: payload.inguruneTopicTitle,
                    mathAxis: payload.mathAxis,
                    mathTopicId: payload.mathTopicId,
                    mathTopicTitle: payload.mathTopicTitle,
                    rubricId: payload.rubricId ?? ev.rubricId,
                    rubricTitle: payload.rubricTitle ?? ev.rubricTitle,
                    context: payload.context,
                  })
                : ev
            ),
            updatedAt: now,
          };
        })
      );
    }

    pushToast(t.toasts.testSessionUpdated(payload.title, session.entries.length), 'success');
  };

  // Attach/update reference prompt photo(s) on a test AND propagate in cascade to all its student evaluations
  const handleUpdateTestSessionImages = (
    session: GroupedTestSession,
    nextImages: StoredImageAsset[]
  ) => {
    const now = new Date().toISOString();

    // 1. Update existing SavedTestDefinition or create one to preserve the reference prompt at test level
    setSavedTests((prev) => {
      const normalizedTitle = session.title.trim().toLowerCase();
      const idx = prev.findIndex(
        (item) =>
          (session.savedTestId && item.id === session.savedTestId) ||
          (item.groupId === session.groupId &&
            item.asignatura === session.asignatura &&
            item.date === session.date &&
            item.type === session.type &&
            (item.typology || '') === (session.typology || '') &&
            item.title.trim().toLowerCase() === normalizedTitle)
      );
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, pruebaImagenes: nextImages, updatedAt: now } : item
        );
      }
      const newDef: SavedTestDefinition = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? `test-${crypto.randomUUID()}`
            : `test-${Date.now()}`,
        groupId: session.groupId,
        date: session.date,
        asignatura: session.asignatura,
        modalidad: skillToModalityEs(session.type),
        type: session.type,
        typology: session.typology,
        language: session.language,
        title: session.title,
        rubricId: session.rubricId,
        rubricTitle: session.rubricTitle,
        context: session.context,
        pruebaImagenes: nextImages,
        createdAt: now,
        updatedAt: now,
      };
      return [newDef, ...prev];
    });

    // 2. Propagate reference prompt image(s) to every linked student evaluation in cascade
    if (session.entries.length > 0) {
      const evalIdsByStudent = new Map<string, Set<string>>();
      for (const entry of session.entries) {
        let set = evalIdsByStudent.get(entry.student.id);
        if (!set) {
          set = new Set();
          evalIdsByStudent.set(entry.student.id, set);
        }
        set.add(entry.evaluation.id);
      }

      setStudents((prev) =>
        prev.map((s) => {
          const toUpdate = evalIdsByStudent.get(s.id);
          if (!toUpdate) return s;
          return {
            ...s,
            evaluations: s.evaluations.map((ev) =>
              toUpdate.has(ev.id) ? { ...ev, pruebaImagenes: nextImages } : ev
            ),
            updatedAt: now,
          };
        })
      );
    }

    pushToast(t.toasts.testImagesUpdated(session.title, session.entries.length), 'success');
  };

  const allowedSubjectsForTeacher = useMemo(
    () => getAllowedSubjectsForTeacher(authUser?.email, groups),
    [authUser?.email, groups]
  );

  useEffect(() => {
    if (
      activeSubjectFilter !== 'all' &&
      allowedSubjectsForTeacher.length > 0 &&
      !allowedSubjectsForTeacher.includes(activeSubjectFilter)
    ) {
      setActiveSubjectFilter('all');
    }
  }, [activeSubjectFilter, allowedSubjectsForTeacher]);

  const testSessionCount = useMemo(
    () =>
      buildTestSessions(groups, students, savedTests).filter((session) => {
        if (!canTeacherViewClassSubject(authUser?.email, session.groupName, session.asignatura)) {
          return false;
        }
        if (activeSubjectFilter !== 'all' && session.asignatura !== activeSubjectFilter) {
          return false;
        }
        return true;
      }).length,
    [groups, students, savedTests, authUser?.email, activeSubjectFilter]
  );

  // Backup Export, Import & Real-Time PC File Sync
  const handleExportBackup = () => {
    downloadBackupJson({ groups, students, rubrics, savedTests, pendingBatches }, settings);
    pushToast(t.toasts.backupExported);
  };

  const handleLinkPcMasterFile = async () => {
    const payload = buildBackupPayload(
      { groups, students, rubrics, savedTests, pendingBatches },
      settings
    );
    const result = await linkMasterBackupFile(payload);
    if (result.cancelled) return;
    if (result.ok && result.fileName) {
      setPcAutoSave({
        supported: true,
        status: 'saved',
        fileName: result.fileName,
        lastSavedAt: result.savedAt || new Date().toISOString(),
        lastError: null,
      });
      triggerPcSavedPulse();
      pushToast(t.toasts.pcFileLinked(result.fileName), 'success');
    } else if (result.error) {
      setPcAutoSave((prev) => ({ ...prev, status: 'error', lastError: result.error }));
      pushToast(t.toasts.pcFileError, 'error');
    }
  };

  const handleReauthorizeOrSavePcFile = async () => {
    const payload = buildBackupPayload(
      { groups, students, rubrics, savedTests, pendingBatches },
      settings
    );
    setPcAutoSave((prev) => ({ ...prev, status: 'saving' }));
    const res = await reauthorizeAndWriteMasterFile(payload);
    if (res.status === 'saved' && res.fileName) {
      setPcAutoSave({
        supported: true,
        status: 'saved',
        fileName: res.fileName,
        lastSavedAt: res.savedAt || new Date().toISOString(),
        lastError: null,
      });
      triggerPcSavedPulse();
      pushToast(t.toasts.pcFileSaved(res.fileName), 'success');
    } else if (res.status === 'needs-permission') {
      setPcAutoSave((prev) => ({ ...prev, status: 'needs-permission', fileName: res.fileName }));
    } else {
      setPcAutoSave((prev) => ({
        ...prev,
        status: 'error',
        lastError: res.error || null,
      }));
      pushToast(t.toasts.pcFileError, 'error');
    }
  };

  const handleUnlinkPcMasterFile = async () => {
    await unlinkMasterBackupFile();
    setPcAutoSave({
      supported: isFileSystemAccessSupported(),
      status: isFileSystemAccessSupported() ? 'unlinked' : 'unsupported',
      fileName: null,
      lastSavedAt: null,
      lastError: null,
    });
    pushToast(t.toasts.pcFileUnlinked, 'info');
  };

  const handleImportBackup = (payload: BackupPayload, mode: 'replace' | 'merge') => {
    const incomingRubrics = payload.rubrics || [];
    const incomingTests = payload.savedTests || [];
    const incomingBatches = payload.pendingBatches || [];
    if (mode === 'replace') {
      setGroups(payload.groups);
      setStudents(payload.students);
      setRubrics(incomingRubrics);
      setSavedTests(incomingTests);
      setPendingBatches(incomingBatches);
    } else {
      setGroups((prev) => {
        const existingIds = new Set(prev.map((g) => g.id));
        const additions = payload.groups.filter((g) => !existingIds.has(g.id));
        return [...prev, ...additions];
      });
      setStudents((prev) => {
        const existingIds = new Set(prev.map((s) => s.id));
        const additions = payload.students.filter((s) => !existingIds.has(s.id));
        return [...prev, ...additions];
      });
      setRubrics((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const additions = incomingRubrics.filter((r) => !existingIds.has(r.id));
        return [...prev, ...additions];
      });
      setSavedTests((prev) => {
        const existingIds = new Set(prev.map((tItem) => tItem.id));
        const additions = incomingTests.filter((tItem) => !existingIds.has(tItem.id));
        return [...prev, ...additions];
      });
      setPendingBatches((prev) => {
        const existingIds = new Set(prev.map((b) => b.id));
        const additions = incomingBatches.filter((b) => !existingIds.has(b.id));
        return [...prev, ...additions];
      });
    }
    pushToast(t.toasts.backupImported);
  };

  const handleGoToEvaluate = (studentId: string) => {
    setActiveDossierStudentId(null);
    setPreselectedStudentId(studentId);
    setActiveTab('evaluate');
  };

  const handleSelectNavTab = (tab: NavTab) => {
    setActiveDossierStudentId(null);
    setPreselectedStudentId(null);
    setActiveTab(tab);
  };

  const activeDossierStudent = activeDossierStudentId
    ? students.find((s) => s.id === activeDossierStudentId) || null
    : null;

  // Private Google Auth Gate
  if (authLoading || !authUser) {
    return (
      <LoginScreen
        lang={lang}
        loading={authLoading}
        signingIn={signingIn}
        errorMessage={authError}
        onSignInWithGoogle={() => void handleSignInWithGoogle()}
        onChangeLanguage={handleLanguageChange}
        t={t}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#111A21] text-[#111A21] overflow-x-clip">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectNavTab}
        activeSubjectFilter={activeSubjectFilter}
        allowedSubjects={allowedSubjectsForTeacher}
        onChangeSubjectFilter={(subj) => {
          setActiveSubjectFilter(subj);
          setActiveDossierStudentId(null);
        }}
        language={settings.language}
        onChangeLanguage={handleLanguageChange}
        studentCount={students.length}
        testSessionCount={testSessionCount}
        t={t}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 bg-[#111A21]">
        {/* Dark Charcoal Persistent Top Bar (Desktop & Mobile) */}
        <header className="no-print sticky top-0 z-30 h-[60px] flex items-center justify-between gap-2 sm:gap-3 bg-[#111A21]/95 backdrop-blur-md px-3.5 sm:px-6 lg:px-10 text-white">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#18222B] text-white hover:bg-[#22303C] active:scale-95 transition"
              aria-label="Open menu"
            >
              <Menu className="h-4.5 w-4.5" />
            </button>
            <div className="flex md:hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00D09C] text-[#0B1F1A]">
              <BookOpenCheck className="h-4 w-4 stroke-[2.2]" />
            </div>
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  activeDossierStudent
                    ? SECTION_THEMES.students.dot
                    : SECTION_THEMES[activeTab].dot
                }`}
              />
              <span className="truncate text-sm sm:text-base font-extrabold tracking-tight text-white">
                {activeDossierStudent
                  ? activeDossierStudent.fullName
                  : t.nav[activeTab]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Discreet Persistence & PC Auto-Save Status Indicator */}
            {pcAutoSave.status === 'saving' ? (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#00D09C]/30 bg-[#18222B] px-3 py-1.5 text-[11px] font-bold text-[#00D09C] transition"
                title={pcAutoSave.fileName || undefined}
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span className="hidden sm:inline">{t.settings.pcFileSavingShort}</span>
              </button>
            ) : pcAutoSave.status === 'saved' || pcAutoSave.status === 'linked-idle' ? (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-all ${
                  pcSavedPulse
                    ? 'border-[#00D09C] bg-[#00D09C]/20 text-[#00D09C] ring-2 ring-[#00D09C]/30'
                    : 'border-white/10 bg-[#18222B] text-slate-200 hover:border-[#00D09C]/40 hover:text-white'
                }`}
                title={
                  pcAutoSave.fileName
                    ? `${t.settings.pcFileSavedShort}: ${pcAutoSave.fileName}`
                    : t.settings.pcFileSavedShort
                }
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[#00D09C] shrink-0" />
                <span className="hidden sm:inline">{t.settings.pcFileSavedShort}</span>
              </button>
            ) : pcAutoSave.status === 'needs-permission' ? (
              <button
                type="button"
                onClick={handleReauthorizeOrSavePcFile}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/25 transition"
                title={pcAutoSave.fileName || undefined}
              >
                <HardDrive className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span className="hidden sm:inline">{t.settings.pcFileNeedsPermShort}</span>
              </button>
            ) : pcAutoSave.status === 'error' ? (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E55353]/40 bg-[#E55353]/20 px-3 py-1.5 text-[11px] font-bold text-[#FF8C8C] hover:bg-[#E55353]/30 transition"
                title={pcAutoSave.lastError || t.toasts.pcFileError}
              >
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">PC !</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#18222B] px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-[#00D09C]/40 hover:text-white transition"
                title={
                  storageMode === 'firestore'
                    ? t.auth.cloudSyncedShort
                    : t.settings.pcFileUnlinkedHint
                }
              >
                {storageMode === 'firestore' ? (
                  <>
                    <Cloud className="h-3.5 w-3.5 text-[#00D09C] shrink-0" />
                    <span>Firestore</span>
                  </>
                ) : (
                  <>
                    <Database className="h-3.5 w-3.5 text-[#00D09C] shrink-0" />
                    <span>IndexedDB</span>
                  </>
                )}
              </button>
            )}

            {/* Pending Evaluation Emails & Completed Batches Bell Popover */}
            <PendingEmailsBellPopover
              groups={groups}
              students={students}
              savedTests={savedTests}
              pendingBatches={pendingBatches}
              teacherEmail={authUser.email}
              lang={lang}
              t={t}
              onMarkEvaluationEmailSent={handleMarkEvaluationEmailSent}
              onDismissEmailNotifications={handleDismissPendingEmailNotifications}
              onOpenTestInHistory={(session) => {
                setActiveDossierStudentId(null);
                setActiveTab('history');
                setHistoryFocusTarget({
                  groupId: session.groupId,
                  type: session.type,
                  sessionKey: session.key,
                  nonce: Date.now(),
                });
              }}
              onOpenCompletedBatch={handleOpenCompletedBatch}
              onDismissCompletedBatch={(jobId) =>
                setPendingBatches((prev) =>
                  prev.map((item) => (item.id === jobId ? { ...item, acknowledged: true } : item))
                )
              }
              onNotify={pushToast}
            />

            {/* Instant Interface Language Switcher (EU / ES) */}
            <div
              className="inline-flex items-center rounded-full border border-white/10 bg-[#18222B] p-0.5"
              role="group"
              aria-label={t.sidebar.language}
            >
              <Globe className="ml-2 mr-1 h-3.5 w-3.5 text-slate-400 hidden sm:block" />
              <button
                type="button"
                onClick={() => handleLanguageChange('eu')}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-all ${
                  lang === 'eu'
                    ? 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                EU
              </button>
              <button
                type="button"
                onClick={() => handleLanguageChange('es')}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-all ${
                  lang === 'es'
                    ? 'bg-[#00D09C] text-[#0B1F1A] shadow-2xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                ES
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#18222B] px-3 py-1.5 text-xs font-semibold text-white hover:border-[#00D09C]/40 hover:bg-[#22303C] transition"
              aria-label={t.sidebar.settings}
              title={t.sidebar.settings}
            >
              <Settings className="h-3.5 w-3.5 text-[#00D09C]" />
              <span className="hidden md:inline">{t.sidebar.settings}</span>
            </button>
          </div>
        </header>

        {/* Rounded-Top Clean Light Workspace Sheet */}
        <div className="flex-1 rounded-t-[28px] bg-[#F4F6F8] min-h-0">
          <main className="px-3.5 pt-5 pb-24 sm:px-6 sm:pt-6 md:pb-8 lg:px-10 lg:py-8 max-w-7xl w-full mx-auto">
          {activeDossierStudent ? (
            <StudentDossierView
              student={activeDossierStudent}
              group={groups.find((g) => g.id === activeDossierStudent.groupId)}
              savedRubrics={rubrics}
              settings={settings}
              teacherEmail={authUser.email}
              activeSubjectFilter={dossierInitialSubject || activeSubjectFilter}
              lang={lang}
              t={t}
              onBack={() => {
                setActiveDossierStudentId(null);
                setDossierInitialSubject(null);
              }}
              onEditStudent={(st) => setDossierEditStudentModal(st)}
              onGoToEvaluate={handleGoToEvaluate}
              onUpdateEvaluation={handleUpdateEvaluation}
              onDeleteEvaluation={handleDeleteEvaluation}
              onNotify={pushToast}
            />
          ) : (
            <>
              {activeTab === 'students' && (
                <StudentsModule
                  groups={groups}
                  students={students}
                  teacherEmail={authUser.email}
                  activeSubjectFilter={activeSubjectFilter}
                  lang={lang}
                  t={t}
                  onAddGroup={handleAddGroup}
                  onUpdateGroup={handleUpdateGroup}
                  onDeleteGroup={handleDeleteGroup}
                  onAddStudent={handleAddStudent}
                  onUpdateStudent={handleUpdateStudent}
                  onDeleteStudent={handleDeleteStudent}
                  onImportStudents={handleImportStudents}
                  onLoadSampleClassroom={handleLoadSampleClassroom}
                  onOpenStudentDossier={(studentId: string, subject?: SubjectId) => {
                    setDossierInitialSubject(subject || null);
                    setActiveDossierStudentId(studentId);
                  }}
                />
              )}

              {activeTab === 'rubrics' && (
                <RubricsModule
                  savedRubrics={rubrics}
                  settings={settings}
                  teacherEmail={authUser.email}
                  allowedSubjects={allowedSubjectsForTeacher}
                  activeSubjectFilter={activeSubjectFilter}
                  lang={lang}
                  t={t}
                  onSaveRubric={handleSaveRubric}
                  onDeleteRubric={handleDeleteRubric}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onNotify={pushToast}
                />
              )}

              {activeTab === 'evaluate' && (
                <EvaluateModule
                  students={students}
                  groups={groups}
                  savedRubrics={rubrics}
                  preselectedStudentId={preselectedStudentId}
                  settings={settings}
                  teacherEmail={authUser.email}
                  activeSubjectFilter={activeSubjectFilter}
                  lang={lang}
                  t={t}
                  onSaveEvaluation={handleSaveEvaluation}
                  onSaveBatchEvaluations={handleSaveBatchEvaluations}
                  onCreatePendingBatchJob={handleCreatePendingBatchJob}
                  onSaveTestWithoutWork={handleSaveTestWithoutWork}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onGoToStudents={() => handleSelectNavTab('reports')}
                  onGoToRubrics={() => handleSelectNavTab('rubrics')}
                  onNotify={pushToast}
                />
              )}

              {activeTab === 'history' && (
                <TestHistoryModule
                  groups={groups}
                  students={students}
                  savedTests={savedTests}
                  savedRubrics={rubrics}
                  pendingBatches={pendingBatches}
                  checkingBatchIds={checkingBatchIds}
                  settings={settings}
                  teacherEmail={authUser.email}
                  activeSubjectFilter={activeSubjectFilter}
                  focusTarget={historyFocusTarget}
                  lang={lang}
                  t={t}
                  onSaveEvaluation={handleSaveEvaluation}
                  onSaveBatchEvaluations={handleSaveBatchEvaluations}
                  onCheckBatchJob={(jobId) => void handleCheckBatchJob(jobId, true)}
                  onDeletePendingBatchJob={handleDeletePendingBatchJob}
                  onUpdateEvaluation={handleUpdateEvaluation}
                  onEditStudent={(st) => setDossierEditStudentModal(st)}
                  onUpdateTestSession={handleUpdateTestSession}
                  onUpdateTestSessionImages={handleUpdateTestSessionImages}
                  onDeleteTestSession={handleDeleteTestSession}
                  onDeleteSingleEvaluation={handleDeleteEvaluation}
                  onMarkEvaluationEmailSent={handleMarkEvaluationEmailSent}
                  onGoToEvaluate={() => handleSelectNavTab('evaluate')}
                  onOpenSettings={() => setSettingsOpen(true)}
                  onNotify={pushToast}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsModule
                  groups={groups}
                  students={students}
                  teacherEmail={authUser.email}
                  activeSubjectFilter={activeSubjectFilter}
                  lang={lang}
                  t={t}
                  onOpenStudentDossier={(studentId: string, subject?: SubjectId) => {
                    setDossierInitialSubject(subject || null);
                    setActiveDossierStudentId(studentId);
                  }}
                  onNotify={pushToast}
                />
              )}
            </>
          )}
          </main>
        </div>
      </div>

      {/* Edit student modal when triggered from Full-Screen Dossier */}
      <StudentFormModal
        open={Boolean(dossierEditStudentModal)}
        editingStudent={dossierEditStudentModal}
        groups={groups}
        defaultGroupId={dossierEditStudentModal?.groupId || groups[0]?.id || ''}
        lang={lang}
        onClose={() => setDossierEditStudentModal(null)}
        onSave={(data) => {
          if (dossierEditStudentModal) {
            handleUpdateStudent(dossierEditStudentModal.id, data);
          }
        }}
        t={t}
      />

      {/* Global Modals */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        storageMode={storageMode}
        workspaceState={{ groups, students, rubrics, savedTests, pendingBatches }}
        pcAutoSave={pcAutoSave}
        authUserEmail={authUser.email}
        groupCount={groups.length}
        studentCount={students.length}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onLinkPcMasterFile={handleLinkPcMasterFile}
        onReauthorizeOrSavePcFile={handleReauthorizeOrSavePcFile}
        onUnlinkPcMasterFile={handleUnlinkPcMasterFile}
        onSignOut={handleSignOut}
        t={t}
      />

      <BackupModal
        open={backupOpen}
        groupCount={groups.length}
        studentCount={students.length}
        onClose={() => setBackupOpen(false)}
        onExport={handleExportBackup}
        onImport={handleImportBackup}
        t={t}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
      />
    </div>
  );
}

export default App;
