'use client';

// Som do painel no celular.
// - Um único AudioContext, liberado no toque em "Ativar som". Criar um áudio novo a cada nível
//   (como antes) só funciona uma vez no celular: o navegador bloqueia som que não vem de um toque.
// - Os arquivos são baixados e decodificados uma vez e tocados pelo Web Audio, que não "rouba" o
//   áudio de outros apps no Android como o <audio> faz.
// - No iPhone (Safari 16.4+), a sessão de áudio "transient" só abaixa o Spotify durante o alerta
//   e deixa ele voltar a tocar sozinho depois.

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

let context: AudioContext | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

function setTransientSession() {
  try {
    const session = (navigator as AudioSessionNavigator).audioSession;
    if (session) session.type = 'transient';
  } catch { /* navegador sem Audio Session API */ }
}

function getContext() {
  if (typeof window === 'undefined') return null;
  if (!context) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
  }
  return context;
}

// Chamar dentro do toque do usuário ("Ativar som").
export async function unlockSound() {
  setTransientSession();
  const ctx = getContext();
  if (!ctx) return false;
  try {
    await ctx.resume();
    // Toca um silêncio curtíssimo: no iPhone é isso que libera o áudio de vez.
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 1, 22050);
    source.connect(ctx.destination);
    source.start(0);
  } catch { return false; }
  return ctx.state === 'running';
}

export function soundReady() {
  return context?.state === 'running';
}

async function ready() {
  const ctx = getContext();
  if (!ctx) return null;
  setTransientSession();
  // O celular suspende o áudio em ligações, troca de app etc.: retoma antes de cada som.
  if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* segue */ } }
  return ctx.state === 'running' ? ctx : null;
}

export function preloadSound(url: string) {
  const ctx = getContext();
  if (!ctx || buffers.has(url)) return buffers.get(url) ?? Promise.resolve(null);
  const promise = fetch(url).then((r) => r.ok ? r.arrayBuffer() : Promise.reject(new Error('áudio'))).then((data) => ctx.decodeAudioData(data)).catch(() => null);
  buffers.set(url, promise);
  return promise;
}

// Toca um arquivo; devolve false se não conseguiu (para cair no bipe).
export async function playSound(url: string, volume = 1) {
  const ctx = await ready();
  if (!ctx) return false;
  const buffer = await preloadSound(url);
  if (!buffer) return false;
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = volume;
  source.buffer = buffer;
  source.connect(gain); gain.connect(ctx.destination);
  source.start();
  return true;
}

// Sequência de notas (carrilhão do intervalo e bipe de reserva).
export async function playTones(notes: { frequency: number; at: number; length: number; volume: number; type?: OscillatorType }[]) {
  const ctx = await ready();
  if (!ctx) return;
  for (const note of notes) {
    const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
    oscillator.type = note.type ?? 'sine'; oscillator.frequency.value = note.frequency;
    oscillator.connect(gain); gain.connect(ctx.destination);
    const startAt = ctx.currentTime + note.at;
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(note.volume, startAt + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + note.length);
    oscillator.start(startAt); oscillator.stop(startAt + note.length + 0.05);
  }
}

// Mantém a tela acesa com o painel aberto (o relógio e o som param quando a tela apaga).
let wakeLock: { release: () => Promise<void> } | null = null;
export async function keepScreenOn() {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock || document.visibilityState !== 'visible') return false;
    wakeLock = await nav.wakeLock.request('screen');
    return true;
  } catch { return false; }
}
export function releaseScreen() { void wakeLock?.release().catch(() => undefined); wakeLock = null; }
