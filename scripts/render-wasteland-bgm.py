"""Render the gameplay loop's ambient variation from its lossless reference WAV.

Usage: python scripts/render-wasteland-bgm.py source.wav --output-dir output/bgm-wasteland
Requires numpy, scipy, soundfile and lameenc. The input is never modified.
The reference WAV is intentionally kept outside the game distribution.
"""
import argparse
import hashlib
import json
from pathlib import Path

import lameenc
import numpy as np
import soundfile as sf
from scipy.ndimage import median_filter
from scipy.signal import butter, fftconvolve, istft, resample_poly, sosfilt, stft

RATE = 44100
FRAMES = 2419200
GUARD_FRAMES = 1536
SOURCE_SHA256 = '6ce40cee150dc8ffa90096b64fc1d6b263f38844804a1c30d6d25e5360a6b4aa'


def periodic_filter(audio, cutoff, kind):
    pad = RATE * 2
    extended = np.pad(audio, ((pad, pad), (0, 0)), mode='wrap')
    return sosfilt(butter(2, cutoff, btype=kind, fs=RATE, output='sos'),
                   extended, axis=0)[pad:pad + len(audio)]


def harmonic_layer(audio):
    # One mask shared by both channels preserves the original stereo phase.
    pad = 32768
    extended = np.pad(audio, ((pad, pad), (0, 0)), mode='wrap')
    _, _, spectrum = stft(extended, fs=RATE, nperseg=2048, noverlap=1536, axis=0)
    magnitude = np.sqrt(np.mean(np.abs(spectrum) ** 2, axis=1))
    sustained = median_filter(magnitude, size=(1, 31), mode='nearest')
    transient = median_filter(magnitude, size=(31, 1), mode='nearest')
    mask = sustained ** 2 / (sustained ** 2 + transient ** 2 + 1e-20)
    _, wave = istft(spectrum * mask[:, None, :], fs=RATE, nperseg=2048,
                    noverlap=1536, time_axis=-1, freq_axis=0)
    return wave.T[pad:pad + len(audio)]


def periodic_convolve(audio, impulse):
    length = len(audio)
    result = fftconvolve(audio, impulse)
    result[:len(result) - length] += result[length:]
    return result[:length]


def rms(audio):
    return float(np.sqrt(np.mean(np.asarray(audio, dtype=np.float64) ** 2)))


def db(value):
    return float(20 * np.log10(max(float(value), 1e-20)))


def encode(audio, path):
    encoder = lameenc.Encoder()
    encoder.set_in_sample_rate(RATE)
    encoder.set_out_sample_rate(RATE)
    encoder.set_bit_rate(192)
    encoder.set_channels(2)
    encoder.set_quality(2)
    encoder.silence()
    pcm = np.round(np.clip(audio, -1, 1) * 32767).astype('<i2')
    payload = bytes(encoder.encode(pcm.tobytes())) + bytes(encoder.flush())
    # Keep source attribution in the exported MP3 itself (ID3v2.4 UTF-8).
    def syncsafe(size):
        return bytes((size >> shift) & 127 for shift in (21, 14, 7, 0))
    tags = b''
    for name, value in [('TIT2', '序章 ～“夜”の始まり [空旷废土循环 v2]'),
                        ('TPE1', '杉森雅和')]:
        content = b'\x03' + value.encode('utf-8')
        tags += name.encode('ascii') + syncsafe(len(content)) + b'\x00\x00' + content
    path.write_bytes(b'ID3\x04\x00\x00' + syncsafe(len(tags)) + tags + payload)


def fingerprint_offset(decoded, reference):
    mono = decoded.mean(axis=1)
    positions = 441 + np.arange(512) * 32
    values = reference.mean(axis=1)[positions]
    centered = values - values.mean()
    best = (-2., 0)
    for offset in range(min(len(decoded) - FRAMES, int(RATE * .08)) + 1):
        candidate = mono[positions + offset]
        candidate = candidate - candidate.mean()
        score = float(candidate @ centered / max(1e-20,
                      np.linalg.norm(candidate) * np.linalg.norm(centered)))
        if score > best[0]:
            best = (score, offset)
    return best, values


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--output-dir', type=Path, required=True)
    args = parser.parse_args()
    source_hash = hashlib.sha256(args.source.read_bytes()).hexdigest()
    if source_hash != SOURCE_SHA256:
        raise ValueError('Expected the lossless WAV reference for gameplay-bgm-v1.mp3')
    audio, rate = sf.read(args.source, dtype='float32', always_2d=True)
    if rate != RATE or audio.shape != (FRAMES, 2):
        raise ValueError('Expected a 44.1 kHz stereo, 32-bar reference loop')
    output = args.output_dir
    output.mkdir(parents=True, exist_ok=True)
    print('Separating sustained tones and softening percussion...', flush=True)
    harmonic = harmonic_layer(audio)
    # This is harmonic/percussive processing, not independent instrument stems.
    dry = .88 * harmonic + .30 * (audio - harmonic)
    dry = periodic_filter(periodic_filter(dry, 48, 'highpass'), 4600, 'lowpass')
    send = periodic_filter(periodic_filter(harmonic, 220, 'highpass'), 3300, 'lowpass')
    print('Rendering wrapped echoes, diffuse tails and quiet wind...', flush=True)
    echoes = np.zeros_like(dry)
    beat = RATE * 60 / 140
    for beats, level, swap in [(1.5, .19, True), (3., .12, False),
                                (4.5, .075, True), (6., .04, False)]:
        echoes += level * np.roll(send[:, ::-1] if swap else send,
                                  round(beats * beat), axis=0)

    rng = np.random.default_rng(17082026)
    tail_frames = 7 * RATE
    time = np.arange(tail_frames) / RATE
    impulse = rng.standard_normal((tail_frames, 2)) * np.exp(-time[:, None] / 1.15)
    impulse[:round(.065 * RATE)] = 0
    impulse = sosfilt(butter(2, [320, 2800], btype='bandpass', fs=RATE,
                            output='sos'), impulse, axis=0)
    impulse /= np.sqrt(np.sum(impulse ** 2, axis=0))
    tail = np.column_stack([
        periodic_convolve(send[:, 0] * .72 + send[:, 1] * .28, impulse[:, 0]),
        periodic_convolve(send[:, 1] * .72 + send[:, 0] * .28, impulse[:, 1]),
    ])
    tail *= rms(dry) * .46 / max(rms(tail), 1e-20)
    wind = periodic_filter(rng.standard_normal(audio.shape), [180, 1250], 'bandpass')
    phase = np.arange(FRAMES) / FRAMES * 2 * np.pi
    wind *= (.65 + .23 * np.sin(phase * 3) + .12 * np.sin(phase * 7))[:, None]
    # Fade only the very quiet random texture at the join; music stays circular.
    join = round(RATE * .1)
    blend = np.sin(np.linspace(0, np.pi / 2, join)) ** 2
    wind[:join] *= blend[:, None]
    wind[-join:] *= blend[::-1, None]
    wind *= rms(dry) * .022 / max(rms(wind), 1e-20)
    result = dry + echoes + tail + wind
    result = periodic_filter(result, 38, 'highpass')
    result *= 10 ** (-16.5 / 20) / rms(result)
    # Linear headroom protects the encoded true peak without pumping/limiting.
    peak = float(np.max(np.abs(resample_poly(result, 4, 1, axis=0))))
    result *= min(1., 10 ** (-2.2 / 20) / peak)
    result = result.astype(np.float32)
    assert np.isfinite(result).all()
    wav = output / 'gameplay-bgm-wasteland-v2.wav'
    mp3 = output / 'gameplay-bgm-wasteland-v2.mp3'
    sf.write(wav, result, RATE, subtype='PCM_24')
    # Circular codec guards prevent MP3 startup/end ringing from damaging the
    # real join. Runtime fingerprint matching locates the actual 32-bar region.
    encode(np.pad(result, ((GUARD_FRAMES, GUARD_FRAMES), (0, 0)), mode='wrap'), mp3)
    preview = result.copy()
    fade_in, fade_out = round(.25 * RATE), round(.9 * RATE)
    preview[:fade_in] *= (np.sin(np.linspace(0, np.pi / 2, fade_in)) ** 2)[:, None]
    preview[-fade_out:] *= (np.cos(np.linspace(0, np.pi / 2, fade_out)) ** 2)[:, None]
    encode(preview, output / '夜之始_空旷废土_试听.mp3')
    # Measure the quantized WAV used for the runtime decoder fingerprint.
    reference, _ = sf.read(wav, dtype='float32', always_2d=True)
    decoded, decoded_rate = sf.read(mp3, dtype='float32', always_2d=True)
    (score, offset), signature = fingerprint_offset(decoded, reference)
    aligned = decoded[offset:offset + FRAMES]
    true_peak = float(np.max(np.abs(resample_poly(aligned, 4, 1, axis=0))))
    seam = float(np.max(np.abs(aligned[0] - aligned[-1])))
    assert decoded_rate == RATE and len(aligned) == FRAMES
    assert score > .95 and true_peak < 10 ** (-1 / 20)
    assert np.isfinite(decoded).all() and np.max(np.abs(decoded)) < 1
    # A second pass through the boundary for listening to the actual loop join.
    boundary = np.concatenate([aligned[-RATE * 6:], aligned[:RATE * 6]])
    sf.write(output / 'loop-boundary-check.wav', boundary, RATE, subtype='PCM_24')
    report = {
        'source': args.source.name, 'source_sha256': source_hash,
        'mp3_sha256': hashlib.sha256(mp3.read_bytes()).hexdigest(),
        'wav_sha256': hashlib.sha256(wav.read_bytes()).hexdigest(),
        'sample_rate': RATE, 'frame_count': FRAMES, 'seconds': FRAMES / RATE,
        'format': 'MPEG-1 Layer III, CBR 192 kbps, stereo',
        'processing': 'Shared-stereo HPSS; softer transients; dark EQ; tempo-synced '
                      'echoes; 7s circular diffuse tail; quiet band-limited wind',
        'pitch_and_tempo_changed': False,
        'decoded_frames': len(decoded), 'decoded_offset_frames': offset,
        'codec_guard_frames_each_side': GUARD_FRAMES,
        'signature_correlation': score, 'decoded_true_peak_dbtp_4x': db(true_peak),
        'decoded_rms_dbfs': db(rms(aligned)), 'source_rms_dbfs': db(rms(audio)),
        'decoded_clipped_samples': int(np.sum(np.abs(decoded) >= 1)),
        'decoded_stereo_correlation': float(np.corrcoef(aligned.T)[0, 1]),
        'decoded_loop_boundary_jump': seam,
        'preview': '夜之始_空旷废土_试听.mp3 (listening fades only; not the loop master)',
        'signature': {'offsetFrames': 441, 'strideFrames': 32,
                      'samples': [round(float(value), 6) for value in signature]},
    }
    (output / 'render-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({key: value for key, value in report.items() if key != 'signature'},
                     ensure_ascii=False, indent=2), flush=True)


if __name__ == '__main__':
    main()
