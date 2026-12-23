// Runs the trained scream detection model in the browser.
// The 38 sound features match extract_audio_features() in ../scream_detection.py,
// which uses librosa. The random forest is exported from scikit-learn.

const ScreamModel = (() => {
    const RATE = 22050;
    const SIZE = 2048;
    const HOP = 512;
    const BINS = SIZE / 2 + 1;
    const MELS = 128;
    const LEVEL = 0.16; // -16 dB, close to the typical training clip
    const MAX_GAIN = 32; // 30 dB
    const TEMPO_WINDOW = Math.floor((8 * RATE) / HOP);
    const FREQUENCIES = Float64Array.from({ length: BINS }, (_, i) => (i * RATE) / SIZE);

    const hann = (length) => Float64Array.from({ length }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length));
    const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const mod = (value, size) => ((value % size) + size) % size;

    // Size of each frequency in one frame of sound (radix-2 FFT)
    const WINDOW = hann(SIZE);
    const COS = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / SIZE));
    const SIN = Float64Array.from({ length: SIZE / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / SIZE));

    function magnitudes(samples, start) {
        const re = new Float64Array(SIZE);
        const im = new Float64Array(SIZE);
        for (let i = 0, j = 0; i < SIZE; i++) {
            re[j] = (samples[start + i] || 0) * WINDOW[i];
            let bit = SIZE >> 1;
            while (j & bit) {
                j ^= bit;
                bit >>= 1;
            }
            j |= bit;
        }
        for (let length = 2; length <= SIZE; length *= 2) {
            const half = length / 2;
            const step = SIZE / length;
            for (let block = 0; block < SIZE; block += length) {
                for (let k = 0; k < half; k++) {
                    const a = block + k;
                    const b = a + half;
                    const wr = COS[k * step];
                    const wi = SIN[k * step];
                    const tr = re[b] * wr - im[b] * wi;
                    const ti = re[b] * wi + im[b] * wr;
                    re[b] = re[a] - tr;
                    im[b] = im[a] - ti;
                    re[a] += tr;
                    im[a] += ti;
                }
            }
        }
        return Float64Array.from({ length: BINS }, (_, i) => Math.hypot(re[i], im[i]));
    }

    // Decibels for a list of frames, limited to 80 dB below the loudest value
    function toDecibels(frames) {
        const result = frames.map((frame) => frame.map((value) => 10 * Math.log10(Math.max(1e-10, value))));
        let top = -Infinity;
        result.forEach((frame) => frame.forEach((value) => { top = Math.max(top, value); }));
        return result.map((frame) => frame.map((value) => Math.max(value, top - 80)));
    }

    const MEL_FILTERS = (() => {
        const toMel = (hz) => (hz < 1000 ? (hz * 3) / 200 : 15 + (Math.log(hz / 1000) * 27) / Math.log(6.4));
        const toHz = (mel) => (mel < 15 ? (mel * 200) / 3 : 1000 * Math.exp(((mel - 15) * Math.log(6.4)) / 27));
        const top = toMel(RATE / 2);
        const edges = Array.from({ length: MELS + 2 }, (_, i) => toHz((top * i) / (MELS + 1)));
        return Array.from({ length: MELS }, (_, m) => {
            const [low, middle, high] = edges.slice(m, m + 3);
            return FREQUENCIES.map((f) =>
                (Math.max(0, Math.min((f - low) / (middle - low), (high - f) / (high - middle))) * 2) / (high - low));
        });
    })();

    function mfcc(melDecibels) {
        return Array.from({ length: 13 }, (_, k) => {
            const scale = Math.sqrt((k === 0 ? 1 : 2) / MELS);
            return mean(melDecibels.map((frame) =>
                scale * frame.reduce((sum, value, n) => sum + value * Math.cos((Math.PI * k * (2 * n + 1)) / (2 * MELS)), 0)));
        });
    }

    function spectralContrast(frames) {
        const edges = [0, 200, 400, 800, 1600, 3200, 6400, 12800];
        const bands = edges.slice(0, -1).map((low, k) => {
            const inside = [];
            FREQUENCIES.forEach((f, i) => { if (f >= low && f <= edges[k + 1]) inside.push(i); });
            let first = inside[0];
            let last = inside[inside.length - 1];
            if (k > 0) first -= 1;
            if (k === 6) last = BINS - 1;
            const size = last - first + 1;
            const exact = 0.02 * size;
            const rounded = exact % 1 === 0.5 ? 2 * Math.round(exact / 2) : Math.round(exact);
            return { first, end: k < 6 ? last : last + 1, count: Math.max(rounded, 1) };
        });
        const valleys = [];
        const peaks = [];
        frames.forEach((frame) => {
            const sorted = bands.map((band) => frame.slice(band.first, band.end).sort());
            valleys.push(sorted.map((band, k) => mean(band.slice(0, bands[k].count))));
            peaks.push(sorted.map((band, k) => mean(band.slice(-bands[k].count))));
        });
        const high = toDecibels(peaks);
        const low = toDecibels(valleys);
        return bands.map((_, k) => mean(high.map((frame, t) => frame[k] - low[t][k])));
    }

    // How far the sound is from standard tuning, in parts of a semitone
    function estimateTuning(powers) {
        const pitches = [];
        const strengths = [];
        powers.forEach((S) => {
            const limit = 0.1 * S.reduce((a, b) => Math.max(a, b), 0);
            const kept = (i) => (S[i] > limit ? S[i] : 0);
            for (let i = 1; i < BINS - 1; i++) {
                if (FREQUENCIES[i] < 150 || FREQUENCIES[i] >= 4000) continue;
                if (!(kept(i) > kept(i - 1) && kept(i) >= kept(i + 1))) continue;
                const a = S[i + 1] + S[i - 1] - 2 * S[i];
                const b = (S[i + 1] - S[i - 1]) / 2;
                const shift = Math.abs(b) >= Math.abs(a) ? 0 : -b / a;
                pitches.push(((i + shift) * RATE) / SIZE);
                strengths.push(S[i] + 0.5 * b * shift);
            }
        });
        if (!pitches.length) return 0;
        const sorted = Float64Array.from(strengths).sort();
        const half = sorted.length >> 1;
        const median = sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
        const counts = new Array(100).fill(0);
        pitches.forEach((pitch, i) => {
            if (strengths[i] < median) return;
            let rest = mod(12 * Math.log2(pitch / 27.5), 1);
            if (rest >= 0.5) rest -= 1;
            counts[Math.min(Math.floor((rest + 0.5) * 100), 99)] += 1;
        });
        return counts.indexOf(Math.max(...counts)) / 100 - 0.5;
    }

    function chroma(powers) {
        const reference = (440 * 2 ** (estimateTuning(powers) / 12)) / 16;
        const position = Array.from({ length: SIZE }, (_, i) => 12 * Math.log2(((i || 1) * RATE) / SIZE / reference));
        position[0] = position[1] - 18;
        const filters = Array.from({ length: 12 }, () => new Float64Array(BINS));
        for (let i = 0; i < BINS; i++) {
            const width = Math.max(position[i + 1] - position[i], 1);
            const column = Array.from({ length: 12 }, (_, c) => {
                const distance = mod(position[i] - c + 6 + 120, 12) - 6;
                return Math.exp(-0.5 * ((2 * distance) / width) ** 2);
            });
            const length = Math.hypot(...column);
            const weight = Math.exp(-0.5 * ((position[i] / 12 - 5) / 2) ** 2);
            column.forEach((value, c) => { filters[(c + 9) % 12][i] = (value / length) * weight; });
        }
        const totals = new Array(12).fill(0);
        powers.forEach((S) => {
            const raw = filters.map((filter) => filter.reduce((sum, value, i) => sum + value * S[i], 0));
            const top = Math.max(...raw);
            raw.forEach((value, c) => { totals[c] += top > 1.2e-38 ? value / top : value; });
        });
        return totals.map((total) => total / powers.length);
    }

    function tempo(melDecibels) {
        const count = melDecibels.length;
        const onsets = new Float64Array(count);
        for (let t = 1; t + 2 < count; t++) {
            onsets[t + 2] = mean(melDecibels[t].map((value, m) => Math.max(0, value - melDecibels[t - 1][m])));
        }
        if (!onsets.some((value) => value > 0)) return 0;

        const pad = TEMPO_WINDOW / 2;
        const padded = new Float64Array(count + 2 * pad);
        padded.set(onsets, pad);
        for (let i = 0; i < pad; i++) {
            padded[i] = (onsets[0] * i) / pad;
            padded[padded.length - 1 - i] = (onsets[count - 1] * i) / pad;
        }
        const window = hann(TEMPO_WINDOW);
        const repeats = new Float64Array(TEMPO_WINDOW);
        for (let t = 0; t < count; t++) {
            const part = window.map((value, i) => value * padded[t + i]);
            const match = new Float64Array(TEMPO_WINDOW);
            for (let lag = 0; lag < TEMPO_WINDOW; lag++) {
                for (let i = lag; i < TEMPO_WINDOW; i++) match[lag] += part[i] * part[i - lag];
            }
            if (match[0] > 1e-300) match.forEach((value, lag) => { repeats[lag] += value / match[0] / count; });
        }
        let best = 0;
        let bestScore = -Infinity;
        for (let lag = 1; lag < TEMPO_WINDOW; lag++) {
            const bpm = (60 * RATE) / (HOP * lag);
            if (bpm >= 320) continue;
            const score = Math.log1p(1e6 * repeats[lag]) - 0.5 * Math.log2(bpm / 120) ** 2;
            if (score > bestScore) {
                bestScore = score;
                best = bpm;
            }
        }
        return best;
    }

    // samples: mono sound at 22,050 Hz
    function features(samples) {
        const count = 1 + Math.floor(samples.length / HOP);
        const half = SIZE / 2;
        const frames = Array.from({ length: count }, (_, t) => magnitudes(samples, t * HOP - half));
        const powers = frames.map((frame) => frame.map((value) => value * value));
        const melDecibels = toDecibels(powers.map((S) =>
            Float64Array.from(MEL_FILTERS, (filter) => filter.reduce((sum, value, i) => sum + value * S[i], 0))));

        let crossings = 0;
        let loudness = 0;
        const last = samples.length - 1;
        const negative = (i) => samples[Math.min(Math.max(i, 0), last)] < -1e-10;
        for (let t = 0; t < count; t++) {
            const start = t * HOP - half;
            let changes = 0;
            let power = 0;
            for (let i = 0; i < SIZE; i++) {
                if (i > 0 && negative(start + i) !== negative(start + i - 1)) changes += 1;
                power += (samples[start + i] || 0) ** 2;
            }
            crossings += changes / SIZE / count;
            loudness += Math.sqrt(power / SIZE) / count;
        }

        let centre = 0;
        let bandwidth = 0;
        let rolloff = 0;
        frames.forEach((frame) => {
            const total = frame.reduce((sum, value) => sum + value, 0);
            if (total < 1e-37) return;
            const middle = frame.reduce((sum, value, i) => sum + value * FREQUENCIES[i], 0) / total;
            centre += middle / count;
            bandwidth += Math.sqrt(frame.reduce((sum, value, i) => sum + value * (FREQUENCIES[i] - middle) ** 2, 0) / total) / count;
            let sum = 0;
            rolloff += FREQUENCIES[frame.findIndex((value) => (sum += value) >= 0.85 * total)] / count;
        });

        return [
            ...mfcc(melDecibels), ...spectralContrast(frames), ...chroma(powers),
            crossings, centre, bandwidth, loudness, rolloff, tempo(melDecibels),
        ];
    }

    // Average loudness of the sound, measured like the loudness feature
    function loudness(samples) {
        let sum = 0;
        let count = 0;
        for (let start = 0; start + HOP <= samples.length; start += HOP) {
            let power = 0;
            for (let i = start; i < start + HOP; i++) power += samples[i] ** 2;
            sum += Math.sqrt(power / HOP);
            count += 1;
        }
        return sum / count;
    }

    // The model uses loudness, so a quiet microphone would hide screams.
    // This brings every recording to the same loudness, with a limit so silence is not blown up.
    function level(samples) {
        const gain = Math.min(LEVEL / Math.max(loudness(samples), 1e-9), MAX_GAIN);
        return samples.map((value) => value * gain);
    }

    // info: scaling values and tree starts. buffer: thresholds, right branches and feature numbers.
    // The left branch of a node is always the next node.
    function create(info, buffer) {
        const values = new Float32Array(buffer, 0, info.nodes);
        const right = new Uint16Array(buffer, info.nodes * 4, info.nodes);
        const feature = new Int8Array(buffer, info.nodes * 6, info.nodes);
        return (input) => {
            const scaled = Float32Array.from(input, (value, i) => (value - info.mean[i]) / info.scale[i]);
            let sum = 0;
            info.starts.forEach((start) => {
                let node = start;
                while (feature[node] >= 0) node = scaled[feature[node]] <= values[node] ? node + 1 : start + right[node];
                sum += values[node];
            });
            return sum / info.starts.length;
        };
    }

    async function load(folder) {
        const [info, buffer] = await Promise.all(["model.json", "model.bin"].map(async (name, i) => {
            const response = await fetch(folder + name);
            if (!response.ok) throw new Error(`Could not load ${name}`);
            return i === 0 ? response.json() : response.arrayBuffer();
        }));
        return create(info, buffer);
    }

    return { RATE, loudness, level, features, create, load };
})();
