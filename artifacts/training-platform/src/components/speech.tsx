import { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2 } from "lucide-react";

// Built-in browser speech: read text aloud (blind, low-vision and dyslexic
// users) and speak instead of typing (motor and literacy needs). Browsers may
// supply remote speech services. Use localOnly for passages that must stay on
// the device. Buttons hide themselves where the required capability is absent.

function voiceFor(voices: SpeechSynthesisVoice[], lang: string, localOnly: boolean) {
  const available = localOnly ? voices.filter((voice) => voice.localService) : voices;
  return available.find((voice) => voice.lang === lang) ?? available.find((voice) => voice.lang.startsWith("en"));
}

export function ReadAloud({ text, label = "Listen", localOnly = false }: { text: string; label?: string; localOnly?: boolean }) {
  const [speaking, setSpeaking] = useState(false);
  const [localVoiceAvailable, setLocalVoiceAvailable] = useState(false);
  const [voice, setVoice] = useState<SpeechSynthesisVoice>();
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    const update = () => {
      const lang = document.documentElement.lang || navigator.language || "en-ZA";
      const local = synth.getVoices().filter(candidate => candidate.localService);
      setVoice(local.find(candidate => candidate.lang === lang)
        ?? local.find(candidate => candidate.lang.split("-")[0] === lang.split("-")[0]));
    };
    update();
    synth.addEventListener("voiceschanged", update);
    return () => {
      synth.removeEventListener("voiceschanged", update);
      synth.cancel();
    };
  }, []);
  if (!voice || !text.trim()) return null;
  function toggle() {
    if (!voice?.localService) return;
    const synth = window.speechSynthesis;
    if (speaking) { synth.cancel(); setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(text.slice(0, 6000));
    u.lang = voice.lang;
    u.voice = voice;
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    synth.cancel(); synth.speak(u); setSpeaking(true);
  }
  return <button type="button" onClick={toggle} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs" aria-pressed={speaking}>
    {speaking ? <Square size={12} aria-hidden /> : <Volume2 size={12} aria-hidden />}{speaking ? "Stop reading" : label}
  </button>;
}

type Recognition = { processLocally?: boolean; lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

export function VoiceInput({ onText, label = "Speak" }: { onText: (text: string) => void; label?: string }) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const Ctor = typeof window !== "undefined" ? ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition) : undefined;
  useEffect(() => () => rec.current?.stop(), []);
  if (!Ctor || !("processLocally" in Ctor.prototype)) return null;
  function toggle() {
    if (listening) { rec.current?.stop(); return; }
    const r: Recognition = new Ctor();
    r.processLocally = true;
    setError(false);
    r.lang = document.documentElement.lang || navigator.language || "en-ZA";
    r.interimResults = false; r.continuous = false;
    r.onresult = (e: any) => { const t = Array.from(e.results as ArrayLike<any>).map((x: any) => x[0]?.transcript ?? "").join(" ").trim(); if (t) onText(t); };
    r.onend = () => setListening(false);
    r.onerror = () => { setListening(false); setError(true); };
    rec.current = r;
    try { r.start(); setListening(true); } catch { setError(true); }
  }
  return <span><button type="button" onClick={toggle} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs" aria-pressed={listening}>
    {listening ? <Square size={12} aria-hidden /> : <Mic size={12} aria-hidden />}{listening ? "Stop listening" : label}
  </button>{error && <span role="status" className="block text-xs">On-device dictation is unavailable. You can type your message.</span>}</span>;
}
