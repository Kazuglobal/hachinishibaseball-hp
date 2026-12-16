"""Regenerate the eight original game cues, not the existing background music.

Run from any directory: python scripts/synthesize-baseball-sfx.py
Offline prerequisites: Python 3.10+, NumPy, SciPy, ffmpeg with libmp3lame.
No samples, sound libraries, network access or build-time generation required.
"""
from pathlib import Path
from subprocess import run

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 44100
OUT = Path(__file__).resolve().parents[1] / 'src/assets/sounds'
TAU = 2 * np.pi
rng = np.random.default_rng(2439)


def timeline(duration):
    return np.arange(round(RATE * duration)) / RATE


def noise(t, low, high):
    band = butter(2, (low, high), btype='band', fs=RATE, output='sos')
    x = sosfilt(band, rng.normal(size=len(t)))
    return x / np.std(x)


def swell(t, attack, decay):
    u = np.maximum(0, t)
    return (1 - np.exp(-u / attack)) * np.exp(-u / decay)


def mode(t, hz, decay, drop=0):
    # Elastic surfaces detune briefly with the initial pressure transient.
    phase = hz * t + drop * .009 * (1 - np.exp(-np.maximum(t, 0) / .009))
    return np.sin(TAU * phase) * swell(t, .00045, decay)


def park(x, gain):
    # Early reflections from the backstop + a short diffuse stand reflection.
    t = timeline(.32)
    ir = np.zeros_like(t)
    for delay, amount in ((.013, .38), (.037, .63), (.066, -.41), (.118, .25)):
        ir[round(RATE * delay)] = amount
    ir += .035 * noise(t, 420, 5200) * swell(t - .016, .026, .076)
    return x + gain * fftconvolve(x, ir)[:len(x)]


def contact(t, tip):
    # Ball compression, a split transient, then the inharmonic ring of an alloy bat.
    shift = 1.16 if tip else 1
    x = noise(t, 610, 8400) * (.61 * swell(t, .00022, .004) +
                                .35 * swell(t - .003, .00021, .009))
    x += (.28 if tip else .68) * (mode(t, 232, .014, 158) + mode(t, 475, .012, 49))
    for amp, hz, decay in ((.4, 804, .033), (.32, 1907, .064),
                           (.23, 2630, .041), (.13, 3397, .024)):
        x += amp * mode(t, hz * shift, decay * (.65 if tip else 1), 36)
    if tip:
        # Off the end of the bat: short clank followed by netting rustle.
        x += .23 * noise(t, 1600, 6200) * swell(t - .079, .007, .036)
    return park(np.tanh(x * 1.55), .19)


def glove(t, perfect):
    x = noise(t, 700, 4800) * (.47 * swell(t, .0003, .006)
                               + .29 * swell(t - .006, .0004, .012))
    x += .74 * mode(t, 152, .023, 193) + .40 * mode(t, 315, .019, 112)
    x += .3 * mode(t - .004, 535, .022, 110)
    x += .17 * noise(t, 105, 670) * swell(t - .022, .004, .025)
    x = park(np.tanh(1.76 * x), .12)
    if perfect:
        for start, hz in ((.048, 880), (.112, 1318.51)):
            u = t - start
            x += .155 * (mode(u, hz, .052) + .28 * mode(u, 2 * hz, .021))
    return x


def whoosh(t, release):
    # Staggered bands move from high to low as the bat passes the plate.
    center = .041 if release else .091
    width = .039 if release else .052
    x = np.zeros_like(t)
    for offset, lo, hi, amp in ((-.022, 2300, 5800, .2), (0, 680, 1730, .51),
                                 (.021, 230, 720, .76), (.038, 113, 430, .5)):
        shift = 1.45 if release else 1
        x += amp * noise(t, lo * shift, hi * shift) * np.exp(
            -((t - center - offset) / width) ** 2)
    if release:
        x += noise(t, 1400, 7500) * 1.25 * swell(t, .001, .007)
    return np.tanh(x * .66) * np.minimum(t / .008, 1)


def miss(t):
    # Dirt scuff and low falling signpost; shared by a miss and a dropped catch.
    x = .38 * noise(t, 430, 1900) * swell(t, .001, .03)
    x += .44 * noise(t, 150, 510) * swell(t - .038, .01, .064)
    phase = TAU * (104 * t + 130 * .077 * (1 - np.exp(-t / .077)))
    x += (.42 * np.sin(phase) + .14 * np.sin(2 * phase)) * swell(t, .004, .073)
    return park(x, .11)


def celebration(t):
    # A short, original brass response above a synthetic grandstand and claps.
    x = .11 * noise(t, 385, 1800) + .045 * noise(t, 1600, 4600)
    for _ in range(64):
        f = rng.uniform(185, 530)
        v = rng.uniform(3, 6)
        a = rng.uniform(0, TAU)
        phase = TAU * (f * t - .085 * f * np.exp(-t / .18)) + np.sin(TAU * v * t + a)
        x += .022 * (np.sin(phase) + .49 * np.sin(phase * 2)) * (
            .68 + .32 * np.sin(TAU * v * t + a))
    for onset in rng.uniform(.06, 1.09, 72):
        n = round(RATE * onset)
        u = timeline(.047)
        x[n:n + len(u)] += .36 * noise(u, 900, 4800) * swell(u, .0004, .006)
    x *= swell(t, .08, .65)
    for start, hz, duration in ((0, 392, .093), (.105, 523.25, .102),
                                  (.217, 659.25, .103), (.333, 783.99, .34)):
        u = t - start
        for ratio in (1, 1.003, .5):
            phase = TAU * hz * ratio * (u + .00027 * np.exp(-np.maximum(u, 0) / .016))
            env = np.clip(u / .011, 0, 1) * np.exp(-np.maximum(0, u - duration) / .061)
            x += .088 * env * (np.sin(phase) + .54 * np.sin(2 * phase)
                               + .3 * np.sin(3 * phase) + .12 * np.sin(4 * phase))
    return park(x, .20)


def write(name, x, rms_db):
    x = sosfilt(butter(2, 78, 'highpass', fs=RATE, output='sos'), x)
    x[-441:] *= np.linspace(1, 0, 441)
    # Match peak 100 ms energy while reserving headroom for music and MP3 overshoot.
    energy = np.cumsum(np.r_[0, x * x])
    n = RATE // 10
    rms = np.sqrt(np.max(energy[n:] - energy[:-n]) / n)
    x *= min(.59 / np.max(abs(x)), 10 ** (rms_db / 20) / rms)
    path = OUT / (name + '.mp3')
    run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE),
         '-ac', '1', '-i', 'pipe:0', '-map_metadata', '-1',
         '-c:a', 'libmp3lame', '-b:a', '96k', str(path)],
        input=x.astype('<f4').tobytes(), check=True)
    print(f'{path.name:15} {path.stat().st_size:6} bytes')


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True, parents=True)
    write('bat-swing', whoosh(timeline(.246), False), -25)
    write('pitch', whoosh(timeline(.218), True), -26)
    write('hit', contact(timeline(.391), False), -19)
    write('foul', contact(timeline(.315), True), -22)
    write('catch', glove(timeline(.279), False), -20)
    write('perfect', glove(timeline(.432), True), -21)
    write('miss', miss(timeline(.36)), -26)
    write('homerun', celebration(timeline(1.242)), -24)
