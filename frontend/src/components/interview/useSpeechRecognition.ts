import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Голосовой ввод через Web Speech API браузера: бесплатно, без отправки звука на наш сервер.
 * Работает в Chrome, Edge и Safari; в Firefox API нет. Chrome распознаёт речь на серверах Google.
 */

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;

const getCtor = (): RecognitionCtor | undefined => {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export const speechErrorMessage = (code: string): string | null => {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Браузер не дал доступ к микрофону. Разрешите микрофон для этого сайта и попробуйте снова.';
    case 'no-speech':
      return 'Речь не слышна. Говорите ближе к микрофону и попробуйте ещё раз.';
    case 'audio-capture':
      return 'Микрофон не найден. Подключите его и попробуйте снова.';
    case 'network':
      return 'Распознавание речи недоступно: браузер не смог связаться со своим сервисом.';
    default:
      return 'Не удалось распознать речь. Попробуйте ещё раз.';
  }
};

/** Добавляет надиктованный фрагмент к уже написанному тексту через пробел. */
export const appendDictation = (current: string, fragment: string): string => {
  const text = fragment.trim();
  if (!text) return current;
  if (!current.trim()) return text.charAt(0).toUpperCase() + text.slice(1);
  return /\s$/.test(current) ? current + text : `${current} ${text}`;
};

export const useSpeechRecognition = (onFinal: (text: string) => void, lang = 'ru-RU') => {
  const [supported] = useState(() => Boolean(getCtor()));
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const onFinalRef = useRef(onFinal);

  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const stop = useCallback(() => recRef.current?.stop(), []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor || recRef.current) return;
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let final = '';
      let pending = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        if (result.isFinal) final += result[0].transcript;
        else pending += result[0].transcript;
      }
      if (final.trim()) onFinalRef.current(final);
      setInterim(pending);
    };
    rec.onerror = (e) => setError(speechErrorMessage(e.error));
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      setInterim('');
    };
    setError(null);
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      recRef.current = null;
      setError(speechErrorMessage('unknown'));
    }
  }, [lang]);

  // Уход со страницы или смена вопроса: микрофон не должен оставаться включённым
  useEffect(() => () => recRef.current?.abort(), []);

  return { supported, listening, interim, error, start, stop };
};
