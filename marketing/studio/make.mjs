#!/usr/bin/env node
// Dabbir studio: script JSON -> Najdi voiceover (ElevenLabs) -> vertical video with Arabic captions
// (ffmpeg) -> a DRAFT in marketing/queue/. Nothing here approves or posts anything.
//
//   node marketing/studio/make.mjs v10            # one video
//   node marketing/studio/make.mjs all            # every script
// Env: ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID (without them: silent preview for checking layout).
// Clips: list image/video paths in the script's "clips" (relative to marketing/). Higgsfield b-roll and
// real app screen recordings go there. With no clips, a branded night background is used.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const M = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(M, 'media'), TMP = join(M, 'studio', '.work');
const FONT_DIR = join(M, 'studio', 'fonts');
const LOGO = join(M, 'brand', 'dabbir-endcard-logo.png'); // rounded, transparent corners
const W = 1080, H = 1920, END = 2.5;
const NIGHT = '0f1a3c', SAND = 'f2e6cc', SAF = 'f5a524';

const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const dur = f => parseFloat(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]));

export async function voice(text, out) {
  const key = process.env.ELEVENLABS_API_KEY, id = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !id) {
    const secs = Math.max(8, text.length * 0.075); // rough Najdi speaking pace
    sh('ffmpeg', ['-y', '-f', 'lavfi', '-i', `anullsrc=r=44100:cl=mono`, '-t', secs.toFixed(2), '-q:a', '9', out]);
    return { silent: true };
  }
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_128`, {
    method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.2 } }),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 200)}`);
  writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  return { silent: false };
}

// Higgsfield b-roll (pay-per-use API, no subscription). Model path comes from the Higgsfield console,
// e.g. a Kling or Seedance image/text-to-video model; extra request fields go in HIGGSFIELD_EXTRA (JSON).
export async function broll(shot, out, f = fetch) {
  const id = process.env.HF_API_KEY_ID, secret = process.env.HF_API_KEY_SECRET, model = process.env.HIGGSFIELD_MODEL;
  if (!id || !secret || !model) return false;
  const auth = { Authorization: `Key ${id}:${secret}`, 'Content-Type': 'application/json' };
  const body = { prompt: shot.prompt, ...(shot.image_url ? { image_url: shot.image_url } : {}), ...JSON.parse(process.env.HIGGSFIELD_EXTRA || '{}') };
  const sub = await (await f(`https://api.higgsfield.ai/${model.replace(/^\//, '')}`, { method: 'POST', headers: auth, body: JSON.stringify(body) })).json();
  if (!sub.status_url) throw new Error(`Higgsfield: ${JSON.stringify(sub).slice(0, 200)}`);
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const st = await (await f(sub.status_url, { headers: auth })).json();
    if (/fail|error|cancel|nsfw/i.test(st.status || '')) throw new Error(`Higgsfield ${st.status}`);
    const url = JSON.stringify(st).match(/https?:[^"]+\.mp4[^"]*/);
    if (/complete|success|done/i.test(st.status || '') && url) {
      writeFileSync(out, Buffer.from(await (await f(url[0])).arrayBuffer())); return true;
    }
  }
  throw new Error('Higgsfield: not ready after 10 minutes');
}

// Caption chunks of ~4 words, timed by their share of the characters.
export function captions(text, total) {
  const words = text.split(/\s+/).filter(Boolean), chunks = [];
  for (let i = 0; i < words.length;) {
    let n = 4; const c = words.slice(i, i + n).join(' ');
    if (/[.،؟!:]$/.test(words[i + 2] || '')) n = 3;
    chunks.push(words.slice(i, i + n).join(' ')); i += n;
  }
  const chars = chunks.reduce((s, c) => s + c.length, 0);
  let t = 0;
  return chunks.map(c => { const d = total * c.length / chars, x = { start: t, end: t + d, text: c }; t += d; return x; });
}

const ts = s => { const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = (s % 60).toFixed(2).padStart(5, '0'); return `${h}:${String(m).padStart(2, '0')}:${x}`; };
const bgr = hex => `&H00${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`;

const rl = t => t.split('\\N').map(x => `\u200F${x}\u200F`).join('\\N'); // keep Arabic punctuation on the right side
function ass(hook, caps, total, kinetic) {
  const head = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n` +
    `Style: Cap,Readex Pro,86,${bgr(SAND)},${bgr(SAND)},${bgr(NIGHT)},&H66${NIGHT.slice(4, 6)}${NIGHT.slice(2, 4)}${NIGHT.slice(0, 2)},1,0,0,0,100,100,0,0,3,18,0,2,90,90,430,1\n` +
    `Style: Hook,Readex Pro,104,${bgr(NIGHT)},${bgr(NIGHT)},${bgr(SAF)},&H00${SAF.slice(4, 6)}${SAF.slice(2, 4)}${SAF.slice(0, 2)},1,0,0,0,100,100,0,0,3,26,0,8,80,80,260,1\n` +
    `Style: End,Readex Pro,120,${bgr(NIGHT)},${bgr(NIGHT)},${bgr(SAF)},&H00000000,1,0,0,0,100,100,0,0,1,0,0,5,80,80,0,1\n` +
    `Style: Label,Readex Pro,34,&H99${SAND.slice(4, 6)}${SAND.slice(2, 4)}${SAND.slice(0, 2)},&H00000000,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,9,40,40,60,1\n` +
    `Style: Small,Readex Pro,52,${bgr(NIGHT)},${bgr(NIGHT)},${bgr(SAF)},&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,80,80,300,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
  // kinetic: the motion piece already carries the hook and the words, so no extra text on top.
  const ev = (kinetic ? [] : [`Dialogue: 1,${ts(0)},${ts(Math.min(2.2, total))},Hook,,0,0,0,,${rl(hook)}`]).concat([`Dialogue: 2,${ts(0)},${ts(total)},Label,,0,0,0,,${rl('صوت مولّد بالذكاء الاصطناعي')}`])
    .concat((kinetic ? [] : caps).map(c => `Dialogue: 0,${ts(c.start)},${ts(c.end)},Cap,,0,0,0,,${rl(c.text)}`))
    .concat([`Dialogue: 0,${ts(total)},${ts(total + END)},End,,0,0,0,,${rl('نطلق\\N٢٧ ديسمبر')}`, `Dialogue: 0,${ts(total)},${ts(total + END)},Small,,0,0,0,,${rl('دبّر · تابعنا وكن أول من يجرّبه')}`]);
  return head + ev.join('\n') + '\n';
}

// Gate 1: ali approves the idea + script before any paid step (voice, Higgsfield) runs.
export function scriptHash(s) {
  return createHash('sha256').update(JSON.stringify({ hook: s.hook, vo: s.vo, broll: s.broll || [], caption: s.caption })).digest('hex');
}
export function scriptApproved(s) {
  const f = join(M, 'script-approvals.json');
  const list = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : [];
  return list.some(a => a.id === s.id && a.approved_by === 'ali' && a.sha256 === scriptHash(s));
}

export async function make(id) {
  const s = JSON.parse(readFileSync(join(M, 'scripts', `${id}.json`), 'utf8'));
  if (!scriptApproved(s)) {
    if (process.env.ELEVENLABS_API_KEY || process.env.HF_API_KEY_ID) throw new Error(`${id}: script not approved by ali (or changed since): no paid render`);
    delete process.env.ELEVENLABS_API_KEY; // silent layout preview only
  }
  mkdirSync(OUT, { recursive: true }); mkdirSync(TMP, { recursive: true });
  const mp3 = join(TMP, `${id}.mp3`);
  // A voice made by hand in ElevenLabs (media/voice/<id>.mp3) is used as is; otherwise the API (or a silent preview).
  const v = s.voice_file && existsSync(join(M, s.voice_file)) ? (sh('cp', [join(M, s.voice_file), mp3]), { silent: false }) : await voice(s.vo, mp3);
  const total = dur(mp3);
  writeFileSync(join(TMP, `${id}.ass`), ass(s.hook, captions(s.vo, total), total, !!(s.motion || s.kinetic)));
  // Motion piece (HTML with render(t,T)): rendered to the exact voice length. Replaces AI b-roll.
  let cuts = [];
  if (s.kinetic) {
    // Beats follow the voice: each spoken phrase (split on pauses) gets the next beat.
    const sil = [...spawnSync('ffmpeg', ['-i', mp3, '-af', 'silencedetect=n=-35dB:d=0.18', '-f', 'null', '-']).stderr.toString().matchAll(/silence_(start|end): ([\d.]+)/g)].map(m => +m[2]);
    let starts = [0]; for (let i = 1; i < sil.length; i += 2) if (sil[i] < total - 0.3) starts.push(sil[i]);
    if (starts.length !== s.kinetic.length) starts = s.kinetic.map((_, i) => total * i / s.kinetic.length);
    const beats = s.kinetic.map((b, i) => ({ ...b, t0: starts[i], t1: i + 1 < starts.length ? starts[i + 1] : total }));
    s.motion = 'studio/motion/kinetic.html'; s._hash = '#' + encodeURIComponent(JSON.stringify({ T: total, beats }));
    s._cuts = beats.slice(1).map(b => b.t0); s.motion_base = total;
  }
  if (s.motion) {
    const html = join(M, s.motion) + (s._hash || ''), fr = join(TMP, `${id}-frames`), clip = join(M, 'media', 'motion', `${id}.mp4`);
    sh('rm', ['-rf', fr]); mkdirSync(fr, { recursive: true }); mkdirSync(dirname(clip), { recursive: true });
    execFileSync('node', [join(M, 'studio', 'frames.cjs'), html, fr, total.toFixed(2)], { stdio: 'inherit' });
    sh('ffmpeg', ['-y', '-framerate', '30', '-i', join(fr, 'f%04d.jpg'), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', clip]);
    const m = s._cuts ? null : readFileSync(join(M, s.motion), 'utf8').match(/CUTS\s*=\s*\[([^\]]*)\]/);
    if (s._cuts) cuts = s._cuts; else if (m) cuts = m[1].split(',').map(Number).map(c => c * total / (s.motion_base || 15.5));
    s.broll = []; s.clips = [`media/motion/${id}.mp4`];
  }
  // Visual track: clips split evenly over the voice, then the saffron end card.
  // AI b-roll first (cached in media/broll so a re-render costs nothing), then listed clips.
  const made = [];
  for (const [i, b] of (s.broll || []).entries()) {
    const rel = `media/broll/${id}-${i + 1}.mp4`, abs = join(M, rel);
    mkdirSync(dirname(abs), { recursive: true });
    if (existsSync(abs) || await broll(b, abs)) made.push(rel);
  }
  const clips = [...made, ...(s.clips || [])].map(c => join(M, c)).filter(existsSync);
  const args = ['-y'], parts = [];
  const per = clips.length ? total / clips.length : total;
  clips.forEach((c, i) => {
    if (/\.(png|jpe?g)$/i.test(c)) args.push('-loop', '1', '-t', per.toFixed(2), '-i', c); else args.push('-stream_loop', '-1', '-t', per.toFixed(2), '-i', c);
    parts.push(`[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=30,format=yuv420p[p${i}]`);
  });
  let n = clips.length;
  if (!n) { args.push('-f', 'lavfi', '-t', total.toFixed(2), '-i', `color=c=0x${NIGHT}:s=${W}x${H}:r=30`); parts.push(`[0:v]format=yuv420p[p0]`); n = 1; }
  args.push('-f', 'lavfi', '-t', String(END), '-i', `color=c=0x${SAF}:s=${W}x${H}:r=30`);
  parts.push(`[${n}:v]format=yuv420p[end]`);
  if (!s.motion && clips.length > 1) cuts = clips.slice(1).map((_, i) => per * (i + 1));
  const music = join(TMP, `${id}-music.wav`);
  sh('python3', [join(M, 'studio', 'music.py'), music, (total + END).toFixed(2), cuts.map(c => c.toFixed(2)).join(',')]);
  args.push('-i', mp3, '-i', LOGO, '-i', music);
  const chain = Array.from({ length: n }, (_, i) => `[p${i}]`).join('') + `[end]concat=n=${n + 1}:v=1:a=0[base]`;
  const logo = `[${n + 2}:v]scale=300:300[lg];[base][lg]overlay=(W-w)/2:430:enable='gte(t,${total.toFixed(2)})'[withlogo]`;
  const subs = `[withlogo]ass=${join(TMP, `${id}.ass`)}:fontsdir=${FONT_DIR}:shaping=complex[v]`;
  const out = join(OUT, `${id}.mp4`);
  const audio = `[${n + 1}:a]apad=pad_dur=${END},volume=1.0[vo];[${n + 3}:a]volume=${v.silent ? 0.9 : 0.32}[mu];[vo][mu]amix=inputs=2:duration=longest:normalize=0[a]`;
  args.push('-filter_complex', [...parts, chain, logo, subs, audio].join(';'), '-map', '[v]', '-map', '[a]',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-b:a', '128k', '-t', (total + END).toFixed(2), '-movflags', '+faststart', out);
  sh('ffmpeg', args);
  // Draft for the queue. Approval is separate and only from ali (see marketing/README.md).
  const q = { id, video: `media/${id}.mp4`, title: s.title, caption: s.caption, platforms: s.platforms, scheduled_at: s.scheduled_at || null };
  mkdirSync(join(M, 'queue'), { recursive: true });
  writeFileSync(join(M, 'queue', `${id}.json`), JSON.stringify(q, null, 2) + '\n');
  return { id, out, seconds: +(total + END).toFixed(1), silent: v.silent, clips: clips.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const a = process.argv[2];
  if (!a) { console.error('usage: make.mjs <id>|all|approve-script <id>'); process.exit(1); }
  if (a === 'approve-script') {
    const id = process.argv[3], s = JSON.parse(readFileSync(join(M, 'scripts', `${id}.json`), 'utf8'));
    console.log(JSON.stringify({ id, approved_by: 'ali', approved_at: new Date().toISOString(), sha256: scriptHash(s) }));
    process.exit(0);
  }
  const ids = a === 'all' ? readdirSync(join(M, 'scripts')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)) : [a];
  for (const id of ids) console.log(await make(id));
}
