import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Mic, Play, RotateCcw, Trash2 } from 'lucide-react';

type RecorderStatus =
  | 'IDLE'
  | 'REQUESTING_PERMISSION'
  | 'RECORDING'
  | 'STOPPING'
  | 'PROCESSING'
  | 'RECORDED'
  | 'ERROR'
  | 'UNSUPPORTED';

interface ReadAloudItemAnswer {
  completed: boolean;
  transcript?: string;
  recordingDurationMs?: number;
  recognitionLanguage?: string;
  recognitionSupported?: boolean;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface CaptureCleanupOptions {
  revokeRecordingUrl?: boolean;
  resetState?: boolean;
  preserveRecognition?: boolean;
}

interface ReadAloudRecorderProps {
  questionId: number;
  language: string;
  existingAnswer?: ReadAloudItemAnswer | null;
  disabled?: boolean;
  onAnswerChange: (answer: ReadAloudItemAnswer) => void;
  onRecordingStateChange?: (recording: boolean) => void;
}

const formatDuration = (milliseconds: number) => {
  const totalSeconds = Math.floor(milliseconds / 1000);
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
};

const getMicrophoneError = (error: unknown) => {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Bạn chưa cấp quyền sử dụng micro. Hãy cho phép micro trong cài đặt trình duyệt.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Không tìm thấy micro trên thiết bị.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Micro đang được ứng dụng khác sử dụng. Hãy đóng ứng dụng đó hoặc chọn thiết bị khác.';
  }
  return 'Không thể khởi động micro. Hãy kiểm tra quyền truy cập và thử lại.';
};

export const ReadAloudRecorder: React.FC<ReadAloudRecorderProps> = ({
  questionId,
  language,
  existingAnswer,
  disabled = false,
  onAnswerChange,
  onRecordingStateChange,
}) => {
  const [status, setStatus] = useState<RecorderStatus>('IDLE');
  const [errorMessage, setErrorMessage] = useState('');
  const [recognitionMessage, setRecognitionMessage] = useState('');
  const [recognitionSupported, setRecognitionSupported] = useState(false);
  const [savedTranscript, setSavedTranscript] = useState(existingAnswer?.transcript || '');
  const [draftTranscript, setDraftTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [durationMs, setDurationMs] = useState(0);
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionStateRef = useRef('idle');
  const recognitionPendingRef = useRef(false);
  const recognitionEndedRef = useRef(true);
  const mediaStoppedRef = useRef(false);
  const captureSessionIdRef = useRef(0);
  const captureActiveRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const chunksRef = useRef<Blob[]>([]);
  const recordingStartedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const recognitionTimerRef = useRef<number | null>(null);
  const recorderStopTimerRef = useRef<number | null>(null);
  const recordingUrlRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastTrackStatesRef = useRef<string[]>([]);
  const mountedRef = useRef(false);
  const statusRef = useRef<RecorderStatus>('IDLE');
  const stopRecordingRef = useRef<() => void>(() => undefined);
  const onRecordingStateChangeRef = useRef(onRecordingStateChange);
  onRecordingStateChangeRef.current = onRecordingStateChange;

  const setRecorderStatus = (nextStatus: RecorderStatus) => {
    statusRef.current = nextStatus;
    if (mountedRef.current) setStatus(nextStatus);
  };

  const reportCaptureDiagnostics = () => {
    if ((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV !== true) return;
    const stream = streamRef.current;
    console.debug('[ReadAloudRecorder] capture resources', {
      uiState: statusRef.current,
      hasStream: Boolean(stream),
      activeTrackCount: (stream?.getTracks().map((track) => track.readyState) ?? lastTrackStatesRef.current)
        .filter((state) => state === 'live').length,
      recorderState: mediaRecorderRef.current?.state ?? 'none',
      recognitionState: recognitionStateRef.current,
      audioContextState: null,
    });
  };

  const notifyCaptureState = (active: boolean) => {
    onRecordingStateChangeRef.current?.(active);
    window.dispatchEvent(new CustomEvent('practice-recorder-state', { detail: { active } }));
  };

  const cleanupCapture = useCallback((options: CaptureCleanupOptions = {}) => {
    const preserveRecognition = options.preserveRecognition === true;
    if (!preserveRecognition) captureSessionIdRef.current += 1;

    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionTimerRef.current !== null) {
      window.clearTimeout(recognitionTimerRef.current);
      recognitionTimerRef.current = null;
    }
    if (recorderStopTimerRef.current !== null) {
      window.clearTimeout(recorderStopTimerRef.current);
      recorderStopTimerRef.current = null;
    }

    if (!preserveRecognition) {
      const recognition = recognitionRef.current;
      if (recognition) {
        recognition.onstart = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        try {
          recognition.abort();
        } catch {
          recognitionStateRef.current = 'ended';
        }
      }
      recognitionRef.current = null;
      recognitionPendingRef.current = false;
      recognitionEndedRef.current = true;
      recognitionStateRef.current = 'ended';
    }

    const recorder = mediaRecorderRef.current;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onerror = null;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          recorder.stream.getTracks().forEach((track) => track.stop());
        }
      }
    }
    mediaRecorderRef.current = null;

    const stream = streamRef.current;
    if (stream) {
      const tracks = stream.getTracks();
      tracks.forEach((track) => {
        try {
          track.stop();
        } catch {
          return;
        }
      });
      lastTrackStatesRef.current = tracks.map((track) => track.readyState);
    }
    streamRef.current = null;
    captureActiveRef.current = false;
    if (!preserveRecognition) {
      stopRequestedRef.current = false;
      notifyCaptureState(false);
    }

    if (options.revokeRecordingUrl) {
      audioRef.current?.pause();
      if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = null;
      if (mountedRef.current) setRecordingUrl(null);
    }
    chunksRef.current = [];
    if (options.resetState) setRecorderStatus('IDLE');
    reportCaptureDiagnostics();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const handlePageExit = () => cleanupCapture({ revokeRecordingUrl: true, resetState: true });
    const handlePracticeExit = () =>
      cleanupCapture({ revokeRecordingUrl: true, resetState: true });
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'hidden') return;
      if (statusRef.current === 'RECORDING') {
        stopRecordingRef.current();
      } else if (statusRef.current === 'REQUESTING_PERMISSION') {
        cleanupCapture({ resetState: true });
      } else if (statusRef.current === 'STOPPING') {
        const recordingAvailable = mediaStoppedRef.current;
        cleanupCapture();
        if (recordingAvailable) {
          setRecognitionMessage('Nhận dạng đã dừng khi chuyển khỏi trang. Bạn vẫn có thể nghe lại bản ghi.');
          setRecorderStatus('RECORDED');
        } else {
          setErrorMessage('Ghi âm đã dừng khi chuyển khỏi trang. Hãy thử ghi lại.');
          setRecorderStatus('ERROR');
        }
      }
    };

    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);
    window.addEventListener('practice-exercise-exit', handlePracticeExit);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
      window.removeEventListener('practice-exercise-exit', handlePracticeExit);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cleanupCapture({ revokeRecordingUrl: true });
    };
  }, [questionId, cleanupCapture]);

  useEffect(() => {
    setSavedTranscript(existingAnswer?.transcript || '');
  }, [existingAnswer?.transcript]);

  const finishIfReady = (sessionId: number) => {
    if (
      sessionId === captureSessionIdRef.current &&
      mediaStoppedRef.current &&
      (!recognitionPendingRef.current || recognitionEndedRef.current)
    ) {
      cleanupCapture();
      setRecorderStatus('RECORDED');
    }
  };

  const armRecognitionTimeout = (sessionId: number) => {
    if (recognitionTimerRef.current !== null) {
      window.clearTimeout(recognitionTimerRef.current);
    }
    recognitionTimerRef.current = window.setTimeout(() => {
      recognitionTimerRef.current = null;
      if (sessionId !== captureSessionIdRef.current || !recognitionPendingRef.current) return;
      const recognition = recognitionRef.current;
      if (recognition) {
        recognition.onstart = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        try {
          recognition.abort();
        } catch {
          recognitionStateRef.current = 'ended';
        }
      }
      recognitionRef.current = null;
      recognitionPendingRef.current = false;
      recognitionEndedRef.current = true;
      recognitionStateRef.current = 'ended';
      if (mountedRef.current) {
        setRecognitionMessage('Nhận dạng đang chậm. Bạn vẫn có thể nghe lại hoặc ghi lại.');
      }
      finishIfReady(sessionId);
    }, 2500);
  };

  const stopRecording = () => {
    if (!captureActiveRef.current || stopRequestedRef.current) return;
    stopRequestedRef.current = true;
    setRecorderStatus('STOPPING');
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }

    const sessionId = captureSessionIdRef.current;
    const recognition = recognitionRef.current;
    if (recognition && recognitionPendingRef.current) {
      recognitionStateRef.current = 'stopping';
      try {
        recognition.stop();
      } catch {
        recognitionPendingRef.current = false;
        recognitionEndedRef.current = true;
        recognitionStateRef.current = 'ended';
        if (mountedRef.current) {
          setRecognitionMessage('Không thể hoàn tất nhận dạng. Bạn vẫn có thể nghe lại bản ghi.');
        }
      }
      if (recognitionPendingRef.current) armRecognitionTimeout(sessionId);
    }

    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      cleanupCapture();
      setErrorMessage('Không thể hoàn tất ghi âm. Hãy thử ghi lại.');
      setRecorderStatus('ERROR');
      return;
    }

    try {
      recorder.stop();
      recorderStopTimerRef.current = window.setTimeout(() => {
        recorderStopTimerRef.current = null;
        if (sessionId !== captureSessionIdRef.current || mediaStoppedRef.current) return;
        cleanupCapture();
        setErrorMessage('Không thể hoàn tất ghi âm. Hãy thử ghi lại.');
        setRecorderStatus('ERROR');
      }, 2500);
    } catch {
      cleanupCapture();
      setErrorMessage('Không thể hoàn tất ghi âm. Hãy thử ghi lại.');
      setRecorderStatus('ERROR');
    }
  };
  stopRecordingRef.current = stopRecording;

  const startRecording = async () => {
    if (disabled || captureActiveRef.current) return;
    cleanupCapture({ revokeRecordingUrl: true });
    const sessionId = ++captureSessionIdRef.current;
    captureActiveRef.current = true;
    stopRequestedRef.current = false;
    setErrorMessage('');
    setRecognitionMessage('');
    setRecognitionSupported(false);
    setDraftTranscript('');
    setInterimTranscript('');
    setDurationMs(0);
    if (recordingUrlRef.current) {
      URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = null;
      setRecordingUrl(null);
    }

    notifyCaptureState(true);
    window.dispatchEvent(new CustomEvent('practice-audio-play', { detail: { source: null } }));

    const isLocalhost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
    if (!window.isSecureContext && !isLocalhost) {
      setErrorMessage('Micro chỉ hoạt động trên HTTPS hoặc localhost.');
      cleanupCapture();
      setRecorderStatus('ERROR');
      return;
    }
    const mediaDevices = navigator.mediaDevices as
      | (MediaDevices & { getUserMedia?: unknown })
      | undefined;
    const getUserMedia = mediaDevices?.getUserMedia as
      | ((constraints: MediaStreamConstraints) => Promise<MediaStream>)
      | undefined;
    const MediaRecorderConstructor = Reflect.get(window, 'MediaRecorder') as
      | typeof MediaRecorder
      | undefined;
    const supportsRecording = Boolean(getUserMedia && MediaRecorderConstructor);
    if (!supportsRecording || !getUserMedia || !MediaRecorderConstructor) {
      setErrorMessage('Trình duyệt chưa hỗ trợ ghi âm.');
      cleanupCapture();
      setRecorderStatus('UNSUPPORTED');
      return;
    }

    setRecorderStatus('REQUESTING_PERMISSION');
    try {
      const stream = await getUserMedia.call(mediaDevices, { audio: true });
      if (
        !mountedRef.current ||
        sessionId !== captureSessionIdRef.current ||
        !captureActiveRef.current
      ) {
        const lateTracks = stream.getTracks();
        lateTracks.forEach((track) => track.stop());
        lastTrackStatesRef.current = lateTracks.map((track) => track.readyState);
        reportCaptureDiagnostics();
        return;
      }
      streamRef.current = stream;
      lastTrackStatesRef.current = stream.getTracks().map((track) => track.readyState);
      const preferredMimeType = 'audio/webm;codecs=opus';
      const recorderOptions = typeof MediaRecorderConstructor.isTypeSupported === 'function' &&
        MediaRecorderConstructor.isTypeSupported(preferredMimeType)
        ? { mimeType: preferredMimeType }
        : undefined;
      const recorder = new MediaRecorderConstructor(stream, recorderOptions);
      chunksRef.current = [];
      mediaStoppedRef.current = false;
      recognitionPendingRef.current = false;
      recognitionEndedRef.current = true;
      recognitionStateRef.current = 'idle';
      recorder.ondataavailable = (event) => {
        if (sessionId === captureSessionIdRef.current && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };
      recorder.onerror = () => {
        if (sessionId !== captureSessionIdRef.current) return;
        cleanupCapture();
        setErrorMessage('Không thể hoàn tất ghi âm. Hãy thử ghi lại.');
        setRecorderStatus('ERROR');
      };
      recorder.onstop = () => {
        if (sessionId !== captureSessionIdRef.current) return;
        mediaStoppedRef.current = true;
        const stoppedAt = Date.now();
        const duration = Math.min(60_000, Math.max(0, stoppedAt - recordingStartedAtRef.current));
        if (mountedRef.current) setDurationMs(duration);

        try {
          const recording = new Blob(chunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          if (recording.size > 0) {
            const nextUrl = URL.createObjectURL(recording);
            if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
            recordingUrlRef.current = nextUrl;
            if (mountedRef.current) setRecordingUrl(nextUrl);
          }
        } catch {
          if (mountedRef.current) {
            setRecognitionMessage('Không thể tạo tệp nghe lại trên trình duyệt này.');
          }
        }

        cleanupCapture({ preserveRecognition: true });
        if (recognitionPendingRef.current) armRecognitionTimeout(sessionId);
        finishIfReady(sessionId);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      recordingStartedAtRef.current = Date.now();
      setRecorderStatus('RECORDING');
      reportCaptureDiagnostics();
      timerRef.current = window.setInterval(() => {
        if (sessionId !== captureSessionIdRef.current || !captureActiveRef.current) return;
        const elapsed = Math.min(60_000, Date.now() - recordingStartedAtRef.current);
        setDurationMs(elapsed);
        if (elapsed >= 60_000) stopRecording();
      }, 250);

      const recognitionWindow = window as Window & {
        SpeechRecognition?: SpeechRecognitionConstructor;
        webkitSpeechRecognition?: SpeechRecognitionConstructor;
      };
      const Recognition =
        recognitionWindow.SpeechRecognition || recognitionWindow.webkitSpeechRecognition;
      if (!Recognition) {
        setRecognitionSupported(false);
        recognitionEndedRef.current = true;
        setRecognitionMessage(
          'Trình duyệt chưa hỗ trợ chuyển giọng nói thành văn bản. Bạn vẫn có thể ghi âm và nghe lại.'
        );
        return;
      }

      try {
        const recognition = new Recognition();
        setRecognitionSupported(true);
        recognition.lang = language || 'zh-CN';
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 3;
        recognitionPendingRef.current = true;
        recognitionEndedRef.current = false;
        recognitionStateRef.current = 'starting';
        recognition.onstart = () => {
          if (sessionId === captureSessionIdRef.current) {
            recognitionStateRef.current = 'running';
            reportCaptureDiagnostics();
          }
        };
        recognition.onresult = (event) => {
          if (sessionId !== captureSessionIdRef.current || !mountedRef.current) return;
          let finalText = '';
          let interimText = '';
          for (let index = event.resultIndex; index < event.results.length; index += 1) {
            const result = event.results[index];
            const text = result?.[0]?.transcript || '';
            if (result.isFinal) finalText += text;
            else interimText += text;
          }
          if (finalText && mountedRef.current) {
            setDraftTranscript((previous) => `${previous}${finalText}`.trim());
          }
          if (mountedRef.current) setInterimTranscript(interimText);
        };
        recognition.onerror = () => {
          if (sessionId !== captureSessionIdRef.current) return;
          recognitionPendingRef.current = false;
          recognitionEndedRef.current = true;
          recognitionStateRef.current = 'ended';
          if (recognitionTimerRef.current !== null) {
            window.clearTimeout(recognitionTimerRef.current);
            recognitionTimerRef.current = null;
          }
          recognition.onstart = null;
          recognition.onresult = null;
          recognition.onerror = null;
          recognition.onend = null;
          recognitionRef.current = null;
          try {
            recognition.abort();
          } catch {
            recognitionStateRef.current = 'ended';
          }
          if (mountedRef.current) {
            setRecognitionMessage('Không nhận dạng được giọng nói. Bạn vẫn có thể nghe lại hoặc tự đánh dấu đã luyện.');
          }
          stopRecordingRef.current();
        };
        recognition.onend = () => {
          if (sessionId !== captureSessionIdRef.current) return;
          recognitionEndedRef.current = true;
          recognitionPendingRef.current = false;
          recognitionStateRef.current = 'ended';
          if (recognitionTimerRef.current !== null) {
            window.clearTimeout(recognitionTimerRef.current);
            recognitionTimerRef.current = null;
          }
          recognition.onstart = null;
          recognition.onresult = null;
          recognition.onerror = null;
          recognition.onend = null;
          recognitionRef.current = null;
          reportCaptureDiagnostics();
          finishIfReady(sessionId);
        };
        recognitionRef.current = recognition;
        recognition.start();
      } catch {
        cleanupCapture();
        recognitionPendingRef.current = false;
        recognitionEndedRef.current = true;
        setRecognitionSupported(false);
        setErrorMessage('Không thể khởi động nhận dạng giọng nói. Hãy thử ghi âm lại.');
        setRecorderStatus('ERROR');
      }
    } catch (error) {
      if (sessionId !== captureSessionIdRef.current || !mountedRef.current) return;
      cleanupCapture();
      setErrorMessage(getMicrophoneError(error));
      setRecorderStatus('ERROR');
    }
  };

  const useTranscript = () => {
    const transcript = draftTranscript.trim();
    if (!transcript || disabled) return;
    onAnswerChange({
      completed: true,
      transcript,
      recordingDurationMs: durationMs,
      recognitionLanguage: language || 'zh-CN',
      recognitionSupported: true,
    });
    setSavedTranscript(transcript);
    setDraftTranscript('');
    setInterimTranscript('');
  };

  const markPracticed = () => {
    if (!recordingUrl || disabled) return;
    onAnswerChange({
      completed: true,
      recordingDurationMs: durationMs,
      ...(recognitionSupported ? { recognitionLanguage: language || 'zh-CN' } : {}),
      recognitionSupported,
    });
  };

  const deleteRecording = () => {
    cleanupCapture({ revokeRecordingUrl: true, resetState: true });
    setDraftTranscript('');
    setInterimTranscript('');
    setDurationMs(0);
  };

  return (
    <section className="w-full space-y-3 text-left" aria-labelledby={`read-aloud-recorder-${questionId}`}>
      <h4 id={`read-aloud-recorder-${questionId}`} className="text-sm font-bold text-slate-800 dark:text-slate-100">
        Ghi âm và tự luyện
      </h4>
      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        Hãy đọc nội dung phía trên. Nhận dạng giọng nói có thể gửi âm thanh tới dịch vụ do trình duyệt cung cấp. Âm thanh ghi chỉ lưu tạm trên thiết bị.
      </p>

      {status === 'IDLE' || status === 'ERROR' || status === 'UNSUPPORTED' ? (
        <div className="space-y-3">
          {errorMessage && (
            <p className="flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-xs leading-relaxed text-rose-800" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {errorMessage}
            </p>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={startRecording}
            aria-label="Bắt đầu ghi âm"
            aria-pressed={false}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C41E3A] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#A51730] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C41E3A]"
          >
            <Mic className="h-5 w-5" aria-hidden="true" />
            Bắt đầu nói
          </button>
        </div>
      ) : status === 'REQUESTING_PERMISSION' ? (
        <p className="min-h-[48px] content-center rounded-xl bg-amber-50 px-4 text-sm font-semibold text-amber-800" role="status" aria-live="polite">
          Đang yêu cầu quyền sử dụng micro...
        </p>
      ) : status === 'RECORDING' ? (
        <div className="space-y-3">
          <p className="flex min-h-[48px] items-center gap-2 rounded-xl bg-rose-50 px-4 text-sm font-semibold text-rose-800" role="status" aria-live="polite">
            <span className="h-3 w-3 animate-pulse rounded-full bg-rose-600" aria-hidden="true" />
            Đang ghi âm... {formatDuration(durationMs)}
          </p>
          {recognitionMessage && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900" role="status" aria-live="polite">
              {recognitionMessage}
            </p>
          )}
          <button
            type="button"
            onClick={stopRecording}
            aria-label="Dừng ghi âm"
            aria-pressed={true}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-slate-800 px-5 py-3 text-sm font-bold text-white transition hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800"
          >
            Dừng ghi âm
          </button>
        </div>
      ) : status === 'PROCESSING' || status === 'STOPPING' ? (
        <p className="min-h-[48px] content-center rounded-xl bg-slate-100 px-4 text-sm font-semibold text-slate-700" role="status" aria-live="polite">
          Đang dừng micro và xử lý bản ghi...
        </p>
      ) : (
        <div className="space-y-3">
          {recordingUrl && (
            <>
              <audio ref={audioRef} src={recordingUrl} controls className="w-full" aria-label="Nghe lại bản ghi" />
              <button
                type="button"
                onClick={() => audioRef.current?.play().catch(() => undefined)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:border-amber-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Nghe lại
              </button>
              <p className="text-xs text-slate-500">Thời lượng: {formatDuration(durationMs)}</p>
            </>
          )}

          {draftTranscript && (
            <div className="space-y-2">
              <label htmlFor={`read-aloud-transcript-${questionId}`} className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                Hệ thống nhận dạng được
              </label>
              <textarea
                id={`read-aloud-transcript-${questionId}`}
                value={draftTranscript}
                maxLength={500}
                onChange={(event) => setDraftTranscript(event.target.value)}
                disabled={disabled}
                className="min-h-20 w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500"
              />
              <p className="text-xs text-slate-500">Bạn có thể chỉnh lại nội dung nhận dạng trước khi lưu.</p>
              <button
                type="button"
                onClick={useTranscript}
                disabled={disabled}
                className="min-h-[48px] w-full rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                Dùng kết quả này
              </button>
            </div>
          )}

          {savedTranscript && (
            <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900" aria-live="polite">
              Hệ thống nhận dạng được (đã lưu): <strong>{savedTranscript}</strong>
            </p>
          )}

          {recognitionMessage && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900" role="status" aria-live="polite">
              {recognitionMessage}
            </p>
          )}
          {interimTranscript && (
            <p className="text-sm text-slate-500" aria-live="polite">
              Đang nhận dạng: {interimTranscript}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {recordingUrl && !draftTranscript && (
              <button
                type="button"
                onClick={markPracticed}
                disabled={disabled}
                className="min-h-[48px] w-full rounded-xl bg-emerald-700 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
              >
                Đánh dấu đã luyện
              </button>
            )}
            <button
              type="button"
              disabled={disabled}
              onClick={startRecording}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:border-amber-500 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Ghi lại
            </button>
            {recordingUrl && (
              <button
                type="button"
                onClick={deleteRecording}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Xóa bản ghi
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
