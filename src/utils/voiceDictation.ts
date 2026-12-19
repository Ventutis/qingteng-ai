// Web Speech is not present in every browser (or in TypeScript's DOM declarations).
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type RecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechWindow = { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };

export function getSpeechRecognition(): RecognitionConstructor | undefined {
  if (typeof window === 'undefined') return undefined;
  const browser = window as unknown as SpeechWindow;
  return browser.SpeechRecognition || browser.webkitSpeechRecognition;
}

/** One bounded session. Detaching handlers prevents stale results reaching another report. */
export function startVoiceDictation(Recognition: RecognitionConstructor, {
  initialText, onText, onStopping, onEnd, onError,
}: {
  initialText: string;
  onText: (text: string) => void;
  onStopping: () => void;
  onEnd: () => void;
  onError: (message: string) => void;
}) {
  const recognition = new Recognition();
  recognition.lang = 'zh-CN';
  recognition.continuous = true;
  recognition.interimResults = true;
  let finished = false;
  let stopping = false;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let stopTimeout: ReturnType<typeof setTimeout> | undefined;

  function finish(notify = true) {
    if (finished) return;
    finished = true;
    clearTimeout(deadline);
    clearTimeout(stopTimeout);
    recognition.onresult = recognition.onerror = recognition.onend = null;
    try { recognition.abort(); } catch { /* Already ended or permission denied. */ }
    if (notify) onEnd();
  }

  function stop() {
    if (finished || stopping) return;
    stopping = true;
    clearTimeout(deadline);
    onStopping();
    // Allow final recognition results to arrive, but never leave the UI stuck.
    stopTimeout = setTimeout(() => finish(), 1000);
    try { recognition.stop(); } catch { finish(); }
  }

  recognition.onresult = (event) => {
    if (finished) return;
    // Results are cumulative within a session: replace interim text, never append it twice.
    const dictated = Array.from(event.results, (result) => result[0]?.transcript || '').join('');
    onText(initialText + (initialText && dictated && !/\s$/.test(initialText) ? '\n' : '') + dictated);
  };
  recognition.onerror = (event) => {
    if (finished) return;
    onError(event.error === 'not-allowed' || event.error === 'service-not-allowed'
      ? '麦克风权限未开启，可允许访问后重试，或直接输入课堂观察。'
      : event.error === 'no-speech'
        ? '暂未听到语音，请重试或直接输入课堂观察。'
        : '语音录入暂时不可用，已保留文字，可直接编辑或稍后重试。');
    finish();
  };
  recognition.onend = () => finish();
  deadline = setTimeout(stop, 30_000);
  try { recognition.start(); } catch (error) {
    finish();
    throw error;
  }
  return { stop, cancel: () => finish(false) };
}
