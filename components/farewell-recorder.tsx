'use client';

import { Mic, Square, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

const MAX_SECONDS = 20;

// Grava o áudio de despedida na hora da eliminação (até 20 s). Mostra prévia para ouvir antes de confirmar.
export function FarewellRecorder({ value, onChange, disabled }: { value: Blob | null; onChange: (blob: Blob | null) => void; disabled?: boolean }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const preview = value ? URL.createObjectURL(value) : null;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => { recorder.current?.stream.getTracks().forEach((t) => t.stop()); if (timer.current) window.clearInterval(timer.current); }, []);

  async function start() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('Este navegador não grava áudio.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Chrome/Android gravam webm; iPhone (Safari) grava mp4.
      const mimeType = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) window.clearInterval(timer.current);
        setRecording(false);
        if (chunks.length) onChange(new Blob(chunks, { type: (rec.mimeType || mimeType || 'audio/webm').split(';')[0] }));
      };
      recorder.current = rec;
      rec.start();
      setRecording(true); setSeconds(0);
      const startedAt = Date.now();
      timer.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - startedAt) / 1000);
        setSeconds(s);
        if (s >= MAX_SECONDS && rec.state === 'recording') rec.stop();
      }, 250);
    } catch { setError('Não foi possível usar o microfone. Libere a permissão e tente de novo.'); }
  }

  function stop() { if (recorder.current?.state === 'recording') recorder.current.stop(); }

  return (
    <div className="mt-3">
      {recording ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-2 text-sm font-semibold text-[#e5a0a0]"><span className="size-2.5 animate-pulse rounded-full bg-[#e05555]" /> Gravando… {seconds}s / {MAX_SECONDS}s</span>
          <Button type="button" onClick={stop} className="h-9 bg-[#e5a0a0] px-3 font-bold text-[#2b0f0f] hover:bg-[#f0b5b5]"><Square className="size-4" /> Parar</Button>
        </div>
      ) : value && preview ? (
        <div className="flex flex-wrap items-center gap-2">
          <audio controls src={preview} className="h-10 max-w-full" />
          <Button type="button" disabled={disabled} onClick={() => onChange(null)} variant="ghost" className="h-9 px-3 text-[#8da79e] hover:bg-white/5 hover:text-white"><Trash2 className="size-4" /> Apagar</Button>
        </div>
      ) : (
        <Button type="button" disabled={disabled} onClick={() => void start()} variant="outline" className="h-9 border-[#d88383]/30 bg-[#d88383]/8 px-3 text-[#e5a0a0] hover:bg-[#d88383]/15"><Mic className="size-4" /> Gravar áudio de despedida</Button>
      )}
      {error && <p className="mt-2 text-xs text-[#e5a0a0]">{error}</p>}
      {!recording && !value && <p className="mt-1 text-[11px] text-[#8da79e]">Opcional · até {MAX_SECONDS} segundos · toca no painel da TV.</p>}
    </div>
  );
}

// Envia o áudio gravado e devolve o caminho salvo (ou null, se não houver áudio).
export async function uploadFarewell(blob: Blob | null): Promise<string | null> {
  if (!blob) return null;
  const form = new FormData();
  const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', new File([blob], `despedida.${ext}`, { type: blob.type }));
  const response = await fetch('/api/farewell-audio', { method: 'POST', body: form });
  const data = await response.json() as { path?: string; error?: string };
  if (!response.ok || !data.path) throw new Error(data.error || 'Não foi possível enviar o áudio.');
  return data.path;
}
