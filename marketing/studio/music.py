# Royalty-free music bed, synthesized (no samples, no licence questions).
# usage: python3 music.py out.wav seconds cut1,cut2,...   (cuts in seconds get a hit)
import sys, wave, numpy as np
out, T = sys.argv[1], float(sys.argv[2])
cuts = [float(x) for x in sys.argv[3].split(',')] if len(sys.argv) > 3 and sys.argv[3] else []
SR = 44100; n = int(SR * T); t = np.arange(n) / SR
mix = np.zeros(n)
def env(a, d, length):
    k = np.arange(int(SR * length)) / SR
    return np.minimum(k / a, 1) * np.exp(-k / d)
def put(sig, at):
    i = int(at * SR); j = min(n, i + len(sig))
    if i < n: mix[i:j] += sig[:j - i]
bpm = 96; beat = 60 / bpm
# pad: Hijaz-ish minor chord (D, Eb, F#, A) slow swell
for f in (73.42, 146.83, 155.56, 185.0, 220.0):
    mix += 0.05 * np.sin(2 * np.pi * f * t + np.sin(2 * np.pi * 0.2 * t)) * (0.6 + 0.4 * np.sin(2 * np.pi * t / 8))
# kick + soft frame-drum (daf-like) pattern
b = 0.0
while b < T - 2.5:
    k = np.arange(int(SR * 0.35)) / SR
    put(0.55 * np.sin(2 * np.pi * (50 + 90 * np.exp(-k * 30)) * k) * np.exp(-k * 9), b)
    noise = np.random.default_rng(int(b * 100)).standard_normal(int(SR * 0.12))
    put(0.12 * noise * env(0.002, 0.03, 0.12), b + beat / 2)
    put(0.07 * noise * env(0.002, 0.02, 0.12), b + beat * 0.75)
    b += beat
# hits on cuts: low boom + bright tick
for c in cuts:
    k = np.arange(int(SR * 1.2)) / SR
    put(0.6 * np.sin(2 * np.pi * 42 * k) * np.exp(-k * 3), c)
    put(0.15 * np.sin(2 * np.pi * 880 * k) * np.exp(-k * 18), c)
# riser into the end card, then a final hit
rs = T - 2.5 - 1.5
if rs > 0:
    k = np.arange(int(SR * 1.5)) / SR
    put(0.12 * np.random.default_rng(1).standard_normal(len(k)) * (k / 1.5) ** 2, rs)
    k = np.arange(int(SR * 2.5)) / SR
    put(0.7 * np.sin(2 * np.pi * 55 * k) * np.exp(-k * 1.5), T - 2.5)
fade = np.minimum(1, np.minimum(t / 0.3, (T - t) / 0.8))
mix = np.tanh(mix * fade * 1.4) * 0.8
pcm = (np.repeat(mix[:, None], 2, 1) * 32767).astype('<i2')
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
